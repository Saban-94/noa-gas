import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  clearGoogleAccessToken,
  db,
  getGoogleAccessToken,
  handleFirestoreError,
  logoutFirebaseUser,
  OperationType,
  sanitizeFirestoreId,
  signInWithGoogle,
  truncateForBlueprint,
} from '../firebase';
import {
  DEFAULT_NOA_LIVE_CONFIG,
  INITIAL_CALENDAR_EVENTS,
  INITIAL_CONTACT_MEMORIES,
  INITIAL_HANDOFF_INQUIRIES,
  INITIAL_NOA_TASKS,
} from '../data/noaServer2Defaults';
import type {
  ContextScope,
  HandoffInquiry,
  NoaLiveConfig,
  NoaTaskRecord,
  OperationalStatusTag,
  RamiCalendarEvent,
  WhatsappContactMemory,
} from '../types/studio';
import { isApiAvailable, safeJsonFetch } from './clientTransport';
import {
  createRamiGoogleCalendarEvent,
  fetchRamiGoogleCalendarEvents,
  RAMI_CALENDAR_EMAIL,
} from './googleCalendarService';
import { asArray, normalizeNoaLiveConfig } from '../utils/safeArrays';

const OPS_LOCAL_CACHE_KEY = 'noa_workspace_ops_cache_v1';
const NOA_CONFIG_LOCAL_CACHE_KEY = 'noa_live_server_config_v1';

const BOOTSTRAP_ADMIN_EMAILS = new Set(['hsaban2025@gmail.com', 'rami.msarwa1@gmail.com']);

function toIsoSafe(val: unknown): string {
  if (typeof val === 'string' && val) return val;
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    try {
      return (val as { toDate: () => Date }).toDate().toISOString();
    } catch {}
  }
  return new Date().toISOString();
}

export function normalizePhoneKey(rawPhoneOrChatId: string): string {
  const digits = String(rawPhoneOrChatId || '')
    .replace(/@.*/, '')
    .replace(/\D/g, '');
  if (!digits) return sanitizeFirestoreId(rawPhoneOrChatId, 64);
  if (digits.startsWith('05') && digits.length === 10) return `972${digits.slice(1)}`;
  return digits.slice(0, 64);
}

export interface CalendarSyncBannerState {
  status: 'idle' | 'syncing' | 'synced' | 'permission_denied' | 'needs_login' | 'error';
  message: string;
  lastSyncedAt?: string;
}

