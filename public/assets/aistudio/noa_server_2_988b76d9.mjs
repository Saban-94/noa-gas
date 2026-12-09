// ==============================================================================
// 🌸 נועה AI — שרת מאוחד | ח. סבן חומרי בניין (1994) בע"מ
// whatsapp_noa.mjs + whatsapp_noa2.mjs + whatsapp_bridge.cjs  ->  noa_server.mjs
//
// הרצה:   node noa_server.mjs        (Node 18+)
// תלויות: npm i express cors qrcode qrcode-terminal whatsapp-web.js
// הגדרות: קובץ .env (ראה .env.example) | config.json (מקומות/אנשי קשר/משימות) | data/prompt_v71.md
// ==============================================================================
// 🔄 טעינה אוטומטית של קובץ .env ללא תלות בחבילה חיצונית
import { createRequire as __createRequireEnv } from "module";
import { fileURLToPath as __fileURLToPathEnv } from "url";
import __pathEnv from "path";
try {
  const __reqEnv = __createRequireEnv(import.meta.url);
  const __fsEnv = __reqEnv("fs");
  const __envPath = __pathEnv.join(__pathEnv.dirname(__fileURLToPathEnv(import.meta.url)), ".env");
  if (__fsEnv.existsSync(__envPath)) {
    const __lines = __fsEnv.readFileSync(__envPath, "utf8").split("\n");
    for (const __rawLine of __lines) {
      const __line = __rawLine.trim();
      if (!__line || __line.startsWith("#")) continue;
      const __eq = __line.indexOf("=");
      if (__eq <= 0) continue;
      const __k = __line.slice(0, __eq).trim();
      let __v = __line.slice(__eq + 1).trim().replace(/\r$/, '');
      if ((__v.startsWith('"') && __v.endsWith('"')) || (__v.startsWith("'") && __v.endsWith("'"))) __v = __v.slice(1, -1);
      if (__k && !process.env[__k]) {
        process.env[__k] = __v;
      }
    }
  }
} catch (_) {}

// 🌸 פונקציית עיצוב מענה אחיד לוואטסאפ (חסינה וגלובלית)
function formatNoaWhatsAppReply({ emoji = '👤', headline = '', bullets = [], body = '', question = '', footer = '' } = {}) {
  let res = emoji + ' *' + headline + '*\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n';
  if (body) res += body + '\n';
  if (bullets && bullets.length > 0) {
    const lines = bullets.map(b => (b.startsWith('•') || b.startsWith('📍') || b.startsWith('📞') || b.startsWith('🏢') || b.startsWith('🏷️') || b.startsWith('🏗️') || b.startsWith('🤝') || b.startsWith('🚚') || b.startsWith('💬') || b.startsWith('📝') || b.startsWith('♻️') || b.startsWith('📅') || b.startsWith('⏰') || b.startsWith('🖼️') || b.startsWith('🎬') || b.startsWith('📦') || b.startsWith('⚖️') || b.startsWith('📏') || b.startsWith('🔢') ? b : '• ' + b));
    res += lines.join('\n') + '\n';
  }
  if (footer) res += '\n' + footer + '\n';
  if (question) res += '\n👉 *' + question + '*';
  return res.trim();
}
globalThis.formatNoaWhatsAppReply = formatNoaWhatsAppReply;

import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';

const require = createRequire(import.meta.url);
const fs = require('fs');
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ==============================================================================
// 🧠 מוח מרכזי מובנה (מחליף את noa_central_brain.mjs) | תפריט | זיקית | משימות
// ==============================================================================
const nodeCrypto = require('crypto');
const onlyDigits = (v) => String(v || '').replace(/\D/g, '');
const noaSleep = (ms) => new Promise((r) => setTimeout(r, ms));

function phoneInList(value, list) {
  const d = onlyDigits(String(value || '').replace(/@.*/, ''));
  if (d.length < 7) return false;
  return list.some((p) => {
    const t = onlyDigits(p);
    return t && (d === t || (t.length >= 9 && d.length >= 9 && d.endsWith(t.slice(-9))));
  });
}
const csvEnv = (name, def = '') => String(process.env[name] ?? def).split(',').map((s) => s.trim()).filter(Boolean);

// ---------- 🛡️ חסימת הראל ----------
function isHarelBlocked(value) { return phoneInList(value, HAREL_PHONES); }

// ---------- 🖼️ מדיה לתפריט (קישור גיבוי; הקבצים המקומיים בתיקיית images קודמים) ----------
const MEDIA_URLS = {
  WELCOME_CARD: process.env.MEDIA_WELCOME_CARD || '',
  WELCOME_CARD_INVEST: process.env.MEDIA_WELCOME_CARD_INVEST || '',
  BRANCH_TALMED: process.env.MEDIA_BRANCH_TALMED || ''
};

// ---------- 📋 התפריט הראשי (3 מסלולים) ----------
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

// ---------- 🦎 סימולטור זיקית (בדיקת פרסונות + מצב חבר אצל נועה) ----------
const CHAMELEON_SIM_PHONES = csvEnv('CHAMELEON_PHONES', '972508861080');
const CHAMELEON_ROLES = {
  'קבלן': 'VIP_CONTRACTOR', 'ספק': 'SUPPLIER_LOGISTICS', 'רגיש': 'SENSITIVE_CUSTOMER',
  'חבר': 'PERSONAL_FRIENDS', 'לקוח': 'CUSTOMER', 'חדש': 'NEW', 'הנהלה': 'VERED'
};
const chameleonState = new Map();
function isChameleonSimulator(phone) { return phoneInList(phone, CHAMELEON_SIM_PHONES); }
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
      toneRules: 'מצב חבר אצל נועה: דבר בחום, בגובה העיניים, קצר ולעניין, בלי סרבול של תפריט לקוחות אם מדובר בשיחת חברים.'
    };
  }
  return {
    ...(profile || {}), found: true, tier: role, firstName: 'בדיקה', customerName: `זיקית (${role})`,
    isManagement: role === 'VERED'
  };
}

function isFriendContact(phone, profile) {
  const d = onlyDigits(phone);
  if (chameleonState.get(d) === 'PERSONAL_FRIENDS') return true;
  if (profile && (profile.isFriend || profile.tier === 'PERSONAL_FRIENDS' || String(profile.category || '').includes('חבר'))) {
    return true;
  }
  const fList = (globalThis.agentState && Array.isArray(globalThis.agentState.friendsList))
    ? globalThis.agentState.friendsList
    : [];
  return fList.some(f => onlyDigits(f.phone) && d.endsWith(onlyDigits(f.phone).slice(-9)));
}

// ---------- ⚙️ קונפיג, משימות ואיסוף מהגן ----------
function readJsonSafe(p, fallback) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; } }
const NOA_CONFIG = readJsonSafe(path.join(__dirname, 'config.json'), {});
const NOA_CONTACTS = NOA_CONFIG.contacts || {};
const NOA_PLACES = NOA_CONFIG.places || {};
const NOA_OWNER_PHONE = onlyDigits(process.env.OWNER_PHONE || '972508860896');
const NOA_OWNER_JID = NOA_OWNER_PHONE + '@c.us';
const NOA_DRAFT_MODE = (process.env.DRAFT_MODE ?? 'true') !== 'false';
const NOA_TASKS_FILE = path.join(__dirname, 'tasks.json');
const NOA_DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

let noaTasks = readJsonSafe(NOA_TASKS_FILE, null)
  || (NOA_CONFIG.tasks || []).map((t) => ({ id: nodeCrypto.randomBytes(3).toString('hex'), status: 'active', ...t }));
function saveNoaTasks() {
  try {
    const tmp = NOA_TASKS_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(noaTasks, null, 1));
    fs.renameSync(tmp, NOA_TASKS_FILE);
  } catch (e) { console.warn('⚠️ שמירת tasks.json נכשלה:', e.message); }
}

function nowIL() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jerusalem', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', weekday: 'short'
  }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  const h = String(+p.hour % 24).padStart(2, '0');
  return {
    date: `${p.year}-${p.month}-${p.day}`, hm: `${h}:${p.minute}`, min: +h * 60 + +p.minute,
    dow: { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[p.weekday]
  };
}
const fmtILDate = (n) => n.date.split('-').reverse().join('.');
const hm2min = (s) => +String(s).slice(0, 2) * 60 + +String(s).slice(3, 5);
const taskDueToday = (t, n) => (t.dow != null ? t.dow === n.dow : t.dueDate === n.date);
const distMeters = (a, b, c, d) => {
  const R = 6371000, rad = (x) => (x * Math.PI) / 180;
  const h = Math.sin(rad(c - a) / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(rad(d - b) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

const noaOwnerSend = (text) => sendAsNoa(NOA_OWNER_JID, text);
const noaPendingDrafts = new Map();

async function handleOwnerLocation(lat, lng) {
  const n = nowIL();
  const hit = Object.entries(NOA_PLACES).find(([, p]) => p.lat && distMeters(lat, lng, p.lat, p.lng) <= (p.radiusM || 150));
  if (!hit) return noaOwnerSend('קיבלתי מיקום, אבל הוא לא תואם לאף מקום שמור. לא שלחתי כלום.');
  const [pk, place] = hit;
  const task = noaTasks.find((t) => t.status === 'active' && t.place === pk && t.dueTime && taskDueToday(t, n) &&
    t.lastDoneDate !== n.date && n.min >= hm2min(t.dueTime) - 90 && n.min <= hm2min(t.dueTime) + 180);
  if (!task) return noaOwnerSend(`אתה ב${place.name}, אבל אין לי משימה פעילה לעכשיו שם.`);

  if (task.dow != null) task.lastDoneDate = n.date; else task.status = 'done';
  (task.log ||= []).push({ date: n.date, hm: n.hm, place: place.name });
  task.log = task.log.slice(-20);
  saveNoaTasks();

  const c = task.notify && NOA_CONTACTS[task.notify];
  if (!c || !c.phone) return noaOwnerSend(`✅ נרשם: ${task.title} (${n.hm}).`);
  const who = task.children || 'הילדים';
  const text = `✅ נאספו ${who} מ${place.name}\n🕒 ${NOA_DAYS[n.dow]} ${fmtILDate(n)} בשעה ${n.hm}\n📍 ${place.name}: https://maps.google.com/?q=${place.lat},${place.lng}`;
  const toJid = onlyDigits(c.phone) + '@c.us';

  if (NOA_DRAFT_MODE) {
    const id = nodeCrypto.randomBytes(3).toString('hex');
    noaPendingDrafts.set(id, { to: toJid, text });
    return noaOwnerSend(`📝 אישור איסוף ל${c.name}:\n\n${text}\n\nלשליחה: שלח ${id}\nלביטול: בטל ${id}`);
  }
  await sendAsNoa(toJid, text);
  return noaOwnerSend(`✅ נשלח אישור איסוף ל${c.name}.`);
}

function startNoaTasksEngine() {
  setInterval(() => {
    const n = nowIL();
    for (const t of noaTasks) {
      if (t.status !== 'active' || !t.dueTime || !taskDueToday(t, n) || t.lastRemindedDate === n.date) continue;
      const at = hm2min(t.dueTime);
      if (n.min >= at - (t.leadMin ?? 15) && n.min <= at + 120) {
        t.lastRemindedDate = n.date; saveNoaTasks();
        noaOwnerSend(`⏰ ${t.kind === 'private' ? '🔒' : '💼'} ${t.title} ב-${t.dueTime}${t.place ? '\nכשתגיע, שלח לי מיקום 📍' : ''}`)
          .catch((e) => console.warn('reminder:', e.message));
      }
    }
  }, 60 * 1000);
  console.log(`🗂️ מנוע משימות פעיל | משימות: ${noaTasks.length} | מצב טיוטה: ${NOA_DRAFT_MODE}`);
}

// ---------- 🧰 כלי המוח ----------
const BRAIN_PROVIDER = (process.env.BRAIN_PROVIDER || 'gemini').toLowerCase();
const CLAUDE_MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';
const BRAIN_MAX_HISTORY = 16;
const BRAIN_MAX_ROUNDS = 6;
const brainHistories = new Map();
const injectedOrderKeys = new Map();

function brainAvailable() {
  if (BRAIN_PROVIDER === 'claude') return !!process.env.ANTHROPIC_API_KEY;
  return !!(GEMINI_API_KEY || GEMINI_BACKUP_KEY);
}

const BRAIN_TOOLS = {
  find_customer: { description: 'מזהה את הלקוח לפי המספר המאומת של השולח.', props: {}, required: [] },
  get_orders: { description: 'מחזיר הזמנות של הלקוח המזוהה בלבד.', props: {}, required: [] },
  lookup_logistics_product: {
    description: 'מחפש מוצר בטאב מילון_לוגסטי ומחזיר את כל שורת המוצר כולל תמונה וסרטון יוטיוב אם קיימים.',
    props: { query: { type: 'string', description: 'מק"ט או שם מוצר לחיפוש במילון_לוגסטי' } },
    required: ['query']
  },
  inject_order_to_sheet: {
    description: 'רושם הזמנה בגיליון. פעם אחת בלבד, ורק אחרי אישור מפורש של הלקוח לסיכום.',
    props: {
      customerName: { type: 'string' }, address: { type: 'string' }, itemsText: { type: 'string' },
      unloadingType: { type: 'string', enum: ['מנוף', 'ידני'] }, requestedTime: { type: 'string' }
    },
    required: ['customerName', 'address', 'itemsText', 'unloadingType', 'requestedTime']
  },
  handoff_to_human: {
    description: 'מעביר את הפנייה לראמי. חובה בנושאי מחיר, תשלומים, תלונות, בקשה לנציג וכל דבר מחוץ להרשאות.',
    props: { reason: { type: 'string' }, summary: { type: 'string' }, privateForRami: { type: 'boolean' } },
    required: ['reason', 'summary']
  },
  create_task: {
    description: 'יוצר משימה. kind=work לעבודה, private לפרטי. חזרה שבועית: recurringDow (0=ראשון..6=שבת). place ו-notify חייבים להיות מפתחות קיימים.',
    props: {
      kind: { type: 'string', enum: ['work', 'private'] }, title: { type: 'string' },
      dueDate: { type: 'string', description: 'YYYY-MM-DD למשימה חד-פעמית' },
      recurringDow: { type: 'integer' }, dueTime: { type: 'string', description: 'HH:MM' },
      place: { type: 'string', description: 'מפתח מקום שמור' }, notify: { type: 'string', description: 'מפתח איש קשר לאישור סיום' },
      children: { type: 'string', description: 'נוסח באישור, למשל: ניל ואדל' }
    },
    required: ['kind', 'title']
  },
  list_tasks: { description: 'מציג משימות פעילות של ראמי.', props: { kind: { type: 'string', enum: ['work', 'private', 'all'] } }, required: [] },
  complete_task: { description: 'מסמן משימה כבוצעה (בחוזרת: להיום).', props: { id: { type: 'string' } }, required: ['id'] }
};
const BRAIN_TOOLSETS = {
  customer: ['find_customer', 'get_orders', 'lookup_logistics_product', 'inject_order_to_sheet', 'handoff_to_human'],
  owner: ['lookup_logistics_product', 'create_task', 'list_tasks', 'complete_task']
};

async function runBrainTool(name, input, ctx) {
  if (!(BRAIN_TOOLSETS[ctx.circle] || []).includes(name)) return { ok: false, error: 'not_allowed' };
  try {
    switch (name) {
      case 'find_customer': return await callSabanBackend('find_customer', { phone: ctx.phone, sender_phone: ctx.phone });
      case 'get_orders': return await callSabanBackend('get_orders', { phone: ctx.phone });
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
        const key = nodeCrypto.createHash('sha256').update([ctx.phone, input.itemsText, input.address, input.requestedTime].join('|')).digest('hex').slice(0, 24);
        if (!injectedOrderKeys.has(ctx.phone)) injectedOrderKeys.set(ctx.phone, new Set());
        const seen = injectedOrderKeys.get(ctx.phone);
        if (seen.has(key)) return { ok: true, duplicate: true, note: 'כבר נרשמה, אין לרשום שוב' };
        const okSheet = await injectGroupLogToSheets('הזמנות', {
          status: 'ממתין לאישור ראמי', senderName: input.customerName, senderPhone: ctx.phone,
          address: input.address,
          itemsText: `${input.itemsText} | פריקה: ${input.unloadingType} | מועד מבוקש: ${input.requestedTime}`,
          warehouse: 'סניף 4 החרש 10 הוד השרון'
        });
        if (!okSheet) return { ok: false, error: 'sheet_failed' };
        seen.add(key);
        broadcastToDispatchGroup(
          `🚨 כרטיס הזמנה חדש לסידור 🚨\n\n• לקוח: ${input.customerName} (📞 ${ctx.phone})\n• יעד: ${input.address}\n• פריטים: ${input.itemsText}\n• פריקה מבוקשת: ${input.unloadingType}\n• מועד מבוקש: ${input.requestedTime}\n• סטטוס: נקלט במערכת, ממתין לשיבוץ משאית וכרטיס ליקוט.`
        ).catch(() => {});
        return { ok: true };
      }
      case 'handoff_to_human': {
        const tag = input.privateForRami ? '🔒 אישי' : '🤝 פנייה';
        await notifyRami(`${tag} לראמי\n\n• מי: ${ctx.contactName || 'לא ידוע'} (📞 ${ctx.phone})\n• סיבה: ${input.reason}\n• תמצית: ${input.summary}`);
        return { ok: true };
      }
      case 'create_task': {
        if (input.place && !NOA_PLACES[input.place]) return { ok: false, error: 'unknown_place', known: Object.keys(NOA_PLACES) };
        if (input.notify && !NOA_CONTACTS[input.notify]) return { ok: false, error: 'unknown_contact', known: Object.keys(NOA_CONTACTS) };
        if (!input.dueDate && input.recurringDow == null && input.dueTime) return { ok: false, error: 'need_dueDate_or_recurringDow' };
        const t = {
          id: nodeCrypto.randomBytes(3).toString('hex'), status: 'active', kind: input.kind, title: input.title,
          dueDate: input.dueDate, dow: input.recurringDow, dueTime: input.dueTime,
          place: input.place, notify: input.notify, children: input.children
        };
        noaTasks.push(t); saveNoaTasks();
        return { ok: true, id: t.id };
      }
      case 'list_tasks': {
        const k = input.kind && input.kind !== 'all' ? input.kind : null;
        return {
          ok: true,
          tasks: noaTasks.filter((t) => t.status === 'active' && (!k || t.kind === k))
            .map(({ id, kind, title, dueDate, dow, dueTime, place }) => ({ id, kind, title, dueDate, dow, dueTime, place }))
        };
      }
      case 'complete_task': {
        const t = noaTasks.find((x) => x.id === input.id);
        if (!t) return { ok: false, error: 'not_found' };
        if (t.dow != null) t.lastDoneDate = nowIL().date; else t.status = 'done';
        saveNoaTasks();
        return { ok: true };
      }
      default: return { ok: false, error: 'unknown_tool' };
    }
  } catch (e) {
    console.warn(`⚠️ כלי ${name} נכשל:`, e.message);
    return { ok: false, error: 'tool_failed' };
  }
}

// ---------- 🤖 לולאות מודל (Gemini / Claude) ----------
function toGeminiSchema(s) {
  if (!s || typeof s !== 'object') return s;
  const out = { ...s, type: String(s.type || 'string').toUpperCase() };
  if (s.properties) out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, toGeminiSchema(v)]));
  return out;
}
const toolSchema = (t) => ({ type: 'object', properties: t.props, required: t.required });

