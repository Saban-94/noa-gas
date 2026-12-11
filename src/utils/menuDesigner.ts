import type { MenuDesignConfig } from '../types/studio';
import {
  STUDIO_MEDIA_ITEMS,
  extractDriveFileId,
  toDirectImageUrl,
  type StudioMediaAsset,
} from './mediaStudio';

export const DEFAULT_MENU_DESIGN: MenuDesignConfig = {
  presetName: 'תפריט 3 המסלולים הרשמי — ח. סבן',
  headerTitle: 'ברוך הבא ל-*ח. סבן חומרי בניין (1994) בע"מ* 🏗️',
  greetingKnownTemplate: 'שלום *{{name}}* 👋',
  greetingGuest: 'שלום רב 👋',
  introSubtitle: 'אני *נועה*, הסדרנית הדיגיטלית שלך. באיזה מסלול תרצה להמשיך?',
  dividerLine: '━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
  footerPrompt: '👉 *השב בספרה 1, 2 או 3* (או כתוב ישר מה צריך לסידור)',
  triggerKeywords: '0|תפריט|התחל|חזור|שלום|היי|הי|בוקר טוב',
  heroMediaKey: 'WELCOME_CARD',
  sendMediaWithMenu: true,
  orderSuccessMediaKey: 'SUCCESS_ORDER',
  meetingSuccessMediaKey: 'SUCCESS_MEETING',
  routes: [
    {
      id: 'route_new_order',
      digit: '1',
      emoji: '1️⃣',
      title: 'הזמנה חדשה',
      description: 'בלה / מלט / גבס / איטום + שיבוץ מנוף',
      stageId: 'NEW_ORDER',
      followUpReply:
        'מצוין 🏗️ *מסלול 1: הזמנה חדשה* — כתוב לי שם לקוח, כתובת האתר, רשימת חומרים (כולל פקדונות משטחים/בלות) וסוג פריקה מבוקש.',
      attachMediaKey: 'SKU_10002',
      enabled: true,
    },
    {
      id: 'route_assisted_order',
      digit: '2',
      emoji: '2️⃣',
      title: 'עזרה בהתאמת חומרים',
      description: 'מילון_לוגסטי, כמויות ופקדונות 1:1',
      stageId: 'ASSISTED_ORDER',
      followUpReply:
        'בשמחה 🛠️ *מסלול 2: עזרה בהתאמת חומרים* — לאיזה שלב עבודה או יישום אתה צריך חומרים? (רצפה, בלוקים, טיח, איטום או גבס).',
      attachMediaKey: 'BRANCH_HAHARASH',
      enabled: true,
    },
    {
      id: 'route_rami_private',
      digit: '3',
      emoji: '3️⃣',
      title: 'תיאום פגישה או פנייה לראמי',
      description: 'סניף התלמיד 6, הוד השרון',
      stageId: 'RAMI_PRIVATE_MENU',
      followUpReply:
        '👨‍💼 *מסלול 3: פנייה פרטית לראמי* — השב *1* לקביעת פגישה בסניף התלמיד 6, הוד השרון או *2* לפתיחת משימה דחופה לראמי.',
      attachMediaKey: 'BRANCH_HATALMID',
      enabled: true,
    },
  ],
};

