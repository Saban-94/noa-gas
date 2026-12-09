// ==============================================================================
// נועה AI v2 — שרת מאוחד מסונכרן בזמן אמת (noa_server_v2.mjs)
// ח. סבן חומרי בניין (1994) בע"מ | סניף 4 החרש 10, הוד השרון | מנהל: ראמי מסארווה
// סנכרון מלא מול Noa Gas — Canvas Architect v2 (Firebase RTDB + SSE + Hot Reload)
// הרצה: node noa_server_v2.mjs (Node 18+ ESM)
// ==============================================================================
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

const fs = require('fs');
const nodeCrypto = require('crypto');
const express = require('express');
const cors = require('cors');
const qrcodeTerminal = require('qrcode-terminal');
const QRCode = require('qrcode');
const { Client, LocalAuth } = require('whatsapp-web.js');

// ==============================================================================
// 1. טעינת משתני סביבה (.env) והגנות תהליך מפני EBUSY / lockfile של Chromium
// ==============================================================================
(function loadDotEnvFromDisk() {
  const candidates = [
    path.join(__dirname, '.env'),
    path.join(process.cwd(), '.env'),
  ];
  for (const envPath of candidates) {
    try {
      if (!fs.existsSync(envPath)) continue;
      const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eq = line.indexOf('=');
        if (eq <= 0) continue;
        const key = line.slice(0, eq).trim();
        let val = line.slice(eq + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (key && !process.env[key]) {
          process.env[key] = val;
        }
      }
      break;
    } catch (_) {
      // התעלמות משגיאת קריאת .env
    }
  }
})();

function isTransientChromeLockError(err) {
  const msg = String(err && (err.message || err.code || err) ? (err.message || err.code || err) : '');
  return (
    msg.includes('EBUSY') ||
    msg.includes('lockfile') ||
    msg.includes('SingletonLock') ||
    msg.includes('SingletonCookie') ||
    msg.includes('SingletonSocket') ||
    msg.includes('EPERM')
  );
}

process.on('uncaughtException', (err) => {
  if (isTransientChromeLockError(err)) {
    console.warn('⚠️ התעלמות מבוקרת מנעילת קובץ של Chromium (EBUSY/lockfile):', err.message);
    return;
  }
  console.error('❌ Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason) => {
  if (isTransientChromeLockError(reason)) {
    console.warn('⚠️ התעלמות מבוקרת מדחיית נעילת קובץ של Chromium (EBUSY/lockfile)');
    return;
  }
  console.error('❌ Unhandled Rejection:', reason);
});

// ==============================================================================
// 2. קבועים, מספרי ברזל, מפרטי צי ופורמט WhatsApp
// ==============================================================================
const onlyDigits = (v) => String(v || '').replace(/\D/g, '');
const noaSleep = (ms) => new Promise((r) => setTimeout(r, ms));
const csvEnv = (name, def = '') =>
  String(process.env[name] || def)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

function normPhoneForApi(p) {
  const d = onlyDigits(String(p || '').replace(/@.*/, ''));
  if (d.startsWith('972')) return d;
  if (d.startsWith('0')) return '972' + d.slice(1);
  if (d.length === 9) return '972' + d;
  return d;
}

const PORT = Number(process.env.BRIDGE_PORT || process.env.PORT || 3001);
const CANVAS_SYNC_URL = (process.env.CANVAS_SYNC_URL || 'http://localhost:3000').replace(/\/$/, '');
const FIREBASE_RTDB_URL = (
  process.env.FIREBASE_RTDB_URL ||
  'https://saban-ai-drive-default-rtdb.europe-west1.firebasedatabase.app'
).replace(/\/$/, '');
const FIREBASE_RTDB_AUTH = process.env.FIREBASE_RTDB_AUTH || '';
const HOT_RELOAD_URL =
  process.env.NOA_STUDIO_HOT_RELOAD_URL || `${CANVAS_SYNC_URL}/api/hot-reload`;

const OWNER_PHONE = normPhoneForApi(process.env.OWNER_PHONE || '972508861080');
const NOA_OWNER_PHONE = onlyDigits(process.env.EXPECT_NOA_PHONE || '972508860896');
const NOA_OWNER_JID = `${NOA_OWNER_PHONE}@c.us`;
const DISPATCH_GROUP_ID = process.env.DISPATCH_GROUP_ID || '120363428842730390@g.us';

const HAREL_PHONES = csvEnv('HAREL_PHONES', '972505227724,0505227724');
const RAMI_PHONES = csvEnv(
  'RAMI_PHONES',
  '972508860896,0508860896,972508801080,0508801080,140901368230048,46772210659365'
)
  .map(onlyDigits)
  .filter(Boolean);
const MOM_PHONES = csvEnv('MOM_PHONES', '972523402355,0523402355')
  .map(onlyDigits)
  .filter(Boolean);
const CHAMELEON_SIM_PHONES = csvEnv('CHAMELEON_PHONES', OWNER_PHONE);

const AGENT_HOURS = process.env.AGENT_HOURS || '17:30-07:00';
const AGENT_FULL_DAYS = process.env.AGENT_FULL_DAYS || '6';
const NOA_DRAFT_MODE = (process.env.DRAFT_MODE ?? 'true') !== 'false';

function phoneInList(value, list) {
  const d = onlyDigits(String(value || '').replace(/@.*/, ''));
  if (d.length < 7) return false;
  return list.some((p) => {
    const t = onlyDigits(p);
    return t && (d === t || (t.length >= 9 && d.length >= 9 && d.endsWith(t.slice(-9))));
  });
}

function isGroupJid(jid) {
  return String(jid || '').includes('@g.us');
}

function isHarelBlocked(value) {
  return phoneInList(value, HAREL_PHONES);
}

function isMomContact(value) {
  return phoneInList(value, MOM_PHONES);
}

function isChameleonSimulator(phone) {
  return phoneInList(phone, CHAMELEON_SIM_PHONES);
}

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

function formatNoaWhatsAppReply({
  emoji = '👤',
  headline = '',
  bullets = [],
  body = '',
  question = '',
  footer = '',
} = {}) {
  let res = emoji + ' *' + headline + '*\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n';
  if (body) res += body + '\n';
  if (bullets && bullets.length > 0) {
    const icons = [
      '•',
      '📍',
      '📞',
      '🏢',
      '🏷️',
      '🏗️',
      '🤝',
      '🚚',
      '💬',
      '📝',
      '♻️',
      '📅',
      '⏰',
      '🖼️',
      '🎬',
      '📦',
      '⚖️',
      '📏',
      '🔢',
    ];
    const lines = bullets.map((b) => (icons.some((ic) => b.startsWith(ic)) ? b : '• ' + b));
    res += lines.join('\n') + '\n';
  }
  if (footer) res += '\n' + footer + '\n';
  if (question) res += '\n👉 *' + question + '*';
  return res.trim();
}
globalThis.formatNoaWhatsAppReply = formatNoaWhatsAppReply;

function buildDesignedMenuText(profile) {
  const name = String((profile && (profile.firstName || profile.customerName)) || '').trim();
  const known = profile && profile.found !== false && name;
  return [
    'ברוך הבא ל-*ח. סבן חומרי בניין (1994)* 🏗️',
    known ? `שלום ${name} 👋` : 'שלום רב 👋',
    'איך אוכל לעזור לך היום? בחר מסלול:',
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
    '1️⃣ מסלול 1: הזמנה חדשה',
    '2️⃣ מסלול 2: עזרה בהקמת הזמנה',
    '3️⃣ מסלול 3: פנייה פרטית לראמי',
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
    '👉 *השב בספרה 1, 2 או 3* (0 לחזרה לתפריט)',
  ].join('\n');
}

const TRUCK_SPECS = {
  HACHMAT_MERCEDES: {
    id: 'hachmat',
    driver: 'חכמת',
    vehicleName: 'מרצדס מנוף',
    plate: '615-41-002',
    gvw_kg: 26000,
    tare_kg: 13928,
    payload_license_kg: 12072,
    net_safety_limit_kg: 10865,
    conservative_limit_kg: 10200,
    crane_equipped: true,
    crane_model: 'מנוף קדמי דגם מ 572',
  },
  ALI_ISUZU: {
    id: 'ali',
    driver: 'עלי',
    vehicleName: 'איסוזו פלטה (ללא מנוף)',
    plate: '651-51-701',
    gvw_kg: 9950,
    tare_kg: 4993,
    payload_license_kg: 4957,
    net_safety_limit_kg: 4460,
    manual_limit_kg: 2000,
    crane_equipped: false,
    crane_model: 'ללא מנוף (פריקה ידנית / מלגזה)',
  },
};

// ==============================================================================
// 3. שעון ישראל, משימות (tasks.json), פרומפט v7.1 ומצב סוכן (noa-agent.json)
// ==============================================================================
function nowIL() {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jerusalem',
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
    })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value])
  );
  const h = String(+p.hour % 24).padStart(2, '0');
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    hm: `${h}:${p.minute}`,
    min: +h * 60 + +p.minute,
    dow: { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[p.weekday] ?? 0,
  };
}

const fmtILDate = (n) => n.date.split('-').reverse().join('.');
const hm2min = (s) => +String(s).slice(0, 2) * 60 + +String(s).slice(3, 5);
const taskDueToday = (t, n) => (t.dow != null ? t.dow === n.dow : t.dueDate === n.date);

function readJsonSafe(p, fallback) {
  try {
    if (!fs.existsSync(p)) return fallback;
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return fallback;
  }
}

const NOA_DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const NOA_CONFIG = readJsonSafe(path.join(__dirname, 'config.json'), {});
const NOA_TASKS_FILE = path.join(__dirname, 'tasks.json');
const NOA_PROMPT_FILE =
  process.env.NOA_PROMPT_FILE || path.join(__dirname, 'data', 'prompt_v71.md');
const AGENT_DATA_FILE = path.join(__dirname, 'data', 'noa-agent.json');

let noaTasks =
  readJsonSafe(NOA_TASKS_FILE, null) ||
  (NOA_CONFIG.tasks || []).map((t) => ({
    id: nodeCrypto.randomBytes(3).toString('hex'),
    status: 'active',
    ...t,
  }));

