import type { CatalogProduct } from '../types/studio';

export interface StudioMediaAsset {
  key: string;
  category: 'menu' | 'order_success' | 'hero' | 'branch' | 'product' | 'meeting_success' | 'general';
  sku: string;
  label: string;
  description: string;
  rawUrl: string;
  imageUrl: string;
  fallbackUrl: string;
  thumbnailUrl: string;
  driveId: string;
  isDrive: boolean;
  accentColor: string;
  badgeText: string;
  active: boolean;
}

export function extractDriveFileId(url: string): string {
  const s = String(url || '').trim();
  if (!s) return '';
  const m1 = s.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (m1) return m1[1];
  const m2 = s.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (m2) return m2[1];
  const m3 = s.match(/googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/);
  if (m3) return m3[1];
  return '';
}

export function toDirectImageUrl(url: string, prefer: 'lh3' | 'uc' | 'thumbnail' = 'lh3'): string {
  const s = String(url || '').trim();
  if (!s) return '';
  const driveId = extractDriveFileId(s);
  if (!driveId) return s;
  if (prefer === 'uc') return `https://drive.google.com/uc?export=view&id=${driveId}`;
  if (prefer === 'thumbnail') return `https://drive.google.com/thumbnail?id=${driveId}&sz=w1000`;
  return `https://lh3.googleusercontent.com/d/${driveId}`;
}

interface RawDefaultAsset {
  key: string;
  category: StudioMediaAsset['category'];
  sku: string;
  label: string;
  description: string;
  url: string;
  accentColor: string;
  badgeText: string;
  active: boolean;
}

const RAW_MEDIA_DEFAULTS: RawDefaultAsset[] = [
  {
    key: 'WELCOME_CARD',
    category: 'menu',
    sku: '',
    label: 'כרטיס ברכה ותפריט ראשי',
    description: 'כרטיס קבלת פנים רשמי של ח. סבן חומרי בניין להצגה עם תפריט 3 המסלולים',
    url: 'https://raw.githubusercontent.com/hsaban6/noa-gas/main/media/welcom.jpeg',
    accentColor: '#008069',
    badgeText: 'פתיחה ותפריט',
    active: true,
  },
  {
    key: 'SUCCESS_ORDER',
    category: 'order_success',
    sku: '',
    label: 'אישור קליטת הזמנה',
    description: 'כרטיס אישור ויזואלי ללקוח לאחר אישור סיכום והזרקה לסידור',
    url: 'https://raw.githubusercontent.com/hsaban6/noa-gas/main/media/Designer.png',
    accentColor: '#15803D',
    badgeText: 'הזמנה מאושרת',
    active: true,
  },
  {
    key: 'NOA_HERO_COMPOSITE',
    category: 'hero',
    sku: '',
    label: 'כרטיס פתיחה משולב נועה — ח. סבן',
    description: 'באנר משולב נועה AI + משאית מנוף וסניפי ח. סבן (Google Drive)',
    url: 'https://drive.google.com/file/d/1LFeKhj5IEbWFXhb5gKESaJvlx1WpaVHs/view',
    accentColor: '#1D4ED8',
    badgeText: 'קנבס ראשי',
    active: true,
  },
  {
    key: 'BRANCH_HAHARASH',
    category: 'branch',
    sku: '',
    label: 'סניף החרש 10, הוד השרון',
    description: 'מגרש חומרי הבניין והעמסת משאיות מנוף חכמת (סניף 4)',
    url: 'https://raw.githubusercontent.com/hsaban6/noa-gas/main/media/harash.jpg',
    accentColor: '#0F766E',
    badgeText: 'סניף החרש 10',
    active: true,
  },
  {
    key: 'BRANCH_HATALMID',
    category: 'branch',
    sku: '',
    label: 'סניף התלמיד 6, הוד השרון',
    description: 'משרדי הנהלה ופגישות עם ראמי מסארווה בהוד השרון',
    url: 'https://raw.githubusercontent.com/hsaban6/noa-gas/main/media/talmed.jpg',
    accentColor: '#0369A1',
    badgeText: 'סניף התלמיד 6',
    active: true,
  },
  {
    key: 'SKU_10002',
    category: 'product',
    sku: '10002',
    label: 'מלט פורטלנד אפור נשר 25 ק"ג',
    description: 'שק מלט אפור תקני 25 ק"ג / משטח 64 שקים (פקדון משטח 60060)',
    url: 'https://drive.google.com/file/d/16HMK8P4K065Um6qIX_g8UbfEgtimWVZ-/view',
    accentColor: '#334155',
    badgeText: 'מק"ט 10002',
    active: true,
  },
  {
    key: 'SKU_112260',
    category: 'product',
    sku: '112260',
    label: 'מוצר קטלוג 112260',
    description: 'פריט קטלוג מאושר מתוך מילון_לוגסטי — חומרי איטום ובנייה',
    url: 'https://raw.githubusercontent.com/hsaban6/noa-gas/main/media/112260.jpg',
    accentColor: '#4338CA',
    badgeText: 'מק"ט 112260',
    active: true,
  },
  {
    key: 'SUCCESS_MEETING',
    category: 'meeting_success',
    sku: '',
    label: 'אישור תיאום פגישה עם ראמי',
    description: 'כרטיס אישור פגישה פרטית עם ראמי בסניף התלמיד 6, הוד השרון',
    url: 'https://raw.githubusercontent.com/hsaban6/noa-gas/main/media/invest2.jpg',
    accentColor: '#B45309',
    badgeText: 'תיאום פגישה',
    active: true,
  },
];

