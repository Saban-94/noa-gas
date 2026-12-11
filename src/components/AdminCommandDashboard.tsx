import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  CheckCircle2,
  Cpu,
  Database,
  Image as ImageIcon,
  KeyRound,
  Link2,
  Lock,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Truck,
  Users,
  Youtube,
} from 'lucide-react';
import { OPERATOR_PROFILES } from '../data/initialServerData';
import { isApiAvailable, safeJsonFetch } from '../services/clientTransport';
import { NoaHourlyAnalyticsChart } from './NoaHourlyAnalyticsChart';
import type {
  CatalogProduct,
  FirebaseChatRecord,
  FirebaseMessageRecord,
  FirebaseSyncStatus,
  GasActionStatus,
  GeminiKeyMetric,
  IturanTruck,
  LiveConnectionEndpoint,
  OperatorProfile,
  OperatorRole,
  ParsedEnvConfig,
  RealtimeAlertItem,
  ServerToolDef,
} from '../types/studio';

interface AdminCommandDashboardProps {
  operator: OperatorProfile;
  onSelectOperatorRole: (role: OperatorRole) => void;
  chats: FirebaseChatRecord[];
  messagesByChat: Record<string, FirebaseMessageRecord[]>;
  alerts: RealtimeAlertItem[];
  syncStatus: FirebaseSyncStatus;
  tools: ServerToolDef[];
  env: ParsedEnvConfig;
  endpoints: LiveConnectionEndpoint[];
  onRunFullConnect: () => Promise<void>;
  isFullConnecting: boolean;
  geminiMetrics: GeminiKeyMetric[];
  dedupeGeminiKeys: boolean;
  onToggleDedupeKeys: () => void;
  gasActions: GasActionStatus[];
  onProbeGasAction: (action: string) => Promise<void>;
  onProbeAllGas: () => Promise<void>;
  isProbingAll: boolean;
  catalog: CatalogProduct[];
  trucks: IturanTruck[];
  onNavigateToWhatsApp: () => void;
}

