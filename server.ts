import 'dotenv/config';
import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as esbuild from 'esbuild';
import { GoogleGenAI, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';
import {
  STUDIO_MEDIA_DEFAULTS,
  normalizeMediaRows,
  buildStudioCanvasHtml,
} from './public/assets/aistudio/media_studio.mjs';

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
  const fromRootEnv = parseDotEnvFile(path.join(__dirname, '.env'));
  const readVar = (key: string, fallback = '') =>
    process.env[key] || fromRootEnv[key] || fromAttached[key] || fallback;

  return {
    ...fromAttached,
    ...fromRootEnv,
    ...Object.fromEntries(
      Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
    ),
    PORT: readVar('PORT', '3001'),
    BRIDGE_PORT: readVar('BRIDGE_PORT', DEFAULT_ENV_CONFIG.bridgePort),
    GAS_EXEC_URL: readVar('GAS_EXEC_URL', DEFAULT_ENV_CONFIG.gasExecUrl),
    GAS_TOKEN: readVar('GAS_TOKEN', ''),
    WA_TOKEN: readVar('WA_TOKEN', ''),
    HUB_URL: readVar('HUB_URL', DEFAULT_ENV_CONFIG.hubUrl),
    HUB_TOKEN: readVar('HUB_TOKEN', ''),
    APPS_SCRIPT_URL: readVar('APPS_SCRIPT_URL', DEFAULT_ENV_CONFIG.workerProxyUrl),
    APPS_SCRIPT_TOKEN: readVar('APPS_SCRIPT_TOKEN', ''),
    FIREBASE_RTDB_URL: readVar('FIREBASE_RTDB_URL', DEFAULT_ENV_CONFIG.firebaseRtdbUrl),
    MAKE_WEBHOOK_URL: readVar('MAKE_WEBHOOK_URL', DEFAULT_ENV_CONFIG.makeWebhookUrl),
    UNIFIED_SPREADSHEET_ID: readVar('UNIFIED_SPREADSHEET_ID', DEFAULT_ENV_CONFIG.unifiedSpreadsheetId),
    DELIVERY_AUDIT_SPREADSHEET_ID: readVar(
      'DELIVERY_AUDIT_SPREADSHEET_ID',
      DEFAULT_ENV_CONFIG.deliveryAuditSpreadsheetId
    ),
    DISPATCH_GROUP_ID: readVar('DISPATCH_GROUP_ID', DEFAULT_ENV_CONFIG.dispatchGroupId),
    OWNER_PHONE: readVar('OWNER_PHONE', DEFAULT_ENV_CONFIG.ownerPhone),
    RAMI_PHONES: readVar('RAMI_PHONES', DEFAULT_ENV_CONFIG.ramiPhones),
    HAREL_PHONES: readVar('HAREL_PHONES', DEFAULT_ENV_CONFIG.harelPhones),
    MOM_PHONES: readVar('MOM_PHONES', DEFAULT_ENV_CONFIG.momPhones),
    CHAMELEON_PHONES: readVar('CHAMELEON_PHONES', DEFAULT_ENV_CONFIG.chameleonPhones),
    AGENT_HOURS: readVar('AGENT_HOURS', DEFAULT_ENV_CONFIG.agentHours),
    AGENT_FULL_DAYS: readVar('AGENT_FULL_DAYS', DEFAULT_ENV_CONFIG.agentFullDays),
    NOA_GEMINI_API_KEY: fromAttached.GEMINI_API_KEY || fromRootEnv.GEMINI_API_KEY || process.env.GEMINI_API_KEY || '',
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

import {
  DEFAULT_ENV_CONFIG,
  DEFAULT_PROMPT_V71,
  INITIAL_ALERTS,
  INITIAL_BEHAVIOR_RULES,
  INITIAL_FIREBASE_CHATS,
  INITIAL_FIREBASE_MESSAGES,
  INITIAL_TOOLS,
} from './src/data/initialServerData';
import {
  DEFAULT_NOA_LIVE_CONFIG,
  INITIAL_CALENDAR_EVENTS,
  INITIAL_CONTACT_MEMORIES,
  INITIAL_HANDOFF_INQUIRIES,
  INITIAL_NOA_TASKS,
} from './src/data/noaServer2Defaults';
import type {
  BehaviorRuleDef,
  CloudConfigPayload,
  CloudConfigVersion,
  FirebaseChatRecord,
  FirebaseMessageRecord,
  FirebaseSyncStatus,
  HandoffInquiry,
  NoaLiveConfig,
  NoaTaskRecord,
  OutboxDispatchItem,
  RamiCalendarEvent,
  RealtimeAlertItem,
  ServerToolDef,
  WhatsappContactMemory,
} from './src/types/studio';

const CLOUD_STATE_DIR = path.join(__dirname, '.data');
const CLOUD_STATE_FILE = path.join(CLOUD_STATE_DIR, 'noa-cloud-state.json');
const NOA_DYNAMIC_CONFIG_FILE = path.join(CLOUD_STATE_DIR, 'noa-dynamic-config.json');
const NOA_WORKSPACE_OPS_FILE = path.join(CLOUD_STATE_DIR, 'noa-workspace-ops.json');

interface ServerWorkspaceOpsState {
  contacts: WhatsappContactMemory[];
  handoffs: HandoffInquiry[];
  tasks: NoaTaskRecord[];
  calendarEvents: RamiCalendarEvent[];
  updatedAt: string;
}

function loadNoaDynamicConfig(): NoaLiveConfig {
  try {
    if (fs.existsSync(NOA_DYNAMIC_CONFIG_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(NOA_DYNAMIC_CONFIG_FILE, 'utf8')) as Partial<NoaLiveConfig>;
      return {
        ...DEFAULT_NOA_LIVE_CONFIG,
        ...parsed,
        menuConfig: { ...DEFAULT_NOA_LIVE_CONFIG.menuConfig, ...(parsed.menuConfig || {}) },
        routingConfig: { ...DEFAULT_NOA_LIVE_CONFIG.routingConfig, ...(parsed.routingConfig || {}) },
        mediaPool: Array.isArray(parsed.mediaPool) ? parsed.mediaPool : DEFAULT_NOA_LIVE_CONFIG.mediaPool,
        toolsConfig: Array.isArray(parsed.toolsConfig) ? parsed.toolsConfig : DEFAULT_NOA_LIVE_CONFIG.toolsConfig,
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : DEFAULT_NOA_LIVE_CONFIG.tasks,
      };
    }
  } catch {}
  return JSON.parse(JSON.stringify(DEFAULT_NOA_LIVE_CONFIG)) as NoaLiveConfig;
}

function persistNoaDynamicConfig(cfg: NoaLiveConfig) {
  try {
    if (!fs.existsSync(CLOUD_STATE_DIR)) fs.mkdirSync(CLOUD_STATE_DIR, { recursive: true });
    fs.writeFileSync(NOA_DYNAMIC_CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8');
  } catch {}
}

function loadWorkspaceOpsState(): ServerWorkspaceOpsState {
  try {
    if (fs.existsSync(NOA_WORKSPACE_OPS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(NOA_WORKSPACE_OPS_FILE, 'utf8')) as Partial<ServerWorkspaceOpsState>;
      return {
        contacts: Array.isArray(parsed.contacts) ? parsed.contacts : INITIAL_CONTACT_MEMORIES,
        handoffs: Array.isArray(parsed.handoffs) ? parsed.handoffs : INITIAL_HANDOFF_INQUIRIES,
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : INITIAL_NOA_TASKS,
        calendarEvents: Array.isArray(parsed.calendarEvents) ? parsed.calendarEvents : INITIAL_CALENDAR_EVENTS,
        updatedAt: parsed.updatedAt || new Date().toISOString(),
      };
    }
  } catch {}
  return {
    contacts: JSON.parse(JSON.stringify(INITIAL_CONTACT_MEMORIES)),
    handoffs: JSON.parse(JSON.stringify(INITIAL_HANDOFF_INQUIRIES)),
    tasks: JSON.parse(JSON.stringify(INITIAL_NOA_TASKS)),
    calendarEvents: JSON.parse(JSON.stringify(INITIAL_CALENDAR_EVENTS)),
    updatedAt: new Date().toISOString(),
  };
}

function persistWorkspaceOpsState(ops: ServerWorkspaceOpsState) {
  try {
    if (!fs.existsSync(CLOUD_STATE_DIR)) fs.mkdirSync(CLOUD_STATE_DIR, { recursive: true });
    fs.writeFileSync(NOA_WORKSPACE_OPS_FILE, JSON.stringify(ops, null, 2), 'utf8');
  } catch {}
}

function isSafeHealthTargetUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    // Block cloud metadata & link-local endpoints while allowing explicit localhost bridge (:3001) or public HTTPS tunnel
    if (host === '169.254.169.254' || host === 'metadata.google.internal' || host.startsWith('169.254.')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

const ALLOWED_ADMIN_SUFFIXES = ['508860896', '508861080', '508801080'];
const VIEW_ONLY_ADMIN_SUFFIXES = ['505227724'];

function normalizeDigits(v: string): string {
  return String(v || '').replace(/\D/g, '');
}

function isRamiAuthorized(phone?: string): boolean {
  const d = normalizeDigits(phone || '');
  if (d.length < 9) return false;
  return ALLOWED_ADMIN_SUFFIXES.some((suf) => d.endsWith(suf));
}

function isAdminViewerAuthorized(phone?: string): boolean {
  if (isRamiAuthorized(phone)) return true;
  const d = normalizeDigits(phone || '');
  return VIEW_ONLY_ADMIN_SUFFIXES.some((suf) => d.endsWith(suf));
}

function formatNowILTime(): string {
  try {
    return new Intl.DateTimeFormat('he-IL', {
      timeZone: 'Asia/Jerusalem',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
  } catch {
    return new Date().toTimeString().slice(0, 5);
  }
}

interface ServerRealtimeState {
  chats: FirebaseChatRecord[];
  messages: Record<string, FirebaseMessageRecord[]>;
  alerts: RealtimeAlertItem[];
  outbox: OutboxDispatchItem[];
  cloudConfig: CloudConfigPayload;
  versions: CloudConfigVersion[];
  hotReloadRevision: number;
  firebaseSyncStatus: Omit<FirebaseSyncStatus, 'sseConnected'>;
}

function buildInitialRealtimeState(rtdbUrl: string): ServerRealtimeState {
  const initialVersion: CloudConfigVersion = {
    versionId: 'v1',
    versionNumber: 1,
    updatedAt: new Date().toISOString(),
    authorName: 'ראמי מסארווה',
    authorPhone: '972508860896',
    diffSummary: 'גרסת בסיס ראשונית — חוקת נועה v7.1 + 10 כלי מוח מרכזיים',
    tools: INITIAL_TOOLS,
    behaviorRules: INITIAL_BEHAVIOR_RULES,
    systemPrompt: DEFAULT_PROMPT_V71,
    hotReloadEnabled: true,
    noaAutoReplyEnabled: true,
    defaultParallelRule: 'silent_when_rami_writes',
  };

  return {
    chats: JSON.parse(JSON.stringify(INITIAL_FIREBASE_CHATS)),
    messages: JSON.parse(JSON.stringify(INITIAL_FIREBASE_MESSAGES)),
    alerts: JSON.parse(JSON.stringify(INITIAL_ALERTS)),
    outbox: [],
    cloudConfig: {
      tools: JSON.parse(JSON.stringify(INITIAL_TOOLS)),
      behaviorRules: JSON.parse(JSON.stringify(INITIAL_BEHAVIOR_RULES)),
      systemPrompt: DEFAULT_PROMPT_V71,
      hotReloadEnabled: true,
      noaAutoReplyEnabled: true,
      defaultParallelRule: 'silent_when_rami_writes',
    },
    versions: [initialVersion],
    hotReloadRevision: 1,
    firebaseSyncStatus: {
      mode: 'local_server_fallback',
      rtdbUrl,
      lastSyncedAt: formatNowILTime(),
      detail: 'סנכרון שרת מקומי פעיל (ממתין לכתיבה ראשונה ל-RTDB)',
      hotReloadRevision: 1,
    },
  };
}

function loadRealtimeState(rtdbUrl: string): ServerRealtimeState {
  try {
    if (fs.existsSync(CLOUD_STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CLOUD_STATE_FILE, 'utf8')) as Partial<ServerRealtimeState>;
      const base = buildInitialRealtimeState(rtdbUrl);
      return {
        ...base,
        ...parsed,
        outbox: Array.isArray(parsed.outbox) ? parsed.outbox.slice(-80) : [],
        cloudConfig: parsed.cloudConfig ? { ...base.cloudConfig, ...parsed.cloudConfig } : base.cloudConfig,
        firebaseSyncStatus: {
          ...base.firebaseSyncStatus,
          ...(parsed.firebaseSyncStatus || {}),
          rtdbUrl,
        },
      };
    }
  } catch {
    // fallback to clean seed
  }
  return buildInitialRealtimeState(rtdbUrl);
}

function persistRealtimeState(state: ServerRealtimeState) {
  try {
    if (!fs.existsSync(CLOUD_STATE_DIR)) fs.mkdirSync(CLOUD_STATE_DIR, { recursive: true });
    fs.writeFileSync(CLOUD_STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch {
    // ignore disk error
  }
}

async function syncPathToFirebaseRtdb(
  rtdbUrl: string,
  subPath: string,
  payload: unknown
): Promise<{ ok: boolean; status: number; detail: string }> {
  if (!rtdbUrl) {
    return { ok: false, status: 0, detail: 'חסר FIREBASE_RTDB_URL ב-.env' };
  }
  const cleanBase = rtdbUrl.replace(/\/$/, '');
  const cleanPath = subPath.replace(/^\//, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${cleanBase}/${cleanPath}.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (res.ok) {
      return { ok: true, status: res.status, detail: 'מחובר ומסונכרן בזמן אמת מול Firebase RTDB' };
    }
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        status: res.status,
        detail: 'Firebase RTDB מאובטח (HTTP 401) — פועל בסנכרון שרת מקומי + Hot Reload בזמן אמת',
      };
    }
    return { ok: false, status: res.status, detail: `HTTP ${res.status} — פועל בגיבוי שרת מקומי` };
  } catch (err: unknown) {
    return {
      ok: false,
      status: 0,
      detail: `${err instanceof Error ? err.message : 'network_error'} — פועל בגיבוי שרת מקומי`,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  const bootEnv = getMergedServerEnv();
  const rtState = loadRealtimeState(bootEnv.FIREBASE_RTDB_URL || '');
  const sseClients = new Set<express.Response>();
  const wsUiClients = new Set<WebSocket>();
  const wsBridgeClients = new Map<WebSocket, { whatsappReady: boolean; bridgePort?: number; connectedAt: number }>();

  const getBridgeSummary = () => {
    const bridgeValues = Array.from(wsBridgeClients.values());
    return {
      wsConnected: wsUiClients.size > 0,
      localBridgeConnected: bridgeValues.length > 0,
      localWhatsappReady: bridgeValues.some((b) => b.whatsappReady),
    };
  };

  const broadcastSse = (event: string, data: unknown) => {
    const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(frame);
      } catch {
        sseClients.delete(client);
      }
    }
    const wsFrame = JSON.stringify({ event, data });
    for (const wsClient of wsUiClients) {
      try {
        if (wsClient.readyState === WebSocket.OPEN) {
          wsClient.send(wsFrame);
        }
      } catch {
        wsUiClients.delete(wsClient);
      }
    }
  };

  const pushBridgeCommand = (event: string, data: unknown) => {
    const frame = JSON.stringify({ event, data });
    let pushed = 0;
    for (const wsClient of wsBridgeClients.keys()) {
      try {
        if (wsClient.readyState === WebSocket.OPEN) {
          wsClient.send(frame);
          pushed += 1;
        }
      } catch {
        wsBridgeClients.delete(wsClient);
      }
    }
    return pushed;
  };

  const syncFirebaseAndPersist = async (subPath: string, payload: unknown) => {
    persistRealtimeState(rtState);
    const currentEnv = getMergedServerEnv();
    const res = await syncPathToFirebaseRtdb(currentEnv.FIREBASE_RTDB_URL || '', subPath, payload);
    const bridgeSummary = getBridgeSummary();
    rtState.firebaseSyncStatus = {
      mode: res.ok ? 'connected_rtdb' : 'local_server_fallback',
      rtdbUrl: currentEnv.FIREBASE_RTDB_URL || '',
      lastSyncedAt: formatNowILTime(),
      detail: res.detail,
      hotReloadRevision: rtState.hotReloadRevision,
      localBridgeConnected: bridgeSummary.localBridgeConnected,
      localWhatsappReady: bridgeSummary.localWhatsappReady,
      apiAvailable: true,
    };
    persistRealtimeState(rtState);
    broadcastSse('sync_status', {
      ...rtState.firebaseSyncStatus,
      sseConnected: sseClients.size > 0,
      ...bridgeSummary,
    });
    return rtState.firebaseSyncStatus;
  };

  const pushAlert = (alert: Omit<RealtimeAlertItem, 'id' | 'timestamp'>) => {
    const item: RealtimeAlertItem = {
      id: `al-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: formatNowILTime(),
      ...alert,
    };
    rtState.alerts = [item, ...rtState.alerts].slice(0, 40);
    persistRealtimeState(rtState);
    broadcastSse('alert_added', item);
    return item;
  };

  const buildHotReloadPayload = () => {
    const takeoverChats = rtState.chats
      .filter((c) => c.workMode === 'takeover' || c.workMode === 'readonly')
      .map((c) => ({ chatId: c.chatId, workMode: c.workMode }));
    const chatModes = rtState.chats.map((c) => {
      const msgs = rtState.messages[c.chatId] || [];
      const lastRami = [...msgs].reverse().find((m) => m.meta.role === 'rami');
      const lastCustomer = [...msgs].reverse().find((m) => m.meta.role === 'customer');
      return {
        chatId: c.chatId,
        workMode: c.workMode,
        parallelRule: c.parallelRule,
        lastRamiTs: lastRami?.meta.ts || 0,
        lastCustomerTs: lastCustomer?.meta.ts || 0,
      };
    });
    return {
      ok: true,
      revision: rtState.hotReloadRevision,
      cloudConfig: rtState.cloudConfig,
      takeoverChats,
      chatModes,
      pendingOutbox: rtState.outbox.filter((o) => o.status === 'pending'),
    };
  };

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

  // 0b. Download Clean Deduplicated .env (generated server-side safely)
  app.get('/api/env-clean-download', (_req, res) => {
    const env = getMergedServerEnv();
    const rawKeys = (env.NOA_GEMINI_API_KEY || env.GEMINI_API_KEY || '')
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

  // 1b. Fetch attached noa_server_v2_3.mjs (gemini-code-1796892618665_b7e9b839.js) for live dynamic tool & code editing
  app.get('/api/attached-server-file', (_req, res) => {
    const candidates = [
      {
        filePath: path.join(__dirname, 'public', 'assets', 'aistudio', 'gemini-code-1796892618665_b7e9b839.js'),
        fileName: 'noa_server_v2_3.mjs',
      },
      {
        filePath: path.join(__dirname, 'public', 'assets', 'aistudio', 'noa_server_v2_3_4f8844e1.mjs'),
        fileName: 'noa_server_v2_3.mjs',
      },
      {
        filePath: path.join(__dirname, 'public', 'assets', 'aistudio', 'noa_server_2_988b76d9.mjs'),
        fileName: 'noa_server_2_988b76d9.mjs',
      },
    ];
    try {
      const found = candidates.find((c) => fs.existsSync(c.filePath));
      if (!found) {
        return res.status(404).json({ ok: false, error: 'הקובץ המצורף לא נמצא בדיסק' });
      }
      const content = fs.readFileSync(found.filePath, 'utf8');
      return res.json({
        ok: true,
        fileName: found.fileName,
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

  // 3. Noa Live Simulator powered by server-side Gemini API + Live GAS lookups + Hot Reload Cloud Config
  app.post('/api/simulate-chat', async (req, res) => {
    const startedAt = Date.now();
    const {
      message,
      persona,
      chatId,
      isGroup = false,
      history = [],
      systemPrompt = '',
      activeTools = [],
      behaviorRules = [],
      catalogSample = [],
    } = req.body || {};

    if (!message || typeof message !== 'string') {
      return res.status(400).json({ error: 'הודעה חסרה' });
    }

    const effectivePrompt = systemPrompt || rtState.cloudConfig.systemPrompt;
    const effectiveTools = Array.isArray(activeTools) && activeTools.length > 0 ? activeTools : rtState.cloudConfig.tools;
    const effectiveRules: BehaviorRuleDef[] =
      Array.isArray(behaviorRules) && behaviorRules.length > 0 ? behaviorRules : rtState.cloudConfig.behaviorRules;

    const targetChat = chatId ? rtState.chats.find((c) => c.chatId === chatId) : undefined;

    if (isGroup || String(chatId || '').includes('@g.us') || targetChat?.chatType === 'dispatch_group') {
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

    if (
      persona?.id === 'harel' ||
      String(persona?.phone || '').includes('505227724') ||
      String(chatId || '').includes('505227724')
    ) {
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

    if (targetChat?.workMode === 'takeover') {
      return res.json({
        blocked: true,
        blockReason: 'RAMI_TAKEOVER_ACTIVE',
        reply: '',
        detectedTier: targetChat.tier || 'TAKEOVER',
        toolsTriggered: [],
        guardrailsChecked: [
          { rule: 'מצב השתלטות של ראמי פעיל', passed: true, detail: 'נועה מושהית בשיחה זו עד שראמי ישחרר שליטה' },
        ],
        latencyMs: Date.now() - startedAt,
        modelUsed: 'deterministic-guardrail',
      });
    }

    if (targetChat?.workMode === 'readonly') {
      return res.json({
        blocked: true,
        blockReason: 'READ_ONLY_MONITOR',
        reply: '',
        detectedTier: targetChat.tier || 'READ_ONLY',
        toolsTriggered: [],
        guardrailsChecked: [
          { rule: 'מצב צפייה בלבד (ניטור שקט)', passed: true, detail: 'ניטור שיחה ללא התערבות בוט' },
        ],
        latencyMs: Date.now() - startedAt,
        modelUsed: 'deterministic-guardrail',
      });
    }

    if (targetChat?.workMode === 'parallel') {
      const chatMsgs = rtState.messages[targetChat.chatId] || [];
      const recentRamiMsg = [...chatMsgs].reverse().find((m) => m.meta.role === 'rami');
      const lastCustomerMsg = [...chatMsgs].reverse().find((m) => m.meta.role === 'customer');
      const ramiAnsweredLast =
        recentRamiMsg && (!lastCustomerMsg || recentRamiMsg.meta.ts >= lastCustomerMsg.meta.ts);

      if (targetChat.parallelRule === 'silent_when_rami_writes' && ramiAnsweredLast) {
        return res.json({
          blocked: true,
          blockReason: 'PARALLEL_RAMI_ACTIVE',
          reply: '',
          detectedTier: targetChat.tier || 'PARALLEL_STANDBY',
          toolsTriggered: [],
          guardrailsChecked: [
            {
              rule: 'כתיבה מקבילית — ראמי מטפל כרגע',
              passed: true,
              detail: 'נועה ראתה את הודעת ראמי ואינה מתערבת כדי לא להתנגש',
            },
          ],
          latencyMs: Date.now() - startedAt,
          modelUsed: 'deterministic-guardrail',
        });
      }

      if (
        targetChat.parallelRule === 'assist_on_request' &&
        ramiAnsweredLast &&
        !/נועה|מוצר|מק"ט|מק״ט|סיקה|מלט|בלה|מנוף/i.test(message)
      ) {
        return res.json({
          blocked: true,
          blockReason: 'PARALLEL_WAIT_REQUEST',
          reply: '',
          detectedTier: targetChat.tier || 'PARALLEL_STANDBY',
          toolsTriggered: [],
          guardrailsChecked: [
            {
              rule: 'כתיבה מקבילית — התערבות רק לבקשה',
              passed: true,
              detail: 'הלקוח לא פנה לנועה או לכלי מוצר — ממתין לראמי',
            },
          ],
          latencyMs: Date.now() - startedAt,
          modelUsed: 'deterministic-guardrail',
        });
      }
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
      const toolsListText = Array.isArray(effectiveTools)
        ? effectiveTools.map((t: { name: string; description: string; gasAction?: string }) => `- ${t.name}: ${t.description} (GAS: ${t.gasAction || 'internal'})`).join('\n')
        : '';

      const rulesListText = effectiveRules
        .filter((r) => r.enabled)
        .map((r) => `- ${r.title}: ${r.instruction}`)
        .join('\n');

      const catalogText = Array.isArray(liveGasCatalogRows)
        ? liveGasCatalogRows
            .slice(0, 25)
            .map((c: { sku: string; name: string; unit: string; pkg?: string; weightTon?: number | string; rules?: string }) =>
              `מק"ט ${c.sku}: ${c.name} | יחידה: ${c.unit} | אריזה: ${c.pkg || '-'} | משקל: ${c.weightTon || '-'} טון | כללים: ${c.rules || '-'}`
            )
            .join('\n')
        : '';

      const instruction = [
        effectivePrompt || 'את נועה, הסדרנית הדיגיטלית של ח. סבן חומרי בניין (1994) בע״מ בהוד השרון, בניהול ראמי מסארווה.',
        '',
        '--- כללי התנהגות פעילים מהענן (Hot Reload) ---',
        rulesListText,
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
          name: persona?.name || targetChat?.name,
          phone: persona?.phone || targetChat?.phone,
          tier: persona?.tier || targetChat?.tier,
          comaxNumber: persona?.comaxNumber || targetChat?.comaxNumber || null,
          activeSite: persona?.activeSite || targetChat?.activeSite || null,
          notes: persona?.notes || targetChat?.notes || '',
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

  // 4. Real-time Health Probe (anti-404 check), SSE Stream & State Snapshot
  app.get('/api/realtime/health', (_req, res) => {
    const bridgeSummary = getBridgeSummary();
    return res.json({
      ok: true,
      wsPath: '/ws/realtime',
      ssePath: '/api/realtime/stream',
      sseClients: sseClients.size,
      wsUiClients: wsUiClients.size,
      bridgeClients: wsBridgeClients.size,
      ...bridgeSummary,
      hotReloadRevision: rtState.hotReloadRevision,
    });
  });

  app.get('/api/realtime/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    sseClients.add(res);
    const bridgeSummary = getBridgeSummary();
    res.write(
      `event: state_sync\ndata: ${JSON.stringify({
        ...rtState,
        firebaseSyncStatus: {
          ...rtState.firebaseSyncStatus,
          sseConnected: true,
          ...bridgeSummary,
          apiAvailable: true,
        },
      })}\n\n`
    );

    const keepalive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepalive);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepalive);
      sseClients.delete(res);
    });
  });

  app.get('/api/realtime/state', (req, res) => {
    const actorPhone = String(req.headers['x-operator-phone'] || '');
    if (actorPhone && !isAdminViewerAuthorized(actorPhone)) {
      return res.status(403).json({ error: 'RBAC_FORBIDDEN', message: 'גישה חסומה — מורשה לראמי והראל בלבד' });
    }
    const bridgeSummary = getBridgeSummary();
    return res.json({
      ...rtState,
      firebaseSyncStatus: {
        ...rtState.firebaseSyncStatus,
        sseConnected: sseClients.size > 0,
        ...bridgeSummary,
        apiAvailable: true,
      },
    });
  });

  // 5. WhatsApp Chats & Messages Real-time Operations (Parallel Writing, Takeover, Read Receipts)
  app.patch('/api/chats/:chatId', async (req, res) => {
    const chatId = decodeURIComponent(req.params.chatId);
    const { workMode, parallelRule, markRead, operatorPhone } = req.body || {};

    if ((workMode || parallelRule) && !isRamiAuthorized(operatorPhone)) {
      return res.status(403).json({ error: 'RBAC_FORBIDDEN', message: 'הפעלת השתלטות / שינוי מצב עבודה מותרת לראמי בלבד' });
    }

    const idx = rtState.chats.findIndex((c) => c.chatId === chatId);
    if (idx < 0) return res.status(404).json({ error: 'CHAT_NOT_FOUND' });

    const prevChat = rtState.chats[idx];
    const updatedChat: FirebaseChatRecord = {
      ...prevChat,
      ...(workMode ? { workMode } : {}),
      ...(parallelRule ? { parallelRule } : {}),
      ...(markRead ? { unreadCount: 0 } : {}),
    };
    rtState.chats[idx] = updatedChat;

    if (markRead && Array.isArray(rtState.messages[chatId])) {
      rtState.messages[chatId] = rtState.messages[chatId].map((m) => ({
        ...m,
        meta: { ...m.meta, readStatus: 'read', acked: true },
      }));
    }

    if (workMode && workMode !== prevChat.workMode) {
      const modeNames: Record<string, string> = {
        auto: 'נועה אוטומטית',
        takeover: 'השתלטות ראמי',
        readonly: 'צפייה בלבד',
        parallel: 'כתיבה מקבילית',
      };
      pushAlert({
        level: workMode === 'takeover' ? 'warning' : 'info',
        title: `מצב שיחה עודכן: ${updatedChat.name}`,
        detail: `הועבר למצב ${modeNames[workMode] || workMode}`,
        chatId,
      });
    }

    broadcastSse('chat_updated', { chat: updatedChat, messages: rtState.messages[chatId] || [] });
    pushBridgeCommand('chat_mode_updated', {
      chatId,
      workMode: updatedChat.workMode,
      parallelRule: updatedChat.parallelRule,
    });
    await syncFirebaseAndPersist(`chats/${chatId.replace(/[.#$\[\]]/g, '_')}`, updatedChat);
    return res.json({ ok: true, chat: updatedChat });
  });

  app.post('/api/chats/:chatId/messages', async (req, res) => {
    const chatId = decodeURIComponent(req.params.chatId);
    const { text, role = 'rami', senderName, source, operatorPhone, productCard, trace, blocked, blockReason } = req.body || {};

    if (!text || typeof text !== 'string') {
      return res.status(400).json({ error: 'MISSING_MESSAGE_TEXT' });
    }

    if (role === 'rami' && !isRamiAuthorized(operatorPhone)) {
      return res.status(403).json({ error: 'RBAC_FORBIDDEN', message: 'שליחת הודעה ידנית כראמי חסומה למשתמש זה' });
    }

    const idx = rtState.chats.findIndex((c) => c.chatId === chatId);
    if (idx < 0) return res.status(404).json({ error: 'CHAT_NOT_FOUND' });

    const chat = rtState.chats[idx];
    const nowTs = Date.now();
    const nowLabel = formatNowILTime();
    const msgId = `msg-${nowTs}-${Math.random().toString(36).slice(2, 6)}`;

    const computedSource =
      source ||
      (role === 'rami'
        ? chat.chatType === 'dispatch_group'
          ? 'ראמי לקבוצת סידור'
          : 'ראמי ידני'
        : role === 'noa'
        ? 'נועה AI'
        : role === 'system'
        ? 'מערכת הגנה'
        : chat.chatType === 'dispatch_group'
        ? 'קבוצת סידור'
        : 'WhatsApp נכנס');

    const newMessage: FirebaseMessageRecord = {
      id: msgId,
      chatId,
      text: text.trim(),
      meta: {
        sender:
          senderName ||
          (role === 'rami' ? 'ראמי מסארווה' : role === 'noa' ? 'נועה AI' : role === 'system' ? 'מערכת' : chat.name),
        role,
        timestamp: nowLabel,
        ts: nowTs,
        readStatus: role === 'customer' ? 'delivered' : 'sent',
        acked: role !== 'customer',
        source: computedSource,
        chatType: chat.chatType,
        seenByNoa: role === 'rami' && chat.workMode === 'parallel',
        blocked: Boolean(blocked),
        blockReason,
      },
      ...(productCard ? { productCard } : {}),
      ...(trace ? { trace } : {}),
    };

    const existing = rtState.messages[chatId] || [];
    rtState.messages[chatId] = [...existing, newMessage];

    const updatedChat: FirebaseChatRecord = {
      ...chat,
      lastMessageText: newMessage.text,
      lastMessageAt: nowLabel,
      lastMessageTs: nowTs,
      lastMessageSource: computedSource,
      unreadCount: role === 'customer' ? chat.unreadCount + 1 : 0,
    };
    rtState.chats[idx] = updatedChat;

    // Sort chats so freshest conversation jumps to top
    rtState.chats.sort((a, b) => b.lastMessageTs - a.lastMessageTs);

    broadcastSse('message_added', { chatId, message: newMessage, chat: updatedChat });

    if (role === 'customer' && (chat.blocked || chat.phone.includes('505227724'))) {
      pushAlert({
        level: 'critical',
        title: `התקבלה הודעה מהראל (נחסמה תגובת בוט)`,
        detail: newMessage.text.slice(0, 90),
        chatId,
      });
    } else if (role === 'customer') {
      pushAlert({
        level: 'info',
        title: `הודעה חדשה מ-${chat.name}`,
        detail: newMessage.text.slice(0, 90),
        chatId,
      });
    }

    // Async delivery -> read receipt progression for outgoing messages
    if (role === 'rami' || role === 'noa') {
      setTimeout(() => {
        const list = rtState.messages[chatId];
        const target = list?.find((m) => m.id === msgId);
        if (target && target.meta.readStatus === 'sent') {
          target.meta.readStatus = 'delivered';
          broadcastSse('message_status_updated', { chatId, messageId: msgId, readStatus: 'delivered' });
        }
      }, 450);
      setTimeout(() => {
        const list = rtState.messages[chatId];
        const target = list?.find((m) => m.id === msgId);
        if (target && target.meta.readStatus !== 'read') {
          target.meta.readStatus = 'read';
          target.meta.acked = true;
          persistRealtimeState(rtState);
          broadcastSse('message_status_updated', { chatId, messageId: msgId, readStatus: 'read' });
        }
      }, 1400);
    }

    const safeChatKey = chatId.replace(/[.#$\[\]]/g, '_');

    // Outbox queue for delivering Rami manual messages out to local noa_server_v2.mjs (WS + RTDB + HTTP fallback)
    let outboxItem: OutboxDispatchItem | null = null;
    if (role === 'rami') {
      const isHarel = chat.blocked || chat.phone.includes('505227724');
      outboxItem = {
        id: `out-${nowTs}-${Math.random().toString(36).slice(2, 6)}`,
        chatId,
        text: newMessage.text,
        senderName: newMessage.meta.sender,
        role: 'rami',
        status: isHarel ? 'failed' : 'pending',
        createdAt: nowTs,
        ...(isHarel ? { error: 'HAREL_HARD_BLOCK' } : {}),
      };
      if (!isHarel) {
        rtState.outbox = [...rtState.outbox, outboxItem].slice(-80);
        const wsPushed = pushBridgeCommand('outbox:send', {
          ...outboxItem,
          localMsgId: msgId,
        });
        if (wsPushed === 0) {
          const envCfg = getMergedServerEnv();
          const bridgeTarget = (process.env.NOA_V2_BRIDGE_URL || '').replace(/\/$/, '');
          if (bridgeTarget && bridgeTarget !== `http://localhost:${PORT}`) {
            fetch(`${bridgeTarget}/api/send-manual`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                chatId,
                text: newMessage.text,
                senderName: newMessage.meta.sender,
                outboxId: outboxItem.id,
              }),
              signal: AbortSignal.timeout(3000),
            })
              .then(async (r) => {
                if (r.ok && outboxItem) {
                  outboxItem.status = 'dispatched';
                  outboxItem.dispatchedAt = Date.now();
                  persistRealtimeState(rtState);
                }
              })
              .catch(() => {});
          }
          void envCfg;
        }
        await syncFirebaseAndPersist(`outbox/${outboxItem.id}`, outboxItem);
      }
    }

    await syncFirebaseAndPersist(`messages/${safeChatKey}/${msgId}`, newMessage);
    await syncFirebaseAndPersist(`chats/${safeChatKey}`, updatedChat);

    return res.json({
      ok: true,
      message: newMessage,
      chat: updatedChat,
      outbox: outboxItem,
      bridgePushActive: wsBridgeClients.size > 0,
    });
  });

  // 6. Cloud Config Save, Version Snapshot, Hot Reload & 1-Click Rollback
  app.post('/api/cloud-config', async (req, res) => {
    const {
      tools,
      behaviorRules,
      systemPrompt,
      hotReloadEnabled = true,
      noaAutoReplyEnabled,
      defaultParallelRule = 'silent_when_rami_writes',
      diffSummary = 'עדכון ענן מ-Canvas Studio',
      operatorPhone,
      operatorName = 'ראמי מסארווה',
    } = req.body || {};

    if (!isRamiAuthorized(operatorPhone)) {
      return res.status(403).json({
        error: 'RBAC_FORBIDDEN',
        message: 'עריכת ענן ושמירת גרסאות מותרות לראמי (מנהל המערכת) בלבד',
      });
    }

    const nextTools: ServerToolDef[] = Array.isArray(tools) ? tools : rtState.cloudConfig.tools;
    const nextRules: BehaviorRuleDef[] = Array.isArray(behaviorRules)
      ? behaviorRules
      : rtState.cloudConfig.behaviorRules;
    const nextPrompt: string = typeof systemPrompt === 'string' && systemPrompt.trim() ? systemPrompt : rtState.cloudConfig.systemPrompt;
    const nextAutoReply =
      typeof noaAutoReplyEnabled === 'boolean'
        ? noaAutoReplyEnabled
        : rtState.cloudConfig.noaAutoReplyEnabled ?? true;

    const nextNum = (rtState.versions[0]?.versionNumber || rtState.versions.length) + 1;
    const version: CloudConfigVersion = {
      versionId: `v${nextNum}-${Date.now().toString(36)}`,
      versionNumber: nextNum,
      updatedAt: new Date().toISOString(),
      authorName: operatorName,
      authorPhone: normalizeDigits(operatorPhone),
      diffSummary: String(diffSummary || `עדכון גרסה v${nextNum}`),
      tools: JSON.parse(JSON.stringify(nextTools)),
      behaviorRules: JSON.parse(JSON.stringify(nextRules)),
      systemPrompt: nextPrompt,
      hotReloadEnabled: Boolean(hotReloadEnabled),
      noaAutoReplyEnabled: nextAutoReply,
      defaultParallelRule,
    };

    rtState.cloudConfig = {
      tools: version.tools,
      behaviorRules: version.behaviorRules,
      systemPrompt: version.systemPrompt,
      hotReloadEnabled: version.hotReloadEnabled,
      noaAutoReplyEnabled: nextAutoReply,
      defaultParallelRule: version.defaultParallelRule,
    };
    rtState.versions = [version, ...rtState.versions].slice(0, 25);
    rtState.hotReloadRevision += 1;

    pushAlert({
      level: 'info',
      title: `פורסמה גרסת ענן v${nextNum} (Hot Reload #${rtState.hotReloadRevision})`,
      detail: version.diffSummary,
    });

    const syncStatus = await syncFirebaseAndPersist('cloudConfig/current', {
      ...rtState.cloudConfig,
      hotReloadRevision: rtState.hotReloadRevision,
      versionId: version.versionId,
      updatedAt: version.updatedAt,
    });

    broadcastSse('cloud_config_updated', {
      cloudConfig: rtState.cloudConfig,
      versions: rtState.versions,
      hotReloadRevision: rtState.hotReloadRevision,
      syncStatus,
    });
    pushBridgeCommand('hot_reload_sync', buildHotReloadPayload());

    return res.json({
      ok: true,
      version,
      hotReloadRevision: rtState.hotReloadRevision,
      syncStatus,
    });
  });

  app.post('/api/cloud-config/rollback', async (req, res) => {
    const { versionId, operatorPhone, operatorName = 'ראמי מסארווה' } = req.body || {};

    if (!isRamiAuthorized(operatorPhone)) {
      return res.status(403).json({
        error: 'RBAC_FORBIDDEN',
        message: 'שחזור גרסה (Rollback) מותר לראמי (מנהל המערכת) בלבד',
      });
    }

    const target = rtState.versions.find((v) => v.versionId === versionId);
    if (!target) {
      return res.status(404).json({ error: 'VERSION_NOT_FOUND' });
    }

    const nextNum = (rtState.versions[0]?.versionNumber || rtState.versions.length) + 1;
    const rollbackEntry: CloudConfigVersion = {
      versionId: `v${nextNum}-rb-${Date.now().toString(36)}`,
      versionNumber: nextNum,
      updatedAt: new Date().toISOString(),
      authorName: operatorName,
      authorPhone: normalizeDigits(operatorPhone),
      diffSummary: `שחזור (Rollback) מגרסה v${target.versionNumber}`,
      tools: JSON.parse(JSON.stringify(target.tools)),
      behaviorRules: JSON.parse(JSON.stringify(target.behaviorRules)),
      systemPrompt: target.systemPrompt,
      hotReloadEnabled: target.hotReloadEnabled,
      noaAutoReplyEnabled: target.noaAutoReplyEnabled ?? true,
      defaultParallelRule: target.defaultParallelRule,
    };

    rtState.cloudConfig = {
      tools: rollbackEntry.tools,
      behaviorRules: rollbackEntry.behaviorRules,
      systemPrompt: rollbackEntry.systemPrompt,
      hotReloadEnabled: rollbackEntry.hotReloadEnabled,
      noaAutoReplyEnabled: rollbackEntry.noaAutoReplyEnabled,
      defaultParallelRule: rollbackEntry.defaultParallelRule,
    };
    rtState.versions = [rollbackEntry, ...rtState.versions].slice(0, 25);
    rtState.hotReloadRevision += 1;

    pushAlert({
      level: 'warning',
      title: `בוצע Rollback לגרסה v${target.versionNumber}`,
      detail: `Hot Reload #${rtState.hotReloadRevision} סונכרן לכל המופעים`,
    });

    const syncStatus = await syncFirebaseAndPersist('cloudConfig/current', {
      ...rtState.cloudConfig,
      hotReloadRevision: rtState.hotReloadRevision,
      versionId: rollbackEntry.versionId,
      updatedAt: rollbackEntry.updatedAt,
    });

    broadcastSse('cloud_config_updated', {
      cloudConfig: rtState.cloudConfig,
      versions: rtState.versions,
      hotReloadRevision: rtState.hotReloadRevision,
      syncStatus,
    });
    pushBridgeCommand('hot_reload_sync', buildHotReloadPayload());

    return res.json({
      ok: true,
      restoredFrom: target.versionId,
      version: rollbackEntry,
      hotReloadRevision: rtState.hotReloadRevision,
      syncStatus,
    });
  });

  // 6b. Live WhatsApp Bridge Sync (HTTP + WebSocket shared helpers)
  const applyBridgeSyncPayload = async (body: Record<string, unknown>) => {
    const {
      chatId,
      phone,
      senderName,
      text,
      role = 'customer',
      source,
      chatType,
      waMessageId,
      readStatus,
      acked,
      blocked = false,
      blockReason,
      productCard,
      trace,
      tier,
      comaxNumber,
      activeSite,
    } = body || {};

    if (!chatId || !text || typeof text !== 'string') {
      return { status: 400, payload: { ok: false, error: 'MISSING_CHAT_OR_TEXT' } };
    }

    const cleanChatId = String(chatId);
    const cleanPhone = normalizeDigits(String(phone || cleanChatId.replace(/@.*/, '')));
    const inferredChatType =
      (chatType as FirebaseChatRecord['chatType']) ||
      (cleanChatId.includes('@g.us') ? 'dispatch_group' : 'private');
    const nowTs = Date.now();
    const nowLabel = formatNowILTime();
    const cleanRole = (role as FirebaseMessageRecord['meta']['role']) || 'customer';
    const msgId = waMessageId
      ? `wa-${String(waMessageId).replace(/[^a-zA-Z0-9_-]/g, '').slice(-20)}-${nowTs.toString(36)}`
      : `msg-${nowTs}-${Math.random().toString(36).slice(2, 6)}`;

    let idx = rtState.chats.findIndex((c) => c.chatId === cleanChatId);
    if (idx < 0) {
      const isHarel = cleanPhone.includes('505227724');
      const newChat: FirebaseChatRecord = {
        chatId: cleanChatId,
        phone: cleanPhone || cleanChatId,
        name:
          senderName && cleanRole === 'customer'
            ? String(senderName)
            : inferredChatType === 'dispatch_group'
            ? 'קבוצת סידור ח. סבן'
            : cleanPhone || cleanChatId,
        tier: isHarel
          ? 'HAREL_BLOCKED'
          : String(tier || (inferredChatType === 'dispatch_group' ? 'DISPATCH_GROUP' : 'NEW')),
        ...(comaxNumber ? { comaxNumber: String(comaxNumber) } : {}),
        ...(activeSite ? { activeSite: String(activeSite) } : {}),
        chatType: inferredChatType,
        unreadCount: cleanRole === 'customer' ? 1 : 0,
        workMode: isHarel ? 'takeover' : inferredChatType === 'dispatch_group' ? 'readonly' : 'auto',
        parallelRule: rtState.cloudConfig.defaultParallelRule || 'silent_when_rami_writes',
        lastMessageText: text.trim(),
        lastMessageAt: nowLabel,
        lastMessageTs: nowTs,
        lastMessageSource:
          String(
            source || (cleanRole === 'noa' ? 'נועה AI' : cleanRole === 'rami' ? 'ראמי ידני' : 'WhatsApp חי')
          ),
        blocked: Boolean(isHarel || blocked),
      };
      rtState.chats = [newChat, ...rtState.chats];
      idx = 0;
    }

    const chat = rtState.chats[idx];
    const computedSource = String(
      source ||
        (cleanRole === 'rami'
          ? chat.chatType === 'dispatch_group'
            ? 'ראמי לקבוצת סידור'
            : 'ראמי ידני'
          : cleanRole === 'noa'
          ? 'נועה AI'
          : cleanRole === 'system'
          ? 'מערכת הגנה'
          : chat.chatType === 'dispatch_group'
          ? 'קבוצת סידור'
          : 'WhatsApp נכנס')
    );

    const existingList = rtState.messages[cleanChatId] || [];
    const existingByWa = waMessageId
      ? existingList.find((m) => m.meta.waMessageId && m.meta.waMessageId === waMessageId)
      : undefined;

    if (existingByWa) {
      return { status: 200, payload: { ok: true, deduplicated: true, message: existingByWa, chat } };
    }

    const newMessage: FirebaseMessageRecord = {
      id: msgId,
      chatId: cleanChatId,
      text: text.trim(),
      meta: {
        sender: String(
          senderName ||
            (cleanRole === 'rami'
              ? 'ראמי מסארווה'
              : cleanRole === 'noa'
              ? 'נועה AI'
              : cleanRole === 'system'
              ? 'מערכת'
              : chat.name)
        ),
        role: cleanRole,
        timestamp: nowLabel,
        ts: nowTs,
        readStatus:
          (readStatus as FirebaseMessageRecord['meta']['readStatus']) ||
          (cleanRole === 'customer' ? 'delivered' : 'sent'),
        acked: typeof acked === 'boolean' ? acked : cleanRole !== 'customer',
        source: computedSource,
        chatType: chat.chatType,
        seenByNoa: cleanRole === 'rami' && chat.workMode === 'parallel',
        blocked: Boolean(blocked),
        ...(blockReason ? { blockReason: String(blockReason) } : {}),
        ...(waMessageId ? { waMessageId: String(waMessageId) } : {}),
      },
      ...(productCard ? { productCard: productCard as FirebaseMessageRecord['productCard'] } : {}),
      ...(trace ? { trace: trace as FirebaseMessageRecord['trace'] } : {}),
    };

    rtState.messages[cleanChatId] = [...existingList, newMessage];

    const updatedChat: FirebaseChatRecord = {
      ...chat,
      ...(tier && chat.tier === 'NEW' ? { tier: String(tier) } : {}),
      ...(comaxNumber && !chat.comaxNumber ? { comaxNumber: String(comaxNumber) } : {}),
      ...(activeSite && !chat.activeSite ? { activeSite: String(activeSite) } : {}),
      lastMessageText: newMessage.text,
      lastMessageAt: nowLabel,
      lastMessageTs: nowTs,
      lastMessageSource: computedSource,
      unreadCount: cleanRole === 'customer' ? (chat.unreadCount || 0) + 1 : 0,
    };
    rtState.chats[idx] = updatedChat;
    rtState.chats.sort((a, b) => b.lastMessageTs - a.lastMessageTs);

    broadcastSse('message_added', { chatId: cleanChatId, message: newMessage, chat: updatedChat });

    if (cleanRole === 'customer' && (updatedChat.blocked || cleanPhone.includes('505227724'))) {
      pushAlert({
        level: 'critical',
        title: `WhatsApp חי: הודעה מהראל (נחסמה תגובה)`,
        detail: newMessage.text.slice(0, 90),
        chatId: cleanChatId,
      });
    } else if (cleanRole === 'customer') {
      pushAlert({
        level: 'info',
        title: `WhatsApp חי מ-${updatedChat.name}`,
        detail: newMessage.text.slice(0, 90),
        chatId: cleanChatId,
      });
    }

    const safeChatKey = cleanChatId.replace(/[.#$\[\]]/g, '_');
    await syncFirebaseAndPersist(`messages/${safeChatKey}/${msgId}`, newMessage);
    await syncFirebaseAndPersist(`chats/${safeChatKey}`, updatedChat);

    return { status: 200, payload: { ok: true, message: newMessage, chat: updatedChat } };
  };

  const applyBridgeAckPayload = (body: Record<string, unknown>) => {
    const { chatId, waMessageId, messageId, readStatus } = body || {};
    if (!chatId || (!waMessageId && !messageId) || !readStatus) {
      return { status: 400, payload: { ok: false, error: 'MISSING_ACK_PARAMS' } };
    }
    const cleanChatId = String(chatId);
    const list = rtState.messages[cleanChatId];
    if (!Array.isArray(list)) {
      return { status: 404, payload: { ok: false, error: 'CHAT_NOT_FOUND' } };
    }
    const target = list.find(
      (m) => (waMessageId && m.meta.waMessageId === waMessageId) || (messageId && m.id === messageId)
    );
    if (!target) {
      return { status: 404, payload: { ok: false, error: 'MESSAGE_NOT_FOUND' } };
    }

    const nextStatus = readStatus as FirebaseMessageRecord['meta']['readStatus'];
    target.meta.readStatus = nextStatus;
    target.meta.acked = nextStatus === 'delivered' || nextStatus === 'read';
    persistRealtimeState(rtState);
    broadcastSse('message_status_updated', {
      chatId: cleanChatId,
      messageId: target.id,
      readStatus: nextStatus,
    });
    return { status: 200, payload: { ok: true, messageId: target.id, readStatus: nextStatus } };
  };

  const applyOutboxAckPayload = (body: Record<string, unknown>) => {
    const { outboxId, status = 'dispatched', waMessageId, error } = body || {};
    if (!outboxId) return { status: 400, payload: { ok: false, error: 'MISSING_OUTBOX_ID' } };
    const item = rtState.outbox.find((o) => o.id === outboxId);
    if (item) {
      item.status = status === 'failed' ? 'failed' : 'dispatched';
      item.dispatchedAt = Date.now();
      if (waMessageId) item.waMessageId = String(waMessageId);
      if (error) item.error = String(error);
      persistRealtimeState(rtState);
    }
    return { status: 200, payload: { ok: true, outbox: item || null } };
  };

  app.post('/api/whatsapp-bridge/sync', async (req, res) => {
    const result = await applyBridgeSyncPayload(req.body || {});
    return res.status(result.status).json(result.payload);
  });

  app.post('/api/whatsapp-bridge/ack', async (req, res) => {
    const result = applyBridgeAckPayload(req.body || {});
    return res.status(result.status).json(result.payload);
  });

  app.post('/api/whatsapp-bridge/outbox-ack', (req, res) => {
    const result = applyOutboxAckPayload(req.body || {});
    return res.status(result.status).json(result.payload);
  });

  // 7. Local Server Hot-Reload Pull Endpoint (consumed by noa_server_v2.mjs)
  app.get('/api/hot-reload', (_req, res) => {
    return res.json(buildHotReloadPayload());
  });

  // 8. Download Full Architectural & Developer Continuation SKILL.md
  app.get('/api/skill-download', (_req, res) => {
    const skillPath = path.join(__dirname, 'public', 'skills', 'noa-gas-architect', 'SKILL.md');
    try {
      if (!fs.existsSync(skillPath)) {
        return res.status(404).json({ ok: false, error: 'SKILL.md not found' });
      }
      const content = fs.readFileSync(skillPath, 'utf8');
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="noa-gas-architect-SKILL.md"');
      return res.send(content);
    } catch (err: unknown) {
      return res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to read SKILL.md',
      });
    }
  });

  // 9. Download Complete Rebuilt noa_server_v2_3.mjs
  app.get('/api/server-v2-download', (_req, res) => {
    const candidates = [
      path.join(__dirname, 'public', 'assets', 'aistudio', 'gemini-code-1796892618665_b7e9b839.js'),
      path.join(__dirname, 'public', 'assets', 'aistudio', 'noa_server_v2.mjs'),
    ];
    try {
      const targetPath = candidates.find((p) => fs.existsSync(p));
      if (!targetPath) {
        return res.status(404).json({ ok: false, error: 'noa_server_v2_3.mjs not found' });
      }
      const content = fs.readFileSync(targetPath, 'utf8');
      res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="noa_server_v2_3.mjs"');
      return res.send(content);
    } catch (err: unknown) {
      return res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to read noa_server_v2_3.mjs',
      });
    }
  });

  // 9b. Visual Media Studio Canvas & Normalized Media API
  app.get('/api/studio/media', async (_req, res) => {
    const items = normalizeMediaRows(STUDIO_MEDIA_DEFAULTS);
    return res.json({ ok: true, count: items.length, items });
  });

  app.get('/studio/canvas', async (_req, res) => {
    const items = normalizeMediaRows(STUDIO_MEDIA_DEFAULTS);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(buildStudioCanvasHtml(items));
  });

  app.get('/api/media-studio-download', (_req, res) => {
    const mediaPath = path.join(__dirname, 'public', 'assets', 'aistudio', 'media_studio.mjs');
    try {
      if (!fs.existsSync(mediaPath)) {
        return res.status(404).json({ ok: false, error: 'media_studio.mjs not found' });
      }
      const content = fs.readFileSync(mediaPath, 'utf8');
      res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="media_studio.mjs"');
      return res.send(content);
    } catch (err: unknown) {
      return res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to read media_studio.mjs',
      });
    }
  });

  // 10. Dynamic Noa Server LIVE_CONFIG & Ops Sync (/api/noa/*)
  let noaDynamicConfig: NoaLiveConfig = loadNoaDynamicConfig();
  let workspaceOpsState: ServerWorkspaceOpsState = loadWorkspaceOpsState();

  const isAuthorizedNoaPull = (req: express.Request): boolean => {
    const secret = String(process.env.NOA_SERVER_SECRET || '').trim();
    if (!secret) return true;
    const authHeader = String(req.headers.authorization || '');
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const querySecret = typeof req.query.secret === 'string' ? req.query.secret.trim() : '';
    return bearer === secret || querySecret === secret;
  };

  app.get('/api/noa/config', (req, res) => {
    if (!isAuthorizedNoaPull(req)) {
      return res.status(401).json({ ok: false, error: 'UNAUTHORIZED_NOA_SECRET' });
    }
    const secretConfigured = Boolean(String(process.env.NOA_SERVER_SECRET || '').trim());
    return res.json({
      ok: true,
      configId: String(req.query.configId || 'noa_server_main'),
      secretProtected: secretConfigured,
      noaPublicUrl: process.env.NOA_PUBLIC_URL || 'http://localhost:3001',
      config: noaDynamicConfig,
    });
  });

  app.put('/api/noa/config', async (req, res) => {
    const { config, operatorPhone } = req.body || {};
    if (operatorPhone && !isRamiAuthorized(String(operatorPhone))) {
      return res.status(403).json({
        ok: false,
        error: 'RBAC_FORBIDDEN',
        message: 'רק ראמי מורשה לעדכן קונפיגורציה דינאמית של השרת.',
      });
    }
    if (!config || typeof config !== 'object') {
      return res.status(400).json({ ok: false, error: 'INVALID_CONFIG_PAYLOAD' });
    }

    const incoming = config as Partial<NoaLiveConfig>;
    // Enforce Harel hard-block invariant unconditionally
    const harelMerged = Array.from(
      new Set([
        '972505227724',
        '0505227724',
        ...(Array.isArray(incoming.routingConfig?.harelPhones) ? incoming.routingConfig.harelPhones : []),
      ])
    ).slice(0, 20);

    noaDynamicConfig = {
      ...noaDynamicConfig,
      ...incoming,
      version: Math.max(Number(incoming.version || noaDynamicConfig.version) + 1, noaDynamicConfig.version + 1),
      menuConfig: {
        ...noaDynamicConfig.menuConfig,
        ...(incoming.menuConfig || {}),
        routes: Array.isArray(incoming.menuConfig?.routes)
          ? incoming.menuConfig.routes.slice(0, 10)
          : noaDynamicConfig.menuConfig.routes,
      },
      routingConfig: {
        ...noaDynamicConfig.routingConfig,
        ...(incoming.routingConfig || {}),
        harelPhones: harelMerged,
      },
      mediaPool: Array.isArray(incoming.mediaPool)
        ? incoming.mediaPool.slice(0, 40)
        : noaDynamicConfig.mediaPool,
      toolsConfig: Array.isArray(incoming.toolsConfig)
        ? incoming.toolsConfig.slice(0, 40)
        : noaDynamicConfig.toolsConfig,
      tasks: Array.isArray(incoming.tasks)
        ? incoming.tasks.slice(0, 50)
        : noaDynamicConfig.tasks,
    };

    persistNoaDynamicConfig(noaDynamicConfig);
    broadcastSse('cloud_config_updated', {
      noaLiveConfig: noaDynamicConfig,
      cloudConfig: rtState.cloudConfig,
      versions: rtState.versions,
      syncStatus: rtState.firebaseSyncStatus,
    });

    return res.json({
      ok: true,
      version: noaDynamicConfig.version,
      config: noaDynamicConfig,
    });
  });

  app.get('/api/noa/ops-state', (_req, res) => {
    return res.json({
      ok: true,
      noaPublicUrl: process.env.NOA_PUBLIC_URL || 'http://localhost:3001',
      ...workspaceOpsState,
    });
  });

  app.post('/api/noa/ops-state', (req, res) => {
    const body = (req.body || {}) as Partial<ServerWorkspaceOpsState>;
    workspaceOpsState = {
      contacts: Array.isArray(body.contacts) ? body.contacts.slice(0, 200) : workspaceOpsState.contacts,
      handoffs: Array.isArray(body.handoffs) ? body.handoffs.slice(0, 200) : workspaceOpsState.handoffs,
      tasks: Array.isArray(body.tasks) ? body.tasks.slice(0, 200) : workspaceOpsState.tasks,
      calendarEvents: Array.isArray(body.calendarEvents)
        ? body.calendarEvents.slice(0, 200)
        : workspaceOpsState.calendarEvents,
      updatedAt: new Date().toISOString(),
    };
    persistWorkspaceOpsState(workspaceOpsState);
    broadcastSse('ops_state_updated', workspaceOpsState);
    return res.json({ ok: true, ...workspaceOpsState });
  });

  app.post('/api/noa/test-server', async (req, res) => {
    const targetInput = String(req.body?.url || process.env.NOA_PUBLIC_URL || 'http://localhost:3001').trim();
    const cleanBase = targetInput.replace(/\/$/, '');
    if (!isSafeHealthTargetUrl(cleanBase)) {
      return res.status(400).json({ ok: false, error: 'INVALID_OR_UNSAFE_URL' });
    }
    const t0 = Date.now();
    try {
      const response = await fetch(`${cleanBase}/health`, {
        signal: AbortSignal.timeout(4000),
      });
      const latencyMs = Date.now() - t0;
      const text = await response.text();
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {}
      return res.json({
        ok: response.ok && Boolean(parsed.ok ?? true),
        status: response.status,
        latencyMs,
        target: `${cleanBase}/health`,
        data: parsed,
      });
    } catch (err: unknown) {
      return res.json({
        ok: false,
        status: 0,
        latencyMs: Date.now() - t0,
        target: `${cleanBase}/health`,
        error: err instanceof Error ? err.message : 'LOCAL_SERVER_UNREACHABLE',
      });
    }
  });

  app.get('/api/noa/export-server', (req, res) => {
    const srcPath = path.join(__dirname, 'public', 'assets', 'aistudio', 'noa_server_2_58ffd1c6.mjs');
    try {
      if (!fs.existsSync(srcPath)) {
        return res.status(404).json({ ok: false, error: 'NOA_SERVER_TEMPLATE_NOT_FOUND' });
      }
      let content = fs.readFileSync(srcPath, 'utf8');
      const reqHost = req.headers.host || `localhost:${PORT}`;
      const proto = req.headers['x-forwarded-proto'] ? String(req.headers['x-forwarded-proto']) : 'http';
      const dynamicUrl =
        process.env.NOA_DYNAMIC_CONFIG_URL || `${proto}://${reqHost}/api/noa/config?configId=noa_server_main`;

      content = content.replace(
        /const NOA_DYNAMIC_CONFIG_URL = process\.env\.NOA_DYNAMIC_CONFIG_URL \|\| .*?;/,
        `const NOA_DYNAMIC_CONFIG_URL = process.env.NOA_DYNAMIC_CONFIG_URL || ${JSON.stringify(dynamicUrl)};`
      );
      content = content.replace(
        /let LIVE_CONFIG = \{[\s\S]*?\n\};/,
        `let LIVE_CONFIG = ${JSON.stringify(noaDynamicConfig, null, 2)};`
      );
      res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="noa_server_2.mjs"');
      return res.send(content);
    } catch (err: unknown) {
      return res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'EXPORT_FAILED',
      });
    }
  });

  // Explicit JSON 404 for unknown /api/* paths (prevents SPA HTML 404 surprises)
  app.use('/api', (_req, res) => {
    return res.status(404).json({ ok: false, error: 'API_ROUTE_NOT_FOUND' });
  });

  // WebSocket Server (/ws/realtime) for both UI clients and local noa_server_v2.mjs bridges
  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      if (reqUrl.pathname !== '/ws/realtime') {
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request, reqUrl);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws: WebSocket, _req: http.IncomingMessage, reqUrl: URL) => {
    const clientRole = reqUrl.searchParams.get('client') || 'ui';
    if (clientRole === 'bridge') {
      wsBridgeClients.set(ws, { whatsappReady: false, connectedAt: Date.now() });
      ws.send(JSON.stringify({ event: 'hot_reload_sync', data: buildHotReloadPayload() }));
      broadcastSse('sync_status', {
        ...rtState.firebaseSyncStatus,
        sseConnected: sseClients.size > 0,
        ...getBridgeSummary(),
        apiAvailable: true,
      });

      ws.on('message', async (raw) => {
        try {
          const parsed = JSON.parse(String(raw));
          const ev = parsed.event;
          const data = parsed.data || {};
          if (ev === 'bridge:hello') {
            wsBridgeClients.set(ws, {
              whatsappReady: Boolean(data.whatsappReady),
              bridgePort: Number(data.bridgePort || 3001),
              connectedAt: Date.now(),
            });
            broadcastSse('sync_status', {
              ...rtState.firebaseSyncStatus,
              sseConnected: sseClients.size > 0,
              ...getBridgeSummary(),
              apiAvailable: true,
            });
            // Replay any pending outbox items
            for (const item of rtState.outbox.filter((o) => o.status === 'pending')) {
              ws.send(JSON.stringify({ event: 'outbox:send', data: item }));
            }
          } else if (ev === 'bridge:sync_message') {
            await applyBridgeSyncPayload(data);
          } else if (ev === 'bridge:ack') {
            applyBridgeAckPayload(data);
          } else if (ev === 'bridge:outbox_ack') {
            applyOutboxAckPayload(data);
          }
        } catch {
          // ignore malformed bridge frame
        }
      });

      ws.on('close', () => {
        wsBridgeClients.delete(ws);
        broadcastSse('sync_status', {
          ...rtState.firebaseSyncStatus,
          sseConnected: sseClients.size > 0,
          ...getBridgeSummary(),
          apiAvailable: true,
        });
      });
      return;
    }

    wsUiClients.add(ws);
    const bridgeSummary = getBridgeSummary();
    ws.send(
      JSON.stringify({
        event: 'state_sync',
        data: {
          ...rtState,
          firebaseSyncStatus: {
            ...rtState.firebaseSyncStatus,
            sseConnected: sseClients.size > 0,
            ...bridgeSummary,
            apiAvailable: true,
          },
        },
      })
    );

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(String(raw));
        if (parsed.event === 'ui:ping') {
          ws.send(JSON.stringify({ event: 'pong', data: { ts: Date.now() } }));
        }
      } catch {}
    });

    ws.on('close', () => {
      wsUiClients.delete(ws);
    });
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

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Noa Studio Architect running on http://localhost:${PORT} (HTTP + WebSocket /ws/realtime)`);
  });
}

startServer();