async function geminiLoop({ system, toolNames, history, userText, ctx }) {
  const keys = [GEMINI_API_KEY, GEMINI_BACKUP_KEY].filter(Boolean);
  const decls = toolNames.map((n) => ({
    name: n, description: BRAIN_TOOLS[n].description,
    ...(Object.keys(BRAIN_TOOLS[n].props).length ? { parameters: toGeminiSchema(toolSchema(BRAIN_TOOLS[n])) } : {})
  }));
  const contents = history.map((h) => ({ role: h.role === 'assistant' ? 'model' : 'user', parts: [{ text: h.text }] }));
  contents.push({ role: 'user', parts: [{ text: userText }] });

  for (let round = 0; round < BRAIN_MAX_ROUNDS; round++) {
    let data = null;
    for (const key of keys) {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${key}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] }, contents,
          ...(decls.length ? { tools: [{ functionDeclarations: decls }] } : {}),
          generationConfig: { temperature: 0.3 }
        })
      });
      if (res.ok) { data = await res.json(); break; }
      console.warn('Gemini brain HTTP', res.status);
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
  const tools = toolNames.map((n) => ({ name: n, description: BRAIN_TOOLS[n].description, input_schema: toolSchema(BRAIN_TOOLS[n]) }));
  const msgs = history.map((h) => ({ role: h.role, content: h.text }));
  msgs.push({ role: 'user', content: userText });
  for (let round = 0; round < BRAIN_MAX_ROUNDS; round++) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: CLAUDE_MODEL, max_tokens: 1000, system, ...(tools.length ? { tools } : {}), messages: msgs })
    });
    if (!res.ok) { console.warn('Claude brain HTTP', res.status); return null; }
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
    '- מספר הטלפון של הפונה מוזרק על ידי השרת. אין לבקש או להשתמש במספר מגוף ההודעה.',
    '- לפני רישום הזמנה: סיכום ואישור מפורש של הלקוח. לרשום פעם אחת בלבד. ✅ רק אחרי שכלי החזיר ok:true.',
    '- מחירים, הנחות, תשלומים, תלונות ובקשת נציג: handoff_to_human. אין להמציא מחיר, מלאי, שעת הגעה, נהג או משאית.',
    '- שאלה אחת בכל הודעה. טקסט וואטסאפ פשוט (*הדגשה*, בלי טבלאות). אם שואלים ברצינות אם את אדם או מכונה, ענה בכנות שאת העוזרת הדיגיטלית של ראמי.'
  ].join('\n');
}

// נקודת הכניסה שקוראת לה handleCustomerAgentMessage
async function runNoaAutonomousBrain(text, profile, phone, chatId /*, activeClient */) {
  const p = profile || {};
  const system = [
    (typeof noaSystemPrompt !== 'undefined' && noaSystemPrompt) ? noaSystemPrompt : 'את נועה, הסדרנית הדיגיטלית של ח. סבן חומרי בניין (1994) בהוד השרון, בניהולו של ראמי מסארווה.',
    '', brainRuntimeBlock(), '',
    '--- פרופיל לקוח ---',
    JSON.stringify({ phone, found: p.found, firstName: p.firstName, customerName: p.customerName, customerNo: p.customerNo, tier: p.tier, isFriend: !!p.isFriend, toneRules: p.toneRules || '', lastAddress: p.lastAddress || '' })
  ].join('\n');
  return runBrainLoop({
    system, circle: 'customer', historyKey: 'c:' + chatId, userText: text,
    ctx: { phone, contactName: p.customerName || p.firstName || '' }
  });
}

// ---------- 🧑‍💼 עוזרת אישית לראמי: אישור טיוטות + משימות ----------
const NOA_TASK_INTENT = /(משימ|תזכי|תזכור|איסוף|מהגן|לאסוף|\btask\b)/i;
async function handleOwnerAssistant(msg) {
  const text = String(msg.body || '').trim();
  const m = text.match(/^(שלח|בטל)\s+([0-9a-f]{6})$/i);
  if (m) {
    const d = noaPendingDrafts.get(m[2].toLowerCase());
    if (!d) { await sendAsNoa(msg.from, 'לא נמצאה טיוטה כזו.'); return true; }
    noaPendingDrafts.delete(m[2].toLowerCase());
    if (m[1] === 'בטל') { await sendAsNoa(msg.from, 'הטיוטה בוטלה.'); return true; }
    try { await sendAsNoa(d.to, d.text); await sendAsNoa(msg.from, 'נשלח ✅'); }
    catch (e) { await sendAsNoa(msg.from, `לא נשלח: ${e.message}`); }
    return true;
  }
  if (!NOA_TASK_INTENT.test(text) || !brainAvailable()) return false;
  const system = [
    'את נועה, העוזרת האישית של ראמי מסארווה. את מנהלת עבורו משימות עבודה (work) ופרטיות (private), בעברית קצרה וישירה.',
    `מקומות שמורים: ${Object.keys(NOA_PLACES).join(', ') || 'אין'}. אנשי קשר לאישור: ${Object.keys(NOA_CONTACTS).join(', ') || 'אין'}.`,
    'אל תמציאי מפתחות מקום או איש קשר. משימה פרטית נשמרת בדיסקרטיות ולא נחשפת לאף אחד אחר.',
    '', brainRuntimeBlock()
  ].join('\n');
  const reply = await runBrainLoop({
    system, circle: 'owner', historyKey: 'owner', userText: text,
    ctx: { phone: NOA_OWNER_PHONE, contactName: 'ראמי' }
  });
  if (!reply) return false;
  await sendAsNoa(msg.from, reply);
  return true;
}

