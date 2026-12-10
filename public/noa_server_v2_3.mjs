// ==============================================================================
// נועה AI — שרת מאוחד מלא וחסין (noa_server_v2_3.mjs) | ח. סבן חומרי בניין (1994) בע"מ
// הרצה: node noa_server_v2_3.mjs (Node 18+)
// ==============================================================================
import { createRequire as __createRequireEnv } from 'module';
import { fileURLToPath as __fileURLToPathEnv } from 'url';
import __pathEnv from 'path';

try {
  const __reqEnv = __createRequireEnv(import.meta.url);
  const __fsEnv = __reqEnv('fs');
  const __envPath = __pathEnv.join(__pathEnv.dirname(__fileURLToPathEnv(import.meta.url)), '.env');
  if (__fsEnv.existsSync(__envPath)) {
    const __lines = __fsEnv.readFileSync(__envPath, 'utf8').split('\n');
    for (const __rawLine of __lines) {
      const __line = __rawLine.trim();
      if (!__line || __line.startsWith('#')) continue;
      const __eq = __line.indexOf('=');
      if (__eq <= 0) continue;
      const __k = __line.slice(0, __eq).trim();
      let __v = __line.slice(__eq + 1).trim().replace(/\r$/, '');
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
import {
  TRUCK_SPECS,
  callSabanBackend,
  enrichLogisticsProductRow,
  fetchLogisticsCatalogRows,
  gasConnectorInfo
} from './gas_connector.mjs';
import {
  STUDIO_MEDIA_DEFAULTS,
  normalizeMediaRows,
  pickStudioMedia,
  buildProMenuMessage,
  buildSuccessCardMessage,
  buildStudioCanvasHtml
} from './media_studio.mjs';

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

const onlyDigits = (v) => String(v || '').replace(/\D/g, '');
const noaSleep = (ms) => new Promise((r) => setTimeout(r, ms));
const csvEnv = (name, def = '') => String(process.env[name] || def).split(',').map((s) => s.trim()).filter(Boolean);

const HAREL_PHONES = csvEnv('HAREL_PHONES', '972505227724,0505227724');
const RAMI_PHONES = csvEnv('RAMI_PHONES', '972508860896,0508860896,972508801080,0508801080,140901368230048,46772210659365').map(onlyDigits).filter(Boolean);
const MOM_PHONES = csvEnv('MOM_PHONES', '972523402355,0523402355').map(onlyDigits).filter(Boolean);
const CHAMELEON_SIM_PHONES = csvEnv('CHAMELEON_PHONES', process.env.OWNER_PHONE || '972508861080');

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
  let res = emoji + ' *' + headline + '*\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n';
  if (body) res += body + '\n';
  if (bullets && bullets.length > 0) {
    const icons = ['•', '📍', '📞', '🏢', '🏷️', '🏗️', '🤝', '🚚', '💬', '📝', '♻️', '📅', '⏰', '🖼️', '🎬', '📦', '⚖️', '📏', '🔢'];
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
    '👉 *השב בספרה 1, 2 או 3* (0 לחזרה לתפריט)'
  ].join('\n');
}

// ==============================================================================
// טעינת prompt_v71.md, קונפיגורציה, מצב שיחות, משימות ומדיה
// ==============================================================================
const NOA_PROMPT_FILE = process.env.NOA_PROMPT_FILE || path.join(__dirname, 'data', 'prompt_v71.md');
const AGENT_DATA_FILE = path.join(__dirname, 'data', 'noa-agent.json');
const AGENT_HOURS = process.env.AGENT_HOURS || '17:30-07:00';
const MEDIA_ASSETS_DIR = process.env.MEDIA_ASSETS_DIR || path.join(__dirname, 'data', 'product_images');
let noaSystemPrompt = '';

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

function readJsonSafe(p, fallback) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return fallback;
  }
}

const NOA_CONFIG = readJsonSafe(path.join(__dirname, 'config.json'), {});
const NOA_OWNER_PHONE = onlyDigits(process.env.OWNER_PHONE || '972508861080');
const NOA_OWNER_JID = NOA_OWNER_PHONE + '@c.us';
const NOA_DRAFT_MODE = (process.env.DRAFT_MODE ?? 'true') !== 'false';
const NOA_TASKS_FILE = path.join(__dirname, 'tasks.json');
const NOA_DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const DISPATCH_GROUP_ID = process.env.DISPATCH_GROUP_ID || '120363428842730390@g.us';

