import type { GasActionStatus, LiveConnectionEndpoint, ParsedEnvConfig } from '../types/studio';

const ALLOW_LOCAL_BRIDGE_KEY = 'noa_gas_allow_local_bridge';
const STATIC_HOST_CACHE_KEY = 'noa_gas_static_host_detected_v2';

export interface SafeFetchResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  is404: boolean;
  data: T | null;
  error?: string;
}

type TransportListener = (state: TransportSnapshot) => void;

export interface TransportSnapshot {
  staticHostMode: boolean;
  apiAvailable: boolean;
  apiProbed: boolean;
  allowLocalBridge: boolean;
  localBridgeReachable: boolean;
  localBridgeSilenced: boolean;
}

const isLocalHostname = (): boolean => {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname;
  return h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0';
};

const loadInitialStaticHostFlag = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    const cached = sessionStorage.getItem(STATIC_HOST_CACHE_KEY);
    if (cached === window.location.origin) return true;
  } catch {}
  return false;
};

const loadAllowLocalBridgeFlag = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    const saved = localStorage.getItem(ALLOW_LOCAL_BRIDGE_KEY);
    if (saved === 'true') return true;
    if (saved === 'false') return false;
  } catch {}
  return isLocalHostname();
};

const _initialStatic = loadInitialStaticHostFlag();

const state: TransportSnapshot = {
  staticHostMode: _initialStatic,
  apiAvailable: !_initialStatic,
  apiProbed: _initialStatic,
  allowLocalBridge: loadAllowLocalBridgeFlag(),
  localBridgeReachable: false,
  localBridgeSilenced: false,
};

let apiProbePromise: Promise<boolean> | null = null;
const listeners = new Set<TransportListener>();

function emitState() {
  const snap = getTransportSnapshot();
  for (const fn of listeners) {
    try {
      fn(snap);
    } catch {}
  }
}

export function getTransportSnapshot(): TransportSnapshot {
  return { ...state };
}

export function subscribeTransport(fn: TransportListener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function isApiAvailable(): boolean {
  return !state.staticHostMode && state.apiAvailable;
}

export function isStaticHostMode(): boolean {
  return state.staticHostMode;
}

export function markApiUnavailable(_reason = 'HTTP_404'): void {
  if (state.staticHostMode && !state.apiAvailable && state.apiProbed) return;
  state.staticHostMode = true;
  state.apiAvailable = false;
  state.apiProbed = true;
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.setItem(STATIC_HOST_CACHE_KEY, window.location.origin);
    } catch {}
  }
  emitState();
}

export function setAllowLocalBridge(allowed: boolean): void {
  state.allowLocalBridge = allowed;
  if (allowed) {
    state.localBridgeSilenced = false;
  } else {
    state.localBridgeReachable = false;
  }
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(ALLOW_LOCAL_BRIDGE_KEY, allowed ? 'true' : 'false');
    } catch {}
  }
  emitState();
}

export function markLocalBridgeResult(reachable: boolean): void {
  state.localBridgeReachable = reachable;
  state.localBridgeSilenced = !reachable;
  emitState();
}

export function canAutoProbeLocalBridge(): boolean {
  return state.allowLocalBridge && !state.localBridgeSilenced;
}