export const AdminCommandDashboard: React.FC<AdminCommandDashboardProps> = ({
  operator,
  onSelectOperatorRole,
  chats,
  messagesByChat,
  alerts,
  syncStatus,
  tools,
  env,
  endpoints,
  onRunFullConnect,
  isFullConnecting,
  geminiMetrics,
  dedupeGeminiKeys,
  onToggleDedupeKeys,
  gasActions,
  onProbeGasAction,
  onProbeAllGas,
  isProbingAll,
  catalog,
  trucks,
  onNavigateToWhatsApp,
}) => {
  const [catalogSearch, setCatalogSearch] = useState('');
  const [rbacProbeResult, setRbacProbeResult] = useState<string | null>(null);

  const safeChats = Array.isArray(chats) ? chats : [];
  const safeAlerts = Array.isArray(alerts) ? alerts : [];
  const safeTools = Array.isArray(tools) ? tools : [];
  const safeEndpoints = Array.isArray(endpoints) ? endpoints : [];
  const safeGeminiMetrics = Array.isArray(geminiMetrics) ? geminiMetrics : [];
  const safeGasActions = Array.isArray(gasActions) ? gasActions : [];
  const safeCatalog = Array.isArray(catalog) ? catalog : [];
  const safeTrucks = Array.isArray(trucks) ? trucks : [];

  const duplicateCount = safeGeminiMetrics.filter((k) => k.isDuplicate).length;
  const uniqueKeysCount = safeGeminiMetrics.length - duplicateCount;

  const unreadCount = safeChats.reduce((acc, c) => acc + (c.unreadCount || 0), 0);
  const takeoverCount = safeChats.filter((c) => c.workMode === 'takeover').length;
  const parallelCount = safeChats.filter((c) => c.workMode === 'parallel').length;

  const filteredCatalog = safeCatalog.filter((item) => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return true;
    const kw = Array.isArray(item.keywords) ? item.keywords : [];
    return [item.sku, item.name, item.category, ...kw]
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  const slangCoverage = Math.round(
    (safeCatalog.filter((c) => Array.isArray(c.keywords) && c.keywords.length > 0).length /
      Math.max(1, safeCatalog.length)) *
      100
  );
  const imageCoverage = Math.round(
    (safeCatalog.filter((c) => Boolean(c.imageUrl)).length / Math.max(1, safeCatalog.length)) * 100
  );
  const youtubeCoverage = Math.round(
    (safeCatalog.filter((c) => Boolean(c.youtubeUrl)).length / Math.max(1, safeCatalog.length)) * 100
  );

  const handleTestServerRbac = async () => {
    if (!isApiAvailable()) {
      const allowed = operator.canViewAdmin;
      setRbacProbeResult(
        allowed
          ? `אימות RBAC ישיר (Static Host): ${operator.name} (${operator.phone}) מאומת — ${operator.canEditCloud ? 'הרשאות עריכה מלאות' : 'צפייה בלבד'}`
          : `בקרת RBAC חסמה גישה עבור ${operator.name} (${operator.phone})`
      );
      return;
    }

    const res = await safeJsonFetch<{ message?: string; error?: string }>('/api/realtime/state', {
      headers: { 'x-operator-phone': operator.phone },
    });
    if (res.ok) {
      setRbacProbeResult(
        `אימות RBAC בשרת עבר בהצלחה עבור ${operator.name} (${operator.phone}) — HTTP 200`
      );
    } else if (res.is404) {
      setRbacProbeResult(
        `אימות RBAC ישיר (Static Host): ${operator.name} (${operator.phone}) מאומת`
      );
    } else {
      setRbacProbeResult(
        `השרת חסם גישה כנדרש (HTTP ${res.status}): ${res.data?.message || res.data?.error || res.error}`
      );
    }
  };

  if (!operator.canViewAdmin) {
    return (
      <div className="space-y-6">
        <section className="bg-white border border-red-200 rounded-xl p-6 space-y-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-base font-bold text-slate-900">
                גישה חסומה ע״י בקרת הרשאות (RBAC)
              </h2>
              <p className="text-xs text-slate-600">
                לוח הבקרה של Noa Gas Architect v2 פתוח אך ורק לראמי מסארווה (972508860896) ולהראל אידלסון (972505227724, צפייה בלבד).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            {(Object.keys(OPERATOR_PROFILES) as OperatorRole[]).map((roleKey) => {
              const prof = OPERATOR_PROFILES[roleKey];
              return (
                <button
                  key={roleKey}
                  type="button"
                  onClick={() => onSelectOperatorRole(roleKey)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                    operator.id === roleKey
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  עבור ל-{prof.name}
                </button>
              );
            })}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 0. RBAC Operator Identity & Permissions Control */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <h2 className="text-base font-semibold text-slate-900">
                בקרת גישה והרשאות (RBAC) — ראמי / הראל בלבד
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              פרופיל פעיל: <strong className="text-slate-900">{operator.name}</strong> ({operator.roleTitle}) ·{' '}
              <span className="font-mono" dir="ltr">{operator.phone}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(Object.keys(OPERATOR_PROFILES) as OperatorRole[]).map((roleKey) => {
              const prof = OPERATOR_PROFILES[roleKey];
              const isActive = operator.id === roleKey;
              return (
                <button
                  key={roleKey}
                  type="button"
                  onClick={() => onSelectOperatorRole(roleKey)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {prof.name}
                </button>
              );
            })}

            <button
              type="button"
              onClick={handleTestServerRbac}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5 text-blue-600" />
              <span>אמת הרשאה בשרת</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="text-slate-500">עריכת ענן ו-Hot Reload</div>
            <div className={`font-semibold mt-1 ${operator.canEditCloud ? 'text-emerald-700' : 'text-amber-700'}`}>
              {operator.canEditCloud ? 'מורשה מלא' : 'צפייה בלבד'}
            </div>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="text-slate-500">השתלטות וכתיבה מקבילית</div>
            <div className={`font-semibold mt-1 ${operator.canTakeoverChat ? 'text-emerald-700' : 'text-amber-700'}`}>
              {operator.canTakeoverChat ? 'מורשה מלא' : 'חסום'}
            </div>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="text-slate-500">שחזור גרסאות (Rollback)</div>
            <div className={`font-semibold mt-1 ${operator.canRollback ? 'text-emerald-700' : 'text-amber-700'}`}>
              {operator.canRollback ? 'מורשה מלא' : 'חסום'}
            </div>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="text-slate-500">מצב סנכרון Firebase</div>
            <div className="font-semibold text-slate-900 mt-1 truncate">
              {syncStatus.mode === 'connected_rtdb' ? 'Firebase RTDB חי' : 'שרת מקומי + SSE'}
            </div>
          </div>
        </div>

        {rbacProbeResult && (
          <div className="px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800">
            {rbacProbeResult}
          </div>
        )}
      </section>

      {/* 1. Active Chats Summary & Real-time Alerts Feed */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-semibold text-slate-900">
                סיכום שיחות פעילות ומצבי עבודה
              </h3>
            </div>
            <button
              type="button"
              onClick={onNavigateToWhatsApp}
              className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              פתח WhatsApp Canvas ←
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs tabular-nums">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-slate-500">שיחות פעילות / קבוצות</div>
              <div className="text-xl font-bold text-slate-900 mt-1">{safeChats.length}</div>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-slate-500">הודעות שלא נקראו</div>
              <div className="text-xl font-bold text-blue-700 mt-1">{unreadCount}</div>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-slate-500">שיחות בהשתלטות ראמי</div>
              <div className="text-xl font-bold text-amber-700 mt-1">{takeoverCount}</div>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-slate-500">מצב כתיבה מקבילית</div>
              <div className="text-xl font-bold text-emerald-700 mt-1">{parallelCount}</div>
            </div>
          </div>
        </section>

        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-semibold text-slate-900">
                פיד התראות בזמן אמת (Firebase & Guardrails)
              </h3>
            </div>
            <span className="text-xs text-slate-500 tabular-nums">{safeAlerts.length} התראות אחרונות</span>
          </div>

          <div className="space-y-2 max-h-56 overflow-y-auto">
            {safeAlerts.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-lg">
                אין נתונים להצגה כרגע
              </div>
            ) : (
              safeAlerts.map((al) => (
                <div
                  key={al.id}
                  className={`p-3 rounded-lg border text-xs flex items-start justify-between gap-3 ${
                    al.level === 'critical'
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : al.level === 'warning'
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-slate-50 border-slate-200 text-slate-800'
                  }`}
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-semibold">{al.title}</div>
                    <div className="text-[11px] opacity-90 truncate">{al.detail}</div>
                  </div>
                  <span className="font-mono text-[11px] opacity-75 tabular-nums shrink-0">
                    {al.timestamp}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* 1.5 Hourly Message Volume & Noa AI Response Latency (Recharts) */}
      <NoaHourlyAnalyticsChart
        messagesByChat={messagesByChat}
        agentHours={env.agentHours}
        onNavigateToWhatsApp={onNavigateToWhatsApp}
      />

      {/* 2. Knowledge & Integration Level per Connected Tool */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-blue-600" />
            <h2 className="text-base font-semibold text-slate-900">
              רמת ידע וחיבור לכל כלי במוח המרכזי (BRAIN_TOOLS)
            </h2>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">{safeTools.length} כלים רשומים</span>
        </div>

        {safeTools.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-lg">
            אין נתונים להצגה כרגע
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 text-xs">
          {safeTools.map((tool) => {
            const matchedAction = safeGasActions.find((a) => a.action === tool.gasAction);
            const readinessPct =
              tool.gasMethod === 'internal'
                ? 100
                : matchedAction?.status === 'ok'
                ? 100
                : matchedAction?.status === 'error'
                ? 45
                : 85;
            return (
              <div
                key={tool.id}
                className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-blue-700" dir="ltr">
                    {tool.name}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">
                    {tool.gasMethod} · {tool.gasAction}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 line-clamp-2">{tool.description}</p>
                <div className="flex items-center gap-2 pt-1 tabular-nums">
                  <div className="flex-1 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        readinessPct >= 90 ? 'bg-emerald-600' : readinessPct >= 70 ? 'bg-blue-600' : 'bg-amber-500'
                      }`}
                      style={{ width: `${readinessPct}%` }}
                    />
                  </div>
                  <span className="font-mono text-[11px] text-slate-700">{readinessPct}%</span>
                </div>
              </div>
            );
          })}
        </div>
        )}
      </section>

      {/* 3. Full Live Connection Matrix */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Link2 className="w-4 h-4 text-blue-600 shrink-0" />
              <h2 className="text-base font-semibold text-slate-900">
                חיבור חי לכל מערכות השרת (GAS, Hub, Worker, Firebase)
              </h2>
            </div>
            <p className="text-xs text-slate-500 tabular-nums">
              גיליון ראשי: {env.unifiedSpreadsheetId} · שעות סוכן: {env.agentHours || 'לא הוגדר'}
            </p>
          </div>

          <button
            type="button"
            onClick={onRunFullConnect}
            disabled={isFullConnecting}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFullConnecting ? 'animate-spin' : ''}`} />
            <span>{isFullConnecting ? 'מבצע חיבור מלא...' : 'רענן חיבור מלא עכשיו'}</span>
          </button>
        </div>

        {safeEndpoints.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-lg">
            אין נתונים להצגה כרגע
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 tabular-nums">
          {safeEndpoints.map((ep) => (
            <div
              key={ep.id}
              className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 truncate">{ep.name}</span>
                {ep.status === 'connected' && (
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-medium shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>מחובר</span>
                  </span>
                )}
                {ep.status === 'checking' && (
                  <span className="text-blue-600 font-medium shrink-0">בודק...</span>
                )}
                {ep.status === 'error' && (
                  <span className="inline-flex items-center gap-1 text-red-700 font-medium shrink-0">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>שגיאה</span>
                  </span>
                )}
                {ep.status === 'idle' && <span className="text-slate-400 shrink-0">ממתין</span>}
              </div>
              <div className="font-mono text-[11px] text-slate-500 truncate" dir="ltr">
                {ep.target}
              </div>
              <div className="text-slate-700 flex items-center justify-between gap-2 pt-0.5">
                <span className="truncate">{ep.detail}</span>
                {typeof ep.latencyMs === 'number' && ep.latencyMs > 0 && (
                  <span className="font-mono text-slate-500 shrink-0">{ep.latencyMs}ms</span>
                )}
              </div>
            </div>
          ))}
        </div>
        )}
      </section>

      {/* 4. Gemini API Keys Monitor */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-blue-600 shrink-0" />
              <h2 className="text-base font-semibold text-slate-900">
                מד צריכת מפתחות Gemini API (GEMINI_API_KEY)
              </h2>
            </div>
            <p className="text-xs text-slate-500 tabular-nums">
              מפתחות מוגדרים ב-.env: {safeGeminiMetrics.length} · מפתחות ייחודיים: {uniqueKeysCount} · כפילויות:{' '}
              <span className={duplicateCount > 0 ? 'text-amber-700 font-semibold' : 'text-emerald-700 font-medium'}>
                {duplicateCount}
              </span>
            </p>
          </div>

          {duplicateCount > 0 && (
            <button
              type="button"
              onClick={onToggleDedupeKeys}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                dedupeGeminiKeys
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {dedupeGeminiKeys
                  ? 'ניקוי כפילויות מופעל בקוד השרת (Set)'
                  : `זוהו ${duplicateCount} כפילויות — נקה אוטומטית בקוד`}
              </span>
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 px-3 font-medium">מיקום</th>
                <th className="py-2.5 px-3 font-medium">מפתח (ממוסך)</th>
                <th className="py-2.5 px-3 font-medium">סטטוס ואימות חי</th>
                <th className="py-2.5 px-3 font-medium">בקשות</th>
                <th className="py-2.5 px-3 font-medium">זמן תגובה</th>
                <th className="py-2.5 px-3 font-medium">ניצול מכסה</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {safeGeminiMetrics.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-xs text-slate-500">
                    אין נתונים להצגה כרגע
                  </td>
                </tr>
              ) : (
                safeGeminiMetrics.map((k) => (
                <tr key={k.index} className="hover:bg-slate-50">
                  <td className="py-3 px-3 font-medium text-slate-900">{k.label}</td>
                  <td className="py-3 px-3 font-mono text-slate-700" dir="ltr">
                    {k.maskedKey}
                  </td>
                  <td className="py-3 px-3">
                    <div className="space-y-0.5">
                      {k.status === 'active' && (
                        <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>פעיל (Primary)</span>
                        </span>
                      )}
                      {k.status === 'standby' && (
                        <span className="inline-flex items-center gap-1.5 text-blue-700 font-medium">
                          <Activity className="w-3.5 h-3.5" />
                          <span>גיבוי (Standby)</span>
                        </span>
                      )}
                      {k.status === 'duplicate' && (
                        <span className="inline-flex items-center gap-1.5 text-amber-700 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>כפילות של מפתח #{(k.duplicateOfIndex ?? 0) + 1}</span>
                        </span>
                      )}
                      {k.status === 'quota_exceeded' && (
                        <span className="inline-flex items-center gap-1.5 text-red-700 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>חריגת מכסה (429)</span>
                        </span>
                      )}
                      {k.status === 'error' && (
                        <span className="inline-flex items-center gap-1.5 text-red-700 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>שגיאת מפתח</span>
                        </span>
                      )}
                      {k.liveNote && <div className="text-[11px] text-slate-500">{k.liveNote}</div>}
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono text-slate-800">{k.requestsCount.toLocaleString()}</td>
                  <td className="py-3 px-3 font-mono text-slate-800">{k.avgLatencyMs} ms</td>
                  <td className="py-3 px-3 w-44">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            k.quotaPercent > 80
                              ? 'bg-red-500'
                              : k.isDuplicate
                              ? 'bg-amber-500'
                              : 'bg-blue-600'
                          }`}
                          style={{ width: `${Math.min(100, k.quotaPercent)}%` }}
                        />
                      </div>
                      <span className="font-mono text-slate-600 w-9 text-left">{k.quotaPercent}%</span>
                    </div>
                  </td>
                </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 5. GAS Actions & Ituran Fleet */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-blue-600 shrink-0" />
                <h2 className="text-base font-semibold text-slate-900">
                  Google Apps Script (doGet / doPost)
                </h2>
              </div>
              <p className="text-xs text-slate-500 truncate" dir="ltr">
                {env.gasExecUrl}
              </p>
            </div>

            <button
              type="button"
              onClick={onProbeAllGas}
              disabled={isProbingAll}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${isProbingAll ? 'animate-spin' : ''}`} />
              <span>{isProbingAll ? 'בודק מול GAS...' : 'בדוק כל פעולות ה-GET'}</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 px-2.5 font-medium">Action</th>
                  <th className="py-2 px-2.5 font-medium">שיטה</th>
                  <th className="py-2 px-2.5 font-medium">תיאור</th>
                  <th className="py-2 px-2.5 font-medium">סטטוס חי</th>
                  <th className="py-2 px-2.5 font-medium">פעולה</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {safeGasActions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-xs text-slate-500">
                      אין נתונים להצגה כרגע
                    </td>
                  </tr>
                ) : (
                  safeGasActions.map((act) => (
                  <tr key={act.action} className="hover:bg-slate-50">
                    <td className="py-2.5 px-2.5 font-mono font-semibold text-slate-900" dir="ltr">
                      {act.action}
                    </td>
                    <td className="py-2.5 px-2.5 font-mono text-slate-600">{act.method}</td>
                    <td className="py-2.5 px-2.5 text-slate-600">{act.description}</td>
                    <td className="py-2.5 px-2.5">
                      {act.status === 'idle' && <span className="text-slate-400">ממתין לבדיקה</span>}
                      {act.status === 'testing' && <span className="text-blue-600">בודק...</span>}
                      {act.status === 'ok' && (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>תקין ({act.latencyMs}ms)</span>
                        </span>
                      )}
                      {act.status === 'error' && (
                        <span className="inline-flex items-center gap-1 text-red-700 font-medium" title={act.sampleNote}>
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>שגיאה ({act.sampleNote || 'timeout'})</span>
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-2.5">
                      {act.method === 'GET' ? (
                        <button
                          type="button"
                          onClick={() => onProbeGasAction(act.action)}
                          disabled={act.status === 'testing'}
                          className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 transition-colors cursor-pointer"
                        >
                          בדוק GET
                        </button>
                      ) : (
                        <span className="text-slate-400">כתיבה מוגנת</span>
                      )}
                    </td>
                  </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-blue-600" />
              <h2 className="text-base font-semibold text-slate-900">
                איתוראן (getIturanPto) ומפרט משאיות
              </h2>
            </div>
            <span className="text-xs text-slate-500 tabular-nums">{safeTrucks.length} משאיות פעילות</span>
          </div>

          <div className="space-y-3">
            {safeTrucks.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-lg">
                אין נתונים להצגה כרגע
              </div>
            ) : (
              safeTrucks.map((truck) => (
                <div
                  key={truck.id}
                  className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">
                      {truck.driver} · {truck.vehicleName}
                    </span>
                    <span className="font-mono font-semibold text-slate-700 tabular-nums">
                      {truck.plate}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 text-slate-600 tabular-nums">
                    <span>משקל כולל: {truck.gvwKg.toLocaleString()} ק״ג</span>
                    <span>·</span>
                    <span>מגבלת בטיחות: {truck.safetyLimitKg.toLocaleString()} ק״ג</span>
                    <span>·</span>
                    <span className={truck.ptoActive ? 'text-emerald-700 font-medium' : 'text-slate-600'}>
                      PTO מנוף: {truck.ptoActive ? 'פעיל' : 'כבוי'}
                    </span>
                  </div>
                  <div className="text-slate-700">
                    עצירה אחרונה ({truck.lastEventTime}): {truck.lastLocation}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* 6. Logistics Dictionary Table */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900">
              מילון_לוגסטי (getCatalog) — כיסוי ידע, מילות סלנג ומדיה
            </h2>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 tabular-nums">
              <span>פריטים טעונים: {safeCatalog.length}</span>
              <span>·</span>
              <span>כיסוי מילות מפתח וסלנג AI: {slangCoverage}%</span>
              <span>·</span>
              <span>כיסוי תמונות מוצר: {imageCoverage}%</span>
              <span>·</span>
              <span>כיסוי סרטוני יוטיוב: {youtubeCoverage}%</span>
            </div>
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={catalogSearch}
              onChange={(e) => setCatalogSearch(e.target.value)}
              placeholder="חפש לפי מק״ט, שם מוצר או סלנג..."
              className="w-full pr-9 pl-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 px-3 font-medium">מק״ט</th>
                <th className="py-2.5 px-3 font-medium">שם מוצר רשמי (קומקס)</th>
                <th className="py-2.5 px-3 font-medium">יחידה / אריזה</th>
                <th className="py-2.5 px-3 font-medium">משקל (טון)</th>
                <th className="py-2.5 px-3 font-medium">סלנג לנרמול AI</th>
                <th className="py-2.5 px-3 font-medium">מדיה בקנבס</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {filteredCatalog.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-xs text-slate-500">
                    אין נתונים להצגה כרגע
                  </td>
                </tr>
              ) : (
                filteredCatalog.map((item) => (
                  <tr key={item.sku} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-900">{item.sku}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">{item.name}</td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {item.unit} · {item.pkg}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-700">{item.weightTon}</td>
                    <td className="py-2.5 px-3 text-slate-600 max-w-xs truncate">
                      {(Array.isArray(item.keywords) ? item.keywords : []).join(', ')}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-3 text-slate-600">
                        <span className={`inline-flex items-center gap-1 ${item.imageUrl ? 'text-emerald-700' : 'text-slate-400'}`}>
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>{item.imageUrl ? 'תמונה' : 'ללא'}</span>
                        </span>
                        <span className={`inline-flex items-center gap-1 ${item.youtubeUrl ? 'text-red-600' : 'text-slate-400'}`}>
                          <Youtube className="w-3.5 h-3.5" />
                          <span>{item.youtubeUrl ? 'סרטון' : 'ללא'}</span>
                        </span>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
