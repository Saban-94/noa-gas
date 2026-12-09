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
  MessageRole,
  OperatorProfile,
  ParallelInterventionRule,
  RealtimeAlertItem,
  ServerToolDef,
} from '../types/studio';

const LOCAL_REALTIME_CACHE_KEY = 'noa_gas_canvas_v2_realtime_cache';
const LOCAL_BRIDGE_URL_KEY = 'noa_gas_local_bridge_url';

function sanitizeFirebaseKey(key: string): string {
  return String(key || '').replace(/[.#$\[\]]/g, '_');
}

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

async function safeJsonFetch<T = Record<string, unknown>>(
  url: string,
  options?: RequestInit,
  timeoutMs = 5000
): Promise<{ ok: boolean; status: number; is404: boolean; data: T | null; error?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const ct = res.headers.get('content-type') || '';
    if (res.status === 404) {
      return { ok: false, status: 404, is404: true, data: null, error: 'HTTP_404' };
    }
    if (!ct.includes('application/json')) {
      return {
        ok: false,
        status: res.status,
        is404: res.ok && ct.includes('text/html'),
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

async function putFirebaseDirect(rtdbUrl: string, subPath: string, payload: unknown): Promise<boolean> {
  if (!rtdbUrl) return false;
  const cleanBase = rtdbUrl.replace(/\/$/, '');
  const cleanPath = subPath.replace(/^\//, '');
  try {
    const res = await fetch(`${cleanBase}/${cleanPath}.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(4000),
    });
    return res.ok;
  } catch {
    return false;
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

  const lines = [
    `=== היסטוריית שיחה: ${chat.name} (${chat.phone}) ===`,
    `סוג: ${chat.chatType === 'dispatch_group' ? 'קבוצת סידור' : 'שיחה פרטית'} | מצב עבודה: ${chat.workMode}`,
    '============================================================',
    '',
    ...messages.map(
      (m) =>
        `[${m.meta.timestamp}] ${m.meta.sender} (${m.meta.source}) [${m.meta.readStatus}]:\n${m.text}\n`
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
        if (parsed.messagesByChat) return parsed.messagesByChat;
      }
    } catch {}
    return INITIAL_FIREBASE_MESSAGES;
  });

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

  const [syncStatus, setSyncStatus] = useState<FirebaseSyncStatus>({
    mode: 'local_server_fallback',
    rtdbUrl,
    lastSyncedAt: 'מתחבר...',
    detail: 'בודק זמינות שרת Real-time...',
    sseConnected: false,
    wsConnected: false,
    localBridgeUrl: 'http://localhost:3001',
    localBridgeConnected: false,
    localWhatsappReady: false,
    apiAvailable: true,
    transportLabel: 'בודק ערוצים...',
    hotReloadRevision: 1,
  });

  const [lastRbacError, setLastRbacError] = useState<string | null>(null);
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;
  const apiAvailableRef = useRef(true);
  const cloudConfigRef = useRef(cloudConfig);
  cloudConfigRef.current = cloudConfig;
  const localBridgeUrlRef = useRef(localBridgeUrl);
  localBridgeUrlRef.current = localBridgeUrl;
  const rtdbUrlRef = useRef(rtdbUrl);
  rtdbUrlRef.current = rtdbUrl;

  const setLocalBridgeUrl = useCallback((url: string) => {
    const clean = url.trim().replace(/\/$/, '') || 'http://localhost:3001';
    setLocalBridgeUrlState(clean);
    try {
      localStorage.setItem(LOCAL_BRIDGE_URL_KEY, clean);
    } catch {}
    setSyncStatus((prev) => ({ ...prev, localBridgeUrl: clean }));
  }, []);

  // Save lightweight fallback cache in localStorage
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

  const applyRealtimeEvent = useCallback((event: string, data: Record<string, unknown>) => {
    if (event === 'state_sync') {
      if (Array.isArray(data.chats)) setChats(data.chats as FirebaseChatRecord[]);
      if (data.messages) {
        setMessagesByChat(data.messages as Record<string, FirebaseMessageRecord[]>);
      }
      if (Array.isArray(data.alerts)) setAlerts(data.alerts as RealtimeAlertItem[]);
      if (data.cloudConfig) setCloudConfig(data.cloudConfig as CloudConfigPayload);
      if (Array.isArray(data.versions)) setVersions(data.versions as CloudConfigVersion[]);
      if (data.firebaseSyncStatus) {
        const fs = data.firebaseSyncStatus as FirebaseSyncStatus;
        setSyncStatus((prev) => ({
          ...prev,
          ...fs,
          localBridgeUrl: localBridgeUrlRef.current,
          apiAvailable: true,
        }));
      }
      return;
    }

    if (event === 'chat_updated') {
      const chat = data.chat as FirebaseChatRecord | undefined;
      const messages = data.messages as FirebaseMessageRecord[] | undefined;
      if (chat) {
        setChats((prev) => prev.map((c) => (c.chatId === chat.chatId ? chat : c)));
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
      if (data.cloudConfig) setCloudConfig(data.cloudConfig as CloudConfigPayload);
      if (Array.isArray(data.versions)) setVersions(data.versions as CloudConfigVersion[]);
      if (data.syncStatus) {
        setSyncStatus((prev) => ({
          ...prev,
          ...(data.syncStatus as FirebaseSyncStatus),
          localBridgeUrl: localBridgeUrlRef.current,
          apiAvailable: true,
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
        apiAvailable: true,
      }));
    }
  }, []);

  // Direct Local Bridge probe & pull (noa_server_v2.mjs on :3001 or custom URL)
  const syncWithLocalBridge = useCallback(
    async (customUrl?: string): Promise<{ ok: boolean; whatsappReady: boolean; count: number }> => {
      const targetUrl = (customUrl || localBridgeUrlRef.current).trim().replace(/\/$/, '');
      if (!targetUrl) return { ok: false, whatsappReady: false, count: 0 };

      const health = await safeJsonFetch<{
        ok?: boolean;
        isNoaReady?: boolean;
        hotReloadRevision?: number;
      }>(`${targetUrl}/health`, undefined, 2500);

      if (!health.ok || !health.data?.ok) {
        setSyncStatus((prev) => ({
          ...prev,
          localBridgeUrl: targetUrl,
          localBridgeConnected: false,
          localWhatsappReady: false,
        }));
        return { ok: false, whatsappReady: false, count: 0 };
      }

      const liveMsgsRes = await safeJsonFetch<{
        ok?: boolean;
        chats?: FirebaseChatRecord[];
        messages?: FirebaseMessageRecord[];
      }>(`${targetUrl}/api/live-messages?limit=80`, undefined, 3500);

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

  // Connect live WebSocket + SSE with strict 404 circuit-breaker (never loops on 404)
  useEffect(() => {
    let ws: WebSocket | null = null;
    let es: EventSource | null = null;
    let bridgeEs: EventSource | null = null;
    let closed = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let retryDelayMs = 2500;

    const connectLocalBridgeSse = () => {
      if (closed || bridgeEs) return;
      const targetUrl = localBridgeUrlRef.current.trim().replace(/\/$/, '');
      if (!targetUrl) return;
      // Only attach direct SSE to local bridge if we verified its /health is reachable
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
        } catch {
          // Ignore CORS/unsupported SSE on older local build
        }
      });
    };

    const connectSseFallback = () => {
      if (closed || !apiAvailableRef.current) return;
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
        // Verify whether /api/realtime/health is 404 before scheduling retry (prevents 404 loop!)
        const probe = await safeJsonFetch('/api/realtime/health', undefined, 2500);
        if (probe.is404) {
          apiAvailableRef.current = false;
          setSyncStatus((prev) => ({
            ...prev,
            sseConnected: false,
            wsConnected: false,
            apiAvailable: false,
            mode: 'offline_browser_cache',
            transportLabel: 'מצב Firebase/גשר מקומי (ללא תלות ב-/api)',
            detail: 'סנכרון שרת /api אינו זמין בסביבה זו — פועל ישירות מול גשר מקומי ומטמון ללא שגיאות 404.',
          }));
          connectLocalBridgeSse();
          return;
        }

        setSyncStatus((prev) => ({
          ...prev,
          sseConnected: false,
          mode: 'offline_browser_cache',
          detail: 'מנותק זמנית משרת השידור — מתחבר מחדש...',
        }));
        if (!closed) {
          retryTimer = setTimeout(connectRealtime, retryDelayMs);
          retryDelayMs = Math.min(15000, Math.round(retryDelayMs * 1.5));
        }
      };
    };

    const connectWebSocket = () => {
      if (closed || !apiAvailableRef.current || typeof WebSocket === 'undefined') {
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
            // Fall back cleanly to SSE if WS upgrade isn't supported by upstream proxy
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
      const health = await safeJsonFetch<{ ok?: boolean; localBridgeConnected?: boolean; localWhatsappReady?: boolean }>(
        '/api/realtime/health',
        undefined,
        3500
      );

      if (health.is404) {
        apiAvailableRef.current = false;
        setSyncStatus((prev) => ({
          ...prev,
          apiAvailable: false,
          wsConnected: false,
          sseConnected: false,
          mode: 'offline_browser_cache',
          transportLabel: 'גשר מקומי ישיר + Firebase RTDB (ללא 404)',
          detail: 'נתיב /api אינו זמין בדפדפן זה — עבר אוטומטית לסנכרון ישיר מול גשר מקומי ומטמון.',
        }));
        connectLocalBridgeSse();
        return;
      }

      if (health.ok) {
        apiAvailableRef.current = true;
        connectWebSocket();
        // Also gently probe direct local bridge once if server doesn't report a connected WS bridge yet
        if (!health.data?.localBridgeConnected) {
          connectLocalBridgeSse();
        }
        return;
      }

      // Network timeout or restart: fall back cleanly without spam
      connectSseFallback();
    };

    connectRealtime();

    return () => {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      ws?.close();
      es?.close();
      bridgeEs?.close();
    };
  }, [applyRealtimeEvent, syncWithLocalBridge]);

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

      // Optimistic immediate UI update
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

      // Push directly to local bridge if connected (dual path)
      const bridgeUrl = localBridgeUrlRef.current.trim().replace(/\/$/, '');
      if (bridgeUrl && (patch.workMode || patch.parallelRule)) {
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

      if (apiAvailableRef.current) {
        const res = await safeJsonFetch<{ ok?: boolean; error?: string; message?: string; chat?: FirebaseChatRecord }>(
          `/api/chats/${encodeURIComponent(chatId)}`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...patch, operatorPhone: operator.phone }),
          }
        );
        if (res.is404) {
          apiAvailableRef.current = false;
        } else if (!res.ok && res.status === 403) {
          const msg = res.data?.message || res.data?.error || 'אין הרשאה';
          setLastRbacError(msg);
          return { ok: false, error: msg };
        } else if (res.ok) {
          return { ok: true };
        }
      }

      // Direct Firebase RTDB fallback when /api is unavailable
      const targetChat = chats.find((c) => c.chatId === chatId);
      if (targetChat) {
        await putFirebaseDirect(rtdbUrlRef.current, `chats/${sanitizeFirebaseKey(chatId)}`, {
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

      let serverDeliveredBridge = false;
      if (apiAvailableRef.current) {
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

        if (res.is404) {
          apiAvailableRef.current = false;
        } else if (!res.ok && res.status === 403) {
          const errMsg =
            typeof res.data?.message === 'string'
              ? res.data.message
              : typeof res.data?.error === 'string'
              ? res.data.error
              : 'נחסם ע"י RBAC';
          setLastRbacError(errMsg);
          return { ok: false, error: errMsg };
        } else if (res.ok && res.data?.message) {
          serverDeliveredBridge = Boolean(res.data.bridgePushActive);
          // If server did not have an active WS bridge, also try direct local bridge on browser CORS
          if (opts.role === 'rami' && !serverDeliveredBridge && localBridgeUrlRef.current) {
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
            serverDeliveredBridge = direct.ok;
          }
          return {
            ok: true,
            message: res.data.message,
            deliveredToBridge: serverDeliveredBridge,
          };
        }
      }

      // 404 / Offline / Direct Local Bridge + Firebase RTDB fallback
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
      if (opts.role === 'rami' && localBridgeUrlRef.current) {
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
      await putFirebaseDirect(rtdbUrlRef.current, `messages/${safeChatKey}/${fallbackMsg.id}`, fallbackMsg);
      if (opts.role === 'rami' && !directOk) {
        const outId = `out-${nowTs}`;
        await putFirebaseDirect(rtdbUrlRef.current, `outbox/${outId}`, {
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

      // Also push directly to connected local bridge if reachable
      if (localBridgeUrlRef.current) {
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

      if (apiAvailableRef.current) {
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
        apiAvailableRef.current = false;
      }

      // Clean 404 / Firebase RTDB direct fallback
      const nextRev = (syncStatus.hotReloadRevision || 1) + 1;
      const nextCfg: CloudConfigPayload = {
        tools: payload.tools,
        behaviorRules: payload.behaviorRules,
        systemPrompt: payload.systemPrompt,
        hotReloadEnabled: payload.hotReloadEnabled,
        noaAutoReplyEnabled: nextAutoReply,
        defaultParallelRule: payload.defaultParallelRule,
      };
      setCloudConfig(nextCfg);
      setSyncStatus((prev) => ({
        ...prev,
        hotReloadRevision: nextRev,
        lastSyncedAt: getNowILHm(),
      }));
      await putFirebaseDirect(rtdbUrlRef.current, 'cloudConfig/current', {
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

      if (apiAvailableRef.current) {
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
        apiAvailableRef.current = false;
      }

      const target = versions.find((v) => v.versionId === versionId);
      if (!target) return { ok: false, error: 'VERSION_NOT_FOUND' };
      const restoredCfg: CloudConfigPayload = {
        tools: target.tools,
        behaviorRules: target.behaviorRules,
        systemPrompt: target.systemPrompt,
        hotReloadEnabled: target.hotReloadEnabled,
        noaAutoReplyEnabled: target.noaAutoReplyEnabled ?? true,
        defaultParallelRule: target.defaultParallelRule,
      };
      setCloudConfig(restoredCfg);
      await putFirebaseDirect(rtdbUrlRef.current, 'cloudConfig/current', {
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
    localBridgeUrl,
    setLocalBridgeUrl,
    syncWithLocalBridge,
    lastRbacError,
    clearRbacError: () => setLastRbacError(null),
    updateChatSettings,
    sendMessage,
    saveCloudConfig,
    toggleGlobalNoaAutoReply,
    rollbackVersion,
  };
}