function saveNoaTasks() {
  try {
    const tmp = `${NOA_TASKS_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(noaTasks, null, 2), 'utf8');
    fs.renameSync(tmp, NOA_TASKS_FILE);
  } catch (e) {
    console.warn('⚠️ שמירת tasks.json נכשלה:', e.message);
  }
}

let noaSystemPrompt = [
  'NOA AI — SYSTEM PROMPT & OPERATING MANUAL (v7.1)',
  'ארגון: ח. סבן חומרי בניין (1994) בע״מ (סניף 4 החרש 10, הוד השרון) | מנהל: ראמי מסארווה.',
  'תפקיד: סדרנית לוגיסטיקה חכמה, נציגת שירות לקוחות ועוזרת אישית לראמי.',
  '1) דיבור טבעי, קצר וחד בעברית (או ערבית מדוברת בהתאם לפונה). שאלה אחת ממוקדת בכל הודעה.',
  '2) חסימה הרמטית להראל אידלסון (050-5227724): אפס הודעות יוצאות לעולם.',
  '3) שקט מוחלט בקבוצות (@g.us): כולל קבוצת הסידור (120363428842730390@g.us).',
  '4) אין טיפול בתעודות משלוח, מחירים, הנחות או חשבוניות — מעבירים לראמי עם handoff_to_human.',
  '5) אכיפת פקדון 1:1 — בלה גדולה (60002) ומשטח סבן (60060).',
  '6) פריקת מנוף / מעל 4,460 ק״ג -> מרצדס מנוף חכמת (615-41-002, מגבלת בטיחות 10,865 ק״ג). פריקה ידנית קלה עד 4,460 ק״ג -> איסוזו פלטה עלי (651-51-701).',
].join('\n');

function reloadNoaPromptFromDisk() {
  try {
    if (fs.existsSync(NOA_PROMPT_FILE)) {
      noaSystemPrompt = fs.readFileSync(NOA_PROMPT_FILE, 'utf8');
      return true;
    }
  } catch (_) {}
  return false;
}
reloadNoaPromptFromDisk();

let agentState = {
  commandMode: 'scheduled',
  allMuted: false,
  customerProfiles: {},
  friendsList: [],
  knowledge: [],
  customerInquiries: [],
  harelTasks: [],
  chatMutes: {},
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
    const dir = path.dirname(AGENT_DATA_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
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

// ==============================================================================
// 4. שכבת Real-time מול Noa Gas — Canvas Architect v2 & Firebase RTDB + Hot Reload
// ==============================================================================
const MAX_LIVE_BUFFER = 250;
const liveMessagesBuffer = [];
const liveChatStates = new Map();
const chatControlModes = new Map();

let cloudHotReloadRevision = 0;
let cloudHotReloadEnabled = true;
let cloudNoaAutoReplyEnabled = true;
let cloudDefaultParallelRule = 'silent_when_rami_writes';
let cloudBehaviorRules = [
  {
    id: 'rule-harel-block',
    title: 'חסימה הרמטית להראל (050-5227724)',
    instruction: 'אפס הודעות יוצאות להראל אידלסון. כל הודעה נכנסת מתועדת בשקט לראמי בלבד.',
    category: 'guardrail',
    enabled: true,
  },
  {
    id: 'rule-group-silence',
    title: 'שקט מוחלט בקבוצות (@g.us)',
    instruction: 'נועה לעולם אינה שולחת תשובה אוטומטית בתוך קבוצות וואטסאפ כולל קבוצת הסידור.',
    category: 'guardrail',
    enabled: true,
  },
  {
    id: 'rule-deposit-1to1',
    title: 'אכיפת פקדון 1:1 (בלה 60002 / משטח 60060)',
    instruction: 'לכל בלה מתווסף אוטומטית מק"ט פקדון 60002, ולכל משטח שלם מק"ט 60060 ביחס 1:1.',
    category: 'logistics',
    enabled: true,
  },
];

let lastCanvasSyncOk = false;
let lastCanvasSyncAt = '';
let lastFirebaseSyncOk = false;
let lastHotReloadSyncAt = '';
let canvasHttp404CooldownUntil = 0;
let canvasWsConnected = false;
let canvasWsClient = null;
const processedOutboxIds = new Set();
const localSseClients = new Set();

function broadcastLocalSse(event, data) {
  const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of localSseClients) {
    try {
      res.write(frame);
    } catch {
      localSseClients.delete(res);
    }
  }
}

function sendCanvasWs(event, data) {
  try {
    if (canvasWsClient && canvasWsClient.readyState === 1) {
      canvasWsClient.send(JSON.stringify({ event, data }));
      return true;
    }
  } catch (_) {}
  return false;
}

function sanitizeFirebaseKey(key) {
  return String(key || '').replace(/[.#$\[\]]/g, '_');
}

function buildFirebaseUrl(subPath) {
  const cleanPath = String(subPath || '').replace(/^\//, '');
  const authQuery = FIREBASE_RTDB_AUTH
    ? `?auth=${encodeURIComponent(FIREBASE_RTDB_AUTH)}`
    : '';
  return `${FIREBASE_RTDB_URL}/${cleanPath}.json${authQuery}`;
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, redirect: 'follow', signal: controller.signal });
    const rawText = await res.text();
    try {
      const json = JSON.parse(rawText);
      return { __httpOk: res.ok, __status: res.status, ...json };
    } catch {
      const isHtml =
        rawText.includes('<!DOCTYPE html>') || rawText.includes('accounts.google.com');
      return {
        success: false,
        ok: false,
        __httpOk: res.ok,
        status: res.status,
        error: isHtml ? 'google_html_redirect_or_auth' : 'invalid_json',
        raw: rawText.slice(0, 300),
      };
    }
  } catch (err) {
    return {
      success: false,
      ok: false,
      __httpOk: false,
      status: 0,
      error: err.message || String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

function recordLocalChatSnapshot(payload) {
  const chatId = String(payload.chatId);
  const nowTs = Date.now();
  const nowHm = nowIL().hm;
  const msgEntry = {
    id:
      payload.waMessageId ||
      `local-${nowTs}-${Math.random().toString(36).slice(2, 6)}`,
    chatId,
    text: payload.text,
    meta: {
      sender: payload.senderName || payload.phone || chatId,
      role: payload.role || 'customer',
      timestamp: nowHm,
      ts: nowTs,
      readStatus: payload.readStatus || (payload.role === 'customer' ? 'delivered' : 'sent'),
      acked: typeof payload.acked === 'boolean' ? payload.acked : payload.role !== 'customer',
      source: payload.source || 'WhatsApp חי',
      chatType: payload.chatType || (isGroupJid(chatId) ? 'dispatch_group' : 'private'),
      blocked: Boolean(payload.blocked),
      blockReason: payload.blockReason,
      waMessageId: payload.waMessageId,
    },
    ...(payload.productCard ? { productCard: payload.productCard } : {}),
    ...(payload.trace ? { trace: payload.trace } : {}),
  };

  liveMessagesBuffer.push(msgEntry);
  if (liveMessagesBuffer.length > MAX_LIVE_BUFFER) {
    liveMessagesBuffer.splice(0, liveMessagesBuffer.length - MAX_LIVE_BUFFER);
  }

  const prevState = liveChatStates.get(chatId) || {};
  const nextState = {
    ...prevState,
    chatId,
    phone: payload.phone || prevState.phone || normPhoneForApi(chatId),
    name:
      (payload.role === 'customer' && payload.senderName) ||
      prevState.name ||
      payload.phone ||
      chatId,
    tier: payload.tier || prevState.tier || (isGroupJid(chatId) ? 'DISPATCH_GROUP' : 'NEW'),
    chatType: msgEntry.meta.chatType,
    lastMessageText: msgEntry.text,
    lastMessageAt: nowHm,
    lastMessageTs: nowTs,
    lastMessageSource: msgEntry.meta.source,
    ...(payload.role === 'rami' ? { lastRamiTs: nowTs } : {}),
    ...(payload.role === 'customer' ? { lastCustomerTs: nowTs } : {}),
  };
  liveChatStates.set(chatId, nextState);
  return { msgEntry, chatState: nextState };
}

async function syncEventToCanvasAndFirebase(payload) {
  if (!payload || !payload.chatId || !payload.text) return null;
  const { msgEntry, chatState } = recordLocalChatSnapshot(payload);
  const safeKey = sanitizeFirebaseKey(payload.chatId);

  broadcastLocalSse('message_added', {
    chatId: payload.chatId,
    message: msgEntry,
    chat: chatState,
  });

  const wsSent = sendCanvasWs('bridge:sync_message', payload);
  if (wsSent) {
    lastCanvasSyncOk = true;
    lastCanvasSyncAt = nowIL().hm;
  }

  const canvasPromise = (async () => {
    if (wsSent || Date.now() < canvasHttp404CooldownUntil) return wsSent;
    try {
      const res = await fetch(`${CANVAS_SYNC_URL}/api/whatsapp-bridge/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(4500),
      });
      if (res.status === 404) {
        canvasHttp404CooldownUntil = Date.now() + 60000;
        return false;
      }
      if (res.ok) {
        lastCanvasSyncOk = true;
        lastCanvasSyncAt = nowIL().hm;
      }
      return res.ok;
    } catch {
      return false;
    }
  })();

  const firebasePromise = (async () => {
    if (!FIREBASE_RTDB_URL) return false;
    try {
      const msgKey = sanitizeFirebaseKey(msgEntry.id);
      const [r1, r2] = await Promise.all([
        fetch(buildFirebaseUrl(`messages/${safeKey}/${msgKey}`), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(msgEntry),
          signal: AbortSignal.timeout(4500),
        }),
        fetch(buildFirebaseUrl(`chats/${safeKey}`), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chatId: chatState.chatId,
            phone: chatState.phone,
            name: chatState.name,
            tier: chatState.tier,
            chatType: chatState.chatType,
            lastMessageText: chatState.lastMessageText,
            lastMessageAt: chatState.lastMessageAt,
            lastMessageTs: chatState.lastMessageTs,
            lastMessageSource: chatState.lastMessageSource,
          }),
          signal: AbortSignal.timeout(4500),
        }),
      ]);
      lastFirebaseSyncOk = Boolean(r1.ok && r2.ok);
      return lastFirebaseSyncOk;
    } catch {
      return false;
    }
  })();

  await Promise.allSettled([canvasPromise, firebasePromise]);
  return msgEntry;
}

async function syncAckToCanvasAndFirebase(chatId, waMessageId, readStatus) {
  if (!chatId || !waMessageId || !readStatus) return;

  for (const item of liveMessagesBuffer) {
    if (item.chatId === chatId && item.meta?.waMessageId === waMessageId) {
      item.meta.readStatus = readStatus;
      item.meta.acked = readStatus === 'delivered' || readStatus === 'read';
      broadcastLocalSse('message_status_updated', {
        chatId,
        messageId: item.id,
        readStatus,
      });
    }
  }

  const wsAcked = sendCanvasWs('bridge:ack', { chatId, waMessageId, readStatus });
  const canvasAck =
    wsAcked || Date.now() < canvasHttp404CooldownUntil
      ? Promise.resolve()
      : fetch(`${CANVAS_SYNC_URL}/api/whatsapp-bridge/ack`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chatId, waMessageId, readStatus }),
          signal: AbortSignal.timeout(4000),
        })
          .then((r) => {
            if (r.status === 404) canvasHttp404CooldownUntil = Date.now() + 60000;
          })
          .catch(() => {});

  const safeChat = sanitizeFirebaseKey(chatId);
  const safeMsg = sanitizeFirebaseKey(waMessageId);
  const firebaseAck = FIREBASE_RTDB_URL
    ? fetch(buildFirebaseUrl(`messages/${safeChat}/${safeMsg}/meta/readStatus`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(readStatus),
        signal: AbortSignal.timeout(4000),
      }).catch(() => {})
    : Promise.resolve();

  await Promise.allSettled([canvasAck, firebaseAck]);
}