export const MENU_PRESETS: Array<{ id: string; label: string; config: MenuDesignConfig }> = [
  {
    id: 'official_welcome',
    label: 'תפריט 3 המסלולים הרשמי (WELCOME_CARD)',
    config: DEFAULT_MENU_DESIGN,
  },
  {
    id: 'noa_hero_composite',
    label: 'תפריט פתיחה עם באנר נועה משולב (Drive Hero)',
    config: {
      ...DEFAULT_MENU_DESIGN,
      presetName: 'באנר נועה AI + משאיות מנוף',
      heroMediaKey: 'NOA_HERO_COMPOSITE',
      introSubtitle: 'אני *נועה*, מערכת ההזמנות והלוגיסטיקה של ח. סבן. בחר מסלול מהיר:',
      footerPrompt: '👉 *השב 1, 2 או 3* (לדחיפות באתר ציין כתובת + טלפון)',
    },
  },
  {
    id: 'contractors_fast',
    label: 'תפריט קבלנים מהיר + פתיחת סניף החרש 10',
    config: {
      ...DEFAULT_MENU_DESIGN,
      presetName: 'תפריט קבלנים מהיר — סניף החרש 10',
      heroMediaKey: 'BRANCH_HAHARASH',
      headerTitle: 'ח. סבן חומרי בניין — *קו קבלנים וסידור מנוף* 🚛',
      introSubtitle: 'שליחת הזמנות ישירות לסידור הבוקר ושיבוץ מרצדס מנוף (חכמת / עלי):',
      footerPrompt: '👉 *שלח 1 להזמנה מידית, 2 לחישוב חומרים, או 3 לראמי*',
    },
  },
];

export function createStudioMediaAsset(input: {
  key: string;
  label: string;
  description: string;
  url: string;
  category?: StudioMediaAsset['category'];
  sku?: string;
  badgeText?: string;
  accentColor?: string;
}): StudioMediaAsset {
  const cleanKey = String(input.key || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, '_');
  const rawUrl = String(input.url || '').trim();
  const driveId = extractDriveFileId(rawUrl);
  return {
    key: cleanKey || `MEDIA_${Date.now()}`,
    category: input.category || 'general',
    sku: String(input.sku || '').trim(),
    label: String(input.label || cleanKey).trim(),
    description: String(input.description || '').trim(),
    rawUrl,
    driveId,
    isDrive: Boolean(driveId),
    imageUrl: toDirectImageUrl(rawUrl, 'lh3'),
    fallbackUrl: driveId ? toDirectImageUrl(rawUrl, 'uc') : rawUrl,
    thumbnailUrl: driveId ? toDirectImageUrl(rawUrl, 'thumbnail') : rawUrl,
    accentColor: input.accentColor || '#008069',
    badgeText: String(input.badgeText || cleanKey).trim(),
    active: true,
  };
}

export function normalizeMediaAssetList(list?: StudioMediaAsset[]): StudioMediaAsset[] {
  if (!Array.isArray(list) || list.length === 0) return STUDIO_MEDIA_ITEMS;
  return list.map((item) => {
    const driveId = extractDriveFileId(item.rawUrl || item.imageUrl);
    const rawUrl = item.rawUrl || item.imageUrl;
    return {
      ...item,
      rawUrl,
      driveId,
      isDrive: Boolean(driveId),
      imageUrl: toDirectImageUrl(rawUrl, 'lh3'),
      fallbackUrl: driveId ? toDirectImageUrl(rawUrl, 'uc') : rawUrl,
      thumbnailUrl: driveId ? toDirectImageUrl(rawUrl, 'thumbnail') : rawUrl,
    };
  });
}

export function renderMenuPreviewText(
  design: MenuDesignConfig,
  customerName?: string,
  isKnown = true
): string {
  const safeDesign = design && typeof design === 'object' ? design : DEFAULT_MENU_DESIGN;
  const safeRoutes = Array.isArray(safeDesign.routes) ? safeDesign.routes : DEFAULT_MENU_DESIGN.routes;
  const cleanName = String(customerName || '').trim() || 'אורח';
  const greeting =
    isKnown && cleanName
      ? String(safeDesign.greetingKnownTemplate || DEFAULT_MENU_DESIGN.greetingKnownTemplate).replace(/\{\{name\}\}/g, cleanName)
      : String(safeDesign.greetingGuest || DEFAULT_MENU_DESIGN.greetingGuest);

  const activeRoutes = safeRoutes.filter((r) => r && r.enabled);
  const routeLines = activeRoutes.map(
    (r) => `${r.emoji} *${r.title}*${r.description ? ` (${r.description})` : ''}`
  );

  return [
    safeDesign.headerTitle,
    greeting,
    safeDesign.introSubtitle,
    safeDesign.dividerLine,
    ...routeLines,
    safeDesign.dividerLine,
    safeDesign.footerPrompt,
  ]
    .filter(Boolean)
    .join('\n');
}

