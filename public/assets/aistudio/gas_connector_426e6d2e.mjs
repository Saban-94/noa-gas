// ==============================================================================
// 🔌 מודול חיבור מאוחד ל-Google Apps Script (GET לקריאה + POST לכתיבה)
// שמור כ-gas_connector.mjs וייבא ב-noa_server.mjs / noa_server_2.mjs
// ==============================================================================

const GAS_EXEC_URL =
  process.env.GAS_EXEC_URL ||
  "https://script.google.com/macros/s/AKfycbw0rQImt5f_SgrA2Ilqtx1Vk55ckMpn3i0ARnNG3jh2cjQkhe8RXpJ7JjDn1gLzDy4-zA/exec";

const GAS_TOKEN =
  process.env.GAS_TOKEN ||
  process.env.API_TOKEN ||
  "rami_1a084c2a6b9ed55a";

const WORKER_PROXY_URL =
  process.env.APPS_SCRIPT_URL ||
  "https://noa-mud-e734.hsaban2025.workers.dev/";

const WORKER_TOKEN =
  process.env.APPS_SCRIPT_TOKEN ||
  process.env.DEFAULT_API_KEY ||
  "saban_secret_token_2026";

const GET_CAPABLE_ACTIONS = new Set([
  "ping",
  "getOrders",
  "getLogisticsAuditEvidence",
  "manifest",
  "getCustomers",
  "getCustomer",
  "getOrderBootstrapData",
  "searchCustomers",
  "getDeliveryDay",
  "getDeliveryDates",
  "getNotes",
  "getCustomerHistory",
  "getCustomerDocuments",
  "getCatalog",
  "getRamiInquiries",
  "getFile",
  "getWorkroomInquiries",
  "resolveNoteFiles",
  "getSites",
  "getIturanPto"
]);

function mapLegacyActionToGas(action, extra = {}) {
  switch (action) {
    case "find_customer":
      return {
        gasAction: "searchCustomers",
        params: {
          q: extra.phone || extra.sender_phone || extra.query || "",
          phone: extra.phone || extra.sender_phone || ""
        }
      };
    case "get_orders":
      return {
        gasAction: "getOrders",
        params: {
          phone: extra.phone || "",
          customerNo: extra.customerNo || ""
        }
      };
    case "getLogisticsDictionary":
      return {
        gasAction: "getCatalog",
        params: { query: extra.query || "" }
      };
    default:
      return { gasAction: action, params: extra };
  }
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, redirect: "follow", signal: controller.signal });
    const rawText = await res.text();
    try {
      return JSON.parse(rawText);
    } catch {
      const isHtml = rawText.includes("<!DOCTYPE html>") || rawText.includes("accounts.google.com");
      return {
        success: false,
        ok: false,
        status: res.status,
        error: isHtml ? "google_html_redirect_or_auth" : "invalid_json",
        raw: rawText.slice(0, 300)
      };
    }
  } catch (err) {
    return { success: false, ok: false, error: err.message || String(err) };
  } finally {
    clearTimeout(timer);
  }
}