async function deliverOutboxItem(item) {
  if (!item || !item.id || !item.chatId || !item.text) return false;
  if (processedOutboxIds.has(item.id)) return false;
  processedOutboxIds.add(item.id);
  if (processedOutboxIds.size > 500) {
    const oldest = processedOutboxIds.values().next().value;
    if (oldest) processedOutboxIds.delete(oldest);
  }

  const targetJid = String(item.chatId).trim();
  if (isHarelBlocked(targetJid)) {
    sendCanvasWs('bridge:outbox_ack', {
      outboxId: item.id,
      status: 'failed',
      error: 'HAREL_HARD_BLOCK',
    });
    return false;
  }

  if (!clientNoa || !isNoaReady) {
    processedOutboxIds.delete(item.id);
    return false;
  }

  try {
    registerNoaOutgoingMessage(item.text);
    const sent = await clientNoa.sendMessage(targetJid, String(item.text).trim(), {
      sendSeen: false,
    });
    const waMessageId = sent?.id?._serialized || `rami_out_${Date.now()}`;
    const ackPayload = { outboxId: item.id, status: 'dispatched', waMessageId };
    if (!sendCanvasWs('bridge:outbox_ack', ackPayload)) {
      fetch(`${CANVAS_SYNC_URL}/api/whatsapp-bridge/outbox-ack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ackPayload),
        signal: AbortSignal.timeout(3500),
      }).catch(() => {});
    }
    if (FIREBASE_RTDB_URL) {
      fetch(buildFirebaseUrl(`outbox/${sanitizeFirebaseKey(item.id)}/status`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify('dispatched'),
        signal: AbortSignal.timeout(3500),
      }).catch(() => {});
    }
    return true;
  } catch (err) {
    sendCanvasWs('bridge:outbox_ack', {
      outboxId: item.id,
      status: 'failed',
      error: err.message,
    });
    return false;
  }
}

function applyCloudHotReloadPayload(data) {
  if (!data) return false;
  const rev = Number(data.revision || data.hotReloadRevision || 0);
  const cfg = data.cloudConfig || data;
  if (cfg && typeof cfg === 'object') {
    if (typeof cfg.systemPrompt === 'string' && cfg.systemPrompt.trim()) {
      noaSystemPrompt = cfg.systemPrompt;
    }
    if (Array.isArray(cfg.behaviorRules) && cfg.behaviorRules.length > 0) {
      cloudBehaviorRules = cfg.behaviorRules;
    }
    if (typeof cfg.hotReloadEnabled === 'boolean') {
      cloudHotReloadEnabled = cfg.hotReloadEnabled;
    }
    if (typeof cfg.noaAutoReplyEnabled === 'boolean') {
      cloudNoaAutoReplyEnabled = cfg.noaAutoReplyEnabled;
    }
    if (cfg.defaultParallelRule) {
      cloudDefaultParallelRule = cfg.defaultParallelRule;
    }
  }

  if (Array.isArray(data.chatModes)) {
    chatControlModes.clear();
    for (const item of data.chatModes) {
      if (item && item.chatId) {
        chatControlModes.set(item.chatId, {
          workMode: item.workMode || 'auto',
          parallelRule: item.parallelRule || cloudDefaultParallelRule,
          lastRamiTs: Number(item.lastRamiTs || 0),
          lastCustomerTs: Number(item.lastCustomerTs || 0),
        });
      }
    }
  } else if (Array.isArray(data.takeoverChats)) {
    for (const item of data.takeoverChats) {
      if (item && item.chatId) {
        chatControlModes.set(item.chatId, {
          workMode: item.workMode || 'takeover',
          parallelRule: cloudDefaultParallelRule,
          lastRamiTs: 0,
          lastCustomerTs: 0,
        });
      }
    }
  }

  if (Array.isArray(data.pendingOutbox) && data.pendingOutbox.length > 0) {
    for (const outItem of data.pendingOutbox) {
      if (outItem?.status === 'pending') {
        deliverOutboxItem(outItem).catch(() => {});
      }
    }
  }

  if (rev > cloudHotReloadRevision) {
    cloudHotReloadRevision = rev;
    console.log(`🔄 Hot Reload #${cloudHotReloadRevision} סונכרן מהענן בהצלחה`);
  }
  lastHotReloadSyncAt = nowIL().hm;
  return true;
}

async function pullHotReloadState() {
  if (Date.now() >= canvasHttp404CooldownUntil) {
    try {
      const res = await fetch(HOT_RELOAD_URL, {
        method: 'GET',
        signal: AbortSignal.timeout(4500),
      });
      if (res.status === 404) {
        canvasHttp404CooldownUntil = Date.now() + 60000;
      } else if (res.ok) {
        const data = await res.json();
        if (data && data.ok) {
          return applyCloudHotReloadPayload(data);
        }
      }
    } catch (_) {}
  }

  if (FIREBASE_RTDB_URL) {
    try {
      const res = await fetch(buildFirebaseUrl('cloudConfig/current'), {
        method: 'GET',
        signal: AbortSignal.timeout(4500),
      });
      if (res.ok) {
        const fbCfg = await res.json();
        if (fbCfg && typeof fbCfg === 'object') {
          return applyCloudHotReloadPayload(fbCfg);
        }
      }
    } catch (_) {}
  }
  return false;
}

function getWebSocketCtor() {
  if (typeof globalThis.WebSocket === 'function') return globalThis.WebSocket;
  try {
    const wsPkg = require('ws');
    return wsPkg.WebSocket || wsPkg;
  } catch {
    return null;
  }
}

let wsReconnectTimer = null;
function connectCanvasWebSocket() {
  const WsCtor = getWebSocketCtor();
  if (!WsCtor) return;
  if (wsReconnectTimer) {
    clearTimeout(wsReconnectTimer);
    wsReconnectTimer = null;
  }

  try {
    const wsBase = CANVAS_SYNC_URL.replace(/^http/i, 'ws');
    const wsUrl = `${wsBase}/ws/realtime?client=bridge`;
    const ws = new WsCtor(wsUrl);
    canvasWsClient = ws;

    const onOpen = () => {
      canvasWsConnected = true;
      lastCanvasSyncOk = true;
      lastCanvasSyncAt = nowIL().hm;
      sendCanvasWs('bridge:hello', {
        whatsappReady: isNoaReady,
        hotReloadRevision: cloudHotReloadRevision,
        bridgePort: PORT,
      });
      console.log(`🔌 WebSocket מחובר דו-כיוונית אל Canvas (${wsUrl})`);
    };

    const onMessage = (rawData) => {
      try {
        const raw = typeof rawData === 'string' ? rawData : rawData?.data ? String(rawData.data) : String(rawData);
        const parsed = JSON.parse(raw);
        const ev = parsed?.event;
        const data = parsed?.data || {};
        if (ev === 'hot_reload_sync') {
          applyCloudHotReloadPayload(data);
        } else if (ev === 'chat_mode_updated' && data.chatId) {
          const prev = chatControlModes.get(data.chatId) || { lastRamiTs: 0, lastCustomerTs: 0 };
          chatControlModes.set(data.chatId, {
            ...prev,
            workMode: data.workMode || prev.workMode || 'auto',
            parallelRule: data.parallelRule || prev.parallelRule || cloudDefaultParallelRule,
          });
          console.log(`🎛️ מצב שיחה עודכן בזמן אמת: ${data.chatId} -> ${data.workMode}`);
        } else if (ev === 'outbox:send') {
          deliverOutboxItem(data).catch(() => {});
        }
      } catch (_) {}
    };

    const onClose = () => {
      canvasWsConnected = false;
      if (canvasWsClient === ws) canvasWsClient = null;
      if (!wsReconnectTimer) {
        wsReconnectTimer = setTimeout(() => {
          wsReconnectTimer = null;
          connectCanvasWebSocket();
        }, 6000);
      }
    };

    if (typeof ws.addEventListener === 'function') {
      ws.addEventListener('open', onOpen);
      ws.addEventListener('message', onMessage);
      ws.addEventListener('close', onClose);
      ws.addEventListener('error', () => {});
    } else if (typeof ws.on === 'function') {
      ws.on('open', onOpen);
      ws.on('message', onMessage);
      ws.on('close', onClose);
      ws.on('error', () => {});
    }
  } catch (_) {}
}

let hotReloadTimer = null;
function startCloudHotReloadPoller() {
  connectCanvasWebSocket();
  if (hotReloadTimer) return;
  pullHotReloadState().catch(() => {});
  hotReloadTimer = setInterval(() => {
    if (cloudHotReloadEnabled) {
      pullHotReloadState().catch(() => {});
    }
  }, 6000);
}

function evaluateChatAutomationGate(chatId, messageText) {
  if (isGroupJid(chatId)) {
    return {
      allowed: false,
      fillToolsOnly: false,
      reason: 'GROUP_SILENCE',
      detail: 'שקט מוחלט בקבוצות (@g.us) — האזנה ותיעוד בלבד',
    };
  }
  if (isHarelBlocked(chatId)) {
    return {
      allowed: false,
      fillToolsOnly: false,
      reason: 'HAREL_HARD_BLOCK',
      detail: 'חסימה הרמטית להראל אידלסון (050-5227724)',
    };
  }
  if (!cloudNoaAutoReplyEnabled) {
    return {
      allowed: false,
      fillToolsOnly: false,
      reason: 'GLOBAL_AUTO_REPLY_PAUSED',
      detail: 'מענה אוטומטי של נועה מושהה גלובלית מהקנבס',
    };
  }
  if (agentState.allMuted || agentState.commandMode === 'manual_off') {
    return {
      allowed: false,
      fillToolsOnly: false,
      reason: 'ALL_MUTED',
      detail: 'מצב השתקה פעיל בפקודת ראמי',
    };
  }

  const control = chatControlModes.get(chatId);
  const workMode = control?.workMode || 'auto';
  if (workMode === 'takeover') {
    return {
      allowed: false,
      fillToolsOnly: false,
      reason: 'RAMI_TAKEOVER_ACTIVE',
      detail: 'מצב השתלטות של ראמי פעיל בשיחה זו',
    };
  }
  if (workMode === 'readonly') {
    return {
      allowed: false,
      fillToolsOnly: false,
      reason: 'READ_ONLY_MONITOR',
      detail: 'שיחה במצב צפייה בלבד ללא התערבות בוט',
    };
  }

  if (workMode === 'parallel') {
    const localState = liveChatStates.get(chatId);
    const lastRamiTs = Math.max(control?.lastRamiTs || 0, localState?.lastRamiTs || 0);
    const lastCustTs = Math.max(control?.lastCustomerTs || 0, localState?.lastCustomerTs || 0);
    const ramiRecentlyActive = lastRamiTs > 0 && Date.now() - lastRamiTs < 20 * 60 * 1000 && lastRamiTs >= lastCustTs;
    const rule = control?.parallelRule || cloudDefaultParallelRule;

    if (rule === 'fill_tools_only') {
      return {
        allowed: false,
        fillToolsOnly: true,
        reason: 'PARALLEL_TOOLS_ONLY',
        detail: 'כתיבה מקבילית — מילוי כלים ו-Brain Trace בקנבס ללא שליחת מענה ללקוח',
      };
    }

    if (rule === 'silent_when_rami_writes' && ramiRecentlyActive) {
      return {
        allowed: false,
        fillToolsOnly: false,
        reason: 'PARALLEL_RAMI_ACTIVE',
        detail: 'ראמי מטפל כרגע בשיחה — נועה מתאפקת ואינה מתנגשת',
      };
    }

    if (
      rule === 'assist_on_request' &&
      ramiRecentlyActive &&
      !/נועה|מוצר|מק"ט|מק״ט|סיקה|מלט|בלה|מנוף|מילון/i.test(String(messageText || ''))
    ) {
      return {
        allowed: false,
        fillToolsOnly: false,
        reason: 'PARALLEL_WAIT_REQUEST',
        detail: 'כתיבה מקבילית — ממתינה לפנייה מפורשת לנועה או לכלי מוצר',
      };
    }
  }

  return { allowed: true, fillToolsOnly: false, reason: 'AUTO_ACTIVE', detail: 'נועה אוטומטית מאושרת' };
}

// ==============================================================================
// 5. מנגנון זיקית (Chameleon Simulator) וזיהוי חברים
// ==============================================================================
const CHAMELEON_ROLES = {
  קבלן: 'VIP_CONTRACTOR',
  ספק: 'SUPPLIER_LOGISTICS',
  רגיש: 'SENSITIVE_CUSTOMER',
  חבר: 'PERSONAL_FRIENDS',
  לקוח: 'CUSTOMER',
  חדש: 'NEW',
  הנהלה: 'VERED',
};
const chameleonState = new Map();

function handleChameleonControl(phone, text) {
  const t = String(text || '').trim();
  const m = t.match(/^(?:זיקית|תפקיד)\s+(\S+)$/);
  if (m) {
    const role = CHAMELEON_ROLES[m[1]];
    if (!role) {
      return `🦎 תפקידים זמינים: ${Object.keys(CHAMELEON_ROLES).join(' | ')}\nדוגמה: זיקית חבר`;
    }
    chameleonState.set(onlyDigits(phone), role);
    if (role === 'PERSONAL_FRIENDS') {
      return '🤝 עברתי למצב *חבר* אצל נועה (PERSONAL_FRIENDS) — שיחה פתוחה וחמה בלי טקסיות.\nלחזרה: איפוס זיקית';
    }
    return `🦎 עברתי למצב בדיקה: *${m[1]}* (${role}). לחזרה: איפוס זיקית`;
  }
  if (/^(איפוס זיקית|זיקית איפוס)$/.test(t)) {
    chameleonState.delete(onlyDigits(phone));
    return '🦎 מצב זיקית אופס. חזרתי לזיהוי הרגיל של המספר.';
  }
  if (/^מצב זיקית$/.test(t)) {
    return `🦎 מצב נוכחי: ${chameleonState.get(onlyDigits(phone)) || 'ללא (זיהוי רגיל)'}`;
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
      toneRules: 'מצב חבר אצל נועה: דבר בחום, בגובה העיניים, קצר ולעניין, בלי תפריט לקוחות.',
    };
  }
  return {
    ...(profile || {}),
    found: true,
    tier: role,
    firstName: 'בדיקה',
    customerName: `זיקית (${role})`,
    isManagement: role === 'VERED',
  };
}

function isFriendContact(phone, profile) {
  const d = onlyDigits(phone);
  if (chameleonState.get(d) === 'PERSONAL_FRIENDS') return true;
  if (
    profile &&
    (profile.isFriend ||
      profile.tier === 'PERSONAL_FRIENDS' ||
      String(profile.category || '').includes('חבר'))
  ) {
    return true;
  }
  const fList = Array.isArray(agentState.friendsList) ? agentState.friendsList : [];
  return fList.some((f) => onlyDigits(f.phone) && d.endsWith(onlyDigits(f.phone).slice(-9)));
}

// ==============================================================================
// 6. מחבר GAS ראשי (GET לקריאה + POST לכתיבה + Worker Fallback) ומילון_לוגסטי
// ==============================================================================
const GAS_EXEC_URL =
  process.env.GAS_EXEC_URL ||
  'https://script.google.com/macros/s/AKfycbw0rQImt5f_SgrA2Ilqtx1Vk55ckMpn3i0ARnNG3jh2cjQkhe8RXpJ7JjDn1gLzDy4-zA/exec';
const GAS_TOKEN = process.env.GAS_TOKEN || process.env.WA_TOKEN || process.env.API_TOKEN || '';
const HUB_URL =
  process.env.HUB_URL ||
  'https://script.google.com/macros/s/AKfycbw20N2OlhQjjNoXQNdInXVuZKi1hrruR-apnQaJtb8NByNGymABTtyWj3zcr1Qin0kqRg/exec';
const HUB_TOKEN = process.env.HUB_TOKEN || '';
const WORKER_PROXY_URL =
  process.env.APPS_SCRIPT_URL || 'https://noa-mud-e734.hsaban2025.workers.dev/';
const WORKER_TOKEN = process.env.APPS_SCRIPT_TOKEN || process.env.SABAN_KEY || '';

const GET_CAPABLE_ACTIONS = new Set([
  'ping',
  'manifest',
  'getOrders',
  'getLogisticsAuditEvidence',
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
  'getIturanPto',
]);

function mapLegacyActionToGas(action, extra = {}) {
  switch (action) {
    case 'find_customer':
      return {
        gasAction: 'searchCustomers',
        params: {
          q: extra.phone || extra.sender_phone || extra.query || '',
          phone: extra.phone || extra.sender_phone || '',
        },
      };
    case 'get_orders':
      return {
        gasAction: 'getOrders',
        params: {
          phone: extra.phone || '',
          customerNo: extra.customerNo || '',
        },
      };
    case 'getLogisticsDictionary':
      return {
        gasAction: 'getCatalog',
        params: { query: extra.query || '' },
      };
    default:
      return { gasAction: action, params: extra };
  }
}

async function callSabanBackend(action, extra = {}, timeoutMs = 15000) {
  const { gasAction, params } = mapLegacyActionToGas(action, extra);

  if (GET_CAPABLE_ACTIONS.has(gasAction)) {
    const u = new URL(GAS_EXEC_URL);
    u.searchParams.set('action', gasAction);
    if (GAS_TOKEN) u.searchParams.set('token', GAS_TOKEN);
    for (const [k, v] of Object.entries(params || {})) {
      if (
        v !== undefined &&
        v !== null &&
        v !== '' &&
        k !== 'action' &&
        k !== 'token' &&
        k !== 'key'
      ) {
        u.searchParams.set(k, String(v));
      }
    }
    const res = await fetchJsonWithTimeout(u.toString(), { method: 'GET' }, timeoutMs);
    if (res && typeof res.ok === 'undefined') {
      res.ok = Boolean(res.success ?? res.__httpOk);
    }
    if (res && res.ok) return res;

    if (WORKER_PROXY_URL) {
      const workerGetRes = await fetchJsonWithTimeout(
        WORKER_PROXY_URL,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: gasAction,
            token: WORKER_TOKEN || GAS_TOKEN,
            key: WORKER_TOKEN || GAS_TOKEN,
            ...params,
          }),
        },
        timeoutMs
      );
      if (workerGetRes && typeof workerGetRes.ok === 'undefined') {
        workerGetRes.ok = Boolean(workerGetRes.success);
      }
      if (workerGetRes && workerGetRes.ok) return workerGetRes;
    }
    return res;
  }

  const payload = { action: gasAction, token: GAS_TOKEN, ...params };
  const gasPostRes = await fetchJsonWithTimeout(
    GAS_EXEC_URL,
    {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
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
        body: JSON.stringify({
          ...payload,
          token: WORKER_TOKEN || GAS_TOKEN,
          key: WORKER_TOKEN || GAS_TOKEN,
        }),
      },
      timeoutMs
    );
    if (workerRes && typeof workerRes.ok === 'undefined') {
      workerRes.ok = Boolean(workerRes.success);
    }
    return workerRes;
  }

  return gasPostRes;
}

