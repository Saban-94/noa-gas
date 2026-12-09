import { useCallback, useEffect, useRef, useState } from 'react';
import {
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

export function playSoftNotificationTone(enabled: boolean) {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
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

export function useFirebaseRealtimeLayer(operator: OperatorProfile, soundEnabled: boolean) {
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
      defaultParallelRule: 'silent_when_rami_writes',
    },
  ]);

  const [syncStatus, setSyncStatus] = useState<FirebaseSyncStatus>({
    mode: 'local_server_fallback',
    rtdbUrl: 'https://saban-ai-drive-default-rtdb.europe-west1.firebasedatabase.app',
    lastSyncedAt: 'מתחבר...',
    detail: 'מתחבר לשכבת ה-Real-time...',
    sseConnected: false,
    hotReloadRevision: 1,
  });

  const [lastRbacError, setLastRbacError] = useState<string | null>(null);
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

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

  // Connect live SSE stream to FirebaseRealtimeLayer bridge
  useEffect(() => {
    let es: EventSource | null = null;
    let closed = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closed) return;
      es = new EventSource('/api/realtime/stream');

      es.addEventListener('state_sync', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data);
          if (Array.isArray(data.chats)) setChats(data.chats);
          if (data.messages) setMessagesByChat(data.messages);
          if (Array.isArray(data.alerts)) setAlerts(data.alerts);
          if (data.cloudConfig) setCloudConfig(data.cloudConfig);
          if (Array.isArray(data.versions)) setVersions(data.versions);
          if (data.firebaseSyncStatus) {
            setSyncStatus({ ...data.firebaseSyncStatus, sseConnected: true });
          }
        } catch {
          // ignore malformed frame
        }
      });

      es.addEventListener('chat_updated', (ev) => {
        try {
          const { chat, messages } = JSON.parse((ev as MessageEvent).data);
          if (chat) {
            setChats((prev) => prev.map((c) => (c.chatId === chat.chatId ? chat : c)));
          }
          if (chat && Array.isArray(messages)) {
            setMessagesByChat((prev) => ({ ...prev, [chat.chatId]: messages }));
          }
        } catch {}
      });

      es.addEventListener('message_added', (ev) => {
        try {
          const { chatId, message, chat } = JSON.parse((ev as MessageEvent).data);
          if (message && chatId) {
            setMessagesByChat((prev) => {
              const existing = prev[chatId] || [];
              if (existing.some((m) => m.id === message.id)) return prev;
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
        } catch {}
      });

      es.addEventListener('message_status_updated', (ev) => {
        try {
          const { chatId, messageId, readStatus } = JSON.parse((ev as MessageEvent).data);
          setMessagesByChat((prev) => {
            const list = prev[chatId];
            if (!list) return prev;
            return {
              ...prev,
              [chatId]: list.map((m) =>
                m.id === messageId
                  ? { ...m, meta: { ...m.meta, readStatus, acked: readStatus === 'read' || m.meta.acked } }
                  : m
              ),
            };
          });
        } catch {}
      });

      es.addEventListener('cloud_config_updated', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data);
          if (data.cloudConfig) setCloudConfig(data.cloudConfig);
          if (Array.isArray(data.versions)) setVersions(data.versions);
          if (data.syncStatus) {
            setSyncStatus({ ...data.syncStatus, sseConnected: true });
          }
        } catch {}
      });

      es.addEventListener('alert_added', (ev) => {
        try {
          const item = JSON.parse((ev as MessageEvent).data) as RealtimeAlertItem;
          setAlerts((prev) => {
            if (prev.some((a) => a.id === item.id)) return prev;
            return [item, ...prev].slice(0, 40);
          });
        } catch {}
      });

      es.addEventListener('sync_status', (ev) => {
        try {
          const status = JSON.parse((ev as MessageEvent).data);
          setSyncStatus({ ...status, sseConnected: true });
        } catch {}
      });

      es.onerror = () => {
        es?.close();
        setSyncStatus((prev) => ({
          ...prev,
          sseConnected: false,
          mode: 'offline_browser_cache',
          detail: 'מנותק זמנית משרת השידור — מנסה להתחבר מחדש...',
        }));
        if (!closed) {
          retryTimer = setTimeout(connect, 2500);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      es?.close();
    };
  }, []);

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

      try {
        const res = await fetch(`/api/chats/${encodeURIComponent(chatId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...patch, operatorPhone: operator.phone }),
        });
        const data = await res.json();
        if (!res.ok) {
          setLastRbacError(data.message || data.error);
          return { ok: false, error: data.message || data.error };
        }
        return { ok: true };
      } catch {
        // Offline local fallback update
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
        return { ok: true };
      }
    },
    [operator]
  );

  const sendMessage = useCallback(
    async (opts: SendMessageOptions): Promise<{ ok: boolean; error?: string; message?: FirebaseMessageRecord }> => {
      setLastRbacError(null);
      if (opts.role === 'rami' && !operator.canSendManual) {
        const msg = `נחסם ע"י RBAC: רק ראמי מורשה לשלוח הודעות ידניות מלוח זה.`;
        setLastRbacError(msg);
        return { ok: false, error: msg };
      }

      try {
        const res = await fetch(`/api/chats/${encodeURIComponent(opts.chatId)}/messages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...opts,
            operatorPhone: operator.phone,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setLastRbacError(data.message || data.error);
          return { ok: false, error: data.message || data.error };
        }
        return { ok: true, message: data.message };
      } catch {
        const now = new Date();
        const fallbackMsg: FirebaseMessageRecord = {
          id: `local-${Date.now()}`,
          chatId: opts.chatId,
          text: opts.text,
          meta: {
            sender: opts.senderName || operator.name,
            role: opts.role,
            timestamp: now.toTimeString().slice(0, 5),
            ts: Date.now(),
            readStatus: 'sent',
            acked: true,
            source: opts.source || 'גיבוי מקומי',
            chatType: opts.chatId.includes('@g.us') ? 'dispatch_group' : 'private',
          },
          productCard: opts.productCard,
          trace: opts.trace,
        };
        setMessagesByChat((prev) => ({
          ...prev,
          [opts.chatId]: [...(prev[opts.chatId] || []), fallbackMsg],
        }));
        return { ok: true, message: fallbackMsg };
      }
    },
    [operator]
  );

  const saveCloudConfig = useCallback(
    async (payload: {
      tools: ServerToolDef[];
      behaviorRules: BehaviorRuleDef[];
      systemPrompt: string;
      hotReloadEnabled: boolean;
      defaultParallelRule: ParallelInterventionRule;
      diffSummary: string;
    }): Promise<{ ok: boolean; error?: string; hotReloadRevision?: number }> => {
      setLastRbacError(null);
      if (!operator.canEditCloud) {
        const msg = `נחסם ע"י RBAC: לפרופיל ${operator.name} אין הרשאת עריכת ענן ושמירת גרסאות.`;
        setLastRbacError(msg);
        return { ok: false, error: msg };
      }

      const res = await fetch('/api/cloud-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          operatorPhone: operator.phone,
          operatorName: operator.name,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLastRbacError(data.message || data.error);
        return { ok: false, error: data.message || data.error };
      }
      return { ok: true, hotReloadRevision: data.hotReloadRevision };
    },
    [operator]
  );

  const rollbackVersion = useCallback(
    async (versionId: string): Promise<{ ok: boolean; error?: string }> => {
      setLastRbacError(null);
      if (!operator.canRollback) {
        const msg = `נחסם ע"י RBAC: לפרופיל ${operator.name} אין הרשאת Rollback.`;
        setLastRbacError(msg);
        return { ok: false, error: msg };
      }

      const res = await fetch('/api/cloud-config/rollback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          versionId,
          operatorPhone: operator.phone,
          operatorName: operator.name,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLastRbacError(data.message || data.error);
        return { ok: false, error: data.message || data.error };
      }
      return { ok: true };
    },
    [operator]
  );

  return {
    chats,
    messagesByChat,
    alerts,
    cloudConfig,
    versions,
    syncStatus,
    lastRbacError,
    clearRbacError: () => setLastRbacError(null),
    updateChatSettings,
    sendMessage,
    saveCloudConfig,
    rollbackVersion,
  };
}