export const STUDIO_MEDIA_ITEMS: StudioMediaAsset[] = RAW_MEDIA_DEFAULTS.map((item) => {
  const driveId = extractDriveFileId(item.url);
  return {
    key: item.key,
    category: item.category,
    sku: item.sku,
    label: item.label,
    description: item.description,
    rawUrl: item.url,
    driveId,
    isDrive: Boolean(driveId),
    imageUrl: toDirectImageUrl(item.url, 'lh3'),
    fallbackUrl: driveId ? toDirectImageUrl(item.url, 'uc') : item.url,
    thumbnailUrl: driveId ? toDirectImageUrl(item.url, 'thumbnail') : item.url,
    accentColor: item.accentColor,
    badgeText: item.badgeText,
    active: item.active,
  };
});

export function pickStudioMediaAsset(keyOrSku: string): StudioMediaAsset | undefined {
  return STUDIO_MEDIA_ITEMS.find((m) => m.key === keyOrSku || (m.sku && m.sku === keyOrSku));
}

export function buildProMenuCardText(name?: string): string {
  const cleanName = String(name || '').trim();
  return [
    'ברוך הבא ל-*ח. סבן חומרי בניין (1994) בע"מ* 🏗️',
    cleanName ? `שלום *${cleanName}* 👋` : 'שלום רב 👋',
    'אני *נועה*, הסדרנית הדיגיטלית שלך. באיזה מסלול תרצה להמשיך?',
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
    '1️⃣ *הזמנה חדשה* (בלה / מלט / גבס / איטום + שיבוץ מנוף)',
    '2️⃣ *עזרה בהתאמת חומרים* (מילון_לוגסטי, כמויות ופקדונות 1:1)',
    '3️⃣ *תיאום פגישה או פנייה לראמי* (סניף התלמיד 6, הוד השרון)',
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
    '👉 *השב בספרה 1, 2 או 3* (או כתוב ישר מה צריך לסידור)',
  ].join('\n');
}

export function mediaAssetToProductCard(asset: StudioMediaAsset): CatalogProduct {
  return {
    sku: asset.sku || asset.key,
    name: asset.label,
    category: asset.badgeText,
    unit: asset.sku ? "יח'" : 'כרטיס קנבס',
    pkg: asset.isDrive ? 'Google Drive (lh3)' : 'GitHub Media',
    weightTon: '',
    rules: asset.description,
    keywords: [asset.key, asset.badgeText],
    imageUrl: asset.imageUrl,
    youtubeUrl: '',
  };
}

export function drawFallbackStudioCanvas(
  canvas: HTMLCanvasElement,
  asset: { key: string; label: string; badgeText?: string; accentColor?: string }
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const accent = asset.accentColor || '#008069';
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, canvas.width, 64);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('ח. סבן חומרי בניין · Noa Media Canvas', canvas.width - 20, 40);
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(asset.label, canvas.width - 20, 125);
  ctx.fillStyle = '#475569';
  ctx.font = 'bold 15px monospace';
  ctx.fillText(`${asset.key} · ${asset.badgeText || ''}`, canvas.width - 20, 165);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.strokeRect(12, 76, canvas.width - 24, canvas.height - 88);
}