export function useWorkspaceLiveSync(operatorPhone: string) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [googleAccessToken, setGoogleAccessToken] = useState<string | null>(() => getGoogleAccessToken());
  const [authError, setAuthError] = useState<string | null>(null);
  const [firestoreConnected, setFirestoreConnected] = useState(false);

  const [contacts, setContacts] = useState<WhatsappContactMemory[]>(() => {
    try {
      const saved = localStorage.getItem(OPS_LOCAL_CACHE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.contacts) && parsed.contacts.length > 0) return parsed.contacts;
      }
    } catch {}
    return INITIAL_CONTACT_MEMORIES;
  });

  const [handoffs, setHandoffs] = useState<HandoffInquiry[]>(() => {
    try {
      const saved = localStorage.getItem(OPS_LOCAL_CACHE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.handoffs) && parsed.handoffs.length > 0) return parsed.handoffs;
      }
    } catch {}
    return INITIAL_HANDOFF_INQUIRIES;
  });

  const [tasks, setTasks] = useState<NoaTaskRecord[]>(() => {
    try {
      const saved = localStorage.getItem(OPS_LOCAL_CACHE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.tasks) && parsed.tasks.length > 0) return parsed.tasks;
      }
    } catch {}
    return INITIAL_NOA_TASKS;
  });

  const [calendarEvents, setCalendarEvents] = useState<RamiCalendarEvent[]>(() => {
    try {
      const saved = localStorage.getItem(OPS_LOCAL_CACHE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.calendarEvents) && parsed.calendarEvents.length > 0) {
          return parsed.calendarEvents;
        }
      }
    } catch {}
    return INITIAL_CALENDAR_EVENTS;
  });

  const [noaLiveConfig, setNoaLiveConfig] = useState<NoaLiveConfig>(() => {
    try {
      const saved = localStorage.getItem(NOA_CONFIG_LOCAL_CACHE_KEY);
      if (saved) {
        return normalizeNoaLiveConfig(JSON.parse(saved), DEFAULT_NOA_LIVE_CONFIG);
      }
    } catch {}
    return DEFAULT_NOA_LIVE_CONFIG;
  });

  const [isSyncingOps, setIsSyncingOps] = useState<boolean>(true);

  const [calendarBanner, setCalendarBanner] = useState<CalendarSyncBannerState>({
    status: 'needs_login',
    message: `מציג תור פגישות מקומי — התחבר עם Google לסנכרון חי מול ${RAMI_CALENDAR_EMAIL}`,
  });

  const contactsRef = useRef(contacts);
  contactsRef.current = contacts;
  const handoffsRef = useRef(handoffs);
  handoffsRef.current = handoffs;
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const calendarRef = useRef(calendarEvents);
  calendarRef.current = calendarEvents;
  const noaConfigRef = useRef(noaLiveConfig);
  noaConfigRef.current = noaLiveConfig;

  // Persist local cache cleanly
  useEffect(() => {
    try {
      localStorage.setItem(
        OPS_LOCAL_CACHE_KEY,
        JSON.stringify({
          contacts,
          handoffs,
          tasks,
          calendarEvents,
        })
      );
    } catch {}
  }, [contacts, handoffs, tasks, calendarEvents]);

  useEffect(() => {
    try {
      localStorage.setItem(NOA_CONFIG_LOCAL_CACHE_KEY, JSON.stringify(noaLiveConfig));
    } catch {}
  }, [noaLiveConfig]);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        clearGoogleAccessToken();
        setGoogleAccessToken(null);
        setFirestoreConnected(false);
        setCalendarBanner({
          status: 'needs_login',
          message: `התחבר עם Google כדי לסנכרן ישירות את ${RAMI_CALENDAR_EMAIL} ו-Firestore`,
        });
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Hydrate initial fallback state from local Express /api/noa/* when available
  useEffect(() => {
    let cancelled = false;
    const pullServerFallback = async () => {
      if (!isApiAvailable()) {
        setIsSyncingOps(false);
        return;
      }
      try {
        const [opsRes, cfgRes] = await Promise.all([
          safeJsonFetch<{
            ok?: boolean;
            contacts?: WhatsappContactMemory[];
            handoffs?: HandoffInquiry[];
            tasks?: NoaTaskRecord[];
            calendarEvents?: RamiCalendarEvent[];
          }>('/api/noa/ops-state'),
          safeJsonFetch<{ ok?: boolean; config?: NoaLiveConfig }>('/api/noa/config?configId=noa_server_main'),
        ]);
        if (cancelled) return;
        if (opsRes.ok && opsRes.data?.ok) {
          if (Array.isArray(opsRes.data.contacts) && opsRes.data.contacts.length > 0) {
            setContacts(opsRes.data.contacts);
          }
          if (Array.isArray(opsRes.data.handoffs) && opsRes.data.handoffs.length > 0) {
            setHandoffs(opsRes.data.handoffs);
          }
          if (Array.isArray(opsRes.data.tasks) && opsRes.data.tasks.length > 0) {
            setTasks(opsRes.data.tasks);
          }
          if (Array.isArray(opsRes.data.calendarEvents) && opsRes.data.calendarEvents.length > 0) {
            setCalendarEvents(opsRes.data.calendarEvents);
          }
        }
        if (cfgRes.ok && cfgRes.data?.ok && cfgRes.data.config) {
          setNoaLiveConfig((prev) => normalizeNoaLiveConfig(cfgRes.data!.config, prev));
        }
      } finally {
        if (!cancelled) setIsSyncingOps(false);
      }
    };
    pullServerFallback();
    return () => {
      cancelled = true;
    };
  }, []);

  const uid = user?.uid || '';
  const emailVerified = Boolean(user?.emailVerified);
  const isAdminUser = Boolean(user?.email && BOOTSTRAP_ADMIN_EMAILS.has(user.email.toLowerCase()));

  // Live Firestore onSnapshot subscriptions (gated strictly on authReady + verified user)
  useEffect(() => {
    if (!authReady || !uid || !emailVerified) return;

    const scopedConstraint = (colName: string) =>
      isAdminUser
        ? query(collection(db, colName), limit(60))
        : query(collection(db, colName), where('ownerUid', '==', uid), limit(60));

    const unsubContacts = onSnapshot(
      scopedConstraint('whatsapp_contacts'),
      (snap) => {
        setFirestoreConnected(true);
        setIsSyncingOps(false);
        if (!snap.empty) {
          const items = asArray(snap.docs).map((d) => {
            const data = (d.data() || {}) as Record<string, unknown>;
            const rawSites = Array.isArray(data.sites) ? data.sites.map((s) => String(s)) : undefined;
            const rawTurns = Array.isArray(data.recentTurns)
              ? data.recentTurns
              : Array.isArray(data.recent_turns)
              ? data.recent_turns
              : undefined;
            return {
              phoneKey: String(data.phoneKey || d.id),
              phone: String(data.phone || d.id),
              name: String(data.name || d.id),
              contextScope: (data.contextScope === 'personal' ? 'personal' : 'business') as ContextScope,
              statusTag: (data.statusTag || 'open') as OperationalStatusTag,
              memorySummary: String(data.memorySummary || ''),
              notes: String(data.notes || ''),
              tier: String(data.tier || 'CUSTOMER'),
              comaxNumber: String(data.comaxNumber || ''),
              activeSite: String(data.activeSite || ''),
              mutedUntil: Number(data.mutedUntil || 0),
              updatedAt: toIsoSafe(data.updatedAt),
              ...(rawSites ? { sites: rawSites } : {}),
              ...(rawTurns ? { recentTurns: rawTurns as WhatsappContactMemory['recentTurns'] } : {}),
            };
          });
          setContacts((prev) => {
            const safePrev = asArray(prev);
            const byKey = new Map(safePrev.map((c) => [c.phoneKey, c]));
            for (const item of items) byKey.set(item.phoneKey, item);
            return Array.from(byKey.values());
          });
        }
      },
      (error) => {
        setIsSyncingOps(false);
        handleFirestoreError(error, OperationType.LIST, 'whatsapp_contacts');
      }
    );

    const unsubHandoffs = onSnapshot(
      scopedConstraint('handoffs'),
      (snap) => {
        if (!snap.empty) {
          const items = snap.docs.map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: String(data.id || d.id),
              contactPhoneKey: String(data.contactPhoneKey || ''),
              chatId: String(data.chatId || ''),
              customerName: String(data.customerName || ''),
              reason: String(data.reason || ''),
              summary: String(data.summary || ''),
              contextScope: (data.contextScope === 'personal' ? 'personal' : 'business') as ContextScope,
              status: (data.status || 'open') as OperationalStatusTag,
              createdAt: toIsoSafe(data.createdAt),
              updatedAt: toIsoSafe(data.updatedAt),
            };
          });
          setHandoffs((prev) => {
            const byId = new Map(prev.map((h) => [h.id, h]));
            for (const item of items) byId.set(item.id, item);
            return Array.from(byId.values());
          });
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'handoffs');
      }
    );

    const unsubTasks = onSnapshot(
      scopedConstraint('noa_tasks'),
      (snap) => {
        if (!snap.empty) {
          const items = snap.docs.map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: String(data.id || d.id),
              kind: (data.kind === 'private' ? 'private' : 'work') as 'work' | 'private',
              title: String(data.title || ''),
              dueDate: String(data.dueDate || ''),
              dueTime: String(data.dueTime || ''),
              dow: String(data.dow || ''),
              place: String(data.place || ''),
              leadMin: Number(data.leadMin || 15),
              status: (data.status || 'open') as OperationalStatusTag,
              contactPhoneKey: String(data.contactPhoneKey || ''),
              updatedAt: toIsoSafe(data.updatedAt),
            };
          });
          setTasks((prev) => {
            const byId = new Map(prev.map((t) => [t.id, t]));
            for (const item of items) byId.set(item.id, item);
            return Array.from(byId.values());
          });
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'noa_tasks');
      }
    );

    const unsubCal = onSnapshot(
      scopedConstraint('calendar_events'),
      (snap) => {
        if (!snap.empty) {
          const items = snap.docs.map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: String(data.id || d.id),
              title: String(data.title || ''),
              startIso: String(data.startIso || ''),
              endIso: String(data.endIso || ''),
              participantName: String(data.participantName || ''),
              contactPhoneKey: String(data.contactPhoneKey || ''),
              chatId: String(data.chatId || ''),
              status: (data.status || 'confirmed') as RamiCalendarEvent['status'],
              contextScope: (data.contextScope === 'personal' ? 'personal' : 'business') as ContextScope,
              source: (data.source === 'google_calendar' ? 'google_calendar' : 'noa_sync') as
                | 'google_calendar'
                | 'noa_sync',
              googleEventId: String(data.googleEventId || ''),
              notes: String(data.notes || ''),
              updatedAt: toIsoSafe(data.updatedAt),
            };
          });
          setCalendarEvents((prev) => {
            const byId = new Map(prev.map((ev) => [ev.id, ev]));
            for (const item of items) byId.set(item.id, item);
            return Array.from(byId.values()).sort((a, b) => a.startIso.localeCompare(b.startIso));
          });
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'calendar_events');
      }
    );

    const unsubConfig = onSnapshot(
      scopedConstraint('noa_configs'),
      (snap) => {
        const mainDoc = asArray(snap.docs).find((d) => d.id === 'noa_server_main') || snap.docs[0];
        if (mainDoc) {
          const d = (mainDoc.data() || {}) as Record<string, unknown>;
          const cfgData = (d.configData && typeof d.configData === 'object' ? d.configData : {}) as Partial<NoaLiveConfig>;
          setNoaLiveConfig((prev) =>
            normalizeNoaLiveConfig(
              {
                ...cfgData,
                version: Number(d.version || prev.version),
                brainProvider: d.brainProvider === 'claude' ? 'claude' : 'gemini',
                brainModel: String(d.brainModel || prev.brainModel),
                temperaturePercent: Math.round(Number(d.temperature ?? 0.3) * 100),
                systemPrompt: String(d.systemPrompt || prev.systemPrompt),
                ownerPhone: String(d.ownerPhone || prev.ownerPhone),
              },
              prev
            )
          );
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'noa_configs');
      }
    );

    return () => {
      unsubContacts();
      unsubHandoffs();
      unsubTasks();
      unsubCal();
      unsubConfig();
    };
  }, [authReady, uid, emailVerified, isAdminUser]);

  const syncOpsToServerFallback = useCallback(
    async (patch: {
      contacts?: WhatsappContactMemory[];
      handoffs?: HandoffInquiry[];
      tasks?: NoaTaskRecord[];
      calendarEvents?: RamiCalendarEvent[];
    }) => {
      if (!isApiAvailable()) return;
      await safeJsonFetch('/api/noa/ops-state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
    },
    []
  );

  const syncGoogleCalendar = useCallback(
    async (explicitToken?: string | null, calendarTarget: string = RAMI_CALENDAR_EMAIL) => {
      const token = explicitToken ?? googleAccessToken ?? getGoogleAccessToken();
      if (!token) {
        setCalendarBanner({
          status: 'needs_login',
          message: `התחבר עם Google כדי לטעון אירועים חיים מ-${calendarTarget}`,
        });
        return { ok: false, count: 0 };
      }

      setCalendarBanner({
        status: 'syncing',
        message: `מושך אירועים חיים מיומן ${calendarTarget}...`,
      });

      const res = await fetchRamiGoogleCalendarEvents(token, calendarTarget);
      if (!res.ok) {
        if (res.reason === 'permission_denied' || res.reason === 'not_found') {
          setCalendarBanner({
            status: 'permission_denied',
            message: res.message || `אין הרשאת יומן ל-${calendarTarget}`,
          });
        } else {
          setCalendarBanner({
            status: 'error',
            message: res.message || 'שגיאה בסנכרון היומן',
          });
        }
        return { ok: false, count: 0 };
      }

      const mergedMap = new Map(calendarRef.current.map((e) => [e.id, e]));
      for (const ev of res.events) {
        mergedMap.set(ev.id, ev);
      }
      const nextEvents = Array.from(mergedMap.values()).sort((a, b) => a.startIso.localeCompare(b.startIso));
      setCalendarEvents(nextEvents);
      void syncOpsToServerFallback({ calendarEvents: nextEvents });
      setCalendarBanner({
        status: 'synced',
        message: `מסונכרן חי מול ${calendarTarget} (${res.events.length} אירועים מיומן Google)`,
        lastSyncedAt: new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }),
      });
      return { ok: true, count: res.events.length };
    },
    [googleAccessToken, syncOpsToServerFallback]
  );

  const handleGoogleLogin = useCallback(async () => {
    setAuthError(null);
    try {
      const { user: signedInUser, accessToken } = await signInWithGoogle();
      setUser(signedInUser);
      setGoogleAccessToken(accessToken);
      if (accessToken) {
        await syncGoogleCalendar(accessToken);
      }
      return { ok: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'התחברות Google בוטלה או נכשלה';
      setAuthError(msg);
      return { ok: false, error: msg };
    }
  }, [syncGoogleCalendar]);

  const handleLogout = useCallback(async () => {
    setGoogleAccessToken(null);
    await logoutFirebaseUser();
  }, []);

  const upsertContactMemory = useCallback(
    async (memory: WhatsappContactMemory) => {
      const cleanKey = sanitizeFirestoreId(memory.phoneKey || normalizePhoneKey(memory.phone), 64);
      const safePhone = truncateForBlueprint(memory.phone || cleanKey, 32);
      const cleanRecord: WhatsappContactMemory = {
        ...memory,
        phoneKey: cleanKey,
        phone: safePhone.length >= 3 ? safePhone : cleanKey.padEnd(3, '0'),
        name: truncateForBlueprint(memory.name || cleanKey, 120) || cleanKey,
        memorySummary: truncateForBlueprint(memory.memorySummary, 2000),
        notes: truncateForBlueprint(memory.notes, 2000),
        tier: truncateForBlueprint(memory.tier || 'CUSTOMER', 64),
        comaxNumber: truncateForBlueprint(memory.comaxNumber, 64),
        activeSite: truncateForBlueprint(memory.activeSite, 200),
        mutedUntil: Math.max(0, Number(memory.mutedUntil || 0)),
        updatedAt: new Date().toISOString(),
      };

      const nextList = [
        cleanRecord,
        ...contactsRef.current.filter((c) => c.phoneKey !== cleanKey),
      ];
      setContacts(nextList);
      void syncOpsToServerFallback({ contacts: nextList });

      if (uid && emailVerified) {
        const path = `whatsapp_contacts/${cleanKey}`;
        const docRef = doc(db, 'whatsapp_contacts', cleanKey);
        try {
          const existingSnap = await getDoc(docRef);
          if (existingSnap.exists()) {
            await updateDoc(docRef, {
              name: cleanRecord.name,
              contextScope: cleanRecord.contextScope,
              statusTag: cleanRecord.statusTag,
              memorySummary: cleanRecord.memorySummary,
              notes: cleanRecord.notes,
              tier: cleanRecord.tier,
              comaxNumber: cleanRecord.comaxNumber,
              activeSite: cleanRecord.activeSite,
              mutedUntil: cleanRecord.mutedUntil,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(docRef, {
              phoneKey: cleanRecord.phoneKey,
              phone: cleanRecord.phone,
              name: cleanRecord.name,
              contextScope: cleanRecord.contextScope,
              statusTag: cleanRecord.statusTag,
              memorySummary: cleanRecord.memorySummary,
              notes: cleanRecord.notes,
              tier: cleanRecord.tier,
              comaxNumber: cleanRecord.comaxNumber,
              activeSite: cleanRecord.activeSite,
              mutedUntil: cleanRecord.mutedUntil,
              ownerUid: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, path);
        }
      }
      return cleanRecord;
    },
    [uid, emailVerified, syncOpsToServerFallback]
  );

  const upsertHandoff = useCallback(
    async (item: HandoffInquiry) => {
      const cleanId = sanitizeFirestoreId(item.id, 128);
      const cleanItem: HandoffInquiry = {
        ...item,
        id: cleanId,
        contactPhoneKey: truncateForBlueprint(item.contactPhoneKey || cleanId, 64) || cleanId,
        chatId: truncateForBlueprint(item.chatId || `${item.contactPhoneKey || cleanId}@c.us`, 128),
        customerName: truncateForBlueprint(item.customerName || 'לקוח', 120) || 'לקוח',
        reason: truncateForBlueprint(item.reason || 'פנייה שוטפת', 300) || 'פנייה שוטפת',
        summary: truncateForBlueprint(item.summary, 2000),
        updatedAt: new Date().toISOString(),
      };
      const next = [cleanItem, ...handoffsRef.current.filter((h) => h.id !== cleanId)];
      setHandoffs(next);
      void syncOpsToServerFallback({ handoffs: next });

      if (uid && emailVerified) {
        const docRef = doc(db, 'handoffs', cleanId);
        try {
          const existingSnap = await getDoc(docRef);
          if (existingSnap.exists()) {
            await updateDoc(docRef, {
              status: cleanItem.status,
              reason: cleanItem.reason,
              summary: cleanItem.summary,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(docRef, {
              id: cleanItem.id,
              contactPhoneKey: cleanItem.contactPhoneKey,
              chatId: cleanItem.chatId,
              customerName: cleanItem.customerName,
              reason: cleanItem.reason,
              summary: cleanItem.summary,
              contextScope: cleanItem.contextScope,
              status: cleanItem.status,
              ownerUid: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `handoffs/${cleanId}`);
        }
      }
      return cleanItem;
    },
    [uid, emailVerified, syncOpsToServerFallback]
  );

  const upsertTask = useCallback(
    async (task: NoaTaskRecord) => {
      const cleanId = sanitizeFirestoreId(task.id, 128);
      const cleanTask: NoaTaskRecord = {
        ...task,
        id: cleanId,
        title: truncateForBlueprint(task.title || 'משימה חדשה', 200) || 'משימה חדשה',
        dueDate: truncateForBlueprint(task.dueDate, 32),
        dueTime: truncateForBlueprint(task.dueTime, 16),
        dow: truncateForBlueprint(task.dow, 16),
        place: truncateForBlueprint(task.place, 200),
        leadMin: Math.min(10080, Math.max(0, Number(task.leadMin || 15))),
        contactPhoneKey: truncateForBlueprint(task.contactPhoneKey, 64),
        updatedAt: new Date().toISOString(),
      };
      const next = [cleanTask, ...tasksRef.current.filter((t) => t.id !== cleanId)];
      setTasks(next);
      void syncOpsToServerFallback({ tasks: next });

      if (uid && emailVerified) {
        const docRef = doc(db, 'noa_tasks', cleanId);
        try {
          const existingSnap = await getDoc(docRef);
          if (existingSnap.exists()) {
            await updateDoc(docRef, {
              title: cleanTask.title,
              dueDate: cleanTask.dueDate,
              dueTime: cleanTask.dueTime,
              dow: cleanTask.dow,
              place: cleanTask.place,
              leadMin: cleanTask.leadMin,
              status: cleanTask.status,
              contactPhoneKey: cleanTask.contactPhoneKey,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(docRef, {
              id: cleanTask.id,
              kind: cleanTask.kind,
              title: cleanTask.title,
              dueDate: cleanTask.dueDate,
              dueTime: cleanTask.dueTime,
              dow: cleanTask.dow,
              place: cleanTask.place,
              leadMin: cleanTask.leadMin,
              status: cleanTask.status,
              contactPhoneKey: cleanTask.contactPhoneKey,
              ownerUid: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `noa_tasks/${cleanId}`);
        }
      }
      return cleanTask;
    },
    [uid, emailVerified, syncOpsToServerFallback]
  );

  const scheduleCalendarMeeting = useCallback(
    async (input: {
      title: string;
      startIso: string;
      endIso: string;
      participantName: string;
      contactPhoneKey: string;
      chatId: string;
      contextScope: ContextScope;
      notes: string;
      syncToGoogleCalendar: boolean;
    }): Promise<{ event: RamiCalendarEvent; googleNotice?: string }> => {
      const cleanPhoneKey = sanitizeFirestoreId(normalizePhoneKey(input.contactPhoneKey), 64);
      let googleEventId = '';
      let source: RamiCalendarEvent['source'] = 'noa_sync';
      let googleNotice: string | undefined;

      if (input.syncToGoogleCalendar) {
        const gRes = await createRamiGoogleCalendarEvent(googleAccessToken ?? getGoogleAccessToken(), {
          ...input,
          contactPhoneKey: cleanPhoneKey,
        });
        if (gRes.ok && gRes.googleEventId) {
          googleEventId = gRes.googleEventId;
          source = 'google_calendar';
        } else if (gRes.message) {
          googleNotice = gRes.message;
        }
      }

      const evId = sanitizeFirestoreId(`ev_${Date.now()}_${cleanPhoneKey.slice(-4)}`, 128);
      const record: RamiCalendarEvent = {
        id: evId,
        title: truncateForBlueprint(input.title, 200),
        startIso: truncateForBlueprint(input.startIso, 64),
        endIso: truncateForBlueprint(input.endIso, 64),
        participantName: truncateForBlueprint(input.participantName, 120),
        contactPhoneKey: cleanPhoneKey,
        chatId: truncateForBlueprint(input.chatId || `${cleanPhoneKey}@c.us`, 128),
        status: 'confirmed',
        contextScope: input.contextScope,
        source,
        googleEventId: truncateForBlueprint(googleEventId, 128),
        notes: truncateForBlueprint(input.notes, 1000),
        updatedAt: new Date().toISOString(),
      };

      const nextEvents = [...calendarRef.current.filter((e) => e.id !== evId), record].sort((a, b) =>
        a.startIso.localeCompare(b.startIso)
      );
      setCalendarEvents(nextEvents);
      void syncOpsToServerFallback({ calendarEvents: nextEvents });

      if (uid && emailVerified) {
        try {
          await setDoc(
            doc(db, 'calendar_events', evId),
            {
              id: record.id,
              title: record.title,
              startIso: record.startIso,
              endIso: record.endIso,
              participantName: record.participantName,
              contactPhoneKey: record.contactPhoneKey,
              chatId: record.chatId,
              status: record.status,
              contextScope: record.contextScope,
              source: record.source,
              googleEventId: record.googleEventId,
              notes: record.notes,
              ownerUid: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `calendar_events/${evId}`);
        }
      }

      return { event: record, googleNotice };
    },
    [googleAccessToken, uid, emailVerified, syncOpsToServerFallback]
  );

  const saveNoaLiveConfig = useCallback(
    async (nextConfig: NoaLiveConfig): Promise<{ ok: boolean; error?: string; config: NoaLiveConfig }> => {
      // Preserve Harel hard-block unconditionally
      const mergedHarel = Array.from(
        new Set(['972505227724', '0505227724', ...(nextConfig.routingConfig?.harelPhones || [])])
      ).slice(0, 30);

      const cleanConfig: NoaLiveConfig = {
        ...nextConfig,
        version: Math.max((noaConfigRef.current.version || 1) + 1, nextConfig.version || 1),
        routingConfig: {
          ...nextConfig.routingConfig,
          harelPhones: mergedHarel,
        },
      };

      setNoaLiveConfig(cleanConfig);

      if (isApiAvailable()) {
        const res = await safeJsonFetch<{ ok?: boolean; error?: string; message?: string; config?: NoaLiveConfig }>(
          '/api/noa/config',
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ config: cleanConfig, operatorPhone }),
          }
        );
        if (!res.is404 && !res.ok) {
          return { ok: false, error: res.data?.message || res.data?.error || 'שמירה לשרת נכשלה', config: cleanConfig };
        }
        if (res.ok && res.data?.config) {
          setNoaLiveConfig(res.data.config);
        }
      }

      if (uid && emailVerified && isAdminUser) {
        const cfgDocId = 'noa_server_main';
        const cfgRef = doc(db, 'noa_configs', cfgDocId);
        const mutableConfigPayload = {
          version: cleanConfig.version,
          updatedByEmail: truncateForBlueprint(user?.email || 'hsaban2025@gmail.com', 160),
          brainProvider: cleanConfig.brainProvider,
          brainModel: truncateForBlueprint(cleanConfig.brainModel || 'gemini-2.5-flash', 100),
          temperature: Math.min(2, Math.max(0, Number(cleanConfig.temperaturePercent || 30) / 100)),
          systemPrompt: truncateForBlueprint(cleanConfig.systemPrompt, 20000),
          ownerPhone: truncateForBlueprint(cleanConfig.ownerPhone, 32),
          blockedPhones: mergedHarel.map((p) => truncateForBlueprint(p, 32)),
          configData: {
            runtimeRules: cleanConfig.runtimeRules,
            agentHours: cleanConfig.agentHours,
            commandMode: cleanConfig.commandMode,
            allMuted: cleanConfig.allMuted,
            draftMode: cleanConfig.draftMode,
            dispatchGroupId: cleanConfig.dispatchGroupId,
            menuConfig: cleanConfig.menuConfig,
            routingConfig: cleanConfig.routingConfig,
            mediaPool: cleanConfig.mediaPool,
            toolsConfig: cleanConfig.toolsConfig,
            tasks: cleanConfig.tasks,
          },
          updatedAt: serverTimestamp(),
        };
        try {
          const existingSnap = await getDoc(cfgRef);
          if (existingSnap.exists()) {
            await updateDoc(cfgRef, mutableConfigPayload);
          } else {
            await setDoc(cfgRef, {
              id: cfgDocId,
              ownerUid: uid,
              ...mutableConfigPayload,
              createdAt: serverTimestamp(),
            });
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `noa_configs/${cfgDocId}`);
        }
      }

      return { ok: true, config: cleanConfig };
    },
    [operatorPhone, uid, emailVerified, isAdminUser, user?.email]
  );

  return {
    authReady,
    user,
    emailVerified,
    isAdminUser,
    googleAccessToken,
    authError,
    firestoreConnected,
    isSyncingOps,
    calendarBanner,
    contacts,
    handoffs,
    tasks,
    calendarEvents,
    noaLiveConfig,
    handleGoogleLogin,
    handleLogout,
    syncGoogleCalendar,
    upsertContactMemory,
    upsertHandoff,
    upsertTask,
    scheduleCalendarMeeting,
    saveNoaLiveConfig,
  };
}