const PRODUCT_MEDIA_REGISTRY = {
  '10002': { imageUrl: process.env.IMG_10002 || '', localImage: '10002.jpg', youtubeUrl: '' },
  '111260': {
    imageUrl: process.env.IMG_111260 || '',
    localImage: '111260.jpg',
    youtubeUrl: 'https://www.youtube.com/watch?v=8p_3zQ7m9kA',
  },
  '19108': {
    imageUrl: process.env.IMG_19108 || '',
    localImage: '19108.jpg',
    youtubeUrl: 'https://www.youtube.com/watch?v=9xL2mR4t1vE',
  },
  '24101': {
    imageUrl: process.env.IMG_24101 || '',
    localImage: '24101.jpg',
    youtubeUrl: 'https://www.youtube.com/watch?v=5kT8nW2p6yQ',
  },
  '50002': { imageUrl: process.env.IMG_50002 || '', localImage: '50002.jpg', youtubeUrl: '' },
};

function enrichLogisticsProductRow(rawRow = {}) {
  const sku = String(
    rawRow['מק"ט (SKU)'] ||
      rawRow['מק״ט (SKU)'] ||
      rawRow.sku ||
      rawRow['מק"ט'] ||
      rawRow.SKU ||
      ''
  ).trim();
  const reg = PRODUCT_MEDIA_REGISTRY[sku] || {};
  const slangAndTechRaw = String(
    rawRow['סלנג ומילות מפתח לנרמול AI'] || rawRow.keywords || ''
  ).trim();
  const [slangPart, techPart] = slangAndTechRaw.split('|').map((s) => String(s || '').trim());
  const keywords = Array.isArray(rawRow.keywords)
    ? rawRow.keywords
    : slangPart
    ? slangPart
        .split(/[,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  return {
    tab: 'מילון_לוגסטי',
    rowNumber: rawRow._row ?? null,
    sku,
    name: String(rawRow['שם מוצר רשמי (קומקס)'] || rawRow.name || sku).trim(),
    category: String(rawRow['קטגוריה לוגיסטית'] || rawRow.category || 'כללי').trim(),
    unit: String(rawRow['יחידת מידה'] || rawRow.unit || "יח'").trim(),
    pkg: String(rawRow['אריזה'] || rawRow.pkg || '').trim(),
    weightTon: rawRow['משקל בטון'] ?? rawRow.weightTon ?? '',
    technicalInfo: techPart ? techPart.replace(/^מידע טכני:\s*/i, '').trim() : '',
    rules: String(rawRow['כללי לוגיסטיקה'] || rawRow.rules || '').trim(),
    keywords,
    imageUrl: String(rawRow['תמונה'] || rawRow.imageUrl || reg.imageUrl || '').trim(),
    localImage: String(
      rawRow.localImage || reg.localImage || (sku ? `${sku}.jpg` : '')
    ).trim(),
    youtubeUrl: String(
      rawRow['סרטון יוטיוב'] || rawRow.youtubeUrl || reg.youtubeUrl || ''
    ).trim(),
  };
}

function formatLogisticsProductRowCanvas(prod) {
  const p = enrichLogisticsProductRow(prod);
  const bullets = [
    `🔢 *מק"ט:* ${p.sku || 'לא צוין'}`,
    `📦 *שם רשמי (קומקס):* ${p.name || 'לא צוין'}`,
    `🏷️ *קטגוריה:* ${p.category || 'כללי'}`,
    `📏 *יחידה:* ${p.unit} | *אריזה:* ${p.pkg || 'תקני'}`,
    p.weightTon !== '' ? `⚖️ *משקל:* ${p.weightTon} טון` : null,
    p.keywords.length ? `💬 *מילות מפתח / סלנג:* ${p.keywords.slice(0, 6).join(', ')}` : null,
    p.rules ? `📝 *כללי לוגיסטיקה:* ${p.rules}` : null,
    p.imageUrl ? `🖼️ *תמונה:* ${p.imageUrl}` : null,
    p.youtubeUrl ? `🎬 *סרטון יוטיוב:* ${p.youtubeUrl}` : null,
  ].filter(Boolean);

  return formatNoaWhatsAppReply({
    emoji: '📦',
    headline: `מילון_לוגסטי · ${p.name || p.sku}`,
    bullets,
    question: 'האם להוסיף את המוצר להזמנה או לחפש מוצר נוסף?',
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
    const hay = [
      item.sku,
      item.name,
      item.category,
      item.unit,
      item.pkg,
      item.rules,
      ...(item.keywords || []),
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });
}

// ==============================================================================
// 7. סט הכלים החדש (BRAIN_TOOLS / BRAIN_TOOLSETS / runBrainTool / runNoaUnifiedBrain)
// ==============================================================================
const RAW_GEMINI_KEYS = Array.from(
  new Set(
    String(process.env.GEMINI_API_KEY || '')
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean)
  )
);
const BRAIN_PROVIDER = (process.env.BRAIN_PROVIDER || 'gemini').toLowerCase();
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const CLAUDE_MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-4-5';
const BRAIN_MAX_HISTORY = 16;
const BRAIN_MAX_ROUNDS = 6;
const brainHistories = new Map();
const injectedOrderKeys = new Map();

function brainAvailable() {
  if (BRAIN_PROVIDER === 'claude') return Boolean(process.env.ANTHROPIC_API_KEY);
  return RAW_GEMINI_KEYS.length > 0;
}

const BRAIN_TOOLS = {
  find_customer: {
    description:
      'מזהה את הלקוח או הקבלן לפי מספר הטלפון המאומת מול טאב לקוחות ב-GAS.',
    props: {},
    required: [],
  },
  get_orders: {
    description:
      'מחזיר הזמנות פתוחות והיסטוריית אספקות עבור הלקוח המזוהה בלבד.',
    props: {
      customerNo: { type: 'string', description: 'מספר לקוח בקומקס (אופציונלי)' },
    },
    required: [],
  },
  lookup_logistics_product: {
    description:
      'מחפש מוצר בטאב מילון_לוגסטי (getCatalog) ומחזיר מק"ט, שם רשמי קומקס, קטגוריה, יחידה, משקל, מילות מפתח, תמונה וסרטון יוטיוב.',
    props: {
      query: { type: 'string', description: 'מק"ט, שם מוצר או סלנג בנייה לחיפוש' },
    },
    required: ['query'],
  },
  inject_order_to_sheet: {
    description:
      'רושם הזמנה מאושרת בגיליון המערכת המאוחדת פעם אחת בלבד (רק אחרי אישור מפורש של הלקוח לסיכום כולל פקדון 1:1 60002/60060).',
    props: {
      customerName: { type: 'string', description: 'שם הלקוח או החברה' },
      address: { type: 'string', description: 'כתובת מדויקת של אתר הפריקה' },
      itemsText: { type: 'string', description: 'פירוט חומרים, כמויות ופקדונות 1:1' },
      unloadingType: {
        type: 'string',
        description: 'אופן הפריקה המבוקש',
        enum: ['מנוף', 'ידני'],
      },
      requestedTime: { type: 'string', description: 'מועד אספקה מבוקש' },
    },
    required: ['customerName', 'address', 'itemsText', 'unloadingType', 'requestedTime'],
  },
  handoff_to_human: {
    description:
      'מעביר פנייה לראמי בנושאי מחיר, הנחות, תעודות משלוח, חשבוניות, תלונות או בקשת נציג.',
    props: {
      reason: { type: 'string', description: 'סיבת ההעברה לראמי' },
      summary: { type: 'string', description: 'תמצית השיחה ב-2 משפטים' },
      privateForRami: { type: 'boolean', description: 'האם זו פנייה פרטית לראמי' },
    },
    required: ['reason', 'summary'],
  },
  get_ituran_pto: {
    description:
      'מושך סטטוס חי מאיתוראן (אירועי PTO מנוף ועצירות אחרונות של חכמת 615-41-002 ועלי 651-51-701).',
    props: {
      plate: { type: 'string', description: 'מספר רישוי אופציונלי (615-41-002 או 651-51-701)' },
    },
    required: [],
  },
  get_sites: {
    description: 'שולף אתרי בנייה פעילים ומאומתים ללקוח מהמערכת המאוחדת.',
    props: {
      customerNo: { type: 'string', description: 'מספר לקוח בקומקס (אופציונלי)' },
    },
    required: [],
  },
  create_task: {
    description: 'יוצר משימת עבודה או משימה פרטית עבור ראמי עם מועד ותזכורת.',
    props: {
      kind: { type: 'string', description: 'סוג המשימה', enum: ['work', 'private'] },
      title: { type: 'string', description: 'כותרת המשימה' },
      dueDate: { type: 'string', description: 'תאריך יעד YYYY-MM-DD' },
      dueTime: { type: 'string', description: 'שעת יעד HH:MM' },
      place: { type: 'string', description: 'מיקום המשימה' },
    },
    required: ['kind', 'title'],
  },
  list_tasks: {
    description: 'מציג את רשימת המשימות הפעילות של ראמי.',
    props: {
      kind: { type: 'string', description: 'סינון סוג משימה', enum: ['work', 'private', 'all'] },
    },
    required: [],
  },
  complete_task: {
    description: 'מסמן משימה של ראמי כבוצעה.',
    props: {
      id: { type: 'string', description: 'מזהה המשימה' },
    },
    required: ['id'],
  },
};

const BRAIN_TOOLSETS = {
  customer: [
    'find_customer',
    'get_orders',
    'lookup_logistics_product',
    'inject_order_to_sheet',
    'handoff_to_human',
    'get_ituran_pto',
    'get_sites',
  ],
  owner: [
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
  ],
};

async function runBrainTool(name, input = {}, ctx = {}) {
  const startedAt = Date.now();
  const allowed = BRAIN_TOOLSETS[ctx.circle || 'customer'] || [];
  if (!allowed.includes(name)) {
    return { ok: false, error: 'not_allowed' };
  }

  let result;
  try {
    switch (name) {
      case 'find_customer': {
        result = await callSabanBackend('find_customer', {
          phone: ctx.phone,
          sender_phone: ctx.phone,
        });
        break;
      }
      case 'get_orders': {
        result = await callSabanBackend('get_orders', {
          phone: ctx.phone,
          customerNo: input.customerNo || '',
        });
        break;
      }
      case 'lookup_logistics_product': {
        const rows = await fetchLogisticsCatalogRows(input.query || '');
        const top = rows[0] || null;
        if (top && ctx.onMatchedProduct) {
          ctx.onMatchedProduct(top);
        }
        result = {
          ok: true,
          count: rows.length,
          products: rows.slice(0, 5),
          canvas: top
            ? formatLogisticsProductRowCanvas(top)
            : 'לא נמצא מוצר תואם במילון_לוגסטי',
        };
        break;
      }
      case 'inject_order_to_sheet': {
        const dedupKey = nodeCrypto
          .createHash('sha256')
          .update(
            [ctx.phone, input.itemsText, input.address, input.requestedTime].join('|')
          )
          .digest('hex')
          .slice(0, 24);
        if (!injectedOrderKeys.has(ctx.phone)) {
          injectedOrderKeys.set(ctx.phone, new Set());
        }
        const seen = injectedOrderKeys.get(ctx.phone);
        if (seen.has(dedupKey)) {
          result = {
            ok: true,
            duplicate: true,
            note: 'ההזמנה כבר נרשמה בגיליון, אין לרשום כפילות.',
          };
          break;
        }
        const res = await callSabanBackend('injectOrder', {
          status: 'ממתין לאישור ראמי',
          senderName: input.customerName,
          senderPhone: ctx.phone,
          address: input.address,
          itemsText: `${input.itemsText} | פריקה: ${input.unloadingType} | מועד מבוקש: ${input.requestedTime}`,
          warehouse: 'סניף 4 החרש 10 הוד השרון',
        });
        if (!res || !res.ok) {
          result = { ok: false, error: res?.error || 'sheet_failed' };
          break;
        }
        seen.add(dedupKey);
        const dispatchText = [
          '🚨 כרטיס הזמנה חדש לסידור 🚨',
          `• לקוח: ${input.customerName} (📞 ${ctx.phone})`,
          `• יעד: ${input.address}`,
          `• פריטים: ${input.itemsText}`,
          `• פריקה מבוקשת: ${input.unloadingType}`,
          `• מועד מבוקש: ${input.requestedTime}`,
        ].join('\n');
        broadcastToDispatchGroup(dispatchText).catch(() => {});
        result = { ok: true, injected: true };
        break;
      }
      case 'handoff_to_human': {
        const tag = input.privateForRami ? '🔒 פנייה פרטית' : '🤝 העברה לראמי';
        await notifyRami(
          `${tag}\n\n• מי: ${ctx.contactName || 'לא ידוע'} (📞 ${ctx.phone})\n• סיבה: ${input.reason}\n• תמצית: ${input.summary}`
        );
        result = { ok: true, handedOff: true };
        break;
      }
      case 'get_ituran_pto': {
        const data = await callSabanBackend('getIturanPto', {
          plate: input.plate || '',
        });
        result = {
          ok: Boolean(data && (data.ok || data.success)),
          trucks: TRUCK_SPECS,
          live: data,
        };
        break;
      }
      case 'get_sites': {
        result = await callSabanBackend('getSites', {
          phone: ctx.phone,
          customerNo: input.customerNo || '',
        });
        break;
      }
      case 'create_task': {
        const t = {
          id: nodeCrypto.randomBytes(3).toString('hex'),
          status: 'active',
          kind: input.kind || 'work',
          title: input.title,
          dueDate: input.dueDate || nowIL().date,
          dueTime: input.dueTime || '',
          place: input.place || '',
          createdAt: new Date().toISOString(),
        };
        noaTasks.push(t);
        saveNoaTasks();
        result = { ok: true, id: t.id, task: t };
        break;
      }
      case 'list_tasks': {
        const k = input.kind && input.kind !== 'all' ? input.kind : null;
        result = {
          ok: true,
          tasks: noaTasks
            .filter((t) => t.status === 'active' && (!k || t.kind === k))
            .map(({ id, kind, title, dueDate, dow, dueTime, place }) => ({
              id,
              kind,
              title,
              dueDate,
              dow,
              dueTime,
              place,
            })),
        };
        break;
      }
      case 'complete_task': {
        const t = noaTasks.find((x) => x.id === input.id);
        if (!t) {
          result = { ok: false, error: 'not_found' };
          break;
        }
        if (t.dow != null) t.lastDoneDate = nowIL().date;
        else t.status = 'done';
        saveNoaTasks();
        result = { ok: true, completedId: t.id };
        break;
      }
      default:
        result = { ok: false, error: 'unknown_tool' };
    }
  } catch (e) {
    console.warn(`⚠️ כלי ${name} נכשל:`, e.message);
    result = { ok: false, error: 'tool_failed', detail: e.message };
  }

  if (Array.isArray(ctx.traceTools)) {
    ctx.traceTools.push({
      name,
      args: input,
      resultSummary: result?.ok === false
        ? `שגיאה: ${result.error || 'failed'}`
        : name === 'lookup_logistics_product'
        ? `נמצאו ${result?.count || 0} תוצאות במילון_לוגסטי`
        : name === 'inject_order_to_sheet'
        ? result?.duplicate
          ? 'מניעת כפילות הזמנה'
          : 'נרשמה הזמנה חדשה + שודרה לסידור'
        : 'הושלם בהצלחה',
      latencyMs: Date.now() - startedAt,
    });
  }

  return result;
}

function toGeminiSchema(s) {
  if (!s || typeof s !== 'object') return s;
  const out = { ...s, type: String(s.type || 'string').toUpperCase() };
  if (s.properties) {
    out.properties = Object.fromEntries(
      Object.entries(s.properties).map(([k, v]) => [k, toGeminiSchema(v)])
    );
  }
  return out;
}

const toolSchema = (t) => ({ type: 'object', properties: t.props, required: t.required });

async function geminiLoop({ system, toolNames, history, userText, ctx }) {
  const decls = toolNames.map((n) => ({
    name: n,
    description: BRAIN_TOOLS[n].description,
    ...(Object.keys(BRAIN_TOOLS[n].props).length
      ? { parameters: toGeminiSchema(toolSchema(BRAIN_TOOLS[n])) }
      : {}),
  }));
  const contents = history.map((h) => ({
    role: h.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: h.text }],
  }));
  contents.push({ role: 'user', parts: [{ text: userText }] });

  for (let round = 0; round < BRAIN_MAX_ROUNDS; round++) {
    let data = null;
    for (const key of RAW_GEMINI_KEYS) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(key)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: system }] },
              contents,
              ...(decls.length ? { tools: [{ functionDeclarations: decls }] } : {}),
              generationConfig: { temperature: 0.3 },
            }),
            signal: AbortSignal.timeout(25000),
          }
        );
        if (res.ok) {
          data = await res.json();
          break;
        }
        console.warn(`Gemini brain HTTP ${res.status} — מנסה מפתח גיבוי`);
      } catch (err) {
        console.warn('Gemini fetch error:', err.message);
      }
    }
    if (!data) return null;
    const parts = data.candidates?.[0]?.content?.parts || [];
    const calls = parts.filter((p) => p.functionCall);
    if (!calls.length) {
      return parts.map((p) => p.text || '').join('').trim() || null;
    }
    contents.push({ role: 'model', parts });
    const responses = [];
    for (const p of calls) {
      const result = await runBrainTool(
        p.functionCall.name,
        p.functionCall.args || {},
        ctx
      );
      responses.push({
        functionResponse: { name: p.functionCall.name, response: { result } },
      });
    }
    contents.push({ role: 'user', parts: responses });
  }
  return null;
}

