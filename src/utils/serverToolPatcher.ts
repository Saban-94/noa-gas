import type { ServerToolDef, ToolParamDef } from '../types/studio';

const CORE_TOOL_NAMES = new Set([
  'find_customer',
  'get_orders',
  'lookup_logistics_product',
  'inject_order_to_sheet',
  'handoff_to_human',
  'get_ituran_pto',
  'get_sites',
  'create_task',
  'list_tasks',
  'complete_task',
]);

const DEFAULT_GAS_ACTION_MAP: Record<string, { gasAction: string; gasMethod: 'GET' | 'POST' | 'internal' }> = {
  find_customer: { gasAction: 'find_customer', gasMethod: 'GET' },
  get_orders: { gasAction: 'get_orders', gasMethod: 'GET' },
  lookup_logistics_product: { gasAction: 'getCatalog', gasMethod: 'GET' },
  inject_order_to_sheet: { gasAction: 'injectOrder', gasMethod: 'POST' },
  handoff_to_human: { gasAction: 'notifyRami', gasMethod: 'internal' },
  get_ituran_pto: { gasAction: 'getIturanPto', gasMethod: 'GET' },
  get_sites: { gasAction: 'getSites', gasMethod: 'GET' },
  create_task: { gasAction: 'create_task', gasMethod: 'internal' },
  list_tasks: { gasAction: 'list_tasks', gasMethod: 'internal' },
  complete_task: { gasAction: 'complete_task', gasMethod: 'internal' },
};

function escapeJsSingle(str: string): string {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r?\n/g, ' ');
}

/**
 * Finds the matching closing brace `}` starting from an opening `{` index,
 * accurately skipping strings, template literals, and JS comments.
 */
function findMatchingBraceEnd(code: string, openBraceIdx: number): number {
  let depth = 0;
  let i = openBraceIdx;
  const len = code.length;
  let quote: "'" | '"' | '`' | null = null;
  let inLineComment = false;
  let inBlockComment = false;

  while (i < len) {
    const ch = code[i];
    const next = code[i + 1] || '';

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      i++;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 2;
        continue;
      }
      i++;
      continue;
    }
    if (quote) {
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      i++;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i += 2;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i += 2;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      i++;
      continue;
    }
    if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
    i++;
  }
  return -1;
}

function findObjectBlockByConst(
  code: string,
  constName: string
): { start: number; openBrace: number; closeBrace: number; endWithSemi: number } | null {
  const regex = new RegExp(`const\\s+${constName}\\s*=\\s*\\{`);
  const m = regex.exec(code);
  if (!m) return null;
  const openBrace = m.index + m[0].lastIndexOf('{');
  const closeBrace = findMatchingBraceEnd(code, openBrace);
  if (closeBrace < 0) return null;
  let endWithSemi = closeBrace + 1;
  while (endWithSemi < code.length && /[ \t;]/.test(code[endWithSemi])) {
    if (code[endWithSemi] === ';') {
      endWithSemi++;
      break;
    }
    endWithSemi++;
  }
  return { start: m.index, openBrace, closeBrace, endWithSemi };
}

function evaluateObjectLiteralSafe<T = Record<string, unknown>>(objectCode: string): T | null {
  try {
    const fn = new Function(`"use strict"; return (${objectCode});`);
    return fn() as T;
  } catch {
    return null;
  }
}