function escapeJsStr(str: string): string {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r?\n/g, '\\n');
}

export function generateNoaServerMenuSnippet(
  design: MenuDesignConfig,
  mediaAssets: StudioMediaAsset[]
): string {
  const safeDesign = design && typeof design === 'object' ? design : DEFAULT_MENU_DESIGN;
  const safeRoutes = Array.isArray(safeDesign.routes) ? safeDesign.routes : DEFAULT_MENU_DESIGN.routes;
  const normalizedMedia = normalizeMediaAssetList(mediaAssets);
  const activeRoutes = safeRoutes.filter((r) => r && r.enabled);
  const mediaMapLines = (Array.isArray(normalizedMedia) ? normalizedMedia : [])
    .map((m, i) => `  ${m.key}: '${escapeJsStr(m.imageUrl)}'${i < normalizedMedia.length - 1 ? ',' : ''} // ${escapeJsStr(m.label)}`)
    .join('\n');

  const routeCases = activeRoutes
    .map((r) => {
      const escapedDigit = String(r.digit || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const mediaCall = r.attachMediaKey
        ? `\n      await sendMediaAssetMessage(msg.from, '${escapeJsStr(r.attachMediaKey)}', '${escapeJsStr(r.followUpReply)}').catch(() => sendAsNoa(msg.from, '${escapeJsStr(r.followUpReply)}'));`
        : `\n      await sendAsNoa(msg.from, '${escapeJsStr(r.followUpReply)}');`;
      return `    if (/^${escapedDigit}$/i.test(text)) {\n      setCustomerStage(msg.from, '${escapeJsStr(r.stageId)}');${mediaCall}\n      return;\n    }`;
    })
    .join('\n');

  const triggerPattern = String(safeDesign.triggerKeywords || '')
    .split('|')
    .map((k) => k.trim())
    .filter(Boolean)
    .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');

  return `// ==============================================================================
// 🎨 בלוק תפריט ומדיה מסונכרן מתוך Noa Menu Designer Canvas
// קישורי Google Drive נורמלו אוטומטית ל-lh3.googleusercontent.com + גיבוי טקסט
// ==============================================================================
const MEDIA_URLS = {
${mediaMapLines}
};

const MENU_DESIGN_CONFIG = ${JSON.stringify(
    {
      presetName: design.presetName,
      heroMediaKey: design.heroMediaKey,
      sendMediaWithMenu: design.sendMediaWithMenu,
      orderSuccessMediaKey: design.orderSuccessMediaKey,
      meetingSuccessMediaKey: design.meetingSuccessMediaKey,
      routesCount: activeRoutes.length,
    },
    null,
    2
  )};

function buildDesignedMenuText(profile) {
  const name = String((profile && (profile.firstName || profile.customerName)) || '').trim();
  const known = Boolean(profile && profile.found !== false && name);
  const greeting = known
    ? '${escapeJsStr(design.greetingKnownTemplate)}'.replace(/\\{\\{name\\}\\}/g, name)
    : '${escapeJsStr(design.greetingGuest)}';

  return [
    '${escapeJsStr(design.headerTitle)}',
    greeting,
    '${escapeJsStr(design.introSubtitle)}',
    '${escapeJsStr(design.dividerLine)}',
${activeRoutes
  .map(
    (r) =>
      `    '${escapeJsStr(r.emoji)} *${escapeJsStr(r.title)}*${
        r.description ? ` (${escapeJsStr(r.description)})` : ''
      }',`
  )
  .join('\n')}
    '${escapeJsStr(design.dividerLine)}',
    '${escapeJsStr(design.footerPrompt)}'
  ].join('\\n');
}

