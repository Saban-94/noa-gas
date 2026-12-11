import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_ENV_CONFIG,
  DEFAULT_PROMPT_V71,
  INITIAL_ALERTS,
  INITIAL_BEHAVIOR_RULES,
  INITIAL_FIREBASE_CHATS,
  INITIAL_FIREBASE_MESSAGES,
  INITIAL_TOOLS,
} from '../data/initialServerData';
import type {
  BehaviorRuleDef,
  CatalogProduct,
  ChatWorkMode,
  CloudConfigPayload,
  CloudConfigVersion,
  FirebaseChatRecord,
  FirebaseMessageRecord,
  FirebaseSyncStatus,
  MenuDesignConfig,
  MessageRole,
  OperatorProfile,
  ParallelInterventionRule,
  RealtimeAlertItem,
  ServerToolDef,
} from '../types/studio';
import {
  canAutoProbeLocalBridge,
  ensureApiAvailability,
  getTransportSnapshot,
  isApiAvailable,
  markApiUnavailable,
  markLocalBridgeResult,
  putFirebaseRtdbDirect,
  readFirebaseRtdbDirect,
  safeJsonFetch,
  sanitizeFirebaseKey,
  setAllowLocalBridge,
  subscribeTransport,
} from './clientTransport';
import { asArray, normalizeMessagesByChat, normalizeServerTools } from '../utils/safeArrays';

const LOCAL_REALTIME_CACHE_KEY = 'noa_gas_canvas_v2_realtime_cache';
const LOCAL_BRIDGE_URL_KEY = 'noa_gas_local_bridge_url';

