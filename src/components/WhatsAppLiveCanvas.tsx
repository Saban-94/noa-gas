import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Bot,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  Eye,
  Hand,
  Image as ImageIcon,
  Lock,
  Radio,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Truck,
  User,
  Users,
  Volume2,
  VolumeX,
  Youtube,
} from 'lucide-react';
import { SIMULATOR_PERSONAS } from '../data/initialServerData';
import { exportChatHistory, type SendMessageOptions } from '../services/firebaseRealtimeLayer';
import type {
  BehaviorRuleDef,
  CatalogProduct,
  ChatFilterMode,
  ChatWorkMode,
  FirebaseChatRecord,
  FirebaseMessageRecord,
  FirebaseSyncStatus,
  OperatorProfile,
  ParallelInterventionRule,
  ServerToolDef,
} from '../types/studio';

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
  onToggleSound: () => void;
  onChangeLocalBridgeUrl: (url: string) => void;
  onSyncLocalBridge: (customUrl?: string) => Promise<{ ok: boolean; whatsappReady: boolean; count: number }>;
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
  { id: 'all', label: 'הכל' },
  { id: 'unread', label: 'לא נקרא' },
  { id: 'takeover', label: 'השתלטות' },
  { id: 'dispatch_group', label: 'קבוצת סידור' },
  { id: 'private', label: 'פרטי' },
];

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
  onToggleSound,
  onChangeLocalBridgeUrl,
  onSyncLocalBridge,
  onToggleGlobalNoaAutoReply,
  onUpdateChatSettings,
  onSendMessage,
  onRecordTelemetry,
}) => {
  const [selectedChatId, setSelectedChatId] = useState<string>(
    chats[0]?.chatId || '972549644335@c.us'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<ChatFilterMode>('all');
  const [composerText, setComposerText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [expandedTraceIds, setExpandedTraceIds] = useState<Record<string, boolean>>({});
  const [showBridgePanel, setShowBridgePanel] = useState(false);
  const [bridgeInputUrl, setBridgeInputUrl] = useState(localBridgeUrl || 'http://localhost:3001');
  const [isBridgeSyncing, setIsBridgeSyncing] = useState(false);
  const [isTogglingAutoReply, setIsTogglingAutoReply] = useState(false);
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

  const selectedChat = useMemo(
    () => chats.find((c) => c.chatId === selectedChatId) || chats[0],
    [chats, selectedChatId]
  );

  const currentMessages = useMemo(
    () => (selectedChat ? messagesByChat[selectedChat.chatId] || [] : []),
    [messagesByChat, selectedChat]
  );

  // Detect any brand-new incoming message across all chats to display live visual arrival alert
  const totalMessagesCount = useMemo(
    () => Object.values(messagesByChat).reduce((acc, list) => acc + list.length, 0),
    [messagesByChat]
  );

  useEffect(() => {
    if (prevTotalMessagesRef.current === 0) {
      prevTotalMessagesRef.current = totalMessagesCount;
      return;
    }
    if (totalMessagesCount > prevTotalMessagesRef.current) {
      let newest: { chatId: string; msg: FirebaseMessageRecord } | null = null;
      for (const [cId, list] of Object.entries(messagesByChat)) {
        const last = list[list.length - 1];
        if (last && (!newest || last.meta.ts > newest.msg.meta.ts)) {
          newest = { chatId: cId, msg: last };
        }
      }
      if (newest && newest.msg.meta.role === 'customer') {
        const targetChat = chats.find((c) => c.chatId === newest!.chatId);
        setIncomingToast({
          chatId: newest.chatId,
          senderName: targetChat?.name || newest.msg.meta.sender,
          preview: newest.msg.text,
          timestamp: newest.msg.meta.timestamp,
        });
      }
    }
    prevTotalMessagesRef.current = totalMessagesCount;
  }, [totalMessagesCount, messagesByChat, chats]);

  const filteredChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return chats.filter((chat) => {
      if (filterMode === 'unread' && chat.unreadCount === 0) return false;
      if (filterMode === 'takeover' && chat.workMode !== 'takeover') return false;
      if (filterMode === 'dispatch_group' && chat.chatType !== 'dispatch_group') return false;
      if (filterMode === 'private' && chat.chatType !== 'private') return false;

      if (!q) return true;
      const msgsText = (messagesByChat[chat.chatId] || [])
        .map((m) => m.text)
        .join(' ')
        .toLowerCase();
      return (
        chat.name.toLowerCase().includes(q) ||
        chat.phone.toLowerCase().includes(q) ||
        chat.lastMessageText.toLowerCase().includes(q) ||
        msgsText.includes(q)
      );
    });
  }, [chats, filterMode, searchQuery, messagesByChat]);

  const unreadTotal = useMemo(
    () => chats.reduce((acc, c) => acc + (c.unreadCount || 0), 0),
    [chats]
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

  const handleSendAsRami = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const text = composerText.trim();
    if (!text || !selectedChat || isSending) return;
    setIsSending(true);
    setActionNotice(null);

    const res = await onSendMessage({
      chatId: selectedChat.chatId,
      text,
      role: 'rami',
      senderName: operator.name,
      source:
        selectedChat.chatType === 'dispatch_group'
          ? 'ראמי ידני · קבוצת סידור'
          : 'ראמי ידני',
    });

    if (!res.ok && res.error) {
      setActionNotice(res.error);
    } else {
      setComposerText('');
      if (selectedChat.workMode === 'parallel') {
        setActionNotice(
          res.deliveredToBridge
            ? 'נשלח ל-WhatsApp החי דרך הגשר המקומי וסומן אצל נועה (seenByNoa).'
            : 'נשלח והועבר לתור השליחה של השרת המקומי — סומן אצל נועה (seenByNoa).'
        );
      } else if (res.deliveredToBridge) {
        setActionNotice('ההודעה הידנית נשלחה ישירות אל ה-WhatsApp החי דרך השרת המקומי.');
      }
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    }
    setIsSending(false);
  };

  const handleConnectBridgeClick = async () => {
    const clean = bridgeInputUrl.trim().replace(/\/$/, '') || 'http://localhost:3001';
    onChangeLocalBridgeUrl(clean);
    setIsBridgeSyncing(true);
    const res = await onSyncLocalBridge(clean);
    setIsBridgeSyncing(false);
    if (res.ok) {
      setActionNotice(
        `חובר לשרת המקומי (${clean}) — ${
          res.whatsappReady ? 'WhatsApp Web מוכן ופעיל' : 'השרת זמין (ממתין לסריקת QR)'
        }, סונכרנו ${res.count} הודעות.`
      );
    } else {
      setActionNotice(
        `השרת המקומי בכתובת ${clean} לא ענה כרגע — הממשק ממשיך לסנכרן דרך Firebase/ענן ללא שגיאות.`
      );
    }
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
    const matchedProd = catalog.find(
      (c) =>
        text.includes(c.sku) ||
        c.name.includes(text) ||
        c.keywords.some((kw) => text.toLowerCase().includes(kw.toLowerCase()))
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

    if (syncStatus.apiAvailable === false) {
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
      const chatMsgs = messagesByChat[targetChat.chatId] || [];
      const res = await fetch('/api/simulate-chat', {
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
            role: m.meta.role === 'customer' ? 'user' : 'assistant',
            text: m.text,
          })),
          systemPrompt,
          activeTools,
          behaviorRules,
          catalogSample: catalog,
        }),
      });

      const ct = res.headers.get('content-type') || '';
      if (res.status === 404 || !ct.includes('application/json')) {
        throw new Error('api_unavailable');
      }
      const data = await res.json();
      if (res.ok) {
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
          const noticeText = reasonMessages[data.blockReason] || `נחסם מענה: ${data.blockReason}`;
          await onSendMessage({
            chatId: targetChat.chatId,
            text: noticeText,
            role: 'system',
            senderName: 'בקר runNoaUnifiedBrain',
            source:
              data.blockReason === 'HAREL_HARD_BLOCK'
                ? 'חסימת מענה (הראל)'
                : data.blockReason === 'GROUP_SILENCE'
                ? 'קבוצת סידור (האזנה שקטה)'
                : data.blockReason === 'RAMI_TAKEOVER_ACTIVE'
                ? 'השתלטות'
                : data.blockReason === 'READ_ONLY_MONITOR'
                ? 'צפייה בלבד'
                : 'מנגנון הגנה',
            blocked: true,
            blockReason: data.blockReason,
            trace: {
              detectedTier: data.detectedTier || targetChat.tier,
              activeStage: data.blockReason || 'BLOCKED',
              toolsTriggered: data.toolsTriggered || [],
              guardrailsChecked: data.guardrailsChecked || [],
              latencyMs: data.latencyMs || 15,
              modelUsed: data.modelUsed || 'deterministic-guardrail',
              blocked: true,
              blockReason: data.blockReason,
            },
          });
        } else if (data.reply) {
          const matchedCard = catalog.find(
            (c) => c.sku === data.matchedSku || data.reply.includes(c.sku)
          );
          await onSendMessage({
            chatId: targetChat.chatId,
            text: data.reply,
            role: 'noa',
            senderName: 'נועה AI',
            source: 'נועה AI',
            productCard: matchedCard,
            trace: {
              detectedTier: data.detectedTier || targetChat.tier,
              activeStage: data.activeStage || 'ACTIVE',
              recommendedTruck: data.recommendedTruck,
              toolsTriggered: data.toolsTriggered || [],
              guardrailsChecked: data.guardrailsChecked || [],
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
    const otherChat = chats.find((c) => c.chatId !== selectedChat?.chatId) || chats[0];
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
      {/* Top Sync, Live Simulator, Local Bridge & Global Auto-Reply Controls */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold text-slate-900">WhatsApp Canvas & Live Bridge</span>
            <span className="text-slate-300" aria-hidden="true">|</span>
            <span
              className={`inline-flex items-center gap-1.5 font-medium ${
                syncStatus.wsConnected || syncStatus.mode === 'connected_rtdb'
                  ? 'text-emerald-700'
                  : syncStatus.sseConnected || syncStatus.localBridgeConnected
                  ? 'text-blue-700'
                  : 'text-amber-700'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>
                {syncStatus.transportLabel ||
                  (syncStatus.wsConnected
                    ? 'WebSocket חי (דו-כיווני)'
                    : syncStatus.mode === 'connected_rtdb'
                    ? 'Firebase RTDB מסונכרן חי'
                    : syncStatus.sseConnected
                    ? 'Real-time SSE + גיבוי RTDB פעיל'
                    : 'מצב גשר מקומי / מטמון (ללא 404)')}
              </span>
            </span>
            <span className="text-slate-300 hidden sm:inline" aria-hidden="true">·</span>
            <span
              className={`text-[11px] font-medium ${
                syncStatus.localBridgeConnected ? 'text-emerald-700' : 'text-slate-500'
              }`}
            >
              {syncStatus.localBridgeConnected
                ? syncStatus.localWhatsappReady
                  ? 'גשר מקומי: WhatsApp מחובר'
                  : 'גשר מקומי: זמין (ממתין ל-WA)'
                : 'גשר מקומי: המתנה לחיבור'}
            </span>
            <span className="text-slate-300 hidden md:inline" aria-hidden="true">·</span>
            <span className="text-slate-500 tabular-nums hidden md:inline">
              Hot Reload #{syncStatus.hotReloadRevision}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
              onClick={() => setShowBridgePanel((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showBridgePanel
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>גשר שרת מקומי וזרימה חיה</span>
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

        {showBridgePanel && (
          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center text-xs">
            <div className="lg:col-span-5 flex flex-wrap items-center gap-2">
              <label className="text-slate-600 font-medium whitespace-nowrap">כתובת שרת מקומי:</label>
              <input
                type="text"
                dir="ltr"
                value={bridgeInputUrl}
                onChange={(e) => setBridgeInputUrl(e.target.value)}
                placeholder="http://localhost:3001"
                className="flex-1 min-w-[180px] px-3 py-1.5 font-mono text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
              />
              <button
                type="button"
                onClick={handleConnectBridgeClick}
                disabled={isBridgeSyncing}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {isBridgeSyncing ? 'מתחבר...' : 'חבר וסנכרן עכשיו'}
              </button>
            </div>

            <div className="lg:col-span-7 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-700">
              <span className="font-semibold text-slate-900">
                1. noa_server_v2.mjs (WhatsApp חי)
              </span>
              <span className="text-slate-400">←</span>
              <span className="font-semibold text-blue-700">
                2. WebSocket + SSE + Firebase RTDB (ללא 404)
              </span>
              <span className="text-slate-400">←</span>
              <span className="font-semibold text-emerald-700">
                3. Canvas צפייה / השתלטות / Hot Reload #{syncStatus.hotReloadRevision}
              </span>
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
            {filteredChats.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">לא נמצאו שיחות התואמות לסינון.</div>
            ) : (
              filteredChats.map((chat) => {
                const isSelected = selectedChat?.chatId === chat.chatId;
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

                      <div className="flex items-center justify-between gap-2 text-[11px] pt-0.5">
                        <span className="text-slate-500 truncate">
                          {chat.lastMessageSource} · {workModeShortLabel(chat.workMode)}
                        </span>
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
              </div>

              {/* Scrollable WhatsApp Canvas Stream (#EFEAE2 authentic warm light WhatsApp surface) */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5 bg-[#EFEAE2]">
                {currentMessages.map((msg) => {
                  const isCustomer = msg.meta.role === 'customer';
                  const isSystem = msg.meta.role === 'system';
                  const isRami = msg.meta.role === 'rami';
                  const isNoa = msg.meta.role === 'noa';
                  const sourceTag = resolveBubbleSourceTag(msg, selectedChat);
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
                                  Brain Trace · {msg.trace.activeStage} ({msg.trace.toolsTriggered.length} כלים)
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
                                {msg.trace.guardrailsChecked.map((g, i) => (
                                  <div key={i} className="flex items-start gap-1.5 text-slate-700">
                                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                                    <span>
                                      <strong>{g.rule}:</strong> {g.detail}
                                    </span>
                                  </div>
                                ))}
                                {msg.trace.toolsTriggered.map((t, i) => (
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

                          {/* Optional Media Product Card inside WhatsApp Bubble */}
                          {msg.productCard && (
                            <div className="mt-2.5 p-2.5 bg-white border border-slate-200 rounded-lg space-y-2">
                              <div className="flex items-start gap-2.5">
                                {msg.productCard.imageUrl ? (
                                  <img
                                    src={msg.productCard.imageUrl}
                                    alt={msg.productCard.name}
                                    referrerPolicy="no-referrer"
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
                                Brain Trace · {msg.trace.toolsTriggered.length} כלים (
                                {msg.trace.toolsTriggered.map((t) => t.name).join(', ') || 'ללא כלים'})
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

                              {msg.trace.toolsTriggered.map((t, idx) => (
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
                })}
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

        {/* Right/End: Live Brain Trace & Guardrails Inspector */}
        <aside className="xl:col-span-3 bg-white border border-slate-200 rounded-xl flex flex-col h-[720px] overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-blue-600 shrink-0" />
              <h3 className="text-xs font-semibold text-slate-900">
                ניטור מוח מרכזי וכללים
              </h3>
            </div>
            <span className="text-[11px] font-mono text-slate-400">noa_central_brain</span>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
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
                    {behaviorRules.filter((r) => r.enabled).length}/{behaviorRules.length}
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
                    כלים שהופעלו ({latestTrace.toolsTriggered.length})
                  </div>
                  {latestTrace.toolsTriggered.length === 0 ? (
                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-500">
                      אין הפעלת כלים בהודעה זו.
                    </div>
                  ) : (
                    latestTrace.toolsTriggered.map((t, idx) => (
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

                {latestTrace.guardrailsChecked.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="font-semibold text-slate-800">אימות חוקי ברזל</div>
                    {latestTrace.guardrailsChecked.map((g, i) => (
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
          </div>
        </aside>
      </div>
    </div>
  );
};