async function claudeLoop({ system, toolNames, history, userText, ctx }) {
  const tools = toolNames.map((n) => ({
    name: n,
    description: BRAIN_TOOLS[n].description,
    input_schema: toolSchema(BRAIN_TOOLS[n]),
  }));
  const msgs = history.map((h) => ({ role: h.role, content: h.text }));
  msgs.push({ role: 'user', content: userText });

  for (let round = 0; round < BRAIN_MAX_ROUNDS; round++) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': process.env.ANTHROPIC_API_KEY || '',
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: CLAUDE_MODEL,
        max_tokens: 1000,
        system,
        ...(tools.length ? { tools } : {}),
        messages: msgs,
      }),
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    msgs.push({ role: 'assistant', content: data.content });
    if (data.stop_reason !== 'tool_use') {
      return (
        data.content
          .filter((b) => b.type === 'text')
          .map((b) => b.text)
          .join('\n')
          .trim() || null
      );
    }
    const results = [];
    for (const b of data.content.filter((x) => x.type === 'tool_use')) {
      const toolOut = await runBrainTool(b.name, b.input || {}, ctx);
      results.push({
        type: 'tool_result',
        tool_use_id: b.id,
        content: JSON.stringify(toolOut),
      });
    }
    msgs.push({ role: 'user', content: results });
  }
  return null;
}