async function sendDesignedMenuWithHero(jid, profile) {
  const menuText = buildDesignedMenuText(profile);
  const heroKey = '${escapeJsStr(design.heroMediaKey)}';
  const shouldSendMedia = ${design.sendMediaWithMenu ? 'true' : 'false'};
  if (shouldSendMedia && heroKey && typeof sendMediaAssetMessage === 'function') {
    const sent = await sendMediaAssetMessage(jid, heroKey, menuText).catch(() => false);
    if (sent) return true;
  }
  await sendAsNoa(jid, menuText);
  return true;
}

// שילוב ב-handleCustomerAgentMessage(msg):
async function handleDesignedMenuRouting(msg, text, profile, currentStage) {
  const triggerRegex = /^(${triggerPattern || '0|תפריט|התחל|חזור|שלום|היי'})$/i;
  if (triggerRegex.test(text)) {
    setCustomerStage(msg.from, 'ROOT');
    await sendDesignedMenuWithHero(msg.from, profile);
    return true;
  }

  if (!currentStage || currentStage === 'ROOT') {
${routeCases}
  }
  return false;
}`;
}

export function generateUpdatedMediaStudioMjs(
  design: MenuDesignConfig,
  mediaAssets: StudioMediaAsset[]
): string {
  const safeDesign = design && typeof design === 'object' ? design : DEFAULT_MENU_DESIGN;
  const safeRoutes = Array.isArray(safeDesign.routes) ? safeDesign.routes : DEFAULT_MENU_DESIGN.routes;
  const normalized = normalizeMediaAssetList(mediaAssets);
  const defaultsJson = JSON.stringify(
    (Array.isArray(normalized) ? normalized : []).map((item) => ({
      key: item.key,
      category: item.category,
      sku: item.sku,
      label: item.label,
      description: item.description,
      url: item.rawUrl,
      accentColor: item.accentColor,
      badgeText: item.badgeText,
      active: item.active,
    })),
    null,
    2
  );

  const activeRoutes = safeRoutes.filter((r) => r && r.enabled);
  const routeLinesCode = activeRoutes
    .map(
      (r) =>
        `    '${escapeJsStr(r.emoji)} *${escapeJsStr(r.title)}*${
          r.description ? ` (${escapeJsStr(r.description)})` : ''
        }',`
    )
    .join('\n');

  return `// ==============================================================================
// 🎨 מודול תפריט וקנבס מדיה ויזואלי — media_studio.mjs | ח. סבן חומרי בניין
// עודכן ישירות מתוך קנבס עיצוב התפריט (Noa Menu Designer Canvas)
// ==============================================================================

export const STUDIO_MEDIA_DEFAULTS = ${defaultsJson};

export const MENU_HERO_MEDIA_KEY = '${escapeJsStr(design.heroMediaKey)}';
export const MENU_SEND_MEDIA = ${design.sendMediaWithMenu ? 'true' : 'false'};
export const ORDER_SUCCESS_MEDIA_KEY = '${escapeJsStr(design.orderSuccessMediaKey)}';
export const MEETING_SUCCESS_MEDIA_KEY = '${escapeJsStr(design.meetingSuccessMediaKey)}';

export function extractDriveFileId(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  const m1 = s.match(/\\/file\\/d\\/([a-zA-Z0-9_-]+)/);
  if (m1) return m1[1];
  const m2 = s.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (m2) return m2[1];
  const m3 = s.match(/googleusercontent\\.com\\/d\\/([a-zA-Z0-9_-]+)/);
  if (m3) return m3[1];
  return '';
}

export function toDirectImageUrl(url, prefer = 'lh3') {
  const s = String(url || '').trim();
  if (!s) return '';
  const driveId = extractDriveFileId(s);
  if (driveId) {
    if (prefer === 'uc') return \`https://drive.google.com/uc?export=view&id=\${driveId}\`;
    if (prefer === 'thumbnail') return \`https://drive.google.com/thumbnail?id=\${driveId}&sz=w1000\`;
    return \`https://lh3.googleusercontent.com/d/\${driveId}\`;
  }
  return s;
}

export function normalizeMediaRows(rows = []) {
  const input = Array.isArray(rows) ? rows : [];
  const mergedMap = new Map();

  for (const def of STUDIO_MEDIA_DEFAULTS) {
    const driveId = extractDriveFileId(def.url);
    mergedMap.set(def.key, {
      ...def,
      rawUrl: def.url,
      driveId,
      isDrive: Boolean(driveId),
      imageUrl: toDirectImageUrl(def.url, 'lh3'),
      fallbackUrl: driveId ? toDirectImageUrl(def.url, 'uc') : def.url,
      thumbnailUrl: driveId ? toDirectImageUrl(def.url, 'thumbnail') : def.url
    });
  }

  for (const row of input) {
    const key = String(row.key || row.KEY || row.id || '').trim();
    if (!key) continue;
    const rawUrl = String(row.url || row.URL || row.imageUrl || '').trim();
    const prev = mergedMap.get(key) || {};
    const finalRaw = rawUrl || prev.rawUrl || '';
    const driveId = extractDriveFileId(finalRaw);
    mergedMap.set(key, {
      ...prev,
      ...row,
      key,
      label: String(row.label || row.name || prev.label || key),
      category: String(row.category || prev.category || 'general'),
      sku: String(row.sku || prev.sku || ''),
      rawUrl: finalRaw,
      driveId,
      isDrive: Boolean(driveId),
      imageUrl: toDirectImageUrl(finalRaw, 'lh3'),
      fallbackUrl: driveId ? toDirectImageUrl(finalRaw, 'uc') : finalRaw,
      thumbnailUrl: driveId ? toDirectImageUrl(finalRaw, 'thumbnail') : finalRaw,
      active: row.active !== false && String(row.active || 'true').toLowerCase() !== 'false'
    });
  }

  return Array.from(mergedMap.values()).filter((item) => item.active);
}

export function pickStudioMedia(items, key) {
  const list = Array.isArray(items) && items.length ? items : normalizeMediaRows();
  return (
    list.find((item) => item.key === key) ||
    list.find((item) => item.sku && item.sku === key) ||
    null
  );
}

export function buildProMenuMessage(profile) {
  const firstName = String((profile && (profile.firstName || profile.customerName)) || '').trim();
  const isKnown = Boolean(profile && profile.found !== false && firstName);
  const greeting = isKnown
    ? '${escapeJsStr(design.greetingKnownTemplate)}'.replace(/\\{\\{name\\}\\}/g, firstName)
    : '${escapeJsStr(design.greetingGuest)}';

  return [
    '${escapeJsStr(design.headerTitle)}',
    greeting,
    '${escapeJsStr(design.introSubtitle)}',
    '${escapeJsStr(design.dividerLine)}',
${routeLinesCode}
    '${escapeJsStr(design.dividerLine)}',
    '${escapeJsStr(design.footerPrompt)}'
  ].join('\\n');
}
`;
}

function escapeCsvCell(val: string | boolean): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function generateMediaSheetCsv(mediaAssets: StudioMediaAsset[]): string {
  const normalized = normalizeMediaAssetList(mediaAssets);
  const headers = [
    'key',
    'category',
    'sku',
    'label',
    'description',
    'url',
    'direct_lh3_url',
    'accentColor',
    'badgeText',
    'active',
  ];
  const rows = normalized.map((m) =>
    [
      m.key,
      m.category,
      m.sku,
      m.label,
      m.description,
      m.rawUrl,
      m.imageUrl,
      m.accentColor,
      m.badgeText,
      m.active ? 'TRUE' : 'FALSE',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}
