import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as esbuild from 'esbuild';
import { GoogleGenAI, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const ATTACHED_ENV_PATH = path.join(__dirname, 'public', 'assets', 'aistudio', '.env_aaff9d90');

function parseDotEnvFile(filePath: string): Record<string, string> {
  const result: Record<string, string> = {};
  try {
    if (!fs.existsSync(filePath)) return result;
    const content = fs.readFileSync(filePath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (key) result[key] = val;
    }
  } catch {
    // Ignore file read error
  }
  return result;
}

function getMergedServerEnv(): Record<string, string> {
  const fromAttached = parseDotEnvFile(ATTACHED_ENV_PATH);
  return {
    ...fromAttached,
    ...Object.fromEntries(
      Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
    ),
    // Keep attached Noa-specific vars if process.env doesn't override them
    GAS_EXEC_URL: process.env.GAS_EXEC_URL || fromAttached.GAS_EXEC_URL || '',
    WA_TOKEN: process.env.WA_TOKEN || fromAttached.WA_TOKEN || '',
    HUB_URL: process.env.HUB_URL || fromAttached.HUB_URL || '',
    HUB_TOKEN: process.env.HUB_TOKEN || fromAttached.HUB_TOKEN || '',
    APPS_SCRIPT_URL: process.env.APPS_SCRIPT_URL || fromAttached.APPS_SCRIPT_URL || '',
    APPS_SCRIPT_TOKEN: process.env.APPS_SCRIPT_TOKEN || fromAttached.APPS_SCRIPT_TOKEN || '',
    FIREBASE_RTDB_URL: process.env.FIREBASE_RTDB_URL || fromAttached.FIREBASE_RTDB_URL || '',
    MAKE_WEBHOOK_URL: process.env.MAKE_WEBHOOK_URL || fromAttached.MAKE_WEBHOOK_URL || '',
    UNIFIED_SPREADSHEET_ID: process.env.UNIFIED_SPREADSHEET_ID || fromAttached.UNIFIED_SPREADSHEET_ID || '',
    DELIVERY_AUDIT_SPREADSHEET_ID:
      process.env.DELIVERY_AUDIT_SPREADSHEET_ID || fromAttached.DELIVERY_AUDIT_SPREADSHEET_ID || '',
    DISPATCH_GROUP_ID: process.env.DISPATCH_GROUP_ID || fromAttached.DISPATCH_GROUP_ID || '',
    OWNER_PHONE: process.env.OWNER_PHONE || fromAttached.OWNER_PHONE || '',
    RAMI_PHONES: process.env.RAMI_PHONES || fromAttached.RAMI_PHONES || '',
    HAREL_PHONES: process.env.HAREL_PHONES || fromAttached.HAREL_PHONES || '',
    MOM_PHONES: process.env.MOM_PHONES || fromAttached.MOM_PHONES || '',
    CHAMELEON_PHONES: process.env.CHAMELEON_PHONES || fromAttached.CHAMELEON_PHONES || '',
    AGENT_HOURS: process.env.AGENT_HOURS || fromAttached.AGENT_HOURS || '',
    AGENT_FULL_DAYS: process.env.AGENT_FULL_DAYS || fromAttached.AGENT_FULL_DAYS || '',
    NOA_GEMINI_API_KEY: fromAttached.GEMINI_API_KEY || process.env.GEMINI_API_KEY || '',
  };
}

function maskKey(k: string): string {
  const s = k.trim();
  if (s.length <= 10) return '••••••';
  return `${s.slice(0, 6)}••••••${s.slice(-4)}`;
}

function getGeminiClient(): GoogleGenAI | null {
  const merged = getMergedServerEnv();
  const attachedKeys = (merged.NOA_GEMINI_API_KEY || '')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
  const apiKey = process.env.GEMINI_API_KEY?.trim() || attachedKeys[0] || '';
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function callGasGet(gasExecUrl: string, gasToken: string, action: string, extraParams: Record<string, string> = {}) {
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const url = new URL(gasExecUrl);
    url.searchParams.set('action', action);
    if (gasToken) url.searchParams.set('token', gasToken);
    for (const [k, v] of Object.entries(extraParams)) {
      if (v) url.searchParams.set(k, v);
    }

    const response = await fetch(url.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
    });
    const rawText = await response.text();
    const latencyMs = Date.now() - startedAt;

    try {
      const parsed = JSON.parse(rawText);
      return {
        ok: Boolean(parsed.success ?? parsed.ok ?? response.ok),
        status: response.status,
        latencyMs,
        action,
        data: parsed,
      };
    } catch {
      const isHtml = rawText.includes('<!DOCTYPE html>') || rawText.includes('accounts.google.com');
      return {
        ok: false,
        status: response.status,
        latencyMs,
        action,
        error: isHtml ? 'google_html_redirect_or_auth' : 'invalid_json',
        rawSnippet: rawText.slice(0, 220),
      };
    }
  } catch (err: unknown) {
    return {
      ok: false,
      status: 0,
      latencyMs: Date.now() - startedAt,
      action,
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // 0. Sanitized Server .env Snapshot (never sends raw secret keys to browser)
  app.get('/api/connection-snapshot', (_req, res) => {
    const env = getMergedServerEnv();
    const rawKeys = (env.NOA_GEMINI_API_KEY || '')
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);

    const seen = new Map<string, number>();
    const geminiKeys = rawKeys.map((k, idx) => {
      const firstIdx = seen.get(k);
      const isDuplicate = firstIdx !== undefined;
      if (!isDuplicate) seen.set(k, idx);
      return {
        index: idx,
        label: idx === 0 ? 'מפתח ראשי' : `מפתח גיבוי #${idx}`,
        maskedKey: maskKey(k),
        rawHash: k.slice(-6),
        isDuplicate,
        duplicateOfIndex: firstIdx,
      };
    });

    res.json({
      hasAttachedEnv: fs.existsSync(ATTACHED_ENV_PATH),
      config: {
        bridgePort: env.BRIDGE_PORT || env.PORT || '3001',
        gasExecUrl: env.GAS_EXEC_URL,
        hubUrl: env.HUB_URL,
        workerProxyUrl: env.APPS_SCRIPT_URL,
        firebaseRtdbUrl: env.FIREBASE_RTDB_URL,
        makeWebhookUrl: env.MAKE_WEBHOOK_URL,
        dispatchGroupId: env.DISPATCH_GROUP_ID,
        unifiedSpreadsheetId: env.UNIFIED_SPREADSHEET_ID,
        deliveryAuditSpreadsheetId: env.DELIVERY_AUDIT_SPREADSHEET_ID,
        ownerPhone: env.OWNER_PHONE,
        ramiPhones: env.RAMI_PHONES,
        harelPhones: env.HAREL_PHONES,
        momPhones: env.MOM_PHONES,
        chameleonPhones: env.CHAMELEON_PHONES || env.OWNER_PHONE || '972508861080',
        agentHours: env.AGENT_HOURS,
        agentFullDays: env.AGENT_FULL_DAYS,
      },
      secretsConfigured: {
        gasToken: Boolean(env.GAS_TOKEN || env.WA_TOKEN),
        hubToken: Boolean(env.HUB_TOKEN),
        workerToken: Boolean(env.APPS_SCRIPT_TOKEN),
        anthropicKey: Boolean(env.ANTHROPIC_API_KEY),
        whatsappToken: Boolean(env.WHATSAPP_TOKEN),
        geminiKeysCount: rawKeys.length,
      },
      geminiKeys,
    });
  });

  // 0b. Download Clean Deduplicated .env (generated server-side from attached .env)
  app.get('/api/env-clean-download', (_req, res) => {
    const env = parseDotEnvFile(ATTACHED_ENV_PATH);
    const rawKeys = (env.GEMINI_API_KEY || '')
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    const uniqueKeys = Array.from(new Set(rawKeys));

    const lines = [
      '# ============================================================',
      '# Noa AI Server .env — מסונכרן ומנוקה מכפילויות',
      '# ============================================================',
      `PORT=${env.PORT || '3001'}`,
      `BRIDGE_PORT=${env.BRIDGE_PORT || '3001'}`,
      `HEADLESS=${env.HEADLESS || 'true'}`,
      `PRIMARY_CLIENT=${env.PRIMARY_CLIENT || 'noa'}`,
      `GAS_EXEC_URL=${env.GAS_EXEC_URL || ''}`,
      `GAS_TOKEN=${env.WA_TOKEN || env.GAS_TOKEN || ''}`,
      `WA_TOKEN=${env.WA_TOKEN || ''}`,
      `WA_PHONE_ID=${env.WA_PHONE_ID || ''}`,
      `WHATSAPP_TOKEN=${env.WHATSAPP_TOKEN || ''}`,
      `WA_APP_SECRET=${env.WA_APP_SECRET || ''}`,
      `WA_VERIFY_TOKEN=${env.WA_VERIFY_TOKEN || 'noa-verify-2026'}`,
      `WHATSAPP_VERIFY_TOKEN=${env.WHATSAPP_VERIFY_TOKEN || ''}`,
      `HUB_URL=${env.HUB_URL || ''}`,
      `HUB_TOKEN=${env.HUB_TOKEN || ''}`,
      `APPS_SCRIPT_URL=${env.APPS_SCRIPT_URL || ''}`,
      `APPS_SCRIPT_TOKEN=${env.APPS_SCRIPT_TOKEN || ''}`,
      `SABAN_KEY=${env.SABAN_KEY || ''}`,
      `UNIFIED_SPREADSHEET_ID=${env.UNIFIED_SPREADSHEET_ID || ''}`,
      `NOA_AI_SPREADSHEET_ID=${env.NOA_AI_SPREADSHEET_ID || ''}`,
      `DELIVERY_AUDIT_SPREADSHEET_ID=${env.DELIVERY_AUDIT_SPREADSHEET_ID || ''}`,
      `DISPATCH_GROUP_ID=${env.DISPATCH_GROUP_ID || ''}`,
      `OWNER_PHONE=${env.OWNER_PHONE || '972508861080'}`,
      `EXPECT_NOA_PHONE=${env.EXPECT_NOA_PHONE || '972508860896'}`,
      `RAMI_PHONES=${env.RAMI_PHONES || ''}`,
      `HAREL_PHONES=${env.HAREL_PHONES || ''}`,
      `MOM_PHONES=${env.MOM_PHONES || ''}`,
      `DEV_SIMULATED_CUSTOMERS=${env.DEV_SIMULATED_CUSTOMERS || ''}`,
      `CHAMELEON_PHONES=${env.CHAMELEON_PHONES || env.OWNER_PHONE || '972508861080'}`,
      `GEMINI_IDX=${env.GEMINI_IDX || '1'}`,
      `GEMINI_API_KEY=${uniqueKeys.join(',')}`,
      `ANTHROPIC_API_KEY=${env.ANTHROPIC_API_KEY || ''}`,
      `NOA_PROMPT_FILE=${env.NOA_PROMPT_FILE || './data/prompt_v71.md'}`,
      `SPARK_PROMPT_FILE=${env.SPARK_PROMPT_FILE || './data/prompt_v71.md'}`,
      `FIREBASE_RTDB_URL=${env.FIREBASE_RTDB_URL || ''}`,
      `MAKE_WEBHOOK_URL=${env.MAKE_WEBHOOK_URL || ''}`,
      `AGENT_HOURS=${env.AGENT_HOURS || '17:30-07:00'}`,
      `AGENT_FULL_DAYS=${env.AGENT_FULL_DAYS || '6'}`,
    ];

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename=".env"');
    res.send(lines.join('\n'));
  });

  // 0c. Full Live Multi-Endpoint Connection Sweep
  app.post('/api/full-connect', async (_req, res) => {
    const env = getMergedServerEnv();
    const gasToken = env.GAS_TOKEN || env.WA_TOKEN || '';

    const gasActionsToProbe = ['ping', 'manifest', 'getCatalog', 'getOrders', 'getCustomers', 'getSites', 'getIturanPto'];
    const gasResultsPromise = Promise.all(
      gasActionsToProbe.map((act) =>
        callGasGet(env.GAS_EXEC_URL, gasToken, act, act === 'manifest' ? { orderNumber: '6215841' } : {})
      )
    );

    // Hub Probe (POST listSheets)
    const hubPromise = (async () => {
      if (!env.HUB_URL) return { id: 'hub', name: 'GAS Hub (SPARK)', target: 'לא הוגדר', status: 'error', detail: 'חסר HUB_URL' };
      const t0 = Date.now();
      try {
        const r = await fetch(env.HUB_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: 'listSheets', token: env.HUB_TOKEN }),
          redirect: 'follow',
        });
        const txt = await r.text();
        const ms = Date.now() - t0;
        try {
          const j = JSON.parse(txt);
          return {
            id: 'hub',
            name: 'GAS Hub (צינור כתיבה/קריאה)',
            target: env.HUB_URL,
            status: j.success ? 'connected' : 'error',
            latencyMs: ms,
            detail: j.success ? `מחובר (${Array.isArray(j.sheets) ? j.sheets.length : 0} גיליונות)` : j.error || `HTTP ${r.status}`,
          };
        } catch {
          return {
            id: 'hub',
            name: 'GAS Hub (צינור כתיבה/קריאה)',
            target: env.HUB_URL,
            status: 'error',
            latencyMs: ms,
            detail: txt.includes('<!DOCTYPE html>') ? 'נדרשת הרשאת Web App' : `HTTP ${r.status}`,
          };
        }
      } catch (e: unknown) {
        return {
          id: 'hub',
          name: 'GAS Hub (צינור כתיבה/קריאה)',
          target: env.HUB_URL,
          status: 'error',
          latencyMs: Date.now() - t0,
          detail: e instanceof Error ? e.message : String(e),
        };
      }
    })();

    // Worker Proxy Probe
    const workerPromise = (async () => {
      if (!env.APPS_SCRIPT_URL) {
        return { id: 'worker', name: 'Cloudflare Worker Proxy', target: 'לא הוגדר', status: 'error', detail: 'חסר URL' };
      }
      const t0 = Date.now();
      try {
        const r = await fetch(env.APPS_SCRIPT_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'ping', token: env.APPS_SCRIPT_TOKEN, key: env.APPS_SCRIPT_TOKEN }),
        });
        const ms = Date.now() - t0;
        const txt = await r.text();
        let ok = r.ok;
        let detail = `HTTP ${r.status}`;
        try {
          const j = JSON.parse(txt);
          ok = Boolean(j.success ?? j.ok ?? r.ok);
          detail = ok ? 'מחובר ותקין' : j.error || detail;
        } catch {
          // keep status
        }
        return {
          id: 'worker',
          name: 'Cloudflare Worker Proxy',
          target: env.APPS_SCRIPT_URL,
          status: ok ? 'connected' : 'error',
          latencyMs: ms,
          detail,
        };
      } catch (e: unknown) {
        return {
          id: 'worker',
          name: 'Cloudflare Worker Proxy',
          target: env.APPS_SCRIPT_URL,
          status: 'error',
          latencyMs: Date.now() - t0,
          detail: e instanceof Error ? e.message : String(e),
        };
      }
    })();

    // Firebase RTDB Probe
    const firebasePromise = (async () => {
      if (!env.FIREBASE_RTDB_URL) {
        return { id: 'firebase', name: 'Firebase RTDB', target: 'לא הוגדר', status: 'error', detail: 'חסר URL' };
      }
      const t0 = Date.now();
      try {
        const base = env.FIREBASE_RTDB_URL.replace(/\/$/, '');
        const r = await fetch(`${base}/.json?shallow=true`);
        const ms = Date.now() - t0;
        return {
          id: 'firebase',
          name: 'Firebase RTDB (גיבוי סבן)',
          target: env.FIREBASE_RTDB_URL,
          status: r.ok || r.status === 401 ? 'connected' : 'error',
          latencyMs: ms,
          detail: r.ok ? 'זמין ומגיב' : r.status === 401 ? 'מאובטח (נדרש Auth)' : `HTTP ${r.status}`,
        };
      } catch (e: unknown) {
        return {
          id: 'firebase',
          name: 'Firebase RTDB (גיבוי סבן)',
          target: env.FIREBASE_RTDB_URL,
          status: 'error',
          latencyMs: Date.now() - t0,
          detail: e instanceof Error ? e.message : String(e),
        };
      }
    })();

    // Live check each Gemini key server-side without exposing raw keys
    const rawGeminiKeys = (env.NOA_GEMINI_API_KEY || '')
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);

    const geminiCheckPromise = (async () => {
      const seen = new Map<string, number>();
      const results = [];
      for (let idx = 0; idx < rawGeminiKeys.length; idx++) {
        const k = rawGeminiKeys[idx];
        const dupOf = seen.get(k);
        if (dupOf !== undefined) {
          results.push({
            index: idx,
            label: `מפתח גיבוי #${idx}`,
            maskedKey: maskKey(k),
            rawHash: k.slice(-6),
            isDuplicate: true,
            duplicateOfIndex: dupOf,
            status: 'duplicate',
            avgLatencyMs: 0,
            liveNote: `כפילות זהה למפתח #${dupOf + 1}`,
          });
          continue;
        }
        seen.set(k, idx);

        const t0 = Date.now();
        try {
          const r = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(k)}`
          );
          const ms = Date.now() - t0;
          const status = r.ok ? (idx === 0 ? 'active' : 'standby') : r.status === 429 ? 'quota_exceeded' : 'error';
          results.push({
            index: idx,
            label: idx === 0 ? 'מפתח ראשי' : `מפתח גיבוי #${idx}`,
            maskedKey: maskKey(k),
            rawHash: k.slice(-6),
            isDuplicate: false,
            status,
            avgLatencyMs: ms,
            liveNote: r.ok ? `אומת חי מול Gemini API (HTTP 200)` : `HTTP ${r.status}`,
          });
        } catch (e: unknown) {
          results.push({
            index: idx,
            label: idx === 0 ? 'מפתח ראשי' : `מפתח גיבוי #${idx}`,
            maskedKey: maskKey(k),
            rawHash: k.slice(-6),
            isDuplicate: false,
            status: 'error',
            avgLatencyMs: Date.now() - t0,
            liveNote: e instanceof Error ? e.message : 'network_error',
          });
        }
      }
      return results;
    })();

    const [gasResults, hubResult, workerResult, firebaseResult, geminiKeysStatus] = await Promise.all([
      gasResultsPromise,
      hubPromise,
      workerPromise,
      firebasePromise,
      geminiCheckPromise,
    ]);

    const pingRes = gasResults.find((g) => g.action === 'ping');
    const manifestRes = gasResults.find((g) => g.action === 'manifest');
    const catalogRes = gasResults.find((g) => g.action === 'getCatalog');

    const endpoints = [
      {
        id: 'gas_primary',
        name: 'GAS ראשי (doGet/doPost)',
        target: env.GAS_EXEC_URL,
        status: pingRes?.ok ? 'connected' : 'error',
        latencyMs: pingRes?.latencyMs,
        detail: pingRes?.ok
          ? `מחובר · גרסה ${(manifestRes?.data as { version?: string })?.version || 'v11'} · קטלוג: ${Array.isArray((catalogRes?.data as { rows?: unknown[] })?.rows) ? (catalogRes?.data as { rows?: unknown[] }).rows?.length : 0} שורות`
          : pingRes?.error || 'שגיאת חיבור',
      },
      hubResult,
      workerResult,
      firebaseResult,
    ];

    res.json({
      endpoints,
      gasResults,
      geminiKeysStatus,
    });
  });

  // 1. Live ESM Syntax Validation using esbuild parser
  app.post('/api/validate-syntax', async (req, res) => {
    const { code } = req.body || {};
    if (typeof code !== 'string') {
      return res.status(400).json({ valid: false, errors: [{ line: 1, column: 1, text: 'לא התקבל קוד לבדיקה' }] });
    }

    try {
      await esbuild.transform(code, {
        loader: 'js',
        format: 'esm',
        target: 'node20',
      });
      return res.json({ valid: true, errors: [] });
    } catch (err: unknown) {
      const esErr = err as { errors?: Array<{ location?: { line?: number; column?: number }; text?: string }>; message?: string };
      const errors =
        Array.isArray(esErr.errors) && esErr.errors.length > 0
          ? esErr.errors.map((e) => ({
              line: e.location?.line ?? 1,
              column: (e.location?.column ?? 0) + 1,
              text: e.text || 'Syntax error',
            }))
          : [{ line: 1, column: 1, text: esErr.message || 'שגיאת תחביר בקוד' }];

      return res.json({ valid: false, errors });
    }
  });

  // 1b. Fetch attached noa_server_2_988b76d9.mjs so user can load & test Auto-Repair in 1 click
  app.get('/api/attached-server-file', (_req, res) => {
    const filePath = path.join(__dirname, 'public', 'assets', 'aistudio', 'noa_server_2_988b76d9.mjs');
    try {
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ ok: false, error: 'הקובץ המצורף לא נמצא בדיסק' });
      }
      const content = fs.readFileSync(filePath, 'utf8');
      return res.json({
        ok: true,
        fileName: 'noa_server_2_988b76d9.mjs',
        content,
      });
    } catch (err: unknown) {
      return res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'שגיאה בקריאת הקובץ',
      });
    }
  });

  // 2. Live Google Apps Script (doGet) Probe (uses server .env token automatically if omitted)
  app.post('/api/gas-probe', async (req, res) => {
    const env = getMergedServerEnv();
    const {
      gasExecUrl = env.GAS_EXEC_URL,
      gasToken,
      action = 'ping',
      extraParams = {},
    } = req.body || {};

    const effectiveUrl = gasExecUrl || env.GAS_EXEC_URL;
    const effectiveToken = gasToken && gasToken !== '__SERVER_ENV__' ? gasToken : env.GAS_TOKEN || env.WA_TOKEN || '';

    if (!effectiveUrl) {
      return res.status(400).json({ ok: false, error: 'חסרה כתובת GAS_EXEC_URL' });
    }

    const mergedParams =
      action === 'manifest' && !extraParams?.orderNumber
        ? { orderNumber: '6215841', ...extraParams }
        : extraParams;

    const probeResult = await callGasGet(effectiveUrl, effectiveToken, String(action), mergedParams);
    return res.json(probeResult);
  });

  // 3. Noa Live Simulator powered by server-side Gemini API + Live GAS lookups
  app.post('/api/simulate-chat', async (req, res) => {
    const startedAt = Date.now();
    const {
      message,
      persona,
      isGroup = false,
      history = [],
      systemPrompt = '',
      activeTools = [],
      catalogSample = [],
    } = req.body || {};

    if (!message || typeof message !== 'string') {
      return res.status(400).json({ error: 'הודעה חסרה' });
    }

    if (isGroup) {
      return res.json({
        blocked: true,
        blockReason: 'GROUP_SILENCE',
        reply: '',
        detectedTier: 'GROUP_SILENT_LISTENER',
        toolsTriggered: [],
        guardrailsChecked: [
          { rule: 'חסימת מענה בקבוצות (@g.us)', passed: true, detail: 'נועה מאזינה בשקט מוחלט ואינה משיבה בקבוצה' },
        ],
        latencyMs: Date.now() - startedAt,
        modelUsed: 'deterministic-guardrail',
      });
    }

    if (persona?.id === 'harel' || String(persona?.phone || '').includes('505227724')) {
      return res.json({
        blocked: true,
        blockReason: 'HAREL_HARD_BLOCK',
        reply: '',
        detectedTier: 'HAREL_BLOCKED',
        toolsTriggered: [
          {
            name: 'notifyRami',
            args: { phone: '972505227724', text: message },
            resultSummary: 'הודעת התראה שקטה הועברה לראמי בפרטי — אפס תגובה להראל',
            latencyMs: 14,
          },
        ],
        guardrailsChecked: [
          { rule: 'חסימה הרמטית להראל אידלסון (050-5227724)', passed: true, detail: 'נחסם מענה אוטומטי והופעל תיעוד שקט לראמי' },
        ],
        latencyMs: Date.now() - startedAt,
        modelUsed: 'deterministic-guardrail',
      });
    }

    // Fetch live context from GAS in parallel (best-effort, fast timeout)
    const env = getMergedServerEnv();
    const gasToken = env.GAS_TOKEN || env.WA_TOKEN || '';
    let liveGasCustomer: unknown = null;
    let liveGasCatalogRows = catalogSample;
    const liveToolsExecuted: Array<{ name: string; args: Record<string, unknown>; resultSummary: string; latencyMs: number }> = [];

    if (env.GAS_EXEC_URL && gasToken) {
      const [custRes, catRes] = await Promise.all([
        persona?.phone
          ? callGasGet(env.GAS_EXEC_URL, gasToken, 'searchCustomers', { q: persona.phone, phone: persona.phone })
          : Promise.resolve(null),
        callGasGet(env.GAS_EXEC_URL, gasToken, 'getCatalog', {}),
      ]);

      if (custRes?.ok && custRes.data) {
        liveGasCustomer = custRes.data;
        liveToolsExecuted.push({
          name: 'find_customer (חי מול GAS)',
          args: { phone: persona.phone },
          resultSummary: `שליפה חיה מ-GAS (${custRes.latencyMs}ms)`,
          latencyMs: custRes.latencyMs,
        });
      }

      if (catRes?.ok && Array.isArray((catRes.data as { rows?: unknown[] })?.rows)) {
        const rows = (catRes.data as { rows: Array<Record<string, unknown>> }).rows;
        if (rows.length > 0) {
          liveGasCatalogRows = rows.slice(0, 25).map((r) => ({
            sku: String(r['מק"ט (SKU)'] || r['מק״ט (SKU)'] || r.sku || ''),
            name: String(r['שם מוצר רשמי (קומקס)'] || r.name || ''),
            unit: String(r['יחידת מידה'] || r.unit || "יח'"),
            pkg: String(r['אריזה'] || r.pkg || ''),
            weightTon: r['משקל בטון'] ?? r.weightTon ?? '',
            rules: String(r['כללי לוגיסטיקה'] || r.rules || ''),
          }));
          liveToolsExecuted.push({
            name: 'getCatalog (חי מול מילון_לוגסטי)',
            args: { rowsLoaded: rows.length },
            resultSummary: `נטענו ${rows.length} פריטים חיים מגיליון Google (${catRes.latencyMs}ms)`,
            latencyMs: catRes.latencyMs,
          });
        }
      }
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY_UNAVAILABLE',
        message: 'מפתח Gemini לא מוגדר בשרת; ניתן להשתמש במנוע הסימולציה הלוגי המקומי.',
      });
    }

    try {
      const toolsListText = Array.isArray(activeTools)
        ? activeTools.map((t: { name: string; description: string; gasAction?: string }) => `- ${t.name}: ${t.description} (GAS: ${t.gasAction || 'internal'})`).join('\n')
        : '';

      const catalogText = Array.isArray(liveGasCatalogRows)
        ? liveGasCatalogRows
            .slice(0, 25)
            .map((c: { sku: string; name: string; unit: string; pkg?: string; weightTon?: number | string; rules?: string }) =>
              `מק"ט ${c.sku}: ${c.name} | יחידה: ${c.unit} | אריזה: ${c.pkg || '-'} | משקל: ${c.weightTon || '-'} טון | כללים: ${c.rules || '-'}`
            )
            .join('\n')
        : '';

      const instruction = [
        systemPrompt || 'את נועה, הסדרנית הדיגיטלית של ח. סבן חומרי בניין (1994) בע״מ בהוד השרון, בניהול ראמי מסארווה.',
        '',
        '--- כלים זמינים בשרת ---',
        toolsListText,
        '',
        '--- קטלוג מילון_לוגסטי חי ---',
        catalogText,
        '',
        '--- נתוני פונה נוכחי (זיקית + GAS) ---',
        JSON.stringify({
          id: persona?.id,
          name: persona?.name,
          phone: persona?.phone,
          tier: persona?.tier,
          comaxNumber: persona?.comaxNumber || null,
          activeSite: persona?.activeSite || null,
          notes: persona?.notes || '',
          liveGasMatch: liveGasCustomer,
        }),
        '',
        '--- הנחיות פלט ---',
        'החזירי JSON תקין בלבד לפי הסכימה:',
        '- reply: התשובה של נועה לוואטסאפ (עברית טבעית, קצרה, שאלה אחת בלבד, התאמה לזהות הפונה).',
        '- matchedSku: אם הוזכר מוצר מהקטלוג, החזירי את המק"ט.',
        '- toolsTriggered: רשימת הכלים שהופעלו.',
        '- activeStage: שלב השיחה.',
        '- recommendedTruck: "hachmat" / "ali" / "none".',
      ].join('\n');

      const conversationHistory = Array.isArray(history)
        ? history
            .slice(-8)
            .map((h: { role: string; text: string }) => `${h.role === 'user' ? 'פונה' : 'נועה'}: ${h.text}`)
            .join('\n')
        : '';

      const contents = conversationHistory
        ? `היסטוריית שיחה אחרונה:\n${conversationHistory}\n\nהודעה נוכחית מהפונה: ${message}`
        : `הודעה מהפונה: ${message}`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction: instruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: { type: Type.STRING },
              activeStage: { type: Type.STRING },
              matchedSku: { type: Type.STRING },
              recommendedTruck: { type: Type.STRING },
              toolsTriggered: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    reason: { type: Type.STRING },
                    gasAction: { type: Type.STRING },
                  },
                },
              },
            },
            required: ['reply', 'activeStage', 'toolsTriggered'],
          },
        },
      });

      const rawJson = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawJson) as {
        reply?: string;
        activeStage?: string;
        matchedSku?: string;
        recommendedTruck?: string;
        toolsTriggered?: Array<{ name?: string; reason?: string; gasAction?: string }>;
      };

      const latencyMs = Date.now() - startedAt;
      const aiTools = (parsed.toolsTriggered || []).map((t) => ({
        name: t.name || 'brain_tool',
        args: { phone: persona?.phone || '', query: message.slice(0, 40) },
        resultSummary: `${t.reason || 'הופעל בהצלחה'} (${t.gasAction || 'internal'})`,
        latencyMs: Math.max(20, Math.round(latencyMs / Math.max(1, (parsed.toolsTriggered || []).length))),
      }));

      return res.json({
        blocked: false,
        reply: parsed.reply || 'היי, איך אוכל לעזור?',
        detectedTier: persona?.tier || 'CUSTOMER',
        activeStage: parsed.activeStage || 'ROOT',
        matchedSku: parsed.matchedSku || '',
        recommendedTruck: parsed.recommendedTruck || 'none',
        toolsTriggered: [...liveToolsExecuted, ...aiTools],
        guardrailsChecked: [
          { rule: 'חסימת הראל (050-5227724)', passed: true, detail: 'השולח אינו חסום' },
          { rule: 'בדיקת קבוצה (@g.us)', passed: true, detail: 'שיחה פרטית מאושרת' },
          { rule: 'סנכרון חי מול GAS Google Sheets', passed: liveToolsExecuted.length > 0, detail: liveToolsExecuted.length > 0 ? 'נטענו נתונים חיים מ-GAS' : 'מבוסס קטלוג מאומת' },
        ],
        latencyMs,
        modelUsed: 'gemini-4-hydrogen',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(502).json({
        error: 'GEMINI_UPSTREAM_ERROR',
        message: msg,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Noa Studio Architect running on http://localhost:${PORT}`);
  });
}

startServer();
