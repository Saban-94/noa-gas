import { AutoRepairResult, FileDiagnosticReport, ParsedEnvConfig, ServerToolDef } from '../types/studio';
import { validateJavaScriptSyntax } from './syntaxValidator';
import { autoRepairServerCode } from './autoRepairEngine';

export interface AnalyzedUploadResult {
  report: FileDiagnosticReport;
  envPatch: Partial<ParsedEnvConfig>;
  promptUpdate?: string;
  extractedTools: ServerToolDef[];
  repairedServerCode?: string;
  autoRepairResult?: AutoRepairResult;
}

function parseEnvContent(raw: string): { envPatch: Partial<ParsedEnvConfig>; keysCount: number; duplicatesCount: number } {
  const map: Record<string, string> = {};
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    map[key] = val;
  }

  const envPatch: Partial<ParsedEnvConfig> = {};
  if (map.BRIDGE_PORT || map.PORT) envPatch.bridgePort = map.BRIDGE_PORT || map.PORT;
  if (map.GAS_EXEC_URL) envPatch.gasExecUrl = map.GAS_EXEC_URL;
  if (map.GAS_TOKEN || map.WA_TOKEN || map.API_TOKEN) {
    envPatch.gasToken = map.GAS_TOKEN || map.WA_TOKEN || map.API_TOKEN;
  }
  if (map.HUB_URL) envPatch.hubUrl = map.HUB_URL;
  if (map.HUB_TOKEN) envPatch.hubToken = map.HUB_TOKEN;
  if (map.APPS_SCRIPT_URL) envPatch.workerProxyUrl = map.APPS_SCRIPT_URL;
  if (map.APPS_SCRIPT_TOKEN) envPatch.workerToken = map.APPS_SCRIPT_TOKEN;
  if (map.DISPATCH_GROUP_ID) envPatch.dispatchGroupId = map.DISPATCH_GROUP_ID;
  if (map.UNIFIED_SPREADSHEET_ID) envPatch.unifiedSpreadsheetId = map.UNIFIED_SPREADSHEET_ID;
  if (map.DELIVERY_AUDIT_SPREADSHEET_ID) {
    envPatch.deliveryAuditSpreadsheetId = map.DELIVERY_AUDIT_SPREADSHEET_ID;
  }
  if (map.FIREBASE_RTDB_URL) envPatch.firebaseRtdbUrl = map.FIREBASE_RTDB_URL;
  if (map.MAKE_WEBHOOK_URL) envPatch.makeWebhookUrl = map.MAKE_WEBHOOK_URL;
  if (map.OWNER_PHONE) envPatch.ownerPhone = map.OWNER_PHONE;
  if (map.RAMI_PHONES) envPatch.ramiPhones = map.RAMI_PHONES;
  if (map.HAREL_PHONES) envPatch.harelPhones = map.HAREL_PHONES;
  if (map.MOM_PHONES) envPatch.momPhones = map.MOM_PHONES;
  if (map.CHAMELEON_PHONES) envPatch.chameleonPhones = map.CHAMELEON_PHONES;
  if (map.AGENT_HOURS) envPatch.agentHours = map.AGENT_HOURS;
  if (map.AGENT_FULL_DAYS) envPatch.agentFullDays = map.AGENT_FULL_DAYS;
  if (map.ITURAN_LAST_STOPS_JSON) envPatch.ituranLastStopsJson = map.ITURAN_LAST_STOPS_JSON;
  if (map.DRAFT_MODE) envPatch.draftMode = map.DRAFT_MODE !== 'false';
  if (map.BRAIN_PROVIDER === 'claude' || map.BRAIN_PROVIDER === 'gemini') {
    envPatch.brainProvider = map.BRAIN_PROVIDER;
  }

  const rawKeys = [
    ...(map.GEMINI_API_KEYS || '').split(','),
    ...(map.GEMINI_API_KEY || '').split(','),
    map.GEMINI_BACKUP_KEY || '',
  ]
    .map((s) => s.trim())
    .filter(Boolean);

  const uniqueKeys = new Set(rawKeys);
  const duplicatesCount = Math.max(0, rawKeys.length - uniqueKeys.size);
  if (rawKeys.length > 0) {
    envPatch.geminiKeys = rawKeys;
  }

  return {
    envPatch,
    keysCount: rawKeys.length,
    duplicatesCount,
  };
}

