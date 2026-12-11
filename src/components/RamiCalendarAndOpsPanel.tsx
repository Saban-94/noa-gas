import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellOff,
  Briefcase,
  Calendar,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Heart,
  Link2,
  MessageSquare,
  Plus,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  ContextScope,
  HandoffInquiry,
  NoaTaskRecord,
  OperationalStatusTag,
  RamiCalendarEvent,
  WhatsappContactMemory,
} from '../types/studio';
import type { CalendarSyncBannerState } from '../services/firestoreWorkspaceSync';
import { RAMI_CALENDAR_EMAIL } from '../services/googleCalendarService';
import { GoogleAuthBanner } from './GoogleAuthBanner';
import type { FocusedChatJumpRequest } from './WhatsAppLiveCanvas';

interface RamiCalendarAndOpsPanelProps {
  user: User | null;
  hasCalendarToken: boolean;
  authError: string | null;
  firestoreConnected: boolean;
  calendarBanner: CalendarSyncBannerState;
  isLoading?: boolean;
  contacts: WhatsappContactMemory[];
  handoffs: HandoffInquiry[];
  tasks: NoaTaskRecord[];
  calendarEvents: RamiCalendarEvent[];
  onSignIn: () => void;
  onSignOut: () => void;
  onRefreshCalendar: () => void;
  onJumpToChat: (req: Omit<FocusedChatJumpRequest, 'nonce'>) => void;
  onUpdateHandoff: (item: HandoffInquiry) => Promise<unknown>;
  onUpsertTask: (task: NoaTaskRecord) => Promise<unknown>;
  onScheduleMeeting: (input: {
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
}

const STATUS_META: Record<OperationalStatusTag, { label: string; cls: string }> = {
  open: { label: 'פתוח', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  handoff_to_rami: { label: 'הועבר לראמי', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  done: { label: 'בוצע', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  muted: { label: 'מושתק', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};

const EVENT_STATUS_META: Record<RamiCalendarEvent['status'], { label: string; cls: string }> = {
  confirmed: { label: 'מאושר', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  tentative: { label: 'בהמתנה', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  done: { label: 'בוצע', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  cancelled: { label: 'בוטל', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};

function formatHebDateTime(iso: string): { dateLabel: string; timeLabel: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return { dateLabel: iso.slice(0, 10), timeLabel: '--:--' };
  }
  return {
    dateLabel: d.toLocaleDateString('he-IL', {
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
    }),
    timeLabel: d.toLocaleTimeString('he-IL', {
      hour: '2-digit',
      minute: '2-digit',
    }),
  };
}

export const RamiCalendarAndOpsPanel: React.FC<RamiCalendarAndOpsPanelProps> = ({
  user,
  hasCalendarToken,
  authError,
  firestoreConnected,
  calendarBanner,
  isLoading = false,
  contacts,
  handoffs,
  tasks,
  calendarEvents,
  onSignIn,
  onSignOut,
  onRefreshCalendar,
  onJumpToChat,
  onUpdateHandoff,
  onUpsertTask,
  onScheduleMeeting,
}) => {
  const safeContacts = Array.isArray(contacts) ? contacts : [];
  const safeHandoffs = Array.isArray(handoffs) ? handoffs : [];
  const safeTasks = Array.isArray(tasks) ? tasks : [];
  const safeCalendarEvents = Array.isArray(calendarEvents) ? calendarEvents : [];

  const [contextFilter, setContextFilter] = useState<'all' | ContextScope>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | OperationalStatusTag>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [taskViewKind, setTaskViewKind] = useState<'work' | 'private'>('work');

  // New task state
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskTime, setNewTaskTime] = useState('10:00');
  const [newTaskPlace, setNewTaskPlace] = useState('סניף החרש 10 הוד השרון');
  const [newTaskPhoneKey, setNewTaskPhoneKey] = useState('');

  // Meeting confirmation modal state
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [meetingTitle, setMeetingTitle] = useState('');
  const [meetingContactKey, setMeetingContactKey] = useState(
    safeContacts[0]?.phoneKey || '972549644335'
  );
  const [meetingDate, setMeetingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [meetingTime, setMeetingTime] = useState('11:00');
  const [meetingDurationMin, setMeetingDurationMin] = useState(45);
  const [meetingScope, setMeetingScope] = useState<ContextScope>('business');
  const [meetingNotes, setMeetingNotes] = useState('');
  const [syncToGoogle, setSyncToGoogle] = useState(true);
  const [jumpAfterSchedule, setJumpAfterSchedule] = useState(true);
  const [isSubmittingMeeting, setIsSubmittingMeeting] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredEvents = useMemo(() => {
    return safeCalendarEvents.filter((ev) => {
      if (contextFilter !== 'all' && ev.contextScope !== contextFilter) return false;
      if (normalizedQuery) {
        const hay = `${ev.title} ${ev.participantName} ${ev.contactPhoneKey} ${ev.notes}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }
      return true;
    });
  }, [safeCalendarEvents, contextFilter, normalizedQuery]);

  const filteredHandoffs = useMemo(() => {
    return safeHandoffs.filter((h) => {
      if (contextFilter !== 'all' && h.contextScope !== contextFilter) return false;
      if (statusFilter !== 'all' && h.status !== statusFilter) return false;
      if (normalizedQuery) {
        const hay = `${h.customerName} ${h.reason} ${h.summary} ${h.contactPhoneKey}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }
      return true;
    });
  }, [safeHandoffs, contextFilter, statusFilter, normalizedQuery]);

  const filteredTasks = useMemo(() => {
    return safeTasks.filter((t) => {
      if (t.kind !== taskViewKind) return false;
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (normalizedQuery) {
        const hay = `${t.title} ${t.place} ${t.contactPhoneKey}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }
      return true;
    });
  }, [safeTasks, taskViewKind, statusFilter, normalizedQuery]);

  const filteredContacts = useMemo(() => {
    return safeContacts.filter((c) => {
      if (contextFilter !== 'all' && c.contextScope !== contextFilter) return false;
      if (statusFilter !== 'all' && c.statusTag !== statusFilter) return false;
      if (normalizedQuery) {
        const hay = `${c.name} ${c.phone} ${c.memorySummary} ${c.activeSite} ${c.tier}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }
      return true;
    });
  }, [safeContacts, contextFilter, statusFilter, normalizedQuery]);

  const selectedMeetingContact = useMemo(
    () => safeContacts.find((c) => c.phoneKey === meetingContactKey),
    [safeContacts, meetingContactKey]
  );

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = newTaskTitle.trim();
    if (!cleanTitle) return;
    await onUpsertTask({
      id: `task_${Date.now()}`,
      kind: taskViewKind,
      title: cleanTitle,
      dueDate: new Date().toISOString().slice(0, 10),
      dueTime: newTaskTime || '10:00',
      dow: 'היום',
      place: newTaskPlace.trim(),
      leadMin: 15,
      status: 'open',
      contactPhoneKey: newTaskPhoneKey.trim(),
      updatedAt: new Date().toISOString(),
    });
    setNewTaskTitle('');
    setActionNotice(
      `נשמרה ${taskViewKind === 'work' ? 'משימת עבודה' : 'משימה פרטית'} חדשה והסתנכרנה בהצלחה.`
    );
  };

  const handleConfirmScheduleMeeting = async () => {
    setIsSubmittingMeeting(true);
    setActionNotice(null);
    try {
      const startDt = new Date(`${meetingDate}T${meetingTime}:00`);
      const validStart = Number.isNaN(startDt.getTime()) ? new Date() : startDt;
      const endDt = new Date(validStart.getTime() + meetingDurationMin * 60_000);
      const participant = selectedMeetingContact?.name || meetingContactKey || 'לקוח';
      const resolvedTitle =
        meetingTitle.trim() || `פגישת תיאום — ${participant}`;
      const chatId = `${meetingContactKey}@c.us`;

      const res = await onScheduleMeeting({
        title: resolvedTitle,
        startIso: validStart.toISOString(),
        endIso: endDt.toISOString(),
        participantName: participant,
        contactPhoneKey: meetingContactKey,
        chatId,
        contextScope: meetingScope,
        notes: meetingNotes.trim(),
        syncToGoogleCalendar: syncToGoogle && hasCalendarToken,
      });

      setShowScheduleModal(false);
      setMeetingTitle('');
      setMeetingNotes('');
      setActionNotice(
        res.googleNotice
          ? res.googleNotice
          : `הפגישה "${res.event.title}" נשמרה ביומן וקישרה ישירות לצ׳אט ${participant}.`
      );

      if (jumpAfterSchedule) {
        onJumpToChat({
          chatId: res.event.chatId,
          phoneKey: res.event.contactPhoneKey,
          participantName: res.event.participantName,
          eventTitle: res.event.title,
          eventTime: formatHebDateTime(res.event.startIso).timeLabel,
        });
      }
    } finally {
      setIsSubmittingMeeting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top command & auth bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <Calendar className="w-5 h-5 text-blue-600 shrink-0" />
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                יומן ראמי — {RAMI_CALENDAR_EMAIL}
              </h2>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500 flex-wrap">
              <span>
                {firestoreConnected
                  ? 'סנכרון Firestore חי פעיל (onSnapshot)'
                  : 'מצב גיבוי מקומי + שרת'}
              </span>
              <span aria-hidden="true">·</span>
              <span>פניות פתוחות: {safeHandoffs.filter((h) => h.status !== 'done').length}</span>
              <span aria-hidden="true">·</span>
              <span>משימות פתוחות: {safeTasks.filter((t) => t.status !== 'done').length}</span>
              <span aria-hidden="true">·</span>
              <span>פגישות מקושרות: {safeCalendarEvents.length}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <GoogleAuthBanner
              user={user}
              hasCalendarToken={hasCalendarToken}
              onSignIn={onSignIn}
              onSignOut={onSignOut}
              onRefreshCalendar={onRefreshCalendar}
              authError={authError}
            />
            <button
              type="button"
              onClick={() => setShowScheduleModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CalendarPlus className="w-4 h-4" />
              <span>קבע פגישה חדשה</span>
            </button>
          </div>
        </div>

        {/* Graceful Calendar Banner */}
        <div
          className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-3 flex-wrap ${
            calendarBanner.status === 'synced'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : calendarBanner.status === 'permission_denied' || calendarBanner.status === 'error'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-slate-50 border-slate-200 text-slate-700'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {calendarBanner.status === 'synced' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : calendarBanner.status === 'permission_denied' || calendarBanner.status === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            ) : (
              <Clock className="w-4 h-4 text-slate-500 shrink-0" />
            )}
            <span>{calendarBanner.message}</span>
          </div>
          {calendarBanner.lastSyncedAt && (
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              עדכון אחרון: {calendarBanner.lastSyncedAt}
            </span>
          )}
        </div>

        {actionNotice && (
          <div className="px-3.5 py-2 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-center justify-between gap-2">
            <span>{actionNotice}</span>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              className="text-blue-700 font-semibold hover:underline shrink-0 cursor-pointer"
            >
              סגור
            </button>
          </div>
        )}

        {/* Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: 'הכול' },
                  { id: 'business', label: 'עסקי בלבד' },
                  { id: 'personal', label: 'אישי / משפחתי בלבד' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setContextFilter(opt.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    contextFilter === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: 'כל הסטטוסים' },
                  { id: 'open', label: 'פתוח' },
                  { id: 'handoff_to_rami', label: 'הועבר לראמי' },
                  { id: 'done', label: 'בוצע' },
                  { id: 'muted', label: 'מושתק' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatusFilter(st.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    statusFilter === st.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative min-w-[230px] flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="חיפוש לפי לקוח, טלפון, משימה או פגישה..."
              className="w-full pr-9 pl-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>
      </section>

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Column 1: Online Calendar + Live Handoffs (7 cols) */}
        <div className="xl:col-span-7 space-y-5">
          {/* Calendar Events */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  אירועים ופגישות מקושרות לשיחה ({filteredEvents.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  לחיצה על כל פגישה תפתח מיד את השיחה המקושרת בקנבס WhatsApp עם באנר מיקוד.
                </p>
              </div>
              <span className="text-xs font-mono text-slate-400 tabular-nums">
                Google + Firestore
              </span>
            </div>

            {isLoading || calendarBanner.status === 'syncing' ? (
              <div className="p-8 text-center space-y-2">
                <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-xs text-slate-500">טוען אירועי יומן...</p>
              </div>
            ) : filteredEvents.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm text-slate-500">אין נתונים להצגה כרגע — לא נמצאו פגישות תואמות.</p>
                <button
                  type="button"
                  onClick={() => setShowScheduleModal(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  <span>תאם פגישה ראשונה</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {(Array.isArray(filteredEvents) ? filteredEvents : []).map((ev) => {
                  const dt = formatHebDateTime(ev.startIso);
                  const st = EVENT_STATUS_META[ev.status] || EVENT_STATUS_META.confirmed;
                  return (
                    <div
                      key={ev.id}
                      onClick={() =>
                        onJumpToChat({
                          chatId: ev.chatId || `${ev.contactPhoneKey}@c.us`,
                          phoneKey: ev.contactPhoneKey,
                          participantName: ev.participantName,
                          eventTitle: ev.title,
                          eventTime: `${dt.dateLabel} · ${dt.timeLabel}`,
                        })
                      }
                      className="p-4 hover:bg-slate-50/90 transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-mono font-bold text-blue-700 tabular-nums">
                            {dt.dateLabel} · {dt.timeLabel}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className={`px-2 py-0.5 text-[11px] font-semibold border rounded ${st.cls}`}>
                            {st.label}
                          </span>
                          <span className="text-[11px] text-slate-500 flex items-center gap-1">
                            {ev.contextScope === 'personal' ? (
                              <>
                                <Heart className="w-3 h-3 text-rose-500" /> אישי
                              </>
                            ) : (
                              <>
                                <Briefcase className="w-3 h-3 text-slate-500" /> עסקי
                              </>
                            )}
                          </span>
                        </div>

                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {ev.title}
                        </div>

                        <div className="flex items-center gap-2 text-xs text-slate-500 flex-wrap">
                          <span>משתתף: {ev.participantName || 'לא צוין'}</span>
                          {ev.contactPhoneKey && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums" dir="ltr">
                                {ev.contactPhoneKey}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>
                            {ev.source === 'google_calendar' ? 'Google Calendar' : 'סנכרון נועה'}
                          </span>
                        </div>

                        {ev.notes && (
                          <p className="text-xs text-slate-600 line-clamp-2 pt-0.5">{ev.notes}</p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onJumpToChat({
                            chatId: ev.chatId || `${ev.contactPhoneKey}@c.us`,
                            phoneKey: ev.contactPhoneKey,
                            participantName: ev.participantName,
                            eventTitle: ev.title,
                            eventTime: `${dt.dateLabel} · ${dt.timeLabel}`,
                          });
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>פתח שיחה בקנבס</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Escalated Handoffs */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  פניות שהועברו לראמי והתערבות נציג ({filteredHandoffs.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  הפרדה קשיחה בין פניות עסקיות לפרטיות — לחיצה פותחת ישירות את ההקשר ב-WhatsApp.
                </p>
              </div>
            </div>

            {filteredHandoffs.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                אין פניות תואמות לסינון הנוכחי.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredHandoffs.map((item) => {
                  const st = STATUS_META[item.status] || STATUS_META.open;
                  return (
                    <div key={item.id} className="p-4 space-y-2 hover:bg-slate-50/70">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-slate-900">
                            {item.customerName}
                          </span>
                          <span className="font-mono text-xs text-slate-500 tabular-nums" dir="ltr">
                            {item.contactPhoneKey}
                          </span>
                          <span className={`px-2 py-0.5 text-[11px] font-semibold border rounded ${st.cls}`}>
                            {st.label}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {item.contextScope === 'personal' ? 'אישי/פרטי' : 'עסקי'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {item.status !== 'done' && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateHandoff({
                                  ...item,
                                  status: 'done',
                                  updatedAt: new Date().toISOString(),
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>סמן כבוצע</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              onJumpToChat({
                                chatId: item.chatId || `${item.contactPhoneKey}@c.us`,
                                phoneKey: item.contactPhoneKey,
                                participantName: item.customerName,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            <span>קפוץ לשיחה</span>
                          </button>
                        </div>
                      </div>

                      <div className="text-xs font-semibold text-slate-800">{item.reason}</div>
                      {item.summary && (
                        <p className="text-xs text-slate-600 leading-relaxed">{item.summary}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Column 2: Tasks Engine (strict work/private split) + Live Caller Memory (5 cols) */}
        <div className="xl:col-span-5 space-y-5">
          {/* Tasks Engine */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h3 className="text-sm font-bold text-slate-900">מנוע משימות של נועה</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  הפרדה קשיחה בין משימות עבודה למשימות פרטיות.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setTaskViewKind('work')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    taskViewKind === 'work'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  עבודה ({safeTasks.filter((t) => t.kind === 'work').length})
                </button>
                <button
                  type="button"
                  onClick={() => setTaskViewKind('private')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    taskViewKind === 'private'
                      ? 'bg-white text-rose-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  פרטיות ({safeTasks.filter((t) => t.kind === 'private').length})
                </button>
              </div>
            </div>

            {/* Add task form */}
            <form onSubmit={handleCreateTask} className="p-3.5 border-b border-slate-100 bg-slate-50/70 space-y-2">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder={
                    taskViewKind === 'work'
                      ? 'הוסף משימת עבודה (לוגיסטיקה/הזמנה/לקוח)...'
                      : 'הוסף משימה פרטית / תזכורת אישית...'
                  }
                  className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>הוסף</span>
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="time"
                  value={newTaskTime}
                  onChange={(e) => setNewTaskTime(e.target.value)}
                  className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-md font-mono tabular-nums"
                  aria-label="שעת יעד"
                />
                <input
                  type="text"
                  value={newTaskPlace}
                  onChange={(e) => setNewTaskPlace(e.target.value)}
                  placeholder="מיקום"
                  className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-md"
                />
                <input
                  type="text"
                  value={newTaskPhoneKey}
                  onChange={(e) => setNewTaskPhoneKey(e.target.value)}
                  placeholder="טלפון מקושר"
                  dir="ltr"
                  className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-md font-mono"
                />
              </div>
            </form>

            {filteredTasks.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                אין משימות פתוחות בקטגוריה זו.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredTasks.map((task) => {
                  const st = STATUS_META[task.status] || STATUS_META.open;
                  return (
                    <div key={task.id} className="p-3.5 flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`px-2 py-0.5 text-[11px] font-semibold border rounded ${st.cls}`}>
                            {st.label}
                          </span>
                          <span className="text-xs font-mono text-slate-500 tabular-nums">
                            {task.dueDate} · {task.dueTime}
                          </span>
                        </div>
                        <div
                          className={`text-xs font-semibold ${
                            task.status === 'done'
                              ? 'line-through text-slate-400'
                              : 'text-slate-900'
                          }`}
                        >
                          {task.title}
                        </div>
                        {task.place && (
                          <div className="text-[11px] text-slate-500">מיקום: {task.place}</div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {task.contactPhoneKey && (
                          <button
                            type="button"
                            onClick={() =>
                              onJumpToChat({
                                chatId: `${task.contactPhoneKey}@c.us`,
                                phoneKey: task.contactPhoneKey,
                              })
                            }
                            className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                            title="פתח שיחה מקושרת"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onUpsertTask({
                              ...task,
                              status: task.status === 'done' ? 'open' : 'done',
                              updatedAt: new Date().toISOString(),
                            })
                          }
                          className={`px-2.5 py-1 rounded-md text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                            task.status === 'done'
                              ? 'border-slate-200 bg-slate-50 text-slate-600'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          }`}
                        >
                          {task.status === 'done' ? 'פתח מחדש' : 'בוצע'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Live Caller Memory */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">
                זיכרון שיחות ואנשי קשר ({filteredContacts.length})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                whatsapp_contacts מסונכרן עם Firestore · מצב השתקה והקשר לכל פונה.
              </p>
            </div>

            <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
              {isLoading ? (
                <div className="p-6 text-center text-xs text-slate-500">טוען נתוני אנשי קשר...</div>
              ) : filteredContacts.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">אין נתונים להצגה כרגע.</div>
              ) : (
                (Array.isArray(filteredContacts) ? filteredContacts : []).map((c) => {
                  const isHarel = c.phoneKey.endsWith('505227724');
                  const isTempMuted = c.mutedUntil > Date.now();
                  const st = STATUS_META[c.statusTag] || STATUS_META.open;
                  return (
                    <div key={c.phoneKey} className="p-3.5 space-y-1.5 hover:bg-slate-50/70">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0 flex-wrap">
                          <UserCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="text-xs font-bold text-slate-900 truncate">{c.name}</span>
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums" dir="ltr">
                            {c.phone}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onJumpToChat({
                              chatId: `${c.phoneKey}@c.us`,
                              phoneKey: c.phoneKey,
                              participantName: c.name,
                            })
                          }
                          className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          פתח בקנבס
                        </button>
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-slate-500 flex-wrap">
                        <span className={`px-1.5 py-0.5 font-semibold border rounded ${st.cls}`}>
                          {st.label}
                        </span>
                        <span>{c.contextScope === 'personal' ? 'הקשר אישי/פרטי' : 'הקשר עסקי'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{c.tier}</span>
                        {isHarel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-rose-700 font-semibold">חסימת ברזל להראל</span>
                          </>
                        )}
                        {!isHarel && isTempMuted && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                              <BellOff className="w-3 h-3" /> מושתק זמנית
                            </span>
                          </>
                        )}
                      </div>

                      {c.memorySummary && (
                        <p className="text-xs text-slate-600 line-clamp-2">{c.memorySummary}</p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Confirmation Modal for Scheduling Meeting */}
      {showScheduleModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-lg w-full p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <CalendarPlus className="w-5 h-5 text-blue-600" />
                <h3 className="text-base font-bold text-slate-900">
                  אישור קביעת פגישה ביומן ראמי
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowScheduleModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="סגור חלון"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  איש קשר / שיחת WhatsApp מקושרת
                </label>
                <select
                  value={meetingContactKey}
                  onChange={(e) => setMeetingContactKey(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white text-slate-900"
                >
                  {(Array.isArray(safeContacts) ? safeContacts : []).map((c) => (
                    <option key={c.phoneKey} value={c.phoneKey}>
                      {c.name} ({c.phone}) — {c.contextScope === 'personal' ? 'פרטי' : 'עסקי'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">כותרת הפגישה</label>
                <input
                  type="text"
                  value={meetingTitle}
                  onChange={(e) => setMeetingTitle(e.target.value)}
                  placeholder="לדוגמה: תיאום הזמנת פרויקט שלד — סניף התלמיד 6"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">תאריך</label>
                  <input
                    type="date"
                    value={meetingDate}
                    onChange={(e) => setMeetingDate(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">שעת התחלה</label>
                  <input
                    type="time"
                    value={meetingTime}
                    onChange={(e) => setMeetingTime(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">משך (דקות)</label>
                  <select
                    value={meetingDurationMin}
                    onChange={(e) => setMeetingDurationMin(Number(e.target.value))}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white tabular-nums"
                  >
                    <option value={30}>30 דקות</option>
                    <option value={45}>45 דקות</option>
                    <option value={60}>60 דקות</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">סיווג הקשר</label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setMeetingScope('business')}
                    className={`flex-1 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                      meetingScope === 'business'
                        ? 'bg-blue-50 border-blue-300 text-blue-800'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    עסקי (ח. סבן)
                  </button>
                  <button
                    type="button"
                    onClick={() => setMeetingScope('personal')}
                    className={`flex-1 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                      meetingScope === 'personal'
                        ? 'bg-rose-50 border-rose-300 text-rose-800'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    פרטי / משפחתי
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">הערות והקשר</label>
                <textarea
                  rows={2}
                  value={meetingNotes}
                  onChange={(e) => setMeetingNotes(e.target.value)}
                  placeholder="פרטי אספקה, אתר או נקודות לשיחה..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncToGoogle}
                    onChange={(e) => setSyncToGoogle(e.target.checked)}
                    disabled={!hasCalendarToken}
                  />
                  <span className="font-medium text-slate-800">
                    {hasCalendarToken
                      ? `שלח וצור אירוע גם ב-Google Calendar (${RAMI_CALENDAR_EMAIL})`
                      : 'שמירה ב-Firestore בלבד (יש להתחבר ל-Google לסנכרון חיצוני)'}
                  </span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={jumpAfterSchedule}
                    onChange={(e) => setJumpAfterSchedule(e.target.checked)}
                  />
                  <span className="font-medium text-slate-800">
                    פתח מיד את השיחה המקושרת בקנבס WhatsApp לאחר האישור
                  </span>
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowScheduleModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                ביטול
              </button>
              <button
                type="button"
                disabled={isSubmittingMeeting}
                onClick={handleConfirmScheduleMeeting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{isSubmittingMeeting ? 'שומר פגישה...' : 'אשר ושמור פגישה'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
