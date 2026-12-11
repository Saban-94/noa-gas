// ==============================================================================
// 🎨 מודול תפריט וקנבס מדיה ויזואלי — media_studio.mjs | ח. סבן חומרי בניין
// מנרמל קישורי Google Drive ו-GitHub Raw + בונה תפריט מעוצב וקנבס HTML/Canvas
// ==============================================================================

export const STUDIO_MEDIA_DEFAULTS = [
  {
    key: 'WELCOME_CARD',
    category: 'menu',
    sku: '',
    label: 'כרטיס ברכה ותפריט ראשי',
    description: 'כרטיס קבלת פנים רשמי של ח. סבן חומרי בניין להצגה עם תפריט 3 המסלולים',
    url: 'https://raw.githubusercontent.com/hsaban6/noa-gas/main/media/welcom.jpeg',
    accentColor: '#008069',
    badgeText: 'פתיחה ותפריט',
    active: true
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
    active: true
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
    active: true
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
    active: true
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
    active: true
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
    active: true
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
    active: true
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
    active: true
  }
];

export function extractDriveFileId(url) {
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

export function toDirectImageUrl(url, prefer = 'lh3') {
  const s = String(url || '').trim();
  if (!s) return '';
  const driveId = extractDriveFileId(s);
  if (driveId) {
    if (prefer === 'uc') {
      return `https://drive.google.com/uc?export=view&id=${driveId}`;
    }
    if (prefer === 'thumbnail') {
      return `https://drive.google.com/thumbnail?id=${driveId}&sz=w1000`;
    }
    return `https://lh3.googleusercontent.com/d/${driveId}`;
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
  return [
    'ברוך הבא ל-*ח. סבן חומרי בניין (1994) בע"מ* 🏗️',
    isKnown ? `שלום *${firstName}* 👋` : 'שלום רב 👋',
    'אני *נועה*, הסדרנית הדיגיטלית שלך. באיזה מסלול תרצה להמשיך?',
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
    '1️⃣ *הזמנה חדשה* (בלה / מלט / גבס / איטום + שיבוץ מנוף)',
    '2️⃣ *עזרה בהתאמת חומרים* (מילון_לוגסטי, כמויות ופקדונות 1:1)',
    '3️⃣ *תיאום פגישה או פנייה לראמי* (סניף התלמיד 6, הוד השרון)',
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
    '👉 *השב בספרה 1, 2 או 3* (או כתוב ישר מה צריך לסידור)'
  ].join('\n');
}

export function buildSuccessCardMessage({
  customerName = 'לקוח יקר',
  orderRef = '',
  address = 'סניף החרש 10, הוד השרון',
  itemsSummary = '',
  truckLabel = 'חכמת — מרצדס מנוף (615-41-002)',
  etaLabel = 'לפי סידור בוקר'
} = {}) {
  return [
    '✅ *ההזמנה נקלטה ואושרה בסידור ח. סבן* 🚨',
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
    `👤 *לקוח:* ${customerName}`,
    orderRef ? `🔖 *אסמכתא:* ${orderRef}` : null,
    `📍 *אתר פריקה:* ${address}`,
    itemsSummary ? `📦 *פירוט ופקדונות 1:1:*\n${itemsSummary}` : null,
    `🚚 *רכב מתוכנן:* ${truckLabel}`,
    `⏰ *מועד אספקה:* ${etaLabel}`,
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
    'לעדכון או שינוי תוכל להשיב כאן בכל רגע.'
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildMeetingCardMessage({
  customerName = 'לקוח יקר',
  dateLabel = 'מחר',
  timeLabel = '10:00',
  branchLabel = 'סניף התלמיד 6, הוד השרון'
} = {}) {
  return [
    '🤝 *אישור פגישה עם ראמי מסארווה*',
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
    `👤 *פונה:* ${customerName}`,
    `📅 *מועד:* ${dateLabel} בשעה ${timeLabel}`,
    `🏢 *מיקום:* ${branchLabel}`,
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
    'נתראה בסניף! אם יש שינוי עדכן את נועה.'
  ].join('\n');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildStudioCanvasHtml(items = STUDIO_MEDIA_DEFAULTS, options = {}) {
  const normalized = normalizeMediaRows(items);
  const title = escapeHtml(options.title || 'קנבס מדיה ויזואלי — Noa Gas Studio');
  const subtitle = escapeHtml(
    options.subtitle || 'ח. סבן חומרי בניין (1994) בע"מ · נרמול Google Drive + GitHub Raw עם גיבוי Canvas מצויר'
  );

  const cardsHtml = normalized
    .map((item) => {
      const safeKey = escapeHtml(item.key);
      const safeLabel = escapeHtml(item.label);
      const safeDesc = escapeHtml(item.description || '');
      const safeCat = escapeHtml(item.category);
      const safeBadge = escapeHtml(item.badgeText || item.category);
      const safeImg = escapeHtml(item.imageUrl);
      const safeFb1 = escapeHtml(item.fallbackUrl || '');
      const safeFb2 = escapeHtml(item.thumbnailUrl || '');
      const safeRaw = escapeHtml(item.rawUrl || item.url);
      const accent = escapeHtml(item.accentColor || '#008069');

      return `
      <article class="card" data-key="${safeKey}" data-label="${safeLabel}" data-badge="${safeBadge}" data-accent="${accent}">
        <div class="media-box">
          <img
            src="${safeImg}"
            alt="${safeLabel}"
            referrerpolicy="no-referrer"
            data-fb1="${safeFb1}"
            data-fb2="${safeFb2}"
            data-stage="0"
            onerror="window.__handleMediaError(this)"
          />
          <canvas class="fallback-canvas" width="640" height="360"></canvas>
          <span class="cat-badge" style="background:${accent}">${safeBadge}</span>
        </div>
        <div class="card-body">
          <div class="card-top">
            <span class="key-pill">${safeKey}</span>
            <span class="source-tag">${item.isDrive ? 'Google Drive → lh3' : 'GitHub Raw'}</span>
          </div>
          <h3>${safeLabel}</h3>
          <p>${safeDesc}</p>
          <div class="links-row">
            <a href="${safeImg}" target="_blank" rel="noreferrer">תמונה ישירה ↗</a>
            <a href="${safeRaw}" target="_blank" rel="noreferrer">מקור (${safeCat})</a>
          </div>
        </div>
      </article>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; background: #F8FAFC; color: #0F172A; }
    header { background: #FFFFFF; border-bottom: 1px solid #E2E8F0; padding: 20px 28px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
    header h1 { margin: 0; font-size: 20px; color: #0F172A; }
    header p { margin: 4px 0 0; font-size: 13px; color: #475569; }
    .count-chip { background: #ECFDF5; color: #065F46; border: 1px solid #A7F3D0; padding: 6px 12px; border-radius: 8px; font-size: 12px; font-weight: 700; }
    main { max-width: 1360px; margin: 0 auto; padding: 24px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 18px; }
    .card { background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 14px; overflow: hidden; display: flex; flex-direction: column; box-shadow: 0 1px 3px rgba(15,23,42,0.05); }
    .media-box { position: relative; aspect-ratio: 16/9; background: #F1F5F9; overflow: hidden; }
    .media-box img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .media-box canvas.fallback-canvas { display: none; width: 100%; height: 100%; }
    .cat-badge { position: absolute; top: 10px; right: 10px; color: #fff; font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 999px; }
    .card-body { padding: 14px 16px; display: flex; flex-direction: column; gap: 8px; flex: 1; }
    .card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .key-pill { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 11px; font-weight: 700; color: #1D4ED8; background: #EFF6FF; padding: 2px 8px; border-radius: 6px; }
    .source-tag { font-size: 11px; color: #64748B; font-weight: 600; }
    h3 { margin: 0; font-size: 14px; color: #0F172A; }
    p { margin: 0; font-size: 12px; color: #475569; line-height: 1.5; flex: 1; }
    .links-row { display: flex; align-items: center; justify-content: space-between; border-top: 1px solid #F1F5F9; padding-top: 10px; font-size: 12px; }
    .links-row a { color: #008069; text-decoration: none; font-weight: 600; }
    .links-row a:hover { text-decoration: underline; }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>${title}</h1>
      <p>${subtitle}</p>
    </div>
    <div class="count-chip">${normalized.length} פריטי מדיה פעילים בקנבס</div>
  </header>
  <main>
    <div class="grid">${cardsHtml}</div>
  </main>
  <script>
    window.__drawFallbackCard = function(cardEl) {
      var canvas = cardEl.querySelector('canvas.fallback-canvas');
      var img = cardEl.querySelector('img');
      if (!canvas) return;
      if (img) img.style.display = 'none';
      canvas.style.display = 'block';
      var ctx = canvas.getContext('2d');
      var accent = cardEl.getAttribute('data-accent') || '#008069';
      var key = cardEl.getAttribute('data-key') || '';
      var label = cardEl.getAttribute('data-label') || '';
      var badge = cardEl.getAttribute('data-badge') || '';
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, canvas.width, 84);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 24px Arial';
      ctx.textAlign = 'right';
      ctx.fillText('ח. סבן חומרי בניין · Noa Media Canvas', 610, 52);
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 30px Arial';
      ctx.fillText(label, 610, 180);
      ctx.fillStyle = '#475569';
      ctx.font = 'bold 20px monospace';
      ctx.fillText(key + ' | ' + badge, 610, 235);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
      ctx.strokeRect(18, 102, canvas.width - 36, canvas.height - 120);
    };

    window.__handleMediaError = function(img) {
      var stage = Number(img.getAttribute('data-stage') || '0');
      var fb1 = img.getAttribute('data-fb1');
      var fb2 = img.getAttribute('data-fb2');
      if (stage === 0 && fb1 && fb1 !== img.src) {
        img.setAttribute('data-stage', '1');
        img.src = fb1;
        return;
      }
      if (stage <= 1 && fb2 && fb2 !== img.src) {
        img.setAttribute('data-stage', '2');
        img.src = fb2;
        return;
      }
      var card = img.closest('.card');
      if (card) window.__drawFallbackCard(card);
    };
  </script>
</body>
</html>`;
}
