import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellOff,
  BellRing,
  Bot,
  Briefcase,
  Calendar,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  Cpu,
  Download,
  Eye,
  Hand,
  Heart,
  Image as ImageIcon,
  Lock,
  MapPin,
  Mic,
  Radio,
  RefreshCw,
  Save,
  Search,
  Send,
  Server,
  ShieldCheck,
  Sparkles,
  Truck,
  User,
  Users,
  Volume2,
  VolumeX,
  Youtube,
  Zap,
} from 'lucide-react';
import { SIMULATOR_PERSONAS } from '../data/initialServerData';
import { exportChatHistory, type SendMessageOptions } from '../services/firebaseRealtimeLayer';
import {
  getSavedNoaPublicUrl,
  getSavedWaConnectionMode,
  isApiAvailable,
  probeLocalNoaHealthCandidates,
  safeJsonFetch,
  saveNoaPublicUrl,
  saveWaConnectionMode,
  type LocalNoaHealthStatus,
} from '../services/clientTransport';
import { normalizePhoneKey } from '../services/firestoreWorkspaceSync';
import {
  buildProMenuCardText,
  mediaAssetToProductCard,
  STUDIO_MEDIA_ITEMS,
  type StudioMediaAsset,
} from '../utils/mediaStudio';
import { StudioCanvasImage } from './StudioCanvasImage';
import type {
  BehaviorRuleDef,
  CatalogProduct,
  ChatFilterMode,
  ChatWorkMode,
  ContextScope,
  FirebaseChatRecord,
  FirebaseMessageRecord,
  FirebaseSyncStatus,
  HandoffInquiry,
  OperationalStatusTag,
  OperatorProfile,
  ParallelInterventionRule,
  RamiCalendarEvent,
  ServerToolDef,
  WhatsAppConnectionMode,
  WhatsappContactMemory,
} from '../types/studio';

export interface FocusedChatJumpRequest {
  chatId: string;
  phoneKey?: string;
  participantName?: string;
  eventTitle?: string;
  eventTime?: string;
  nonce: number;
}

interface WhatsAppLiveCanvasProps {
  chats: FirebaseChatRecord[];
  messagesByChat: Record<string, FirebaseMessageRecord[]>;
  activeTools: ServerToolDef[];
  behaviorRules: BehaviorRuleDef[];
  systemPrompt: string;
  catalog: CatalogProduct[];
  syncStatus: FirebaseSyncStatus;
  operator: OperatorProfile;
  soundEnabled: boolean;
  localBridgeUrl: string;
  noaAutoReplyEnabled: boolean;
  isLoading?: boolean;
  contactsMemory?: WhatsappContactMemory[];
  handoffs?: HandoffInquiry[];
  calendarEvents?: RamiCalendarEvent[];
  focusedChatRequest?: FocusedChatJumpRequest | null;
  onSaveContactMemory?: (memory: WhatsappContactMemory) => Promise<unknown>;
  onMarkHandoffDone?: (phoneKey: string) => Promise<void>;
  onQuickScheduleMeeting?: (input: {
    title: string;
    startIso: string;
    endIso: string;
    participantName: string;
    contactPhoneKey: string;
    chatId: string;
    contextScope: ContextScope;
    notes: string;
    syncToGoogleCalendar: boolean;
  }) => Promise<{ event: RamiCalendarEvent; googleNotice?: string }>;
  onOpenCalendarTab?: () => void;
  onToggleSound: () => void;
  onChangeLocalBridgeUrl: (url: string) => void;
  onToggleAllowLocalBridge?: (allowed: boolean) => void;
  onSyncLocalBridge: (
    customUrl?: string,
    opts?: { manual?: boolean }
  ) => Promise<{ ok: boolean; whatsappReady: boolean; count: number }>;
  onToggleGlobalNoaAutoReply: (enabled: boolean) => Promise<{ ok: boolean; error?: string }>;
  onUpdateChatSettings: (
    chatId: string,
    patch: { workMode?: ChatWorkMode; parallelRule?: ParallelInterventionRule; markRead?: boolean }
  ) => Promise<{ ok: boolean; error?: string }>;
  onSendMessage: (
    opts: SendMessageOptions
  ) => Promise<{ ok: boolean; error?: string; message?: FirebaseMessageRecord; deliveredToBridge?: boolean }>;
  onRecordTelemetry: (latencyMs: number) => void;
}

const WORK_MODE_OPTIONS: Array<{ id: ChatWorkMode; label: string; icon: React.ReactNode }> = [
  { id: 'auto', label: 'נועה אוטומטית', icon: <Bot className="w-3.5 h-3.5" /> },
  { id: 'takeover', label: 'השתלטות ראמי', icon: <Hand className="w-3.5 h-3.5" /> },
  { id: 'parallel', label: 'כתיבה מקבילית', icon: <Radio className="w-3.5 h-3.5" /> },
  { id: 'readonly', label: 'צפייה בלבד', icon: <Eye className="w-3.5 h-3.5" /> },
];

const PARALLEL_RULE_OPTIONS: Array<{ id: ParallelInterventionRule; label: string }> = [
  { id: 'silent_when_rami_writes', label: 'לא מתערבת כשראמי כותב' },
  { id: 'assist_on_request', label: 'מתערבת רק לבקשה / מק״ט' },
  { id: 'fill_tools_only', label: 'ממלאת כלים וקטלוג בלבד' },
];

const FILTER_TABS: Array<{ id: ChatFilterMode; label: string }> = [
  { id: 'all', label: 'הכול' },
  { id: 'business', label: 'עסקי' },
  { id: 'personal', label: 'אישי' },
  { id: 'open_inquiries', label: 'פניות פתוחות' },
  { id: 'dispatch_group', label: 'קבוצת סידור' },
  { id: 'takeover', label: 'השתלטות' },
];