let agentState = {
  commandMode: 'scheduled',
  allMuted: false,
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
    date: `${p.year}-${p.month}-${p.day}`,
    hm: `${h}:${p.minute}`,
    min: +h * 60 + +p.minute,
    dow: { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[p.weekday]
  };
}
const fmtILDate = (n) => n.date.split('-').reverse().join('.');
const hm2min = (s) => +String(s).slice(0, 2) * 60 + +String(s).slice(3, 5);
const taskDueToday = (t, n) => (t.dow != null ? t.dow === n.dow : t.dueDate === n.date);

function startNoaTasksEngine() {
  setInterval(() => {
    const n = nowIL();
    for (const t of noaTasks) {
      if (t.status !== 'active' || !t.dueTime || !taskDueToday(t, n) || t.lastRemindedDate === n.date) continue;
      const at = hm2min(t.dueTime);
      if (n.min >= at - (t.leadMin ?? 15) && n.min <= at + 120) {
        t.lastRemindedDate = n.date;
        saveNoaTasks();
        sendAsNoa(NOA_OWNER_JID, `⏰ ${t.kind === 'private' ? '🔒' : '💼'} ${t.title} ב-${t.dueTime}`).catch(() => {});
      }
    }
  }, 60 * 1000);
  console.log(`🗂️ מנוע משימות פעיל | משימות: ${noaTasks.length} | מצב טיוטה: ${NOA_DRAFT_MODE}`);
}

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
  const d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('972')) return d;
  if (d.startsWith('0')) return '972' + d.slice(1);
  if (d.length === 9) return '972' + d;
  return d;
}

const recentOutgoingTexts = new Set();
function registerNoaOutgoingMessage(text) {
  if (!text) return;
  const sig = String(text).slice(0, 60);
  recentOutgoingTexts.add(sig);
  setTimeout(() => recentOutgoingTexts.delete(sig), 15000);
}

let clientNoa = null;
let isNoaReady = false;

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
  if (text && typeof text === 'string') registerNoaOutgoingMessage(text);
  if (!clientNoa) throw new Error('אין מופע WhatsApp מחובר');

  const sendOpts = { sendSeen: false, linkPreview: false, ...options };
  try {
    return await clientNoa.sendMessage(jid, text || '', sendOpts);
  } catch (err) {
    if (String(err?.message || '').includes('canCheckStatusRankingPosterGating')) {
      await patchWhatsAppPageCompat(clientNoa);
      return await clientNoa.sendMessage(jid, text || '', sendOpts);
    }
    throw err;
  }
}

async function resolveProductMessageMedia(prod) {
  const p = enrichLogisticsProductRow(prod);
  if (p.localImage) {
    const candidate = path.isAbsolute(p.localImage)
      ? p.localImage
      : path.join(MEDIA_ASSETS_DIR, p.localImage);
    if (fs.existsSync(candidate)) {
      return MessageMedia.fromFilePath(candidate);
    }
  }
  if (p.imageUrl && /^https?:\/\//i.test(p.imageUrl)) {
    try {
      return await MessageMedia.fromUrl(p.imageUrl, { unsafeMime: true });
    } catch (err) {
      console.warn(`⚠️ טעינת תמונה מ-URL נכשלה עבור מק"ט ${p.sku}:`, err.message);
    }
  }
  return null;
}

async function sendLogisticsProductWithMedia(jid, prod) {
  const p = enrichLogisticsProductRow(prod);
  const textCard = formatLogisticsProductRowCanvas(p);
  const media = await resolveProductMessageMedia(p);

  if (media) {
    await sendAsNoa(jid, media, { caption: textCard });
    return { sentMedia: true, sku: p.sku };
  }

  await sendAsNoa(jid, textCard);
  return { sentMedia: false, sku: p.sku };
}

let studioMediaCache = STUDIO_MEDIA_DEFAULTS;
let studioMediaCacheAt = 0;