function getNowILHm(): string {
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

export function playSoftNotificationTone(enabled: boolean) {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(740, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(988, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.05, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.23);
  } catch {
    // Ignore autoplay restrictions
  }
}

export function exportChatHistory(
  chat: FirebaseChatRecord,
  messages: FirebaseMessageRecord[],
  format: 'json' | 'txt'
) {
  const safeName = chat.phone.replace(/[^a-zA-Z0-9_-]/g, '_');
  if (format === 'json') {
    const payload = {
      exportedAt: new Date().toISOString(),
      chat,
      messages,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    triggerDownload(blob, `chat_${safeName}.json`);
    return;
  }

  const safeMessages = asArray(messages);
  const lines = [
    `=== היסטוריית שיחה: ${chat.name} (${chat.phone}) ===`,
    `סוג: ${chat.chatType === 'dispatch_group' ? 'קבוצת סידור' : 'שיחה פרטית'} | מצב עבודה: ${chat.workMode}`,
    '============================================================',
    '',
    ...safeMessages.map(
      (m) =>
        `[${m.meta?.timestamp || ''}] ${m.meta?.sender || ''} (${m.meta?.source || ''}) [${m.meta?.readStatus || ''}]:\n${m.text || ''}\n`
    ),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  triggerDownload(blob, `chat_${safeName}.txt`);
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface SendMessageOptions {
  chatId: string;
  text: string;
  role: MessageRole;
  senderName?: string;
  source?: string;
  productCard?: CatalogProduct;
  trace?: FirebaseMessageRecord['trace'];
  blocked?: boolean;
  blockReason?: string;
}

export function useFirebaseRealtimeLayer(
  operator: OperatorProfile,
  soundEnabled: boolean,
  rtdbUrl = DEFAULT_ENV_CONFIG.firebaseRtdbUrl
) {
  const [chats, setChats] = useState<FirebaseChatRecord[]>(() => {
    try {
      const cached = localStorage.getItem(LOCAL_REALTIME_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed.chats) && parsed.chats.length > 0) return parsed.chats;
      }
    } catch {}
    return INITIAL_FIREBASE_CHATS;
  });

  const [messagesByChat, setMessagesByChat] = useState<Record<string, FirebaseMessageRecord[]>>(() => {
    try {
      const cached = localStorage.getItem(LOCAL_REALTIME_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        const normalized = normalizeMessagesByChat(parsed?.messagesByChat);
        if (Object.keys(normalized).length > 0) return normalized;
      }
    } catch {}
    return INITIAL_FIREBASE_MESSAGES;
  });

  const [isInitialSyncing, setIsInitialSyncing] = useState<boolean>(true);
  const [alerts, setAlerts] = useState<RealtimeAlertItem[]>(INITIAL_ALERTS);
  const [cloudConfig, setCloudConfig] = useState<CloudConfigPayload>({
    tools: INITIAL_TOOLS,
    behaviorRules: INITIAL_BEHAVIOR_RULES,
    systemPrompt: DEFAULT_PROMPT_V71,
    hotReloadEnabled: true,
    noaAutoReplyEnabled: true,
    defaultParallelRule: 'silent_when_rami_writes',
  });
  const [versions, setVersions] = useState<CloudConfigVersion[]>([
    {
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
    },
  ]);

  const [localBridgeUrl, setLocalBridgeUrlState] = useState<string>(() => {
    try {
      return localStorage.getItem(LOCAL_BRIDGE_URL_KEY) || 'http://localhost:3001';
    } catch {
      return 'http://localhost:3001';
    }
  });

  const initialTransport = getTransportSnapshot();
  const [syncStatus, setSyncStatus] = useState<FirebaseSyncStatus>({
    mode: initialTransport.staticHostMode ? 'offline_browser_cache' : 'local_server_fallback',
    rtdbUrl,
    lastSyncedAt: 'מתחבר...',
    detail: initialTransport.staticHostMode
      ? 'מצב ענן ישיר (Firebase RTDB + GAS) — ללא פניות /api מיותרות'
      : 'בודק זמינות שרת Real-time...',
    sseConnected: false,
    wsConnected: false,
    localBridgeUrl,
    localBridgeConnected: false,
    localWhatsappReady: false,
    allowLocalBridge: initialTransport.allowLocalBridge,
    apiAvailable: initialTransport.apiAvailable,
    transportLabel: initialTransport.staticHostMode ? 'Firebase RTDB ישיר (ללא 404)' : 'בודק ערוצים...',
    hotReloadRevision: 1,
  });

  const [lastRbacError, setLastRbacError] = useState<string | null>(null);
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;
  const cloudConfigRef = useRef(cloudConfig);
  cloudConfigRef.current = cloudConfig;
  const localBridgeUrlRef = useRef(localBridgeUrl);
  localBridgeUrlRef.current = localBridgeUrl;
  const rtdbUrlRef = useRef(rtdbUrl);
  rtdbUrlRef.current = rtdbUrl;

  useEffect(() => {
    return subscribeTransport((snap) => {
      setSyncStatus((prev) => ({
        ...prev,
        apiAvailable: snap.apiAvailable,
        allowLocalBridge: snap.allowLocalBridge,
        localBridgeConnected: snap.localBridgeReachable,
      }));
    });
  }, []);

  const setLocalBridgeUrl = useCallback((url: string) => {
    const clean = url.trim().replace(/\/$/, '') || 'http://localhost:3001';
    setLocalBridgeUrlState(clean);
    try {
      localStorage.setItem(LOCAL_BRIDGE_URL_KEY, clean);
    } catch {}
    setSyncStatus((prev) => ({ ...prev, localBridgeUrl: clean }));
  }, []);

  // Persist lightweight fallback cache in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(
        LOCAL_REALTIME_CACHE_KEY,
        JSON.stringify({ chats, messagesByChat, cloudConfig })
      );
    } catch {
      // ignore quota error
    }
  }, [chats, messagesByChat, cloudConfig]);

  // Direct Firebase RTDB hydration (used in staticHostMode when /api/* is unavailable)
  const pullDirectFromFirebaseRtdb = useCallback(async (): Promise<'ok' | 'auth_required' | 'error'> => {
    const base = rtdbUrlRef.current;
    if (!base) return 'error';
    const [chatsRes, msgsRes, cfgRes] = await Promise.all([
      readFirebaseRtdbDirect<Record<string, FirebaseChatRecord>>(base, 'chats', 4000),
      readFirebaseRtdbDirect<Record<string, Record<string, FirebaseMessageRecord>>>(base, 'messages', 4500),
      readFirebaseRtdbDirect<CloudConfigPayload & { hotReloadRevision?: number }>(base, 'cloudConfig/current', 4000),
    ]);

    if (chatsRes.authRequired || msgsRes.authRequired || cfgRes.authRequired) {
      setSyncStatus((prev) => ({
        ...prev,
        mode: 'offline_browser_cache',
        lastSyncedAt: getNowILHm(),
        transportLabel: 'Firebase RTDB (מאובטח Auth) + GAS ישיר',
        detail: 'RTDB זמין ומאובטח (401) — ממשיך עם מטמון מקומי + Apps Script ישיר ללא 404.',
      }));
      return 'auth_required';
    }

    let hydratedAny = false;
    if (chatsRes.ok && chatsRes.data && typeof chatsRes.data === 'object') {
      const remoteChats = Object.values(chatsRes.data)
        .filter((c): c is FirebaseChatRecord => Boolean(c && c.chatId))
        .sort((a, b) => (b.lastMessageTs || 0) - (a.lastMessageTs || 0));
      if (remoteChats.length > 0) {
        hydratedAny = true;
        setChats((prev) => {
          const byId = new Map<string, FirebaseChatRecord>();
          for (const c of prev) byId.set(c.chatId, c);
          for (const rc of remoteChats) {
            const existing = byId.get(rc.chatId);
            if (!existing || (rc.lastMessageTs || 0) >= (existing.lastMessageTs || 0)) {
              byId.set(rc.chatId, { ...(existing || {}), ...rc });
            }
          }
          return Array.from(byId.values()).sort((a, b) => (b.lastMessageTs || 0) - (a.lastMessageTs || 0));
        });
      }
    }

    if (msgsRes.ok && msgsRes.data && typeof msgsRes.data === 'object') {
      hydratedAny = true;
      setMessagesByChat((prev) => {
        const next = { ...prev };
        for (const [rawKey, bucket] of Object.entries(msgsRes.data || {})) {
          if (!bucket || typeof bucket !== 'object') continue;
          const items = Object.values(bucket)
            .filter((m): m is FirebaseMessageRecord => Boolean(m && m.id && m.chatId))
            .sort((a, b) => (a.meta?.ts || 0) - (b.meta?.ts || 0));
          if (items.length === 0) continue;
          const realChatId = items[0].chatId || rawKey;
          const existing = next[realChatId] || [];
          const mergedMap = new Map<string, FirebaseMessageRecord>();
          for (const em of existing) mergedMap.set(em.id, em);
          for (const rm of items) mergedMap.set(rm.id, rm);
          next[realChatId] = Array.from(mergedMap.values()).sort((a, b) => (a.meta?.ts || 0) - (b.meta?.ts || 0));
        }
        return next;
      });
    }

    if (cfgRes.ok && cfgRes.data) {
      hydratedAny = true;
      const cfg = cfgRes.data;
      setCloudConfig((prev) => ({
        tools:
          Array.isArray(cfg.tools) && cfg.tools.length > 0
            ? normalizeServerTools(cfg.tools, prev.tools)
            : prev.tools,
        behaviorRules:
          Array.isArray(cfg.behaviorRules) && cfg.behaviorRules.length > 0
            ? cfg.behaviorRules
            : prev.behaviorRules,
        systemPrompt: cfg.systemPrompt || prev.systemPrompt,
        hotReloadEnabled:
          typeof cfg.hotReloadEnabled === 'boolean' ? cfg.hotReloadEnabled : prev.hotReloadEnabled,
        noaAutoReplyEnabled:
          typeof cfg.noaAutoReplyEnabled === 'boolean' ? cfg.noaAutoReplyEnabled : prev.noaAutoReplyEnabled,
        defaultParallelRule: cfg.defaultParallelRule || prev.defaultParallelRule,
        ...(cfg.menuDesign ? { menuDesign: cfg.menuDesign } : {}),
      }));
      if (typeof cfg.hotReloadRevision === 'number') {
        setSyncStatus((prev) => ({ ...prev, hotReloadRevision: cfg.hotReloadRevision || prev.hotReloadRevision }));
      }
    }

    if (chatsRes.ok || msgsRes.ok || cfgRes.ok) {
      setSyncStatus((prev) => ({
        ...prev,
        mode: 'connected_rtdb',
        lastSyncedAt: getNowILHm(),
        transportLabel: 'Firebase RTDB חי (מצב ענן ישיר)',
        detail: hydratedAny
          ? 'מסונכרן בזמן אמת ישירות מול Firebase RTDB (ללא תלות ב-/api)'
          : 'מחובר ישירות ל-Firebase RTDB',
      }));
      return 'ok';
    }

    return 'error';
  }, []);

  const applyRealtimeEvent = useCallback((event: string, data: Record<string, unknown>) => {
    if (event === 'state_sync') {
      setIsInitialSyncing(false);
      if (Array.isArray(data.chats)) setChats(data.chats as FirebaseChatRecord[]);
      if (data.messages) {
        setMessagesByChat(normalizeMessagesByChat(data.messages));
      }
      if (Array.isArray(data.alerts)) setAlerts(data.alerts as RealtimeAlertItem[]);
      if (data.cloudConfig && typeof data.cloudConfig === 'object') {
        const rawCfg = data.cloudConfig as Partial<CloudConfigPayload>;
        setCloudConfig((prev) => ({
          ...prev,
          ...rawCfg,
          tools: Array.isArray(rawCfg.tools)
            ? normalizeServerTools(rawCfg.tools, prev.tools)
            : prev.tools,
          behaviorRules: Array.isArray(rawCfg.behaviorRules)
            ? rawCfg.behaviorRules
            : prev.behaviorRules,
        }));
      }
      if (Array.isArray(data.versions)) setVersions(data.versions as CloudConfigVersion[]);
      if (data.firebaseSyncStatus) {
        const fs = data.firebaseSyncStatus as FirebaseSyncStatus;
        setSyncStatus((prev) => ({
          ...prev,
          ...fs,
          localBridgeUrl: localBridgeUrlRef.current,
          apiAvailable: isApiAvailable(),
        }));
      }
      return;
    }

    if (event === 'chat_updated') {
      const chat = data.chat as FirebaseChatRecord | undefined;
      const messages = data.messages as FirebaseMessageRecord[] | undefined;
      if (chat) {
        setChats((prev) => asArray(prev).map((c) => (c.chatId === chat.chatId ? chat : c)));
      }
      if (chat && Array.isArray(messages)) {
        setMessagesByChat((prev) => ({ ...prev, [chat.chatId]: messages }));
      }
      return;
    }

    if (event === 'message_added') {
      const chatId = data.chatId as string | undefined;
      const message = data.message as FirebaseMessageRecord | undefined;
      const chat = data.chat as FirebaseChatRecord | undefined;
      if (message && chatId) {
        setMessagesByChat((prev) => {
          const existing = prev[chatId] || [];
          if (
            existing.some(
              (m) =>
                m.id === message.id ||
                (m.meta.waMessageId &&
                  message.meta.waMessageId &&
                  m.meta.waMessageId === message.meta.waMessageId)
            )
          ) {
            return prev;
          }
          return { ...prev, [chatId]: [...existing, message] };
        });
        if (message.meta?.role === 'customer') {
          playSoftNotificationTone(soundRef.current);
        }
      }
      if (chat) {
        setChats((prev) => {
          const rest = prev.filter((c) => c.chatId !== chat.chatId);
          return [chat, ...rest];
        });
      }
      return;
    }

    if (event === 'message_status_updated') {
      const chatId = data.chatId as string;
      const messageId = data.messageId as string;
      const readStatus = data.readStatus as FirebaseMessageRecord['meta']['readStatus'];
      setMessagesByChat((prev) => {
        const list = prev[chatId];
        if (!list) return prev;
        return {
          ...prev,
          [chatId]: list.map((m) =>
            m.id === messageId
              ? {
                  ...m,
                  meta: { ...m.meta, readStatus, acked: readStatus === 'read' || m.meta.acked },
                }
              : m
          ),
        };
      });
      return;
    }

    if (event === 'cloud_config_updated') {
      if (data.cloudConfig && typeof data.cloudConfig === 'object') {
        const rawCfg = data.cloudConfig as Partial<CloudConfigPayload>;
        setCloudConfig((prev) => ({
          ...prev,
          ...rawCfg,
          tools: Array.isArray(rawCfg.tools)
            ? normalizeServerTools(rawCfg.tools, prev.tools)
            : prev.tools,
          behaviorRules: Array.isArray(rawCfg.behaviorRules)
            ? rawCfg.behaviorRules
            : prev.behaviorRules,
        }));
      }
      if (Array.isArray(data.versions)) setVersions(data.versions as CloudConfigVersion[]);
      if (data.syncStatus) {
        setSyncStatus((prev) => ({
          ...prev,
          ...(data.syncStatus as FirebaseSyncStatus),
          localBridgeUrl: localBridgeUrlRef.current,
          apiAvailable: isApiAvailable(),
        }));
      }
      return;
    }

    if (event === 'alert_added') {
      const item = data as unknown as RealtimeAlertItem;
      setAlerts((prev) => {
        if (prev.some((a) => a.id === item.id)) return prev;
        return [item, ...prev].slice(0, 40);
      });
      return;
    }

    if (event === 'sync_status') {
      setSyncStatus((prev) => ({
        ...prev,
        ...(data as unknown as FirebaseSyncStatus),
        localBridgeUrl: localBridgeUrlRef.current,
        apiAvailable: isApiAvailable(),
      }));
    }
  }, []);

  // Direct Local Bridge probe & pull — strictly guarded by allowLocalBridge / manual trigger
  const syncWithLocalBridge = useCallback(
    async (
      customUrl?: string,
      opts?: { manual?: boolean }
    ): Promise<{ ok: boolean; whatsappReady: boolean; count: number }> => {
      const isManual = Boolean(opts?.manual);
      if (isManual) {
        setAllowLocalBridge(true);
      } else if (!canAutoProbeLocalBridge()) {
        return { ok: false, whatsappReady: false, count: 0 };
      }

      const targetUrl = (customUrl || localBridgeUrlRef.current).trim().replace(/\/$/, '');
      if (!targetUrl) return { ok: false, whatsappReady: false, count: 0 };

      const health = await safeJsonFetch<{
        ok?: boolean;
        isNoaReady?: boolean;
        hotReloadRevision?: number;
      }>(`${targetUrl}/health`, undefined, 2200);

      if (!health.ok || !health.data?.ok) {
        markLocalBridgeResult(false);
        setSyncStatus((prev) => ({
          ...prev,
          localBridgeUrl: targetUrl,
          localBridgeConnected: false,
          localWhatsappReady: false,
        }));
        return { ok: false, whatsappReady: false, count: 0 };
      }

      markLocalBridgeResult(true);

      const liveMsgsRes = await safeJsonFetch<{
        ok?: boolean;
        chats?: FirebaseChatRecord[];
        messages?: FirebaseMessageRecord[];
      }>(`${targetUrl}/api/live-messages?limit=80`, undefined, 3200);

      let mergedCount = 0;
      if (liveMsgsRes.ok && liveMsgsRes.data) {
        if (Array.isArray(liveMsgsRes.data.chats)) {
          for (const remoteChat of liveMsgsRes.data.chats) {
            if (!remoteChat?.chatId) continue;
            setChats((prev) => {
              const exists = prev.find((c) => c.chatId === remoteChat.chatId);
              if (!exists) return [remoteChat, ...prev];
              if ((remoteChat.lastMessageTs || 0) > (exists.lastMessageTs || 0)) {
                return prev.map((c) => (c.chatId === remoteChat.chatId ? { ...c, ...remoteChat } : c));
              }
              return prev;
            });
          }
        }
        if (Array.isArray(liveMsgsRes.data.messages)) {
          for (const m of liveMsgsRes.data.messages) {
            if (!m?.chatId || !m?.id) continue;
            mergedCount += 1;
            setMessagesByChat((prev) => {
              const list = prev[m.chatId] || [];
              if (
                list.some(
                  (x) =>
                    x.id === m.id ||
                    (x.meta?.waMessageId &&
                      m.meta?.waMessageId &&
                      x.meta.waMessageId === m.meta.waMessageId)
                )
              ) {
                return prev;
              }
              return { ...prev, [m.chatId]: [...list, m] };
            });
          }
        }
      }

      setSyncStatus((prev) => ({
        ...prev,
        localBridgeUrl: targetUrl,
        localBridgeConnected: true,
        localWhatsappReady: Boolean(health.data?.isNoaReady),
        lastSyncedAt: getNowILHm(),
        transportLabel: prev.wsConnected
          ? 'WebSocket חי + גשר מקומי'
          : prev.sseConnected
          ? 'SSE חי + גשר מקומי'
          : 'גשר מקומי ישיר (:3001)',
      }));

      return {
        ok: true,
        whatsappReady: Boolean(health.data?.isNoaReady),
        count: mergedCount,
      };
    },
    []
  );

  // Boot connection: checks ensureApiAvailability() once; switches to staticHostMode cleanly on 404
  useEffect(() => {
    let ws: WebSocket | null = null;
    let es: EventSource | null = null;
    let bridgeEs: EventSource | null = null;
    let rtdbTimer: ReturnType<typeof setInterval> | null = null;
    let closed = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let retryDelayMs = 2500;

    const connectLocalBridgeSse = () => {
      if (closed || bridgeEs || !canAutoProbeLocalBridge()) return;
      const targetUrl = localBridgeUrlRef.current.trim().replace(/\/$/, '');
      if (!targetUrl) return;
      syncWithLocalBridge(targetUrl).then((res) => {
        if (!res.ok || closed) return;
        try {
          bridgeEs = new EventSource(`${targetUrl}/api/realtime/stream`);
          bridgeEs.addEventListener('message_added', (ev) => {
            try {
              applyRealtimeEvent('message_added', JSON.parse((ev as MessageEvent).data));
            } catch {}
          });
          bridgeEs.addEventListener('message_status_updated', (ev) => {
            try {
              applyRealtimeEvent('message_status_updated', JSON.parse((ev as MessageEvent).data));
            } catch {}
          });
          bridgeEs.onerror = () => {
            bridgeEs?.close();
            bridgeEs = null;
          };
        } catch {}
      });
    };

    const startDirectRtdbFallback = async () => {
      if (closed) return;
      const res = await pullDirectFromFirebaseRtdb();
      if (closed) return;
      if (res === 'ok') {
        rtdbTimer = setInterval(() => {
          if (!closed) {
            pullDirectFromFirebaseRtdb();
          }
        }, 12000);
      }
      if (canAutoProbeLocalBridge()) {
        connectLocalBridgeSse();
      }
    };

    const connectSseFallback = () => {
      if (closed || !isApiAvailable()) {
        startDirectRtdbFallback();
        return;
      }
      es = new EventSource('/api/realtime/stream');

      const eventNames = [
        'state_sync',
        'chat_updated',
        'message_added',
        'message_status_updated',
        'cloud_config_updated',
        'alert_added',
        'sync_status',
      ];
      for (const evName of eventNames) {
        es.addEventListener(evName, (ev) => {
          retryDelayMs = 2500;
          try {
            const payload = JSON.parse((ev as MessageEvent).data);
            applyRealtimeEvent(evName, payload);
            setSyncStatus((prev) => ({
              ...prev,
              sseConnected: true,
              apiAvailable: true,
              transportLabel: prev.wsConnected ? 'WebSocket חי' : 'SSE + Firebase RTDB',
            }));
          } catch {}
        });
      }

      es.onerror = async () => {
        es?.close();
        es = null;
        const probe = await safeJsonFetch('/api/realtime/health', undefined, 2500);
        if (probe.is404) {
          markApiUnavailable('SSE_404');
          setSyncStatus((prev) => ({
            ...prev,
            sseConnected: false,
            wsConnected: false,
            apiAvailable: false,
            mode: 'offline_browser_cache',
            transportLabel: 'Firebase RTDB ישיר (ללא 404)',
            detail: 'סביבה סטטית — פועל ישירות מול Firebase RTDB ו-Apps Script ללא 404.',
          }));
          startDirectRtdbFallback();
          return;
        }

        if (!closed) {
          retryTimer = setTimeout(connectRealtime, retryDelayMs);
          retryDelayMs = Math.min(15000, Math.round(retryDelayMs * 1.5));
        }
      };
    };

    const connectWebSocket = () => {
      if (closed || !isApiAvailable() || typeof WebSocket === 'undefined') {
        connectSseFallback();
        return;
      }

      try {
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${proto}//${window.location.host}/ws/realtime?client=ui`;
        ws = new WebSocket(wsUrl);
        let opened = false;

        ws.onopen = () => {
          opened = true;
          retryDelayMs = 2500;
          setSyncStatus((prev) => ({
            ...prev,
            wsConnected: true,
            sseConnected: true,
            apiAvailable: true,
            transportLabel: 'WebSocket חי (דו-כיווני)',
          }));
        };

        ws.onmessage = (ev) => {
          try {
            const parsed = JSON.parse(String(ev.data));
            if (parsed?.event && parsed.event !== 'pong') {
              applyRealtimeEvent(parsed.event, parsed.data || {});
            }
          } catch {}
        };

        ws.onclose = () => {
          ws = null;
          setSyncStatus((prev) => ({ ...prev, wsConnected: false }));
          if (closed) return;
          if (!opened) {
            connectSseFallback();
          } else {
            retryTimer = setTimeout(connectRealtime, retryDelayMs);
            retryDelayMs = Math.min(15000, Math.round(retryDelayMs * 1.5));
          }
        };

        ws.onerror = () => {
          // Handled cleanly in onclose
        };
      } catch {
        connectSseFallback();
      }
    };

    const connectRealtime = async () => {
      if (closed) return;
      try {
        const available = await ensureApiAvailability();
        if (!available) {
          setSyncStatus((prev) => ({
            ...prev,
            apiAvailable: false,
            wsConnected: false,
            sseConnected: false,
            mode: 'offline_browser_cache',
            transportLabel: 'Firebase RTDB ישיר + GAS (Static Host)',
            detail: 'שרת /api אינו פעיל בסביבה זו — מסנכרן ישירות מול Firebase RTDB ו-Apps Script.',
          }));
          await startDirectRtdbFallback();
          return;
        }

        connectWebSocket();
        if (canAutoProbeLocalBridge()) {
          connectLocalBridgeSse();
        }
      } finally {
        if (!closed) setIsInitialSyncing(false);
      }
    };

    connectRealtime();

    return () => {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (rtdbTimer) clearInterval(rtdbTimer);
      ws?.close();
      es?.close();
      bridgeEs?.close();
    };
  }, [applyRealtimeEvent, pullDirectFromFirebaseRtdb, syncWithLocalBridge]);

  const updateChatSettings = useCallback(
    async (
      chatId: string,
      patch: { workMode?: ChatWorkMode; parallelRule?: ParallelInterventionRule; markRead?: boolean }
    ): Promise<{ ok: boolean; error?: string }> => {
      setLastRbacError(null);
      if ((patch.workMode || patch.parallelRule) && !operator.canTakeoverChat) {
        const msg = `נחסם ע"י RBAC: לפרופיל ${operator.name} אין הרשאה לשנות מצב השתלטות/כתיבה מקבילית.`;
        setLastRbacError(msg);
        return { ok: false, error: msg };
      }

      setChats((prev) =>
        prev.map((c) =>
          c.chatId === chatId
            ? {
                ...c,
                ...(patch.workMode ? { workMode: patch.workMode } : {}),
                ...(patch.parallelRule ? { parallelRule: patch.parallelRule } : {}),
                ...(patch.markRead ? { unreadCount: 0 } : {}),
              }
            : c
        )
      );

      // Push directly to local bridge ONLY if it is confirmed reachable
      const snap = getTransportSnapshot();
      const bridgeUrl = localBridgeUrlRef.current.trim().replace(/\/$/, '');
      if (snap.localBridgeReachable && bridgeUrl && (patch.workMode || patch.parallelRule)) {
        safeJsonFetch(
          `${bridgeUrl}/api/chat-mode`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chatId, ...patch }),
          },
          2000
        ).catch(() => {});
      }

      if (isApiAvailable()) {
        const res = await safeJsonFetch<{ ok?: boolean; error?: string; message?: string; chat?: FirebaseChatRecord }>(
          `/api/chats/${encodeURIComponent(chatId)}`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...patch, operatorPhone: operator.phone }),
          }
        );
        if (!res.is404) {
          if (!res.ok && res.status === 403) {
            const msg = res.data?.message || res.data?.error || 'אין הרשאה';
            setLastRbacError(msg);
            return { ok: false, error: msg };
          }
          if (res.ok) return { ok: true };
        }
      }

      // Direct Firebase RTDB fallback when /api is unavailable
      const targetChat = chats.find((c) => c.chatId === chatId);
      if (targetChat) {
        await putFirebaseRtdbDirect(rtdbUrlRef.current, `chats/${sanitizeFirebaseKey(chatId)}`, {
          ...targetChat,
          ...patch,
          ...(patch.markRead ? { unreadCount: 0 } : {}),
        });
      }
      return { ok: true };
    },
    [operator, chats]
  );

  const sendMessage = useCallback(
    async (
      opts: SendMessageOptions
    ): Promise<{ ok: boolean; error?: string; message?: FirebaseMessageRecord; deliveredToBridge?: boolean }> => {
      setLastRbacError(null);
      if (opts.role === 'rami' && !operator.canSendManual) {
        const msg = `נחסם ע"י RBAC: רק ראמי מורשה לשלוח הודעות ידניות מלוח זה.`;
        setLastRbacError(msg);
        return { ok: false, error: msg };
      }

      const snap = getTransportSnapshot();

      if (isApiAvailable()) {
        const res = await safeJsonFetch<{
          ok?: boolean;
          error?: string;
          message?: FirebaseMessageRecord;
          bridgePushActive?: boolean;
        }>(`/api/chats/${encodeURIComponent(opts.chatId)}/messages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...opts,
            operatorPhone: operator.phone,
          }),
        });

        if (!res.is404) {
          if (!res.ok && res.status === 403) {
            const errMsg =
              typeof res.data?.message === 'string'
                ? res.data.message
                : typeof res.data?.error === 'string'
                ? res.data.error
                : 'נחסם ע"י RBAC';
            setLastRbacError(errMsg);
            return { ok: false, error: errMsg };
          }
          if (res.ok && res.data?.message) {
            let delivered = Boolean(res.data.bridgePushActive);
            if (opts.role === 'rami' && !delivered && snap.localBridgeReachable && localBridgeUrlRef.current) {
              const direct = await safeJsonFetch(
                `${localBridgeUrlRef.current}/api/send-manual`,
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    chatId: opts.chatId,
                    text: opts.text,
                    senderName: opts.senderName || operator.name,
                  }),
                },
                2500
              );
              delivered = direct.ok;
            }
            return { ok: true, message: res.data.message, deliveredToBridge: delivered };
          }
        }
      }

      // Direct Firebase RTDB + verified local bridge fallback
      const nowTs = Date.now();
      const nowHm = getNowILHm();
      const fallbackMsg: FirebaseMessageRecord = {
        id: `local-${nowTs}-${Math.random().toString(36).slice(2, 5)}`,
        chatId: opts.chatId,
        text: opts.text,
        meta: {
          sender: opts.senderName || operator.name,
          role: opts.role,
          timestamp: nowHm,
          ts: nowTs,
          readStatus: opts.role === 'customer' ? 'delivered' : 'sent',
          acked: true,
          source: opts.source || (opts.role === 'rami' ? 'ראמי ידני' : 'גיבוי מקומי'),
          chatType: opts.chatId.includes('@g.us') ? 'dispatch_group' : 'private',
          blocked: Boolean(opts.blocked),
          blockReason: opts.blockReason,
        },
        productCard: opts.productCard,
        trace: opts.trace,
      };

      setMessagesByChat((prev) => ({
        ...prev,
        [opts.chatId]: [...(prev[opts.chatId] || []), fallbackMsg],
      }));
      setChats((prev) =>
        prev.map((c) =>
          c.chatId === opts.chatId
            ? {
                ...c,
                lastMessageText: fallbackMsg.text,
                lastMessageAt: nowHm,
                lastMessageTs: nowTs,
                lastMessageSource: fallbackMsg.meta.source,
                unreadCount: opts.role === 'customer' ? (c.unreadCount || 0) + 1 : 0,
              }
            : c
        )
      );

      let directOk = false;
      if (opts.role === 'rami' && snap.localBridgeReachable && localBridgeUrlRef.current) {
        const direct = await safeJsonFetch(
          `${localBridgeUrlRef.current}/api/send-manual`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chatId: opts.chatId,
              text: opts.text,
              senderName: opts.senderName || operator.name,
            }),
          },
          2500
        );
        directOk = direct.ok;
      }

      const safeChatKey = sanitizeFirebaseKey(opts.chatId);
      await putFirebaseRtdbDirect(rtdbUrlRef.current, `messages/${safeChatKey}/${fallbackMsg.id}`, fallbackMsg);
      if (opts.role === 'rami' && !directOk) {
        const outId = `out-${nowTs}`;
        await putFirebaseRtdbDirect(rtdbUrlRef.current, `outbox/${outId}`, {
          id: outId,
          chatId: opts.chatId,
          text: opts.text,
          senderName: opts.senderName || operator.name,
          role: 'rami',
          status: 'pending',
          createdAt: nowTs,
        });
      }

      return { ok: true, message: fallbackMsg, deliveredToBridge: directOk };
    },
    [operator]
  );

  const saveCloudConfig = useCallback(
    async (payload: {
      tools: ServerToolDef[];
      behaviorRules: BehaviorRuleDef[];
      systemPrompt: string;
      hotReloadEnabled: boolean;
      noaAutoReplyEnabled?: boolean;
      defaultParallelRule: ParallelInterventionRule;
      menuDesign?: MenuDesignConfig;
      diffSummary: string;
    }): Promise<{ ok: boolean; error?: string; hotReloadRevision?: number }> => {
      setLastRbacError(null);
      if (!operator.canEditCloud) {
        const msg = `נחסם ע"י RBAC: לפרופיל ${operator.name} אין הרשאת עריכת ענן ושמירת גרסאות.`;
        setLastRbacError(msg);
        return { ok: false, error: msg };
      }

      const nextAutoReply =
        typeof payload.noaAutoReplyEnabled === 'boolean'
          ? payload.noaAutoReplyEnabled
          : cloudConfigRef.current.noaAutoReplyEnabled ?? true;

      const snap = getTransportSnapshot();
      if (snap.localBridgeReachable && localBridgeUrlRef.current) {
        safeJsonFetch(
          `${localBridgeUrlRef.current}/api/hot-reload-apply`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...payload,
              noaAutoReplyEnabled: nextAutoReply,
            }),
          },
          2000
        ).catch(() => {});
      }

      if (isApiAvailable()) {
        const res = await safeJsonFetch<{
          ok?: boolean;
          error?: string;
          message?: string;
          hotReloadRevision?: number;
        }>('/api/cloud-config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            noaAutoReplyEnabled: nextAutoReply,
            operatorPhone: operator.phone,
            operatorName: operator.name,
          }),
        });

        if (!res.is404) {
          if (!res.ok) {
            const msg = res.data?.message || res.data?.error || 'שמירה נכשלה';
            setLastRbacError(msg);
            return { ok: false, error: msg };
          }
          return { ok: true, hotReloadRevision: res.data?.hotReloadRevision };
        }
      }

      const nextRev = (syncStatus.hotReloadRevision || 1) + 1;
      const nextCfg: CloudConfigPayload = {
        tools: payload.tools,
        behaviorRules: payload.behaviorRules,
        systemPrompt: payload.systemPrompt,
        hotReloadEnabled: payload.hotReloadEnabled,
        noaAutoReplyEnabled: nextAutoReply,
        defaultParallelRule: payload.defaultParallelRule,
        menuDesign: payload.menuDesign ?? cloudConfigRef.current.menuDesign,
      };
      setCloudConfig(nextCfg);
      setSyncStatus((prev) => ({
        ...prev,
        hotReloadRevision: nextRev,
        lastSyncedAt: getNowILHm(),
      }));
      await putFirebaseRtdbDirect(rtdbUrlRef.current, 'cloudConfig/current', {
        ...nextCfg,
        hotReloadRevision: nextRev,
        updatedAt: new Date().toISOString(),
      });
      return { ok: true, hotReloadRevision: nextRev };
    },
    [operator, syncStatus.hotReloadRevision]
  );

  const toggleGlobalNoaAutoReply = useCallback(
    async (enabled: boolean) => {
      const current = cloudConfigRef.current;
      return saveCloudConfig({
        tools: current.tools,
        behaviorRules: current.behaviorRules,
        systemPrompt: current.systemPrompt,
        hotReloadEnabled: current.hotReloadEnabled,
        noaAutoReplyEnabled: enabled,
        defaultParallelRule: current.defaultParallelRule,
        diffSummary: enabled
          ? 'הפעלת מענה אוטומטי של נועה בכל השיחות הפרטיות'
          : 'השהיית מענה אוטומטי של נועה (האזנה בלבד)',
      });
    },
    [saveCloudConfig]
  );

  const rollbackVersion = useCallback(
    async (versionId: string): Promise<{ ok: boolean; error?: string }> => {
      setLastRbacError(null);
      if (!operator.canRollback) {
        const msg = `נחסם ע"י RBAC: לפרופיל ${operator.name} אין הרשאת Rollback.`;
        setLastRbacError(msg);
        return { ok: false, error: msg };
      }

      if (isApiAvailable()) {
        const res = await safeJsonFetch<{ ok?: boolean; error?: string; message?: string }>(
          '/api/cloud-config/rollback',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              versionId,
              operatorPhone: operator.phone,
              operatorName: operator.name,
            }),
          }
        );

        if (!res.is404) {
          if (!res.ok) {
            const msg = res.data?.message || res.data?.error || 'Rollback נכשל';
            setLastRbacError(msg);
            return { ok: false, error: msg };
          }
          return { ok: true };
        }
      }

      const target = versions.find((v) => v.versionId === versionId);
      if (!target) return { ok: false, error: 'VERSION_NOT_FOUND' };
      const restoredCfg: CloudConfigPayload = {
        tools: normalizeServerTools(target.tools, INITIAL_TOOLS),
        behaviorRules: asArray(target.behaviorRules, INITIAL_BEHAVIOR_RULES),
        systemPrompt: target.systemPrompt,
        hotReloadEnabled: target.hotReloadEnabled,
        noaAutoReplyEnabled: target.noaAutoReplyEnabled ?? true,
        defaultParallelRule: target.defaultParallelRule,
        menuDesign: target.menuDesign,
      };
      setCloudConfig(restoredCfg);
      await putFirebaseRtdbDirect(rtdbUrlRef.current, 'cloudConfig/current', {
        ...restoredCfg,
        updatedAt: new Date().toISOString(),
      });
      return { ok: true };
    },
    [operator, versions]
  );

  return {
    chats,
    messagesByChat,
    alerts,
    cloudConfig,
    versions,
    syncStatus,
    isInitialSyncing,
    localBridgeUrl,
    setLocalBridgeUrl,
    syncWithLocalBridge,
    setAllowLocalBridge,
    lastRbacError,
    clearRbacError: () => setLastRbacError(null),
    updateChatSettings,
    sendMessage,
    saveCloudConfig,
    toggleGlobalNoaAutoReply,
    rollbackVersion,
  };
}