export async function callSabanBackend(action, extra = {}, timeoutMs = 15000) {
  const { gasAction, params } = mapLegacyActionToGas(action, extra);

  // 1. פעולות קריאה עוברות ישירות דרך doGet של GAS עם GAS_TOKEN
  if (GET_CAPABLE_ACTIONS.has(gasAction)) {
    const u = new URL(GAS_EXEC_URL);
    u.searchParams.set("action", gasAction);
    u.searchParams.set("token", GAS_TOKEN);
    for (const [k, v] of Object.entries(params || {})) {
      if (v !== undefined && v !== null && v !== "" && k !== "action" && k !== "token" && k !== "key") {
        u.searchParams.set(k, String(v));
      }
    }
    const res = await fetchJsonWithTimeout(u.toString(), { method: "GET" }, timeoutMs);
    if (res && typeof res.ok === "undefined") {
      res.ok = Boolean(res.success);
    }
    return res;
  }

  // 2. פעולות כתיבה עוברות דרך POST (text/plain ל-GAS או fallback ל-Worker)
  const payload = {
    action: gasAction,
    token: GAS_TOKEN,
    ...params
  };

  const gasPostRes = await fetchJsonWithTimeout(
    GAS_EXEC_URL,
    {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    },
    timeoutMs
  );

  if (gasPostRes && gasPostRes.success) {
    gasPostRes.ok = true;
    return gasPostRes;
  }

  // Fallback דרך ה-Worker אם ה-POST הישיר נחסם
  if (WORKER_PROXY_URL) {
    const workerRes = await fetchJsonWithTimeout(
      WORKER_PROXY_URL,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          token: WORKER_TOKEN,
          key: WORKER_TOKEN
        })
      },
      timeoutMs
    );
    if (workerRes && typeof workerRes.ok === "undefined") {
      workerRes.ok = Boolean(workerRes.success);
    }
    return workerRes;
  }

  return gasPostRes;
}

export function enrichLogisticsProductRow(rawRow = {}, mediaRegistry = {}) {
  const sku = String(
    rawRow['מק"ט (SKU)'] ||
      rawRow['מק״ט (SKU)'] ||
      rawRow.sku ||
      rawRow['מק"ט'] ||
      ""
  ).trim();

  const reg = mediaRegistry[sku] || {};
  const slangAndTechRaw = String(
    rawRow["סלנג ומילות מפתח לנרמול AI"] ||
      rawRow.keywords ||
      ""
  ).trim();

  const [slangPart, techPart] = slangAndTechRaw.split("|").map((s) => s.trim());
  const keywords = slangPart
    ? slangPart.split(/[,;]+/).map((s) => s.trim()).filter(Boolean)
    : [];

  return {
    tab: "מילון_לוגיסט",
    rowNumber: rawRow._row || null,
    sku,
    name: String(rawRow["שם מוצר רשמי (קומקס)"] || rawRow.name || "").trim(),
    category: String(rawRow["קטגוריה לוגיסטית"] || rawRow.category || "").trim(),
    unit: String(rawRow["יחידת מידה"] || rawRow.unit || "יח'").trim(),
    pkg: String(rawRow["אריזה"] || rawRow.pkg || "").trim(),
    weightTon: rawRow["משקל בטון"] ?? rawRow.weightTon ?? "",
    technicalInfo: techPart ? techPart.replace(/^מידע טכני:\s*/i, "").trim() : "",
    rules: String(rawRow["כללי לוגיסטיקה"] || rawRow.rules || "").trim(),
    keywords,
    imageUrl: String(rawRow["תמונה"] || rawRow.imageUrl || reg.imageUrl || "").trim(),
    localImage: String(rawRow.localImage || reg.localImage || `${sku}.jpg`).trim(),
    youtubeUrl: String(rawRow["סרטון יוטיוב"] || rawRow.youtubeUrl || reg.youtubeUrl || "").trim(),
    rawFields: rawRow
  };
}

export async function fetchLogisticsCatalogRows(query = "", fallbackCatalog = [], mediaRegistry = {}) {
  const q = String(query || "").trim().toLowerCase();
  let rows = [];

  try {
    const res = await callSabanBackend("getCatalog", {}, 12000);
    if (res && res.success && Array.isArray(res.rows)) {
      rows = res.rows.map((r) => enrichLogisticsProductRow(r, mediaRegistry));
    }
  } catch (err) {
    console.warn("⚠️ שגיאה בשליפת getCatalog מ-GAS:", err.message);
  }

  if (!rows.length && Array.isArray(fallbackCatalog)) {
    rows = fallbackCatalog.map((r) => enrichLogisticsProductRow(r, mediaRegistry));
  }

  if (!q) return rows;

  return rows.filter((item) => {
    const hay = [
      item.sku,
      item.name,
      item.category,
      item.unit,
      item.technicalInfo,
      item.rules,
      ...(item.keywords || [])
    ]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });
}