async function getStudioMediaList() {
  if (Date.now() - studioMediaCacheAt < 10 * 60 * 1000 && studioMediaCache.length) {
    return studioMediaCache;
  }
  const res = await callSabanBackend('getMediaAssets', {}, 8000).catch(() => null);
  if (res && res.success && Array.isArray(res.rows) && res.rows.length) {
    studioMediaCache = res.rows;
    studioMediaCacheAt = Date.now();
  }
  return studioMediaCache;
}

async function sendMediaAssetMessage(jid, captionText, mediaFilter = {}) {
  const rows = await getStudioMediaList();
  const asset = pickStudioMedia(rows, mediaFilter);
  if (asset && asset.imageUrl) {
    try {
      const media = await MessageMedia.fromUrl(asset.imageUrl, { unsafeMime: true });
      if (media) {
        await sendAsNoa(jid, media, { caption: captionText });
        return { sentMedia: true, code: asset.code, imageUrl: asset.imageUrl };
      }
    } catch (err) {
      console.warn(`⚠️ שליחת מדיה (${asset.code}) נכשלה, שולח טקסט בלבד:`, err.message);
    }
  }
  await sendAsNoa(jid, captionText);
  return { sentMedia: false, code: asset?.code || '' };
}

async function sendProMenuWithWelcomeCard(jid, profile, lang = 'he') {
  const menuText = buildProMenuMessage(profile, lang);
  return sendMediaAssetMessage(jid, menuText, { code: 'WELCOME_CARD' });
}

async function sendSuccessWithCard(jid, { type = 'order', title = '', summary = '', refCode = '' }) {
  const text = buildSuccessCardMessage({ type, title, summary, refCode });
  const code = type === 'meeting' ? 'SUCCESS_MEETING' : 'SUCCESS_ORDER';
  return sendMediaAssetMessage(jid, text, { code });
}

async function notifyRami(text) {
  const target = NOA_OWNER_JID || '972508860896@c.us';
  return sendAsNoa(target, text);
}

async function broadcastToDispatchGroup(text) {
  if (!DISPATCH_GROUP_ID || !clientNoa) return null;
  return clientNoa.sendMessage(DISPATCH_GROUP_ID, text, { sendSeen: false, linkPreview: false });
}

function formatLogisticsProductRowCanvas(prod) {
  const p = enrichLogisticsProductRow(prod);
  const bullets = [
    `🔢 *מק"ט:* ${p.sku || 'לא צוין'}`,
    `📦 *שם מוצר:* ${p.name || 'לא צוין'}`,
    `📏 *יחידה:* ${p.unit} | *אריזה:* ${p.pkg || 'תקני'}`,
    p.weightTon !== '' ? `⚖️ *משקל:* ${p.weightTon} טון` : null,
    p.keywords.length ? `💬 *מילות מפתח:* ${p.keywords.slice(0, 6).join(', ')}` : null,
    p.rules ? `📝 *כללי לוגיסטיקה:* ${p.rules}` : null,
    p.youtubeUrl ? `🎬 *סרטון יוטיוב:* ${p.youtubeUrl}` : null
  ].filter(Boolean);

  return formatNoaWhatsAppReply({
    emoji: '📦',
    headline: `מילון_לוגסטי · ${p.name || p.sku}`,
    bullets,
    question: 'האם להוסיף את המוצר להזמנה או לחפש מוצר נוסף?'
  });
}

// ==============================================================================
// מוח מרכזי: זיקית, כלים ולולאת Gemini / Claude עם גיבוי ו-backoff על 429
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
const CHAMELEON_SIM_PHONES_LIST = CHAMELEON_SIM_PHONES;

function isChameleonSimulator(phone) {
  return phoneInList(phone, CHAMELEON_SIM_PHONES_LIST);
}