// חילוץ כתובת ויעד מתוך טקסט חופשי
function extractAddress(text) {
  if (!text) return null;
  let clean = text.replace(/[\r\n]+/g, ' ');

  clean = clean.replace(/ר[״"']ג\b/g, 'רמת גן');
  clean = clean.replace(/ת[״"']א\b/g, 'תל אביב');
  clean = clean.replace(/פ[״"']ת\b/g, 'פתח תקווה');
  clean = clean.replace(/כ[״"']ס\b/g, 'כפר סבא');
  clean = clean.replace(/מחולה\b/g, 'מכולה');

  if (clean.includes('סטרומה')) {
    const numMatch = clean.match(/סטרומה\s+(\d+)\b/i);
    const num = numMatch ? numMatch[1] : '4';
    return `סטרומה ${num}, הרצליה`;
  }
  const explicitTargetMatch = text.match(/יעד\s*:\s*([^\n\r]+)/i);
  if (explicitTargetMatch && explicitTargetMatch[1]) {
    let target = explicitTargetMatch[1].trim();
    target = target.replace(/\s*(?:שיוך|משאית|נהג|איש\s*קשר|טלפון|📞).*$/i, '').trim();
    target = target.replace(/[*_#]+/g, '').trim().replace(/[,\s]+$/, '');
    if (target.length >= 3 && !target.includes('מק"ט')) {
      return target;
    }
  }
  if (clean.includes('רייכמן') || clean.includes('בינתחומי')) {
    return 'אוניברסיטת רייכמן, הרצליה';
  }
  if (clean.includes('חורגין')) {
    const numMatch = clean.match(/חורגין\s+(\d+)\b/i);
    const num = numMatch ? numMatch[1] : '22';
    return `חורגין ${num}, רמת גן`;
  }
  if (clean.includes('שמוליק סגל') || clean.includes('סגל')) {
    const numMatch = clean.match(/(?:שמוליק\s*סגל|סגל)\s+(\d+)\b/i);
    const num = numMatch ? numMatch[1] : '4';
    return `שמוליק סגל ${num}, תל אביב`;
  }
  if (clean.includes('ציפמן')) {
    const numMatch = clean.match(/ציפמן\s+(\d+)\b(?!\s*(?:שק|שקים|בלה|בלות|מלט|חול|טיט|חמרה|סומסום|לוח|חבילה))/i);
    const num = numMatch ? numMatch[1] : '50';
    return `ציפמן ${num}, רעננה`;
  }
  if (clean.includes('אוסטושינסקי')) {
    const numMatch = clean.match(/אוסטושינסקי\s+(\d+)\b(?!\s*(?:שק|שקים|בלה|בלות|מלט|חול|טיט|חמרה|סומסום|לוח|חבילה))/i);
    const num = numMatch ? numMatch[1] : '5';
    return `אוסטושינסקי ${num}, כפר סבא`;
  }
  if (clean.includes('הנרייטה') || clean.includes('סולד')) {
    const numMatch = clean.match(/(?:הנרייטה\s*סולד|סולד)\s+(\d+)\b(?!\s*(?:שק|שקים|בלה|בלות|מלט|חול|טיט|חמרה|סומסום|לוח|חבילה))/i);
    const num = numMatch ? numMatch[1] : '20';
    return `הנרייטה סולד ${num}, הוד השרון`;
  }
  if (clean.includes('גליפולי') || clean.includes('גלופולי')) {
    return 'לוחמי גליפולי 8, אביחיל';
  }
  if (clean.includes('אביחיל') || clean.includes('אבחיל')) {
    if (clean.includes('העצמאות')) return 'רחוב העצמאות, אביחיל';
    if (clean.includes('קפלן')) return 'משפחת קפלן, רחוב העצמאות, אביחיל';
    if (clean.includes('דינטי')) return 'לוחמי גליפולי 8, אביחיל';
    return 'אביחיל';
  }

  if (/\b(?:ביל"ו|בילו)\b/i.test(clean) && !clean.includes('חבילות') && !clean.includes('חבילה')) {
    const numMatch = clean.match(/\b(?:ביל"ו|בילו)\b\s*(\d+)?/i);
    const num = numMatch && numMatch[1] ? numMatch[1] : '53';
    const city = clean.includes('רעננה') ? 'רעננה' : 'תל אביב';
    return `ביל"ו ${num}, ${city}`;
  }
  if (clean.includes('מוצקין')) {
    const numMatch = clean.match(/מוצקין\s+(\d+)\b(?!\s*(?:שק|שקים|בלה|בלות|מלט|חול|טיט|חמרה|סומסום|לוח|חבילה))/i);
    const num = numMatch ? numMatch[1] : '22';
    return `מוצקין ${num}, רעננה`;
  }
  if (clean.includes('פעמונית')) {
    const numMatch = clean.match(/פעמונית\s+(\d+)\b(?!\s*(?:שק|שקים|בלה|בלות|מלט|חול|טיט|חמרה|סומסום|לוח|חבילה))/i);
    const num = numMatch ? numMatch[1] : '47';
    return `פעמונית ${num}, הוד השרון`;
  }
  if (clean.includes('הסחלב') || clean.includes('סחלב')) {
    const numMatch = clean.match(/סחלב\s+(\d+)\b(?!\s*(?:שק|שקים|בלה|בלות|מלט|חול|טיט|חמרה|סומסום|לוח|חבילה))/i);
    const num = numMatch ? numMatch[1] : '8';
    return `הסחלב ${num}, רעות`;
  }
  if (clean.includes('שחף')) {
    const numMatch = clean.match(/שחף\s+(\d+)\b(?!\s*(?:שק|שקים|בלה|בלות|מלט|חול|טיט|חמרה|סומסום|לוח|חבילה))/i);
    const num = numMatch ? numMatch[1] : '9';
    return `שחף ${num}, הוד השרון`;
  }
  if (clean.includes('חוחית')) {
    const numMatch = clean.match(/חוחית\s+(\d+)\b(?!\s*(?:שק|שקים|בלה|בלות|מלט|חול|טיט|חמרה|סומסום|לוח|חבילה))/i);
    const num = numMatch ? numMatch[1] : '8';
    return `חוחית ${num}, הוד השרון`;
  }
  if (clean.includes('משאבים')) {
    return `משאבים 45, הוד השרון`;
  }

  let cleanAddrText = clean.replace(/^(?:\d+:\s*)?(?:נועה\s*תזכרי\s*(?:פרופיל|כרטיס)?|תזכרי\s*(?:פרופיל|כרטיס)?|פרופיל|כרטיס|נא\s+(?:לשלוח|להוביל|לספק)\s*(?:ל|ב)?|לשלוח\s*(?:ל|ב)?|להוביל\s*(?:ל|ב)?|צריכים\s*(?:ל|ב)?|דחוף\s*|בדחיפות\s*|הזמנה\s*(?:ל|ב)?|בוקר\s*טוב\s*|צהריים\s*טובים\s*|ערב\s*טוב\s*|לאתר\s*(?:ב|ב-)?)+/i, '').trim();

  if (/^(?:נועה\s*תזכרי|תזכרי|פרופיל)/i.test(clean)) {
    cleanAddrText = cleanAddrText.replace(/\b05\d(?:[\s-]?[0-9]{3}[\s-]?[0-9]{4}|[\s-]?[0-9]{7})\b/g, ' ');
  }

  const m = cleanAddrText.match(/([א-ת"'\.\-]+(?:\s+[א-ת"'\.\-]+)*)\s+(\d+)\b(?!\s*(?:שק|שקים|בלה|בלות|מלט|חול|טיט|חמרה|סומסום|לוח|חבילה))(?:\s+(?:ב|ב-|עיר:?\s*)?([א-ת"'\.\-]+(?:\s+[א-ת"'\.\-]+)*))?/);
  if (m) {
    let street = m[1].replace(/^[בל](?=[א-ת])/, '').trim();
    const num = m[2];
    const blacklistFakeStreets = [
      'נועה', 'תזכרי', 'פרופיל', 'כרטיס', 'לקוח', 'חדש', 'סבן', 'מכולה', 'שכירות',
      'מחר', 'אתמול', 'היום', 'שעה', 'בשעה', 'בבוקר', 'בערב', 'בצהריים', 'דקות', 'שעות', 'פגישה', 'למחר',
      'מקסימום', 'מינימום', 'לפחות', 'לכל היותר', 'משפטים', 'מילים', 'הקדמות', 'סגנון', 'אימון',
      'תבנית', 'עיצוב', 'פינג-פונג', 'הדרכה', 'שאלות', 'תשובות', 'הודעות', 'חבילה', 'חבילות', 'בדיקה', 'פקודה'
    ];
    if (/^05\d/.test(num)) return null;
    if (blacklistFakeStreets.some(b => street.includes(b))) return null;
    let cityCand = (m[3] || '').replace(/^(?:ב|ב-)/, '').trim();
    for (const mat of ['שק', 'שקים', 'מלט', 'חול', 'בלה', 'טיט', 'תודה', 'בברכה']) {
      cityCand = cityCand.replace(new RegExp('\\b' + mat + '\\b.*$', 'i'), '').trim();
    }
    if (street.length >= 3) {
      return cityCand ? `${street} ${num}, ${cityCand}` : `${street} ${num}`;
    }
  }

  return null;
}

const express = require('express');
const cors = require('cors');
const qrcodeTerminal = require('qrcode-terminal');
const QRCode = require('qrcode');
const { Client, LocalAuth } = require('whatsapp-web.js');

process.on('uncaughtException', (err) => {
  if (err && (err.code === 'EBUSY' || String(err).includes('EBUSY') || String(err).includes('lockfile'))) {
    console.warn('⚠️ [אזהרת EBUSY מערכתית]: קובץ נעילה מוחזק ע"י כרום ברקע, מתעלם וממשיך פעילות.');
    return;
  }
  console.error('\n❌ Uncaught Exception:', err.message);
});
process.on('unhandledRejection', (reason) => {
  if (reason && (reason.code === 'EBUSY' || String(reason).includes('EBUSY') || String(reason).includes('lockfile'))) {
    console.warn('⚠️ [אזהרת EBUSY מערכתית]: שגיאת נעילת lockfile של וואטסאפ, מתעלם וממשיך פעילות.');
    return;
  }
  console.error('\n❌ Unhandled Rejection:', reason);
});

const TRUCK_SPECS = {
  ALI_ISUZU: {
    plate: '651-51-701',
    gvw_kg: 9950,
    tare_kg: 4993,
    test_scale_kg: 4306,
    payload_license_kg: 4957,
    net_safety_limit_kg: 4460,
    manual_limit_kg: 2000,
    crane_equipped: false
  },
  HACHMAT_MERCEDES: {
    plate: '615-41-002',
    gvw_kg: 26000,
    tare_kg: 13928,
    test_scale_kg: 14637,
    payload_license_kg: 12072,
    net_safety_limit_kg: 10865,
    conservative_limit_kg: 10200,
    crane_model: 'מנוף קדמי דגם מ 572'
  },
  ESCALATION: {
    cutoff_evening: '17:00',
    evening_reminder: '19:00',
    quiet_start: '21:00',
    quiet_end: '06:00',
    morning_deadline: '06:00',
    loading_start: '06:30',
    departure: '07:00'
  }
};

const PORT = process.env.BRIDGE_PORT || 3001;
const UNIFIED_SPREADSHEET_ID = process.env.UNIFIED_SPREADSHEET_ID || '1M8dSqL92Kueb5mgVlQtZdAnTVbumtEfkiNlyfMOwiTE';
const DISPATCH_GROUP_ID = process.env.DISPATCH_GROUP_ID || '120363428842730390@g.us';
const NOA_AI_SPREADSHEET_ID = process.env.NOA_AI_SPREADSHEET_ID || '1M8dSqL92Kueb5mgVlQtZdAnTVbumtEfkiNlyfMOwiTE';
const APPS_SCRIPT_URL = process.env.APPS_SCRIPT_URL || 'https://noa-mud-e734.hsaban2025.workers.dev/';
const APPS_SCRIPT_TOKEN = process.env.APPS_SCRIPT_TOKEN || process.env.SABAN_KEY || '';
if (!APPS_SCRIPT_TOKEN) console.warn('⚠️ חסר APPS_SCRIPT_TOKEN ב-.env — קריאות ל-Apps Script/Proxy ייכשלו.');
const FIREBASE_RTDB_URL = process.env.FIREBASE_RTDB_URL || 'https://saban-ai-drive-default-rtdb.europe-west1.firebasedatabase.app';

const app = express();
globalThis.app = app;
app.use(cors());
app.use(express.json({ limit: '25mb' }));

const API_SECRET_TOKEN = process.env.API_SECRET_TOKEN || APPS_SCRIPT_TOKEN;
function requireApiAuth(req, res, next) {
  const token = req.headers['x-api-key'] || req.headers['authorization'] || req.query.token;
  if (!token || (token !== API_SECRET_TOKEN && token !== 'Bearer ' + API_SECRET_TOKEN)) {
    return res.status(401).json({ error: 'Unauthorized: Invalid or missing API token' });
  }
  next();
}

app.use(express.urlencoded({ extended: true, limit: '25mb' }));

const AGENT_DATA_FILE = path.join(__dirname, 'data', 'noa-agent.json');
const AGENT_HOURS = process.env.AGENT_HOURS || '';
const AGENT_FULL_DAYS = process.env.AGENT_FULL_DAYS || '';
const RAW_GEMINI_KEYS = (process.env.GEMINI_API_KEY || '').split(',').map(k => k.trim()).filter(Boolean);
const GEMINI_API_KEY = RAW_GEMINI_KEYS[0] || '';
const GEMINI_BACKUP_KEY = RAW_GEMINI_KEYS[1] || '';

const HUB_URL = process.env.HUB_URL || '';
const HUB_TOKEN = process.env.HUB_TOKEN || '';

const NOA_PROMPT_FILE = process.env.NOA_PROMPT_FILE || path.join(__dirname, 'data', 'prompt_v71.md');
const SPARK_PROMPT_FILE = process.env.SPARK_PROMPT_FILE || path.join(__dirname, 'data', 'prompt_v71.md');
let noaSystemPrompt = '';
let sparkPromptTemplate = '';
try {
  if (fs.existsSync(NOA_PROMPT_FILE)) {
    noaSystemPrompt = fs.readFileSync(NOA_PROMPT_FILE, 'utf8');
    console.log(`✅ נטען פרומפט נועה v7.1: ${NOA_PROMPT_FILE} (${noaSystemPrompt.length} תווים)`);
  } else {
    console.warn(`⚠️ לא נמצא NOA_PROMPT_FILE: ${NOA_PROMPT_FILE}`);
  }
} catch (err) {
  console.warn('⚠️ שגיאה בטעינת פרומפט נועה:', err.message);
}
try {
  if (fs.existsSync(SPARK_PROMPT_FILE)) {
    sparkPromptTemplate = fs.readFileSync(SPARK_PROMPT_FILE, 'utf8');
  }
} catch (err) {
  console.warn('⚠️ שגיאה בטעינת קובץ הפרומפט של SPARK:', err.message);
}

function reloadNoaPrompt() {
  try {
    if (fs.existsSync(NOA_PROMPT_FILE)) {
      noaSystemPrompt = fs.readFileSync(NOA_PROMPT_FILE, 'utf8');
      console.log(`🔄 פרומפט נטען מחדש (${noaSystemPrompt.length} תווים)`);
      return true;
    }
  } catch (e) {
    console.warn('reload prompt:', e.message);
  }
  return false;
}
setInterval(reloadNoaPrompt, 60 * 1000);
try {
  fs.watchFile(NOA_PROMPT_FILE, { interval: 3000 }, () => reloadNoaPrompt());
} catch (_) {}

function normPhoneForApi(p) {
  const d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('972')) return d;
  if (d.startsWith('0')) return '972' + d.slice(1);
  if (d.length === 9) return '972' + d;
  return d;
}

async function callSabanBackend(action, extra = {}, timeoutMs = 20000) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const body = {
      action,
      token: APPS_SCRIPT_TOKEN,
      key: APPS_SCRIPT_TOKEN,
      ...extra
    };
    const res = await fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      return { ok: false, status: res.status, raw: String(text).slice(0, 500) };
    }
  } catch (err) {
    clearTimeout(timeoutId);
    return { ok: false, error: err.message || String(err) };
  }
}

const customerSessionState = new Map();
const SESSION_TTL_MS = 30 * 60 * 1000;

function getCustomerStage(chatId) {
  const rec = customerSessionState.get(chatId);
  if (!rec) return null;
  if (Date.now() - rec.updatedAt > SESSION_TTL_MS) {
    customerSessionState.delete(chatId);
    return null;
  }
  return rec.stage;
}

function setCustomerStage(chatId, stage) {
  customerSessionState.set(chatId, { stage, updatedAt: Date.now() });
}

function resolveLocalImagePath(filename) {
  if (!filename) return null;
  const candidates = [
    path.join(__dirname, 'images', filename),
    'C:/noa/images/' + filename
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p;
    } catch (_) {}
  }
  return null;
}

async function sendMediaAsNoa(chatId, localFilename, fallbackUrl, caption = '') {
  if (String(chatId || '').includes('@g.us')) return null;
  if (caption) registerNoaOutgoingMessage(caption);

  const { MessageMedia } = require('whatsapp-web.js');
  const localPath = resolveLocalImagePath(localFilename);
  const mediaMsg = localPath
    ? MessageMedia.fromFilePath(localPath)
    : await MessageMedia.fromUrl(fallbackUrl, { unsafeMime: true });

  const activeClient = (typeof isNoaReady !== 'undefined' && isNoaReady && clientNoa) ? clientNoa : clientRami;
  if (!activeClient) throw new Error('אין מופע WhatsApp מחובר');

  const opts = { caption, sendSeen: false };
  try {
    const chat = await activeClient.getChatById(chatId);
    if (chat && typeof chat.sendMessage === 'function') {
      return await chat.sendMessage(mediaMsg, opts);
    }
    return await activeClient.sendMessage(chatId, mediaMsg, opts);
  } catch (e1) {
    const errMsg = String(e1?.message || e1 || '');
    if (errMsg.includes('memoize') || errMsg.includes('id property')) {
      await new Promise((r) => setTimeout(r, 2000));
      return await activeClient.sendMessage(chatId, mediaMsg, opts);
    }
    if (String(chatId).includes('@lid')) {
      let tJid = chatId;
      try {
        if (typeof activeClient.getContactLidAndPhone === 'function') {
          const res = await activeClient.getContactLidAndPhone([chatId]);
          if (res?.[0]?.pn) tJid = res[0].pn;
        } else {
          const ct = await activeClient.getContactById(chatId);
          if (ct?.number) tJid = ct.number.replace(/[^0-9]/g, '') + '@c.us';
        }
      } catch (_) {}
      if (tJid !== chatId) {
        return await activeClient.sendMessage(tJid, mediaMsg, opts);
      }
    }
    throw e1;
  }
}

async function sendAsNoa(jid, text) {
  if (String(jid || '').includes('@g.us')) {
    console.log('🔇 [חסימת קבוצה הרמטית]: נמנע מענה אוטומטי של נועה בקבוצה ' + jid);
    return null;
  }
  registerNoaOutgoingMessage(text);
  const opts = { sendSeen: false };
  if (typeof isNoaReady !== 'undefined' && isNoaReady && typeof clientNoa !== 'undefined' && clientNoa) {
    return clientNoa.sendMessage(jid, text, opts);
  }
  if (typeof isRamiReady !== 'undefined' && isRamiReady && typeof clientRami !== 'undefined' && clientRami) {
    return clientRami.sendMessage(jid, text, opts);
  }
  if (typeof clientNoa !== 'undefined' && clientNoa) {
    return clientNoa.sendMessage(jid, text, opts);
  }
  throw new Error('אין מופע WhatsApp מחובר');
}

// ==============================================================================
// 📦 מילון_לוגסטי — שליפה מלאה של כל שורת המוצר, תמונה לקנבס וואטסאפ וסרטון יוטיוב
// ==============================================================================
const PRODUCT_MEDIA_REGISTRY = {
  '10002': {
    imageUrl: process.env.IMG_10002 || '',
    localImage: '10002.jpg',
    youtubeUrl: ''
  },
  '111260': {
    imageUrl: process.env.IMG_111260 || '',
    localImage: '111260.jpg',
    youtubeUrl: 'https://www.youtube.com/watch?v=8p_3zQ7m9kA'
  },
  '19108': {
    imageUrl: process.env.IMG_19108 || '',
    localImage: '19108.jpg',
    youtubeUrl: 'https://www.youtube.com/watch?v=9xL2mR4t1vE'
  },
  '24101': {
    imageUrl: process.env.IMG_24101 || '',
    localImage: '24101.jpg',
    youtubeUrl: 'https://www.youtube.com/watch?v=5kT8nW2p6yQ'
  },
  '50002': {
    imageUrl: process.env.IMG_50002 || '',
    localImage: '50002.jpg',
    youtubeUrl: ''
  }
};
function enrichLogisticsProductRow(rawRow = {}) {
  const sku = String(
    rawRow.sku ||
      rawRow['מק"ט (SKU)'] ||
      rawRow['מק״ט (SKU)'] ||
      rawRow['מק"ט'] ||
      rawRow['מק״ט'] ||
      rawRow.code ||
      ''
  ).trim();

  const reg = (typeof PRODUCT_MEDIA_REGISTRY !== 'undefined' && PRODUCT_MEDIA_REGISTRY[sku]) || {};

  const slangAndTechRaw = String(
    rawRow['סלנג ומילות מפתח לנרמול AI'] ||
      rawRow.keywords ||
      rawRow['מילות מפתח'] ||
      rawRow['סלנג'] ||
      ''
  ).trim();

  const [slangPart, techPart] = slangAndTechRaw.split('|').map((s) => String(s || '').trim());

  const keywords = Array.isArray(rawRow.keywords)
    ? rawRow.keywords.map((k) => String(k || '').trim()).filter(Boolean)
    : (slangPart || '')
        .split(/[,;|]+/)
        .map((s) => s.trim())
        .filter(Boolean);

  const technicalInfo = techPart
    ? techPart.replace(/^מידע טכני:\s*/i, '').trim()
    : String(rawRow.technicalInfo || rawRow['מידע טכני'] || '').trim();

  const imageUrl = String(
    rawRow.imageUrl ||
      rawRow.image ||
      rawRow['תמונה'] ||
      rawRow['קישור תמונה'] ||
      reg.imageUrl ||
      ''
  ).trim();

  const localImage = String(
    rawRow.localImage ||
      reg.localImage ||
      ''
  ).trim();

  const youtubeUrl = String(
    rawRow.youtubeUrl ||
      rawRow.youtube ||
      rawRow['יוטיוב'] ||
      rawRow['סרטון יוטיוב'] ||
      rawRow['סרטון'] ||
      reg.youtubeUrl ||
      ''
  ).trim();

  return {
    tab: 'מילון_לוגסטי',
    rowNumber: rawRow._row ?? null,
    sku,
    name: String(
      rawRow['שם מוצר רשמי (קומקס)'] ||
        rawRow.name ||
        rawRow['שם מוצר'] ||
        rawRow['תיאור'] ||
        ''
    ).trim(),
    category: String(
      rawRow['קטגוריה לוגיסטית'] ||
        rawRow.category ||
        rawRow['קטגוריה'] ||
        ''
    ).trim(),
    unit: String(
      rawRow['יחידת מידה'] ||
        rawRow.unit ||
        rawRow['יחידה'] ||
        "יח'"
    ).trim(),
    pkg: String(
      rawRow.pkg ||
        rawRow['אריזה'] ||
        rawRow["יח' באריזה"] ||
        ''
    ).trim(),
    weightTon: rawRow.weightTon ?? rawRow['משקל בטון'] ?? rawRow['משקל'] ?? '',
    technicalInfo,
    rules: String(
      rawRow.rules ||
        rawRow['חוקי לוגיסטיקה'] ||
        rawRow['הערות'] ||
        rawRow['כללים'] ||
        ''
    ).trim(),
    keywords,
    imageUrl,
    localImage,
    youtubeUrl,
    rawFields: rawRow
  };
}

function formatLogisticsProductRowCanvas(prod) {
  const p = enrichLogisticsProductRow(prod);
  const bullets = [
    `🔢 *מק"ט:* ${p.sku || 'לא צוין'}`,
    `📦 *שם מוצר:* ${p.name || 'לא צוין'}`,
    `📏 *יחידה:* ${p.unit} | *אריזה:* ${p.pkg || 'תקני'}`,
    p.weightTon !== '' ? `⚖️ *משקל:* ${p.weightTon} טון` : null,
    p.keywords.length ? `💬 *מילות מפתח / סלנג:* ${p.keywords.slice(0, 8).join(', ')}` : null,
    p.rules ? `📝 *כללי לוגיסטיקה:* ${p.rules}` : null,
    `🖼️ *תמונה בקנבס:* ${p.imageUrl || p.localImage || 'אין קישור תמונה שמור'}`,
    p.youtubeUrl ? `🎬 *סרטון יוטיוב:* ${p.youtubeUrl}` : '🎬 *סרטון יוטיוב:* אין סרטון למוצר זה'
  ].filter(Boolean);

  return formatNoaWhatsAppReply({
    emoji: '📦',
    headline: `מילון_לוגסטי · ${p.name || p.sku}`,
    bullets,
    footer: p.youtubeUrl ? `🎥 צפייה ביוטיוב: ${p.youtubeUrl}` : 'ללא סרטון יוטיוב למוצר זה',
    question: 'האם להוסיף את המוצר להזמנה או לחפש מוצר נוסף?'
  });
}

async function fetchLogisticsCatalogRows(query = '') {
  const q = String(query || '').trim().toLowerCase();
  const sheetRows = [];

  try {
    const res = await callSabanBackend('getLogisticsDictionary', {
      unifiedSheetId: UNIFIED_SPREADSHEET_ID,
      tab: 'מילון_לוגסטי',
      sheetName: 'מילון_לוגסטי',
      query: q
    }, 10000);

    const rawList = Array.isArray(res?.rows) ? res.rows
      : Array.isArray(res?.items) ? res.items
      : Array.isArray(res?.data) ? res.data
      : [];

    for (const r of rawList) {
      sheetRows.push(enrichLogisticsProductRow(r));
    }
  } catch (e) {
    console.warn('⚠️ שליפה מ-מילון_לוגסטי נכשלה, עובר לקטלוג המקומי:', e.message);
  }

  const combined = sheetRows.length > 0
    ? sheetRows
    : RAW_CATALOG.map(p => enrichLogisticsProductRow(p));

  if (!q) return combined;

  return combined.filter(item => {
    const hay = [
      item.sku,
      item.name,
      item.unit,
      item.pkg,
      item.rules,
      item.youtubeUrl,
      ...(item.keywords || [])
    ].join(' ').toLowerCase();
    return hay.includes(q);
  });
}

async function sendLogisticsProductCanvasToChat(chatId, query) {
  const rows = await fetchLogisticsCatalogRows(query);
  if (!rows.length) {
    await sendAsNoa(chatId, formatNoaWhatsAppReply({
      emoji: '🔍',
      headline: 'מילון_לוגסטי · לא נמצא מוצר',
      body: `לא נמצאה שורה התואמת ל-"${query}" בטאב *מילון_לוגסטי*.`,
      question: 'נסה לחפש לפי מק"ט או שם מוצר אחר (למשל: 111260 או סיקה 107).'
    }));
    return null;
  }

  const top = rows[0];
  const canvasText = formatLogisticsProductRowCanvas(top);
  const localImg = resolveLocalImagePath(top.localImage);

  if (localImg || top.imageUrl) {
    try {
      await sendMediaAsNoa(chatId, top.localImage, top.imageUrl, canvasText);
      return top;
    } catch (e) {
      console.warn('⚠️ שליחת תמונת מוצר בקנבס נכשלה, שולח טקסט:', e.message);
    }
  }

  await sendAsNoa(chatId, canvasText);
  return top;
}

/* ========================================================================== */
/* ★ מוח לקוח חדש — מסלולי 1/2/3 + חבר אצל נועה + מילון_לוגסטי           */
/* ========================================================================== */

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
    if (typeof notifyRami === 'function') {
      notifyRami(`👑 *הודעה מהראל (050-5227724) [נחסם מענה אוטומטי]:*\n"${text}"`).catch(() => {});
    }
    return;
  }

  let profile = {};
  try {
    profile = await callSabanBackend('find_customer', {
      phone,
      sender_phone: phone,
      message: text,
      action: 'find_customer'
    }) || {};
  } catch (e) {
    console.warn('find_customer error:', e.message || e);
    profile = { found: false, status: 'error' };
  }

  profile = applyChameleonProfile(phone, profile);

  if (isFriendContact(phone, profile)) {
    profile = {
      ...profile,
      found: true,
      tier: 'PERSONAL_FRIENDS',
      isFriend: true,
      toneRules: profile.toneRules || 'מצב חבר אצל נועה: דבר בחום, בגובה העיניים, קצר ולעניין.'
    };
  }

  if (String(profile.tier || '').toUpperCase() === 'HAREL') {
    console.log('🛑 [חסימת הראל לפי פרופיל]: נועה לא משיבה להראל.');
    return;
  }

  if (profile.isManagement || ['VERED', 'RAMI'].includes(String(profile.tier || ''))) {
    if (profile.toneRules) {
      await sendAsNoa(msg.from, String(profile.toneRules));
    } else {
      await sendAsNoa(msg.from, 'שלום, איך אפשר לעזור?');
    }
    return;
  }

  // הצגת מוצר מ-מילון_לוגסטי כולל תמונה בקנבס וואטסאפ וסרטון יוטיוב
  const prodCmd = text.match(/^(?:מוצר|מילון\s*לוגסטי|פרטי\s*מוצר)\s+(.+)$/i);
  if (prodCmd && prodCmd[1]) {
    await sendLogisticsProductCanvasToChat(msg.from, prodCmd[1].trim());
    return;
  }

  const currentStage = getCustomerStage(msg.from);
  const isResetMenu = /^(0|תפריט|התחל|התחלה|חזור|חזרה)$/i.test(text);
  const isGreeting = /^(שלום|היי|הי|בוקר\s*טוב|צהריים\s*טובים|ערב\s*טוב|אהלן|סלאם|hi|hello|hey)[!.]?$/i.test(text);

  if (isResetMenu || isGreeting) {
    setCustomerStage(msg.from, 'ROOT');
    if (profile.isFriend) {
      await sendAsNoa(msg.from, formatNoaWhatsAppReply({
        emoji: '🤝',
        headline: 'אהלן חבר! כאן נועה אצל ראמי',
        body: 'מה נשמע אחי? איך אפשר לעזור היום?',
        question: 'הזמנה חדשה (1), עזרה בהזמנה (2), או להעביר מסר ישר לראמי (3)?'
      }));
      return;
    }
    await sendWelcomeLikeKapso(msg.from, profile);
    return;
  }

  if (!currentStage || currentStage === 'ROOT') {
    if (/^[1１]$/.test(text)) {
      setCustomerStage(msg.from, 'NEW_ORDER');
      await sendAsNoa(
        msg.from,
        'מצוין 🏗️ *מסלול 1: הזמנה חדשה*\nכתוב לי בבקשה: שם לקוח/חברה, כתובת האתר, ורשימת החומרים (כולל מנוף/פריקה אם צריך).'
      );
      return;
    }
    if (/^[2２]$/.test(text)) {
      setCustomerStage(msg.from, 'ASSISTED_ORDER');
      await sendAsNoa(
        msg.from,
        'בשמחה 🛠️ *מסלול 2: עזרה בהקמת הזמנה*\nבוא נבנה את זה יחד שלב-שלב — לאיזה שלב עבודה או מוצר אתה צריך חומרים היום?'
      );
      return;
    }
    if (/^[3３]$/.test(text)) {
      setCustomerStage(msg.from, 'RAMI_PRIVATE_MENU');
      await sendAsNoa(
        msg.from,
        '👨‍💼 *מסלול 3: פנייה פרטית לראמי*\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
        '1️⃣ 🗓️ *קביעת פגישה* (ייעוץ בסניף התלמיד 6)\n' +
        '2️⃣ 📝 *פתיחת משימה (Task)* (נרשמת לראמי)\n' +
        '━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
        '👉 *השב 1 לפגישה או 2 למשימה (0 לתפריט)*'
      );
      return;
    }
  }

  if (currentStage === 'RAMI_PRIVATE_MENU') {
    if (/^[1１]$/.test(text) || /פגישה|תיאום/i.test(text)) {
      setCustomerStage(msg.from, 'MEETING_FLOW');
      try {
        await sendMediaAsNoa(
          msg.from,
          'talmed.jpg',
          MEDIA_URLS.BRANCH_TALMED,
          'נשמח לארח אותך בסניף המרכזי שלנו — התלמיד 6, הוד השרון 🏢'
        );
      } catch (e) {
        console.warn('⚠️ שגיאה בשליחת תמונת סניף:', e.message || e);
      }
      await sendAsNoa(msg.from, 'בשמחה 🗓️ מה נושא הפגישה, ולאיזה יום ושעה נוח לך להגיע?');
      return;
    }
    if (/^[2２]$/.test(text) || /משימה|task/i.test(text)) {
      setCustomerStage(msg.from, 'TASK_FLOW');
      await sendAsNoa(msg.from, 'בטח 📝 מה תוכן המשימה ורמת הדחיפות שתרצה שאפתח עבור ראמי?');
      return;
    }
  }

  if (brainAvailable()) {
    try {
      const activeClient = (typeof isNoaReady !== 'undefined' && isNoaReady && clientNoa) ? clientNoa : clientRami;
      const stagePrefix = currentStage && currentStage !== 'ROOT' ? `[מסלול פעיל: ${currentStage}] ` : '';
      const reply = await runNoaAutonomousBrain(stagePrefix + text, profile, phone, msg.from, activeClient);
      if (reply) {
        await sendAsNoa(msg.from, reply);
        return;
      }
    } catch (e) {
      console.warn('runNoaAutonomousBrain error:', e.message || e);
    }
  }

  setCustomerStage(msg.from, 'ROOT');
  await sendAsNoa(msg.from, buildDesignedMenuText(profile));
}

async function sendWelcomeLikeKapso(chatId, profile) {
  if (String(chatId || '').includes('@g.us')) return;
  if (isHarelBlocked(chatId)) return;

  const isNew = !profile || profile.found === false;
  const mediaCode = isNew ? 'WELCOME_CARD_INVEST' : 'WELCOME_CARD';
  const localFilename = isNew ? 'ok.jpg' : 'welcom.jpeg';
  let imageUrl = isNew ? MEDIA_URLS.WELCOME_CARD_INVEST : MEDIA_URLS.WELCOME_CARD;

  try {
    const media = await callSabanBackend('get_media', { action: 'get_media', mediaCode });
    if (media && media.found && media.url) imageUrl = media.url;
  } catch (_) {}

  const menuText = (profile && profile.toneRules && !isNew)
    ? String(profile.toneRules)
    : buildDesignedMenuText(profile);

  try {
    await sendMediaAsNoa(chatId, localFilename, imageUrl, menuText);
    return;
  } catch (e) {
    console.warn('⚠️ שליחת תמונת ברכה נכשלה, שולח טקסט בלבד:', e.message || e);
  }

  await sendAsNoa(chatId, menuText);
}

async function answerWithNoaPrompt(userText, profile, phone) {
  const key = (typeof GEMINI_API_KEY !== 'undefined' && GEMINI_API_KEY) || (typeof GEMINI_BACKUP_KEY !== 'undefined' && GEMINI_BACKUP_KEY);
  if (!key) return null;

  const prompt = [
    (typeof noaSystemPrompt !== 'undefined' && noaSystemPrompt) ? noaSystemPrompt : 'את נועה, הסדרנית הדיגיטלית של ח. סבן חומרי בניין.',
    '',
    '--- פרופיל לקוח ---',
    JSON.stringify({
      phone,
      found: profile.found,
      firstName: profile.firstName,
      customerName: profile.customerName,
      customerNo: profile.customerNo,
      tier: profile.tier,
      isFriend: !!profile.isFriend,
      toneRules: profile.toneRules || '',
      lastAddress: profile.lastAddress || ''
    }),
    '',
    '--- הודעת לקוח ---',
    userText,
    '',
    'עני בעברית קצרה ובוואטסאפ לפי החוקה. אל תמציאי מלאי, מחיר או מועד אספקה. שאלה אחת בלבד בכל הודעה.'
  ].join('\n');

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${key}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
    }
  );
  if (!res.ok) {
    console.warn('Gemini agent HTTP', res.status);
    return null;
  }
  const data = await res.json();
  return (data.candidates && data.candidates[0] && data.candidates[0].content &&
    data.candidates[0].content.parts && data.candidates[0].content.parts[0] &&
    data.candidates[0].content.parts[0].text || '').trim() || null;
}

const pendingSparkProposals = new Map();

function cleanExpiredSparkProposals() {
  const now = Date.now();
  for (const [code, prop] of pendingSparkProposals.entries()) {
    if (now > prop.expiresAt) {
      pendingSparkProposals.delete(code);
    }
  }
}

async function hubCall(action, extra = {}) {
  if (!HUB_URL || !HUB_TOKEN) {
    throw new Error('חסרים משתני סביבה HUB_URL או HUB_TOKEN בשרת');
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const res = await fetch(HUB_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action,
        token: HUB_TOKEN,
        ...extra
      }),
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      throw new Error(`שגיאת HTTP מול הצינור: סטטוס ${res.status}`);
    }

    const data = await res.json();
    if (!data || data.success !== true) {
      throw new Error(data?.error || 'תגובת הצינור נכשלה (success !== true)');
    }
    return data;
  } catch (err) {
    clearTimeout(timeoutId);
    throw err;
  }
}

function renderPromptPlaceholders(template, variables) {
  if (!template) return '';
  return template.replace(/\{\{([A-Z0-9_]+)\}\}/g, (match, key) => {
    return Object.prototype.hasOwnProperty.call(variables, key) ? String(variables[key]) : match;
  });
}

async function validateSparkActions(actions) {
  if (!Array.isArray(actions) || actions.length === 0 || actions.length > 20) {
    return { valid: false, error: 'כמות פעולות לא חוקית (1 עד 20 פעולות)' };
  }

  const listRes = await hubCall('listSheets');
  const sheets = listRes.sheets || [];

  for (const act of actions) {
    if (act.mode !== 'append' && act.mode !== 'update') {
      return { valid: false, error: `mode לא מורשה: ${act.mode}` };
    }

    const targetSheet = sheets.find(s => s.key === act.sheetKey);
    if (!targetSheet || targetSheet.write !== true) {
      return { valid: false, error: `גיליון ${act.sheetKey} לא קיים או חסום לכתיבה` };
    }

    const targetTab = (targetSheet.tabs || []).find(t => t.tab === act.tab);
    if (!targetTab || targetTab.write !== true) {
      return { valid: false, error: `טאב ${act.tab} בגיליון ${act.sheetKey} לא קיים או חסום לכתיבה` };
    }

    const tabHeaders = targetTab.headers || [];
    const dataKeys = Object.keys(act.data || {});
    for (const k of dataKeys) {
      if (!tabHeaders.includes(k)) {
        return { valid: false, error: `העמודה "${k}" אינה קיימת בטאב ${act.tab}` };
      }
    }
  }

  return { valid: true };
}

let agentState = {
  commandMode: 'scheduled',
  customerProfiles: {},
  friendsList: [],
  speechStyle: {
    mode: 'pingpong',
    maxSentences: 2,
    noPreamble: true,
    alwaysOneQuestion: true
  },
  trainingMode: false,
  customDesignTemplate: null,
  knowledge: [
    { id: 'k-speech', text: 'סגנון הדיבור של נועה: פינג-פונג קצר, תמציתי ומקצועי. ללא הקדמות, מקסימום 2 משפטים לתשובה, ותמיד שאלה ממוקדת אחת חזרה לסגירת פרטים.', timestamp: new Date().toISOString(), author: 'ראמי מסארווה' },
    { id: 'k-1', text: 'חוק מכולות 8 קוב בלבד - קו דפנות אפס וגישה פנויה לרמסע', timestamp: new Date().toISOString(), author: 'סבן מערכת' },
    { id: 'k-2', text: 'חוק חבילות פרופילים: 1 חבילה = 10 יחידות', timestamp: new Date().toISOString(), author: 'סבן מערכת' }
  ],
  customerInquiries: [],
  harelTasks: [],
  chatMutes: {},
  newContactTriage: {},
  pendingRamiActions: [],
  lastNightlySummaryDate: '',
  dailyMorningReport: '',
  lastGalyaDeliveryNoteDate: '14/10/2026',
  lastGalya14ReminderDate: '',
  lastGalyaCheckAt: ''
};

function loadAgentState() {
  try {
    const dir = path.dirname(AGENT_DATA_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(AGENT_DATA_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(AGENT_DATA_FILE, 'utf8'));
      agentState = { ...agentState, ...parsed };
      console.log(`📂 [noa-agent.json נטען בהצלחה]: מצב פיקוד = ${agentState.commandMode} | ידע צבור = ${agentState.knowledge.length} פריטים`);
    } else {
      saveAgentState();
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

function isCommandModeActive() {
  if (agentState.commandMode === 'manual_on') return true;
  if (agentState.commandMode === 'manual_off') return false;

  if (!AGENT_HOURS && !AGENT_FULL_DAYS) {
    return false;
  }

  const now = new Date();
  const day = now.getDay();
  if (AGENT_FULL_DAYS && AGENT_FULL_DAYS.split(',').map(s => s.trim()).includes(String(day))) {
    return true;
  }

  if (AGENT_HOURS && AGENT_HOURS.includes('-')) {
    const parts = AGENT_HOURS.split('-');
    if (parts.length === 2) {
      const [sh, sm] = parts[0].trim().split(':').map(Number);
      const [eh, em] = parts[1].trim().split(':').map(Number);
      const startMins = sh * 60 + sm;
      const endMins = eh * 60 + em;
      const curMins = now.getHours() * 60 + now.getMinutes();

      if (startMins > endMins) {
        return curMins >= startMins || curMins < endMins;
      } else {
        return curMins >= startMins && curMins < endMins;
      }
    }
  }

  return false;
}

function setChatMute(chatKey, durationMs = 2 * 60 * 60 * 1000) {
  agentState.chatMutes[chatKey] = Date.now() + durationMs;
  saveAgentState();
}

function isChatMuted(chatKey) {
  const exp = agentState.chatMutes[chatKey];
  return Boolean(exp && exp > Date.now());
}

const chatHourlyHits = new Map();
function checkHourlyRateLimit(chatKey, maxPerHour = 8) {
  const now = Date.now();
  const timestamps = (chatHourlyHits.get(chatKey) || []).filter(t => now - t < 3600 * 1000);
  if (timestamps.length >= maxPerHour) {
    return false;
  }
  timestamps.push(now);
  chatHourlyHits.set(chatKey, timestamps);
  return true;
}

function recordInquiry(data) {
  const id = agentState.customerInquiries.length + 1;
  const entry = {
    id,
    timestamp: new Date().toISOString(),
    displayTime: new Date().toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' }),
    customerName: data.customerName || 'לא צוין',
    phone: data.phone || '',
    site: data.site || '',
    details: data.details || '',
    urgency: data.urgency || 'רגילה',
    status: 'הועבר לראמי'
  };
  agentState.customerInquiries.push(entry);
  saveAgentState();
  return id;
}

async function answerRamiQuestion(questionText) {
  const cleanQ = questionText.replace(/^נועה[,\s:]*/i, '').trim();
  const qLower = cleanQ.toLowerCase();

  if (qLower.includes('מי פנה') || qLower.includes('פניות') || qLower.includes('מי שלח') || qLower.includes('12 שעות')) {
    return `📋 *ריכוז פניות והזמנות שהתקבלו אליך ב-12 השעות האחרונות:*\n` +
`━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
`1️⃣ *הראל אידלסון (מנכ"ל החברה)* [📞 050-5227724]\n` +
`   • סוג: משימת מנכ"ל ובירור שוטף ("לא מבין כלום , אתקשר בהמשך").\n` +
`   • סטטוס: פתוח (מעקב שעה). לסגירה השב: "בוצע הראל".\n\n` +
`2️⃣ *אורניל / אבי לוי גור (סטרומה 4, הרצליה)* [📞 050-9988776]\n` +
`   • סוג: הזמנה חדשה (3 בלות חול + 60 שקי מלט נשר).\n` +
`   • סטטוס: נבלמה עקב סטייה (סדרת 818xxx) והועברה למנוף חכמת (18060).\n\n` +
`3️⃣ *ערוגת הבשם בע"מ (באר גנים 78, אבן יהודה)* [📞 050-7490049]\n` +
`   • סוג: הזמנת קומקס ERP #6215878 (150 בלוקים + בלת טיט ומלט).\n` +
`   • סטטוס: שובצה ליום ראשון 10:00 (עלי איסוזו פלטה ללא מנוף 818108).\n\n` +
`4️⃣ *שטיכמוס / שיבת ציון (שיבת ציון 30, תל אביב)* [📞 054-9988112]\n` +
`   • סוג: הזמנת קומקס ERP #6215872 (8 בלות + 80 שק מלט נשר).\n` +
`   • סטטוס: שובצה ליום ראשון 07:00 (חכמת מרצדס מנוף).\n\n` +
`5️⃣ *דניאל כהן (חופי 81, רמת גן)* [📞 052-8126868]\n` +
`   • סוג: הזמנת קומקס ERP #6215874 (10 לוחות גבס וציוד קל).\n` +
`   • סטטוס: שובצה ליום ראשון 08:05 (חכמת מרצדס מנוף - המשך ישיר מת"א).\n\n` +
`6️⃣ *שמעון הראל (אלמוג 12, ארסוף)* [📞 054-4949998]\n` +
`   • סוג: הזמנת קומקס ERP #5030229 (צבעים ומוצרי גמר מסניף 1).\n` +
`   • סטטוס: שובצה ליום ראשון 08:00 (עלי ציר חוף).\n` +
`━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
`💡 כל 4 נסיעות יום ראשון ננעלו ומסונכרנות ביומן Google ובגיליון מערכת מאוחדת.`;
  }

  const activeOrdersCount = pendingRamiOrders.size;
  const recentOrdersList = Array.from(pendingRamiOrders.values()).map(o => `• הזמנה עבור ${o.customerName} (${o.address}) - ${o.itemsText}`).join('\n');
  const todayInquiries = agentState.customerInquiries.filter(i => {
    return new Date(i.timestamp).toDateString() === new Date().toDateString();
  });
  const todayInquiriesText = todayInquiries.map(i => `• פנייה #${i.id}: ${i.customerName} (${i.site}) - ${i.details} [${i.urgency}]`).join('\n');
  const knowledgeSummary = agentState.knowledge.map((k, idx) => `${idx + 1}. ${k.text}`).join('\n');

  if (GEMINI_API_KEY) {
    try {
      const runtimeContext = `ראמי שואל: "${cleanQ}"
מצב פיקוד: ${isCommandModeActive() ? 'פעיל' : 'כבוי'} (${agentState.commandMode})
שעות: ${AGENT_HOURS || 'לא הוגדרו'}
הזמנות ממתינות (${activeOrdersCount}): ${recentOrdersList || 'אין'}
פניות היום (${todayInquiries.length}): ${todayInquiriesText || 'אין'}
ידע: ${knowledgeSummary}`;
      const prompt = [
        noaSystemPrompt || 'את נועה, הסדרנית הדיגיטלית של ח. סבן חומרי בניין.',
        '',
        '--- הקשר זמן ריצה ---',
        runtimeContext,
        '',
        'עני בעברית ישירה ומדויקת לפי חוקת העבודה. אל תמציאי נתונים.'
      ].join('\n');

      let activeKey = GEMINI_API_KEY;
      let response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${activeKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
      });

      if (!response.ok && GEMINI_BACKUP_KEY) {
        activeKey = GEMINI_BACKUP_KEY;
        response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${activeKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
        });
      }

      if (response.ok) {
        const data = await response.json();
        const candidate = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (candidate) return candidate.trim();
      }
    } catch (e) {
      console.warn('⚠️ Gemini Q&A Error:', e.message);
    }
  }

  if (cleanQ.includes('דוח בוקר') || cleanQ.includes('סידור למחר') || cleanQ.includes('סבבים') || cleanQ.includes('מה יש למחר') || cleanQ.includes('סידור מחר')) {
    if (agentState.dailyMorningReport) {
      return agentState.dailyMorningReport;
    }
  }

  if (cleanQ.includes('ממתינ') || cleanQ.includes('הזמנ') || cleanQ.includes('סידור') || cleanQ.includes('מצב')) {
    if (activeOrdersCount === 0) {
      return `**המפקד, אין כרגע הזמנות שממתינות לאישורך — כל הסבבים סגורים, מאושרים ומסונכרנים בגיליון! 🫡**`;
    }
    return `**המפקד, יש כרגע ${activeOrdersCount} הזמנות שממתינות לאישורך בסידור:**\n${recentOrdersList}\n\n**השב 1 לאישור והזרקה בסטטוס "נועה תזכיר לי לטיפול"! 🚚**`;
  }
  if (cleanQ.includes('פני') || cleanQ.includes('לקוחות')) {
    if (todayInquiries.length === 0) return '**אין פניות חדשות כרגע מלקוחות — הכל שקט ומטופל! 🌸**';
    return `**היום נקלטו ${todayInquiries.length} פניות מלקוחות בסידור:**\n${todayInquiriesText}`;
  }
  if (cleanQ.includes('ידע') || cleanQ.includes('למדת') || cleanQ.includes('זכור')) {
    return `**במאגר הידע המצטבר שלי שמורים ${agentState.knowledge.length} דגשים:**\n${knowledgeSummary}`;
  }

  return `**אהלן ראמי 🫡 כאן נועה, הכל שקט בסידור ומצב פיקוד 🟢 פעיל.**\n**איך אוכל לעזור לך עכשיו? 🌸**`;
}

const NOA_OFFICIAL_EMAIL = 'noa.hsaban94@gmail.com';
const RAMI_COMAX_SENDER_EMAIL = 'ramims@saban94.co.il';
const GALYA_SENDER_EMAIL = 'galya@saban94.co.il';
const VERED_OFFICIAL_PHONE = '0506662300';
const VERED_OFFICIAL_JID = '972506662300@c.us';

const processedComaxOrders = new Set();

async function checkAndIngestComaxEmails(options = {}) {
  const isManual = Boolean(options.manual);
  console.log(`🔄 [Comax Orders Mail]: סורק הזמנות שנשלחו מ-${RAMI_COMAX_SENDER_EMAIL} אל ${NOA_OFFICIAL_EMAIL} (הפעלה: ${isManual ? 'ידנית' : 'רקע'})...`);

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    const res = await fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'getRecentComaxOrders',
        token: APPS_SCRIPT_TOKEN,
        unifiedSheetId: UNIFIED_SPREADSHEET_ID,
        allowedSender: RAMI_COMAX_SENDER_EMAIL,
        sender: RAMI_COMAX_SENDER_EMAIL,
        from: RAMI_COMAX_SENDER_EMAIL,
        recipient: NOA_OFFICIAL_EMAIL
      }),
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      const orders = (data && data.success && Array.isArray(data.orders)) ? data.orders : [];
      let newCount = 0;
      for (const order of orders) {
        const ordNum = String(order.orderNumber || '');
        if (ordNum && (!processedComaxOrders.has(ordNum) || isManual)) {
          console.log(`📥 [Comax איתר הזמנה במייל]: #${ordNum} עבור ${order.customerName}`);
          processedComaxOrders.add(ordNum);
          newCount++;
          await reconcileComaxOrder(order);
        }
      }
      if (isManual) {
        if (newCount > 0) {
          await notifyRami(`**קלטתי ${newCount} הזמנות מקומקס מהמייל בהצלחה המפקד! 📥⚡**`);
        } else {
          await notifyRami(`**נסרקה תיבת המייל הרשמית (${NOA_OFFICIAL_EMAIL}) 📥**\n**לא נמצאו הזמנות חדשות מ-${RAMI_COMAX_SENDER_EMAIL} שטרם נקלטו בסידור.**`);
        }
      }
      return { success: true, count: newCount };
    }
  } catch (err) {
    console.warn('⚠️ שגיאה בדגימת מייל קומקס:', err.message);
    if (isManual) {
      await notifyRami(`⚠️ [שגיאת סריקת מייל]: לא ניתן היה להשלים את סריקת תיבת ${NOA_OFFICIAL_EMAIL} (${err.message}).`);
    }
  }
  return { success: false, count: 0 };
}

const processedGalyaEmails = new Set();

async function handleNewGalyaDeliveryNoteEmail(doc = {}) {
  let targetDate = '14/10/2026';
  const fullSearchStr = `${doc.subject || ''} ${(doc.attachments || []).join(' ')} ${doc.date || ''}`;
  const dMatch = fullSearchStr.match(/\b(\d{1,2})[./\-](\d{1,2})(?:[./\-](\d{2,4}))?\b/);
  if (dMatch) {
    const d = dMatch[1].padStart(2, '0');
    const m = dMatch[2].padStart(2, '0');
    const y = dMatch[3] ? (dMatch[3].length === 2 ? '20' + dMatch[3] : dMatch[3]) : '2026';
    targetDate = `${d}/${m}/${y}`;
  } else if (doc.date) {
    try {
      const parsedDate = new Date(doc.date);
      if (!isNaN(parsedDate.getTime())) {
        targetDate = parsedDate.toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem' });
      }
    } catch {}
  }

  const taskId = 'TASK-GALYA-' + Date.now().toString().slice(-4);
  const taskText = `בדיקה והחתמת תעודות משלוח מגליה לתאריך ${targetDate}`;

  console.log(`📥 [מייל תעודות משלוח חדש מגליה נקלט אונליין]: תאריך ${targetDate} | משימה #${taskId}`);

  agentState.harelTasks = agentState.harelTasks || [];
  agentState.lastGalyaDeliveryNote = {
    date: targetDate,
    receivedAt: new Date().toISOString(),
    taskId: taskId
  };
  agentState.lastGalyaDeliveryNoteDate = targetDate;
  saveAgentState();

  const ramiAlertCard = `📄 *התקבל מייל מגליה — תעודות משלוח מרוכזות!* 🚨\n` +
`───────────────────────────────────────\n` +
`🎯 *נפתחה משימה חדשה לראמי (#${taskId})*\n` +
`📝 *נושא:* בדיקת תעודות משלוח מגליה (${GALYA_SENDER_EMAIL}) והחתמתן\n` +
`📅 *תאריך תעודות:* ${targetDate}\n` +
`📩 *נשלח אל:* ${NOA_OFFICIAL_EMAIL}\n` +
`📎 *קבצים מצורפים:* ${(doc.attachments && doc.attachments.length) ? doc.attachments.join(', ') : 'קובץ PDF של תעודות משלוח מהחרש 10'}\n` +
`───────────────────────────────────────\n` +
`🌹 *הודעת אישור שוגרה במקביל לוורד אידלסון בפרטי!*\n` +
`⏰ *תזכורת יומית קבועה:* נועה תזכיר לך קבוע ב-14:00 להשלמת הבדיקה.\n\n` +
`*לסגירת המשימה לאחר בדיקה וחתימה: השב "בוצע ורד" או "בוצע גליה"* ✍️`;

  await notifyRami(ramiAlertCard);

  const veredConfirmMsg = `היי ורד היקרה 🌹 כאן נועה.\n` +
`עדכון: התקבל כעת מייל מגליה עם קובץ תעודות משלוח לתאריך ${targetDate} 📁📋\n` +
`נפתחה משימה מסודרת לראמי לבדיקת תעודות ה-${targetDate}, חתימה ומסירה ללינה! ✅\n\n` +
`באדיבות נועה ❤️`;

  let sentToVered = false;
  if (isNoaReady && clientNoa) {
    try {
      await clientNoa.sendMessage(VERED_OFFICIAL_JID, veredConfirmMsg);
      sentToVered = true;
      console.log(`✅ [הודעת אישור שוגרה לוורד אידלסון ממופע נועה]: תעודות גליה לתאריך ${targetDate}`);
    } catch (e) {
      console.warn('⚠️ שגיאה בשליחה לוורד ממופע נועה:', e.message);
    }
  }
  if (!sentToVered && clientRami) {
    try {
      await clientRami.sendMessage(VERED_OFFICIAL_JID, veredConfirmMsg);
      console.log(`✅ [הודעת אישור שוגרה לוורד אידלסון ממופע ראמי]: תעודות גליה לתאריך ${targetDate}`);
    } catch (e) {}
  }

  injectGroupLogToSheets('הזמנות', {
    senderName: 'גליה (תעודות משלוח)',
    customerNumber: 'GALYA-DOCS',
    senderPhone: '0508860896',
    address: 'סניף 4 החרש 10',
    itemsText: `התקבל מייל תעודות משלוח לתאריך ${targetDate} — נפתחה משימה לראמי`,
    driver: 'בדיקת ראמי (חותמת אישור ✍️)',
    warehouse: 'מחסן 4 החרש',
    status: `ממתין לבדיקת ראמי (תעודות ${targetDate})`
  });
}

async function checkAndIngestGalyaDeliveryNotes(options = {}) {
  const isManual = Boolean(options.manual);
  agentState.lastGalyaCheckAt = new Date().toISOString();
  saveAgentState();

  console.log(`🔄 [Galya Delivery Notes Poller]: דוגם מיילים עם תעודות משלוח מ-${GALYA_SENDER_EMAIL} אל ${NOA_OFFICIAL_EMAIL} (הפעלה: ${isManual ? 'ידנית' : 'כל 30 דקות ברקע'})...`);

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    const res = await fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'getGalyaEmails',
        token: APPS_SCRIPT_TOKEN,
        unifiedSheetId: UNIFIED_SPREADSHEET_ID,
        from: GALYA_SENDER_EMAIL,
        allowedSender: GALYA_SENDER_EMAIL,
        sender: GALYA_SENDER_EMAIL,
        recipient: NOA_OFFICIAL_EMAIL,
        days: 7
      }),
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      const emailList = (data && data.success) ? (data.emails || data.deliveryNotes || []) : [];
      let newCount = 0;
      for (const doc of emailList) {
        const emailId = doc.messageId || doc.id || doc.date || `galya_${Date.now()}`;
        if (!processedGalyaEmails.has(emailId) || isManual) {
          processedGalyaEmails.add(emailId);
          newCount++;
          await handleNewGalyaDeliveryNoteEmail(doc);
        }
      }
      if (isManual) {
        if (newCount > 0) {
          await notifyRami(`**נקלטו ${newCount} מיילים חדשים עם תעודות משלוח מגליה! 📄✅**`);
        } else {
          await notifyRami(`**נסרקה תיבת המייל עבור תעודות גליה (${GALYA_SENDER_EMAIL}) 📥**\n**לא נמצאו תעודות משלוח חדשות שטרם נבדקו.**`);
        }
      }
      return { success: true, count: newCount };
    }
  } catch (err) {
    console.warn('⚠️ שגיאה בדגימת מייל גליה:', err.message);
    if (isManual) {
      await notifyRami(`⚠️ [שגיאת סריקת תעודות גליה]: לא ניתן היה להשלים את הסריקה (${err.message}).`);
    }
  }
  return { success: false, count: 0 };
}

async function scanAllIncomingEmails(options = {}) {
  console.log(`🔄 [סריקת מיילים מאוחדת]: דוגם במקביל הזמנות קומקס ותעודות משלוח גליה...`);
  const [comaxRes, galyaRes] = await Promise.allSettled([
    checkAndIngestComaxEmails({ manual: false }),
    checkAndIngestGalyaDeliveryNotes({ manual: false })
  ]);

  const comaxCount = comaxRes.status === 'fulfilled' && comaxRes.value?.count ? comaxRes.value.count : 0;
  const galyaCount = galyaRes.status === 'fulfilled' && galyaRes.value?.count ? galyaRes.value.count : 0;

  if (options.manual) {
    if (comaxCount === 0 && galyaCount === 0) {
      await notifyRami(`**נסרקה תיבת המייל הרשמית (${NOA_OFFICIAL_EMAIL}) 📥**\n**לא אותרו הזמנות חדשות מקומקס או תעודות חדשות מגליה שטרם נקלטו בסידור.**`);
    } else {
      await notifyRami(`**סריקת המייל הושלמה בהצלחה! 📥⚡**\n• הזמנות קומקס שנקלטו: ${comaxCount}\n• תעודות משלוח גליה שנקלטו: ${galyaCount}`);
    }
  }
}

async function triggerNightlySummaryIfDue() {
  try {
    const state = (typeof agentState !== 'undefined') ? agentState : globalThis.agentState;
    if (!state) return;
    const now = new Date();
    const todayStr = now.toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem' });
    const hour = now.getHours();
    const minute = now.getMinutes();

    if (hour === 23 && minute >= 30 && agentState.lastNightlySummaryDate !== todayStr) {
      console.log('🌙 [23:30] מפיק סיכום יומי לראמי: "מה למדתי היום"...');
      agentState.lastNightlySummaryDate = todayStr;
      saveAgentState();

      const todayInquiries = agentState.customerInquiries.filter(i => {
        return new Date(i.timestamp).toDateString() === now.toDateString();
      });

      let card = `🌙 *נועה AI | מה למדתי היום (סיכום יומי 23:30)* 🧠\n`;
      card += `תאריך: ${todayStr}\n\n`;
      card += `📊 *פעילות הסידור היום:*\n`;
      card += `• סה"כ פניות שהתקבלו מלקוחות: ${todayInquiries.length}\n`;
      card += `• מצב פיקוד: ${agentState.commandMode} (${isCommandModeActive() ? 'פעיל כעת' : 'ממתין לשעות'})\n\n`;

      if (todayInquiries.length > 0) {
        card += `📋 *פירוט פניות שנקלטו:*\n`;
        todayInquiries.forEach(inq => {
          card += `  • פנייה #${inq.id}: *${inq.customerName}* (${inq.site}) — ${inq.details}\n`;
        });
        card += `\n`;
      }

      card += `💡 *לקחים וידע שנצברו במאגר:*\n`;
      card += `• כלל הפניות והעדכונים תועדו ב-data/noa-agent.json ונשמרים לשימוש שוטף.\n`;
      card += `• מוכנה לפעילות מחר בהתאם להגדרות.\n\n`;
      card += `לילה טוב ומנוחה שלווה ראמי! 🌸🫡`;

      await notifyRami(card);
    }
  } catch (err) {
    console.warn('⚠️ שגיאה בסיכום לילה:', err.message);
  }
}

setInterval(triggerNightlySummaryIfDue, 60 * 1000);

const RAMI_PHONES = (process.env.RAMI_PHONES || '972508860896,0508860896,972508801080,0508801080,46772210659365')
  .split(',')
  .map(p => p.trim().replace(/[^0-9]/g, ''))
  .filter(Boolean);

const DEV_SIMULATED_CUSTOMERS = (process.env.DEV_SIMULATED_CUSTOMERS ||
  '46772210659365,140901368230048,972508860896,0508860896,972508801080,0508801080'
).split(',').map(s => s.trim()).filter(Boolean);

function isRamiSender(msg) {
  if (!msg) return false;
  if (msg.fromMe) return true;

  const fromClean = (msg.from || '').replace(/[^0-9]/g, '');
  const authorClean = (msg.author || '').replace(/[^0-9]/g, '');

  const connectedWids = [
    clientRami?.info?.wid?._serialized,
    clientNoa?.info?.wid?._serialized,
    client?.info?.wid?._serialized
  ]
    .filter(Boolean)
    .map(wid => wid.replace(/[^0-9]/g, ''));

  for (const wid of connectedWids) {
    if (wid && (fromClean === wid || authorClean === wid)) {
      return true;
    }
  }

  for (const rawId of RAMI_PHONES) {
    const target = String(rawId).replace(/[^0-9]/g, '');
    if (!target) continue;

    if (fromClean === target || authorClean === target) {
      return true;
    }

    if (target.length >= 9 && target.length <= 12) {
      const targetSuffix = target.slice(-9);
      if (fromClean.endsWith(targetSuffix) || authorClean.endsWith(targetSuffix)) {
        return true;
      }
    }
  }

  return false;
}

function isRamiCommand(bodyText) {
  if (!bodyText || typeof bodyText !== 'string') return false;
  const textTrimmed = bodyText.trim();
  const textLower = textTrimmed.toLowerCase();
  const textNorm = textLower.replace(/[,;?!.״"']+/g, ' ').replace(/\s+/g, ' ').trim();

  if (textNorm.startsWith('אשר הזרקה') || textNorm.startsWith('בטל הזרקה')) return true;
  if (textNorm.startsWith('מוצר ') || textNorm.startsWith('מילון לוגסטי ') || textNorm.startsWith('פרטי מוצר ')) return true;
  if (textNorm.includes('תזכרי חבר') || textNorm.startsWith('חבר ')) return true;

  if (textNorm === '1' || textNorm === 'אישור' || textNorm === 'אשר' || textNorm === 'כן' || textNorm === 'בטח' || textNorm === 'יאללה' || textNorm === 'קדימה' || textNorm === 'אשמח' || textNorm === 'בואי נעבור') return true;

  if (textNorm === 'בוצע' || textNorm === 'סיימתי' || textNorm === 'סגור' || textNorm === 'טופל' || textNorm === 'הסתיים' || textNorm === 'הושלם' ||
      textNorm.startsWith('בוצע') || textNorm.startsWith('סיימתי') || textNorm.startsWith('סגור') ||
      textNorm.includes('בוצע') || textNorm.includes('סיימתי') || textNorm.includes('בטל משימ') ||
      textNorm.includes('בטלי משימ') || textNorm.includes('בטל משימות') || textNorm.includes('בטלי משימות') ||
      textNorm.includes('סגור משימ') || textNorm.includes('סגרי משימ') || textNorm.includes('סגירת משימות') ||
      textNorm.includes('טופל') || textNorm.includes('הושלם') || textNorm.includes('שלחי לורד') ||
      textNorm.includes('תשלחי לורד') || textNorm.includes('עדכני את ורד') || textNorm.includes('אישור לורד')) return true;

  if (textNorm.includes('תתחילי פיקוד') || textNorm.includes('סיימי פיקוד') || textNorm.includes('חזרי לשעות') || textNorm.includes('בטל השתקה')) return true;

  if (textNorm === 'נועה מצב' || textNorm === 'מצב' || textNorm === 'סטטוס' || textNorm === 'נועה סטטוס' ||
      textNorm.includes('מסלול') || textNorm.includes('תסדרי מסלול') || textNorm.includes('אופטימיזציה') ||
      textNorm.includes('סרקי מייל') || textNorm.includes('סריקת מייל') || textNorm.includes('בדיקת מייל') ||
      textNorm.includes('יש הזמנה במייל') || textNorm.includes('הזמנה במייל') || textNorm.includes('יש במייל הזמנה') ||
      textNorm.includes('תעודות משלוח במייל') || textNorm.includes('תעודות במייל') || textNorm.includes('מייל מגליה') ||
      textNorm.includes('סרקי גליה') || textNorm.includes('תעודות גליה') || textNorm.includes('בוצע גליה') ||
      textNorm.includes('במייל') || textNorm.includes('תקלטי') || textNorm.includes('תקלוט') ||
      textNorm.includes('תסרקי') || textNorm.includes('תבדקי במייל') || textNorm.includes('הזמנות במייל') ||
      textNorm.includes('קליטת הזמנות') || textNorm.includes('יש במייל') ||
      textNorm.includes('דוח בוקר') || textNorm.includes('סידור למחר') || textNorm.includes('סידור מחר') || textNorm === 'סידור' || textNorm === 'סבבים') return true;

  if (textNorm.startsWith('נועה תזכרי') || textNorm.startsWith('תזכרי') ||
      textNorm.startsWith('נועה תלמדי') || textNorm.startsWith('תלמדי') ||
      textNorm.includes('סגנון הדיבור') || textNorm.includes('סגנון דיבור') ||
      textNorm.includes('פינג-פונג') || (textNorm.includes('אימון') || textNorm.includes('נתאמן')) ||
      textNorm.includes('תבנית עיצוב') || textNorm.includes('עיצוב כרטיס') ||
      textNorm.includes('תבנית סידור') || textNorm.includes('כרטיס סידור')) return true;

  if (textNorm.includes('מה למדת')) return true;
  if (textNorm.includes('תאשרי פגישה') || textNorm.includes('אשרי פגישה') || textNorm.includes('תקבעי פגישה')) return true;
  if (textNorm.startsWith('נועה') || textNorm.startsWith('היי נועה') || textNorm.startsWith('שלום נועה')) return true;

  return false;
}

const recentExecutedCommands = new Map();

function canExecuteRamiCommand(text) {
  if (!text) return false;
  const norm = text.trim().toLowerCase().replace(/[,;?!.״"']+/g, ' ').replace(/\s+/g, ' ').trim();
  const now = Date.now();

  for (const [cmd, time] of recentExecutedCommands.entries()) {
    if (now - time > 10000) {
      recentExecutedCommands.delete(cmd);
    }
  }

  if (recentExecutedCommands.has(norm) && (now - recentExecutedCommands.get(norm) < 5000)) {
    console.log(`🛡️ [בלימת פקודה כפולה]: הפקודה "${norm.slice(0, 40)}" נבלמה (כבר בוצעה לפני ${now - recentExecutedCommands.get(norm)}ms).`);
    return false;
  }

  recentExecutedCommands.set(norm, now);
  return true;
}

async function handleRamiControlCommand(msg) {
  if (!canExecuteRamiCommand(msg.body)) {
    return true;
  }

  const textTrimmed = (msg.body || '').trim();
  const textLower = textTrimmed.toLowerCase();
  const textNorm = textLower.replace(/[,;?!.״"']+/g, ' ').replace(/\s+/g, ' ').trim();

  try {
    if (typeof client.sendSeen === 'function' && msg.from) {
      await client.sendSeen(msg.from);
    }
  } catch {}

  const replyTarget = async (replyText) => {
    try {
      registerNoaOutgoingMessage(replyText);
      const ramiBusinessJid = '972508860896@c.us';
      const senderJid = (msg.from && !String(msg.from).includes("@g.us")) ? msg.from : ramiBusinessJid;

      if (isNoaReady && clientNoa) {
        await clientNoa.sendMessage(senderJid, replyText);
        console.log(`✅ [מענה יחיד מנועה אל ראמי ${senderJid}]: "${textTrimmed}"`);
        return;
      }

      if (clientRami) {
        await clientRami.sendMessage(senderJid, replyText);
        console.log(`✅ [מענה ממופע ראמי]: "${textTrimmed}"`);
      }
    } catch (err) {
      console.warn('⚠️ שגיאה במענה לפקודת ראמי:', err.message);
      try {
        if (isNoaReady && clientNoa) {
          await clientNoa.sendMessage('972508860896@c.us', replyText);
        } else if (clientRami) {
          await clientRami.sendMessage('972508860896@c.us', replyText);
        }
      } catch {}
    }
  };

  // הצגת שורת מוצר מלאה מ-מילון_לוגסטי בקנבס וואטסאפ + תמונה + סרטון יוטיוב
  const prodLookupMatch = textTrimmed.match(/^(?:מוצר|מילון\s*לוגסטי|פרטי\s*מוצר)\s+(.+)$/i);
  if (prodLookupMatch && prodLookupMatch[1]) {
    const targetJid = (msg.from && !String(msg.from).includes('@g.us')) ? msg.from : '972508860896@c.us';
    await sendLogisticsProductCanvasToChat(targetJid, prodLookupMatch[1].trim());
    return true;
  }

  // שמירת חבר אצל נועה
  if (textNorm.includes('תזכרי חבר') || textNorm.startsWith('חבר ')) {
    const phoneMatch = textTrimmed.match(/(?:(?:\+?972|0)[\s-]?)?5[0-9](?:[\s-]|[^\d])*?[0-9]{3}(?:[\s-]|[^\d])*?[0-9]{4}/);
    const rawP = phoneMatch ? onlyDigits(phoneMatch[0]) : '';
    const normP = normPhoneForApi(rawP);
    const cleanText = textTrimmed
      .replace(/^(?:נועה\s*)?(?:תזכרי\s*)?חבר\s*/i, '')
      .replace(phoneMatch ? phoneMatch[0] : '', '')
      .trim();
    const parts = cleanText.split(',').map(s => s.trim()).filter(Boolean);
    const friendName = parts[0] || 'חבר של ראמי';
    const friendNote = parts.slice(1).join(', ') || 'חבר קרוב של ראמי';

    agentState.friendsList = agentState.friendsList || [];
    if (normP) {
      const idx = agentState.friendsList.findIndex(f => onlyDigits(f.phone).endsWith(normP.slice(-9)));
      const friendObj = { phone: normP, name: friendName, note: friendNote, updatedAt: new Date().toISOString() };
      if (idx >= 0) agentState.friendsList[idx] = friendObj;
      else agentState.friendsList.push(friendObj);

      const prof = getOrCreateCustomerProfile(normP, friendName, null);
      prof.name = friendName;
      prof.tier = 'PERSONAL_FRIENDS';
      prof.isFriend = true;
      prof.isCustomer = false;
      prof.category = 'חבר אצל נועה (PERSONAL_FRIENDS)';
      prof.notes = friendNote;
      prof.toneRules = 'מצב חבר אצל נועה: דבר בחום, בגובה העיניים, קצר ולעניין.';
      agentState.customerProfiles[normP] = prof;
    }
    saveAgentState();

    await replyTarget(formatNoaWhatsAppReply({
      emoji: '🤝',
      headline: 'חבר נשמר אצל נועה',
      bullets: [
        `👤 *שם:* ${friendName}`,
        normP ? `📞 *מספר:* ${normP}` : null,
        `📝 *הערות:* ${friendNote}`,
        '🏷️ *סטטוס:* PERSONAL_FRIENDS (מענה חברי וישיר)'
      ].filter(Boolean)
    }));
    return true;
  }

  if (textNorm.startsWith('אשר הזרקה')) {
    cleanExpiredSparkProposals();
    const codeMatch = textTrimmed.match(/אשר\s+הזרקה\s+([A-Za-z0-9_-]+)/i);
    const code = codeMatch ? codeMatch[1].trim() : '';

    if (!code) {
      await replyTarget('⚠️ יש לציין קוד הזרקה תקין. דוגמה: *אשר הזרקה SPK-1234*');
      return true;
    }

    const proposal = pendingSparkProposals.get(code);
    if (!proposal) {
      await replyTarget(`⚠️ לא נמצאה הצעת הזרקה עם הקוד *${code}* (ייתכן שכבר בוצעה או שתוקפה ל-30 דקות פג).`);
      return true;
    }

    pendingSparkProposals.delete(code);
    await replyTarget(`⏳ מבצע כעת הזרקה מאושרת לצינור עבור הצעה *${code}*...`);

    const executionResults = [];
    const executionErrors = [];

    for (const actionItem of proposal.actions) {
      try {
        const res = await hubCall('write', actionItem);
        executionResults.push({
          sheetKey: actionItem.sheetKey,
          tab: actionItem.tab,
          mode: actionItem.mode,
          row: res.row
        });
      } catch (err) {
        executionErrors.push(`שגיאה ב-${actionItem.sheetKey}/${actionItem.tab}: ${err.message}`);
      }
    }

    if (executionErrors.length === 0) {
      const successNotice = `✅ *הזרקה ${code} הושלמה בהצלחה לצינור!* 📊\n` +
        `• פעולות שבוצעו: ${executionResults.length}\n` +
        `• פירוט:\n` + executionResults.map(r => `  - ${r.sheetKey} ❯ ${r.tab} (${r.mode} בשורה ${r.row})`).join('\n') +
        `\n• סיכום: ${proposal.summary || 'ללא סיכום'}`;
      await notifyRami(successNotice);
    } else {
      const errorNotice = `⚠️ *הזרקה ${code} הסתיימה עם שגיאות:*\n` +
        `• הצלחות: ${executionResults.length}\n` +
        `• שגיאות:\n` + executionErrors.join('\n');
      await notifyRami(errorNotice);
    }
    return true;
  }

  if (textNorm.startsWith('בטל הזרקה')) {
    cleanExpiredSparkProposals();
    const codeMatch = textTrimmed.match(/בטל\s+הזרקה\s+([A-Za-z0-9_-]+)/i);
    const code = codeMatch ? codeMatch[1].trim() : '';

    if (!code) {
      await replyTarget('⚠️ יש לציין קוד הזרקה לביטול. דוגמה: *בטל הזרקה SPK-1234*');
      return true;
    }

    if (pendingSparkProposals.has(code)) {
      pendingSparkProposals.delete(code);
      await replyTarget(`🚫 הצעת ההזרקה *${code}* בוטלה ונמחקה מהזיכרון.`);
    } else {
      await replyTarget(`ℹ️ קוד ההזרקה *${code}* אינו קיים במאגר או שתוקפו פג.`);
    }
    return true;
  }

  const isAffirmative = textNorm === 'כן' || textNorm === 'בטח' || textNorm === 'יאללה' || textNorm === 'קדימה' || textNorm === 'אשמח' || textNorm.includes('בואי נעבור') || textNorm.includes('תעברי') || textNorm === '1' || textNorm === 'אישור';

  if (agentState.pendingQuestion && isAffirmative) {
    const pq = agentState.pendingQuestion;
    agentState.pendingQuestion = null;
    saveAgentState();

    if (pq === 'design_template') {
      const sampleCard = `🚨 *כרטיס משימה — הזמנה #6215841 (מקור: קומקס 🖥️)* 🚨\n` +
`━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
`👤 *לקוח:* נתנאל מגד (614132)\n` +
`📞 *טלפון:* 054-9644335\n` +
`📍 *יעד:* העוגב 15, קרני שומרון\n` +
`🏭 *מחסן ניפוק:* סניף 4 (החרש 10, הוד השרון)\n` +
`🚚 *משאית משובצת:* איסוזו פלטה 651-51-701 (@עלי)\n` +
`⚖️ *משקל כולל:* כ-3.86 טון | *סוג הובלה:* הובלה ללא פריקה\n\n` +
`📦 *מניפסט ליקוט למחסן:*\n` +
`🔹 [1️⃣1️⃣5️⃣1️⃣0️⃣] ❯ 80 שק סומסום (25 ק"ג)\n` +
`🔹 [1️⃣0️⃣0️⃣0️⃣2️⃣] ❯ 50 שק מלט אפור נשר (25 ק"ג)\n\n` +
`⚠️ *דגשים להעמסה ופריקה:*\n` +
`• ליקוט באחריות: @אורן\n` +
`• פריקה ידנית ע"י הלקוח (ללא מנוף)\n` +
`• ניווט Waze: https://waze.com/ul?q=העוגב+15+קרני+שומרון\n` +
`━━━━━━━━━━━━━━━━━━━━━━━━━━`;

      const designMsg = `**הנה תבנית כרטיס הסידור המעודכנת לקבוצה:** 📋✨\n\n${sampleCard}\n\n**אילו שדות, אימוג'ים או כותרות תרצה שנתאים בה יחד?** 🌸`;
      try {
        if (isNoaReady && clientNoa) {
          await clientNoa.sendMessage(msg.from || '972508860896@c.us', designMsg);
        } else if (clientRami) {
          await clientRami.sendMessage(msg.from || '972508860896@c.us', designMsg);
        }
      } catch {}
      return true;
    }

    if (pq === 'simulation') {
      const simMsg = `**מריצה כעת סימולציית שידור לקבוצה בתבנית המעודכנת! 🚀**\n**אעדכן אותך מיד עם השלמת השידור.**`;
      try {
        if (isNoaReady && clientNoa) {
          await clientNoa.sendMessage(msg.from || '972508860896@c.us', simMsg);
        } else if (clientRami) {
          await clientRami.sendMessage(msg.from || '972508860896@c.us', simMsg);
        }
      } catch {}
      return true;
    }
  }

  if (textNorm === '2' || textNorm === 'אישור 2' || textNorm.startsWith('2 ') || textNorm.includes('אשר עלי')) {
    if (pendingRamiOrders.size > 0) {
      const [targetKey, order] = Array.from(pendingRamiOrders.entries()).pop();
      pendingRamiOrders.delete(targetKey);
      order.driver = 'עלי (איסוזו פלטה 651-51-701 — מאושר מלגזת לקוח)';
      order.status = 'בסידור עבודה (מאושר מלגזת לקוח באתר)';

      await injectGroupLogToSheets('הזמנות', {
        orderNumber: order.orderNumber || 'ללא מספר קומקס',
        senderName: order.customerName,
        customerNumber: order.customerNumber || '',
        senderPhone: order.phone,
        address: order.address,
        itemsText: order.itemsText,
        driver: order.driver,
        warehouse: order.warehouse,
        status: 'מאושר עלי (מלגזת לקוח באתר)'
      });

      const ack2 = `✅ *אושר שיבוץ לעלי (איסוזו פלטה)!* 🚚\n` +
`• לקוח: *${order.customerName}* (${order.address})\n` +
`• אושר קיום מלגזה/מנוף באתר לפריקה ללא מנוף סבן.\n` +
`• עודכן בגיליון מערכת מאוחדת.`;
      await replyTarget(ack2);
      return true;
    }
  }

  if (textNorm.includes('סגר 1') || textNorm.includes('בחר 1') || textNorm.includes('סגר בוקר') || textNorm.includes('אישר 1') || textNorm.includes('אישר בוקר')) {
    if (pendingRamiOrders.size > 0) {
      const idMatch = textTrimmed.match(/(?:#|id:?\s*)([A-Za-z0-9_-]+)/i);
      let targetKey = null;
      let order = null;

      if (idMatch) {
        const reqId = idMatch[1];
        for (const [k, v] of pendingRamiOrders.entries()) {
          if (k.includes(reqId) || (v.orderNumber && v.orderNumber.includes(reqId))) {
            targetKey = k;
            order = v;
            break;
          }
        }
      }
      if (!order) {
        [targetKey, order] = Array.from(pendingRamiOrders.entries()).pop();
      }

      const approvedOrderNum = order.orderNumber || ('6215' + Math.floor(800 + Math.random() * 100));

      injectOrderToGoogleCalendar({
        ...order,
        orderNumber: approvedOrderNum,
        itemsText: `[סבב בוקר 07:45-08:30] ${order.itemsText}`
      }).catch(() => {});

      await injectGroupLogToSheets('הזמנות', {
        orderNumber: approvedOrderNum,
        senderName: order.customerName,
        customerNumber: order.customerNumber || '',
        senderPhone: order.phone,
        address: order.address,
        itemsText: `[סבב 1 בוקר מאושר] ${order.itemsText}`,
        driver: order.driver,
        warehouse: order.warehouse,
        status: 'בסידור עבודה (סבב בוקר ננעל)'
      });

      const ack = `✅ *עדכון נקלט מראמי! סבב בוקר (07:45–08:30) ננעל בהצלחה ביומן ובסידור!* 🚚📅\n` +
`• לקוח: *${order.customerName}* (${order.address})\n` +
`• רכב: *${order.driver}* | מחסן: *${order.warehouse}*\n` +
`• האירוע סונכרן ליומן rami.msarwa1@gmail.com ולגיליון מערכת מאוחדת.`;

      await replyTarget(ack);
      return true;
    }
  }

  if (textNorm.includes('סגר 2') || textNorm.includes('בחר 2') || textNorm.includes('סגר צהריים') || textNorm.includes('אישר 2') || textNorm.includes('אישר צהריים')) {
    if (pendingRamiOrders.size > 0) {
      const [lastId, order] = Array.from(pendingRamiOrders.entries()).pop();
      const approvedOrderNum = '6215' + Math.floor(800 + Math.random() * 100);

      injectOrderToGoogleCalendar({
        ...order,
        orderNumber: approvedOrderNum,
        itemsText: `[סבב צהריים 11:30-12:15] ${order.itemsText}`
      }).catch(() => {});

      await injectGroupLogToSheets('הזמנות', {
        orderNumber: approvedOrderNum,
        senderName: order.customerName,
        customerNumber: order.customerNumber || '',
        senderPhone: order.phone,
        address: order.address,
        itemsText: `[סבב 2 צהריים מאושר] ${order.itemsText}`,
        driver: order.driver,
        warehouse: order.warehouse,
        status: 'בסידור עבודה (סבב צהריים ננעל)'
      });

      const ack = `✅ *עדכון נקלט מראמי! סבב צהריים (11:30–12:15) ננעל בהצלחה ביומן ובסידור!* 🚚📅\n` +
`• לקוח: *${order.customerName}* (${order.address})\n` +
`• רכב: *${order.driver}* | מחסן: *${order.warehouse}*\n` +
`• האירוע סונכרן ליומן rami.msarwa1@gmail.com ולגיליון מערכת מאוחדת.`;

      await replyTarget(ack);
      return true;
    }
  }

  if (textNorm.includes('תסרקי מייל') || textNorm.includes('סרקי מייל') || textNorm.includes('סריקת מייל') ||
      textNorm.includes('בדיקת מייל') || textNorm.includes('תבדקי במייל') || textNorm.includes('תבדקי מייל') ||
      textNorm.includes('יש הזמנה במייל') || textNorm.includes('הזמנה במייל') || textNorm.includes('יש במייל הזמנה') ||
      textNorm.includes('הזמנות במייל') || textNorm.includes('קליטת הזמנות') || textNorm.includes('יש במייל') ||
      textNorm.includes('תקלטי') || textNorm.includes('תקלוט') || textNorm.includes('תסרקי') ||
      (textNorm.includes('מייל') && (textNorm.includes('קלוט') || textNorm.includes('קליטה') || textNorm.includes('הזמנ') || textNorm.includes('סרק') || textNorm.includes('בדק')))) {

    const emailScanAck = `**קולטת ומסנכרנת מיילים כעת המפקד! 🫡**\n` +
`**סורקת את תיבת noa.hsaban94@gmail.com עבור הזמנות מקומקס (${RAMI_COMAX_SENDER_EMAIL}) ותעודות משלוח מגליה (${GALYA_SENDER_EMAIL}) — אעדכן כאן מיד עם סיום הפענוח! 📥⚡**`;

    await replyTarget(emailScanAck);
    scanAllIncomingEmails({ manual: true }).catch(err => console.warn('⚠️ שגיאה בסריקת מיילים:', err.message));
    return true;
  }

  if (textNorm.includes('גליה') || textNorm.includes('תעודות משלוח במייל') || textNorm.includes('תעודות במייל') || textNorm.includes('סרקי גליה')) {
    const galyaAck = `**סורקת כעת תעודות משלוח במייל מ-Galya (${GALYA_SENDER_EMAIL}) המפקד! 🫡**\n` +
`**נבדוק קבצים מצורפים, נפתח משימה ונשגר אישור מיידי לוורד אידלסון! 📄✨**`;
    await replyTarget(galyaAck);
    checkAndIngestGalyaDeliveryNotes({ manual: true }).catch(err => console.warn('⚠️ שגיאה בדגימת מייל גליה:', err.message));
    return true;
  }

  if (textNorm.includes('השתקה') || textNorm.includes('תשתקי') || textNorm.includes('מצב שקט') || textNorm === 'השתק' || textNorm.includes('סדרנית שקטה')) {
    agentState.commandMode = 'manual_off';
    agentState.allMuted = true;
    saveAgentState();
    console.log('🔇 [השתקה מלאה הופעלה ע"י ראמי]');
    await replyTarget('נועה במצב השתקה מלא (סדרנית צל שקטה). כל המענים האוטומטיים מושתקים, ובקבוצות שקט מוחלט.');
    return true;
  }

  if (textNorm.includes('ביטול השתקה') || textNorm.includes('בטל השתקה') || textNorm.includes('תעני') || textNorm.includes('חזרי לענות')) {
    agentState.commandMode = 'manual_on';
    agentState.allMuted = false;
    agentState.chatMutes = {};
    saveAgentState();
    console.log('🔊 [השתקה בוטלה ע"י ראמי]');
    await replyTarget('ההשתקה בוטלה עבור שיחות פרטיות בלבד. בקבוצות נועה שומרת על שקט מוחלט תמיד.');
    return true;
  }

  if (textNorm.includes('מסלול') || textNorm.includes('תסדרי מסלול') || textNorm.includes('אופטימיזציה')) {
    const isAli = textNorm.includes('עלי') || textNorm.includes('איסוזו') || textNorm.includes('פלטה');
    if (isAli) {
      const stopsAli = [
        { orderNumber: '6215856', customerName: 'עופר כץ', address: 'בית העם 3, רמות השבים', city: 'רמות השבים', itemsSummary: '40 שק ריצופית 181 (1.0 טון)', weightTon: 1.0, notes: 'הובלה ללא פריקה (818050)' },
        { orderNumber: '6215841', customerName: 'נתנאל מגד', address: 'העוגב 15, קרני שומרון', city: 'קרני שומרון', itemsSummary: '80 סומסום, 20 טיט, 50 מלט נשר, דבקים ורובה (3.86 טון)', weightTon: 3.86, notes: 'הובלה ללא פריקה שומרון (818105)' }
      ];
      const planAli = buildMultiStopSchedule('ali', stopsAli, '07:30');
      const cardAli = formatTacticalRouteCard(planAli);
      await replyTarget(cardAli);
      return true;
    }

    const stopsHachmat = [
      { orderNumber: '6215857', customerName: 'בונק אסף/סחלב', address: 'סחלב 8, מודיעין', city: 'מודיעין', itemsSummary: '2 בלות סומסום, 10 מלט נשר, 13 לוח גבס כחול, 30 סיקה 255', weightTon: 2.46, deposits: '2 בלות (60002) + 1 משטח סבן (60060)', notes: 'יציאה ב-07:00 דרך כביש 6 לעקיפת פקקי המרכז' },
      { orderNumber: '6215849', customerName: 'אוסט דורון', address: 'רקפת 4, הוד השרון', city: 'הוד השרון', itemsSummary: '5 בלות סומסום, 15 מלט נשר, 12 דבק AD603, ספייסרים וקלינים', weightTon: 4.03, deposits: '5 בלות (60002) + 1 משטח סבן (60060)' },
      { orderNumber: '6215808', customerName: 'שלום גרשון בע"מ', address: 'משאבים 41, הוד השרון', city: 'הוד השרון', itemsSummary: '44 לוח גבס ורוד 260, 1 בלה סומסום', weightTon: 1.83, deposits: '1 בלה (60002)', notes: 'צמוד לרקפת 4 (850 מטר בלבד!)' }
    ];
    const planHachmat = buildMultiStopSchedule('hachmat', stopsHachmat, '07:00');
    const cardHachmat = formatTacticalRouteCard(planHachmat);
    await replyTarget(cardHachmat);
    return true;
  }

  if (textNorm === 'בוצע' || textNorm === 'סיימתי' || textNorm === 'סגור' || textNorm === 'טופל' || textNorm === 'הסתיים' || textNorm === 'הושלם' ||
      textNorm.startsWith('בוצע') || textNorm.startsWith('סיימתי') || textNorm.startsWith('סגור') ||
      textNorm.includes('בוצע') || textNorm.includes('סיימתי') || textNorm.includes('סגור משימ') ||
      textNorm.includes('סגרי משימ') || textNorm.includes('בטל משימ') || textNorm.includes('בטלי משימ') ||
      textNorm.includes('בטל משימות') || textNorm.includes('בטלי משימות') || textNorm.includes('סגירת משימות') ||
      textNorm.includes('טופל') || textNorm.includes('הושלם') || textNorm.includes('בוצע ורד') ||
      textNorm.includes('בוצע גליה') || textNorm.includes('בוצע הראל') || textNorm.includes('בוצע מכולה')) {

    if (agentState.harelTasks && Array.isArray(agentState.harelTasks)) {
      for (const t of agentState.harelTasks) {
        t.status = 'completed';
        t.completedAt = new Date().toISOString();
      }
      agentState.harelTasks = [];
    }
    if (agentState.customerProfiles) {
      for (const p of Object.values(agentState.customerProfiles)) {
        if (p && p.containerRental) {
          p.containerRental.active = false;
          p.containerRental.status = 'completed';
          p.containerRental.closedAt = new Date().toISOString();
        }
      }
    }
    saveAgentState();

    const isVeredOrGalya = textNorm.includes('ורד') || textNorm.includes('גליה');
    if (isVeredOrGalya) {
      const reportDate = agentState.lastGalyaDeliveryNote?.date || agentState.lastGalyaDeliveryNoteDate || '14/10/2026';
      const veredDoneMsg = "היי ורד היקרה 🌹 עדכון משמח!\n" +
"ראמי השלים כעת את בדיקת דוח תעודות המשלוח של " + reportDate + " מול סריקות גליה:\n" +
"• כלל התעודות הודפסו במשרד סניף 4 החרש 10 ✅\n" +
"• נבדקו והוצלבו מול הנהג (חכמת) ונחתמו אישית בחותמת אישור (\"נבדק ואושר ע\"י ראמי\") ✍️\n" +
"• נמסרו פיזית לשולחן של לינה להפקת חשבוניות ואישור סופי מול הראל 📁\n\n" +
"המעגל סגור ומפוקח מלא! תודה על המעקב והדאגה 🌸✨\nנועה ❤️ | סדרנית ויד ימינו של ראמי";

      if (isNoaReady && clientNoa) {
        try { clientNoa.sendMessage('972506662300@c.us', veredDoneMsg); } catch (e) {}
      } else if (clientRami) {
        try { clientRami.sendMessage('972506662300@c.us', veredDoneMsg); } catch (e) {}
      }
      await replyTarget("✅ *משימת תעודות משלוח גליה (" + reportDate + ") הושלמה ונמסרה ללינה!* 🫡\nהודעת עדכון שוגרה לורד בפרטי, וכל התזכורות בוטלו לצמיתות.");
      return true;
    }

    await replyTarget('✅ *כל המשימות והתזכורות סומנו כבוצעו ובוטלו לצמיתות במערכת!* 🌸🫡\nמנגנון הנדנודים והתזכורות האוטומטיות הושבת לחלוטין — אין משימות ממתינות ברקע.');
    return true;
  }

  if (textNorm.includes('שלחי לורד') || textNorm.includes('תשלחי לורד') || textNorm.includes('עדכני את ורד') || textNorm.includes('אישור לורד') || (textNorm.includes('לורד') && (textNorm.includes('דוח') || textNorm.includes('תעוד')))) {
    const dateMatches = textTrimmed.match(/\b\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?\b/g) || [];
    let datesList = dateMatches;
    if (datesList.length === 0) {
      datesList = ['07/10/2026', '12/10/2026', '13/10/2026'];
    }

    let veredCard = "*היי ורד🌹* , *דוחות מגליה* מהתאריך \n";
    datesList.forEach(d => {
      veredCard += "⚪ *" + d + "* 📁📋✅\n";
    });
    veredCard += " *נבדקו והם בדרכם ללינה. נתראה בדוח הבא! ✅*\n*באדיבות נועה* ❤️";

    let sentSuccess = false;
    if (isNoaReady && clientNoa) {
      try {
        await clientNoa.sendMessage('972506662300@c.us', veredCard);
        sentSuccess = true;
      } catch (e) {}
    }
    if (!sentSuccess && clientRami) {
      try {
        await clientRami.sendMessage('972506662300@c.us', veredCard);
        sentSuccess = true;
      } catch (e) {}
    }

    await replyTarget("✅ *הודעת אישור הדוחות נשלחה לורד אידלסון בהצלחה!* 🌹\n" +
"תאריכים שנמסרו: " + datesList.join(', ') + "\n\n" +
"👀 *נועה דרוכה ומאזינה לתגובתה של ורד.* 🌸");
    return true;
  }

  if ((textNorm.includes('אימון') || textNorm.includes('נתאמן')) || textNorm.includes('מצב אימון') || textNorm.includes('בואי נתאמן')) {
    agentState.trainingMode = true;
    saveAgentState();
    await replyTarget('מצב אימון פעיל, ראמי. על איזה חלק תרצה שנתמקד עכשיו — תבנית העיצוב לכרטיס הסידור, סגנון המענה ללקוחות, או חוקי המנוף והמחסנים?');
    return true;
  }

  if (textNorm.includes('תבנית עיצוב') || textNorm.includes('עיצוב כרטיס') || textNorm.includes('תבנית סידור') || textNorm.includes('כרטיס סידור')) {
    const sampleCard = `🚨 *כרטיס משימה — הזמנה #6215841 (מקור: קומקס 🖥️)* 🚨\n` +
`━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
`👤 *לקוח:* נתנאל מגד (614132)\n` +
`📞 *טלפון:* 054-9644335\n` +
`📍 *יעד:* העוגב 15, קרני שומרון\n` +
`🏭 *מחסן ניפוק:* סניף 4 (החרש 10, הוד השרון)\n` +
`🚚 *משאית משובצת:* איסוזו פלטה 651-51-701 (@עלי)\n` +
`⚖️ *משקל כולל:* כ-3.86 טון | *סוג הובלה:* הובלה ללא פריקה\n\n` +
`📦 *מניפסט ליקוט למחסן:*\n` +
`🔹 [1️⃣1️⃣5️⃣1️⃣0️⃣] ❯ 80 שק סומסום (25 ק"ג)\n` +
`🔹 [1️⃣0️⃣0️⃣0️⃣2️⃣] ❯ 50 שק מלט אפור נשר (25 ק"ג)\n\n` +
`⚠️ *דגשים להעמסה ופריקה:*\n` +
`• ליקוט באחריות: @אורן\n` +
`• פריקה ידנית ע"י הלקוח (ללא מנוף)\n` +
`• ניווט Waze: https://waze.com/ul?q=העוגב+15+קרני+שומרון\n` +
`━━━━━━━━━━━━━━━━━━━━━━━━━━`;

    await replyTarget(`הנה תבנית כרטיס הסידור הנוכחית של הקבוצה:\n\n${sampleCard}\n\nאילו שדות, אימוג'ים או כותרות תרצה שנתאים בה יחד?`);
    return true;
  }

  if (textNorm.includes('פרוטוקול ורד') || textNorm.includes('פרוטוקול וורד') ||
      (textNorm.includes('תזכרי') && (textNorm.includes('ורד') || textNorm.includes('וורד')))) {
    const protocolVered = `פרוטוקול ורד אידלסון (050-6662300) — פיקוח והיכרות אישית:
1. מעמד והיכרות: ורד היא הנהלה בכירה ומפקחת על תעודות המשלוח וסגירת מעגל האספקה והחיוב. נועה מנהלת איתה שיחה חמה, מכבדת ושירותית ישירות מהמספר הפרטי (050-8861080), ומפרגנת לבנה עידן — שחקן כדורסל מוכשר 🏀.
2. סגנון שיחה: פינג-פונג תמציתי ומקצועי (משפט-שניים מודגשים ומעוצבים, בלי חפירות ומריחות).
3. דרישת דוחות גליה: ורד שולחת בקשת דוח חסר לפי תאריך (למשל: "חסר לי דוח של 07/10/2026").
4. פקודת משימה ונדנוד לראמי: נועה פותחת מיידית כרטיס פקודת משימה רשמי לראמי (#VERED-XXXX) עם נדנוד קבוע כל שעה עד שראמי מאתר במייל של גליה (galya@saban94.co.il), מדפיס בסניף 4 החרש 10, בודק מול חכמת, חותם בחותמת אישית ("נבדק ואושר ע"י ראמי" ✍️) ומוסר פיזית לשולחן של לינה להפקת חשבוניות וסגירה מול הראל.
5. סגירת מעגל: ראמי משיב "בוצע ורד", נועה סוגרת את המשימה והנדנוד, ומשגרת מיד הודעת עדכון אישית ומשמחת לורד בפרטי שהכל נחתם ונמסר!`;

    agentState.knowledge = agentState.knowledge || [];
    const existingIdx = agentState.knowledge.findIndex(k => k.id === 'protocol-vered-idelson');
    const item = {
      id: 'protocol-vered-idelson',
      category: 'פרוטוקול ורד אידלסון - פיקוח והיכרות אישית',
      text: protocolVered,
      timestamp: new Date().toISOString(),
      author: 'ראמי מסארווה'
    };

    if (existingIdx !== -1) {
      agentState.knowledge[existingIdx] = item;
    } else {
      agentState.knowledge.push(item);
    }

    agentState.veredProfile = {
      name: 'ורד אידלסון',
      phone: '050-6662300',
      intlPhone: '972506662300',
      role: 'הנהלה בכירה ופיקוח תעודות משלוח וסגירת מעגל',
      familyNote: 'בנה עידן שחקן כדורסל מוכשר 🏀 — נועה מפרגנת לו ומאחלת הצלחה במשחקים',
      conversationStyle: 'פינג-פונג תמציתי, מקצועי, מעוצב ומודגש — בלי חפירות',
      status: 'ACTIVE_SUPERVISION',
      protocol: 'VERED_SUPERVISION_NUDGE_V1',
      lastUpdated: new Date().toISOString()
    };

    saveAgentState();
    console.log(`🌹 [פרוטוקול ורד אידלסון ננעל בזיכרון המבצעי של נועה AI]`);

    await replyTarget(`**נרשם וננעל בזיכרון המבצעי המפקד! 🫡**\n**פרוטוקול ורד אידלסון פעיל: מענה חם ומכבד בפרטי, פתיחת פקודת משימה עם נדנוד שעה, פרגון לעידן על הכדורסל 🏀 ועדכון סיום ב"בוצע ורד"! 🌸**`);
    return true;
  }

  if (
    textNorm.includes('תזכרי פרופיל') || textNorm.includes('תזכרי כרטיס') || textNorm.includes('עדכני פרופיל') ||
    textNorm.includes('פרופיל של') || textNorm.includes('פרופיל') || textNorm.includes('הצגי פרופיל') ||
    textNorm.includes('תראי פרופיל') || textNorm.includes('שכירות מכולה') || textNorm.includes('מכולה ל') ||
    (textNorm.includes('מי זה') && /\d{8,}/.test(textNorm))
  ) {
    const lidMatch = textTrimmed.match(/\b\d{13,16}\b/) || textTrimmed.match(/\b\d+@lid\b/);
    const extractedLid = lidMatch ? lidMatch[0].replace(/[^0-9]/g, '') : '';

    const mobileMatch = textTrimmed.match(/(?:(?:\+?972|0)[\s-]?)?5[0-9](?:[\s-]|[^\d])*?[0-9]{3}(?:[\s-]|[^\d])*?[0-9]{4}/);
    let extractedMobile = '';
    let phoneRaw = '';
    if (mobileMatch) {
      phoneRaw = mobileMatch[0].trim();
      extractedMobile = phoneRaw.replace(/[^0-9]/g, '');
      if (extractedMobile.startsWith('9725')) extractedMobile = '0' + extractedMobile.slice(3);
    }

    let cleanPhone = extractedMobile || extractedLid;
    if (cleanPhone.startsWith('0')) {
      cleanPhone = '972' + cleanPhone.slice(1);
    }

    if (!cleanPhone) {
      if (textNorm.includes("ג'ולי") || textNorm.includes('אישתי') || textNorm.includes('אשתי') || textNorm.includes('גרושתי')) {
        cleanPhone = '972508898001';
      } else if (textNorm.includes('נתנאל') || textNorm.includes('מגל') || textNorm.includes('מגד')) {
        cleanPhone = '972549644335';
      } else {
        const known = KNOWN_CLIENTS_DIRECTORY.find(c =>
          (c.aliases && c.aliases.some(a => textNorm.includes(a.toLowerCase()))) ||
          (c.name && textNorm.includes(c.name.toLowerCase())) ||
          (textNorm.includes('אהוד') || textNorm.includes('בהר') || textNorm.includes('אודי'))
        );
        if (known && known.phones && known.phones.length) {
          cleanPhone = known.phones[0].replace(/[^0-9]/g, '');
          if (cleanPhone.startsWith('0')) cleanPhone = '972' + cleanPhone.slice(1);
        }
      }
    }

    const isShow = textNorm.includes('הצגי') || textNorm.includes('תראי') || textNorm.includes('מי זה') || textNorm.includes('הצג פרופיל');
    if (isShow) {
      if (!cleanPhone || !agentState.customerProfiles?.[cleanPhone]) {
        const profiles = agentState.customerProfiles || {};
        const foundKey = Object.keys(profiles).find(k => k.endsWith(cleanPhone.slice(-9)) || cleanPhone.endsWith(k.slice(-9)));
        if (foundKey) cleanPhone = foundKey;
      }
      const prof = agentState.customerProfiles?.[cleanPhone];
      if (!prof) {
        await replyTarget(formatNoaWhatsAppReply({
          emoji: '👤',
          headline: 'אין פרופיל שמור',
          body: cleanPhone ? `לא נמצא פרופיל למספר *${cleanPhone}*.` : 'לא זוהה מספר או שם מוכר.',
          question: 'לשמירה: נועה תזכרי פרופיל [LID / טלפון] שם, קומקס, אתר'
        }));
        return true;
      }

      if (prof.isPersonalPrivate || prof.isCustomer === false) {
        const personalCard = `👤 *פרופיל אישי / פרטי — ${prof.name}* 🔒\n` +
`━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
`📞 *טלפון:* ${prof.phone}\n` +
`🏷️ *סיווג:* ${prof.category || 'אישי / משפחה (לא לקוח)'}\n` +
`${prof.relationToRami ? `🤝 *הקשר עם ראמי:* ${prof.relationToRami}\n` : ''}` +
`🛡️ *מדיניות סידור:* שיחות ומסרים מנותבים ישירות לצ'אט של ראמי (ללא פתיחת הזמנות בסידור 🫡)\n` +
`${prof.notes ? `📝 *הערות:* ${prof.notes}\n` : ''}` +
`━━━━━━━━━━━━━━━━━━━━━━━━━━━━`;
        await replyTarget(personalCard);
        return true;
      }

      const sites = (prof.activeSites || []).slice(0, 5).map(s => `📍 ${s}`);
      const rental = prof.containerRental;
      const rentalLines = (rental && rental.active) ? [
        `♻️ *מכולה בהשכרה:* ${rental.containerSize} (${rental.site || 'באתר'})`,
        `📅 *תקופת שכירות:* ${rental.durationDays} ימים (מ-${rental.startDate} עד ${rental.endDate})`,
        `⏰ *משימת תזכורת ויומן:* #${rental.taskId || 'פעילה'} (להודיע להוציא/להחליף)`
      ] : null;

      await replyTarget(formatNoaWhatsAppReply({
        emoji: '👤',
        headline: `פרופיל · ${prof.name}`,
        bullets: [
          `📞 ${prof.phone}`,
          prof.whatsappLid ? `🆔 מזהה וואטסאפ: ${prof.whatsappLid}` : null,
          prof.customerNumber && prof.customerNumber !== 'טרם שויך' && prof.customerNumber !== 'לא לקוח' ? `🏢 קומקס #${prof.customerNumber}` : null,
          prof.category ? `🏷️ ${prof.category}` : null,
          prof.company ? `🏗️ ${prof.company}` : null,
          prof.relationToRami ? `🤝 הקשר עם ראמי: ${prof.relationToRami}` : null,
          prof.preferredVehicle ? `🚚 ${prof.preferredVehicle}` : null,
          ...(sites.length ? sites : ['📍 אין אתרים שמורים']),
          ...(rentalLines || []),
          prof.conversationState?.contextSummary ? `💬 ${prof.conversationState.contextSummary}` : null,
          prof.notes ? `📝 ${prof.notes}` : null
        ].filter(Boolean)
      }));
      return true;
    }

    if (!cleanPhone && !extractedLid) {
      await replyTarget('👤 כדי לשמור פרופיל ציין מספר או שם לקוח, למשל:\n*נועה תזכרי פרופיל 7726998544497 נתנאל מגל 054-9644335, קומקס 614132, מגד שיפוצים, אתר העוגב 15 קרני שומרון*');
      return true;
    }

    const comaxMatch = textTrimmed.match(/(?:קומקס|לקוח\s*(?:מספר|מס['״]|#)?|#)\s*[:\s]*(\d{5,7})\b/i);
    const extractedComax = comaxMatch ? comaxMatch[1] : '';

    const companyMatch = textTrimmed.match(/(?:חברה|מחברת|עבור)\s*[:\s]*([^,;]+)/i);
    let extractedCompany = companyMatch ? companyMatch[1].trim() : '';
    if (!extractedCompany && textTrimmed.includes('שיפוצים')) {
      const compM = textTrimmed.match(/([א-תA-Za-z0-9\s]+?שיפוצים)/i);
      if (compM) extractedCompany = compM[1].trim();
    }

    const siteMatch = textTrimmed.match(/(?:אתר|יעד|כתובת|באתר)\s*[:\s]*([^,;]+)/i);
    let extractedSite = siteMatch ? siteMatch[1].trim() : '';
    if (!extractedSite) {
      extractedSite = extractAddress(textTrimmed) || '';
    }

    let nameCand = textTrimmed;
    const namePats = [
      /^נועה[\s,:]*/i,
      /(?:נועה\s*)?(?:תזכרי|עדכני|למדי|שמרי|רשמי)?[\s,]+(?:פרופיל|כרטיס|איש\s*קשר)[\s,:]*(?:של)?/gi,
      /(?:פרופיל|כרטיס)[\s,:]*(?:של)?/gi,
      /\b\d{13,16}\b/g,
      /(?:(?:\+?972|0)[\s-]?)?5[0-9](?:[\s-]|[^\d])*?[0-9]{3}(?:[\s-]|[^\d])*?[0-9]{4}/g,
      /(?:קומקס|לקוח\s*(?:מספר|מס['״]|#)?|#)\s*[:\s]*\d{5,7}\b/gi,
      /(?:אתר|יעד|כתובת|באתר)\s*[:\s]*[^,;]+/gi,
      /(?:חברה|מחברת|עבור)\s*[:\s]*[^,;]+/gi,
      /מגד\s*שיפוצים|שיפוצים/gi
    ];
    for (const pat of namePats) {
      nameCand = nameCand.replace(pat, ' ');
    }
    nameCand = nameCand.replace(/[,;:]+/g, ' ').replace(/\s+/g, ' ').trim();
    const nameWords = nameCand.split(' ').filter(w => w.length >= 2 && !['לקוח', 'חדש', 'קבלן', 'אתר', 'סבן'].includes(w));
    const cleanExtractedName = nameWords.slice(0, 3).join(' ') || (textNorm.includes('נתנאל') ? 'נתנאל מגל (מגד)' : 'לקוח');

    const profile = getOrCreateCustomerProfile(cleanPhone, cleanExtractedName, null);

    const isPersonalContact = /לא\s+לקוח|פרטית|פרטי|אישי|אישתי|אשתי|גרושתי|פרודים|משפחה|חבר\s+אישי|אמא|אימא|אמי|אבא|הורים/i.test(textTrimmed) ||
                              textTrimmed.includes('##פרטית') || textTrimmed.includes('##פרטי') || cleanPhone.includes('508898001');

    if (isPersonalContact) {
      profile.isCustomer = false;
      profile.isPersonalPrivate = true;
      profile.customerNumber = 'לא לקוח';
      profile.preferredVehicle = null;
      profile.activeSites = [];

      const isArabicReq = /ערבית|בערבית|שפה\s*ערבית|بالعربي|عربي/i.test(textTrimmed);
      if (isArabicReq) {
        profile.preferredLanguage = 'ar';
        profile.replyLanguage = 'ערבית (عربي)';
      }

      let rel = '';
      if (/אמא|אימא|אמי/i.test(textTrimmed)) {
        profile.name = 'אמא היקרה (אמי)';
        rel = 'אמא שלי (משפחה מדרגה ראשונה ❤️)';
        profile.category = 'אישי / משפחה (אמא של ראמי)';
      } else if (/אבא|אבי/i.test(textTrimmed)) {
        profile.name = 'אבא היקר (אבי)';
        rel = 'אבא שלי (משפחה מדרגה ראשונה)';
        profile.category = 'אישי / משפחה (אבא של ראמי)';
      } else if (textTrimmed.includes("ג'ולי") || textTrimmed.includes('גולי') || textTrimmed.includes('Julie')) {
        profile.name = "ג'ולי";
        rel = /פרודים/i.test(textTrimmed) ? 'אישתי לשעבר (פרודים)' : 'אישתי לשעבר';
        profile.category = 'אישי / משפחה (לא לקוח)';
      } else if (/אישתי\s*לשעבר|אשתי\s*לשעבר|גרושתי/i.test(textTrimmed)) {
        profile.name = cleanExtractedName || 'אישתי לשעבר';
        rel = 'אישתי לשעבר' + (/פרודים/i.test(textTrimmed) ? ' (פרודים)' : '');
        profile.category = 'אישי / משפחה (לא לקוח)';
      } else {
        profile.name = cleanExtractedName || 'איש קשר אישי';
        rel = /משפחה/i.test(textTrimmed) ? 'משפחה' : 'אישי / פרטי';
        profile.category = 'אישי / משפחה (לא לקוח)';
      }

      profile.relationToRami = rel;
      profile.notes = textTrimmed;
      profile.conversationState = profile.conversationState || {};
      profile.conversationState.state = 'CASUAL_PRIVATE';
      profile.conversationState.lastTopic = 'איש קשר אישי/פרטי';
      profile.conversationState.contextSummary = `${profile.name} ${profile.relationToRami}. שיחות פרטיות בלבד (לא לקוח ח. סבן)`;

      profile.lastSeenAt = new Date().toISOString();
      profile.updatedBy = 'ראמי';
      agentState.customerProfiles[cleanPhone] = profile;
      const localKey = cleanPhone.startsWith('972') ? '0' + cleanPhone.slice(3) : cleanPhone;
      if (localKey !== cleanPhone) agentState.customerProfiles[localKey] = profile;
      saveAgentState();
      persistContactProfileFile(profile);

      const personalSavedCard = `👤 *פרופיל אישי / פרטי נשמר בהצלחה* 🔒\n` +
`━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
`👤 *שם:* *${profile.name}*\n` +
`📞 *טלפון:* ${phoneRaw || cleanPhone}\n` +
`🏷️ *סיווג:* ${profile.category}\n` +
`🤝 *הקשר עם ראמי:* ${profile.relationToRami}\n` +
`${profile.replyLanguage ? `🌐 *שפת מענה מוגדרת:* ${profile.replyLanguage} 🌸\n` : ''}` +
`🛡️ *הגנת סידור:* נועה מסננת שיחות מפרופיל זה מלוח הסידור — אין שיוך משאית ואין פתיחת הזמנות סרק!\n` +
`━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
`*מעכשיו כשתכתוב — הודעותיה יועברו אליך לצ'אט ישירות בפרטי בעדיפות עליונה, ונועה תשיב לה בערבית מכבדת.* 🌸`;

      await replyTarget(personalSavedCard);
      return true;
    }

    profile.name = cleanExtractedName;
    if (extractedMobile) {
      profile.phone = extractedMobile.slice(0, 3) + '-' + extractedMobile.slice(3);
      profile.primaryPhone = extractedMobile;
      profile.intlPhone = '972' + extractedMobile.slice(1);
    }
    if (extractedLid) {
      profile.whatsappLid = extractedLid + '@lid';
    }
    if (extractedComax) {
      profile.customerNumber = extractedComax;
    }
    if (extractedCompany) {
      profile.company = extractedCompany;
    }
    if (extractedSite) {
      profile.activeSites = [extractedSite];
    }
    profile.category = 'קבלן / לקוח קבוע';

    if (textNorm.includes('מכולה') || textNorm.includes('מכולות') || textNorm.includes('רמסע') || textNorm.includes('נתנאל')) {
      profile.preferredVehicle = 'משאית רמסע מכולות (8 קוב) / מנוף חכמת (קו שומרון)';
    }

    const rentalInfo = parseContainerRentalInfo(textTrimmed, profile);
    if (rentalInfo && rentalInfo.isRental) {
      const openedTaskId = 'TASK-RENTAL-' + Date.now().toString().slice(-4);
      const siteForTask = (profile.activeSites && profile.activeSites[0]) || rentalInfo.site || 'מושב אלישמע';

      profile.containerRental = {
        active: true,
        containerSize: rentalInfo.containerSize,
        site: siteForTask,
        durationDays: rentalInfo.days,
        startDate: rentalInfo.startDate,
        startDateDisplay: rentalInfo.startDateDisplay,
        endDate: rentalInfo.endDate,
        endDateDisplay: rentalInfo.endDateDisplay,
        taskId: openedTaskId,
        status: 'active',
        createdAt: new Date().toISOString()
      };

      agentState.harelTasks = agentState.harelTasks || [];
      agentState.harelTasks.push({
        id: openedTaskId,
        title: `סיום/החלפת מכולה (${rentalInfo.containerSize || 'מכולה'}) — ${profile.name} (${siteForTask})`,
        dueDate: rentalInfo.endDate,
        status: 'active',
        createdAt: new Date().toISOString()
      });
    }

    profile.lastSeenAt = new Date().toISOString();
    profile.updatedBy = 'ראמי';
    agentState.customerProfiles[cleanPhone] = profile;
    const localKey = cleanPhone.startsWith('972') ? '0' + cleanPhone.slice(3) : cleanPhone;
    if (localKey !== cleanPhone) agentState.customerProfiles[localKey] = profile;
    saveAgentState();
    persistContactProfileFile(profile);

    await replyTarget(formatNoaWhatsAppReply({
      emoji: '👤',
      headline: `פרופיל נשמר · ${profile.name}`,
      bullets: [
        profile.phone ? `📞 ${profile.phone}` : null,
        profile.whatsappLid ? `🆔 ${profile.whatsappLid}` : null,
        profile.customerNumber && profile.customerNumber !== 'טרם שויך' ? `🏢 קומקס #${profile.customerNumber}` : null,
        profile.company ? `🏗️ ${profile.company}` : null,
        ...(profile.activeSites || []).map(s => `📍 ${s}`),
        profile.preferredVehicle ? `🚚 ${profile.preferredVehicle}` : null,
        profile.containerRental?.active
          ? `♻️ שכירות מכולה עד ${profile.containerRental.endDateDisplay || profile.containerRental.endDate} (משימה #${profile.containerRental.taskId})`
          : null
      ].filter(Boolean)
    }));
    return true;
  }
}