export function extractToolsFromServerCode(
  code: string,
  existingTools: ServerToolDef[] = []
): ServerToolDef[] {
  const safeExistingTools = Array.isArray(existingTools) ? existingTools : [];
  const existingMap = new Map(safeExistingTools.map((t) => [t.name, t]));
  const toolsBlock = findObjectBlockByConst(code, 'BRAIN_TOOLS');
  if (!toolsBlock) return safeExistingTools;

  const rawToolsObj = evaluateObjectLiteralSafe<
    Record<
      string,
      {
        description?: string;
        props?: Record<
          string,
          { type?: string; description?: string; enum?: unknown[] }
        >;
        required?: string[];
      }
    >
  >(code.slice(toolsBlock.openBrace, toolsBlock.closeBrace + 1));

  if (!rawToolsObj || typeof rawToolsObj !== 'object') return existingTools;

  const toolsetsBlock = findObjectBlockByConst(code, 'BRAIN_TOOLSETS');
  const rawToolsetsObj = toolsetsBlock
    ? evaluateObjectLiteralSafe<{ customer?: string[]; owner?: string[] }>(
        code.slice(toolsetsBlock.openBrace, toolsetsBlock.closeBrace + 1)
      )
    : null;

  const customerSet = new Set(Array.isArray(rawToolsetsObj?.customer) ? rawToolsetsObj.customer : []);
  const ownerSet = new Set(Array.isArray(rawToolsetsObj?.owner) ? rawToolsetsObj.owner : []);

  const parsed: ServerToolDef[] = [];

  for (const [name, def] of Object.entries(rawToolsObj)) {
    if (!def || typeof def !== 'object') continue;
    const prev = existingMap.get(name);
    const inCustomer = customerSet.has(name);
    const inOwner = ownerSet.has(name);
    const circle: ServerToolDef['circle'] =
      inCustomer && inOwner
        ? 'both'
        : inOwner
        ? 'owner'
        : inCustomer
        ? 'customer'
        : prev?.circle || 'customer';

    const requiredSet = new Set(Array.isArray(def.required) ? def.required : []);
    const params: ToolParamDef[] = [];
    if (def.props && typeof def.props === 'object') {
      for (const [pName, pDef] of Object.entries(def.props)) {
        const rawType = String(pDef?.type || 'string').toLowerCase();
        const type: ToolParamDef['type'] =
          rawType === 'number' || rawType === 'integer'
            ? 'integer'
            : rawType === 'boolean'
            ? 'boolean'
            : 'string';
        const enumValues = Array.isArray(pDef?.enum)
          ? pDef.enum.map((v) => String(v))
          : undefined;
        params.push({
          name: pName,
          type,
          description: String(pDef?.description || ''),
          required: requiredSet.has(pName),
          ...(enumValues && enumValues.length > 0 ? { enumValues } : {}),
        });
      }
    }

    const gasDefaults = DEFAULT_GAS_ACTION_MAP[name];
    parsed.push({
      id: prev?.id || (CORE_TOOL_NAMES.has(name) ? `core-${name}` : `imported-${name}`),
      name,
      description: String(def.description || prev?.description || ''),
      circle,
      gasAction: prev?.gasAction || gasDefaults?.gasAction || name,
      gasMethod: prev?.gasMethod || gasDefaults?.gasMethod || 'GET',
      params,
      isCore: CORE_TOOL_NAMES.has(name) || Boolean(prev?.isCore),
      handlerCode: prev?.handlerCode,
    });
  }

  return parsed.length > 0 ? parsed : existingTools;
}

export function renderToolDefinitionCode(tool: ServerToolDef): string {
  const safeParams = Array.isArray(tool?.params) ? tool.params : [];
  const propsEntries = safeParams.map((p) => {
    const safeEnum = Array.isArray(p?.enumValues) ? p.enumValues : [];
    const enumPart =
      safeEnum.length > 0
        ? `, enum: [${safeEnum.map((v) => `'${escapeJsSingle(v)}'`).join(', ')}]`
        : '';
    return `      ${p.name}: { type: '${p.type}', description: '${escapeJsSingle(p.description)}'${enumPart} }`;
  });

  const requiredArr = safeParams
    .filter((p) => p.required)
    .map((p) => `'${escapeJsSingle(p.name)}'`);

  const propsBlock = propsEntries.length > 0 ? `{\n${propsEntries.join(',\n')}\n    }` : '{}';

  return `  ${tool.name}: {\n    description: '${escapeJsSingle(tool.description)}',\n    props: ${propsBlock},\n    required: [${requiredArr.join(', ')}]\n  }`;
}

export function renderCustomToolSwitchCase(tool: ServerToolDef): string {
  if (tool.handlerCode && tool.handlerCode.trim()) {
    return `      case '${tool.name}': {\n${tool.handlerCode
      .split('\n')
      .map((line) => `        ${line}`)
      .join('\n')}\n      }`;
  }

  if (tool.isCore) return '';

  if (tool.gasMethod === 'GET' || tool.gasMethod === 'POST') {
    const safeParams = Array.isArray(tool?.params) ? tool.params : [];
    const paramPairs = safeParams.map((p) => `${p.name}: input.${p.name}`).join(', ');
    return `      case '${tool.name}': {\n        return await callSabanBackend('${escapeJsSingle(tool.gasAction)}', { phone: ctx.phone${paramPairs ? `, ${paramPairs}` : ''} });\n      }`;
  }

  return `      case '${tool.name}': {\n        return { ok: true, tool: '${tool.name}', received: input };\n      }`;
}

export function generateGeminiFunctionDeclaration(tool: ServerToolDef) {
  const safeParams = Array.isArray(tool?.params) ? tool.params : [];
  const properties: Record<string, unknown> = {};
  for (const p of safeParams) {
    properties[p.name] = {
      type: p.type === 'integer' ? 'INTEGER' : p.type === 'boolean' ? 'BOOLEAN' : 'STRING',
      description: p.description,
      ...(Array.isArray(p.enumValues) && p.enumValues.length > 0 ? { enum: p.enumValues } : {}),
    };
  }
  const required = safeParams.filter((p) => p.required).map((p) => p.name);
  return {
    name: tool.name,
    description: tool.description,
    ...(safeParams.length > 0
      ? {
          parameters: {
            type: 'OBJECT',
            properties,
            ...(required.length > 0 ? { required } : {}),
          },
        }
      : {}),
  };
}

