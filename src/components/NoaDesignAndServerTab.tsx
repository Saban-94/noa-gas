import React, { useState } from 'react';
import {
  Activity,
  Bot,
  Check,
  CloudUpload,
  Copy,
  Download,
  Image as ImageIcon,
  Lock,
  Plus,
  Server,
  ShieldAlert,
  Sliders,
  Trash2,
  Users,
  Wrench,
} from 'lucide-react';
import type { NoaLiveConfig, OperatorProfile } from '../types/studio';
import { isApiAvailable, safeJsonFetch } from '../services/clientTransport';
import { asArray, normalizeNoaLiveConfig } from '../utils/safeArrays';
import { StudioCanvasImage } from './StudioCanvasImage';

interface NoaDesignAndServerTabProps {
  config: NoaLiveConfig;
  operator: OperatorProfile;
  isAdminUser: boolean;
  firestoreConnected: boolean;
  onSaveConfig: (
    nextConfig: NoaLiveConfig
  ) => Promise<{ ok: boolean; error?: string; config: NoaLiveConfig }>;
}

type EditorSubSection = 'menu_preview' | 'ai_prompt' | 'routing_roles' | 'media_pool' | 'tools_tasks';

export const NoaDesignAndServerTab: React.FC<NoaDesignAndServerTabProps> = ({
  config,
  operator,
  isAdminUser,
  firestoreConnected,
  onSaveConfig,
}) => {
  const [draft, setDraft] = useState<NoaLiveConfig>(() => normalizeNoaLiveConfig(config));
  const [subTab, setSubTab] = useState<EditorSubSection>('menu_preview');
  const [previewAsKnownCustomer, setPreviewAsKnownCustomer] = useState(true);
  const [previewSelectedRoute, setPreviewSelectedRoute] = useState<string>('1');
  const [serverTestUrl, setServerTestUrl] = useState('http://localhost:3001/health');
  const [serverTestResult, setServerTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [envCopied, setEnvCopied] = useState(false);

  // Sync draft when live config updates from Firestore externally
  React.useEffect(() => {
    setDraft(normalizeNoaLiveConfig(config));
  }, [config]);

  const safeRoutes = asArray(draft.menuConfig?.routes);
  const safeRamiPhones = asArray(draft.routingConfig?.ramiPhones);
  const safeHarelPhones = asArray(draft.routingConfig?.harelPhones);
  const safeFriendsList = asArray(draft.routingConfig?.friendsList);
  const safeChameleonRoles = asArray(draft.routingConfig?.chameleonRoles);
  const safeMediaPool = asArray(draft.mediaPool);
  const safeToolsConfig = asArray(draft.toolsConfig);
  const safeServerTasks = asArray(draft.tasks);

  const canEdit = operator.canEditCloud;

  const envSnippet = `# חיבור השרת המקומי noa_server_2.mjs לעדכון חי מתוך הסטודיו
NOA_DYNAMIC_CONFIG_URL=${typeof window !== 'undefined' ? window.location.origin : 'https://your-studio-host'}/api/noa/config?configId=noa_server_main
NOA_SERVER_SECRET=<הגדר_סוד_זהה_ב-Vercel_ובשרת_המקומי>`;

  const handleSave = async () => {
    if (!canEdit) {
      setSaveFeedback('לפרופיל הנוכחי אין הרשאת עריכת תצורת שרת (נדרש מפעיל מורשה).');
      return;
    }
    setIsSaving(true);
    setSaveFeedback(null);
    const res = await onSaveConfig(draft);
    setIsSaving(false);
    if (res.ok) {
      setDraft(res.config);
      setSaveFeedback(
        firestoreConnected && isAdminUser
          ? `נשמר וסונכרן (גרסה #${res.config.version}) ל-Firestore ול-/api/noa/config.`
          : `נשמר (גרסה #${res.config.version}) ל-/api/noa/config ולמטמון המקומי.`
      );
    } else {
      setSaveFeedback(res.error || 'השמירה נכשלה.');
    }
  };

  const handleTestServer = async () => {
    setServerTestResult(null);
    if (!isApiAvailable()) {
      setServerTestResult({
        ok: false,
        message: 'בסביבת Static/Vercel לא ניתן להריץ בדיקת שרת מרוחק דרך Express מקומי. ודא שהגדרת NOA_DYNAMIC_CONFIG_URL בשרת שלך.',
      });
      return;
    }
    const res = await safeJsonFetch<{
      ok?: boolean;
      status?: number;
      latencyMs?: number;
      error?: string;
      message?: string;
    }>('/api/noa/test-server', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetUrl: serverTestUrl }),
    });
    if (res.ok && res.data?.ok) {
      setServerTestResult({
        ok: true,
        message: `שרת חי הגיב בהצלחה (HTTP ${res.data.status || 200} · ${res.data.latencyMs || 0}ms)`,
      });
    } else {
      setServerTestResult({
        ok: false,
        message: res.data?.message || res.data?.error || res.error || 'השרת לא הגיב',
      });
    }
  };

  const handleExportServerFile = async () => {
    if (isApiAvailable()) {
      const a = document.createElement('a');
      a.href = '/api/noa/export-server';
      a.download = 'noa_server_2.mjs';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }
    try {
      const res = await fetch('/assets/aistudio/noa_server_2_58ffd1c6.mjs');
      const raw = res.ok ? await res.text() : '// נוצר מתוך תבנית noa_server_2.mjs\n';
      const payload = `// LIVE_CONFIG Snapshot v${draft.version}\nexport const STUDIO_LIVE_CONFIG = ${JSON.stringify(
        draft,
        null,
        2
      )};\n\n${raw}`;
      const blob = new Blob([payload], { type: 'text/javascript;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'noa_server_2.mjs';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {}
  };

  const renderedMenuPreviewText = [
    draft.menuConfig.title,
    previewAsKnownCustomer
      ? draft.menuConfig.greetingKnown.replace('{{name}}', 'נתנאל מגד')
      : draft.menuConfig.greetingGuest,
    draft.menuConfig.subtitle,
    draft.menuConfig.separator,
    ...safeRoutes.map((r) => `${r.emoji} *${r.label}*`),
    draft.menuConfig.separator,
    draft.menuConfig.footer,
  ].join('\n');

  const selectedRouteObj =
    safeRoutes.find((r) => r.key === previewSelectedRoute) || safeRoutes[0];

  return (
    <div className="space-y-5">
      {/* Top Action & Sync Strip */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              עיצוב ושרת נועה — עריכת LIVE_CONFIG בזמן אמת
            </h2>
            <div className="flex items-center gap-2 text-xs text-slate-500 flex-wrap tabular-nums">
              <span>גרסה #{draft.version}</span>
              <span aria-hidden="true">·</span>
              <span>מודל: {draft.brainProvider} / {draft.brainModel}</span>
              <span aria-hidden="true">·</span>
              <span>
                {firestoreConnected
                  ? 'Firestore מחובר לסנכרון ישיר'
                  : 'סנכרון מקומי + /api/noa/config'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportServerFile}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-slate-600" />
              <span>הורד noa_server_2.mjs</span>
            </button>

            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving || !canEdit}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              <span>{isSaving ? 'מסנכרן...' : 'שמור וסנכרן ל-Firestore + שרת'}</span>
            </button>
          </div>
        </div>

        {saveFeedback && (
          <div className="px-3.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
            {saveFeedback}
          </div>
        )}

        {/* Live server test + env connection snippet */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-3 border-t border-slate-100">
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
            <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-blue-600" />
              <span>בדיקת שרת נועה חי (Health Probe)</span>
            </div>
            <div className="flex gap-2">
              <input
                type="url"
                value={serverTestUrl}
                onChange={(e) => setServerTestUrl(e.target.value)}
                dir="ltr"
                className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md font-mono"
              />
              <button
                type="button"
                onClick={handleTestServer}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Activity className="w-3.5 h-3.5" />
                <span>בדוק שרת</span>
              </button>
            </div>
            {serverTestResult && (
              <p
                className={`text-xs font-medium ${
                  serverTestResult.ok ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {serverTestResult.message}
              </p>
            )}
          </div>

          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">
                חיבור השרת המקומי לנקודת הקצה המאובטחת
              </span>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(envSnippet);
                  setEnvCopied(true);
                  setTimeout(() => setEnvCopied(false), 1800);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                {envCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{envCopied ? 'הועתק!' : 'העתק ל-.env'}</span>
              </button>
            </div>
            <pre
              dir="ltr"
              className="text-[11px] font-mono text-slate-700 bg-white border border-slate-200 rounded p-2 overflow-x-auto"
            >
              {envSnippet}
            </pre>
          </div>
        </div>

        {/* Sub-section segmented bar */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2">
          {(
            [
              { id: 'menu_preview', label: 'תפריט פתיחה + בועת WhatsApp', icon: <Bot className="w-3.5 h-3.5" /> },
              { id: 'ai_prompt', label: 'פרומפט ומודל AI', icon: <Sliders className="w-3.5 h-3.5" /> },
              { id: 'routing_roles', label: 'טלפונים, חסימות וזיקית', icon: <Users className="w-3.5 h-3.5" /> },
              { id: 'media_pool', label: 'מאגר מדיה', icon: <ImageIcon className="w-3.5 h-3.5" /> },
              { id: 'tools_tasks', label: 'הרשאות כלים ומשימות', icon: <Wrench className="w-3.5 h-3.5" /> },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === item.id
                  ? 'bg-blue-50 border-blue-200 text-blue-700'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Section 1: Opening Menu + Live WhatsApp Bubble */}
      {subTab === 'menu_preview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">
              עריכת תפריט הפתיחה והמסלולים (menuConfig)
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">כותרת תפריט</label>
                <input
                  type="text"
                  value={draft.menuConfig.title}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      menuConfig: { ...p.menuConfig, title: e.target.value },
                    }))
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  ברכה ללקוח מוכר (&#123;&#123;name&#125;&#125;)
                </label>
                <input
                  type="text"
                  value={draft.menuConfig.greetingKnown}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      menuConfig: { ...p.menuConfig, greetingKnown: e.target.value },
                    }))
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">ברכה לפונה חדש</label>
                <input
                  type="text"
                  value={draft.menuConfig.greetingGuest}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      menuConfig: { ...p.menuConfig, greetingGuest: e.target.value },
                    }))
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">תת-כותרת והנחיה</label>
                <input
                  type="text"
                  value={draft.menuConfig.subtitle}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      menuConfig: { ...p.menuConfig, subtitle: e.target.value },
                    }))
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  תמונת פתיחה לתפריט (GitHub Raw / Drive)
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={draft.menuConfig.menuImageUrl}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      menuConfig: { ...p.menuConfig, menuImageUrl: e.target.value },
                    }))
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono text-xs"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">שורת סיום</label>
                <input
                  type="text"
                  value={draft.menuConfig.footer}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      menuConfig: { ...p.menuConfig, footer: e.target.value },
                    }))
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="text-xs font-bold text-slate-800">מסלולי התפריט (1 / 2 / 3)</div>
              {safeRoutes.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg">
                  אין נתונים להצגה כרגע — לא הוגדרו מסלולי תפריט.
                </div>
              ) : (
                safeRoutes.map((route, idx) => (
                <div
                  key={route.key + idx}
                  className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs"
                >
                  <div className="grid grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={route.emoji}
                      onChange={(e) => {
                        const routes = [...draft.menuConfig.routes];
                        routes[idx] = { ...route, emoji: e.target.value };
                        setDraft((p) => ({ ...p, menuConfig: { ...p.menuConfig, routes } }));
                      }}
                      className="col-span-2 px-2 py-1.5 bg-white border border-slate-200 rounded text-center"
                    />
                    <input
                      type="text"
                      value={route.label}
                      onChange={(e) => {
                        const routes = [...draft.menuConfig.routes];
                        routes[idx] = { ...route, label: e.target.value };
                        setDraft((p) => ({ ...p, menuConfig: { ...p.menuConfig, routes } }));
                      }}
                      className="col-span-6 px-2.5 py-1.5 bg-white border border-slate-200 rounded font-semibold"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      value={route.stage}
                      onChange={(e) => {
                        const routes = [...draft.menuConfig.routes];
                        routes[idx] = { ...route, stage: e.target.value };
                        setDraft((p) => ({ ...p, menuConfig: { ...p.menuConfig, routes } }));
                      }}
                      className="col-span-4 px-2.5 py-1.5 bg-white border border-slate-200 rounded font-mono"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={route.autoReply}
                    onChange={(e) => {
                      const routes = [...safeRoutes];
                      routes[idx] = { ...route, autoReply: e.target.value };
                      setDraft((p) => ({ ...p, menuConfig: { ...p.menuConfig, routes } }));
                    }}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded"
                  />
                </div>
                ))
              )}
            </div>
          </section>

          {/* Live WhatsApp Bubble Preview */}
          <section className="lg:col-span-5 bg-[#EFEAE2] border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-lg border border-slate-200">
              <span className="text-xs font-bold text-slate-900">תצוגת בועת WhatsApp חיה</span>
              <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-md text-[11px]">
                <button
                  type="button"
                  onClick={() => setPreviewAsKnownCustomer(true)}
                  className={`px-2 py-1 rounded cursor-pointer ${
                    previewAsKnownCustomer ? 'bg-white font-semibold text-slate-900' : 'text-slate-600'
                  }`}
                >
                  לקוח מוכר
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewAsKnownCustomer(false)}
                  className={`px-2 py-1 rounded cursor-pointer ${
                    !previewAsKnownCustomer ? 'bg-white font-semibold text-slate-900' : 'text-slate-600'
                  }`}
                >
                  פונה חדש
                </button>
              </div>
            </div>

            {/* Incoming Bot Bubble */}
            <div className="bg-white rounded-xl rounded-tr-none p-3 shadow-xs border border-slate-200 max-w-sm space-y-2">
              {draft.menuConfig.menuImageUrl && (
                <div className="rounded-lg overflow-hidden border border-slate-100">
                  <StudioCanvasImage
                    src={draft.menuConfig.menuImageUrl}
                    alt="תמונת תפריט נועה AI"
                    assetKey="MENU_HERO"
                    className="w-full h-40 object-cover"
                  />
                </div>
              )}
              <pre className="whitespace-pre-wrap font-sans text-xs text-slate-800 leading-relaxed">
                {renderedMenuPreviewText}
              </pre>
              <div className="text-[10px] text-slate-400 text-left font-mono tabular-nums">
                נועה AI · 09:42
              </div>
            </div>

            {/* Route Quick Reply Simulation */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-semibold text-slate-600">בדוק תגובת מסלול:</span>
                {safeRoutes.map((r) => (
                  <button
                    key={r.key}
                    type="button"
                    onClick={() => setPreviewSelectedRoute(r.key)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold border cursor-pointer ${
                      previewSelectedRoute === r.key
                        ? 'bg-emerald-600 text-white border-emerald-700'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {r.key}
                  </button>
                ))}
              </div>
              {selectedRouteObj && (
                <div className="bg-[#D9FDD3] rounded-xl rounded-tl-none p-3 border border-emerald-200 max-w-sm mr-auto text-xs text-slate-900 space-y-1">
                  <div className="text-[10px] font-mono text-emerald-800">
                    מעבר אוטומטי ל-Stage: {selectedRouteObj.stage}
                  </div>
                  <p>{selectedRouteObj.autoReply}</p>
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Section 2: Prompt & Model */}
      {subTab === 'ai_prompt' && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">ספק AI</label>
              <select
                value={draft.brainProvider}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    brainProvider: e.target.value === 'claude' ? 'claude' : 'gemini',
                  }))
                }
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="gemini">Google Gemini</option>
                <option value="claude">Anthropic Claude</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">שם מודל</label>
              <input
                type="text"
                dir="ltr"
                value={draft.brainModel}
                onChange={(e) => setDraft((p) => ({ ...p, brainModel: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1 tabular-nums">
                Temperature ({(draft.temperaturePercent / 100).toFixed(2)})
              </label>
              <input
                type="range"
                min={0}
                max={120}
                value={draft.temperaturePercent}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, temperaturePercent: Number(e.target.value) }))
                }
                className="w-full mt-2"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">שעות פעילות אוטומטית</label>
              <input
                type="text"
                dir="ltr"
                value={draft.agentHours}
                onChange={(e) => setDraft((p) => ({ ...p, agentHours: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-center p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">מצב הפעלה (commandMode)</label>
              <select
                value={draft.commandMode}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    commandMode: e.target.value as NoaLiveConfig['commandMode'],
                  }))
                }
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
              >
                <option value="scheduled">מתוזמן (לפי שעות)</option>
                <option value="manual_on">פעיל תמיד</option>
                <option value="muted">מושתק</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">היסטוריית הודעות</label>
              <input
                type="number"
                value={draft.maxHistory}
                onChange={(e) => setDraft((p) => ({ ...p, maxHistory: Number(e.target.value) }))}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono tabular-nums"
              />
            </div>
            <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer pt-4">
              <input
                type="checkbox"
                checked={draft.allMuted}
                onChange={(e) => setDraft((p) => ({ ...p, allMuted: e.target.checked }))}
              />
              <span>השתקה גלובלית של נועה (allMuted)</span>
            </label>
            <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer pt-4">
              <input
                type="checkbox"
                checked={draft.draftMode}
                onChange={(e) => setDraft((p) => ({ ...p, draftMode: e.target.checked }))}
              />
              <span>מצב טיוטה / סימולציה (draftMode)</span>
            </label>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">פרומפט מערכת ראשי</label>
            <textarea
              rows={6}
              value={draft.systemPrompt}
              onChange={(e) => setDraft((p) => ({ ...p, systemPrompt: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg leading-relaxed"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">חוקי ריצה והגבלות (runtimeRules)</label>
            <textarea
              rows={5}
              value={draft.runtimeRules}
              onChange={(e) => setDraft((p) => ({ ...p, runtimeRules: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg leading-relaxed"
            />
          </div>
        </section>
      )}

      {/* Section 3: Routing, Blocked Phones, Friends & Chameleon */}
      {subTab === 'routing_roles' && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5 text-xs">
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 flex items-center gap-2.5">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
            <span>
              חוק ברזל נעול: מספר הראל (<span className="font-mono" dir="ltr">972505227724 / 0505227724</span>) וקבוצות (<span className="font-mono" dir="ltr">@g.us</span>) חסומים תמיד למענה אוטומטי.
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">טלפון ראשי (OWNER_PHONE)</label>
              <input
                type="text"
                dir="ltr"
                value={draft.ownerPhone}
                onChange={(e) => setDraft((p) => ({ ...p, ownerPhone: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">קבוצת סידור (@g.us — שקט מוחלט)</label>
              <input
                type="text"
                dir="ltr"
                value={draft.dispatchGroupId}
                onChange={(e) => setDraft((p) => ({ ...p, dispatchGroupId: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">מספרי שליטה של ראמי (מופרדים בפסיק)</label>
              <input
                type="text"
                dir="ltr"
                value={safeRamiPhones.join(', ')}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    routingConfig: {
                      ...p.routingConfig,
                      ramiPhones: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                    },
                  }))
                }
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 font-semibold text-slate-700 mb-1">
                <Lock className="w-3.5 h-3.5 text-rose-600" />
                <span>טלפונים חסומים (כולל הראל הנעול)</span>
              </label>
              <input
                type="text"
                dir="ltr"
                value={safeHarelPhones.join(', ')}
                onChange={(e) => {
                  const custom = e.target.value.split(',').map((s) => s.trim()).filter(Boolean);
                  const locked = Array.from(new Set(['972505227724', '0505227724', ...custom]));
                  setDraft((p) => ({
                    ...p,
                    routingConfig: { ...p.routingConfig, harelPhones: locked },
                  }));
                }}
                className="w-full px-3 py-2 border border-rose-200 bg-rose-50/40 rounded-lg font-mono"
              />
            </div>
          </div>

          {/* Friends & Chameleon roles */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">רשימת חברים (PERSONAL_FRIENDS — מבודד)</span>
                <button
                  type="button"
                  onClick={() =>
                    setDraft((p) => ({
                      ...p,
                      routingConfig: {
                        ...p.routingConfig,
                        friendsList: [
                          ...safeFriendsList,
                          { name: 'חבר חדש', phone: '9725' },
                        ],
                      },
                    }))
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 hover:bg-slate-50 font-semibold cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> הוסף חבר
                </button>
              </div>
              {safeFriendsList.length === 0 ? (
                <div className="p-3 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-md">
                  אין נתונים להצגה כרגע.
                </div>
              ) : (
                safeFriendsList.map((f, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={f.name}
                      onChange={(e) => {
                        const next = [...safeFriendsList];
                        next[idx] = { ...f, name: e.target.value };
                        setDraft((p) => ({ ...p, routingConfig: { ...p.routingConfig, friendsList: next } }));
                      }}
                      className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded-md"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      value={f.phone}
                      onChange={(e) => {
                        const next = [...safeFriendsList];
                        next[idx] = { ...f, phone: e.target.value };
                        setDraft((p) => ({ ...p, routingConfig: { ...p.routingConfig, friendsList: next } }));
                      }}
                      className="w-36 px-2.5 py-1.5 border border-slate-200 rounded-md font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const next = safeFriendsList.filter((_, i) => i !== idx);
                        setDraft((p) => ({ ...p, routingConfig: { ...p.routingConfig, friendsList: next } }));
                      }}
                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2.5">
              <div className="font-bold text-slate-900">תפקידי זיקית (Chameleon Roles)</div>
              {safeChameleonRoles.length === 0 ? (
                <div className="p-3 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-md">
                  אין נתונים להצגה כרגע.
                </div>
              ) : (
                safeChameleonRoles.map((r, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={r.keyword}
                      onChange={(e) => {
                        const next = [...safeChameleonRoles];
                        next[idx] = { ...r, keyword: e.target.value };
                        setDraft((p) => ({
                          ...p,
                          routingConfig: { ...p.routingConfig, chameleonRoles: next },
                        }));
                      }}
                      className="w-36 px-2.5 py-1.5 border border-slate-200 rounded-md"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      value={r.tier}
                      onChange={(e) => {
                        const next = [...safeChameleonRoles];
                        next[idx] = { ...r, tier: e.target.value };
                        setDraft((p) => ({
                          ...p,
                          routingConfig: { ...p.routingConfig, chameleonRoles: next },
                        }));
                      }}
                      className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded-md font-mono"
                    />
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      )}

      {/* Section 4: Media Pool */}
      {subTab === 'media_pool' && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              מאגר מדיה פעיל ({safeMediaPool.length} פריטים)
            </h3>
            <button
              type="button"
              onClick={() =>
                setDraft((p) => ({
                  ...p,
                  mediaPool: [
                    ...safeMediaPool,
                    {
                      code: `CARD_${safeMediaPool.length + 1}`,
                      eventType: 'PRODUCT_IMAGE',
                      url: '',
                      active: true,
                      triggers: '',
                    },
                  ],
                }))
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> הוסף כרטיס מדיה
            </button>
          </div>

          {safeMediaPool.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">אין נתונים להצגה כרגע.</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {safeMediaPool.map((item, idx) => (
                <div
                  key={item.code + idx}
                  className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/40 flex flex-col"
                >
                  <StudioCanvasImage
                    src={item.url}
                    alt={item.code}
                    assetKey={item.code}
                    className="w-full h-32 object-cover"
                  />
                  <div className="p-3 space-y-2 text-xs flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        dir="ltr"
                        value={item.code}
                        onChange={(e) => {
                          const next = [...safeMediaPool];
                          next[idx] = { ...item, code: e.target.value };
                          setDraft((p) => ({ ...p, mediaPool: next }));
                        }}
                        className="font-mono font-bold text-slate-900 bg-white border border-slate-200 rounded px-2 py-1 w-36"
                      />
                      <label className="flex items-center gap-1 font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={item.active}
                          onChange={(e) => {
                            const next = [...safeMediaPool];
                            next[idx] = { ...item, active: e.target.checked };
                            setDraft((p) => ({ ...p, mediaPool: next }));
                          }}
                        />
                        <span>פעיל</span>
                      </label>
                    </div>
                    <input
                      type="url"
                      dir="ltr"
                      value={item.url}
                      placeholder="https://..."
                      onChange={(e) => {
                        const next = [...safeMediaPool];
                        next[idx] = { ...item, url: e.target.value };
                        setDraft((p) => ({ ...p, mediaPool: next }));
                      }}
                      className="w-full px-2 py-1 bg-white border border-slate-200 rounded font-mono text-[11px]"
                    />
                    <input
                      type="text"
                      value={item.triggers}
                      placeholder="מילות הפעלה..."
                      onChange={(e) => {
                        const next = [...safeMediaPool];
                        next[idx] = { ...item, triggers: e.target.value };
                        setDraft((p) => ({ ...p, mediaPool: next }));
                      }}
                      className="w-full px-2 py-1 bg-white border border-slate-200 rounded text-[11px]"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Section 5: AI Tool Permissions & Server Tasks */}
      {subTab === 'tools_tasks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">הרשאות כלי AI (לקוח מול מנהל)</h3>
            </div>
            {safeToolsConfig.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">אין נתונים להצגה כרגע.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">כלי</th>
                      <th className="py-2.5 px-4 font-semibold">תיאור</th>
                      <th className="py-2.5 px-3 font-semibold text-center">לקוח</th>
                      <th className="py-2.5 px-3 font-semibold text-center">ראמי / מנהל</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {safeToolsConfig.map((t, idx) => (
                      <tr key={t.name} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-mono font-semibold text-slate-900" dir="ltr">
                          {t.name}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">{t.description}</td>
                        <td className="py-2.5 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={t.customerEnabled}
                            onChange={(e) => {
                              const next = [...safeToolsConfig];
                              next[idx] = { ...t, customerEnabled: e.target.checked };
                              setDraft((p) => ({ ...p, toolsConfig: next }));
                            }}
                          />
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={t.ownerEnabled}
                            onChange={(e) => {
                              const next = [...safeToolsConfig];
                              next[idx] = { ...t, ownerEnabled: e.target.checked };
                              setDraft((p) => ({ ...p, toolsConfig: next }));
                            }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">משימות שרת מתוזמנות</h3>
              <button
                type="button"
                onClick={() =>
                  setDraft((p) => ({
                    ...p,
                    tasks: [
                      ...safeServerTasks,
                      {
                        id: `srv_task_${Date.now()}`,
                        kind: 'work',
                        title: 'משימה חדשה',
                        dow: 0,
                        dueTime: '08:00',
                        place: 'סניף החרש 10',
                        leadMin: 15,
                        status: 'active',
                      },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50 font-semibold cursor-pointer"
              >
                <Plus className="w-3 h-3" /> הוסף
              </button>
            </div>
            {safeServerTasks.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500">אין נתונים להצגה כרגע.</div>
            ) : (
              <div className="space-y-2.5">
                {safeServerTasks.map((task, idx) => (
                  <div key={task.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                    <div className="flex items-center gap-2">
                      <select
                        value={task.kind}
                        onChange={(e) => {
                          const next = [...safeServerTasks];
                          next[idx] = { ...task, kind: e.target.value === 'private' ? 'private' : 'work' };
                          setDraft((p) => ({ ...p, tasks: next }));
                        }}
                        className="px-2 py-1 bg-white border border-slate-200 rounded font-semibold"
                      >
                        <option value="work">עבודה</option>
                        <option value="private">פרטי</option>
                      </select>
                      <input
                        type="text"
                        value={task.title}
                        onChange={(e) => {
                          const next = [...safeServerTasks];
                          next[idx] = { ...task, title: e.target.value };
                          setDraft((p) => ({ ...p, tasks: next }));
                        }}
                        className="flex-1 px-2 py-1 bg-white border border-slate-200 rounded"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            tasks: safeServerTasks.filter((_, i) => i !== idx),
                          }))
                        }
                        className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="time"
                        value={task.dueTime}
                        onChange={(e) => {
                          const next = [...safeServerTasks];
                          next[idx] = { ...task, dueTime: e.target.value };
                          setDraft((p) => ({ ...p, tasks: next }));
                        }}
                        className="px-2 py-1 bg-white border border-slate-200 rounded font-mono tabular-nums"
                      />
                      <input
                        type="text"
                        value={task.place}
                        onChange={(e) => {
                          const next = [...safeServerTasks];
                          next[idx] = { ...task, place: e.target.value };
                          setDraft((p) => ({ ...p, tasks: next }));
                        }}
                        className="px-2 py-1 bg-white border border-slate-200 rounded"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
