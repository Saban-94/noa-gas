import type {
  BehaviorRuleDef,
  CodeModuleBlock,
  MenuDesignConfig,
  ParsedEnvConfig,
  ServerToolDef,
} from '../types/studio';
import type { StudioMediaAsset } from './mediaStudio';
import { DEFAULT_MENU_DESIGN, normalizeMediaAssetList } from './menuDesigner';

function escapeJsSingle(str: string): string {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r?\n/g, ' ');
}

function escapeTemplateLiteral(str: string): string {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/`/g, '\\`')
    .replace(/\$\{/g, '\\${');
}

function renderToolDefinitionCode(tool: ServerToolDef): string {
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

function renderCustomToolSwitchCase(tool: ServerToolDef): string {
  if (tool.isCore) return '';
  if (tool.handlerCode && tool.handlerCode.trim()) {
    return `      case '${tool.name}': {\n${tool.handlerCode
      .split('\n')
      .map((line) => `        ${line}`)
      .join('\n')}\n      }`;
  }

  if (tool.gasMethod === 'GET' || tool.gasMethod === 'POST') {
    const safeParams = Array.isArray(tool?.params) ? tool.params : [];
    const paramPairs = safeParams.map((p) => `${p.name}: input.${p.name}`).join(', ');
    return `      case '${tool.name}': {\n        return await callSabanBackend('${escapeJsSingle(tool.gasAction)}', { phone: ctx.phone${paramPairs ? `, ${paramPairs}` : ''} });\n      }`;
  }

  return `      case '${tool.name}': {\n        return { ok: true, tool: '${tool.name}', received: input };\n      }`;
}

export interface BuildServerCodeOptions {
  env: ParsedEnvConfig;
  tools: ServerToolDef[];
  behaviorRules?: BehaviorRuleDef[];
  systemPrompt?: string;
  dedupeGeminiKeys: boolean;
  moduleOverrides: Record<string, string>;
  menuDesign?: MenuDesignConfig;
  mediaAssets?: StudioMediaAsset[];
}

export function buildServerModules(opts: BuildServerCodeOptions): CodeModuleBlock[] {
  const {
    env,
    tools,
    behaviorRules = [],
    systemPrompt = '',
    dedupeGeminiKeys,
    moduleOverrides,
    menuDesign = DEFAULT_MENU_DESIGN,
    mediaAssets,
  } = opts;

  const safeTools = Array.isArray(tools) ? tools : [];
  const safeBehaviorRules = Array.isArray(behaviorRules) ? behaviorRules : [];
  const safeMenuDesign = menuDesign && typeof menuDesign === 'object' ? menuDesign : DEFAULT_MENU_DESIGN;
  const safeRoutes = Array.isArray(safeMenuDesign.routes) ? safeMenuDesign.routes : DEFAULT_MENU_DESIGN.routes;
  const safeModuleOverrides = moduleOverrides && typeof moduleOverrides === 'object' ? moduleOverrides : {};

  const resolvedMedia = normalizeMediaAssetList(mediaAssets);
  const safeMediaList = Array.isArray(resolvedMedia) ? resolvedMedia : [];
  const activeMenuRoutes = safeRoutes.filter((r) => r && r.enabled);
  const mediaUrlsLiteral = safeMediaList
    .map((m) => `  ${m.key}: process.env.MEDIA_${m.key} || '${escapeJsSingle(m.imageUrl)}'`)
    .join(',\n');
  const menuGreetingKnownJs = escapeJsSingle(safeMenuDesign.greetingKnownTemplate || DEFAULT_MENU_DESIGN.greetingKnownTemplate);
  const menuGreetingGuestJs = escapeJsSingle(safeMenuDesign.greetingGuest || DEFAULT_MENU_DESIGN.greetingGuest);
  const menuRouteLinesJs = activeMenuRoutes
    .map(
      (r) =>
        `    '${escapeJsSingle(r.emoji)} *${escapeJsSingle(r.title)}*${
          r.description ? ` (${escapeJsSingle(r.description)})` : ''
        }'`
    )
    .join(',\n');
  const menuTriggerRegexStr =
    String(safeMenuDesign.triggerKeywords || '')
      .split('|')
      .map((k) => k.trim())
      .filter(Boolean)
      .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|') || '0|תפריט|התחל|חזור|שלום|היי|הי|בוקר טוב';
  const menuRouteBranchesJs = activeMenuRoutes
    .map((r) => {
      const escapedDigit = String(r.digit || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const replyStr = escapeJsSingle(r.followUpReply);
      const sendExpr = r.attachMediaKey
        ? `      await sendMediaAssetByKey(msg.from, '${escapeJsSingle(r.attachMediaKey)}', '${replyStr}');`
        : `      await sendAsNoa(msg.from, '${replyStr}');`;
      return `    if (/^${escapedDigit}$/i.test(text)) {\n      setCustomerStage(msg.from, '${escapeJsSingle(r.stageId)}');\n${sendExpr}\n      return;\n    }`;
    })
    .join('\n');

  const activeRulesCode = JSON.stringify(
    safeBehaviorRules.filter((r) => r && r.enabled).map((r) => ({ id: r.id, title: r.title, instruction: r.instruction, category: r.category })),
    null,
    2
  );
  const embeddedPromptCode = escapeTemplateLiteral(
    systemPrompt || 'את נועה, הסדרנית הדיגיטלית של ח. סבן חומרי בניין (1994) בהוד השרון, בניהולו של ראמי מסארווה.'
  );

  const customerTools = safeTools
    .filter((t) => t && (t.circle === 'customer' || t.circle === 'both'))
    .map((t) => `'${t.name}'`);
  const ownerTools = safeTools
    .filter((t) => t && (t.circle === 'owner' || t.circle === 'both'))
    .map((t) => `'${t.name}'`);
  const toolDefsCode = safeTools.map(renderToolDefinitionCode).join(',\n');
  const customCases = safeTools.map(renderCustomToolSwitchCase).filter(Boolean).join('\n');

  const geminiKeyExpr = dedupeGeminiKeys
    ? `const RAW_GEMINI_KEYS = Array.from(new Set((process.env.GEMINI_API_KEY || '').split(',').map((k) => k.trim()).filter(Boolean)));`
    : `const RAW_GEMINI_KEYS = (process.env.GEMINI_API_KEY || '').split(',').map((k) => k.trim()).filter(Boolean);`;

  const rawModules: Array<{ id: string; order: number; title: string; subtitle: string; code: string }> = [
    {
      id: 'env_loader',
      order: 1,
      title: 'טעינת .env, עיצוב וואטסאפ וחסימות ליבה',
      subtitle: 'טעינת משתני סביבה (.env), זיהוי ראמי/אמא/הראל/זיקית והגדרת formatNoaWhatsAppReply',
      code: `// ==============================================================================
// נועה AI — שרת מאוחד (noa_server_2.mjs) | ח. סבן חומרי בניין (1994) בע"מ
// הרצה: node noa_server_2.mjs (Node 18+)
// ==============================================================================
import { createRequire as __createRequireEnv } from 'module';
import { fileURLToPath as __fileURLToPathEnv } from 'url';
import __pathEnv from 'path';

try {
  const __reqEnv = __createRequireEnv(import.meta.url);
  const __fsEnv = __reqEnv('fs');
  const __envPath = __pathEnv.join(__pathEnv.dirname(__fileURLToPathEnv(import.meta.url)), '.env');
  if (__fsEnv.existsSync(__envPath)) {
    const __lines = __fsEnv.readFileSync(__envPath, 'utf8').split('\\n');
    for (const __rawLine of __lines) {
      const __line = __rawLine.trim();
      if (!__line || __line.startsWith('#')) continue;
      const __eq = __line.indexOf('=');
      if (__eq <= 0) continue;
      const __k = __line.slice(0, __eq).trim();
      let __v = __line.slice(__eq + 1).trim().replace(/\\r$/, '');
      if ((__v.startsWith('"') && __v.endsWith('"')) || (__v.startsWith("'") && __v.endsWith("'"))) {
        __v = __v.slice(1, -1);
      }
      if (__k && !process.env[__k]) {
        process.env[__k] = __v;
      }
    }
  }
} catch (_) {}

import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';

const require = createRequire(import.meta.url);
const fs = require('fs');
const nodeCrypto = require('crypto');
const express = require('express');
const cors = require('cors');
const qrcodeTerminal = require('qrcode-terminal');
const QRCode = require('qrcode');
const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const onlyDigits = (v) => String(v || '').replace(/\\D/g, '');
const noaSleep = (ms) => new Promise((r) => setTimeout(r, ms));
const csvEnv = (name, def = '') => String(process.env[name] || def).split(',').map((s) => s.trim()).filter(Boolean);

const HAREL_PHONES = csvEnv('HAREL_PHONES', '${escapeJsSingle(env.harelPhones)}');
const RAMI_PHONES = csvEnv('RAMI_PHONES', '${escapeJsSingle(env.ramiPhones)}').map(onlyDigits).filter(Boolean);
const MOM_PHONES = csvEnv('MOM_PHONES', '${escapeJsSingle(env.momPhones)}').map(onlyDigits).filter(Boolean);
const CHAMELEON_SIM_PHONES = csvEnv('CHAMELEON_PHONES', process.env.OWNER_PHONE || '${escapeJsSingle(env.chameleonPhones || env.ownerPhone)}');

function phoneInList(value, list) {
  const d = onlyDigits(String(value || '').replace(/@.*/, ''));
  if (d.length < 7) return false;
  return list.some((p) => {
    const t = onlyDigits(p);
    return t && (d === t || (t.length >= 9 && d.length >= 9 && d.endsWith(t.slice(-9))));
  });
}

function isHarelBlocked(value) {
  return phoneInList(value, HAREL_PHONES);
}

function isMomContact(value) {
  return phoneInList(value, MOM_PHONES);
}

function formatNoaWhatsAppReply({ emoji = '👤', headline = '', bullets = [], body = '', question = '', footer = '' } = {}) {
  let res = emoji + ' *' + headline + '*\\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━\\n';
  if (body) res += body + '\\n';
  if (bullets && bullets.length > 0) {
    const icons = ['•', '📍', '📞', '🏢', '🏷️', '🏗️', '🤝', '🚚', '💬', '📝', '♻️', '📅', '⏰', '🖼️', '🎬', '📦', '⚖️', '📏', '🔢'];
    const lines = bullets.map((b) => (icons.some((ic) => b.startsWith(ic)) ? b : '• ' + b));
    res += lines.join('\\n') + '\\n';
  }
  if (footer) res += '\\n' + footer + '\\n';
  if (question) res += '\\n👉 *' + question + '*';
  return res.trim();
}
globalThis.formatNoaWhatsAppReply = formatNoaWhatsAppReply;

const MEDIA_URLS = {
${mediaUrlsLiteral}
};

function buildDesignedMenuText(profile) {
  const name = String((profile && (profile.firstName || profile.customerName)) || '').trim();
  const known = Boolean(profile && profile.found !== false && name);
  const greeting = known
    ? '${menuGreetingKnownJs}'.replace(/\\{\\{name\\}\\}/g, name)
    : '${menuGreetingGuestJs}';
  return [
    '${escapeJsSingle(menuDesign.headerTitle)}',
    greeting,
    '${escapeJsSingle(menuDesign.introSubtitle)}',
    '${escapeJsSingle(menuDesign.dividerLine)}',
${menuRouteLinesJs},
    '${escapeJsSingle(menuDesign.dividerLine)}',
    '${escapeJsSingle(menuDesign.footerPrompt)}'
  ].join('\\n');
}`,
    },
    {
      id: 'central_brain_tasks',
      order: 2,
      title: 'מנגנון זיקית, מנוע משימות וניהול מיקומים',
      subtitle: 'סימולטור פרסונות (PERSONAL_FRIENDS / VIP), משימות config.json / tasks.json ואיתור מיקום',
      code: `// ==============================================================================
// מוח מרכזי: זיקית, משימות פרטיות/עבודה וניטור מיקומים (config.json / tasks.json)
// ==============================================================================
const CHAMELEON_ROLES = {
  'קבלן': 'VIP_CONTRACTOR',
  'ספק': 'SUPPLIER_LOGISTICS',
  'רגיש': 'SENSITIVE_CUSTOMER',
  'חבר': 'PERSONAL_FRIENDS',
  'לקוח': 'CUSTOMER',
  'חדש': 'NEW',
  'הנהלה': 'VERED'
};
const chameleonState = new Map();

function isChameleonSimulator(phone) {
  return phoneInList(phone, CHAMELEON_SIM_PHONES);
}

function handleChameleonControl(phone, text) {
  const t = String(text || '').trim();
  const m = t.match(/^(?:זיקית|תפקיד)\\s+(\\S+)$/);
  if (m) {
    const role = CHAMELEON_ROLES[m[1]];
    if (!role) return \`🦎 תפקידים זמינים: \${Object.keys(CHAMELEON_ROLES).join(' | ')}\\nדוגמה: זיקית חבר\`;
    chameleonState.set(onlyDigits(phone), role);
    if (role === 'PERSONAL_FRIENDS') {
      return '🤝 עברתי למצב *חבר* אצל נועה (PERSONAL_FRIENDS) — שיחה פתוחה, חמה וישירה בלי טקסיות.\\nלחזרה: איפוס זיקית';
    }
    return \`🦎 עברתי למצב בדיקה: *\${m[1]}* (\${role}). לחזרה: איפוס זיקית\`;
  }
  if (/^(איפוס זיקית|זיקית איפוס)$/.test(t)) {
    chameleonState.delete(onlyDigits(phone));
    return '🦎 אופסה. חזרתי לזיהוי הרגיל של המספר.';
  }
  if (/^מצב זיקית$/.test(t)) {
    return \`🦎 מצב נוכחי: \${chameleonState.get(onlyDigits(phone)) || 'ללא (זיהוי רגיל)'}\`;
  }
  return null;
}

function applyChameleonProfile(phone, profile) {
  const role = chameleonState.get(onlyDigits(phone));
  if (!role) return profile;
  if (role === 'NEW') return { found: false, status: 'chameleon' };
  if (role === 'PERSONAL_FRIENDS') {
    return {
      ...(profile || {}),
      found: true,
      tier: 'PERSONAL_FRIENDS',
      isFriend: true,
      firstName: 'חבר',
      customerName: 'חבר של ראמי',
      toneRules: 'מצב חבר אצל נועה: דבר בחום, בגובה העיניים, קצר ולעניין, בלי סרבול של תפריט לקוחות.'
    };
  }
  return {
    ...(profile || {}),
    found: true,
    tier: role,
    firstName: 'בדיקה',
    customerName: \`זיקית (\${role})\`,
    isManagement: role === 'VERED'
  };
}

function isFriendContact(phone, profile) {
  const d = onlyDigits(phone);
  if (chameleonState.get(d) === 'PERSONAL_FRIENDS') return true;
  if (profile && (profile.isFriend || profile.tier === 'PERSONAL_FRIENDS' || String(profile.category || '').includes('חבר'))) {
    return true;
  }
  const fList = (globalThis.agentState && Array.isArray(globalThis.agentState.friendsList)) ? globalThis.agentState.friendsList : [];
  return fList.some((f) => onlyDigits(f.phone) && d.endsWith(onlyDigits(f.phone).slice(-9)));
}

function readJsonSafe(p, fallback) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return fallback;
  }
}

const NOA_CONFIG = readJsonSafe(path.join(__dirname, 'config.json'), {});
const NOA_CONTACTS = NOA_CONFIG.contacts || {};
const NOA_PLACES = NOA_CONFIG.places || {};
const NOA_OWNER_PHONE = onlyDigits(process.env.OWNER_PHONE || '${escapeJsSingle(env.ownerPhone)}');
const NOA_OWNER_JID = NOA_OWNER_PHONE + '@c.us';
const NOA_DRAFT_MODE = (process.env.DRAFT_MODE ?? '${env.draftMode ? 'true' : 'false'}') !== 'false';
const NOA_TASKS_FILE = path.join(__dirname, 'tasks.json');
const NOA_DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

let noaTasks = readJsonSafe(NOA_TASKS_FILE, null) ||
  (NOA_CONFIG.tasks || []).map((t) => ({ id: nodeCrypto.randomBytes(3).toString('hex'), status: 'active', ...t }));

function saveNoaTasks() {
  try {
    const tmp = NOA_TASKS_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(noaTasks, null, 2));
    fs.renameSync(tmp, NOA_TASKS_FILE);
  } catch (e) {
    console.warn('⚠️ שמירת tasks.json נכשלה:', e.message);
  }
}

function nowIL() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jerusalem',
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short'
  }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  const h = String(+p.hour % 24).padStart(2, '0');
  return {
    date: \`\${p.year}-\${p.month}-\${p.day}\`,
    hm: \`\${h}:\${p.minute}\`,
    min: +h * 60 + +p.minute,
    dow: { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[p.weekday]
  };
}
const fmtILDate = (n) => n.date.split('-').reverse().join('.');
const hm2min = (s) => +String(s).slice(0, 2) * 60 + +String(s).slice(3, 5);
const taskDueToday = (t, n) => (t.dow != null ? t.dow === n.dow : t.dueDate === n.date);

const noaPendingDrafts = new Map();
function startNoaTasksEngine() {
  setInterval(() => {
    const n = nowIL();
    for (const t of noaTasks) {
      if (t.status !== 'active' || !t.dueTime || !taskDueToday(t, n) || t.lastRemindedDate === n.date) continue;
      const at = hm2min(t.dueTime);
      if (n.min >= at - (t.leadMin ?? 15) && n.min <= at + 120) {
        t.lastRemindedDate = n.date;
        saveNoaTasks();
        sendAsNoa(NOA_OWNER_JID, \`⏰ \${t.kind === 'private' ? '🔒' : '💼'} \${t.title} ב-\${t.dueTime}\`).catch(() => {});
      }
    }
  }, 60 * 1000);
  console.log(\`🗂️ מנוע משימות פעיל | משימות: \${noaTasks.length} | מצב טיוטה: \${NOA_DRAFT_MODE}\`);
}`,
    },
    {
      id: 'brain_tools_loop',
      order: 3,
      title: 'מנוע הכלים והלוגיקה של Gemini / Claude',
      subtitle: `מכיל ${tools.length} כלים פעילים (${tools.filter((t) => !t.isCore).length} מותאמים אישית) וניהול רוטציית מפתחות`,
      code: `// ==============================================================================
// מנוע הכלים של המוח (BRAIN_TOOLS) + לולאת Gemini / Claude עם גיבוי מפתחות
// ==============================================================================
${geminiKeyExpr}
const GEMINI_API_KEY = RAW_GEMINI_KEYS[0] || '';
const GEMINI_BACKUP_KEY = RAW_GEMINI_KEYS[1] || '';
const BRAIN_PROVIDER = (process.env.BRAIN_PROVIDER || '${env.brainProvider}').toLowerCase();
const CLAUDE_MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';
const BRAIN_MAX_HISTORY = 16;
const BRAIN_MAX_ROUNDS = 6;
const brainHistories = new Map();
const injectedOrderKeys = new Map();

function brainAvailable() {
  if (BRAIN_PROVIDER === 'claude') return !!process.env.ANTHROPIC_API_KEY;
  return RAW_GEMINI_KEYS.length > 0;
}

const BRAIN_TOOLS = {
${toolDefsCode}
};

const BRAIN_TOOLSETS = {
  customer: [${customerTools.join(', ')}],
  owner: [${ownerTools.join(', ')}]
};

async function runBrainTool(name, input, ctx) {
  if (!(BRAIN_TOOLSETS[ctx.circle] || []).includes(name)) return { ok: false, error: 'not_allowed' };
  try {
    switch (name) {
      case 'find_customer':
        return await callSabanBackend('find_customer', { phone: ctx.phone, sender_phone: ctx.phone });
      case 'get_orders':
        return await callSabanBackend('get_orders', { phone: ctx.phone });
      case 'lookup_logistics_product': {
        const rows = await fetchLogisticsCatalogRows(input.query || '');
        return {
          ok: true,
          count: rows.length,
          products: rows.slice(0, 5),
          canvas: rows.length ? formatLogisticsProductRowCanvas(rows[0]) : 'לא נמצא מוצר תואם במילון_לוגסטי'
        };
      }
      case 'inject_order_to_sheet': {
        const key = nodeCrypto
          .createHash('sha256')
          .update([ctx.phone, input.itemsText, input.address, input.requestedTime].join('|'))
          .digest('hex')
          .slice(0, 24);
        if (!injectedOrderKeys.has(ctx.phone)) injectedOrderKeys.set(ctx.phone, new Set());
        const seen = injectedOrderKeys.get(ctx.phone);
        if (seen.has(key)) return { ok: true, duplicate: true, note: 'כבר נרשמה, אין לרשום שוב' };
        const res = await callSabanBackend('injectOrder', {
          status: 'ממתין לאישור ראמי',
          senderName: input.customerName,
          senderPhone: ctx.phone,
          address: input.address,
          itemsText: \`\${input.itemsText} | פריקה: \${input.unloadingType} | מועד מבוקש: \${input.requestedTime}\`,
          warehouse: 'סניף 4 החרש 10 הוד השרון'
        });
        if (!res || !res.ok) return { ok: false, error: 'sheet_failed' };
        seen.add(key);
        broadcastToDispatchGroup(
          \`🚨 כרטיס הזמנה חדש לסידור 🚨\\n\\n• לקוח: \${input.customerName} (📞 \${ctx.phone})\\n• יעד: \${input.address}\\n• פריטים: \${input.itemsText}\\n• פריקה מבוקשת: \${input.unloadingType}\\n• מועד מבוקש: \${input.requestedTime}\`
        ).catch(() => {});
        return { ok: true };
      }
      case 'handoff_to_human': {
        const tag = input.privateForRami ? '🔒 אישי' : '🤝 פנייה';
        await notifyRami(\`\${tag} לראמי\\n\\n• מי: \${ctx.contactName || 'לא ידוע'} (📞 \${ctx.phone})\\n• סיבה: \${input.reason}\\n• תמצית: \${input.summary}\`);
        return { ok: true };
      }
      case 'create_task': {
        const t = {
          id: nodeCrypto.randomBytes(3).toString('hex'),
          status: 'active',
          kind: input.kind,
          title: input.title,
          dueDate: input.dueDate,
          dow: input.recurringDow,
          dueTime: input.dueTime,
          place: input.place,
          notify: input.notify,
          children: input.children
        };
        noaTasks.push(t);
        saveNoaTasks();
        return { ok: true, id: t.id };
      }
      case 'list_tasks': {
        const k = input.kind && input.kind !== 'all' ? input.kind : null;
        return {
          ok: true,
          tasks: noaTasks
            .filter((t) => t.status === 'active' && (!k || t.kind === k))
            .map(({ id, kind, title, dueDate, dow, dueTime, place }) => ({ id, kind, title, dueDate, dow, dueTime, place }))
        };
      }
      case 'complete_task': {
        const t = noaTasks.find((x) => x.id === input.id);
        if (!t) return { ok: false, error: 'not_found' };
        if (t.dow != null) t.lastDoneDate = nowIL().date;
        else t.status = 'done';
        saveNoaTasks();
        return { ok: true };
      }
${customCases ? customCases + '\n' : ''}      default:
        return { ok: false, error: 'unknown_tool' };
    }
  } catch (e) {
    console.warn(\`⚠️ כלי \${name} נכשל:\`, e.message);
    return { ok: false, error: 'tool_failed' };
  }
}

function toGeminiSchema(s) {
  if (!s || typeof s !== 'object') return s;
  const out = { ...s, type: String(s.type || 'string').toUpperCase() };
  if (s.properties) {
    out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, toGeminiSchema(v)]));
  }
  return out;
}
const toolSchema = (t) => ({ type: 'object', properties: t.props, required: t.required });

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const GEMINI_FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || 'gemini-2.0-flash';
const geminiCooldownUntil = new Map();

async function callGeminiOnce({ key, model, system, contents, decls }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(\`https://generativelanguage.googleapis.com/v1beta/models/\${model}:generateContent?key=\${key}\`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents,
        ...(decls.length ? { tools: [{ functionDeclarations: decls }] } : {}),
        generationConfig: { temperature: 0.3 }
      })
    });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function geminiLoop({ system, toolNames, history, userText, ctx }) {
  const keys = RAW_GEMINI_KEYS.length ? RAW_GEMINI_KEYS : [GEMINI_API_KEY, GEMINI_BACKUP_KEY].filter(Boolean);
  const decls = toolNames.map((n) => ({
    name: n,
    description: BRAIN_TOOLS[n].description,
    ...(Object.keys(BRAIN_TOOLS[n].props).length ? { parameters: toGeminiSchema(toolSchema(BRAIN_TOOLS[n])) } : {})
  }));
  const contents = history.map((h) => ({ role: h.role === 'assistant' ? 'model' : 'user', parts: [{ text: h.text }] }));
  contents.push({ role: 'user', parts: [{ text: userText }] });
  const modelsToTry = GEMINI_FALLBACK_MODEL && GEMINI_FALLBACK_MODEL !== GEMINI_MODEL
    ? [GEMINI_MODEL, GEMINI_FALLBACK_MODEL]
    : [GEMINI_MODEL];

  for (let round = 0; round < BRAIN_MAX_ROUNDS; round++) {
    let data = null;
    outerLoop:
    for (const model of modelsToTry) {
      for (const key of keys) {
        const cooldownKey = \`\${model}:\${key.slice(-6)}\`;
        const waitUntil = geminiCooldownUntil.get(cooldownKey) || 0;
        if (Date.now() < waitUntil) continue;
        try {
          const res = await callGeminiOnce({ key, model, system, contents, decls });
          if (res.ok) {
            data = await res.json();
            break outerLoop;
          }
          console.warn(\`Gemini brain HTTP \${res.status} (\${model})\`);
          if (res.status === 429) {
            geminiCooldownUntil.set(cooldownKey, Date.now() + 60000);
          }
        } catch (err) {
          console.warn(\`Gemini brain request error (\${model}):\`, err?.name || err?.message);
        }
      }
    }
    if (!data) return null;
    const parts = data.candidates?.[0]?.content?.parts || [];
    const calls = parts.filter((p) => p.functionCall);
    if (!calls.length) return parts.map((p) => p.text || '').join('').trim() || null;
    contents.push({ role: 'model', parts });
    const responses = [];
    for (const p of calls) {
      const result = await runBrainTool(p.functionCall.name, p.functionCall.args || {}, ctx);
      responses.push({ functionResponse: { name: p.functionCall.name, response: { result } } });
    }
    contents.push({ role: 'user', parts: responses });
  }
  return null;
}

async function claudeLoop({ system, toolNames, history, userText, ctx }) {
  const tools = toolNames.map((n) => ({
    name: n,
    description: BRAIN_TOOLS[n].description,
    input_schema: toolSchema(BRAIN_TOOLS[n])
  }));
  const msgs = history.map((h) => ({ role: h.role, content: h.text }));
  msgs.push({ role: 'user', content: userText });
  for (let round = 0; round < BRAIN_MAX_ROUNDS; round++) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json'
      },
      body: JSON.stringify({ model: CLAUDE_MODEL, max_tokens: 1000, system, ...(tools.length ? { tools } : {}), messages: msgs })
    });
    if (!res.ok) return null;
    const data = await res.json();
    msgs.push({ role: 'assistant', content: data.content });
    if (data.stop_reason !== 'tool_use') {
      return data.content.filter((b) => b.type === 'text').map((b) => b.text).join('\\n').trim() || null;
    }
    const results = [];
    for (const b of data.content.filter((x) => x.type === 'tool_use')) {
      results.push({ type: 'tool_result', tool_use_id: b.id, content: JSON.stringify(await runBrainTool(b.name, b.input || {}, ctx)) });
    }
    msgs.push({ role: 'user', content: results });
  }
  return null;
}

async function runBrainLoop({ system, circle, historyKey, userText, ctx }) {
  const hist = brainHistories.get(historyKey) || [];
  const args = { system, toolNames: BRAIN_TOOLSETS[circle] || [], history: hist.slice(-BRAIN_MAX_HISTORY), userText, ctx: { ...ctx, circle } };
  const reply = BRAIN_PROVIDER === 'claude' ? await claudeLoop(args) : await geminiLoop(args);
  if (reply) {
    hist.push({ role: 'user', text: userText }, { role: 'assistant', text: reply });
    brainHistories.set(historyKey, hist.slice(-BRAIN_MAX_HISTORY));
  }
  return reply;
}

const CLOUD_BEHAVIOR_RULES = ${activeRulesCode};

function brainRuntimeBlock() {
  const n = nowIL();
  const rulesLines = CLOUD_BEHAVIOR_RULES.map((r) => \`- \${r.title}: \${r.instruction}\`);
  return [
    '--- הנחיות הרצה וכללי ענן פעילים (Hot Reload) ---',
    \`- עכשיו: יום \${NOA_DAYS[n.dow]} \${fmtILDate(n)} \${n.hm} (שעון ישראל).\`,
    '- מספר הטלפון של הפונה מוזרק על ידי השרת. אין לבקש מספר מגוף ההודעה.',
    '- לפני רישום הזמנה: סיכום ואישור מפורש של הלקוח. לרשום פעם אחת בלבד.',
    '- מחירים, הנחות, תשלומים, תלונות ובקשת נציג: handoff_to_human.',
    '- שאלה אחת בכל הודעה. טקסט וואטסאפ פשוט (*הדגשה*, בלי טבלאות).',
    ...rulesLines
  ].join('\\n');
}

async function runNoaAutonomousBrain(text, profile, phone, chatId) {
  const p = profile || {};
  const system = [
    noaSystemPrompt || 'את נועה, הסדרנית הדיגיטלית של ח. סבן חומרי בניין (1994) בהוד השרון, בניהולו של ראמי מסארווה.',
    '',
    brainRuntimeBlock(),
    '',
    '--- פרופיל לקוח ---',
    JSON.stringify({
      phone,
      found: p.found,
      firstName: p.firstName,
      customerName: p.customerName,
      customerNo: p.customerNo,
      tier: p.tier,
      isFriend: !!p.isFriend,
      toneRules: p.toneRules || '',
      lastAddress: p.lastAddress || ''
    })
  ].join('\\n');

  return runBrainLoop({
    system,
    circle: 'customer',
    historyKey: 'c:' + chatId,
    userText: text,
    ctx: { phone, contactName: p.customerName || p.firstName || '' }
  });
}

async function runNoaUnifiedBrain(text, profile, phone, chatId) {
  return runNoaAutonomousBrain(text, profile, phone, chatId);
}`,
    },
    {
      id: 'gas_connector',
      order: 4,
      title: 'callSabanBackend (חיבור GET ל-GAS) ומילון_לוגסטי',
      subtitle: 'קריאת טוקן מ-GAS_TOKEN / WA_TOKEN, חיבור HUB_URL, Worker Proxy, Firebase ומפרט משאיות',
      code: `// ==============================================================================
// חיבור מאוחד ל-Google Apps Script (GET לקריאה + POST לכתיבה) + HUB + מילון_לוגסטי
// ==============================================================================
const GAS_EXEC_URL = process.env.GAS_EXEC_URL || '${escapeJsSingle(env.gasExecUrl)}';
const GAS_TOKEN = process.env.GAS_TOKEN || process.env.WA_TOKEN || process.env.API_TOKEN || '';
const HUB_URL = process.env.HUB_URL || '${escapeJsSingle(env.hubUrl)}';
const HUB_TOKEN = process.env.HUB_TOKEN || '';
const WORKER_PROXY_URL = process.env.APPS_SCRIPT_URL || '${escapeJsSingle(env.workerProxyUrl)}';
const WORKER_TOKEN = process.env.APPS_SCRIPT_TOKEN || process.env.SABAN_KEY || '';
const UNIFIED_SPREADSHEET_ID = process.env.UNIFIED_SPREADSHEET_ID || '${escapeJsSingle(env.unifiedSpreadsheetId)}';
const DELIVERY_AUDIT_SPREADSHEET_ID = process.env.DELIVERY_AUDIT_SPREADSHEET_ID || '${escapeJsSingle(env.deliveryAuditSpreadsheetId)}';
const FIREBASE_RTDB_URL = process.env.FIREBASE_RTDB_URL || '${escapeJsSingle(env.firebaseRtdbUrl)}';
const MAKE_WEBHOOK_URL = process.env.MAKE_WEBHOOK_URL || '${escapeJsSingle(env.makeWebhookUrl)}';
const DISPATCH_GROUP_ID = process.env.DISPATCH_GROUP_ID || '${escapeJsSingle(env.dispatchGroupId)}';

const TRUCK_SPECS = {
  ALI_ISUZU: {
    plate: '651-51-701',
    gvw_kg: 9950,
    tare_kg: 4993,
    payload_license_kg: 4957,
    net_safety_limit_kg: 4460,
    manual_limit_kg: 2000,
    crane_equipped: false
  },
  HACHMAT_MERCEDES: {
    plate: '615-41-002',
    gvw_kg: 26000,
    tare_kg: 13928,
    payload_license_kg: 12072,
    net_safety_limit_kg: 10865,
    conservative_limit_kg: 10200,
    crane_model: 'מנוף קדמי דגם מ 572'
  }
};

const GET_CAPABLE_ACTIONS = new Set([
  'ping',
  'getOrders',
  'getLogisticsAuditEvidence',
  'manifest',
  'getCustomers',
  'getCustomer',
  'getOrderBootstrapData',
  'searchCustomers',
  'getDeliveryDay',
  'getDeliveryDates',
  'getNotes',
  'getCustomerHistory',
  'getCustomerDocuments',
  'getCatalog',
  'getRamiInquiries',
  'getFile',
  'getWorkroomInquiries',
  'resolveNoteFiles',
  'getSites',
  'getIturanPto'
]);

function mapLegacyActionToGas(action, extra = {}) {
  switch (action) {
    case 'find_customer':
      return {
        gasAction: 'searchCustomers',
        params: { q: extra.phone || extra.sender_phone || extra.query || '', phone: extra.phone || extra.sender_phone || '' }
      };
    case 'get_orders':
      return {
        gasAction: 'getOrders',
        params: { phone: extra.phone || '', customerNo: extra.customerNo || '' }
      };
    case 'getLogisticsDictionary':
      return {
        gasAction: 'getCatalog',
        params: { query: extra.query || '' }
      };
    default:
      return { gasAction: action, params: extra };
  }
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, redirect: 'follow', signal: controller.signal });
    const rawText = await res.text();
    try {
      return JSON.parse(rawText);
    } catch {
      const isHtml = rawText.includes('<!DOCTYPE html>') || rawText.includes('accounts.google.com');
      return {
        success: false,
        ok: false,
        status: res.status,
        error: isHtml ? 'google_html_redirect_or_auth' : 'invalid_json',
        raw: rawText.slice(0, 300)
      };
    }
  } catch (err) {
    return { success: false, ok: false, error: err.message || String(err) };
  } finally {
    clearTimeout(timer);
  }
}

async function callSabanBackend(action, extra = {}, timeoutMs = 15000) {
  const { gasAction, params } = mapLegacyActionToGas(action, extra);

  if (GET_CAPABLE_ACTIONS.has(gasAction)) {
    const u = new URL(GAS_EXEC_URL);
    u.searchParams.set('action', gasAction);
    u.searchParams.set('token', GAS_TOKEN);
    for (const [k, v] of Object.entries(params || {})) {
      if (v !== undefined && v !== null && v !== '' && k !== 'action' && k !== 'token' && k !== 'key') {
        u.searchParams.set(k, String(v));
      }
    }
    const res = await fetchJsonWithTimeout(u.toString(), { method: 'GET' }, timeoutMs);
    if (res && typeof res.ok === 'undefined') res.ok = Boolean(res.success);
    return res;
  }

  const payload = { action: gasAction, token: GAS_TOKEN, ...params };
  const gasPostRes = await fetchJsonWithTimeout(
    GAS_EXEC_URL,
    {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    },
    timeoutMs
  );

  if (gasPostRes && gasPostRes.success) {
    gasPostRes.ok = true;
    return gasPostRes;
  }

  if (WORKER_PROXY_URL) {
    const workerRes = await fetchJsonWithTimeout(
      WORKER_PROXY_URL,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, token: WORKER_TOKEN, key: WORKER_TOKEN })
      },
      timeoutMs
    );
    if (workerRes && typeof workerRes.ok === 'undefined') workerRes.ok = Boolean(workerRes.success);
    return workerRes;
  }

  return gasPostRes;
}

const PRODUCT_MEDIA_REGISTRY = {
  '10002': { imageUrl: process.env.IMG_10002 || '', localImage: '10002.jpg', youtubeUrl: '' },
  '111260': { imageUrl: process.env.IMG_111260 || '', localImage: '111260.jpg', youtubeUrl: 'https://www.youtube.com/watch?v=8p_3zQ7m9kA' },
  '19108': { imageUrl: process.env.IMG_19108 || '', localImage: '19108.jpg', youtubeUrl: 'https://www.youtube.com/watch?v=9xL2mR4t1vE' },
  '24101': { imageUrl: process.env.IMG_24101 || '', localImage: '24101.jpg', youtubeUrl: 'https://www.youtube.com/watch?v=5kT8nW2p6yQ' },
  '50002': { imageUrl: process.env.IMG_50002 || '', localImage: '50002.jpg', youtubeUrl: '' }
};

function enrichLogisticsProductRow(rawRow = {}) {
  const sku = String(rawRow['מק"ט (SKU)'] || rawRow['מק״ט (SKU)'] || rawRow.sku || rawRow['מק"ט'] || '').trim();
  const reg = PRODUCT_MEDIA_REGISTRY[sku] || {};
  const slangAndTechRaw = String(rawRow['סלנג ומילות מפתח לנרמול AI'] || rawRow.keywords || '').trim();
  const [slangPart, techPart] = slangAndTechRaw.split('|').map((s) => String(s || '').trim());
  const keywords = Array.isArray(rawRow.keywords)
    ? rawRow.keywords
    : (slangPart ? slangPart.split(/[,;]+/).map((s) => s.trim()).filter(Boolean) : []);

  return {
    tab: 'מילון_לוגסטי',
    rowNumber: rawRow._row ?? null,
    sku,
    name: String(rawRow['שם מוצר רשמי (קומקס)'] || rawRow.name || '').trim(),
    category: String(rawRow['קטגוריה לוגיסטית'] || rawRow.category || '').trim(),
    unit: String(rawRow['יחידת מידה'] || rawRow.unit || "יח'").trim(),
    pkg: String(rawRow['אריזה'] || rawRow.pkg || '').trim(),
    weightTon: rawRow['משקל בטון'] ?? rawRow.weightTon ?? '',
    technicalInfo: techPart ? techPart.replace(/^מידע טכני:\\s*/i, '').trim() : '',
    rules: String(rawRow['כללי לוגיסטיקה'] || rawRow.rules || '').trim(),
    keywords,
    imageUrl: String(rawRow['תמונה'] || rawRow.imageUrl || reg.imageUrl || '').trim(),
    localImage: String(rawRow.localImage || reg.localImage || (sku ? \`\${sku}.jpg\` : '')).trim(),
    youtubeUrl: String(rawRow['סרטון יוטיוב'] || rawRow.youtubeUrl || reg.youtubeUrl || '').trim()
  };
}

function formatLogisticsProductRowCanvas(prod) {
  const p = enrichLogisticsProductRow(prod);
  const bullets = [
    \`🔢 *מק"ט:* \${p.sku || 'לא צוין'}\`,
    \`📦 *שם מוצר:* \${p.name || 'לא צוין'}\`,
    \`📏 *יחידה:* \${p.unit} | *אריזה:* \${p.pkg || 'תקני'}\`,
    p.weightTon !== '' ? \`⚖️ *משקל:* \${p.weightTon} טון\` : null,
    p.keywords.length ? \`💬 *מילות מפתח:* \${p.keywords.slice(0, 6).join(', ')}\` : null,
    p.rules ? \`📝 *כללי לוגיסטיקה:* \${p.rules}\` : null,
    p.youtubeUrl ? \`🎬 *סרטון יוטיוב:* \${p.youtubeUrl}\` : null
  ].filter(Boolean);

  return formatNoaWhatsAppReply({
    emoji: '📦',
    headline: \`מילון_לוגסטי · \${p.name || p.sku}\`,
    bullets,
    question: 'האם להוסיף את המוצר להזמנה או לחפש מוצר נוסף?'
  });
}

async function fetchLogisticsCatalogRows(query = '') {
  const q = String(query || '').trim().toLowerCase();
  let rows = [];
  try {
    const res = await callSabanBackend('getCatalog', {}, 12000);
    if (res && res.success && Array.isArray(res.rows)) {
      rows = res.rows.map((r) => enrichLogisticsProductRow(r));
    }
  } catch (err) {
    console.warn('⚠️ שגיאה בשליפת getCatalog מ-GAS:', err.message);
  }
  if (!q) return rows;
  return rows.filter((item) => {
    const hay = [item.sku, item.name, item.category, item.unit, item.rules, ...(item.keywords || [])].join(' ').toLowerCase();
    return hay.includes(q);
  });
}`,
    },
    {
      id: 'customer_agent_state',
      order: 5,
      title: 'ניהול שיחות לקוחות, פרומפט v7.1 ומאגר סוכן',
      subtitle: 'handleCustomerAgentMessage, טעינת prompt_v71.md, מצבי סשן, אמא/חברים ושמירת noa-agent.json',
      code: `// ==============================================================================
// ניהול שיחות לקוחות (מסלולי 1/2/3), טעינת prompt_v71.md ומאגר noa-agent.json
// ==============================================================================
const NOA_PROMPT_FILE = process.env.NOA_PROMPT_FILE || path.join(__dirname, 'data', 'prompt_v71.md');
const AGENT_DATA_FILE = path.join(__dirname, 'data', 'noa-agent.json');
const AGENT_HOURS = process.env.AGENT_HOURS || '${escapeJsSingle(env.agentHours)}';
const AGENT_FULL_DAYS = process.env.AGENT_FULL_DAYS || '${escapeJsSingle(env.agentFullDays)}';
let noaSystemPrompt = \`${embeddedPromptCode}\`;

function reloadNoaPrompt() {
  try {
    if (fs.existsSync(NOA_PROMPT_FILE)) {
      noaSystemPrompt = fs.readFileSync(NOA_PROMPT_FILE, 'utf8');
      return true;
    }
  } catch (_) {}
  return false;
}
reloadNoaPrompt();

let agentState = {
  commandMode: 'scheduled',
  customerProfiles: {},
  friendsList: [],
  knowledge: [],
  customerInquiries: [],
  harelTasks: [],
  chatMutes: {}
};

function loadAgentState() {
  try {
    const dir = path.dirname(AGENT_DATA_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(AGENT_DATA_FILE)) {
      agentState = { ...agentState, ...JSON.parse(fs.readFileSync(AGENT_DATA_FILE, 'utf8')) };
    }
  } catch (err) {
    console.warn('⚠️ שגיאה בקריאת noa-agent.json:', err.message);
  }
}

function saveAgentState() {
  try {
    fs.writeFileSync(AGENT_DATA_FILE, JSON.stringify(agentState, null, 2), 'utf8');
  } catch (err) {
    console.error('❌ שגיאה בשמירת noa-agent.json:', err.message);
  }
}
loadAgentState();
globalThis.agentState = agentState;

const customerSessionState = new Map();
const SESSION_TTL_MS = 30 * 60 * 1000;
function getCustomerStage(chatId) {
  const rec = customerSessionState.get(chatId);
  if (!rec || Date.now() - rec.updatedAt > SESSION_TTL_MS) {
    customerSessionState.delete(chatId);
    return null;
  }
  return rec.stage;
}
function setCustomerStage(chatId, stage) {
  customerSessionState.set(chatId, { stage, updatedAt: Date.now() });
}

function normPhoneForApi(p) {
  const d = String(p || '').replace(/\\D/g, '');
  if (d.startsWith('972')) return d;
  if (d.startsWith('0')) return '972' + d.slice(1);
  if (d.length === 9) return '972' + d;
  return d;
}

const recentOutgoingTexts = new Set();
function registerNoaOutgoingMessage(text) {
  if (!text) return;
  const sig = String(text).slice(0, 80);
  recentOutgoingTexts.add(sig);
  setTimeout(() => recentOutgoingTexts.delete(sig), 20000);
}

const CANVAS_SYNC_URL = (process.env.CANVAS_SYNC_URL || 'http://localhost:3000').replace(/\\/$/, '');
const liveMessagesBuffer = [];
const liveChatStates = new Map();
const takeoverChatModes = new Map();
const localSseClients = new Set();
const processedOutboxIds = new Set();
let cloudHotReloadRevision = 0;
let cloudNoaAutoReplyEnabled = true;
let canvasHttp404CooldownUntil = 0;

function sanitizeFirebaseKey(key) {
  return String(key || '').replace(/[.#$\\[\\]]/g, '_');
}

function broadcastLocalSse(event, data) {
  const frame = 'event: ' + event + '\\ndata: ' + JSON.stringify(data) + '\\n\\n';
  for (const r of localSseClients) {
    try { r.write(frame); } catch { localSseClients.delete(r); }
  }
}

async function syncEventToCanvasAndFirebase(payload) {
  if (!payload || !payload.chatId || !payload.text) return null;
  const nowTs = Date.now();
  const msgEntry = {
    id: payload.waMessageId || ('msg_' + nowTs),
    chatId: payload.chatId,
    text: payload.text,
    meta: {
      sender: payload.senderName || payload.phone || payload.chatId,
      role: payload.role || 'customer',
      timestamp: nowIL().hm,
      ts: nowTs,
      readStatus: payload.readStatus || (payload.role === 'customer' ? 'delivered' : 'sent'),
      acked: typeof payload.acked === 'boolean' ? payload.acked : payload.role !== 'customer',
      source: payload.source || 'WhatsApp חי',
      chatType: payload.chatType || (String(payload.chatId).includes('@g.us') ? 'dispatch_group' : 'private'),
      waMessageId: payload.waMessageId,
      blocked: Boolean(payload.blocked),
      blockReason: payload.blockReason
    }
  };
  liveMessagesBuffer.push(msgEntry);
  if (liveMessagesBuffer.length > 250) liveMessagesBuffer.shift();
  const chatSnap = { chatId: payload.chatId, lastMessageText: payload.text, lastMessageTs: nowTs, lastRamiTs: payload.role === 'rami' ? nowTs : (liveChatStates.get(payload.chatId)?.lastRamiTs || 0) };
  liveChatStates.set(payload.chatId, chatSnap);
  broadcastLocalSse('message_added', { chatId: payload.chatId, message: msgEntry, chat: chatSnap });

  const canvasTask = Date.now() < canvasHttp404CooldownUntil
    ? Promise.resolve()
    : fetch(\`\${CANVAS_SYNC_URL}/api/whatsapp-bridge/sync\`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }).then((r) => { if (r.status === 404) canvasHttp404CooldownUntil = Date.now() + 60000; }).catch(() => {});

  await Promise.allSettled([
    canvasTask,
    FIREBASE_RTDB_URL
      ? fetch(\`\${FIREBASE_RTDB_URL.replace(/\\/$/, '')}/messages/\${sanitizeFirebaseKey(payload.chatId)}/\${sanitizeFirebaseKey(msgEntry.id)}.json\`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(msgEntry)
        }).catch(() => {})
      : Promise.resolve()
  ]);
  return msgEntry;
}

async function syncAckToCanvasAndFirebase(chatId, waMessageId, readStatus) {
  if (!chatId || !waMessageId || !readStatus || Date.now() < canvasHttp404CooldownUntil) return;
  await fetch(\`\${CANVAS_SYNC_URL}/api/whatsapp-bridge/ack\`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chatId, waMessageId, readStatus })
  }).then((r) => { if (r.status === 404) canvasHttp404CooldownUntil = Date.now() + 60000; }).catch(() => {});
}

function isChatTakeoverActive(chatId) {
  if (!cloudNoaAutoReplyEnabled) return true;
  const rec = takeoverChatModes.get(chatId);
  const mode = typeof rec === 'string' ? rec : rec?.workMode;
  return mode === 'takeover' || mode === 'readonly';
}

function startCloudHotReloadPoller() {
  const hotReloadUrl = process.env.NOA_STUDIO_HOT_RELOAD_URL || \`\${CANVAS_SYNC_URL}/api/hot-reload\`;
  setInterval(async () => {
    if (Date.now() < canvasHttp404CooldownUntil) return;
    try {
      const res = await fetch(hotReloadUrl);
      if (res.status === 404) {
        canvasHttp404CooldownUntil = Date.now() + 60000;
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.ok) {
        if (data.cloudConfig && data.cloudConfig.systemPrompt) noaSystemPrompt = data.cloudConfig.systemPrompt;
        if (data.cloudConfig && typeof data.cloudConfig.noaAutoReplyEnabled === 'boolean') {
          cloudNoaAutoReplyEnabled = data.cloudConfig.noaAutoReplyEnabled;
        }
        if (Array.isArray(data.chatModes)) {
          takeoverChatModes.clear();
          for (const item of data.chatModes) {
            if (item && item.chatId) takeoverChatModes.set(item.chatId, item);
          }
        }
        if (Array.isArray(data.pendingOutbox) && typeof isNoaReady !== 'undefined' && isNoaReady && clientNoa) {
          for (const outItem of data.pendingOutbox) {
            if (outItem?.status === 'pending' && !processedOutboxIds.has(outItem.id) && !isHarelBlocked(outItem.chatId)) {
              processedOutboxIds.add(outItem.id);
              registerNoaOutgoingMessage(outItem.text);
              const sent = await clientNoa.sendMessage(outItem.chatId, outItem.text, { sendSeen: false }).catch(() => null);
              fetch(\`\${CANVAS_SYNC_URL}/api/whatsapp-bridge/outbox-ack\`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ outboxId: outItem.id, status: sent ? 'dispatched' : 'failed', waMessageId: sent?.id?._serialized || '' })
              }).catch(() => {});
            }
          }
        }
        if (data.revision > cloudHotReloadRevision) {
          cloudHotReloadRevision = data.revision;
          console.log(\`🔄 Hot Reload #\${cloudHotReloadRevision} הוחל מהענן ללא אתחול\`);
        }
      }
    } catch (_) {}
  }, 6000);
}

async function patchWhatsAppPageCompat(client) {
  try {
    if (!client || !client.pupPage) return;
    await client.pupPage.evaluate(() => {
      const w = window;
      if (typeof w.require === 'function') {
        const mods = ['WAWebStatusRankingGating', 'WAWebStatusRanking', 'WAWebLinkPreview'];
        for (const modName of mods) {
          try {
            const m = w.require(modName);
            if (m && typeof m.canCheckStatusRankingPosterGating !== 'function') {
              m.canCheckStatusRankingPosterGating = () => false;
            }
          } catch (_) {}
        }
      }
      if (w.WWebJS && typeof w.WWebJS.sendMessage === 'function' && !w.WWebJS.__noaPatched) {
        const origSendMessage = w.WWebJS.sendMessage.bind(w.WWebJS);
        w.WWebJS.sendMessage = async (...args) => {
          try {
            return await origSendMessage(...args);
          } catch (err) {
            if (String(err?.message || '').includes('canCheckStatusRankingPosterGating')) {
              const mods = ['WAWebStatusRankingGating', 'WAWebStatusRanking'];
              for (const modName of mods) {
                try {
                  const m = w.require?.(modName);
                  if (m) m.canCheckStatusRankingPosterGating = () => false;
                } catch (_) {}
              }
              return await origSendMessage(...args);
            }
            throw err;
          }
        };
        w.WWebJS.__noaPatched = true;
      }
    }).catch(() => {});
  } catch (_) {}
}

async function sendAsNoa(jid, text, options = {}) {
  if (String(jid || '').includes('@g.us')) {
    console.log('🔇 [חסימת קבוצה הרמטית]: נמנע מענה בקבוצה ' + jid);
    return null;
  }
  if (isHarelBlocked(jid)) {
    console.log('🛑 [חסימת הראל]: נמנע מענה להראל');
    return null;
  }
  if (isChatTakeoverActive(jid)) {
    console.log('✋ [מצב השתלטות ראמי]: נועה מושהית בשיחה ' + jid);
    return null;
  }
  if (text && typeof text === 'string') registerNoaOutgoingMessage(text);
  const activeClient = (typeof isNoaReady !== 'undefined' && isNoaReady && clientNoa) ? clientNoa : clientRami;
  if (!activeClient) throw new Error('אין מופע WhatsApp מחובר');
  const sendOpts = { sendSeen: false, linkPreview: false, ...options };
  let sent = null;
  try {
    sent = await activeClient.sendMessage(jid, text || '', sendOpts);
  } catch (err) {
    if (String(err?.message || '').includes('canCheckStatusRankingPosterGating')) {
      console.warn('⚠️ זוהתה שגיאת WhatsApp Web Gating — מתקן אוטומטית ומנסה שוב...');
      await patchWhatsAppPageCompat(activeClient);
      sent = await activeClient.sendMessage(jid, text || '', sendOpts);
    } else {
      throw err;
    }
  }
  syncEventToCanvasAndFirebase({
    chatId: jid,
    phone: normPhoneForApi(jid),
    senderName: 'נועה AI',
    text: typeof text === 'string' ? text : '[מדיה/קובץ]',
    role: 'noa',
    source: 'נועה AI',
    chatType: 'private',
    waMessageId: sent?.id?._serialized || ('noa_' + Date.now()),
    readStatus: 'sent',
    acked: false
  }).catch(() => {});
  return sent;
}

async function notifyRami(text) {
  const target = NOA_OWNER_JID || '972508860896@c.us';
  return sendAsNoa(target, text);
}

async function broadcastToDispatchGroup(text) {
  if (!DISPATCH_GROUP_ID) return null;
  const activeClient = (typeof isNoaReady !== 'undefined' && isNoaReady && clientNoa) ? clientNoa : clientRami;
  if (!activeClient) return null;
  return activeClient.sendMessage(DISPATCH_GROUP_ID, text, { sendSeen: false });
}

async function sendMediaAssetByKey(jid, assetKey, captionText = '') {
  if (String(jid || '').includes('@g.us') || isHarelBlocked(jid) || isChatTakeoverActive(jid)) {
    return false;
  }
  const url = MEDIA_URLS[assetKey] || '';
  const activeClient = (typeof isNoaReady !== 'undefined' && isNoaReady && clientNoa) ? clientNoa : clientRami;
  if (url && activeClient && typeof MessageMedia !== 'undefined') {
    try {
      const media = await MessageMedia.fromUrl(url, { unsafeMime: true });
      if (captionText) registerNoaOutgoingMessage(captionText);
      const sent = await activeClient.sendMessage(jid, media, { caption: captionText || undefined, sendSeen: false });
      syncEventToCanvasAndFirebase({
        chatId: jid,
        phone: normPhoneForApi(jid),
        senderName: 'נועה AI',
        text: captionText || \`[כרטיס מדיה: \${assetKey}]\`,
        role: 'noa',
        source: \`נועה AI · \${assetKey}\`,
        chatType: 'private',
        waMessageId: sent?.id?._serialized || ('media_' + Date.now()),
        readStatus: 'sent',
        acked: false
      }).catch(() => {});
      return true;
    } catch (err) {
      console.warn('⚠️ שליחת מדיה נכשלה, עובר לגיבוי טקסט:', err.message);
    }
  }
  if (captionText) {
    await sendAsNoa(jid, captionText);
  }
  return false;
}

async function sendProMenuWithWelcomeCard(jid, profile) {
  const menuText = buildDesignedMenuText(profile);
  if (${menuDesign.sendMediaWithMenu ? 'true' : 'false'}) {
    return await sendMediaAssetByKey(jid, '${escapeJsSingle(menuDesign.heroMediaKey)}', menuText);
  }
  await sendAsNoa(jid, menuText);
  return true;
}

async function handleCustomerAgentMessage(msg) {
  const phone = normPhoneForApi((msg.from || '').replace(/@(c\\.us|lid|g\\.us)/g, ''));
  const text = String(msg.body || '').trim();
  if (!text) return;

  syncEventToCanvasAndFirebase({
    chatId: msg.from,
    phone,
    senderName: phone,
    text,
    role: 'customer',
    source: String(msg.from || '').includes('@g.us') ? 'קבוצת סידור' : 'WhatsApp נכנס',
    chatType: String(msg.from || '').includes('@g.us') ? 'dispatch_group' : 'private',
    waMessageId: msg.id?._serialized || ('in_' + Date.now()),
    readStatus: 'delivered',
    acked: true
  }).catch(() => {});

  if (String(msg.from || '').includes('@g.us')) {
    console.log('🔇 [חסימת קבוצה]: נועה מאזינה בשקט בקבוצה ' + msg.from);
    return;
  }
  if (isChatTakeoverActive(msg.from)) {
    console.log('✋ [מצב השתלטות פעיל]: ממתין לטיפול ידני של ראמי עבור ' + msg.from);
    return;
  }

  if (isChameleonSimulator(phone)) {
    const simReply = handleChameleonControl(phone, text);
    if (simReply) {
      await sendAsNoa(msg.from, simReply);
      return;
    }
  }

  if (isHarelBlocked(phone) || isHarelBlocked(msg.from)) {
    console.log(\`🛑 [חסימת הראל פעילה]: נקלטה הודעה מהראל (\${phone}) — נועה לא משיבה לו.\`);
    notifyRami(\`👑 *הודעה מהראל (050-5227724) [נחסם מענה אוטומטי]:*\\n"\${text}"\`).catch(() => {});
    return;
  }

  if (isMomContact(phone)) {
    notifyRami(\`❤️ *הודעה מאמא (\${phone}):*\\n"\${text}"\`).catch(() => {});
  }

  let profile = await callSabanBackend('find_customer', { phone, sender_phone: phone }).catch(() => ({ found: false }));
  profile = applyChameleonProfile(phone, profile);

  if (isFriendContact(phone, profile)) {
    profile = { ...profile, found: true, tier: 'PERSONAL_FRIENDS', isFriend: true };
  }

  if (String(profile.tier || '').toUpperCase() === 'HAREL') return;

  const prodCmd = text.match(/^(?:מוצר|מילון\\s*לוגסטי|פרטי\\s*מוצר)\\s+(.+)$/i);
  if (prodCmd && prodCmd[1]) {
    const rows = await fetchLogisticsCatalogRows(prodCmd[1].trim());
    const reply = rows.length ? formatLogisticsProductRowCanvas(rows[0]) : 'לא נמצא מוצר תואם במילון_לוגסטי.';
    await sendAsNoa(msg.from, reply);
    return;
  }

  const currentStage = getCustomerStage(msg.from);
  if (/^(${menuTriggerRegexStr})$/i.test(text)) {
    setCustomerStage(msg.from, 'ROOT');
    await sendProMenuWithWelcomeCard(msg.from, profile);
    return;
  }

  if (!currentStage || currentStage === 'ROOT') {
${menuRouteBranchesJs}
  }

  if (brainAvailable()) {
    const stagePrefix = currentStage && currentStage !== 'ROOT' ? \`[מסלול פעיל: \${currentStage}] \` : '';
    const reply = await runNoaAutonomousBrain(stagePrefix + text, profile, phone, msg.from);
    if (reply) {
      await sendAsNoa(msg.from, reply);
      return;
    }
  }

  setCustomerStage(msg.from, 'ROOT');
  await sendProMenuWithWelcomeCard(msg.from, profile);
}`,
    },
    {
      id: 'rami_commands',
      order: 6,
      title: 'פקודות שליטה של ראמי (סגור ותקין תחבירית)',
      subtitle: 'isRamiSender, isRamiCommand ו-handleRamiControlCommand שלמים ללא קטיעה',
      code: `// ==============================================================================
// זיהוי וביצוע פקודות שליטה של ראמי (מנהל תפעול)
// ==============================================================================
function isRamiSender(msg) {
  if (!msg) return false;
  if (msg.fromMe) return true;
  const fromClean = onlyDigits(msg.from);
  const authorClean = onlyDigits(msg.author);
  return RAMI_PHONES.some((target) => {
    if (!target) return false;
    if (fromClean === target || authorClean === target) return true;
    if (target.length >= 9) {
      const suf = target.slice(-9);
      return fromClean.endsWith(suf) || authorClean.endsWith(suf);
    }
    return false;
  });
}

function isRamiCommand(bodyText) {
  if (!bodyText || typeof bodyText !== 'string') return false;
  const norm = bodyText.trim().toLowerCase().replace(/[,;?!.״"']+/g, ' ').replace(/\\s+/g, ' ').trim();
  return (
    norm.startsWith('מוצר ') ||
    norm.startsWith('חבר ') ||
    norm.includes('השתקה') ||
    norm.includes('ביטול השתקה') ||
    norm.includes('בוצע') ||
    norm.includes('מסלול') ||
    norm.includes('סרקי מייל') ||
    norm.startsWith('נועה') ||
    norm === 'מצב' ||
    norm === 'סטטוס'
  );
}

async function handleRamiControlCommand(msg) {
  const textTrimmed = String(msg.body || '').trim();
  const textNorm = textTrimmed.toLowerCase().replace(/[,;?!.״"']+/g, ' ').replace(/\\s+/g, ' ').trim();
  const replyTarget = (txt) => sendAsNoa(msg.from || NOA_OWNER_JID, txt);

  const prodMatch = textTrimmed.match(/^(?:מוצר|מילון\\s*לוגסטי|פרטי\\s*מוצר)\\s+(.+)$/i);
  if (prodMatch && prodMatch[1]) {
    const rows = await fetchLogisticsCatalogRows(prodMatch[1].trim());
    await replyTarget(rows.length ? formatLogisticsProductRowCanvas(rows[0]) : 'לא נמצא מוצר תואם במילון_לוגסטי.');
    return true;
  }

  if (textNorm.includes('השתקה') && !textNorm.includes('ביטול')) {
    agentState.commandMode = 'manual_off';
    agentState.allMuted = true;
    saveAgentState();
    await replyTarget('נועה במצב השתקה מלא (סדרנית צל שקטה). בקבוצות שקט מוחלט.');
    return true;
  }

  if (textNorm.includes('ביטול השתקה') || textNorm.includes('חזרי לענות')) {
    agentState.commandMode = 'manual_on';
    agentState.allMuted = false;
    saveAgentState();
    await replyTarget('ההשתקה בוטלה עבור שיחות פרטיות. בקבוצות נשמר שקט מוחלט תמיד.');
    return true;
  }

  if (textNorm.startsWith('בוצע')) {
    agentState.harelTasks = [];
    saveAgentState();
    await replyTarget('✅ כל המשימות סומנו כבוצעו ונסגרו במערכת.');
    return true;
  }

  if (textNorm === 'מצב' || textNorm === 'סטטוס' || textNorm === 'נועה מצב') {
    await replyTarget(\`🫡 *סטטוס נועה AI:*\\n• מצב פיקוד: \${agentState.commandMode} (\${AGENT_HOURS})\\n• מפתחות Gemini זמינים: \${RAW_GEMINI_KEYS.length}\\n• כלים רשומים: \${Object.keys(BRAIN_TOOLS).length}\`);
    return true;
  }

  if (brainAvailable()) {
    const reply = await runBrainLoop({
      system: 'את נועה, העוזרת האישית והמבצעית של ראמי מסארווה. עני בקצרה ודיוק.',
      circle: 'owner',
      historyKey: 'owner',
      userText: textTrimmed,
      ctx: { phone: NOA_OWNER_PHONE, contactName: 'ראמי' }
    });
    if (reply) {
      await replyTarget(reply);
      return true;
    }
  }

  await replyTarget('🫡 קיבלתי, ראמי. איך תרצה שאמשיך?');
  return true;
}`,
    },
    {
      id: 'express_whatsapp_boot',
      order: 7,
      title: 'נתיבי Express, סגירת app.listen ואתחול whatsapp-web.js',
      subtitle: 'נקודות קצה לבדיקה וסימולציה, מאזין פורט שרת, ואתחול clientNoa עם QR וניתוב הודעות',
      code: `// ==============================================================================
// נתיבי Express (app.listen) ואתחול whatsapp-web.js (clientNoa / clientRami)
// ==============================================================================
const PORT = Number(process.env.BRIDGE_PORT || process.env.PORT || ${escapeJsSingle(env.bridgePort)});
const app = express();
app.use(cors());
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

let latestQrDataUrl = '';
let isNoaReady = false;
let isRamiReady = false;
let clientNoa = null;
let clientRami = null;

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'noa-server-v2',
    isNoaReady,
    toolsCount: Object.keys(BRAIN_TOOLS).length,
    geminiKeysCount: RAW_GEMINI_KEYS.length,
    hotReloadRevision: cloudHotReloadRevision,
    canvasSyncUrl: CANVAS_SYNC_URL,
    gasEndpoint: GAS_EXEC_URL,
    hubEndpoint: HUB_URL
  });
});

app.get('/api/status', (_req, res) => {
  res.json({
    ok: true,
    service: 'noa-server-v2',
    whatsappReady: isNoaReady,
    noaAutoReplyEnabled: cloudNoaAutoReplyEnabled,
    hotReloadRevision: cloudHotReloadRevision,
    bufferedMessagesCount: liveMessagesBuffer.length,
    trackedChatsCount: liveChatStates.size,
    tools: Object.keys(BRAIN_TOOLS)
  });
});

app.get('/api/realtime/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  localSseClients.add(res);
  req.on('close', () => localSseClients.delete(res));
});

app.post('/api/chat-mode', (req, res) => {
  const { chatId, workMode, parallelRule } = req.body || {};
  if (!chatId) return res.status(400).json({ ok: false, error: 'missing_chatId' });
  takeoverChatModes.set(chatId, { chatId, workMode: workMode || 'auto', parallelRule: parallelRule || 'silent_when_rami_writes' });
  return res.json({ ok: true });
});

app.get('/api/live-messages', (req, res) => {
  const filterChatId = req.query.chatId ? String(req.query.chatId) : '';
  const items = filterChatId ? liveMessagesBuffer.filter((m) => m.chatId === filterChatId) : liveMessagesBuffer;
  res.json({ ok: true, count: items.length, messages: items.slice(-60) });
});

app.post('/api/send-manual', async (req, res) => {
  try {
    const { chatId, jid, text } = req.body || {};
    const targetJid = String(chatId || jid || '').trim();
    if (!targetJid || !text) return res.status(400).json({ ok: false, error: 'missing_chatId_or_text' });
    if (isHarelBlocked(targetJid)) return res.status(403).json({ ok: false, error: 'HAREL_HARD_BLOCK' });
    const activeClient = (typeof isNoaReady !== 'undefined' && isNoaReady && clientNoa) ? clientNoa : clientRami;
    if (!activeClient) return res.status(503).json({ ok: false, error: 'whatsapp_not_ready' });
    registerNoaOutgoingMessage(text);
    const sent = await activeClient.sendMessage(targetJid, text, { sendSeen: false });
    const waMessageId = sent?.id?._serialized || ('rami_' + Date.now());
    await syncEventToCanvasAndFirebase({
      chatId: targetJid,
      phone: normPhoneForApi(targetJid),
      senderName: 'ראמי מסארווה',
      text,
      role: 'rami',
      source: String(targetJid).includes('@g.us') ? 'ראמי לקבוצת סידור' : 'ראמי ידני',
      chatType: String(targetJid).includes('@g.us') ? 'dispatch_group' : 'private',
      waMessageId,
      readStatus: 'sent',
      acked: false
    });
    return res.json({ ok: true, waMessageId });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/sync-canvas', async (_req, res) => {
  for (const m of liveMessagesBuffer.slice(-20)) {
    await fetch(\`\${CANVAS_SYNC_URL}/api/whatsapp-bridge/sync\`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chatId: m.chatId, text: m.text, role: m.meta?.role || 'customer', senderName: m.meta?.sender, waMessageId: m.meta?.waMessageId })
    }).catch(() => {});
  }
  return res.json({ ok: true, syncedCount: Math.min(20, liveMessagesBuffer.length) });
});

app.get('/api/catalog', async (req, res) => {
  const rows = await fetchLogisticsCatalogRows(String(req.query.q || ''));
  res.json({ ok: true, count: rows.length, rows });
});

app.get('/api/ituran', async (_req, res) => {
  const data = await callSabanBackend('getIturanPto', {});
  res.json({ ok: Boolean(data?.ok), trucks: TRUCK_SPECS, data });
});

app.post('/api/send', async (req, res) => {
  try {
    const { jid, text } = req.body || {};
    if (!jid || !text) return res.status(400).json({ ok: false, error: 'missing_jid_or_text' });
    if (String(jid).includes('@g.us') || isHarelBlocked(jid)) {
      return res.status(403).json({ ok: false, error: 'blocked_by_safety_policy' });
    }
    await sendAsNoa(jid, text);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/qr', (_req, res) => {
  res.json({ ok: true, ready: isNoaReady, qrDataUrl: latestQrDataUrl });
});

function initWhatsAppClients() {
  clientNoa = new Client({
    authStrategy: new LocalAuth({ clientId: 'noa-saban-session' }),
    puppeteer: {
      headless: (process.env.HEADLESS || 'true') === 'true',
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
    }
  });

  clientNoa.on('qr', async (qr) => {
    qrcodeTerminal.generate(qr, { small: true });
    try {
      latestQrDataUrl = await QRCode.toDataURL(qr);
    } catch (_) {}
  });

  clientNoa.on('ready', async () => {
    await patchWhatsAppPageCompat(clientNoa);
    isNoaReady = true;
    console.log('✅ נועה AI v2 מחוברת לוואטסאפ ומסונכרנת לקנבס!');
    startNoaTasksEngine();
  });

  clientNoa.on('message', async (msg) => {
    try {
      if (!msg || !msg.body || msg.fromMe) return;
      if (recentOutgoingTexts.has(String(msg.body).slice(0, 80))) return;

      if (isRamiSender(msg) && isRamiCommand(msg.body)) {
        await handleRamiControlCommand(msg);
        return;
      }

      await handleCustomerAgentMessage(msg);
    } catch (err) {
      console.error('❌ שגיאה בטיפול בהודעה:', err.message);
    }
  });

  clientNoa.on('message_create', async (msg) => {
    try {
      if (!msg || !msg.fromMe || !msg.body) return;
      if (recentOutgoingTexts.has(String(msg.body).slice(0, 80))) return;
      const targetChatId = String(msg.to || msg.from || '');
      if (!targetChatId || targetChatId === 'status@broadcast') return;
      await syncEventToCanvasAndFirebase({
        chatId: targetChatId,
        phone: normPhoneForApi(targetChatId),
        senderName: 'ראמי מסארווה',
        text: String(msg.body).trim(),
        role: 'rami',
        source: String(targetChatId).includes('@g.us') ? 'ראמי לקבוצת סידור' : 'ראמי ידני (WhatsApp)',
        chatType: String(targetChatId).includes('@g.us') ? 'dispatch_group' : 'private',
        waMessageId: msg.id?._serialized || ('fromme_' + Date.now()),
        readStatus: 'sent',
        acked: false
      });
    } catch (_) {}
  });

  clientNoa.on('message_ack', async (msg, ack) => {
    try {
      const waMessageId = msg?.id?._serialized;
      const chatId = String(msg?.to || msg?.from || '');
      if (!waMessageId || !chatId) return;
      const readStatus = ack >= 3 ? 'read' : ack === 2 ? 'delivered' : ack >= 1 ? 'sent' : null;
      if (readStatus) await syncAckToCanvasAndFirebase(chatId, waMessageId, readStatus);
    } catch (_) {}
  });

  clientNoa.initialize().catch((err) => {
    if (String(err?.message || '').includes('EBUSY') || String(err?.message || '').includes('lockfile')) return;
    console.error('❌ אתחול WhatsApp נכשל:', err.message);
  });
}

app.get('/api/tools', (_req, res) => {
  res.json({
    ok: true,
    count: Object.keys(BRAIN_TOOLS).length,
    tools: BRAIN_TOOLS,
    toolsets: BRAIN_TOOLSETS,
    revision: cloudHotReloadRevision
  });
});

app.post('/api/hot-reload-tools', (req, res) => {
  const { tools: nextTools, toolsets: nextToolsets } = req.body || {};
  if (nextTools && typeof nextTools === 'object') {
    for (const [name, def] of Object.entries(nextTools)) {
      if (def && typeof def === 'object') {
        BRAIN_TOOLS[name] = {
          description: String(def.description || ''),
          props: def.props && typeof def.props === 'object' ? def.props : {},
          required: Array.isArray(def.required) ? def.required : []
        };
      }
    }
  }
  if (nextToolsets && typeof nextToolsets === 'object') {
    if (Array.isArray(nextToolsets.customer)) BRAIN_TOOLSETS.customer = nextToolsets.customer;
    if (Array.isArray(nextToolsets.owner)) BRAIN_TOOLSETS.owner = nextToolsets.owner;
  }
  cloudHotReloadRevision += 1;
  return res.json({ ok: true, count: Object.keys(BRAIN_TOOLS).length, revision: cloudHotReloadRevision });
});

app.post('/api/hot-reload-apply', (req, res) => {
  const { systemPrompt: nextPrompt, noaAutoReplyEnabled: nextAuto, takeoverChats } = req.body || {};
  if (typeof nextPrompt === 'string' && nextPrompt.trim()) {
    noaSystemPrompt = nextPrompt;
  }
  if (typeof nextAuto === 'boolean') {
    cloudNoaAutoReplyEnabled = nextAuto;
  }
  if (Array.isArray(takeoverChats)) {
    takeoverChatModes.clear();
    for (const item of takeoverChats) {
      if (item && item.chatId) takeoverChatModes.set(item.chatId, item.workMode);
    }
  }
  cloudHotReloadRevision += 1;
  return res.json({ ok: true, revision: cloudHotReloadRevision });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(\`🚀 שרת נועה AI v2 פעיל על פורט \${PORT}\`);
  startCloudHotReloadPoller();
  if (process.env.DISABLE_WHATSAPP_BOOT !== 'true') {
    initWhatsAppClients();
  }
});`,
    },
  ];

  let currentLine = 1;
  return rawModules.map((mod) => {
    const override = safeModuleOverrides[mod.id];
    const finalCode = typeof override === 'string' ? override : mod.code;
    const lineCount = finalCode.split('\n').length;
    const startLine = currentLine;
    const endLine = currentLine + lineCount - 1;
    currentLine = endLine + 2;

    return {
      ...mod,
      code: finalCode,
      startLine,
      endLine,
      isEdited: typeof override === 'string',
    };
  });
}

export function splitLoadedCodeIntoModules(
  repairedCode: string,
  fileName = 'noa_server_2.mjs'
): CodeModuleBlock[] {
  const lines = repairedCode.replace(/\r\n/g, '\n').split('\n');
  const totalLines = lines.length;
  if (totalLines === 0) return [];

  // Detect major section headers (// ==== or /* ==== or // [Auto-Repair] or // ----------)
  const splitIndices: number[] = [0];
  for (let i = 1; i < totalLines; i++) {
    const trimmed = lines[i].trim();
    const prevTrimmed = lines[i - 1].trim();
    const isMajorBanner =
      /^\/\/\s*={10,}/.test(trimmed) ||
      /^\/\*\s*={10,}/.test(trimmed) ||
      /^\/\/\s*\[Auto-Repair\]/.test(trimmed);

    // Avoid splitting on bottom border of a 3-line banner right after a top border
    const lastSplit = splitIndices[splitIndices.length - 1];
    if (isMajorBanner && i - lastSplit >= 18) {
      // If previous line is blank or closing, include divider at start of new block
      if (!/^\/\/\s*={10,}/.test(prevTrimmed)) {
        splitIndices.push(i);
      }
    }
  }

  // If the file has very few section dividers and is large (>300 lines), split long spans into clean ~220-line blocks
  const balancedSplits: number[] = [0];
  for (let s = 1; s < splitIndices.length; s++) {
    const prev = balancedSplits[balancedSplits.length - 1];
    const curr = splitIndices[s];
    if (curr - prev > 320) {
      let cursor = prev + 220;
      while (curr - cursor > 140) {
        // Snap near a blank line or top-level function boundary if within +-30 lines
        let best = cursor;
        for (let probe = cursor - 25; probe <= Math.min(curr - 20, cursor + 25); probe++) {
          if (/^(?:async\s+)?function\s+|^app\.(?:get|post|listen)\b/.test(lines[probe]?.trim() || '')) {
            best = probe;
            break;
          }
        }
        balancedSplits.push(best);
        cursor = best + 220;
      }
    }
    balancedSplits.push(curr);
  }

  // Also ensure the tail isn't > 320 lines without breaks
  const lastIdx = balancedSplits[balancedSplits.length - 1];
  if (totalLines - lastIdx > 320) {
    let cursor = lastIdx + 220;
    while (totalLines - cursor > 140) {
      let best = cursor;
      for (let probe = cursor - 25; probe <= Math.min(totalLines - 20, cursor + 25); probe++) {
        if (/^(?:async\s+)?function\s+|^app\.(?:get|post|listen)\b/.test(lines[probe]?.trim() || '')) {
          best = probe;
          break;
        }
      }
      balancedSplits.push(best);
      cursor = best + 220;
    }
  }

  const blocks: CodeModuleBlock[] = [];
  for (let b = 0; b < balancedSplits.length; b++) {
    const startIdx = balancedSplits[b];
    const endIdxExclusive = b + 1 < balancedSplits.length ? balancedSplits[b + 1] : totalLines;
    const chunkLines = lines.slice(startIdx, endIdxExclusive);
    const startLine = startIdx + 1;
    const endLine = endIdxExclusive;

    // Infer readable Hebrew/technical title from first meaningful comment/function in chunk
    let title = `בלוק ${b + 1} (${fileName})`;
    let subtitle = `שורות ${startLine}–${endLine} מתוך הקובץ הטעון`;
    for (let k = 0; k < Math.min(8, chunkLines.length); k++) {
      const t = chunkLines[k].trim();
      if (t.includes('[Auto-Repair]')) {
        title = 'בלוק אתחול Express + WhatsApp (הושלם אוטומטית)';
        subtitle = 'הושלם ע"י מנוע התיקון הדטרמיניסטי למניעת קטיעת הרצה';
        break;
      }
      if (t.startsWith('//') && !/^\/\/\s*=+$/.test(t)) {
        const cleanComment = t.replace(/^\/\/\s*/, '').trim();
        if (cleanComment.length > 3) {
          title = cleanComment.slice(0, 64);
          break;
        }
      }
      const fnMatch = t.match(/^(?:async\s+)?function\s+([A-Za-z0-9_$]+)/);
      if (fnMatch) {
        title = `פונקציית ${fnMatch[1]}`;
        break;
      }
    }

    blocks.push({
      id: `loaded_block_${b + 1}`,
      order: b + 1,
      title,
      subtitle,
      code: chunkLines.join('\n'),
      startLine,
      endLine,
      isEdited: false,
    });
  }

  return blocks;
}

export function assembleFullServerCode(
  modules: CodeModuleBlock[],
  joiner: '\n' | '\n\n' = '\n\n'
): string {
  return (Array.isArray(modules) ? modules : []).map((m) => m.code).join(joiner);
}