function brainRuntimeBlock() {
  const n = nowIL();
  const activeRulesLines = (cloudBehaviorRules || [])
    .filter((r) => r.enabled !== false)
    .map((r) => `- ${r.title}: ${r.instruction}`);

  return [
    '--- הנחיות הרצה וכללי ענן פעילים (Hot Reload) ---',
    `- עכשיו: יום ${NOA_DAYS[n.dow]} ${fmtILDate(n)} ${n.hm} (שעון ישראל).`,
    '- מספר הטלפון של הפונה מוזרק על ידי השרת. אין לבקש מספר מגוף ההודעה.',
    '- פקדונות 1:1 חובה: בלה גדולה (60002) לכל בלה; משטח סבן (60060) לכל משטח שלם.',
    '- חלוקת משאיות ומשקל: פריקת מנוף או מעל 4,460 ק״ג -> מרצדס מנוף חכמת (615-41-002, מגבלה 10,865 ק״ג). פריקה ידנית קלה עד 4,460 ק״ג -> איסוזו פלטה עלי (651-51-701).',
    '- לפני inject_order_to_sheet: סיכום מלא ואישור מפורש של הלקוח. כתיבה פעם אחת בלבד.',
    '- מחירים, הנחות, תעודות משלוח, חשבוניות ובקשת נציג: handoff_to_human.',
    '- שאלה אחת בכל הודעה. טקסט וואטסאפ פשוט (*הדגשה*, בלי טבלאות).',
    ...activeRulesLines,
  ].join('\n');
}

async function runNoaUnifiedBrain(text, profile, phone, chatId, opts = {}) {
  const startedAt = Date.now();
  const p = profile || {};
  const circle = opts.circle || 'customer';
  const traceTools = [];
  let matchedProductCard = null;

  const system = [
    noaSystemPrompt,
    '',
    brainRuntimeBlock(),
    '',
    '--- פרופיל פונה נוכחי ---',
    JSON.stringify({
      phone,
      found: Boolean(p.found),
      firstName: p.firstName || '',
      customerName: p.customerName || '',
      customerNo: p.customerNo || '',
      tier: p.tier || 'NEW',
      isFriend: Boolean(p.isFriend),
      toneRules: p.toneRules || '',
      lastAddress: p.lastAddress || '',
    }),
  ].join('\n');

  const historyKey = `${circle}:${chatId}`;
  const hist = brainHistories.get(historyKey) || [];
  const ctx = {
    phone,
    contactName: p.customerName || p.firstName || '',
    circle,
    traceTools,
    onMatchedProduct: (prod) => {
      if (!matchedProductCard) matchedProductCard = prod;
    },
  };

  let reply = null;
  if (brainAvailable()) {
    const loopArgs = {
      system,
      toolNames: BRAIN_TOOLSETS[circle] || [],
      history: hist.slice(-BRAIN_MAX_HISTORY),
      userText: text,
      ctx,
    };
    reply =
      BRAIN_PROVIDER === 'claude'
        ? await claudeLoop(loopArgs)
        : await geminiLoop(loopArgs);
    if (reply) {
      hist.push({ role: 'user', text }, { role: 'assistant', text: reply });
      brainHistories.set(historyKey, hist.slice(-BRAIN_MAX_HISTORY));
    }
  }

  const combinedStr = `${text} ${reply || ''}`;
  const needsCrane = /מנוף|בלה|בלות|חכמת|סומסום|טיט|משטח|מעל\s*4/i.test(combinedStr);

  return {
    reply,
    productCard: matchedProductCard,
    trace: {
      detectedTier: p.tier || (p.found ? 'CUSTOMER' : 'NEW'),
      activeStage: opts.stage || 'ROOT',
      recommendedTruck: needsCrane ? 'hachmat' : 'none',
      toolsTriggered: traceTools,
      guardrailsChecked: [
        { rule: 'חסימת הראל (050-5227724)', passed: true, detail: 'השולח אינו חסום' },
        { rule: 'בדיקת קבוצה (@g.us)', passed: true, detail: 'שיחה פרטית מאושרת' },
      ],
      latencyMs: Date.now() - startedAt,
      modelUsed: BRAIN_PROVIDER === 'claude' ? CLAUDE_MODEL : GEMINI_MODEL,
    },
  };
}

// ==============================================================================
// 8. מנוע משימות וניהול לקוח WhatsApp (`whatsapp-web.js` + `LocalAuth`)
// ==============================================================================
let latestQrDataUrl = '';
let isNoaReady = false;
let clientNoa = null;
const recentOutgoingTexts = new Set();

function registerNoaOutgoingMessage(text) {
  if (!text) return;
  const sig = String(text).slice(0, 80);
  recentOutgoingTexts.add(sig);
  setTimeout(() => recentOutgoingTexts.delete(sig), 20000);
}

let tasksEngineStarted = false;
function startNoaTasksEngine() {
  if (tasksEngineStarted) return;
  tasksEngineStarted = true;
  setInterval(() => {
    const n = nowIL();
    for (const t of noaTasks) {
      if (
        t.status !== 'active' ||
        !t.dueTime ||
        !taskDueToday(t, n) ||
        t.lastRemindedDate === n.date
      ) {
        continue;
      }
      const at = hm2min(t.dueTime);
      if (n.min >= at - (t.leadMin ?? 15) && n.min <= at + 120) {
        t.lastRemindedDate = n.date;
        saveNoaTasks();
        sendAsNoa(
          NOA_OWNER_JID,
          `⏰ ${t.kind === 'private' ? '🔒' : '💼'} *תזכורת משימה:* ${t.title} (${t.dueTime})`,
          { source: 'נועה משימות' }
        ).catch(() => {});
      }
    }
  }, 60 * 1000);
  console.log(`🗂️ מנוע משימות פעיל | משימות: ${noaTasks.length} | טיוטה: ${NOA_DRAFT_MODE}`);
}

async function sendAsNoa(jid, text, metaExtra = {}) {
  const cleanJid = String(jid || '');
  if (isGroupJid(cleanJid)) {
    console.log('🔇 [חסימת קבוצה הרמטית]: נמנע מענה של נועה בקבוצה ' + cleanJid);
    return null;
  }
  if (isHarelBlocked(cleanJid)) {
    console.log('🛑 [חסימת הראל]: נמנעה שליחה להראל');
    return null;
  }
  const control = chatControlModes.get(cleanJid);
  if (!metaExtra.bypassTakeoverGate && (control?.workMode === 'takeover' || control?.workMode === 'readonly')) {
    console.log('✋ [מצב השתלטות/צפייה]: נועה מושתקת בשיחה ' + cleanJid);
    return null;
  }
  if (!clientNoa || !isNoaReady) {
    throw new Error('מנוע WhatsApp של נועה טרם התחבר (ready=false)');
  }

  registerNoaOutgoingMessage(text);
  const sent = await clientNoa.sendMessage(cleanJid, text, { sendSeen: false });
  const waMessageId = sent?.id?._serialized || `noa_${Date.now()}`;

  await syncEventToCanvasAndFirebase({
    chatId: cleanJid,
    phone: normPhoneForApi(cleanJid),
    senderName: metaExtra.senderName || 'נועה AI',
    text,
    role: metaExtra.role || 'noa',
    source: metaExtra.source || 'נועה AI',
    chatType: 'private',
    waMessageId,
    readStatus: 'sent',
    acked: false,
    ...(metaExtra.productCard ? { productCard: metaExtra.productCard } : {}),
    ...(metaExtra.trace ? { trace: metaExtra.trace } : {}),
  });

  return sent;
}

async function notifyRami(text) {
  return sendAsNoa(NOA_OWNER_JID, text, {
    bypassTakeoverGate: true,
    source: 'נועה AI (התראה לראמי)',
  });
}

async function broadcastToDispatchGroup(text) {
  if (!DISPATCH_GROUP_ID || !clientNoa || !isNoaReady) return null;
  registerNoaOutgoingMessage(text);
  const sent = await clientNoa.sendMessage(DISPATCH_GROUP_ID, text, { sendSeen: false });
  await syncEventToCanvasAndFirebase({
    chatId: DISPATCH_GROUP_ID,
    phone: DISPATCH_GROUP_ID,
    senderName: 'מערכת סידור נועה',
    text,
    role: 'system',
    source: 'קבוצת סידור (כרטיס הזמנה)',
    chatType: 'dispatch_group',
    waMessageId: sent?.id?._serialized || `disp_${Date.now()}`,
    readStatus: 'sent',
    acked: false,
  });
  return sent;
}