const STATUS_TAG_LABELS: Record<OperationalStatusTag, { label: string; cls: string }> = {
  open: { label: 'פתוח', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  handoff_to_rami: { label: 'הועבר לראמי', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  done: { label: 'בוצע', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  muted: { label: 'מושתק', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'נ';
  if (parts.length === 1) return parts[0].slice(0, 2);
  return `${parts[0][0]}${parts[1][0]}`;
}

function workModeShortLabel(mode: ChatWorkMode): string {
  switch (mode) {
    case 'takeover':
      return 'השתלטות';
    case 'parallel':
      return 'מקבילית';
    case 'readonly':
      return 'צפייה בלבד';
    default:
      return 'נועה AI';
  }
}

function resolveBubbleSourceTag(
  msg: FirebaseMessageRecord,
  chat: FirebaseChatRecord
): { label: string; toneClass: string } {
  if (msg.meta.blockReason === 'HAREL_HARD_BLOCK' || chat.blocked) {
    if (msg.meta.role === 'system' || msg.meta.blocked) {
      return {
        label: 'חסימת מענה (הראל)',
        toneClass: 'text-red-700 font-semibold',
      };
    }
  }
  if (msg.meta.blockReason === 'GROUP_SILENCE' || chat.chatType === 'dispatch_group') {
    if (msg.meta.role === 'rami') {
      return {
        label: 'ראמי ידני · קבוצת סידור',
        toneClass: 'text-emerald-800 font-semibold',
      };
    }
    return {
      label: 'קבוצת סידור (האזנה שקטה)',
      toneClass: 'text-emerald-800 font-semibold',
    };
  }
  if (msg.meta.role === 'noa') {
    return {
      label: chat.workMode === 'parallel' ? 'נועה AI · מקבילית' : 'נועה AI',
      toneClass: 'text-blue-800 font-semibold',
    };
  }
  if (msg.meta.role === 'rami') {
    return {
      label: chat.workMode === 'takeover' ? 'ראמי ידני · השתלטות' : 'ראמי ידני',
      toneClass: 'text-emerald-900 font-semibold',
    };
  }
  if (msg.meta.role === 'system') {
    if (msg.meta.blockReason === 'RAMI_TAKEOVER_ACTIVE') {
      return { label: 'השתלטות', toneClass: 'text-amber-800 font-semibold' };
    }
    if (msg.meta.blockReason === 'READ_ONLY_MONITOR') {
      return { label: 'צפייה בלבד', toneClass: 'text-slate-700 font-semibold' };
    }
    return { label: msg.meta.source || 'בקר מוח', toneClass: 'text-amber-800 font-semibold' };
  }

  if (chat.workMode === 'takeover') {
    return { label: 'השתלטות', toneClass: 'text-amber-700 font-semibold' };
  }
  if (chat.workMode === 'readonly') {
    return { label: 'צפייה בלבד', toneClass: 'text-slate-600 font-semibold' };
  }
  return { label: msg.meta.source || 'WhatsApp נכנס', toneClass: 'text-slate-600 font-medium' };
}

function renderWhatsAppFormattedText(raw: string): React.ReactNode {
  const lines = String(raw || '').split('\n');
  return lines.map((line, lineIdx) => {
    const parts = line.split(/(\*[^*\n]+\*)/g);
    return (
      <React.Fragment key={lineIdx}>
        {parts.map((part, pIdx) => {
          if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
            return (
              <strong key={pIdx} className="font-bold text-slate-950">
                {part.slice(1, -1)}
              </strong>
            );
          }
          return <React.Fragment key={pIdx}>{part}</React.Fragment>;
        })}
        {lineIdx < lines.length - 1 && <br />}
      </React.Fragment>
    );
  });
}

function renderStatusReceipt(status: 'sent' | 'delivered' | 'read') {
  if (status === 'sent') {
    return (
      <span className="inline-flex items-center gap-0.5 text-slate-500" title="שלח">
        <Check className="w-3.5 h-3.5" />
        <span className="text-[10px]">שלח</span>
      </span>
    );
  }
  if (status === 'delivered') {
    return (
      <span className="inline-flex items-center gap-0.5 text-slate-500" title="נמסר">
        <CheckCheck className="w-3.5 h-3.5" />
        <span className="text-[10px]">נמסר</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 text-[#0284C7] font-semibold" title="נקרא">
      <CheckCheck className="w-3.5 h-3.5" />
      <span className="text-[10px]">נקרא</span>
    </span>
  );
}

export const WhatsAppLiveCanvas: React.FC<WhatsAppLiveCanvasProps> = ({
  chats,
  messagesByChat,
  activeTools,
  behaviorRules,
  systemPrompt,
  catalog,
  syncStatus,
  operator,
  soundEnabled,
  localBridgeUrl,
  noaAutoReplyEnabled,
  isLoading = false,
  contactsMemory = [],
  handoffs = [],
  calendarEvents = [],
  focusedChatRequest,
  onSaveContactMemory,
  onMarkHandoffDone,
  onQuickScheduleMeeting,
  onOpenCalendarTab,
  onToggleSound,
  onChangeLocalBridgeUrl,
  onToggleAllowLocalBridge,
  onSyncLocalBridge,
  onToggleGlobalNoaAutoReply,
  onUpdateChatSettings,
  onSendMessage,
  onRecordTelemetry,
}) => {
  const safeChats = useMemo(() => (Array.isArray(chats) ? chats : []), [chats]);
  const safeActiveTools = useMemo(() => (Array.isArray(activeTools) ? activeTools : []), [activeTools]);
  const safeBehaviorRules = useMemo(() => (Array.isArray(behaviorRules) ? behaviorRules : []), [behaviorRules]);
  const safeCatalog = useMemo(() => (Array.isArray(catalog) ? catalog : []), [catalog]);
  const safeContactsMemory = useMemo(
    () => (Array.isArray(contactsMemory) ? contactsMemory : []),
    [contactsMemory]
  );
  const safeHandoffs = useMemo(() => (Array.isArray(handoffs) ? handoffs : []), [handoffs]);
  const safeCalendarEvents = useMemo(
    () => (Array.isArray(calendarEvents) ? calendarEvents : []),
    [calendarEvents]
  );

  const [selectedChatId, setSelectedChatId] = useState<string>(
    safeChats[0]?.chatId || '972549644335@c.us'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<ChatFilterMode>('all');
  const [composerText, setComposerText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [expandedTraceIds, setExpandedTraceIds] = useState<Record<string, boolean>>({});
  const [showBridgePanel, setShowBridgePanel] = useState(false);
  const [showMediaCanvas, setShowMediaCanvas] = useState(false);
  const [bridgeInputUrl, setBridgeInputUrl] = useState(localBridgeUrl || 'http://localhost:3001');
  const [isBridgeSyncing, setIsBridgeSyncing] = useState(false);
  const [isTogglingAutoReply, setIsTogglingAutoReply] = useState(false);
  const [connectionMode, setConnectionMode] = useState<WhatsAppConnectionMode>(() =>
    getSavedWaConnectionMode()
  );
  const [noaPublicUrl, setNoaPublicUrl] = useState<string>(() => getSavedNoaPublicUrl());
  const [localHealth, setLocalHealth] = useState<LocalNoaHealthStatus>({
    reachable: Boolean(syncStatus.localBridgeConnected),
    isNoaReady: Boolean(syncStatus.localWhatsappReady),
    activeEndpoint: getSavedNoaPublicUrl(),
    latencyMs: 0,
  });
  const [isCheckingLocalHealth, setIsCheckingLocalHealth] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'memory' | 'brain'>('memory');
  const [meetingFocusBanner, setMeetingFocusBanner] = useState<{
    eventTitle: string;
    eventTime: string;
    participantName?: string;
  } | null>(null);

  // Quick memory editor draft
  const [memoryDraftSummary, setMemoryDraftSummary] = useState('');
  const [memoryDraftNotes, setMemoryDraftNotes] = useState('');
  const [memoryDraftSite, setMemoryDraftSite] = useState('');
  const [memoryDraftScope, setMemoryDraftScope] = useState<ContextScope>('business');
  const [memoryDraftStatus, setMemoryDraftStatus] = useState<OperationalStatusTag>('open');
  const [isSavingMemory, setIsSavingMemory] = useState(false);

  // Quick calendar meeting modal (mandatory confirmation before Google Calendar write)
  const [showQuickMeetingModal, setShowQuickMeetingModal] = useState(false);
  const [meetingDraftTitle, setMeetingDraftTitle] = useState('');
  const [meetingDraftDate, setMeetingDraftDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [meetingDraftTime, setMeetingDraftTime] = useState('11:00');
  const [meetingDraftNotes, setMeetingDraftNotes] = useState('');
  const [meetingSyncGoogle, setMeetingSyncGoogle] = useState(true);
  const [isCreatingMeeting, setIsCreatingMeeting] = useState(false);

  const [incomingToast, setIncomingToast] = useState<{
    chatId: string;
    senderName: string;
    preview: string;
    timestamp: string;
  } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const prevTotalMessagesRef = useRef<number>(0);

  useEffect(() => {
    setBridgeInputUrl(localBridgeUrl || 'http://localhost:3001');
  }, [localBridgeUrl]);

  const refreshLocalServerHealth = async (preferredUrl?: string) => {
    setIsCheckingLocalHealth(true);
    const status = await probeLocalNoaHealthCandidates(preferredUrl ?? noaPublicUrl);
    setLocalHealth(status);
    setIsCheckingLocalHealth(false);
    return status;
  };

  // Single controlled local server /health check on mount & when mode changes to local/auto
  useEffect(() => {
    if (connectionMode === 'cloud') return;
    void refreshLocalServerHealth(noaPublicUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionMode]);

  const handleConnectionModeSelect = (nextMode: WhatsAppConnectionMode) => {
    setConnectionMode(nextMode);
    saveWaConnectionMode(nextMode);
    setActionNotice(
      nextMode === 'local'
        ? 'מצב שידור: שרת מקומי בלבד (Local). הודעות יישלחו דרך השרת המקומי.'
        : nextMode === 'cloud'
        ? 'מצב שידור: Cloud API / Vercel בלבד. הקנבס מסתנכרן מול הענן ו-Firestore.'
        : 'מצב שידור: אוטומטי (Auto) — מעדיף שרת מקומי כשזמין ונופל חלקית לענן.'
    );
  };

  const activeTransportChannelLabel = useMemo(() => {
    if (connectionMode === 'cloud') {
      return {
        label: 'ענן פעיל (Cloud API + Firestore / RTDB)',
        cls: 'text-blue-700 bg-blue-50 border-blue-200',
        isLocalActive: false,
      };
    }
    if (connectionMode === 'local') {
      if (localHealth.reachable && localHealth.isNoaReady) {
        return {
          label: `שרת מקומי פעיל (${localHealth.activeEndpoint}) · isNoaReady`,
          cls: 'text-emerald-800 bg-emerald-50 border-emerald-200',
          isLocalActive: true,
        };
      }
      if (localHealth.reachable) {
        return {
          label: `שרת מקומי זמין (${localHealth.activeEndpoint}) · ממתין ל-WhatsApp Ready`,
          cls: 'text-amber-800 bg-amber-50 border-amber-200',
          isLocalActive: true,
        };
      }
      return {
        label: 'מצב מקומי — השרת המקומי אינו זמין כרגע',
        cls: 'text-rose-700 bg-rose-50 border-rose-200',
        isLocalActive: false,
      };
    }
    // auto
    if (localHealth.reachable && localHealth.isNoaReady) {
      return {
        label: `Auto → שרת מקומי מחובר (${localHealth.activeEndpoint})`,
        cls: 'text-emerald-800 bg-emerald-50 border-emerald-200',
        isLocalActive: true,
      };
    }
    return {
      label: 'Auto → Cloud API / Firestore (נפילה אוטומטית מהשרת המקומי)',
      cls: 'text-blue-700 bg-blue-50 border-blue-200',
      isLocalActive: false,
    };
  }, [connectionMode, localHealth]);

  // Handle jump-to-chat from Calendar event
  useEffect(() => {
    if (!focusedChatRequest) return;
    const targetPhoneKey = normalizePhoneKey(focusedChatRequest.phoneKey || focusedChatRequest.chatId);
    const matched =
      safeChats.find((c) => c.chatId === focusedChatRequest.chatId) ||
      safeChats.find((c) => normalizePhoneKey(c.phone) === targetPhoneKey);

    setFilterMode('all');
    setSearchQuery('');
    if (matched) {
      setSelectedChatId(matched.chatId);
    } else if (focusedChatRequest.chatId) {
      setSelectedChatId(focusedChatRequest.chatId);
    }
    if (focusedChatRequest.eventTitle) {
      setMeetingFocusBanner({
        eventTitle: focusedChatRequest.eventTitle,
        eventTime: focusedChatRequest.eventTime || '',
        participantName: focusedChatRequest.participantName,
      });
    }
  }, [focusedChatRequest, safeChats]);

  const contactsByPhoneKey = useMemo(() => {
    const map = new Map<string, WhatsappContactMemory>();
    for (const c of safeContactsMemory) {
      map.set(normalizePhoneKey(c.phoneKey || c.phone), c);
    }
    return map;
  }, [safeContactsMemory]);

  const selectedChat = useMemo(
    () => safeChats.find((c) => c.chatId === selectedChatId) || safeChats[0],
    [safeChats, selectedChatId]
  );

  const selectedPhoneKey = useMemo(
    () => (selectedChat ? normalizePhoneKey(selectedChat.phone || selectedChat.chatId) : ''),
    [selectedChat]
  );

  const selectedContactMemory = useMemo(
    () => (selectedPhoneKey ? contactsByPhoneKey.get(selectedPhoneKey) : undefined),
    [contactsByPhoneKey, selectedPhoneKey]
  );

  const selectedChatMeetings = useMemo(
    () =>
      safeCalendarEvents.filter(
        (ev) =>
          (selectedChat && ev.chatId === selectedChat.chatId) ||
          (selectedPhoneKey && normalizePhoneKey(ev.contactPhoneKey) === selectedPhoneKey)
      ),
    [safeCalendarEvents, selectedChat, selectedPhoneKey]
  );

  const selectedChatSites = useMemo(() => {
    const memSites = Array.isArray(selectedContactMemory?.sites) ? selectedContactMemory.sites : [];
    const chatSites = Array.isArray(selectedChat?.sites) ? selectedChat.sites : [];
    const combined = [...memSites, ...chatSites].filter(Boolean);
    if (combined.length > 0) return Array.from(new Set(combined));
    const single = selectedContactMemory?.activeSite || selectedChat?.activeSite;
    return single ? [single] : [];
  }, [selectedContactMemory, selectedChat]);

  const selectedChatRecentTurns = useMemo(() => {
    const memTurns = Array.isArray(selectedContactMemory?.recentTurns)
      ? selectedContactMemory.recentTurns
      : [];
    const chatTurns = Array.isArray(selectedChat?.recentTurns) ? selectedChat.recentTurns : [];
    return memTurns.length > 0 ? memTurns : chatTurns;
  }, [selectedContactMemory, selectedChat]);

  // Sync inspector draft fields when switching active chat
  useEffect(() => {
    if (!selectedChat) return;
    const mem = selectedContactMemory;
    const isPersonal =
      mem?.contextScope === 'personal' ||
      selectedChat.tier === 'PERSONAL_FRIENDS' ||
      selectedChat.phone.includes('508861080');
    setMemoryDraftScope(isPersonal ? 'personal' : 'business');
    setMemoryDraftStatus(
      mem?.statusTag ||
        (selectedChat.blocked
          ? 'muted'
          : safeHandoffs.some(
              (h) =>
                normalizePhoneKey(h.contactPhoneKey) === selectedPhoneKey &&
                h.status === 'handoff_to_rami'
            )
          ? 'handoff_to_rami'
          : 'open')
    );
    setMemoryDraftSummary(mem?.memorySummary || selectedChat.notes || '');
    setMemoryDraftNotes(mem?.notes || '');
    setMemoryDraftSite(mem?.activeSite || selectedChat.activeSite || '');
  }, [selectedChat, selectedContactMemory, selectedPhoneKey, safeHandoffs]);

  const currentMessages = useMemo(() => {
    if (!selectedChat || !messagesByChat || typeof messagesByChat !== 'object') return [];
    const raw = messagesByChat[selectedChat.chatId];
    return Array.isArray(raw) ? raw : [];
  }, [messagesByChat, selectedChat]);

  // Detect any brand-new incoming message across all chats to display live visual arrival alert
  const totalMessagesCount = useMemo(() => {
    if (!messagesByChat || typeof messagesByChat !== 'object') return 0;
    return Object.values(messagesByChat).reduce(
      (acc, list) => acc + (Array.isArray(list) ? list.length : 0),
      0
    );
  }, [messagesByChat]);

  useEffect(() => {
    if (prevTotalMessagesRef.current === 0) {
      prevTotalMessagesRef.current = totalMessagesCount;
      return;
    }
    if (totalMessagesCount > prevTotalMessagesRef.current && messagesByChat && typeof messagesByChat === 'object') {
      let newest: { chatId: string; msg: FirebaseMessageRecord } | null = null;
      for (const [cId, rawList] of Object.entries(messagesByChat)) {
        const list = Array.isArray(rawList) ? rawList : [];
        const last = list[list.length - 1];
        if (last && (!newest || (last.meta?.ts || 0) > (newest.msg.meta?.ts || 0))) {
          newest = { chatId: cId, msg: last };
        }
      }
      if (newest && newest.msg.meta?.role === 'customer') {
        const targetChat = safeChats.find((c) => c.chatId === newest!.chatId);
        setIncomingToast({
          chatId: newest.chatId,
          senderName: targetChat?.name || newest.msg.meta.sender,
          preview: newest.msg.text,
          timestamp: newest.msg.meta.timestamp,
        });
      }
    }
    prevTotalMessagesRef.current = totalMessagesCount;
  }, [totalMessagesCount, messagesByChat, safeChats]);

  const filteredChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return safeChats.filter((chat) => {
      const pKey = normalizePhoneKey(chat.phone || chat.chatId);
      const mem = contactsByPhoneKey.get(pKey);
      const isPersonal =
        mem?.contextScope === 'personal' ||
        chat.tier === 'PERSONAL_FRIENDS' ||
        (chat.phone || '').includes('508861080');
      const hasOpenInquiry =
        mem?.statusTag === 'open' ||
        mem?.statusTag === 'handoff_to_rami' ||
        safeHandoffs.some(
          (h) => normalizePhoneKey(h.contactPhoneKey) === pKey && h.status !== 'done'
        );

      if (filterMode === 'business' && (isPersonal || chat.chatType === 'dispatch_group')) return false;
      if (filterMode === 'personal' && !isPersonal) return false;
      if (filterMode === 'open_inquiries' && !hasOpenInquiry) return false;
      if (filterMode === 'unread' && chat.unreadCount === 0) return false;
      if (filterMode === 'takeover' && chat.workMode !== 'takeover') return false;
      if (filterMode === 'dispatch_group' && chat.chatType !== 'dispatch_group') return false;
      if (filterMode === 'private' && chat.chatType !== 'private') return false;

      if (!q) return true;
      const rawChatMsgs = messagesByChat && typeof messagesByChat === 'object' ? messagesByChat[chat.chatId] : [];
      const msgsText = (Array.isArray(rawChatMsgs) ? rawChatMsgs : [])
        .map((m) => m.text || '')
        .join(' ')
        .toLowerCase();
      return (
        (chat.name || '').toLowerCase().includes(q) ||
        (chat.phone || '').toLowerCase().includes(q) ||
        (chat.lastMessageText || '').toLowerCase().includes(q) ||
        (mem?.memorySummary || '').toLowerCase().includes(q) ||
        msgsText.includes(q)
      );
    });
  }, [safeChats, filterMode, searchQuery, messagesByChat, contactsByPhoneKey, safeHandoffs]);

  const unreadTotal = useMemo(
    () => safeChats.reduce((acc, c) => acc + (c.unreadCount || 0), 0),
    [safeChats]
  );

  const latestTrace = useMemo(() => {
    for (let i = currentMessages.length - 1; i >= 0; i--) {
      if (currentMessages[i].trace) return currentMessages[i].trace;
    }
    return null;
  }, [currentMessages]);

  const latestTraceMsgId = useMemo(() => {
    for (let i = currentMessages.length - 1; i >= 0; i--) {
      if (currentMessages[i].trace) return currentMessages[i].id;
    }
    return '';
  }, [currentMessages]);

  const handleSelectChat = (chat: FirebaseChatRecord) => {
    setSelectedChatId(chat.chatId);
    setActionNotice(null);
    if (incomingToast?.chatId === chat.chatId) {
      setIncomingToast(null);
    }
    if (chat.unreadCount > 0) {
      onUpdateChatSettings(chat.chatId, { markRead: true });
    }
  };

  const toggleBubbleTrace = (msgId: string, currentlyExpanded: boolean) => {
    setExpandedTraceIds((prev) => ({ ...prev, [msgId]: !currentlyExpanded }));
  };

  const handleModeChange = async (mode: ChatWorkMode) => {
    if (!selectedChat) return;
    const res = await onUpdateChatSettings(selectedChat.chatId, { workMode: mode });
    if (!res.ok && res.error) {
      setActionNotice(res.error);
      return;
    }
    setActionNotice(
      mode === 'takeover'
        ? 'מצב השתלטות הופעל — נועה לא תשלח הודעות אוטומטיות בשיחה זו.'
        : mode === 'parallel'
        ? 'כתיבה מקבילית הופעלה — נועה תזהה כל הודעה של ראמי ותתאים את עצמה.'
        : mode === 'readonly'
        ? 'מצב צפייה בלבד פעיל — האזנה שקטה ללא מענה.'
        : 'נועה הוחזרה לפעולה אוטומטית מלאה בשיחה זו.'
    );
  };

  const sendViaActiveChannel = async (text: string) => {
    if (!selectedChat) return;
    if (selectedChat.blocked || selectedChat.phone.includes('505227724')) {
      setActionNotice('חסימה הרמטית פעילה להראל אידלסון (050-5227724) — אפס הודעות יוצאות.');
      return;
    }

    if (connectionMode === 'local') {
      const health = localHealth.reachable ? localHealth : await refreshLocalServerHealth();
      if (!health.reachable || !health.isNoaReady) {
        setActionNotice(
          `מצב שידור "מקומי בלבד": השרת המקומי (${health.activeEndpoint}) אינו מוכן כרגע (isNoaReady=false). יש לחבר WhatsApp Web מקומי או להעביר ל-auto / cloud.`
        );
        return;
      }
      const directRes = await safeJsonFetch<{ ok?: boolean; error?: string }>(
        `${health.activeEndpoint}/api/send`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jid: selectedChat.chatId, text }),
        },
        3500
      );
      if (!directRes.ok) {
        setActionNotice(`שליחה דרך השרת המקומי נכשלה: ${directRes.error || 'בדוק /api/send'}`);
        return;
      }
      await onSendMessage({
        chatId: selectedChat.chatId,
        text,
        role: 'rami',
        senderName: operator.name,
        source: 'שרת מקומי (/api/send)',
      });
      setComposerText('');
      setActionNotice(`נשלח ישירות דרך השרת המקומי (${health.activeEndpoint}).`);
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      return;
    }

    if (connectionMode === 'auto' && localHealth.reachable && localHealth.isNoaReady) {
      const directRes = await safeJsonFetch<{ ok?: boolean }>(
        `${localHealth.activeEndpoint}/api/send`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jid: selectedChat.chatId, text }),
        },
        3000
      );
      if (directRes.ok) {
        await onSendMessage({
          chatId: selectedChat.chatId,
          text,
          role: 'rami',
          senderName: operator.name,
          source: 'Auto → שרת מקומי חי',
        });
        setComposerText('');
        setActionNotice(`מצב Auto: שודר ישירות דרך השרת המקומי החי (${localHealth.activeEndpoint}).`);
        setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
        return;
      }
    }

    // Cloud API / Vercel / Firestore + RTDB path
    const res = await onSendMessage({
      chatId: selectedChat.chatId,
      text,
      role: 'rami',
      senderName: operator.name,
      source:
        selectedChat.chatType === 'dispatch_group'
          ? 'ראמי ידני · קבוצת סידור'
          : connectionMode === 'cloud'
          ? 'Cloud API · ראמי ידני'
          : 'Auto → Cloud API / RTDB',
    });

    if (!res.ok && res.error) {
      setActionNotice(res.error);
    } else {
      setComposerText('');
      if (selectedChat.workMode === 'parallel') {
        setActionNotice(
          res.deliveredToBridge
            ? 'נשלח ל-WhatsApp החי דרך הגשר המקומי וסומן אצל נועה (seenByNoa).'
            : 'נשלח בערוץ הענן והועבר לתור השליחה של נועה — סומן כ-seenByNoa.'
        );
      } else {
        setActionNotice(
          connectionMode === 'cloud'
            ? 'נשלח דרך Cloud API / Vercel ונסונכרן ב-Firestore.'
            : 'השרת המקומי לא זמין כרגע — נשלח אוטומטית דרך Cloud API (מצב Auto).'
        );
      }
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    }
  };

  const handleSendAsRami = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const text = composerText.trim();
    if (!text || !selectedChat || isSending) return;
    setIsSending(true);
    setActionNotice(null);
    await sendViaActiveChannel(text);
    setIsSending(false);
  };

  const handleSaveMemoryClick = async () => {
    if (!selectedChat || !onSaveContactMemory) return;
    setIsSavingMemory(true);
    try {
      await onSaveContactMemory({
        phoneKey: selectedPhoneKey,
        phone: selectedChat.phone,
        name: selectedChat.name,
        contextScope: memoryDraftScope,
        statusTag: memoryDraftStatus,
        memorySummary: memoryDraftSummary,
        notes: memoryDraftNotes,
        tier: selectedChat.tier,
        comaxNumber: selectedChat.comaxNumber || '',
        activeSite: memoryDraftSite,
        mutedUntil:
          memoryDraftStatus === 'muted'
            ? selectedContactMemory?.mutedUntil || Date.now() + 3600_000
            : 0,
        updatedAt: new Date().toISOString(),
      });
      setActionNotice(`זיכרון השיחה של ${selectedChat.name} נשמר וסונכרן ל-Firestore.`);
    } finally {
      setIsSavingMemory(false);
    }
  };

  const handleQuickMute = async (hours: number) => {
    if (!selectedChat || !onSaveContactMemory) return;
    const mutedUntil = hours > 0 ? Date.now() + hours * 3600_000 : 0;
    const nextStatus: OperationalStatusTag = hours > 0 ? 'muted' : 'open';
    setMemoryDraftStatus(nextStatus);
    await onSaveContactMemory({
      phoneKey: selectedPhoneKey,
      phone: selectedChat.phone,
      name: selectedChat.name,
      contextScope: memoryDraftScope,
      statusTag: nextStatus,
      memorySummary: memoryDraftSummary,
      notes: memoryDraftNotes,
      tier: selectedChat.tier,
      comaxNumber: selectedChat.comaxNumber || '',
      activeSite: memoryDraftSite,
      mutedUntil,
      updatedAt: new Date().toISOString(),
    });
    await onUpdateChatSettings(selectedChat.chatId, {
      workMode: hours > 0 ? 'takeover' : 'auto',
    });
    setActionNotice(
      hours > 0
        ? `השיחה עם ${selectedChat.name} הושתקה זמנית ל-${hours} שעות.`
        : `ההשתקה בוטלה עבור ${selectedChat.name}.`
    );
  };

  const handleMarkChatResolved = async () => {
    if (!selectedChat) return;
    setMemoryDraftStatus('done');
    if (onSaveContactMemory) {
      await onSaveContactMemory({
        phoneKey: selectedPhoneKey,
        phone: selectedChat.phone,
        name: selectedChat.name,
        contextScope: memoryDraftScope,
        statusTag: 'done',
        memorySummary: memoryDraftSummary,
        notes: memoryDraftNotes,
        tier: selectedChat.tier,
        comaxNumber: selectedChat.comaxNumber || '',
        activeSite: memoryDraftSite,
        mutedUntil: 0,
        updatedAt: new Date().toISOString(),
      });
    }
    if (onMarkHandoffDone) {
      await onMarkHandoffDone(selectedPhoneKey);
    }
    setActionNotice(`הפנייה של ${selectedChat.name} סומנה כבוצעה ונסגרה.`);
  };

  const handleOpenQuickMeeting = () => {
    if (!selectedChat) return;
    setMeetingDraftTitle(`פגישה עם ${selectedChat.name}`);
    setMeetingDraftNotes(memoryDraftSummary || `קישור שיחת WhatsApp: ${selectedChat.phone}`);
    setShowQuickMeetingModal(true);
  };

  const handleConfirmQuickMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedChat || !onQuickScheduleMeeting || isCreatingMeeting) return;
    setIsCreatingMeeting(true);
    try {
      const startDate = new Date(`${meetingDraftDate}T${meetingDraftTime}:00`);
      const endDate = new Date(startDate.getTime() + 45 * 60_000);
      const res = await onQuickScheduleMeeting({
        title: meetingDraftTitle.trim() || `פגישה עם ${selectedChat.name}`,
        startIso: startDate.toISOString(),
        endIso: endDate.toISOString(),
        participantName: selectedChat.name,
        contactPhoneKey: selectedPhoneKey,
        chatId: selectedChat.chatId,
        contextScope: memoryDraftScope,
        notes: meetingDraftNotes,
        syncToGoogleCalendar: meetingSyncGoogle,
      });
      setShowQuickMeetingModal(false);
      setMeetingFocusBanner({
        eventTitle: res.event.title,
        eventTime: `${meetingDraftDate} · ${meetingDraftTime}`,
        participantName: selectedChat.name,
      });
      setActionNotice(
        res.googleNotice
          ? `הפגישה נשמרה ב-Firestore וקישרה לשיחה (${res.googleNotice})`
          : `הפגישה "${res.event.title}" נקבעה בהצלחה וקושרה לשיחה עם ${selectedChat.name}.`
      );
    } finally {
      setIsCreatingMeeting(false);
    }
  };

  const handleConnectBridgeClick = async () => {
    const clean = bridgeInputUrl.trim().replace(/\/$/, '') || 'http://localhost:3001';
    onChangeLocalBridgeUrl(clean);
    setIsBridgeSyncing(true);
    const res = await onSyncLocalBridge(clean, { manual: true });
    setIsBridgeSyncing(false);
    if (res.ok) {
      setActionNotice(
        `חובר לשרת המקומי (${clean}) — ${
          res.whatsappReady ? 'WhatsApp Web מוכן ופעיל' : 'השרת זמין (ממתין לסריקת QR)'
        }, סונכרנו ${res.count} הודעות.`
      );
    } else {
      setActionNotice(
        `השרת המקומי בכתובת ${clean} לא ענה כרגע — הסריקה האוטומטית הושתקה למניעת שגיאות, והממשק מסתנכרן מול Firebase RTDB ו-GAS.`
      );
    }
  };

  const handleSendMediaCard = async (asset: StudioMediaAsset) => {
    if (!selectedChat || isSending) return;
    if (!operator.canSendManual) {
      setActionNotice(`נחסם ע"י RBAC: לפרופיל ${operator.name} אין הרשאה לשלוח כרטיסי מדיה.`);
      return;
    }
    if (selectedChat.blocked || selectedChat.phone.includes('505227724')) {
      setActionNotice('נחסם: חסימה הרמטית פעילה להראל אידלסון (050-5227724) — אפס הודעות יוצאות.');
      return;
    }

    setIsSending(true);
    const cardText =
      asset.key === 'WELCOME_CARD' || asset.key === 'NOA_HERO_COMPOSITE'
        ? buildProMenuCardText(selectedChat.name.split(' ')[0])
        : `🖼️ *${asset.label}*\n${asset.description}`;

    const res = await onSendMessage({
      chatId: selectedChat.chatId,
      text: cardText,
      role: 'rami',
      senderName: operator.name,
      source: `כרטיס מדיה · ${asset.badgeText}`,
      productCard: mediaAssetToProductCard(asset),
    });

    if (res.ok) {
      setActionNotice(`כרטיס המדיה "${asset.label}" (${asset.key}) נשלח לשיחה עם ${selectedChat.name}.`);
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } else if (res.error) {
      setActionNotice(res.error);
    }
    setIsSending(false);
  };

  const handleToggleGlobalReply = async () => {
    if (!operator.canEditCloud || isTogglingAutoReply) return;
    setIsTogglingAutoReply(true);
    const nextState = !noaAutoReplyEnabled;
    const res = await onToggleGlobalNoaAutoReply(nextState);
    setIsTogglingAutoReply(false);
    if (!res.ok && res.error) {
      setActionNotice(res.error);
    } else {
      setActionNotice(
        nextState
          ? 'מענה אוטומטי של נועה הופעל וסונכרן ב-Hot Reload לכל השיחות הפרטיות (הראל וקבוצות נשארים חסומים).'
          : 'מענה אוטומטי של נועה הושהה גלובלית — כל ההודעות ממשיכות להיקלט לקנבס ללא תגובה אוטומטית.'
      );
    }
  };

  const buildLocalFallbackReply = (chat: FirebaseChatRecord, text: string) => {
    const matchedProd = safeCatalog.find(
      (c) =>
        text.includes(c.sku) ||
        c.name.includes(text) ||
        (Array.isArray(c.keywords) ? c.keywords : []).some((kw) =>
          text.toLowerCase().includes(kw.toLowerCase())
        )
    );
    if (matchedProd) {
      return {
        reply: `📦 *מילון_לוגסטי — ${matchedProd.name}*\n• מק"ט: ${matchedProd.sku}\n• יחידה/אריזה: ${matchedProd.unit} (${matchedProd.pkg})\n• כללים: ${matchedProd.rules}\n\n*האם להוסיף את המוצר להזמנה?*`,
        productCard: matchedProd,
        toolsTriggered: [
          {
            name: 'lookup_logistics_product',
            args: { query: matchedProd.sku },
            resultSummary: `נמצא מק"ט ${matchedProd.sku} (${matchedProd.name})`,
            latencyMs: 38,
          },
        ],
        recommendedTruck: String(matchedProd.rules).includes('מנוף') ? 'hachmat' : 'ali',
      };
    }

    if (/תעודת משלוח|חשבונית|מחיר|הנחה/.test(text)) {
      return {
        reply: `אעביר את הפנייה לראמי לטיפול מיידי בנושא *${
          /תעודה|חשבונית/.test(text) ? 'תעודת המשלוח' : 'הצעת המחיר'
        }*. האם יש מספר הזמנה או הערה לצרף לראמי?`,
        toolsTriggered: [
          {
            name: 'handoff_to_human',
            args: { reason: 'מחיר / תעודת משלוח', summary: text.slice(0, 60) },
            resultSummary: 'נשלחה התראת העברה מסודרת לראמי',
            latencyMs: 24,
          },
        ],
        recommendedTruck: 'none',
      };
    }

    return {
      reply: `הבנתי *${chat.name.split(' ')[0]}* 👋 רשמתי אצלי (${
        chat.activeSite || 'סניף הוד השרון'
      }). מה הכמות המדויקת או מועד האספקה המבוקש?`,
      toolsTriggered: [
        {
          name: 'find_customer',
          args: { phone: chat.phone },
          resultSummary: `זוהה ${chat.name} (${chat.tier})`,
          latencyMs: 32,
        },
      ],
      recommendedTruck: 'hachmat',
    };
  };

  const simulateIncomingForChat = async (targetChat: FirebaseChatRecord, text: string) => {
    await onSendMessage({
      chatId: targetChat.chatId,
      text,
      role: 'customer',
      senderName: targetChat.name,
      source:
        targetChat.chatType === 'dispatch_group'
          ? 'קבוצת סידור (האזנה שקטה)'
          : 'WhatsApp נכנס',
    });

    if (!noaAutoReplyEnabled && targetChat.chatType === 'private' && !targetChat.blocked) {
      await onSendMessage({
        chatId: targetChat.chatId,
        text: 'מענה אוטומטי גלובלי של נועה מושהה כרגע — ההודעה הוצגה לראמי ללא שליחת תגובת בוט.',
        role: 'system',
        senderName: 'בקר runNoaUnifiedBrain',
        source: 'צפייה בלבד',
        blocked: true,
        blockReason: 'GLOBAL_AUTO_REPLY_PAUSED',
      });
      return;
    }

    const personaMatch = SIMULATOR_PERSONAS.find((p) =>
      targetChat.phone.includes(p.phone.slice(-9))
    );

    if (!isApiAvailable() || syncStatus.apiAvailable === false) {
      if (
        targetChat.workMode === 'auto' &&
        targetChat.chatType === 'private' &&
        !targetChat.blocked
      ) {
        const fb = buildLocalFallbackReply(targetChat, text);
        await onSendMessage({
          chatId: targetChat.chatId,
          text: fb.reply,
          role: 'noa',
          senderName: 'נועה AI',
          source: 'נועה AI',
          productCard: fb.productCard,
          trace: {
            detectedTier: targetChat.tier,
            activeStage: 'LOCAL_LOGIC',
            recommendedTruck: fb.recommendedTruck,
            toolsTriggered: fb.toolsTriggered,
            guardrailsChecked: [
              { rule: 'חסימת הראל וקבוצות', passed: true, detail: 'עבר בדיקת הגנה מקומית' },
            ],
            latencyMs: 38,
            modelUsed: 'local-logic-fallback',
          },
        });
      }
      return;
    }

    try {
      const rawTargetMsgs =
        messagesByChat && typeof messagesByChat === 'object'
          ? messagesByChat[targetChat.chatId]
          : [];
      const chatMsgs = Array.isArray(rawTargetMsgs) ? rawTargetMsgs : [];
      const simRes = await safeJsonFetch<{
        blocked?: boolean;
        blockReason?: string;
        reply?: string;
        detectedTier?: string;
        activeStage?: string;
        matchedSku?: string;
        recommendedTruck?: string;
        toolsTriggered?: Array<{ name: string; args: Record<string, unknown>; resultSummary: string; latencyMs: number }>;
        guardrailsChecked?: Array<{ rule: string; passed: boolean; detail: string }>;
        latencyMs?: number;
        modelUsed?: string;
        message?: string;
      }>('/api/simulate-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          chatId: targetChat.chatId,
          isGroup: targetChat.chatType === 'dispatch_group',
          persona: personaMatch || {
            id: targetChat.chatId,
            name: targetChat.name,
            phone: targetChat.phone,
            tier: targetChat.tier,
            comaxNumber: targetChat.comaxNumber,
            activeSite: targetChat.activeSite,
            notes: targetChat.notes || '',
          },
          history: chatMsgs.slice(-8).map((m) => ({
            role: m.meta?.role === 'customer' ? 'user' : 'assistant',
            text: m.text,
          })),
          systemPrompt,
          activeTools: safeActiveTools,
          behaviorRules: safeBehaviorRules,
          catalogSample: safeCatalog,
        }),
      }, 15000);

      if (simRes.is404 || !simRes.ok || !simRes.data) {
        throw new Error(simRes.error || 'api_unavailable');
      }
      const data = simRes.data;
      if (simRes.ok) {
        if (data.blocked) {
          const reasonMessages: Record<string, string> = {
            HAREL_HARD_BLOCK:
              'חסימה הרמטית פעילה להראל (050-5227724): אפס הודעות יוצאות. הועבר דיווח שקט לראמי.',
            GROUP_SILENCE:
              'קבוצת סידור (האזנה שקטה @g.us): נועה מאזינה לנתונים ולא מגיבה בקבוצה.',
            RAMI_TAKEOVER_ACTIVE:
              'מצב השתלטות פעיל בשיחה זו — נועה מושתקת עד לשחרור השליטה של ראמי.',
            READ_ONLY_MONITOR:
              'מצב צפייה בלבד פעיל — נועה אינה מתערבת.',
            PARALLEL_RAMI_ACTIVE:
              'כתיבה מקבילית: נועה ראתה את הודעת ראמי הקודמת ואינה מתערבת.',
            PARALLEL_WAIT_REQUEST:
              'כתיבה מקבילית: הפונה לא ביקש עזרה ישירה מנועה — ממתין לראמי.',
          };
          const blockCode = data.blockReason || 'BLOCKED';
          const noticeText = reasonMessages[blockCode] || `נחסם מענה: ${blockCode}`;
          await onSendMessage({
            chatId: targetChat.chatId,
            text: noticeText,
            role: 'system',
            senderName: 'בקר runNoaUnifiedBrain',
            source:
              blockCode === 'HAREL_HARD_BLOCK'
                ? 'חסימת מענה (הראל)'
                : blockCode === 'GROUP_SILENCE'
                ? 'קבוצת סידור (האזנה שקטה)'
                : blockCode === 'RAMI_TAKEOVER_ACTIVE'
                ? 'השתלטות'
                : blockCode === 'READ_ONLY_MONITOR'
                ? 'צפייה בלבד'
                : 'מנגנון הגנה',
            blocked: true,
            blockReason: blockCode,
            trace: {
              detectedTier: data.detectedTier || targetChat.tier,
              activeStage: blockCode,
              toolsTriggered: Array.isArray(data.toolsTriggered) ? data.toolsTriggered : [],
              guardrailsChecked: Array.isArray(data.guardrailsChecked) ? data.guardrailsChecked : [],
              latencyMs: data.latencyMs || 15,
              modelUsed: data.modelUsed || 'deterministic-guardrail',
              blocked: true,
              blockReason: blockCode,
            },
          });
        } else if (data.reply) {
          const replyText = data.reply;
          const matchedCard = safeCatalog.find(
            (c) => c.sku === data.matchedSku || replyText.includes(c.sku)
          );
          await onSendMessage({
            chatId: targetChat.chatId,
            text: replyText,
            role: 'noa',
            senderName: 'נועה AI',
            source: 'נועה AI',
            productCard: matchedCard,
            trace: {
              detectedTier: data.detectedTier || targetChat.tier,
              activeStage: data.activeStage || 'ACTIVE',
              recommendedTruck: data.recommendedTruck,
              toolsTriggered: Array.isArray(data.toolsTriggered) ? data.toolsTriggered : [],
              guardrailsChecked: Array.isArray(data.guardrailsChecked) ? data.guardrailsChecked : [],
              latencyMs: data.latencyMs || 420,
              modelUsed: data.modelUsed || 'gemini-4-hydrogen',
            },
          });
          onRecordTelemetry(data.latencyMs || 420);
        }
      } else {
        throw new Error(data.message || 'fallback');
      }
    } catch {
      if (
        targetChat.workMode === 'auto' &&
        targetChat.chatType === 'private' &&
        !targetChat.blocked
      ) {
        const fb = buildLocalFallbackReply(targetChat, text);
        await onSendMessage({
          chatId: targetChat.chatId,
          text: fb.reply,
          role: 'noa',
          senderName: 'נועה AI',
          source: 'נועה AI',
          productCard: fb.productCard,
          trace: {
            detectedTier: targetChat.tier,
            activeStage: 'LOCAL_FALLBACK',
            recommendedTruck: fb.recommendedTruck,
            toolsTriggered: fb.toolsTriggered,
            guardrailsChecked: [
              { rule: 'חסימת הראל וקבוצות', passed: true, detail: 'עבר בדיקת הגנה מקומית' },
            ],
            latencyMs: 38,
            modelUsed: 'local-logic-fallback',
          },
        });
      }
    }
  };

  const handleSimulateIncomingCustomer = async (customText?: string) => {
    const text = (customText ?? composerText).trim();
    if (!text || !selectedChat || isSending) return;
    setIsSending(true);
    setActionNotice(null);
    if (!customText) setComposerText('');

    await simulateIncomingForChat(selectedChat, text);

    setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    setIsSending(false);
  };

  const handleSimulateBackgroundArrival = async () => {
    if (isSending) return;
    const otherChat = safeChats.find((c) => c.chatId !== selectedChat?.chatId) || safeChats[0];
    if (!otherChat) return;
    setIsSending(true);
    const sampleIncoming =
      otherChat.chatType === 'dispatch_group'
        ? 'עלי יצא לפריקה בהוד השרון — פלטה קלה 2.4 טון'
        : otherChat.blocked
        ? 'מתי משאית מנוף פנויה היום?'
        : 'שלום, צריך למחר 10 שקי מלט אפור 10002 לאתר';
    await simulateIncomingForChat(otherChat, sampleIncoming);
    setIsSending(false);
  };

  const quickPrompts = selectedChat
    ? SIMULATOR_PERSONAS.find((p) => selectedChat.phone.includes(p.phone.slice(-9)))?.quickPrompts || [
        'צריך למחר 2 בלות סומסום ו-10 שקי מלט אפור',
        'תראי לי פרטים על סיקה 107',
        'אפשר תעודת משלוח בבקשה?',
      ]
    : [];

  return (
    <div className="space-y-4">
      {/* Top Sync, Mode Switcher (auto | local | cloud), Live Simulator & Global Auto-Reply Controls */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="font-bold text-slate-900">ווטסאפ ווב של נועה</span>
            <span className="text-slate-300" aria-hidden="true">|</span>

            {/* Connection Mode Selector (auto | local | cloud) */}
            <div
              className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5"
              role="group"
              aria-label="מצב חיבור ושידור"
            >
              {(
                [
                  { id: 'auto', label: 'אוטומטי (Auto)', icon: <Zap className="w-3 h-3" /> },
                  { id: 'local', label: 'שרת מקומי', icon: <Server className="w-3 h-3" /> },
                  { id: 'cloud', label: 'ענן (Cloud API)', icon: <Cloud className="w-3 h-3" /> },
                ] as const
              ).map((m) => {
                const active = connectionMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleConnectionModeSelect(m.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#008069] text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white'
                    }`}
                  >
                    {m.icon}
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${activeTransportChannelLabel.cls}`}
            >
              <Radio className="w-3 h-3 shrink-0" />
              <span>{activeTransportChannelLabel.label}</span>
            </span>

            <button
              type="button"
              onClick={() => refreshLocalServerHealth(noaPublicUrl)}
              disabled={isCheckingLocalHealth}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              title="בדיקת /health מול NOA_PUBLIC_URL ו-http://localhost:3001"
            >
              <RefreshCw className={`w-3 h-3 ${isCheckingLocalHealth ? 'animate-spin' : ''}`} />
              <span>בדוק שרת מקומי</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenCalendarTab && (
              <button
                type="button"
                onClick={onOpenCalendarTab}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>יומן ראמי ({calendarEvents.length})</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleGlobalReply}
              disabled={!operator.canEditCloud || isTogglingAutoReply}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                noaAutoReplyEnabled
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                  : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              <span>{noaAutoReplyEnabled ? 'מענה נועה: פעיל' : 'מענה נועה: מושהה'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowMediaCanvas((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showMediaCanvas
                  ? 'bg-[#008069] text-white border-[#008069]'
                  : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>קנבס מדיה ({STUDIO_MEDIA_ITEMS.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setShowBridgePanel((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showBridgePanel
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>גשר שרת מקומי ו-NOA_PUBLIC_URL</span>
            </button>

            <button
              type="button"
              onClick={handleSimulateBackgroundArrival}
              disabled={isSending}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <BellRing className="w-3.5 h-3.5" />
              <span>סמלץ הגעה בשיחה אחרת</span>
            </button>

            <button
              type="button"
              onClick={onToggleSound}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                soundEnabled
                  ? 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-blue-600" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{soundEnabled ? 'התראות שמע פעילות' : 'התראות מושתקות'}</span>
            </button>
          </div>
        </div>

        {connectionMode === 'local' && !localHealth.reachable && (
          <div className="bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2 text-xs text-rose-900 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>
                מצב שידור מקומי פעיל, אך השרת המקומי אינו מגיב בכתובת{' '}
                <code className="font-mono font-semibold" dir="ltr">
                  {localHealth.activeEndpoint}/health
                </code>
                . בדוק ש-noa_server_2.mjs פועל או עבור למצב אוטומטי (Auto).
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleConnectionModeSelect('auto')}
              className="px-2.5 py-1 rounded-md bg-white border border-rose-300 text-rose-800 font-semibold hover:bg-rose-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              עבור למצב Auto
            </button>
          </div>
        )}

        {showBridgePanel && (
          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center text-xs">
            <div className="lg:col-span-7 flex flex-wrap items-center gap-2">
              <label className="text-slate-600 font-medium whitespace-nowrap">NOA_PUBLIC_URL / מקומי:</label>
              <input
                type="text"
                dir="ltr"
                value={noaPublicUrl}
                onChange={(e) => {
                  setNoaPublicUrl(e.target.value);
                  setBridgeInputUrl(e.target.value);
                }}
                placeholder="https://tunnel.example.com או http://localhost:3001"
                className="flex-1 min-w-[200px] px-3 py-1.5 font-mono text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
              />
              <button
                type="button"
                onClick={() => {
                  const saved = saveNoaPublicUrl(noaPublicUrl);
                  onChangeLocalBridgeUrl(saved);
                  void refreshLocalServerHealth(saved);
                  void handleConnectBridgeClick();
                }}
                disabled={isBridgeSyncing || isCheckingLocalHealth}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {isBridgeSyncing || isCheckingLocalHealth ? 'בודק...' : 'שמור, בדוק וסנכרן'}
              </button>
              {onToggleAllowLocalBridge && (
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(syncStatus.allowLocalBridge)}
                    onChange={(e) => onToggleAllowLocalBridge(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>חבר אוטומטית בטעינה</span>
                </label>
              )}
            </div>

            <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-700">
              <span className="font-semibold text-slate-900">
                1. {localHealth.reachable ? 'שרת מקומי זמין' : 'שרת מקומי כבוי'}
              </span>
              <span className="text-slate-400">·</span>
              <span className="font-semibold text-blue-700">
                2. Firestore + RTDB
              </span>
              <span className="text-slate-400">·</span>
              <span className="font-semibold text-emerald-700 tabular-nums">
                גרסה #{syncStatus.hotReloadRevision}
              </span>
            </div>
          </div>
        )}

        {showMediaCanvas && (
          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-semibold text-slate-900">
                  מאגר מדיה פעיל בסטודיו ({STUDIO_MEDIA_ITEMS.length} כרטיסים)
                </span>
                <span className="text-slate-500 mr-2">
                  נרמול Drive (lh3 / uc?export=view) + GitHub Raw + נפילה בטוחה ל-Canvas מצויר
                </span>
              </div>
              <div className="flex items-center gap-2">
                {syncStatus.apiAvailable !== false && (
                  <a
                    href="/studio/canvas"
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100"
                  >
                    פתח עמוד /studio/canvas ↗
                  </a>
                )}
                <a
                  href="/assets/aistudio/media_studio.mjs"
                  download="media_studio.mjs"
                  className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100"
                >
                  הורד media_studio.mjs
                </a>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {STUDIO_MEDIA_ITEMS.map((asset) => (
                <div
                  key={asset.key}
                  className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50 flex flex-col"
                >
                  <div className="relative h-28 bg-slate-100 overflow-hidden">
                    <StudioCanvasImage
                      src={asset.rawUrl}
                      alt={asset.label}
                      assetKey={asset.key}
                      badgeText={asset.badgeText}
                      accentColor={asset.accentColor}
                      className="w-full h-28 object-cover"
                    />
                    <span className="absolute top-2 right-2 px-2 py-0.5 text-[10px] font-bold text-white rounded-md bg-slate-900/75">
                      {asset.badgeText}
                    </span>
                  </div>
                  <div className="p-2.5 flex-1 flex flex-col gap-1.5 text-xs bg-white">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-semibold text-blue-700" dir="ltr">
                        {asset.key}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {asset.isDrive ? 'Drive → lh3' : 'GitHub'}
                      </span>
                    </div>
                    <div className="font-semibold text-slate-900 leading-snug">{asset.label}</div>
                    <div className="text-[11px] text-slate-500 line-clamp-2 flex-1">{asset.description}</div>
                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => handleSendMediaCard(asset)}
                        disabled={isSending || !selectedChat || !operator.canSendManual}
                        className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#008069] rounded-md hover:bg-[#016A57] cursor-pointer disabled:opacity-50"
                      >
                        שלח כרטיס לשיחה
                      </button>
                      <a
                        href={asset.imageUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] font-medium text-blue-700 hover:underline"
                      >
                        פתח מקור ↗
                      </a>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Real-time Incoming Arrival Toast */}
      {incomingToast && (
        <div className="bg-emerald-50 border border-emerald-300 rounded-xl px-4 py-2.5 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BellRing className="w-4 h-4 text-emerald-700 shrink-0" />
            <div className="min-w-0">
              <span className="font-bold">הודעה חדשה נכנסה ({incomingToast.timestamp}): </span>
              <span className="font-semibold">{incomingToast.senderName}</span>
              <span className="text-emerald-800"> — &ldquo;{incomingToast.preview.slice(0, 80)}&rdquo;</span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {incomingToast.chatId !== selectedChat?.chatId && (
              <button
                type="button"
                onClick={() => {
                  const target = chats.find((c) => c.chatId === incomingToast.chatId);
                  if (target) handleSelectChat(target);
                }}
                className="px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 cursor-pointer"
              >
                פתח שיחה
              </button>
            )}
            <button
              type="button"
              onClick={() => setIncomingToast(null)}
              className="text-emerald-800 hover:text-emerald-950 font-semibold cursor-pointer"
            >
              סגור
            </button>
          </div>
        </div>
      )}

      {actionNotice && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 text-xs text-amber-900 flex items-center justify-between gap-3">
          <span>{actionNotice}</span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-amber-700 hover:text-amber-950 font-semibold cursor-pointer"
          >
            סגור
          </button>
        </div>
      )}

      {/* Main 3-Column WhatsApp Live Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* Sidebar: Chats List + Search + Filters */}
        <aside className="xl:col-span-3 bg-white border border-slate-200 rounded-xl flex flex-col h-[720px] overflow-hidden">
          <div className="p-3.5 border-b border-slate-100 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-slate-900">שיחות פעילות וקבוצות</div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-mono tabular-nums">
                {unreadTotal > 0 ? (
                  <span className="px-2 py-0.5 bg-emerald-600 text-white rounded-md font-bold">
                    {unreadTotal} לא נקראו
                  </span>
                ) : (
                  <span className="text-slate-500">{chats.length} שיחות</span>
                )}
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="חיפוש שם, טלפון או טקסט..."
                className="w-full pr-8 pl-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {FILTER_TABS.map((tab) => {
                const active = filterMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterMode(tab.id)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {isLoading && safeChats.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
                <div className="text-xs text-slate-500">טוען שיחות WhatsApp...</div>
              </div>
            ) : filteredChats.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">אין נתונים להצגה כרגע — לא נמצאו שיחות תואמות.</div>
            ) : (
              (Array.isArray(filteredChats) ? filteredChats : []).map((chat) => {
                const isSelected = selectedChat?.chatId === chat.chatId;
                const pKey = normalizePhoneKey(chat.phone || chat.chatId);
                const mem = contactsByPhoneKey.get(pKey);
                const isPersonal =
                  mem?.contextScope === 'personal' ||
                  chat.tier === 'PERSONAL_FRIENDS' ||
                  chat.phone.includes('508861080');
                const opStatus: OperationalStatusTag =
                  mem?.statusTag || (chat.blocked ? 'muted' : 'open');
                const statusBadge = STATUS_TAG_LABELS[opStatus];

                return (
                  <button
                    key={chat.chatId}
                    type="button"
                    onClick={() => handleSelectChat(chat)}
                    className={`w-full text-right p-3.5 flex items-start gap-3 transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#F0F7FF]' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                        chat.chatType === 'dispatch_group'
                          ? 'bg-emerald-100 text-emerald-800'
                          : chat.blocked
                          ? 'bg-red-100 text-red-800'
                          : isPersonal
                          ? 'bg-purple-100 text-purple-800'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {chat.chatType === 'dispatch_group' ? (
                        <Users className="w-4 h-4" />
                      ) : (
                        getInitials(chat.name)
                      )}
                    </div>

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {chat.name}
                        </span>
                        <span
                          className={`text-[11px] font-mono tabular-nums shrink-0 ${
                            chat.unreadCount > 0 ? 'text-emerald-700 font-bold' : 'text-slate-400'
                          }`}
                        >
                          {chat.lastMessageAt}
                        </span>
                      </div>

                      <div className="text-[11px] text-slate-600 truncate">
                        {chat.lastMessageText}
                      </div>

                      <div className="flex items-center justify-between gap-1.5 text-[10px] pt-0.5">
                        <div className="flex items-center gap-1 min-w-0 truncate">
                          <span
                            className={`px-1.5 py-0.5 rounded border font-semibold shrink-0 ${
                              isPersonal
                                ? 'bg-purple-50 text-purple-700 border-purple-200'
                                : 'bg-slate-50 text-slate-700 border-slate-200'
                            }`}
                          >
                            {isPersonal ? 'אישי' : 'עסקי'}
                          </span>
                          <span className={`px-1.5 py-0.5 rounded border font-semibold shrink-0 ${statusBadge.cls}`}>
                            {statusBadge.label}
                          </span>
                        </div>
                        {chat.unreadCount > 0 && (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold bg-[#25D366] text-white rounded-md tabular-nums shrink-0">
                            {chat.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Center: Authentic WhatsApp Canvas Stream */}
        <section className="xl:col-span-6 bg-white border border-slate-200 rounded-xl flex flex-col h-[720px] overflow-hidden">
          {selectedChat ? (
            <>
              {/* WhatsApp Header */}
              <div className="px-4 py-3 border-b border-slate-200 bg-[#F0F2F5] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                        selectedChat.chatType === 'dispatch_group'
                          ? 'bg-emerald-600 text-white'
                          : selectedChat.blocked
                          ? 'bg-red-600 text-white'
                          : 'bg-[#008069] text-white'
                      }`}
                    >
                      {selectedChat.chatType === 'dispatch_group' ? (
                        <Users className="w-4 h-4" />
                      ) : (
                        getInitials(selectedChat.name)
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {selectedChat.name}
                      </div>
                      <div className="text-[11px] text-slate-600 font-mono truncate tabular-nums" dir="ltr">
                        {selectedChat.phone}
                        {selectedChat.activeSite ? ` · ${selectedChat.activeSite}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => exportChatHistory(selectedChat, currentMessages, 'txt')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>ייצוא TXT</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => exportChatHistory(selectedChat, currentMessages, 'json')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>JSON</span>
                    </button>
                  </div>
                </div>

                {/* Per-Chat Work Mode Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {WORK_MODE_OPTIONS.map((opt) => {
                      const active = selectedChat.workMode === opt.id;
                      const isTakeover = opt.id === 'takeover';
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleModeChange(opt.id)}
                          disabled={!operator.canTakeoverChat}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                            active
                              ? isTakeover
                                ? 'bg-amber-600 text-white border-amber-600'
                                : 'bg-[#008069] text-white border-[#008069]'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {opt.icon}
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {selectedChat.workMode === 'parallel' && (
                    <select
                      value={selectedChat.parallelRule}
                      onChange={(e) =>
                        onUpdateChatSettings(selectedChat.chatId, {
                          parallelRule: e.target.value as ParallelInterventionRule,
                        })
                      }
                      disabled={!operator.canTakeoverChat}
                      className="text-[11px] bg-white border border-slate-300 rounded-lg px-2 py-1 text-slate-700 focus:outline-none focus:border-blue-500"
                    >
                      {PARALLEL_RULE_OPTIONS.map((rule) => (
                        <option key={rule.id} value={rule.id}>
                          {rule.label}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {meetingFocusBanner && (
                  <div className="px-3 py-2 rounded-lg bg-indigo-50 border border-indigo-200 text-xs text-indigo-950 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Calendar className="w-4 h-4 text-indigo-600 shrink-0" />
                      <div className="truncate">
                        <span className="font-bold">מיקוד פגישת יומן: </span>
                        <span>{meetingFocusBanner.eventTitle}</span>
                        {meetingFocusBanner.eventTime && (
                          <span className="text-indigo-700 font-mono mr-2">
                            ({meetingFocusBanner.eventTime})
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMeetingFocusBanner(null)}
                      className="text-[11px] font-semibold text-indigo-700 hover:text-indigo-950 cursor-pointer"
                    >
                      הסתר
                    </button>
                  </div>
                )}
              </div>

              {/* Scrollable WhatsApp Canvas Stream (#EFEAE2 authentic warm light WhatsApp surface) */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5 bg-[#EFEAE2]">
                {currentMessages.length === 0 ? (
                  <div className="bg-white/90 border border-slate-200 rounded-xl p-6 text-center text-xs text-slate-500">
                    {isLoading ? 'טוען הודעות בשיחה...' : 'אין הודעות או נתונים להצגה כרגע בשיחה זו.'}
                  </div>
                ) : (
                (Array.isArray(currentMessages) ? currentMessages : []).map((msg) => {
                  const isCustomer = msg.meta.role === 'customer';
                  const isSystem = msg.meta.role === 'system';
                  const isRami = msg.meta.role === 'rami';
                  const isNoa = msg.meta.role === 'noa';
                  const sourceTag = resolveBubbleSourceTag(msg, selectedChat);
                  const msgToolsTriggered = Array.isArray(msg.trace?.toolsTriggered)
                    ? msg.trace.toolsTriggered
                    : [];
                  const msgGuardrailsChecked = Array.isArray(msg.trace?.guardrailsChecked)
                    ? msg.trace.guardrailsChecked
                    : [];
                  const isTraceExpanded =
                    msg.id in expandedTraceIds
                      ? expandedTraceIds[msg.id]
                      : msg.id === latestTraceMsgId;

                  if (isSystem) {
                    return (
                      <div key={msg.id} className="flex flex-col items-center gap-1.5">
                        <div className="max-w-[92%] bg-[#FFF8DB] border border-amber-300 rounded-xl px-4 py-2.5 text-xs text-amber-950 shadow-xs space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 font-semibold">
                              <ShieldCheck className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                              <span>{sourceTag.label}</span>
                            </div>
                            <span className="text-[11px] font-mono text-amber-800 tabular-nums">
                              {msg.meta.timestamp}
                            </span>
                          </div>
                          <div className="whitespace-pre-wrap leading-relaxed">
                            {renderWhatsAppFormattedText(msg.text)}
                          </div>
                        </div>

                        {msg.trace && (
                          <div className="w-full max-w-[92%] bg-white/95 border border-amber-200 rounded-lg px-3 py-2 text-[11px]">
                            <button
                              type="button"
                              onClick={() => toggleBubbleTrace(msg.id, isTraceExpanded)}
                              className="w-full flex items-center justify-between gap-2 text-right font-semibold text-slate-800 cursor-pointer"
                            >
                              <span className="inline-flex items-center gap-1.5">
                                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                                <span>
                                  Brain Trace · {msg.trace.activeStage} ({msgToolsTriggered.length} כלים)
                                </span>
                              </span>
                              {isTraceExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5 text-slate-500" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                              )}
                            </button>

                            {isTraceExpanded && (
                              <div className="mt-2 pt-2 border-t border-slate-100 space-y-1.5">
                                {msgGuardrailsChecked.map((g, i) => (
                                  <div key={i} className="flex items-start gap-1.5 text-slate-700">
                                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                                    <span>
                                      <strong>{g.rule}:</strong> {g.detail}
                                    </span>
                                  </div>
                                ))}
                                {msgToolsTriggered.map((t, i) => (
                                  <div key={i} className="bg-slate-50 border border-slate-200 rounded px-2 py-1 flex items-center justify-between gap-2">
                                    <span className="font-mono font-semibold text-blue-700" dir="ltr">
                                      {t.name}
                                    </span>
                                    <span className="text-slate-600 truncate">{t.resultSummary}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  }

                  // RTL WhatsApp Direction:
                  // Outgoing (Rami / Noa AI) -> Right side (justify-start in RTL) with top-right corner tail notch
                  // Incoming (Customer / Group member) -> Left side (justify-end in RTL) with top-left corner tail notch
                  const isOutgoing = isRami || isNoa;

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isOutgoing ? 'items-start' : 'items-end'} gap-1.5`}
                    >
                      <div className="relative max-w-[88%] sm:max-w-[82%]">
                        {/* WhatsApp Bubble Corner Tail SVG */}
                        {isOutgoing ? (
                          <svg
                            viewBox="0 0 8 13"
                            width="8"
                            height="13"
                            className={`absolute top-0 -right-2 ${
                              isRami ? 'text-[#D9FDD3]' : 'text-[#E7F3FF]'
                            } fill-current`}
                            aria-hidden="true"
                          >
                            <path d="M1.533 2.568L8 11.193V1H2.812C1.042 1 .474 2.156 1.533 2.568z" />
                          </svg>
                        ) : (
                          <svg
                            viewBox="0 0 8 13"
                            width="8"
                            height="13"
                            className="absolute top-0 -left-2 text-white fill-current"
                            aria-hidden="true"
                          >
                            <path d="M5.188 1H0v11.193l6.467-8.625C7.526 2.156 6.958 1 5.188 1z" />
                          </svg>
                        )}

                        <div
                          className={`px-3.5 py-2.5 text-xs leading-relaxed border shadow-xs ${
                            isCustomer
                              ? 'bg-white border-slate-200/90 text-slate-900 rounded-xl rounded-tl-none'
                              : isRami
                              ? 'bg-[#D9FDD3] border-[#BBE5B4] text-slate-900 rounded-xl rounded-tr-none'
                              : 'bg-[#E7F3FF] border-[#C2DCFA] text-slate-900 rounded-xl rounded-tr-none'
                          }`}
                        >
                          {/* Bubble Header: Sender Name + Phone + Source Tag */}
                          <div className="flex flex-wrap items-center justify-between gap-3 mb-1.5 pb-1 border-b border-black/5 text-[11px]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-bold text-slate-900 truncate">
                                {msg.meta.sender}
                              </span>
                              {isCustomer && (
                                <span className="font-mono text-[10px] text-slate-500" dir="ltr">
                                  ({selectedChat.phone})
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <span className={`text-[10px] ${sourceTag.toneClass}`}>
                                {sourceTag.label}
                              </span>
                              {msg.meta.seenByNoa && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-blue-700">
                                  <Eye className="w-3 h-3" />
                                  <span>נראה ע״י נועה</span>
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Formatted WhatsApp Body */}
                          <div className="whitespace-pre-wrap text-[12.5px] leading-relaxed">
                            {renderWhatsAppFormattedText(msg.text)}
                          </div>

                          {/* Voice Note Transcription */}
                          {msg.meta.audioTranscript && (
                            <div className="mt-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] space-y-1">
                              <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                                <Mic className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                <span>תמלול הודעה קולית</span>
                              </div>
                              <div className="text-slate-700 leading-relaxed">
                                {msg.meta.audioTranscript}
                              </div>
                            </div>
                          )}

                          {/* Image Attachment & Vision Analysis */}
                          {(msg.meta.mediaUrl || msg.meta.imageAnalysis) && (
                            <div className="mt-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] space-y-2">
                              {msg.meta.mediaUrl && (
                                <StudioCanvasImage
                                  src={msg.meta.mediaUrl}
                                  alt="קובץ מדיה בשיחה"
                                  assetKey={msg.id}
                                  badgeText="מדיה"
                                  className="w-full max-h-44 rounded-md object-cover border border-slate-200"
                                />
                              )}
                              {msg.meta.imageAnalysis && (
                                <div className="text-slate-700">
                                  <span className="font-semibold text-slate-900">פענוח תמונה: </span>
                                  {msg.meta.imageAnalysis}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Google Maps Link */}
                          {msg.meta.mapsUrl && (
                            <div className="mt-2">
                              <a
                                href={msg.meta.mapsUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 text-[11px] font-semibold hover:bg-blue-100"
                              >
                                <MapPin className="w-3.5 h-3.5 shrink-0" />
                                <span>פתח מיקום לקוח במפות Google ↗</span>
                              </a>
                            </div>
                          )}

                          {/* Optional Media Product Card inside WhatsApp Bubble */}
                          {msg.productCard && (
                            <div className="mt-2.5 p-2.5 bg-white border border-slate-200 rounded-lg space-y-2">
                              <div className="flex items-start gap-2.5">
                                {msg.productCard.imageUrl ? (
                                  <StudioCanvasImage
                                    src={msg.productCard.imageUrl}
                                    alt={msg.productCard.name}
                                    assetKey={msg.productCard.sku}
                                    badgeText={msg.productCard.category}
                                    className="w-16 h-16 rounded-md object-cover border border-slate-200 shrink-0"
                                  />
                                ) : (
                                  <div className="w-16 h-16 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                                    <ImageIcon className="w-4 h-4 text-slate-400" />
                                  </div>
                                )}
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="font-semibold text-slate-900 text-xs">
                                    {msg.productCard.name}
                                  </div>
                                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                                    מק״ט {msg.productCard.sku} · {msg.productCard.unit}
                                  </div>
                                  {msg.productCard.youtubeUrl && (
                                    <a
                                      href={msg.productCard.youtubeUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 text-[11px] font-medium text-red-600 hover:underline pt-0.5"
                                    >
                                      <Youtube className="w-3 h-3" />
                                      <span>סרטון הדרכה</span>
                                    </a>
                                  )}
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Bubble Footer: Timestamp HH:MM + Read Receipts (שלח / נמסר / נקרא ✓✓) */}
                          <div className="flex items-center justify-end gap-2 mt-1.5 text-[10px] text-slate-600 font-mono tabular-nums">
                            <span>{msg.meta.timestamp}</span>
                            {isOutgoing && renderStatusReceipt(msg.meta.readStatus)}
                          </div>
                        </div>
                      </div>

                      {/* Collapsible Inline Brain Trace Card directly attached underneath Noa AI bubble */}
                      {isNoa && msg.trace && (
                        <div className="max-w-[88%] sm:max-w-[82%] w-full bg-white/95 border border-blue-200/80 rounded-lg px-3 py-2 text-[11px] shadow-xs">
                          <button
                            type="button"
                            onClick={() => toggleBubbleTrace(msg.id, isTraceExpanded)}
                            className="w-full flex items-center justify-between gap-2 text-right cursor-pointer"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <Cpu className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                              <span className="font-semibold text-slate-800 truncate">
                                Brain Trace · {msgToolsTriggered.length} כלים (
                                {msgToolsTriggered.map((t) => t.name).join(', ') || 'ללא כלים'})
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0 font-mono text-slate-500 tabular-nums">
                              <span>{msg.trace.latencyMs}ms</span>
                              {isTraceExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </div>
                          </button>

                          {isTraceExpanded && (
                            <div className="mt-2 pt-2 border-t border-slate-100 space-y-2">
                              <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                                <span>מנוע: {msg.trace.modelUsed}</span>
                                <span>·</span>
                                <span>סיווג: {msg.trace.detectedTier}</span>
                                <span>·</span>
                                <span>שלב: {msg.trace.activeStage}</span>
                                {msg.trace.recommendedTruck && msg.trace.recommendedTruck !== 'none' && (
                                  <>
                                    <span>·</span>
                                    <span className="font-semibold text-emerald-700">
                                      משאית: {msg.trace.recommendedTruck === 'hachmat' ? 'חכמת 615-41-002' : 'עלי 651-51-701'}
                                    </span>
                                  </>
                                )}
                              </div>

                              {msgToolsTriggered.map((t, idx) => (
                                <div
                                  key={`${t.name}-${idx}`}
                                  className="p-2 bg-slate-50 border border-slate-200 rounded flex flex-col gap-0.5"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-mono font-semibold text-blue-700" dir="ltr">
                                      {t.name}
                                    </span>
                                    <span className="font-mono text-slate-400 tabular-nums">
                                      {t.latencyMs}ms
                                    </span>
                                  </div>
                                  <div className="text-slate-700">{t.resultSummary}</div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Dual Composer: Quick Scenarios + Send as Rami OR Simulate Customer via runNoaUnifiedBrain */}
              <div className="p-3.5 border-t border-slate-200 bg-[#F0F2F5] space-y-2.5">
                {quickPrompts.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {quickPrompts.slice(0, 3).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => handleSimulateIncomingCustomer(q)}
                        disabled={isSending}
                        className="px-2.5 py-1 text-[11px] text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-blue-50 hover:border-blue-300 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        סמלץ נכנסת: {q}
                      </button>
                    ))}
                  </div>
                )}

                <form onSubmit={handleSendAsRami} className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={composerText}
                    onChange={(e) => setComposerText(e.target.value)}
                    placeholder={
                      selectedChat.chatType === 'dispatch_group'
                        ? 'כתוב עדכון לקבוצת הסידור כראמי או סמלץ הודעה נכנסת...'
                        : 'כתוב הודעה ידנית כראמי (במקביל לנועה) או סמלץ הודעה נכנסת למוח...'
                    }
                    className="flex-1 px-3.5 py-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                  />

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="submit"
                      disabled={isSending || !composerText.trim() || !operator.canSendManual}
                      title={!operator.canSendManual ? 'חסום בהרשאות RBAC' : 'שלח ידנית כראמי'}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-white bg-[#008069] rounded-lg hover:bg-[#016A57] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {operator.canSendManual ? <Send className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                      <span>שלח כראמי (ידני)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSimulateIncomingCustomer()}
                      disabled={isSending || !composerText.trim()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <Bot className="w-3.5 h-3.5" />
                      <span>סמלץ נכנסת + נועה</span>
                    </button>
                  </div>
                </form>
              </div>
            </>
          ) : (
            <div className="p-8 text-center text-xs text-slate-500">בחר שיחה מהרשימה לצפייה וניהול.</div>
          )}
        </section>

        {/* Left (RTL end): Live Caller Memory, Mute, Resolve, Meetings & Brain Trace */}
        <aside className="xl:col-span-3 bg-white border border-slate-200 rounded-xl flex flex-col h-[720px] overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg w-full">
              <button
                type="button"
                onClick={() => setInspectorTab('memory')}
                className={`flex-1 py-1.5 px-2 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  inspectorTab === 'memory'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                זיכרון, השתקה ויומן
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('brain')}
                className={`flex-1 py-1.5 px-2 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  inspectorTab === 'brain'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Brain Trace וכללים
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5 text-xs">
            {inspectorTab === 'memory' && selectedChat ? (
              <>
                {/* Caller Context Separation (Business vs Personal) + Status Tag */}
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                      <User className="w-3.5 h-3.5 text-blue-600" />
                      <span>זיכרון איש קשר (Firestore)</span>
                    </div>
                    <span className="font-mono text-[10px] text-slate-500" dir="ltr">
                      {selectedPhoneKey}
                    </span>
                  </div>

                  {/* Business vs Personal Hard Separation */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setMemoryDraftScope('business')}
                      className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-md border text-[11px] font-semibold cursor-pointer ${
                        memoryDraftScope === 'business'
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <Briefcase className="w-3 h-3" />
                      <span>הקשר עסקי</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMemoryDraftScope('personal')}
                      className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-md border text-[11px] font-semibold cursor-pointer ${
                        memoryDraftScope === 'personal'
                          ? 'bg-purple-600 text-white border-purple-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <Heart className="w-3 h-3" />
                      <span>אישי / משפחתי</span>
                    </button>
                  </div>

                  {/* Operational Status Tag */}
                  <div>
                    <label className="block text-[11px] text-slate-600 font-medium mb-1">
                      סטטוס טיפול בשיחה
                    </label>
                    <select
                      value={memoryDraftStatus}
                      onChange={(e) => setMemoryDraftStatus(e.target.value as OperationalStatusTag)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                    >
                      <option value="open">פתוח</option>
                      <option value="handoff_to_rami">הועבר לראמי</option>
                      <option value="done">בוצע / טופל</option>
                      <option value="muted">מושתק</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-600 font-medium mb-1">
                      אתר / סניף פעיל
                    </label>
                    <input
                      type="text"
                      value={memoryDraftSite}
                      onChange={(e) => setMemoryDraftSite(e.target.value)}
                      placeholder="לדוגמה: העוגב 15, קרני שומרון"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-600 font-medium mb-1">
                      סיכום זיכרון למוח נועה
                    </label>
                    <textarea
                      rows={3}
                      value={memoryDraftSummary}
                      onChange={(e) => setMemoryDraftSummary(e.target.value)}
                      placeholder="העדפות משאית, קומקס, כללי חסימה או תזכורות..."
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 resize-y"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-600 font-medium mb-1">
                      הערות פנימיות לראמי
                    </label>
                    <input
                      type="text"
                      value={memoryDraftNotes}
                      onChange={(e) => setMemoryDraftNotes(e.target.value)}
                      placeholder="הערה קצרה לצוות..."
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveMemoryClick}
                    disabled={isSavingMemory}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isSavingMemory ? 'שומר...' : 'שמור זיכרון שיחה'}</span>
                  </button>
                </div>

                {/* Quick Actions: Temporary Mute & Mark Done */}
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                  <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <BellOff className="w-3.5 h-3.5 text-amber-600" />
                    <span>השתקה זמנית וסגירת פנייה</span>
                  </div>

                  {selectedContactMemory?.mutedUntil &&
                    selectedContactMemory.mutedUntil > Date.now() && (
                      <div className="p-2 rounded bg-rose-50 border border-rose-200 text-[11px] text-rose-800 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          מושתק עד{' '}
                          {selectedContactMemory.mutedUntil > 9000000000000
                            ? 'חסימה קבועה'
                            : new Date(selectedContactMemory.mutedUntil).toLocaleString('he-IL', {
                                hour: '2-digit',
                                minute: '2-digit',
                                day: '2-digit',
                                month: '2-digit',
                              })}
                        </span>
                      </div>
                    )}

                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleQuickMute(1)}
                      className="py-1.5 px-2 rounded-md border border-slate-200 bg-white hover:bg-amber-50 text-[11px] font-medium text-slate-700 cursor-pointer"
                    >
                      השתק שעה
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickMute(24)}
                      className="py-1.5 px-2 rounded-md border border-slate-200 bg-white hover:bg-amber-50 text-[11px] font-medium text-slate-700 cursor-pointer"
                    >
                      השתק 24ש׳
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickMute(0)}
                      className="py-1.5 px-2 rounded-md border border-slate-200 bg-white hover:bg-emerald-50 text-[11px] font-medium text-slate-700 cursor-pointer"
                    >
                      בטל השתקה
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleMarkChatResolved}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>סמן פנייה כטופלה / בוצע</span>
                  </button>
                </div>

                {/* Customer Sites & Recent Turns (Safely Array-Guarded) */}
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                  <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-blue-600" />
                    <span>אתרי לקוח ותורות אחרונים</span>
                  </div>
                  <div className="space-y-1">
                    <div className="text-[11px] font-medium text-slate-600">אתרי אספקה ({selectedChatSites.length}):</div>
                    {selectedChatSites.length === 0 ? (
                      <div className="text-[11px] text-slate-500">אין נתונים להצגה כרגע.</div>
                    ) : (
                      <ul className="space-y-1 text-[11px] text-slate-800">
                        {(Array.isArray(selectedChatSites) ? selectedChatSites : []).map((site, idx) => (
                          <li key={`${site}-${idx}`} className="px-2 py-1 bg-white border border-slate-200 rounded">
                            {site}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  {selectedChatRecentTurns.length > 0 && (
                    <div className="space-y-1 pt-1 border-t border-slate-200/70">
                      <div className="text-[11px] font-medium text-slate-600">
                        תורות אחרונים ({selectedChatRecentTurns.length}):
                      </div>
                      {(Array.isArray(selectedChatRecentTurns) ? selectedChatRecentTurns : [])
                        .slice(-3)
                        .map((turn, idx) => (
                          <div key={idx} className="p-1.5 bg-white border border-slate-200 rounded text-[11px] text-slate-700 truncate">
                            <span className="font-semibold">{turn.role || 'הודעה'}: </span>
                            <span>{turn.text || ''}</span>
                          </div>
                        ))}
                    </div>
                  )}
                </div>

                {/* Linked Calendar Meetings & Quick Meeting Scheduler */}
                <div className="p-3 bg-indigo-50/60 border border-indigo-200 rounded-lg space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-indigo-950 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                      <span>פגישות יומן ראמי ({selectedChatMeetings.length})</span>
                    </div>
                    {onQuickScheduleMeeting && (
                      <button
                        type="button"
                        onClick={handleOpenQuickMeeting}
                        className="px-2 py-1 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        + קבע פגישה
                      </button>
                    )}
                  </div>

                  {selectedChatMeetings.length === 0 ? (
                    <div className="text-[11px] text-indigo-800/80">
                      אין נתונים להצגה כרגע — אין פגישות מתוכננות המקושרות לשיחה זו.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {(Array.isArray(selectedChatMeetings) ? selectedChatMeetings : []).map((ev) => (
                        <div
                          key={ev.id}
                          className="p-2 bg-white border border-indigo-200 rounded-md space-y-0.5 text-[11px]"
                        >
                          <div className="font-semibold text-slate-900">{ev.title}</div>
                          <div className="text-indigo-700 font-mono tabular-nums">
                            {new Date(ev.startIso).toLocaleString('he-IL', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                          {ev.notes && (
                            <div className="text-slate-500 line-clamp-2">{ev.notes}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                {selectedChat && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                      <User className="w-3.5 h-3.5 text-blue-600" />
                      <span>פרופיל שיחה פעיל</span>
                    </div>
                    <div className="text-slate-700">סיווג: {selectedChat.tier}</div>
                    {selectedChat.comaxNumber && (
                      <div className="font-mono text-slate-600 tabular-nums">
                        קומקס: #{selectedChat.comaxNumber}
                      </div>
                    )}
                    {selectedChat.activeSite && (
                      <div className="text-slate-600">אתר: {selectedChat.activeSite}</div>
                    )}
                    {selectedChat.notes && (
                      <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-200/70">
                        {selectedChat.notes}
                      </div>
                    )}
                  </div>
                )}

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                  <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    <span>בדיקות הגנה ומצב נועה</span>
                  </div>

                  <div className="space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">מצב שיחה:</span>
                      <span className="font-semibold text-slate-900">
                        {selectedChat ? workModeShortLabel(selectedChat.workMode) : '-'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">חסימת הראל (050-5227724):</span>
                      <span className="text-emerald-700 font-semibold">אכיפה פעילה</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">שקט בקבוצות (@g.us):</span>
                      <span className="text-emerald-700 font-semibold">אכיפה פעילה</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">כללים מופעלים מהענן:</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {safeBehaviorRules.filter((r) => r.enabled).length}/{safeBehaviorRules.length}
                      </span>
                    </div>
                  </div>
                </div>

                {latestTrace ? (
                  <>
                    {latestTrace.recommendedTruck && latestTrace.recommendedTruck !== 'none' && (
                      <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg space-y-1">
                        <div className="flex items-center gap-1.5 font-semibold text-emerald-900">
                          <Truck className="w-3.5 h-3.5" />
                          <span>שיבוץ משאית מומלץ</span>
                        </div>
                        <div className="text-emerald-800">
                          {latestTrace.recommendedTruck === 'hachmat'
                            ? 'חכמת — מרצדס מנוף 615-41-002 (מ 572)'
                            : 'עלי — איסוזו פלטה 651-51-701'}
                        </div>
                      </div>
                    )}

                    <div className="space-y-2">
                      <div className="font-semibold text-slate-800">
                        כלים שהופעלו ({(Array.isArray(latestTrace.toolsTriggered) ? latestTrace.toolsTriggered : []).length})
                      </div>
                      {(Array.isArray(latestTrace.toolsTriggered) ? latestTrace.toolsTriggered : []).length === 0 ? (
                        <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-500">
                          אין הפעלת כלים בהודעה זו.
                        </div>
                      ) : (
                        (Array.isArray(latestTrace.toolsTriggered) ? latestTrace.toolsTriggered : []).map((t, idx) => (
                          <div
                            key={`${t.name}-${idx}`}
                            className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1 text-[11px]"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-mono font-semibold text-blue-700" dir="ltr">
                                {t.name}
                              </span>
                              <span className="font-mono text-slate-400 tabular-nums">{t.latencyMs}ms</span>
                            </div>
                            <div className="text-slate-700">{t.resultSummary}</div>
                          </div>
                        ))
                      )}
                    </div>

                    {(Array.isArray(latestTrace.guardrailsChecked) ? latestTrace.guardrailsChecked : []).length > 0 && (
                      <div className="space-y-1.5">
                        <div className="font-semibold text-slate-800">אימות חוקי ברזל</div>
                        {(Array.isArray(latestTrace.guardrailsChecked) ? latestTrace.guardrailsChecked : []).map((g, i) => (
                          <div
                            key={i}
                            className="p-2 bg-slate-50 border border-slate-200 rounded-lg text-[11px] flex items-start gap-2"
                          >
                            <AlertTriangle
                              className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                                g.passed ? 'text-emerald-600' : 'text-red-600'
                              }`}
                            />
                            <div>
                              <div className="font-medium text-slate-900">{g.rule}</div>
                              <div className="text-slate-500">{g.detail}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-500">
                    בחר שיחה עם מענה מוח מרכזי או סמלץ הודעה כדי לראות פירוט כלים בזמן אמת.
                  </div>
                )}
              </>
            )}
          </div>
        </aside>
      </div>

      {/* Confirmation Modal for Quick Meeting Creation from Chat */}
      {showQuickMeetingModal && selectedChat && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmQuickMeeting}
            className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-md w-full p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  אישור קביעת פגישה ביומן ראמי
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowQuickMeetingModal(false)}
                className="text-slate-500 hover:text-slate-900 font-semibold cursor-pointer"
              >
                ביטול
              </button>
            </div>

            <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-950 space-y-1">
              <div>
                <strong>משתתף / שיחה מקושרת:</strong> {selectedChat.name} ({selectedPhoneKey})
              </div>
              <div className="text-[11px] text-indigo-800">
                יומן יעד: rami.msarwa1@gmail.com + שמירה מסונכרנת ב-Firestore
              </div>
            </div>

            <div className="space-y-2.5">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">כותרת הפגישה</label>
                <input
                  type="text"
                  required
                  value={meetingDraftTitle}
                  onChange={(e) => setMeetingDraftTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">תאריך</label>
                  <input
                    type="date"
                    required
                    value={meetingDraftDate}
                    onChange={(e) => setMeetingDraftDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">שעה</label>
                  <input
                    type="time"
                    required
                    value={meetingDraftTime}
                    onChange={(e) => setMeetingDraftTime(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">הערות ומיקום</label>
                <textarea
                  rows={2}
                  value={meetingDraftNotes}
                  onChange={(e) => setMeetingDraftNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                />
              </div>

              <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={meetingSyncGoogle}
                  onChange={(e) => setMeetingSyncGoogle(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>שדר ישירות ל-Google Calendar (rami.msarwa1@gmail.com)</span>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowQuickMeetingModal(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
              >
                ביטול
              </button>
              <button
                type="submit"
                disabled={isCreatingMeeting}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                {isCreatingMeeting ? 'קובע פגישה...' : 'אשר וקבע פגישה'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