export function analyzeUploadedFile(
  fileName: string,
  content: string,
  currentTools: ServerToolDef[]
): AnalyzedUploadResult {
  const lower = fileName.toLowerCase();
  const linesCount = content.split('\n').length;
  const detectedIssues: string[] = [];
  const appliedFixes: string[] = [];
  const envPatch: Partial<ParsedEnvConfig> = {};
  const extractedTools: ServerToolDef[] = [];
  let extractedKeysCount = 0;
  let duplicateKeysDetected = 0;

  let fileType: FileDiagnosticReport['fileType'] = 'server';
  if (lower.includes('.env') || (!content.includes('import ') && content.includes('=') && content.includes('GEMINI_API'))) {
    fileType = 'env';
  } else if (lower.includes('gas_connector')) {
    fileType = 'gas_connector';
  } else if (lower.includes('check_gas')) {
    fileType = 'check_gas';
  } else if (lower.endsWith('.md') || lower.includes('prompt')) {
    fileType = 'prompt';
  }

  if (fileType === 'env') {
    const parsed = parseEnvContent(content);
    Object.assign(envPatch, parsed.envPatch);
    extractedKeysCount = parsed.keysCount;
    duplicateKeysDetected = parsed.duplicatesCount;

    if (duplicateKeysDetected > 0) {
      detectedIssues.push(`זוהו ${duplicateKeysDetected} מפתחות Gemini כפולים בהגדרות .env`);
      appliedFixes.push('הופעל זיהוי כפילויות בדשבורד המדדים עם אופציית ניקוי אוטומטי');
    }
    if (envPatch.gasExecUrl) {
      appliedFixes.push('סונכרנה כתובת GAS_EXEC_URL והטוקן GAS_TOKEN');
    }
    if (envPatch.ituranLastStopsJson) {
      appliedFixes.push('יובאו נתוני עצירות אחרונות מאיתוראן (ITURAN_LAST_STOPS_JSON)');
    }
  } else if (fileType === 'prompt') {
    appliedFixes.push(`נטען פרומפט מערכת מעודכן (${linesCount} שורות) אל הסימולטור והקוד`);
    return {
      report: {
        fileName,
        fileType,
        linesCount,
        detectedIssues,
        appliedFixes,
        extractedToolsCount: 0,
        extractedKeysCount: 0,
        duplicateKeysDetected: 0,
        timestamp: new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }),
      },
      envPatch,
      promptUpdate: content,
      extractedTools,
    };
  }

  let repairedServerCode: string | undefined;
  let autoRepairResult: AutoRepairResult | undefined;

  if (fileType !== 'env') {
    // JS / MJS analysis (noa_server_2.mjs, gas_connector.mjs, check_gas.mjs)
    const syntax = validateJavaScriptSyntax(content);
    if (!syntax.valid) {
      for (const e of syntax.errors.slice(0, 6)) {
        detectedIssues.push(`שורה ${e.line}: ${e.text}`);
      }
    }

    autoRepairResult = autoRepairServerCode(content, {
      ensureBootBlock: fileType === 'server',
    });
    repairedServerCode = autoRepairResult.repairedCode;

    if (autoRepairResult.repairs.length > 0) {
      for (const r of autoRepairResult.repairs) {
        appliedFixes.push(r.description);
      }
    }

    if (fileType === 'server' && !content.includes('GET_CAPABLE_ACTIONS')) {
      detectedIssues.push('פונקציית callSabanBackend משתמשת ב-POST בלבד (ללא מנוע GET ל-GAS)');
      appliedFixes.push('זמין שדרוג לחיבור GET ישיר מול doGet עם GAS_TOKEN וגיבוי POST');
    }

    if (fileType === 'server' && !/app\.listen\s*\(/.test(content)) {
      detectedIssues.push('חסרה סגירת נתיבי Express ו-app.listen בסוף הקובץ');
    }

    if (fileType === 'server' && !content.includes('new Client(')) {
      detectedIssues.push('חסר אתחול whatsapp-web.js (clientNoa) ונתב הודעות נכנסות');
    }

    // Extract GAS URL & Token if present inside JS
    const gasUrlMatch = content.match(/https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec/);
    if (gasUrlMatch) {
      envPatch.gasExecUrl = gasUrlMatch[0];
      appliedFixes.push('חולצה כתובת GAS_EXEC_URL מתוך הקוד');
    }
    const gasTokenMatch = content.match(/GAS_TOKEN[\s\S]{0,80}?["']([a-zA-Z0-9_]{8,})["']/);
    if (gasTokenMatch) {
      envPatch.gasToken = gasTokenMatch[1];
    }

    // Detect any custom tool names defined in BRAIN_TOOLS that aren't in currentTools
    const brainToolsMatch = content.match(/const\s+BRAIN_TOOLS\s*=\s*\{([\s\S]*?)\n\};/);
    if (brainToolsMatch) {
      const toolKeyMatches = Array.from(brainToolsMatch[1].matchAll(/^\s{2}([a-zA-Z0-9_]+)\s*:\s*\{/gm));
      const existingNames = new Set(currentTools.map((t) => t.name));
      for (const m of toolKeyMatches) {
        const toolName = m[1];
        if (!existingNames.has(toolName)) {
          extractedTools.push({
            id: `imported-${toolName}-${Date.now()}`,
            name: toolName,
            description: `כלי שיובא אוטומטית מהקובץ ${fileName}`,
            circle: 'customer',
            gasAction: toolName,
            gasMethod: 'GET',
            params: [],
            isCore: false,
          });
        }
      }
      if (extractedTools.length > 0) {
        appliedFixes.push(`יובאו ${extractedTools.length} כלים נוספים מהגדרת BRAIN_TOOLS`);
      }
    }
  }

  return {
    report: {
      fileName,
      fileType,
      linesCount,
      detectedIssues,
      appliedFixes,
      extractedToolsCount: extractedTools.length,
      extractedKeysCount,
      duplicateKeysDetected,
      timestamp: new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }),
    },
    envPatch,
    extractedTools,
    repairedServerCode,
    autoRepairResult,
  };
}