function isRamiCommand(bodyText) {
  if (!bodyText || typeof bodyText !== 'string') return false;
  const norm = bodyText
    .trim()
    .toLowerCase()
    .replace(/[,;?!.״"']+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (
    norm.startsWith('מוצר ') ||
    norm.startsWith('מילון ') ||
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
  const textNorm = textTrimmed
    .toLowerCase()
    .replace(/[,;?!.״"']+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const targetJid = msg.from || NOA_OWNER_JID;

  const prodMatch = textTrimmed.match(/^(?:מוצר|מילון\s*לוגסטי|פרטי\s*מוצר)\s+(.+)$/i);
  if (prodMatch && prodMatch[1]) {
    const rows = await fetchLogisticsCatalogRows(prodMatch[1].trim());
    const top = rows[0] || null;
    const reply = top
      ? formatLogisticsProductRowCanvas(top)
      : 'לא נמצא מוצר תואם במילון_לוגסטי.';
    await sendAsNoa(targetJid, reply, {
      bypassTakeoverGate: true,
      productCard: top || undefined,
    });
    return true;
  }

  if (textNorm.includes('השתקה') && !textNorm.includes('ביטול')) {
    agentState.commandMode = 'manual_off';
    agentState.allMuted = true;
    saveAgentState();
    await sendAsNoa(
      targetJid,
      '🔇 נועה במצב השתקה מלא (סדרנית צל שקטה). בקבוצות שקט מוחלט תמיד.',
      { bypassTakeoverGate: true }
    );
    return true;
  }

  if (textNorm.includes('ביטול השתקה') || textNorm.includes('חזרי לענות')) {
    agentState.commandMode = 'manual_on';
    agentState.allMuted = false;
    saveAgentState();
    await sendAsNoa(
      targetJid,
      '✅ ההשתקה בוטלה עבור שיחות פרטיות. בקבוצות נשמר שקט מוחלט תמיד.',
      { bypassTakeoverGate: true }
    );
    return true;
  }

  if (textNorm.startsWith('בוצע')) {
    agentState.harelTasks = [];
    saveAgentState();
    await sendAsNoa(targetJid, '✅ המשימות סומנו כבוצעו ונסגרו במערכת.', {
      bypassTakeoverGate: true,
    });
    return true;
  }

  if (textNorm === 'מצב' || textNorm === 'סטטוס' || textNorm === 'נועה מצב') {
    await sendAsNoa(
      targetJid,
      [
        '🫡 *סטטוס נועה AI v2:*',
        `• מצב פיקוד: ${agentState.commandMode} (${AGENT_HOURS})`,
        `• Hot Reload מהענן: #${cloudHotReloadRevision}`,
        `• מפתחות Gemini זמינים: ${RAW_GEMINI_KEYS.length}`,
        `• כלים רשומים: ${Object.keys(BRAIN_TOOLS).length}`,
        `• חיבור Canvas: ${lastCanvasSyncOk ? 'פעיל' : 'ממתין'} | Firebase: ${lastFirebaseSyncOk ? 'פעיל' : 'גיבוי'}`,
      ].join('\n'),
      { bypassTakeoverGate: true }
    );
    return true;
  }

  const brainRes = await runNoaUnifiedBrain(
    textTrimmed,
    { found: true, tier: 'RAMI_COMMANDER', firstName: 'ראמי', customerName: 'ראמי מסארווה' },
    NOA_OWNER_PHONE,
    targetJid,
    { circle: 'owner', stage: 'OWNER_COMMAND' }
  );

  await sendAsNoa(
    targetJid,
    brainRes.reply || '🫡 קיבלתי, ראמי. איך תרצה שאמשיך?',
    {
      bypassTakeoverGate: true,
      productCard: brainRes.productCard || undefined,
      trace: brainRes.trace,
    }
  );
  return true;
}

async function handleCustomerAgentMessage(msg) {
  const chatId = String(msg.from || '');
  const phone = normPhoneForApi(chatId);
  const text = String(msg.body || '').trim();
  if (!chatId || !text) return;

  const isGroup = isGroupJid(chatId);
  const contactName = msg._data?.notifyName || msg.pushName || '';
  const harelCheck = isHarelBlocked(phone) || isHarelBlocked(chatId) || isHarelBlocked(msg.author);

  // סנכרון חי מיידי של כל הודעה נכנסת אל WhatsAppLiveCanvas + Firebase RTDB
  await syncEventToCanvasAndFirebase({
    chatId,
    phone,
    senderName: isGroup ? `${contactName || phone} (קבוצה)` : contactName || phone,
    text,
    role: 'customer',
    source: isGroup ? 'קבוצת סידור' : 'WhatsApp נכנס',
    chatType: isGroup ? 'dispatch_group' : 'private',
    waMessageId: msg.id?._serialized || `in_${Date.now()}`,
    readStatus: 'delivered',
    acked: true,
    blocked: harelCheck,
    ...(harelCheck ? { blockReason: 'HAREL_HARD_BLOCK' } : {}),
  });

  // כלל ברזל: שקט מוחלט בקבוצות (@g.us)
  if (isGroup) {
    console.log(`🔇 [שקט בקבוצות]: נרשמה הודעה בקבוצה ${chatId} לקנבס ללא מענה אוטומטי`);
    return;
  }

  // כלל ברזל: חסימת הראל (050-5227724)
  if (harelCheck) {
    console.log(`🛑 [חסימת הראל]: הודעה מהראל (${phone}) — אפס מענה יוצא, התראה לראמי בלבד.`);
    await syncEventToCanvasAndFirebase({
      chatId,
      phone,
      senderName: 'בקר הגנה runNoaUnifiedBrain',
      text: 'חסימה הרמטית פעילה: נועה לא שלחה תגובה להראל (050-5227724). ההודעה תועדה בשקט לראמי.',
      role: 'system',
      source: 'חסימת מענה (הראל)',
      chatType: 'private',
      blocked: true,
      blockReason: 'HAREL_HARD_BLOCK',
      readStatus: 'read',
      acked: true,
    });
    notifyRami(`👑 *הודעה מהראל (050-5227724) [נחסם מענה אוטומטי]:*\n"${text}"`).catch(() => {});
    return;
  }

  if (isMomContact(phone)) {
    notifyRami(`❤️ *הודעה מאמא (${phone}):*\n"${text}"`).catch(() => {});
  }

  if (isChameleonSimulator(phone)) {
    const simReply = handleChameleonControl(phone, text);
    if (simReply) {
      await sendAsNoa(chatId, simReply, { bypassTakeoverGate: true });
      return;
    }
  }

  // בדיקת מצבי השתלטות / צפייה בלבד / כתיבה מקבילית מה-Canvas
  const gate = evaluateChatAutomationGate(chatId, text);
  if (!gate.allowed && !gate.fillToolsOnly) {
    console.log(`✋ [${gate.reason}]: ${gate.detail} (${chatId})`);
    return;
  }

  // זיהוי פונה מול GAS (GET searchCustomers)
  let profile = await callSabanBackend('find_customer', {
    phone,
    sender_phone: phone,
  }).catch(() => ({ found: false }));

  if (Array.isArray(profile?.rows) && profile.rows.length > 0) {
    const row = profile.rows[0];
    profile = {
      found: true,
      customerNo: row['מספר לקוח'] || row.customerNo || '',
      customerName: row['שם לקוח'] || row.customerName || contactName,
      firstName: String(row['שם לקוח'] || row.firstName || contactName || '').split(' ')[0],
      tier: row['סיווג'] || row.tier || 'CUSTOMER',
      lastAddress: row['כתובת'] || row.address || '',
    };
  }

  profile = applyChameleonProfile(phone, profile);
  if (isFriendContact(phone, profile)) {
    profile = { ...profile, found: true, tier: 'PERSONAL_FRIENDS', isFriend: true };
  }
  if (String(profile.tier || '').toUpperCase() === 'HAREL') {
    return;
  }

  // מצב מילוי כלים בלבד (כתיבה מקבילית): מפעיל מוח ושולח Trace ל-Canvas בלבד בלי לשלוח ללקוח
  if (gate.fillToolsOnly) {
    const silentRes = await runNoaUnifiedBrain(text, profile, phone, chatId, {
      circle: 'customer',
      stage: getCustomerStage(chatId) || 'PARALLEL_TOOLS_ONLY',
    });
    await syncEventToCanvasAndFirebase({
      chatId,
      phone,
      senderName: 'נועה AI (עוזר מקבילי לראמי)',
      text: `🔍 *טיוטת כלי מוח לראמי (לא נשלח ללקוח):*\n${silentRes.reply || 'בוצעה שליפת כלים ברקע'}`,
      role: 'system',
      source: 'כתיבה מקבילית (כלים בלבד)',
      chatType: 'private',
      productCard: silentRes.productCard || undefined,
      trace: silentRes.trace,
    });
    return;
  }

  // שליפת מוצר מהירה מ-מילון_לוגסטי
  const prodCmd = text.match(/^(?:מוצר|מילון\s*לוגסטי|פרטי\s*מוצר)\s+(.+)$/i);
  if (prodCmd && prodCmd[1]) {
    const rows = await fetchLogisticsCatalogRows(prodCmd[1].trim());
    const top = rows[0] || null;
    const reply = top
      ? formatLogisticsProductRowCanvas(top)
      : 'לא נמצא מוצר תואם במילון_לוגסטי.';
    await sendAsNoa(chatId, reply, {
      productCard: top || undefined,
      trace: {
        detectedTier: profile.tier || 'CUSTOMER',
        activeStage: 'CATALOG_LOOKUP',
        recommendedTruck: 'none',
        toolsTriggered: [
          {
            name: 'lookup_logistics_product',
            args: { query: prodCmd[1].trim() },
            resultSummary: top ? `נמצא מק״ט ${top.sku}` : 'ללא התאמה',
            latencyMs: 90,
          },
        ],
        guardrailsChecked: [{ rule: 'מילון_לוגסטי חי', passed: true, detail: 'getCatalog GET' }],
        latencyMs: 95,
        modelUsed: 'gas-catalog-direct',
      },
    });
    return;
  }

  const currentStage = getCustomerStage(chatId);
  if (/^(0|תפריט|התחל|חזור|שלום|היי|הי|בוקר טוב)$/i.test(text) && !profile.isFriend) {
    setCustomerStage(chatId, 'ROOT');
    await sendAsNoa(chatId, buildDesignedMenuText(profile));
    return;
  }

  if (!currentStage || currentStage === 'ROOT') {
    if (/^[1１]$/.test(text)) {
      setCustomerStage(chatId, 'NEW_ORDER');
      await sendAsNoa(
        chatId,
        'מצוין 🏗️ *מסלול 1: הזמנה חדשה* — כתוב לי את שם האתר/כתובת ורשימת החומרים המבוקשת.'
      );
      return;
    }
    if (/^[2２]$/.test(text)) {
      setCustomerStage(chatId, 'ASSISTED_ORDER');
      await sendAsNoa(
        chatId,
        'בשמחה 🛠️ *מסלול 2: עזרה בהקמת הזמנה* — לאיזה שלב עבודה או מוצר אתה צריך הכוונה?'
      );
      return;
    }
    if (/^[3３]$/.test(text)) {
      setCustomerStage(chatId, 'RAMI_PRIVATE_MENU');
      await sendAsNoa(
        chatId,
        '👨‍💼 *מסלול 3: פנייה פרטית לראמי* — השב 1 לקביעת פגישה בסניף החרש 10 / התלמיד 6 או כתוב הודעה ואעביר לראמי.'
      );
      return;
    }
  }

  const stagePrefix =
    currentStage && currentStage !== 'ROOT' ? `[מסלול פעיל: ${currentStage}] ` : '';
  const brainRes = await runNoaUnifiedBrain(stagePrefix + text, profile, phone, chatId, {
    circle: 'customer',
    stage: currentStage || 'ROOT',
  });

  if (brainRes.reply) {
    await sendAsNoa(chatId, brainRes.reply, {
      productCard: brainRes.productCard || undefined,
      trace: brainRes.trace,
    });
    return;
  }

  setCustomerStage(chatId, 'ROOT');
  await sendAsNoa(chatId, buildDesignedMenuText(profile));
}

// ==============================================================================
// 9. שרת Express (app.listen) ו-Boot בטוח של whatsapp-web.js (LocalAuth)
// ==============================================================================
const app = express();
app.use(cors());
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'noa-server-v2',
    isNoaReady,
    toolsCount: Object.keys(BRAIN_TOOLS).length,
    geminiKeysCount: RAW_GEMINI_KEYS.length,
    hotReloadRevision: cloudHotReloadRevision,
    noaAutoReplyEnabled: cloudNoaAutoReplyEnabled,
    canvasWsConnected,
    canvasSyncUrl: CANVAS_SYNC_URL,
    firebaseRtdbUrl: FIREBASE_RTDB_URL,
    gasEndpoint: GAS_EXEC_URL,
    hubEndpoint: HUB_URL,
  });
});