function handleChameleonControl(phone, text) {
  const t = String(text || '').trim();
  const m = t.match(/^(?:זיקית|תפקיד)\s+(\S+)$/);
  if (m) {
    const role = CHAMELEON_ROLES[m[1]];
    if (!role) return `🦎 תפקידים זמינים: ${Object.keys(CHAMELEON_ROLES).join(' | ')}\nדוגמה: זיקית חבר`;
    chameleonState.set(onlyDigits(phone), role);
    if (role === 'PERSONAL_FRIENDS') {
      return '🤝 עברתי למצב *חבר* אצל נועה (PERSONAL_FRIENDS) — שיחה פתוחה, חמה וישירה בלי טקסיות.\nלחזרה: איפוס זיקית';
    }
    return `🦎 עברתי למצב בדיקה: *${m[1]}* (${role}). לחזרה: איפוס זיקית`;
  }
  if (/^(איפוס זיקית|זיקית איפוס)$/.test(t)) {
    chameleonState.delete(onlyDigits(phone));
    return '🦎 אופסה. חזרתי לזיהוי הרגיל של המספר.';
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
      toneRules: 'מצב חבר אצל נועה: דבר בחום, בגובה העיניים, קצר ולעניין, בלי סרבול של תפריט לקוחות.'
    };
  }
  return {
    ...(profile || {}),
    found: true,
    tier: role,
    firstName: 'בדיקה',
    customerName: `זיקית (${role})`,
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

const RAW_GEMINI_KEYS = Array.from(new Set((process.env.GEMINI_API_KEY || '').split(',').map((k) => k.trim()).filter(Boolean)));
const GEMINI_API_KEY = RAW_GEMINI_KEYS[0] || '';
const GEMINI_BACKUP_KEY = RAW_GEMINI_KEYS[1] || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const GEMINI_FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || 'gemini-2.0-flash';
const BRAIN_PROVIDER = (process.env.BRAIN_PROVIDER || 'gemini').toLowerCase();
const CLAUDE_MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';
const BRAIN_MAX_HISTORY = 16;
const BRAIN_MAX_ROUNDS = 4;
const brainHistories = new Map();
const injectedOrderKeys = new Map();
const geminiCooldownUntil = new Map();

function brainAvailable() {
  if (BRAIN_PROVIDER === 'claude') return !!process.env.ANTHROPIC_API_KEY;
  return RAW_GEMINI_KEYS.length > 0;
}

const BRAIN_TOOLS = {
  find_customer: {
    description: 'מזהה את הלקוח לפי המספר המאומת של השולח מול טאב לקוחות ב-GAS.',
    props: {},
    required: []
  },
  get_orders: {
    description: 'מחזיר הזמנות פעילות והיסטוריית אספקות של הלקוח המזוהה בלבד.',
    props: {},
    required: []
  },
  lookup_logistics_product: {
    description: 'מחפש מוצר בטאב מילון_לוגסטי (getCatalog) ומחזיר תמונה, סרטון יוטיוב, משקל וכללי פריקה.',
    props: {
      query: { type: 'string', description: 'מק"ט או שם מוצר / סלנג לחיפוש במילון_לוגסטי' }
    },
    required: ['query']
  },
  inject_order_to_sheet: {
    description: 'רושם הזמנה בגיליון המערכת המאוחדת פעם אחת בלבד, רק אחרי אישור מפורש של הלקוח לסיכום.',
    props: {
      customerName: { type: 'string', description: 'שם הלקוח או החברה' },
      address: { type: 'string', description: 'כתובת מדויקת של אתר הפריקה' },
      itemsText: { type: 'string', description: 'פירוט חומרים, כמויות ופקדונות 1:1' },
      unloadingType: { type: 'string', description: 'אופן הפריקה באתר', enum: ['מנוף', 'ידני'] },
      requestedTime: { type: 'string', description: 'מועד אספקה מבוקש' }
    },
    required: ['customerName', 'address', 'itemsText', 'unloadingType', 'requestedTime']
  },
  handoff_to_human: {
    description: 'מעביר את הפנייה לראמי בנושאי מחיר, הנחות, תשלומים, תעודות משלוח או בקשת נציג.',
    props: {
      reason: { type: 'string', description: 'סיבת ההעברה לראמי' },
      summary: { type: 'string', description: 'תמצית השיחה ב-2 משפטים' },
      privateForRami: { type: 'boolean', description: 'האם מדובר בפנייה פרטית' }
    },
    required: ['reason', 'summary']
  },
  get_ituran_pto: {
    description: 'מושך סטטוס חי מאיתוראן (אירועי PTO מנוף ועצירות אחרונות של חכמת ועלי) דרך GAS.',
    props: {
      plate: { type: 'string', description: 'מספר רישוי (615-41-002 או 651-51-701)' }
    },
    required: []
  },
  get_sites: {
    description: 'שולף רשימת אתרי בנייה פעילים ומאומתים ללקוח מהמערכת המאוחדת.',
    props: {
      customerNo: { type: 'string', description: 'מספר לקוח בקומקס' }
    },
    required: []
  },
  create_task: {
    description: 'יוצר משימת עבודה או משימה פרטית עבור ראמי עם מיקום ותזכורת.',
    props: {
      kind: { type: 'string', description: 'סוג המשימה', enum: ['work', 'private'] },
      title: { type: 'string', description: 'כותרת המשימה' },
      dueDate: { type: 'string', description: 'תאריך יעד YYYY-MM-DD' },
      recurringDow: { type: 'number', description: 'יום בשבוע (0-6)' },
      dueTime: { type: 'string', description: 'שעת יעד HH:MM' },
      place: { type: 'string', description: 'מיקום' },
      notify: { type: 'boolean', description: 'האם לשלוח התראה' },
      children: { type: 'string', description: 'פרטי ילדים אם רלוונטי' }
    },
    required: ['kind', 'title']
  },
  list_tasks: {
    description: 'מציג את רשימת המשימות הפעילות של ראמי.',
    props: {
      kind: { type: 'string', description: 'סינון סוג משימה', enum: ['work', 'private', 'all'] }
    },
    required: []
  },
  complete_task: {
    description: 'מסמן משימה כבוצעה או סגורה להיום.',
    props: {
      id: { type: 'string', description: 'מזהה המשימה' }
    },
    required: ['id']
  }
};

const BRAIN_TOOLSETS = {
  customer: ['find_customer', 'get_orders', 'lookup_logistics_product', 'inject_order_to_sheet', 'handoff_to_human', 'get_ituran_pto', 'get_sites'],
  owner: ['lookup_logistics_product', 'get_ituran_pto', 'get_sites', 'create_task', 'list_tasks', 'complete_task']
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
        if (rows.length && ctx.chatId) {
          await sendLogisticsProductWithMedia(ctx.chatId, rows[0]).catch(() => {});
        }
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
          itemsText: `${input.itemsText} | פריקה: ${input.unloadingType} | מועד מבוקש: ${input.requestedTime}`,
          warehouse: 'סניף 4 החרש 10 הוד השרון'
        });
        if (!res || !res.ok) return { ok: false, error: 'sheet_failed' };
        seen.add(key);
        broadcastToDispatchGroup(
          `🚨 כרטיס הזמנה חדש לסידור 🚨\n\n• לקוח: ${input.customerName} (📞 ${ctx.phone})\n• יעד: ${input.address}\n• פריטים: ${input.itemsText}\n• פריקה מבוקשת: ${input.unloadingType}\n• מועד מבוקש: ${input.requestedTime}`
        ).catch(() => {});
        if (ctx.chatId) {
          await sendSuccessWithCard(ctx.chatId, {
            type: 'order',
            title: input.customerName,
            summary: `${input.itemsText} · ${input.address} (${input.unloadingType})`,
            refCode: key.slice(0, 8).toUpperCase()
          }).catch(() => {});
        }
        return { ok: true };
      }
      case 'handoff_to_human': {
        const tag = input.privateForRami ? '🔒 אישי' : '🤝 פנייה';
        await notifyRami(`${tag} לראמי\n\n• מי: ${ctx.contactName || 'לא ידוע'} (📞 ${ctx.phone})\n• סיבה: ${input.reason}\n• תמצית: ${input.summary}`);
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
      case 'get_ituran_pto': {
        return await callSabanBackend('getIturanPto', { phone: ctx.phone, plate: input.plate });
      }
      case 'get_sites': {
        return await callSabanBackend('getSites', { phone: ctx.phone, customerNo: input.customerNo });
      }
      default:
        return { ok: false, error: 'unknown_tool' };
    }
  } catch (e) {
    console.warn(`⚠️ כלי ${name} נכשל:`, e.message);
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

async function callGeminiOnce({ key, model, system, contents, decls }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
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
  const models = Array.from(new Set([GEMINI_MODEL, GEMINI_FALLBACK_MODEL].filter(Boolean)));
  const decls = toolNames.map((n) => ({
    name: n,
    description: BRAIN_TOOLS[n].description,
    ...(Object.keys(BRAIN_TOOLS[n].props).length ? { parameters: toGeminiSchema(toolSchema(BRAIN_TOOLS[n])) } : {})
  }));
  const contents = history.map((h) => ({ role: h.role === 'assistant' ? 'model' : 'user', parts: [{ text: h.text }] }));
  contents.push({ role: 'user', parts: [{ text: userText }] });

  for (let round = 0; round < BRAIN_MAX_ROUNDS; round++) {
    let data = null;
    const nowTs = Date.now();
    const availableKeys = keys.filter((k) => (geminiCooldownUntil.get(k) || 0) <= nowTs);
    const candidateKeys = availableKeys.length ? availableKeys : keys;

    outer: for (const model of models) {
      for (let i = 0; i < candidateKeys.length; i++) {
        const key = candidateKeys[i];
        try {
          const res = await callGeminiOnce({ key, model, system, contents, decls });
          if (res.ok) {
            data = await res.json();
            break outer;
          }
          console.warn(`Gemini brain HTTP ${res.status} (${model})`);
          if (res.status === 429) {
            geminiCooldownUntil.set(key, Date.now() + 25000);
            await noaSleep(1200 * (i + 1));
          }
        } catch (err) {
          console.warn(`Gemini network error (${model}):`, err.message);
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
      return data.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim() || null;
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

function brainRuntimeBlock() {
  const n = nowIL();
  return [
    '--- הנחיות הרצה (מהשרת) ---',
    `- עכשיו: יום ${NOA_DAYS[n.dow]} ${fmtILDate(n)} ${n.hm} (שעון ישראל).`,
    '- מספר הטלפון של הפונה מוזרק על ידי השרת. אין לבקש מספר מגוף ההודעה.',
    '- לפני רישום הזמנה: סיכום ואישור מפורש של הלקוח. לרשום פעם אחת בלבד.',
    '- מחירים, הנחות, תשלומים, תלונות ובקשת נציג: handoff_to_human.',
    '- שאלה אחת בכל הודעה. טקסט וואטסאפ פשוט (*הדגשה*, בלי טבלאות).'
  ].join('\n');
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
  ].join('\n');

  return runBrainLoop({
    system,
    circle: 'customer',
    historyKey: 'c:' + chatId,
    userText: text,
    ctx: { phone, chatId, contactName: p.customerName || p.firstName || '' }
  });
}

// ==============================================================================
// טיפול בהודעות לקוחות ופקודות שליטה של ראמי
// ==============================================================================
async function handleCustomerAgentMessage(msg) {
  if (String(msg.from || '').includes('@g.us')) {
    console.log('🔇 [חסימת קבוצה]: נועה מאזינה בשקט בקבוצה ' + msg.from);
    return;
  }
  const phone = normPhoneForApi((msg.from || '').replace(/@(c\.us|lid|g\.us)/g, ''));
  const text = String(msg.body || '').trim();
  if (!text) return;

  if (isChameleonSimulator(phone)) {
    const simReply = handleChameleonControl(phone, text);
    if (simReply) {
      await sendAsNoa(msg.from, simReply);
      return;
    }
  }

  if (isHarelBlocked(phone) || isHarelBlocked(msg.from)) {
    console.log(`🛑 [חסימת הראל פעילה]: נקלטה הודעה מהראל (${phone}) — נועה לא משיבה לו.`);
    notifyRami(`👑 *הודעה מהראל (050-5227724) [נחסם מענה אוטומטי]:*\n"${text}"`).catch(() => {});
    return;
  }

  if (isMomContact(phone)) {
    notifyRami(`❤️ *הודעה מאמא (${phone}):*\n"${text}"`).catch(() => {});
  }

  let profile = await callSabanBackend('find_customer', { phone, sender_phone: phone }).catch(() => ({ found: false }));
  profile = applyChameleonProfile(phone, profile);

  if (isFriendContact(phone, profile)) {
    profile = { ...profile, found: true, tier: 'PERSONAL_FRIENDS', isFriend: true };
  }

  if (String(profile.tier || '').toUpperCase() === 'HAREL') return;

  const prodCmd = text.match(/^(?:מוצר|מילון\s*לוגסטי|פרטי\s*מוצר)\s+(.+)$/i);
  if (prodCmd && prodCmd[1]) {
    const rows = await fetchLogisticsCatalogRows(prodCmd[1].trim());
    if (rows.length) {
      await sendLogisticsProductWithMedia(msg.from, rows[0]);
    } else {
      await sendAsNoa(msg.from, 'לא נמצא מוצר תואם במילון_לוגסטי.');
    }
    return;
  }
const msgLang = /[\u0600-\u06FF]/.test(text) ? 'ar' : 'he';
const currentStage = getCustomerStage(msg.from);
const cleanMenuTrigger = text
  .replace(/[!?.،,؛:״"'()\[\]{}👋🏗️✨🙏]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const MENU_TRIGGER_REGEX =
  /^(?:0|תפריט|התחל|חזור|ראשי|עזרה|שלום|היי|הי|אהלן|מה נשמע|מה קורה|בוקר טוב|בוקר אור|צהריים טובים|ערב טוב|סבן|ח\.?\s*סבן|ראמי|مرحبا|أهلا|اهلا|صباح الخير|مساء الخير|السلام عليكم|شو الاخبار|كيفك)$/i;

if (MENU_TRIGGER_REGEX.test(cleanMenuTrigger)) {
  setCustomerStage(msg.from, 'ROOT');
  await sendProMenuWithWelcomeCard(msg.from, profile, msgLang);
  return;
}

  if (!currentStage || currentStage === 'ROOT') {
    if (/^[1１]$/.test(text)) {
      setCustomerStage(msg.from, 'NEW_ORDER');
      await sendAsNoa(msg.from, 'מצוין 🏗️ *מסלול 1: הזמנה חדשה* — כתוב לי שם לקוח, כתובת האתר ורשימת החומרים.');
      return;
    }
    if (/^[2２]$/.test(text)) {
      setCustomerStage(msg.from, 'ASSISTED_ORDER');
      await sendAsNoa(msg.from, 'בשמחה 🛠️ *מסלול 2: עזרה בהקמת הזמנה* — לאיזה שלב עבודה אתה צריך חומרים?');
      return;
    }
    if (/^[3３]$/.test(text)) {
      setCustomerStage(msg.from, 'RAMI_PRIVATE_MENU');
      await sendAsNoa(msg.from, '👨‍💼 *מסלול 3: פנייה פרטית לראמי* — השב 1 לקביעת פגישה בסניף התלמיד 6 או 2 לפתיחת משימה.');
      return;
    }
  }

  if (brainAvailable()) {
    const stagePrefix = currentStage && currentStage !== 'ROOT' ? `[מסלול פעיל: ${currentStage}] ` : '';
    const reply = await runNoaAutonomousBrain(stagePrefix + text, profile, phone, msg.from);
    if (reply) {
      await sendAsNoa(msg.from, reply);
      return;
    }
  }

  setCustomerStage(msg.from, 'ROOT');
  await sendProMenuWithWelcomeCard(msg.from, profile, msgLang);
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

function isRamiCommand(bodyText) {
  if (!bodyText || typeof bodyText !== 'string') return false;
  const norm = bodyText.trim().toLowerCase().replace(/[,;?!.״"']+/g, ' ').replace(/\s+/g, ' ').trim();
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
  const textNorm = textTrimmed.toLowerCase().replace(/[,;?!.״"']+/g, ' ').replace(/\s+/g, ' ').trim();
  const replyTarget = (txt) => sendAsNoa(msg.from || NOA_OWNER_JID, txt);

  const prodMatch = textTrimmed.match(/^(?:מוצר|מילון\s*לוגסטי|פרטי\s*מוצר)\s+(.+)$/i);
  if (prodMatch && prodMatch[1]) {
    const targetJid = msg.from || NOA_OWNER_JID;
    const rows = await fetchLogisticsCatalogRows(prodMatch[1].trim());
    if (rows.length) {
      await sendLogisticsProductWithMedia(targetJid, rows[0]);
    } else {
      await replyTarget('לא נמצא מוצר תואם במילון_לוגסטי.');
    }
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
    await replyTarget(`🫡 *סטטוס נועה AI:*\n• מצב פיקוד: ${agentState.commandMode} (${AGENT_HOURS})\n• מפתחות Gemini זמינים: ${RAW_GEMINI_KEYS.length}\n• כלים רשומים: ${Object.keys(BRAIN_TOOLS).length}`);
    return true;
  }

  if (brainAvailable()) {
    const reply = await runBrainLoop({
      system: 'את נועה, העוזרת האישית והמבצעית של ראמי מסארווה. עני בקצרה ודיוק.',
      circle: 'owner',
      historyKey: 'owner',
      userText: textTrimmed,
      ctx: { phone: NOA_OWNER_PHONE, chatId: msg.from || NOA_OWNER_JID, contactName: 'ראמי' }
    });
    if (reply) {
      await replyTarget(reply);
      return true;
    }
  }

  await replyTarget('🫡 קיבלתי, ראמי. איך תרצה שאמשיך?');
  return true;
}

// ==============================================================================
// נתיבי Express ואתחול whatsapp-web.js (חייבים לבוא אחרי const app = express())
// ==============================================================================
const PORT = Number(process.env.BRIDGE_PORT || process.env.PORT || 3001);
const app = express();
app.use(cors());
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

let latestQrDataUrl = '';

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'noa-server-2',
    isNoaReady,
    toolsCount: Object.keys(BRAIN_TOOLS).length,
    geminiKeysCount: RAW_GEMINI_KEYS.length,
    gasEndpoint: gasConnectorInfo.gasExecUrl,
    workerEndpoint: gasConnectorInfo.workerProxyUrl
  });
});

app.get('/api/catalog', async (req, res) => {
  const rows = await fetchLogisticsCatalogRows(String(req.query.q || ''));
  res.json({ ok: true, count: rows.length, rows });
});

app.get('/api/ituran', async (_req, res) => {
  const data = await callSabanBackend('getIturanPto', {});
  res.json({ ok: Boolean(data?.ok), trucks: TRUCK_SPECS, data });
});

app.get('/studio/canvas', async (_req, res) => {
  const rows = await getStudioMediaList();
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(buildStudioCanvasHtml({ mediaRows: rows }));
});

app.get('/api/studio/media', async (req, res) => {
  const rows = await getStudioMediaList();
  const normalized = normalizeMediaRows(rows);
  const picked = pickStudioMedia(normalized, {
    code: String(req.query.code || ''),
    sku: String(req.query.sku || ''),
    eventType: String(req.query.eventType || ''),
    query: String(req.query.q || '')
  });
  res.json({ ok: true, count: normalized.length, media: normalized, picked });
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
    console.log('✅ נועה AI מחוברת לוואטסאפ ומוכנה לעבודה!');
    startNoaTasksEngine();
  });

  clientNoa.on('message', async (msg) => {
    try {
      if (!msg || !msg.body) return;
      if (recentOutgoingTexts.has(String(msg.body).slice(0, 60))) return;

      if (String(msg.from || '').includes('@g.us')) {
        return;
      }

      if (isHarelBlocked(msg.from) || isHarelBlocked(msg.author)) {
        return;
      }

      if (isRamiSender(msg) && isRamiCommand(msg.body)) {
        await handleRamiControlCommand(msg);
        return;
      }

      await handleCustomerAgentMessage(msg);
    } catch (err) {
      console.error('❌ שגיאה בטיפול בהודעה:', err.message);
    }
  });

  clientNoa.initialize().catch((err) => {
    console.error('❌ אתחול WhatsApp נכשל:', err.message);
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 שרת נועה AI מאוחד פעיל על פורט ${PORT}`);
  if (process.env.DISABLE_WHATSAPP_BOOT !== 'true') {
    initWhatsAppClients();
  }
});