export async function safeJsonFetch<T = Record<string, unknown>>(
  url: string,
  options?: RequestInit,
  timeoutMs = 5000
): Promise<SafeFetchResult<T>> {
  const isInternalApi = url.startsWith('/api/');
  if (isInternalApi && state.staticHostMode) {
    return { ok: false, status: 404, is404: true, data: null, error: 'STATIC_HOST_MODE' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const ct = res.headers.get('content-type') || '';
    if (res.status === 404 || (isInternalApi && ct.includes('text/html'))) {
      if (isInternalApi) markApiUnavailable(`HTTP_${res.status}`);
      return { ok: false, status: res.status || 404, is404: true, data: null, error: 'HTTP_404' };
    }
    if (!ct.includes('application/json')) {
      return {
        ok: false,
        status: res.status,
        is404: false,
        data: null,
        error: 'NON_JSON_RESPONSE',
      };
    }
    const data = (await res.json()) as T;
    return { ok: res.ok, status: res.status, is404: false, data };
  } catch (err: unknown) {
    return {
      ok: false,
      status: 0,
      is404: false,
      data: null,
      error: err instanceof Error ? err.message : 'NETWORK_ERROR',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Deduplicated single boot-time /api availability probe.
 * Guarantees /api/connection-snapshot, /api/full-connect, /api/gas-probe,
 * and /api/realtime/state never fire if /api/realtime/health returns 404 or HTML.
 */
export async function ensureApiAvailability(): Promise<boolean> {
  if (state.staticHostMode) return false;
  if (state.apiProbed) return state.apiAvailable;
  if (apiProbePromise) return apiProbePromise;

  apiProbePromise = (async () => {
    const res = await safeJsonFetch<{ ok?: boolean }>('/api/realtime/health', undefined, 3200);
    if (res.is404 || (!res.ok && res.status === 404)) {
      markApiUnavailable('HEALTH_404');
      return false;
    }
    if (res.ok && res.data?.ok) {
      state.staticHostMode = false;
      state.apiAvailable = true;
      state.apiProbed = true;
      emitState();
      return true;
    }
    // Any non-JSON / unreachable response on static origins should stop loops cleanly
    if (res.error === 'NON_JSON_RESPONSE' || res.status === 0) {
      markApiUnavailable(res.error || 'UNREACHABLE');
      return false;
    }
    state.apiProbed = true;
    state.apiAvailable = Boolean(res.ok);
    emitState();
    return state.apiAvailable;
  })().finally(() => {
    apiProbePromise = null;
  });

  return apiProbePromise;
}

export function sanitizeFirebaseKey(key: string): string {
  return String(key || '').replace(/[.#$\[\]]/g, '_');
}

export async function readFirebaseRtdbDirect<T = unknown>(
  rtdbUrl: string,
  subPath: string,
  timeoutMs = 4500
): Promise<{ ok: boolean; status: number; data: T | null; authRequired?: boolean }> {
  if (!rtdbUrl) return { ok: false, status: 0, data: null };
  const cleanBase = rtdbUrl.replace(/\/$/, '');
  const cleanPath = subPath.replace(/^\//, '');
  const target = cleanPath ? `${cleanBase}/${cleanPath}.json` : `${cleanBase}/.json?shallow=true`;
  try {
    const res = await fetch(target, { signal: AbortSignal.timeout(timeoutMs) });
    if (res.status === 401 || res.status === 403) {
      return { ok: false, status: res.status, data: null, authRequired: true };
    }
    if (!res.ok) return { ok: false, status: res.status, data: null };
    const data = (await res.json()) as T;
    return { ok: true, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

export async function putFirebaseRtdbDirect(
  rtdbUrl: string,
  subPath: string,
  payload: unknown
): Promise<{ ok: boolean; status: number }> {
  if (!rtdbUrl) return { ok: false, status: 0 };
  const cleanBase = rtdbUrl.replace(/\/$/, '');
  const cleanPath = subPath.replace(/^\//, '');
  try {
    const res = await fetch(`${cleanBase}/${cleanPath}.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(4500),
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

export async function probeGasDirect(
  env: ParsedEnvConfig,
  action: string,
  extraParams: Record<string, string> = {}
): Promise<{
  ok: boolean;
  status: number;
  latencyMs: number;
  data?: Record<string, unknown>;
  error?: string;
}> {
  const startedAt = Date.now();
  const baseUrl = env.gasExecUrl || env.workerProxyUrl;
  if (!baseUrl) {
    return { ok: false, status: 0, latencyMs: 0, error: 'חסרה כתובת GAS_EXEC_URL' };
  }

  try {
    const url = new URL(baseUrl);
    url.searchParams.set('action', action);
    const token = env.gasToken || env.workerToken || '';
    if (token && token !== '__SERVER_ENV__') {
      url.searchParams.set('token', token);
    }
    if (action === 'manifest' && !extraParams.orderNumber) {
      url.searchParams.set('orderNumber', '6215841');
    }
    for (const [k, v] of Object.entries(extraParams)) {
      if (v) url.searchParams.set(k, v);
    }

    const res = await fetch(url.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
    });
    const latencyMs = Date.now() - startedAt;
    const raw = await res.text();
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const ok = Boolean(parsed.success ?? parsed.ok ?? res.ok);
      return { ok, status: res.status, latencyMs, data: parsed, error: ok ? undefined : String(parsed.error || `HTTP ${res.status}`) };
    } catch {
      return {
        ok: false,
        status: res.status,
        latencyMs,
        error: raw.includes('<!DOCTYPE html>') ? 'נדרש טוקן GAS / הרשאת Web App' : `HTTP ${res.status}`,
      };
    }
  } catch (err: unknown) {
    // Fallback attempt via Apps Script Worker Proxy URL if configured and different
    if (env.workerProxyUrl && env.workerProxyUrl !== baseUrl) {
      try {
        const wUrl = new URL(env.workerProxyUrl);
        wUrl.searchParams.set('action', action);
        if (env.workerToken) wUrl.searchParams.set('token', env.workerToken);
        const wRes = await fetch(wUrl.toString(), { signal: AbortSignal.timeout(6000) });
        const latencyMs = Date.now() - startedAt;
        if (wRes.ok) {
          const parsed = (await wRes.json()) as Record<string, unknown>;
          return { ok: Boolean(parsed.success ?? parsed.ok ?? true), status: wRes.status, latencyMs, data: parsed };
        }
      } catch {}
    }

    return {
      ok: false,
      status: 0,
      latencyMs: Date.now() - startedAt,
      error:
        err instanceof Error && err.message.toLowerCase().includes('fetch')
          ? 'CORS/רשת ישירה מדפדפן — פועל עם מטמון מקומי'
          : err instanceof Error
          ? err.message
          : 'direct_probe_unavailable',
    };
  }
}

export async function runDirectBrowserEndpointSweep(
  env: ParsedEnvConfig,
  gasActions: GasActionStatus[]
): Promise<{
  endpoints: LiveConnectionEndpoint[];
  gasUpdates: Array<{ action: string; ok: boolean; latencyMs: number; error?: string; rows?: Array<Record<string, unknown>> }>;
}> {
  const tRtdb0 = Date.now();
  const rtdbProbe = await readFirebaseRtdbDirect(env.firebaseRtdbUrl, '', 4000);
  const rtdbMs = Date.now() - tRtdb0;

  const tGas0 = Date.now();
  const pingRes = await probeGasDirect(env, 'ping');
  const catalogRes = await probeGasDirect(env, 'getCatalog');
  const gasMs = pingRes.latencyMs || Date.now() - tGas0;

  const tWorker0 = Date.now();
  let workerOk = false;
  let workerDetail = 'פועל בענן ישירות';
  let workerMs = 0;
  if (env.workerProxyUrl) {
    try {
      const wRes = await fetch(env.workerProxyUrl, {
        method: 'GET',
        signal: AbortSignal.timeout(4500),
      });
      workerMs = Date.now() - tWorker0;
      workerOk = wRes.ok;
      workerDetail = wRes.ok ? 'זמין ישירות מדפדפן' : `HTTP ${wRes.status}`;
    } catch {
      workerMs = Date.now() - tWorker0;
      workerDetail = 'מצב דפדפן ישיר (CORS מאובטח)';
    }
  }

  const endpoints: LiveConnectionEndpoint[] = [
    {
      id: 'gas_primary',
      name: 'GAS ראשי (ישיר מדפדפן)',
      target: env.gasExecUrl,
      status: pingRes.ok ? 'connected' : 'idle',
      latencyMs: gasMs,
      detail: pingRes.ok ? 'מחובר ישירות מול Apps Script' : pingRes.error || 'גיבוי קטלוג מקומי פעיל',
    },
    {
      id: 'hub',
      name: 'GAS Hub (צינור כתיבה/קריאה)',
      target: env.hubUrl,
      status: 'idle',
      detail: 'זמין דרך גשר מקומי / GAS ישיר',
    },
    {
      id: 'worker',
      name: 'Cloudflare Worker / Apps Script',
      target: env.workerProxyUrl,
      status: workerOk ? 'connected' : 'idle',
      latencyMs: workerMs,
      detail: workerDetail,
    },
    {
      id: 'firebase',
      name: 'Firebase RTDB (גיבוי סבן)',
      target: env.firebaseRtdbUrl,
      status: rtdbProbe.ok || rtdbProbe.authRequired ? 'connected' : 'error',
      latencyMs: rtdbMs,
      detail: rtdbProbe.ok
        ? 'מחובר ישירות בזמן אמת'
        : rtdbProbe.authRequired
        ? 'מאובטח (HTTP 401 — RTDB זמין)'
        : 'לא זמין כרגע',
    },
  ];

  const catalogRows = Array.isArray(catalogRes.data?.rows)
    ? (catalogRes.data?.rows as Array<Record<string, unknown>>)
    : undefined;

  const gasUpdates = gasActions
    .filter((a) => a.method === 'GET')
    .map((a) => {
      if (a.action === 'ping') {
        return { action: a.action, ok: pingRes.ok, latencyMs: pingRes.latencyMs, error: pingRes.error };
      }
      if (a.action === 'getCatalog') {
        return {
          action: a.action,
          ok: catalogRes.ok,
          latencyMs: catalogRes.latencyMs,
          error: catalogRes.error,
          rows: catalogRows,
        };
      }
      return {
        action: a.action,
        ok: pingRes.ok,
        latencyMs: pingRes.latencyMs,
        error: pingRes.ok ? undefined : 'זמין בלחיצה ישירה / בגשר מקומי',
      };
    });

  return { endpoints, gasUpdates };
}

const WA_CONNECTION_MODE_KEY = 'noa_whatsapp_connection_mode_v1';
const NOA_PUBLIC_URL_KEY = 'noa_public_server_url_v1';

export type StoredWaConnectionMode = 'auto' | 'local' | 'cloud';

export function getSavedWaConnectionMode(): StoredWaConnectionMode {
  if (typeof window === 'undefined') return 'auto';
  try {
    const val = localStorage.getItem(WA_CONNECTION_MODE_KEY);
    if (val === 'local' || val === 'cloud' || val === 'auto') return val;
  } catch {}
  return 'auto';
}

export function saveWaConnectionMode(mode: StoredWaConnectionMode): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(WA_CONNECTION_MODE_KEY, mode);
  } catch {}
}

export function getSavedNoaPublicUrl(): string {
  if (typeof window === 'undefined') return 'http://localhost:3001';
  try {
    const val = localStorage.getItem(NOA_PUBLIC_URL_KEY);
    if (val && val.trim()) return val.trim().replace(/\/$/, '');
  } catch {}
  return 'http://localhost:3001';
}

export function saveNoaPublicUrl(url: string): string {
  const clean = url.trim().replace(/\/$/, '') || 'http://localhost:3001';
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(NOA_PUBLIC_URL_KEY, clean);
    } catch {}
  }
  return clean;
}

export interface LocalNoaHealthStatus {
  reachable: boolean;
  isNoaReady: boolean;
  activeEndpoint: string;
  configVersion?: number;
  latencyMs: number;
  error?: string;
}

export async function probeLocalNoaHealthCandidates(
  preferredPublicUrl?: string
): Promise<LocalNoaHealthStatus> {
  const candidates = Array.from(
    new Set(
      [
        preferredPublicUrl?.trim().replace(/\/$/, ''),
        getSavedNoaPublicUrl(),
        'http://localhost:3001',
      ].filter((u): u is string => Boolean(u))
    )
  );

  let lastError = 'השרת המקומי אינו זמין';
  for (const base of candidates) {
    const t0 = Date.now();
    // Skip localhost probe if on HTTPS remote origin unless explicitly allowed by user
    const isLocalTarget = base.includes('localhost') || base.includes('127.0.0.1');
    if (isLocalTarget && typeof window !== 'undefined' && window.location.protocol === 'https:' && !canAutoProbeLocalBridge()) {
      lastError = 'במצב HTTPS מרוחק בדיקת localhost:3001 מושתקת (הפעל גשר מקומי או הגדר NOA_PUBLIC_URL)';
      continue;
    }

    const res = await safeJsonFetch<{
      ok?: boolean;
      isNoaReady?: boolean;
      configVersion?: number;
    }>(`${base}/health`, undefined, 2200);

    const latencyMs = Date.now() - t0;
    if (res.ok && res.data?.ok) {
      return {
        reachable: true,
        isNoaReady: Boolean(res.data.isNoaReady),
        activeEndpoint: base,
        configVersion: res.data.configVersion,
        latencyMs,
      };
    }
    lastError = res.error || `HTTP ${res.status || 0}`;
  }

  return {
    reachable: false,
    isNoaReady: false,
    activeEndpoint: candidates[0] || 'http://localhost:3001',
    latencyMs: 0,
    error: lastError,
  };
}