export function generateToolServerSnippet(tool: ServerToolDef): string {
  const toolDef = renderToolDefinitionCode(tool);
  const caseBody =
    renderCustomToolSwitchCase(tool) ||
    `      case '${tool.name}': {\n        return await callSabanBackend('${escapeJsSingle(tool.gasAction)}', { phone: ctx.phone });\n      }`;
  return `// 1. הגדרה בתוך BRAIN_TOOLS:\n${toolDef}\n\n// 2. ביצוע בתוך runBrainTool(name, input, ctx):\n${caseBody}`;
}

/**
 * Surgically updates BRAIN_TOOLS, BRAIN_TOOLSETS, and custom switch cases
 * inside any loaded noa_server_*.mjs file while preserving all surrounding code.
 */
export function patchToolsIntoServerCode(code: string, tools: ServerToolDef[]): string {
  const safeTools = Array.isArray(tools) ? tools : [];
  let next = code;

  // 1. Rewrite BRAIN_TOOLS block
  const toolsBlock = findObjectBlockByConst(next, 'BRAIN_TOOLS');
  if (toolsBlock) {
    const toolDefsCode = safeTools.map(renderToolDefinitionCode).join(',\n');
    const replacement = `const BRAIN_TOOLS = {\n${toolDefsCode}\n};`;
    next = next.slice(0, toolsBlock.start) + replacement + next.slice(toolsBlock.endWithSemi);
  }

  // 2. Rewrite BRAIN_TOOLSETS block
  const toolsetsBlock = findObjectBlockByConst(next, 'BRAIN_TOOLSETS');
  if (toolsetsBlock) {
    const customerTools = safeTools
      .filter((t) => t.circle === 'customer' || t.circle === 'both')
      .map((t) => `'${t.name}'`);
    const ownerTools = safeTools
      .filter((t) => t.circle === 'owner' || t.circle === 'both')
      .map((t) => `'${t.name}'`);
    const replacement = `const BRAIN_TOOLSETS = {\n  customer: [${customerTools.join(', ')}],\n  owner: [${ownerTools.join(', ')}]\n};`;
    next =
      next.slice(0, toolsetsBlock.start) +
      replacement +
      next.slice(toolsetsBlock.endWithSemi);
  }

  // 3. Ensure custom (non-core or custom handler) tool cases exist in runBrainTool
  const customTools = safeTools.filter((t) => !t.isCore || (t.handlerCode && t.handlerCode.trim()));
  const runBrainIdx = next.indexOf('async function runBrainTool');
  if (runBrainIdx >= 0 && customTools.length > 0) {
    const switchIdx = next.indexOf('switch (name)', runBrainIdx);
    const defaultIdx = switchIdx >= 0 ? next.indexOf('default:', switchIdx) : -1;
    if (switchIdx >= 0 && defaultIdx > switchIdx) {
      // Remove previously injected dynamic cases marker if present
      const markerStart = next.indexOf('// [NOA_STUDIO_DYNAMIC_TOOLS_START]', switchIdx);
      const markerEnd = next.indexOf('// [NOA_STUDIO_DYNAMIC_TOOLS_END]', switchIdx);
      if (markerStart >= 0 && markerEnd > markerStart && markerEnd < defaultIdx) {
        const lineEnd = next.indexOf('\n', markerEnd);
        next =
          next.slice(0, markerStart) +
          next.slice(lineEnd >= 0 ? lineEnd + 1 : markerEnd);
      }

      const freshDefaultIdx = next.indexOf('default:', switchIdx);
      const casesToInject = customTools
        .filter((t) => {
          // Only inject if not already a native core case (unless custom handlerCode added for new tool)
          if (t.isCore) return false;
          const caseCheck = new RegExp(`case\\s+['"]${t.name}['"]\\s*:`);
          return !caseCheck.test(next.slice(switchIdx, freshDefaultIdx));
        })
        .map(renderCustomToolSwitchCase)
        .filter(Boolean)
        .join('\n');

      if (casesToInject) {
        const injectedBlock = `      // [NOA_STUDIO_DYNAMIC_TOOLS_START]\n${casesToInject}\n      // [NOA_STUDIO_DYNAMIC_TOOLS_END]\n`;
        next =
          next.slice(0, freshDefaultIdx) +
          injectedBlock +
          next.slice(freshDefaultIdx);
      }
    }
  }

  return next;
}