app.get('/api/status', (_req, res) => {
  res.json({
    ok: true,
    service: 'noa-server-v2',
    whatsappReady: isNoaReady,
    hasQrPending: Boolean(latestQrDataUrl && !isNoaReady),
    commandMode: agentState.commandMode,
    allMuted: Boolean(agentState.allMuted),
    noaAutoReplyEnabled: cloudNoaAutoReplyEnabled,
    hotReloadRevision: cloudHotReloadRevision,
    lastHotReloadSyncAt,
    canvasWsConnected,
    lastCanvasSyncOk,
    lastCanvasSyncAt,
    lastFirebaseSyncOk,
    trackedChatsCount: liveChatStates.size,
    bufferedMessagesCount: liveMessagesBuffer.length,
    controlledChatsCount: chatControlModes.size,
    trucks: TRUCK_SPECS,
    tools: Object.keys(BRAIN_TOOLS),
  });
});

app.get('/api/realtime/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  localSseClients.add(res);
  const keepalive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepalive);
    }
  }, 25000);
  req.on('close', () => {
    clearInterval(keepalive);
    localSseClients.delete(res);
  });
});

app.post('/api/chat-mode', (req, res) => {
  const { chatId, workMode, parallelRule } = req.body || {};
  if (!chatId) return res.status(400).json({ ok: false, error: 'missing_chatId' });
  const prev = chatControlModes.get(chatId) || { lastRamiTs: 0, lastCustomerTs: 0 };
  chatControlModes.set(chatId, {
    ...prev,
    workMode: workMode || prev.workMode || 'auto',
    parallelRule: parallelRule || prev.parallelRule || cloudDefaultParallelRule,
  });
  return res.json({ ok: true, chatId, control: chatControlModes.get(chatId) });
});

app.get('/api/live-messages', (req, res) => {
  const filterChatId = req.query.chatId ? String(req.query.chatId) : '';
  const limit = Math.min(250, Math.max(1, Number(req.query.limit || 60)));
  const filtered = filterChatId
    ? liveMessagesBuffer.filter((m) => m.chatId === filterChatId)
    : liveMessagesBuffer;
  res.json({
    ok: true,
    count: filtered.length,
    chats: Array.from(liveChatStates.values()),
    messages: filtered.slice(-limit),
  });
});

app.post('/api/send-manual', async (req, res) => {
  try {
    const { chatId, jid, text, senderName = 'ראמי מסארווה' } = req.body || {};
    const targetJid = String(chatId || jid || '').trim();
    if (!targetJid || !text || typeof text !== 'string') {
      return res.status(400).json({ ok: false, error: 'missing_chatId_or_text' });
    }
    if (isHarelBlocked(targetJid)) {
      return res.status(403).json({
        ok: false,
        error: 'HAREL_HARD_BLOCK',
        message: 'חסימה הרמטית להראל אידלסון (050-5227724)',
      });
    }
    if (!clientNoa || !isNoaReady) {
      return res.status(503).json({
        ok: false,
        error: 'whatsapp_not_ready',
        message: 'לקוח WhatsApp טרם התחבר',
      });
    }

    registerNoaOutgoingMessage(text);
    const sent = await clientNoa.sendMessage(targetJid, text.trim(), { sendSeen: false });
    const waMessageId = sent?.id?._serialized || `rami_${Date.now()}`;
    const isGroup = isGroupJid(targetJid);

    const synced = await syncEventToCanvasAndFirebase({
      chatId: targetJid,
      phone: normPhoneForApi(targetJid),
      senderName,
      text: text.trim(),
      role: 'rami',
      source: isGroup ? 'ראמי לקבוצת סידור' : 'ראמי ידני',
      chatType: isGroup ? 'dispatch_group' : 'private',
      waMessageId,
      readStatus: 'sent',
      acked: false,
    });

    return res.json({ ok: true, waMessageId, message: synced });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/sync-canvas', async (_req, res) => {
  const pulled = await pullHotReloadState();
  const recent = liveMessagesBuffer.slice(-25);
  let pushedCount = 0;

  for (const m of recent) {
    try {
      const r = await fetch(`${CANVAS_SYNC_URL}/api/whatsapp-bridge/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chatId: m.chatId,
          phone: normPhoneForApi(m.chatId),
          senderName: m.meta?.sender,
          text: m.text,
          role: m.meta?.role || 'customer',
          source: m.meta?.source,
          chatType: m.meta?.chatType,
          waMessageId: m.meta?.waMessageId,
          readStatus: m.meta?.readStatus,
          acked: m.meta?.acked,
          blocked: m.meta?.blocked,
          blockReason: m.meta?.blockReason,
          productCard: m.productCard,
          trace: m.trace,
        }),
        signal: AbortSignal.timeout(4000),
      });
      if (r.ok) pushedCount += 1;
    } catch (_) {}
  }

  return res.json({
    ok: true,
    hotReloadPulled: pulled,
    hotReloadRevision: cloudHotReloadRevision,
    pushedMessagesCount: pushedCount,
    canvasSyncUrl: CANVAS_SYNC_URL,
    firebaseRtdbUrl: FIREBASE_RTDB_URL,
  });
});

app.post('/api/hot-reload-apply', (req, res) => {
  applyCloudHotReloadPayload(req.body || {});
  cloudHotReloadRevision += 1;
  return res.json({ ok: true, revision: cloudHotReloadRevision });
});

app.get('/api/qr', (_req, res) => {
  res.json({ ok: true, ready: isNoaReady, qrDataUrl: latestQrDataUrl });
});

app.get('/api/catalog', async (req, res) => {
  const rows = await fetchLogisticsCatalogRows(String(req.query.q || ''));
  res.json({ ok: true, count: rows.length, rows });
});

app.get('/api/ituran', async (_req, res) => {
  const data = await callSabanBackend('getIturanPto', {});
  res.json({ ok: Boolean(data?.ok), trucks: TRUCK_SPECS, data });
});

function cleanupChromeLocksSafely(sessionDir) {
  const lockNames = ['SingletonLock', 'SingletonSocket', 'SingletonCookie', 'lockfile'];
  for (const name of lockNames) {
    try {
      const target = path.join(sessionDir, name);
      if (fs.existsSync(target)) {
        fs.rmSync(target, { force: true });
      }
    } catch (err) {
      if (!isTransientChromeLockError(err)) {
        console.warn('⚠️ ניקוי נעילת דפדפן:', err.message);
      }
    }
  }
}

function initWhatsAppClients() {
  const authBasePath = process.env.WA_AUTH_PATH || path.join(__dirname, '.wwebjs_auth');
  const sessionFolder = path.join(authBasePath, 'session-noa-saban-session');
  cleanupChromeLocksSafely(sessionFolder);

  clientNoa = new Client({
    authStrategy: new LocalAuth({
      clientId: 'noa-saban-session',
      dataPath: authBasePath,
    }),
    puppeteer: {
      headless: (process.env.HEADLESS || 'true') === 'true',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
      ],
    },
  });

  clientNoa.on('qr', async (qr) => {
    qrcodeTerminal.generate(qr, { small: true });
    try {
      latestQrDataUrl = await QRCode.toDataURL(qr);
      console.log('📱 QR חדש מוכן לסריקה (זמין גם ב-/api/qr)');
    } catch (_) {}
  });

  clientNoa.on('ready', () => {
    isNoaReady = true;
    latestQrDataUrl = '';
    console.log('✅ נועה AI v2 מחוברת ל-WhatsApp Web ומסונכרנת ל-Canvas בזמן אמת!');
    sendCanvasWs('bridge:hello', {
      whatsappReady: true,
      hotReloadRevision: cloudHotReloadRevision,
      bridgePort: PORT,
    });
    startNoaTasksEngine();
    pullHotReloadState().catch(() => {});
  });

  clientNoa.on('disconnected', (reason) => {
    isNoaReady = false;
    sendCanvasWs('bridge:hello', {
      whatsappReady: false,
      hotReloadRevision: cloudHotReloadRevision,
      bridgePort: PORT,
    });
    console.warn('⚠️ WhatsApp נותק:', reason);
  });

  clientNoa.on('auth_failure', (msg) => {
    isNoaReady = false;
    console.error('❌ כשל אימות WhatsApp:', msg);
  });

  clientNoa.on('message', async (msg) => {
    try {
      if (!msg || !msg.body || msg.fromMe) return;
      if (recentOutgoingTexts.has(String(msg.body).slice(0, 80))) return;

      if (isRamiSender(msg) && isRamiCommand(msg.body)) {
        await syncEventToCanvasAndFirebase({
          chatId: String(msg.from),
          phone: normPhoneForApi(msg.from),
          senderName: 'ראמי מסארווה',
          text: String(msg.body),
          role: 'rami',
          source: 'פקודת ראמי',
          chatType: isGroupJid(msg.from) ? 'dispatch_group' : 'private',
          waMessageId: msg.id?._serialized,
          readStatus: 'read',
          acked: true,
        });
        await handleRamiControlCommand(msg);
        return;
      }

      await handleCustomerAgentMessage(msg);
    } catch (err) {
      console.error('❌ שגיאה בטיפול בהודעה נכנסת:', err.message);
    }
  });

  // האזנה להודעות ידניות שנשלחו מהטלפון/Web של ראמי (fromMe) וסנכרונן לקנבס
  clientNoa.on('message_create', async (msg) => {
    try {
      if (!msg || !msg.fromMe || !msg.body) return;
      const bodyStr = String(msg.body).trim();
      if (!bodyStr) return;
      if (recentOutgoingTexts.has(bodyStr.slice(0, 80))) return;

      const targetChatId = String(msg.to || msg.from || '');
      if (!targetChatId || targetChatId === 'status@broadcast') return;

      await syncEventToCanvasAndFirebase({
        chatId: targetChatId,
        phone: normPhoneForApi(targetChatId),
        senderName: 'ראמי מסארווה',
        text: bodyStr,
        role: 'rami',
        source: isGroupJid(targetChatId) ? 'ראמי לקבוצת סידור' : 'ראמי ידני (WhatsApp)',
        chatType: isGroupJid(targetChatId) ? 'dispatch_group' : 'private',
        waMessageId: msg.id?._serialized || `fromme_${Date.now()}`,
        readStatus: 'sent',
        acked: false,
      });
    } catch (err) {
      console.warn('⚠️ שגיאה בסנכרון message_create:', err.message);
    }
  });

  // סנכרון סטטוס מסירה / קריאה (sent -> delivered -> read ✓✓) בזמן אמת
  clientNoa.on('message_ack', async (msg, ack) => {
    try {
      const waMessageId = msg?.id?._serialized;
      const chatId = String(msg?.to || msg?.from || '');
      if (!waMessageId || !chatId) return;
      const readStatus = ack >= 3 ? 'read' : ack === 2 ? 'delivered' : ack >= 1 ? 'sent' : null;
      if (!readStatus) return;
      await syncAckToCanvasAndFirebase(chatId, waMessageId, readStatus);
    } catch (_) {}
  });

  clientNoa.initialize().catch((err) => {
    if (isTransientChromeLockError(err)) {
      console.warn('⚠️ נעילת LocalAuth זמנית ב-initialize:', err.message);
      return;
    }
    console.error('❌ אתחול WhatsApp נכשל:', err.message);
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 שרת נועה AI v2 פעיל על פורט ${PORT} | Canvas Sync: ${CANVAS_SYNC_URL}`);
  startCloudHotReloadPoller();
  if (process.env.DISABLE_WHATSAPP_BOOT !== 'true') {
    initWhatsAppClients();
  }
});
