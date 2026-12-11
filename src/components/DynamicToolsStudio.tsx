import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  FileCode2,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react';
import type {
  OperatorProfile,
  ServerToolDef,
  SyntaxValidationResult,
  ToolParamDef,
} from '../types/studio';
import {
  generateGeminiFunctionDeclaration,
  generateToolServerSnippet,
} from '../utils/serverToolPatcher';

export interface LiveToolTestResult {
  ok: boolean;
  latencyMs: number;
  sourceLabel: string;
  requestPayload: Record<string, unknown>;
  responseData: unknown;
  error?: string;
}

interface DynamicToolsStudioProps {
  tools: ServerToolDef[];
  operator: OperatorProfile;
  loadedFileName: string | null;
  validation: SyntaxValidationResult;
  onSaveTool: (tool: ServerToolDef) => void;
  onDeleteTool: (id: string) => void;
  onLoadAttachedServerFile: () => Promise<void> | void;
  onDownloadFull: () => void;
  onOpenServerCode: () => void;
  onSaveToCloud: (diffSummary: string) => Promise<boolean> | boolean;
  onTestTool: (
    tool: ServerToolDef,
    args: Record<string, unknown>
  ) => Promise<LiveToolTestResult>;
}

type CatalogFilter = 'all' | 'customer' | 'owner' | 'custom';
type EditorSubTab = 'schema' | 'handler' | 'live_test';

const TOOL_PRESETS: Array<{
  label: string;
  tool: Omit<ServerToolDef, 'id'>;
}> = [
  {
    label: 'בדיקת מלאי ומחיר לפי מק״ט',
    tool: {
      name: 'check_sku_stock_price',
      description: 'בדיקת זמינות מלאי, משקל ליחידה והערות הובלה לפי מק״ט או שם מוצר.',
      circle: 'both',
      gasAction: 'getCatalog',
      gasMethod: 'GET',
      params: [
        {
          name: 'query',
          type: 'string',
          description: 'מק״ט או שם פריט לחיפוש במילון הלוגיסטי',
          required: true,
        },
        {
          name: 'qty',
          type: 'integer',
          description: 'כמות מבוקשת לחישוב היתכנות משאית',
          required: false,
        },
      ],
      handlerCode: `const rows = await fetchLogisticsCatalogRows(String(input.query || ''));\nreturn { ok: true, found: rows.length, items: rows.slice(0, 5), requestedQty: input.qty || 1 };`,
    },
  },
  {
    label: 'התראת תיאום דחופה לראמי',
    tool: {
      name: 'send_urgent_dispatch_alert',
      description: 'משדר התראת סידור דחופה לראמי על שינוי מועד פריקה או צורך במנוף מיוחד.',
      circle: 'customer',
      gasAction: 'notifyRami',
      gasMethod: 'internal',
      params: [
        {
          name: 'site',
          type: 'string',
          description: 'שם אתר או כתובת האספקה',
          required: true,
        },
        {
          name: 'urgency',
          type: 'string',
          description: 'רמת דחיפות',
          required: true,
          enumValues: ['גבוהה', 'מיידית', 'רגילה'],
        },
        {
          name: 'note',
          type: 'string',
          description: 'פירוט השינוי או הבעיה באתר',
          required: true,
        },
      ],
      handlerCode: `await notifyRami('🚨 *התראת סידור (' + (input.urgency || 'רגילה') + '):*\\nאתר: ' + (input.site || 'לא צוין') + '\\nטלפון: ' + (ctx.phone || '') + '\\nפרטים: ' + (input.note || ''));\nreturn { ok: true, alerted: true };`,
    },
  },
  {
    label: 'בדיקת סניף ושעות פעילות',
    tool: {
      name: 'get_branch_hours',
      description: 'החזרת כתובת, שעות קבלת קהל וכלי מדיה מתאים לסניפי ח. סבן (החרש / התלמיד).',
      circle: 'customer',
      gasAction: 'getSites',
      gasMethod: 'GET',
      params: [
        {
          name: 'branch',
          type: 'string',
          description: 'הסניף המבוקש',
          required: true,
          enumValues: ['החרש', 'התלמיד', 'הכל'],
        },
      ],
      handlerCode: `const isTalmid = String(input.branch || '').includes('תלמיד');\nreturn {\n  ok: true,\n  branch: isTalmid ? 'סניף התלמיד 6, הוד השרון' : 'סניף החרש 10, הוד השרון',\n  hours: 'א׳-ה׳ 06:30-16:30 | ו׳ 06:30-12:30'\n};`,
    },
  },
];

const CIRCLE_LABELS: Record<ServerToolDef['circle'], string> = {
  customer: 'לקוחות',
  owner: 'ראמי (מנהל)',
  both: 'לקוחות + ראמי',
};

const METHOD_LABELS: Record<ServerToolDef['gasMethod'], string> = {
  GET: 'GAS GET',
  POST: 'GAS POST',
  internal: 'פנימי בשרת',
};

function sanitizeSnakeCase(val: string): string {
  return val
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_/, '');
}

export const DynamicToolsStudio: React.FC<DynamicToolsStudioProps> = ({
  tools,
  operator,
  loadedFileName,
  validation,
  onSaveTool,
  onDeleteTool,
  onLoadAttachedServerFile,
  onDownloadFull,
  onOpenServerCode,
  onSaveToCloud,
  onTestTool,
}) => {
  const safeTools = useMemo(() => (Array.isArray(tools) ? tools : []), [tools]);
  const canEdit = operator.canEditCloud;
  const [searchQuery, setSearchQuery] = useState('');
  const [catalogFilter, setCatalogFilter] = useState<CatalogFilter>('all');
  const [selectedId, setSelectedId] = useState<string>(safeTools[0]?.id || '');
  const [editorTab, setEditorTab] = useState<EditorSubTab>('schema');

  const [draft, setDraft] = useState<ServerToolDef | null>(safeTools[0] || null);
  const [isLoadingServer, setIsLoadingServer] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [presetPick, setPresetPick] = useState('');

  // Live tool test runner state
  const [testArgs, setTestArgs] = useState<Record<string, string>>({});
  const [isRunningTest, setIsRunningTest] = useState(false);
  const [testResult, setTestResult] = useState<LiveToolTestResult | null>(null);

  const selectedSourceTool = useMemo(
    () => safeTools.find((t) => t.id === selectedId) || safeTools[0] || null,
    [safeTools, selectedId]
  );

  useEffect(() => {
    if (selectedSourceTool) {
      const sourceParams = Array.isArray(selectedSourceTool.params)
        ? selectedSourceTool.params
        : [];
      setDraft({
        ...selectedSourceTool,
        params: sourceParams.map((p) => ({
          ...p,
          enumValues: Array.isArray(p.enumValues) ? [...p.enumValues] : undefined,
        })),
      });
      const initialArgs: Record<string, string> = {};
      for (const p of sourceParams) {
        if (Array.isArray(p.enumValues) && p.enumValues.length > 0) {
          initialArgs[p.name] = p.enumValues[0];
        } else if (p.name === 'phone') {
          initialArgs[p.name] = '972508860896';
        } else if (p.name === 'query' || p.name === 'name') {
          initialArgs[p.name] = 'מלט';
        } else if (p.type === 'integer') {
          initialArgs[p.name] = '2';
        } else if (p.type === 'boolean') {
          initialArgs[p.name] = 'false';
        } else {
          initialArgs[p.name] = '';
        }
      }
      setTestArgs(initialArgs);
      setTestResult(null);
      if (!selectedId) setSelectedId(selectedSourceTool.id);
    } else {
      setDraft(null);
    }
  }, [selectedSourceTool, selectedId]);

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return safeTools.filter((t) => {
      if (catalogFilter === 'customer' && t.circle !== 'customer' && t.circle !== 'both') {
        return false;
      }
      if (catalogFilter === 'owner' && t.circle !== 'owner' && t.circle !== 'both') {
        return false;
      }
      if (catalogFilter === 'custom' && t.isCore) {
        return false;
      }
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.gasAction.toLowerCase().includes(q)
      );
    });
  }, [safeTools, searchQuery, catalogFilter]);

  const counts = useMemo(() => {
    return {
      total: safeTools.length,
      customer: safeTools.filter((t) => t.circle === 'customer' || t.circle === 'both').length,
      owner: safeTools.filter((t) => t.circle === 'owner' || t.circle === 'both').length,
      custom: safeTools.filter((t) => !t.isCore).length,
    };
  }, [safeTools]);

  const geminiDecl = useMemo(
    () => (draft ? generateGeminiFunctionDeclaration(draft) : null),
    [draft]
  );

  const serverSnippet = useMemo(
    () => (draft ? generateToolServerSnippet(draft) : ''),
    [draft]
  );

  const handleCreateBlankTool = () => {
    if (!canEdit) return;
    const newTool: ServerToolDef = {
      id: `custom-${Date.now()}`,
      name: `custom_tool_${safeTools.length + 1}`,
      description: 'כלי דינמי חדש בשרת נועה AI — ערוך תיאור ופרמטרים.',
      circle: 'customer',
      gasAction: 'getCatalog',
      gasMethod: 'GET',
      params: [
        {
          name: 'query',
          type: 'string',
          description: 'ערך חיפוש או מזהה',
          required: true,
        },
      ],
      isCore: false,
      handlerCode: `return await callSabanBackend('getCatalog', { phone: ctx.phone, q: input.query || '' });`,
    };
    onSaveTool(newTool);
    setSelectedId(newTool.id);
    setEditorTab('schema');
  };

  const handleAddPreset = (presetIndexStr: string) => {
    if (!canEdit || !presetIndexStr) return;
    const idx = Number(presetIndexStr);
    const preset = TOOL_PRESETS[idx];
    if (!preset) return;
    const uniqueName = safeTools.some((t) => t.name === preset.tool.name)
      ? `${preset.tool.name}_${safeTools.length + 1}`
      : preset.tool.name;
    const newTool: ServerToolDef = {
      ...preset.tool,
      id: `custom-${Date.now()}`,
      name: uniqueName,
      isCore: false,
      params: preset.tool.params.map((p) => ({
        ...p,
        enumValues: Array.isArray(p.enumValues) ? [...p.enumValues] : undefined,
      })),
    };
    onSaveTool(newTool);
    setSelectedId(newTool.id);
    setPresetPick('');
    setEditorTab('schema');
  };

  const handleDuplicateTool = (tool: ServerToolDef) => {
    if (!canEdit) return;
    const sourceParams = Array.isArray(tool.params) ? tool.params : [];
    const copyTool: ServerToolDef = {
      ...tool,
      id: `custom-${Date.now()}`,
      name: `${tool.name}_copy`,
      isCore: false,
      params: sourceParams.map((p) => ({
        ...p,
        enumValues: Array.isArray(p.enumValues) ? [...p.enumValues] : undefined,
      })),
    };
    onSaveTool(copyTool);
    setSelectedId(copyTool.id);
  };

  const handleQuickCircleChange = (
    e: React.MouseEvent,
    tool: ServerToolDef,
    circle: ServerToolDef['circle']
  ) => {
    e.stopPropagation();
    if (!canEdit) return;
    onSaveTool({ ...tool, circle });
  };

  const handleCommitDraft = async (alsoSaveCloud = false) => {
    if (!canEdit || !draft) return;
    const draftParams = Array.isArray(draft.params) ? draft.params : [];
    const cleaned: ServerToolDef = {
      ...draft,
      name: sanitizeSnakeCase(draft.name) || 'custom_tool',
      params: draftParams
        .filter((p) => p.name.trim())
        .map((p) => ({
          ...p,
          name: sanitizeSnakeCase(p.name) || 'param',
        })),
    };
    onSaveTool(cleaned);
    setDraft(cleaned);
    if (alsoSaveCloud) {
      await onSaveToCloud(`עדכון כלי שרת דינמי: ${cleaned.name}`);
    }
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2200);
  };

  const handleLoadAttachedClick = async () => {
    setIsLoadingServer(true);
    try {
      await onLoadAttachedServerFile();
    } finally {
      setIsLoadingServer(false);
    }
  };

  const handleAddParam = () => {
    if (!canEdit || !draft) return;
    const draftParams = Array.isArray(draft.params) ? draft.params : [];
    setDraft({
      ...draft,
      params: [
        ...draftParams,
        {
          name: `param_${draftParams.length + 1}`,
          type: 'string',
          description: '',
          required: false,
        },
      ],
    });
  };

  const handleUpdateParam = (idx: number, patch: Partial<ToolParamDef>) => {
    if (!canEdit || !draft) return;
    const draftParams = Array.isArray(draft.params) ? draft.params : [];
    setDraft({
      ...draft,
      params: draftParams.map((p, i) => (i === idx ? { ...p, ...patch } : p)),
    });
  };

  const handleRemoveParam = (idx: number) => {
    if (!canEdit || !draft) return;
    const draftParams = Array.isArray(draft.params) ? draft.params : [];
    setDraft({
      ...draft,
      params: draftParams.filter((_, i) => i !== idx),
    });
  };

  const handleCopyText = async (key: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleRunLiveTest = async () => {
    if (!draft) return;
    setIsRunningTest(true);
    try {
      const coercedArgs: Record<string, unknown> = {};
      const draftParams = Array.isArray(draft.params) ? draft.params : [];
      for (const p of draftParams) {
        const raw = testArgs[p.name] ?? '';
        if (p.type === 'integer') {
          coercedArgs[p.name] = raw === '' ? 0 : Number(raw);
        } else if (p.type === 'boolean') {
          coercedArgs[p.name] = raw === 'true';
        } else if (raw !== '') {
          coercedArgs[p.name] = raw;
        }
      }
      const res = await onTestTool(draft, coercedArgs);
      setTestResult(res);
    } finally {
      setIsRunningTest(false);
    }
  };

  const applyHandlerPreset = (kind: 'gas' | 'catalog' | 'rami' | 'json') => {
    if (!canEdit || !draft) return;
    let snippet = '';
    if (kind === 'gas') {
      snippet = `return await callSabanBackend('${draft.gasAction || draft.name}', { phone: ctx.phone, ...input });`;
    } else if (kind === 'catalog') {
      snippet = `const rows = await fetchLogisticsCatalogRows(String(input.query || input.q || ''));\nreturn { ok: true, count: rows.length, rows: rows.slice(0, 6) };`;
    } else if (kind === 'rami') {
      snippet = `await notifyRami('📋 *עדכון כלי ${draft.name}:*\\nטלפון: ' + (ctx.phone || '') + '\\nנתונים: ' + JSON.stringify(input));\nreturn { ok: true, notified: true };`;
    } else {
      snippet = `return { ok: true, tool: '${draft.name}', input, timestamp: nowIL().hm };`;
    }
    setDraft({ ...draft, handlerCode: snippet });
  };

  return (
    <div className="space-y-5">
      {/* 1. Embedded Server Banner & Toolbar */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                <Wrench className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                עורך הכלים הדינמי והטמעת השרת (<span dir="ltr" className="font-mono text-sm">noa_server_v2_3.mjs</span>)
              </h2>
              {validation.valid ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>תחביר שרת תקין</span>
                </span>
              ) : (
                <span className="text-xs font-semibold text-red-700">
                  זוהו {validation.errors.length} שגיאות תחביר
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 tabular-nums">
              <span>
                מקור פעיל:{' '}
                <strong className="font-mono text-slate-900" dir="ltr">
                  {loadedFileName || 'noa_server_2.mjs (תבנית הסטודיו המשולבת)'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>{validation.stats.lines.toLocaleString()} שורות</span>
              <span aria-hidden="true">·</span>
              <span>
                סה״כ <strong className="text-slate-900">{counts.total}</strong> כלים (
                {counts.customer} ללקוחות · {counts.owner} לראמי · {counts.custom} מותאמים)
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleLoadAttachedClick}
              disabled={isLoadingServer}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingServer ? 'animate-spin' : ''}`} />
              <span>
                {isLoadingServer ? 'טוען שרת...' : 'טען וסנכרן שרת noa_server_v2_3.mjs'}
              </span>
            </button>

            <button
              type="button"
              onClick={onDownloadFull}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-slate-600" />
              <span>הורד .mjs מעודכן</span>
            </button>

            <button
              type="button"
              onClick={onOpenServerCode}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileCode2 className="w-3.5 h-3.5 text-slate-600" />
              <span>פתח קנבס קוד מלא</span>
            </button>
          </div>
        </div>

        {/* Action Strip: Add New Tool + Presets */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            כל עריכה, הוספת פרמטר או שינוי הרשאת מעגל מעדכנת אוטומטית את{' '}
            <code dir="ltr" className="font-mono text-slate-700">BRAIN_TOOLS</code>,{' '}
            <code dir="ltr" className="font-mono text-slate-700">BRAIN_TOOLSETS</code> ו-
            <code dir="ltr" className="font-mono text-slate-700">runBrainTool</code> בקובץ השרת הפעיל.
          </p>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              value={presetPick}
              disabled={!canEdit}
              onChange={(e) => handleAddPreset(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 disabled:opacity-50 cursor-pointer"
              aria-label="הוספת תבנית כלי מוכנה"
            >
              <option value="">+ הוסף מתבנית מוכנה...</option>
              {TOOL_PRESETS.map((p, idx) => (
                <option key={p.tool.name} value={String(idx)}>
                  {p.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={!canEdit}
              onClick={handleCreateBlankTool}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>צור כלי חדש</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. Split Workbench: Catalog (5 cols) + Dynamic Editor (7 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left / Right RTL: Tools Catalog */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-4 space-y-3.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="חפש כלי לפי שם, תיאור או GAS action..."
              className="w-full pr-9 pl-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
            />
          </div>

          {/* Filter Segment */}
          <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg text-[11px] font-medium">
            {(
              [
                { id: 'all', label: `הכל (${counts.total})` },
                { id: 'customer', label: `לקוחות (${counts.customer})` },
                { id: 'owner', label: `ראמי (${counts.owner})` },
                { id: 'custom', label: `מותאמים (${counts.custom})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCatalogFilter(tab.id)}
                className={`py-1.5 px-1.5 rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                  catalogFilter === tab.id
                    ? 'bg-white text-slate-900 font-semibold shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tools List */}
          <div className="space-y-2 max-h-[640px] overflow-y-auto studio-scroll pl-0.5">
            {filteredTools.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
                אין נתונים להצגה כרגע
              </div>
            ) : (
              filteredTools.map((tool) => {
                const isSelected = draft?.id === tool.id || (!draft && selectedSourceTool?.id === tool.id);
                return (
                  <div
                    key={tool.id}
                    onClick={() => setSelectedId(tool.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedId(tool.id);
                      }
                    }}
                    className={`rounded-lg border p-3 transition-colors cursor-pointer space-y-2 ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/40'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <code
                            dir="ltr"
                            className="text-xs font-mono font-bold text-slate-900 truncate"
                          >
                            {tool.name}
                          </code>
                          {tool.isCore && (
                            <span
                              title="כלי ליבה מובנה בשרת"
                              className="inline-flex items-center text-[10px] font-medium text-slate-500"
                            >
                              <Lock className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600 line-clamp-2 mt-0.5">
                          {tool.description}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={!canEdit}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDuplicateTool(tool);
                          }}
                          title="שכפל כלי לעריכה חופשית"
                          className="p-1 text-slate-400 hover:text-blue-600 rounded hover:bg-white cursor-pointer disabled:opacity-40"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        {!tool.isCore && (
                          <button
                            type="button"
                            disabled={!canEdit}
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteTool(tool.id);
                            }}
                            title="מחק כלי מותאם"
                            className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-white cursor-pointer disabled:opacity-40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                      <div className="flex items-center gap-1 text-[10px]">
                        {(
                          [
                            { id: 'customer', text: 'לקוח' },
                            { id: 'owner', text: 'ראמי' },
                            { id: 'both', text: 'שניהם' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={!canEdit}
                            onClick={(e) => handleQuickCircleChange(e, tool, opt.id)}
                            className={`px-1.5 py-0.5 rounded border transition-colors cursor-pointer disabled:opacity-60 ${
                              tool.circle === opt.id
                                ? 'border-slate-900 bg-slate-900 text-white font-semibold'
                                : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            {opt.text}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-2 text-[10px] font-mono text-slate-500 tabular-nums" dir="ltr">
                        <span>{tool.gasMethod}</span>
                        <span>·</span>
                        <span>{tool.gasAction}</span>
                        <span>·</span>
                        <span>{(Array.isArray(tool.params) ? tool.params : []).length}p</span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Active Tool Dynamic Editor & Live Tester */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          {!draft ? (
            <div className="p-10 text-center text-sm text-slate-500">
              בחר כלי מהרשימה או צור כלי חדש כדי לערוך את הסכמה והחיבור לשרת.
            </div>
          ) : (
            <>
              {/* Editor Header */}
              <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <code dir="ltr" className="text-sm font-mono font-bold text-slate-900">
                      {draft.name}
                    </code>
                    <span className="text-[11px] font-medium text-slate-500">
                      ({draft.isCore ? 'כלי ליבה מוגן' : 'כלי מותאם אישית'})
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    מעגל הרשאות: <strong className="text-slate-700">{CIRCLE_LABELS[draft.circle]}</strong> ·{' '}
                    {METHOD_LABELS[draft.gasMethod]} (<code dir="ltr" className="font-mono">{draft.gasAction}</code>)
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => handleCommitDraft(false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                  >
                    {savedNotice ? <Check className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
                    <span>{savedNotice ? 'עודכן בשרת!' : 'החל שינויים לקובץ השרת'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => handleCommitDraft(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                  >
                    <span>החל + שמור לענן</span>
                  </button>
                </div>
              </div>

              {/* Editor Segmented Sub-Tabs */}
              <div className="px-5 pt-3 border-b border-slate-200 flex flex-wrap items-center gap-2 bg-white">
                {(
                  [
                    { id: 'schema', label: 'סכמה ופרמטרים (BRAIN_TOOLS)' },
                    { id: 'handler', label: 'קוד ביצוע בשרת (runBrainTool)' },
                    { id: 'live_test', label: 'תצוגה חיה ובדיקת כלי' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setEditorTab(t.id)}
                    className={`px-3.5 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                      editorTab === t.id
                        ? 'border-blue-600 text-blue-700 font-semibold'
                        : 'border-transparent text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* Sub-Tab 1: Schema & Parameters */}
              {editorTab === 'schema' && (
                <div className="p-5 space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-slate-700">
                        מזהה כלי (snake_case)
                      </span>
                      <input
                        dir="ltr"
                        type="text"
                        disabled={!canEdit || draft.isCore}
                        value={draft.name}
                        onChange={(e) =>
                          setDraft({ ...draft, name: sanitizeSnakeCase(e.target.value) })
                        }
                        className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500 disabled:opacity-60"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-slate-700">
                        מעגל הרשאות (BRAIN_TOOLSETS)
                      </span>
                      <select
                        disabled={!canEdit}
                        value={draft.circle}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            circle: e.target.value as ServerToolDef['circle'],
                          })
                        }
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500 disabled:opacity-60"
                      >
                        <option value="customer">customer — לקוחות בלבד</option>
                        <option value="owner">owner — ראמי (מנהל) בלבד</option>
                        <option value="both">both — זמין לשני המעגלים</option>
                      </select>
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-slate-700">שיטת ביצוע</span>
                      <select
                        disabled={!canEdit}
                        value={draft.gasMethod}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            gasMethod: e.target.value as ServerToolDef['gasMethod'],
                          })
                        }
                        className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500 disabled:opacity-60"
                      >
                        <option value="GET">GAS GET</option>
                        <option value="POST">GAS POST</option>
                        <option value="internal">internal (לוגיקת שרת מקומית)</option>
                      </select>
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-slate-700">
                        פעולת GAS / מזהה פנימי
                      </span>
                      <input
                        dir="ltr"
                        type="text"
                        disabled={!canEdit}
                        value={draft.gasAction}
                        onChange={(e) => setDraft({ ...draft, gasAction: e.target.value })}
                        placeholder="getCatalog / find_customer / notifyRami"
                        className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500 disabled:opacity-60"
                      />
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-slate-700">
                      תיאור הכלי למוח Gemini (מתי להפעיל אותו)
                    </span>
                    <textarea
                      rows={2}
                      disabled={!canEdit}
                      value={draft.description}
                      onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500 disabled:opacity-60"
                    />
                  </label>

                  {/* Parameters Builder */}
                  <div className="space-y-2.5 pt-2 border-t border-slate-200">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-bold text-slate-900">
                          פרמטרים (props &amp; required)
                        </h3>
                        <p className="text-[11px] text-slate-500">
                          תמיכה בטיפוסים, שדות חובה וערכי enum סגורים (מופרדים בפסיק)
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={handleAddParam}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>הוסף פרמטר</span>
                      </button>
                    </div>

                    {!Array.isArray(draft.params) || draft.params.length === 0 ? (
                      <div className="p-4 text-center text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-lg">
                        לכלי זה אין פרמטרים נדרשים (אופציונלי לגמרי).
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {(Array.isArray(draft.params) ? draft.params : []).map((p, idx) => (
                          <div
                            key={`${idx}-${p.name}`}
                            className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5"
                          >
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                              <input
                                dir="ltr"
                                type="text"
                                disabled={!canEdit}
                                value={p.name}
                                onChange={(e) =>
                                  handleUpdateParam(idx, { name: e.target.value })
                                }
                                placeholder="param_name"
                                className="sm:col-span-4 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded focus:outline-none focus:border-blue-500"
                              />
                              <select
                                disabled={!canEdit}
                                value={p.type}
                                onChange={(e) =>
                                  handleUpdateParam(idx, {
                                    type: e.target.value as ToolParamDef['type'],
                                  })
                                }
                                className="sm:col-span-3 px-2 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded focus:outline-none focus:border-blue-500"
                              >
                                <option value="string">string</option>
                                <option value="integer">integer</option>
                                <option value="boolean">boolean</option>
                              </select>
                              <label className="sm:col-span-3 inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                                <input
                                  type="checkbox"
                                  disabled={!canEdit}
                                  checked={p.required}
                                  onChange={(e) =>
                                    handleUpdateParam(idx, { required: e.target.checked })
                                  }
                                />
                                <span>פרמטר חובה</span>
                              </label>
                              <div className="sm:col-span-2 flex justify-end">
                                <button
                                  type="button"
                                  disabled={!canEdit}
                                  onClick={() => handleRemoveParam(idx)}
                                  className="text-xs text-red-600 hover:text-red-800 px-2 py-1 rounded hover:bg-red-50 cursor-pointer disabled:opacity-40"
                                >
                                  הסר
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <input
                                type="text"
                                disabled={!canEdit}
                                value={p.description}
                                onChange={(e) =>
                                  handleUpdateParam(idx, { description: e.target.value })
                                }
                                placeholder="תיאור הפרמטר למוח נועה..."
                                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-blue-500"
                              />
                              <input
                                type="text"
                                disabled={!canEdit}
                                value={(p.enumValues || []).join(', ')}
                                onChange={(e) => {
                                  const rawList = e.target.value
                                    .split(',')
                                    .map((s) => s.trim())
                                    .filter(Boolean);
                                  handleUpdateParam(idx, {
                                    enumValues: rawList.length > 0 ? rawList : undefined,
                                  });
                                }}
                                placeholder="ערכי enum סגורים (אופציונלי, מופרד בפסיק)"
                                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-blue-500"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Sub-Tab 2: Handler JS Code */}
              {editorTab === 'handler' && (
                <div className="p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-slate-600">
                      {draft.isCore
                        ? 'לכלים מובנים קיימת לוגיקה מקורית בשרת. לתוספת לוגיקה חדשה מומלץ לשכפל ככלי מותאם.'
                        : 'גוף הקוד שיוטמע בתוך switch (name) של runBrainTool(name, input, ctx):'}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => applyHandlerPreset('gas')}
                        className="px-2.5 py-1 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded border border-slate-200 cursor-pointer disabled:opacity-40"
                      >
                        תבנית callSabanBackend
                      </button>
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => applyHandlerPreset('catalog')}
                        className="px-2.5 py-1 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded border border-slate-200 cursor-pointer disabled:opacity-40"
                      >
                        תבנית קטלוג לוגיסטי
                      </button>
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => applyHandlerPreset('rami')}
                        className="px-2.5 py-1 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded border border-slate-200 cursor-pointer disabled:opacity-40"
                      >
                        תבנית התראת ראמי
                      </button>
                    </div>
                  </div>

                  <div dir="ltr" className="border border-slate-200 rounded-lg overflow-hidden bg-slate-950 text-slate-100">
                    <div className="px-3.5 py-2 bg-slate-900 border-b border-slate-800 text-[11px] font-mono text-slate-400">
                      {`case '${draft.name}': {`}
                    </div>
                    <textarea
                      dir="ltr"
                      spellCheck={false}
                      rows={9}
                      disabled={!canEdit}
                      value={
                        draft.handlerCode ||
                        (draft.isCore
                          ? `// כלי ליבה מובנה בשרת (${draft.name}) — השתמש בקוד המקורי או שכפל להתאמה מלאה.`
                          : `return await callSabanBackend('${draft.gasAction || draft.name}', { phone: ctx.phone, ...input });`)
                      }
                      onChange={(e) => setDraft({ ...draft, handlerCode: e.target.value })}
                      className="w-full p-3.5 bg-slate-950 text-emerald-300 code-font text-xs focus:outline-none studio-scroll disabled:opacity-70"
                    />
                    <div className="px-3.5 py-1.5 bg-slate-900 border-t border-slate-800 text-[11px] font-mono text-slate-400">
                      {`}`}
                    </div>
                  </div>
                </div>
              )}

              {/* Sub-Tab 3: Live Tool Runner + Gemini Schema / Server JS Preview */}
              {editorTab === 'live_test' && (
                <div className="p-5 space-y-5">
                  {/* Live Runner */}
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-bold text-slate-900">
                          בדיקת כלי חיה מול GAS / קטלוג השרת
                        </h3>
                        <p className="text-[11px] text-slate-500">
                          הזן ארגומנטים והרץ קריאה חיה לבדיקת תקינות הסכמה והתגובה
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isRunningTest}
                        onClick={handleRunLiveTest}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{isRunningTest ? 'מריץ בדיקה...' : 'הרץ בדיקת כלי חיה'}</span>
                      </button>
                    </div>

                    {Array.isArray(draft.params) && draft.params.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        {(Array.isArray(draft.params) ? draft.params : []).map((p) => (
                          <label key={p.name} className="block space-y-1">
                            <span className="text-[11px] font-mono font-semibold text-slate-700" dir="ltr">
                              {p.name} ({p.type}){p.required ? ' *' : ''}
                            </span>
                            {Array.isArray(p.enumValues) && p.enumValues.length > 0 ? (
                              <select
                                value={testArgs[p.name] ?? ''}
                                onChange={(e) =>
                                  setTestArgs((prev) => ({ ...prev, [p.name]: e.target.value }))
                                }
                                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                              >
                                {(Array.isArray(p.enumValues) ? p.enumValues : []).map((val) => (
                                  <option key={val} value={val}>
                                    {val}
                                  </option>
                                ))}
                              </select>
                            ) : p.type === 'boolean' ? (
                              <select
                                value={testArgs[p.name] ?? 'false'}
                                onChange={(e) =>
                                  setTestArgs((prev) => ({ ...prev, [p.name]: e.target.value }))
                                }
                                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                              >
                                <option value="false">false</option>
                                <option value="true">true</option>
                              </select>
                            ) : (
                              <input
                                type={p.type === 'integer' ? 'number' : 'text'}
                                value={testArgs[p.name] ?? ''}
                                onChange={(e) =>
                                  setTestArgs((prev) => ({ ...prev, [p.name]: e.target.value }))
                                }
                                placeholder={p.description || p.name}
                                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                              />
                            )}
                          </label>
                        ))}
                      </div>
                    )}

                    {testResult && (
                      <div
                        className={`rounded-lg border p-3 space-y-2 ${
                          testResult.ok
                            ? 'bg-white border-emerald-200'
                            : 'bg-red-50 border-red-200'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs tabular-nums">
                          <span
                            className={`font-semibold ${
                              testResult.ok ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {testResult.ok ? 'בדיקה הצליחה' : 'שגיאה בהרצה'} ·{' '}
                            {testResult.sourceLabel}
                          </span>
                          <span className="font-mono text-slate-500">
                            {testResult.latencyMs} ms
                          </span>
                        </div>
                        <pre
                          dir="ltr"
                          className="text-[11px] code-font bg-slate-950 text-slate-100 rounded p-3 overflow-x-auto max-h-52 studio-scroll"
                        >
                          {JSON.stringify(testResult.responseData, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>

                  {/* Dual Code Preview */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="border border-slate-200 rounded-lg overflow-hidden">
                      <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-800 flex items-center gap-1.5">
                          <Code2 className="w-3.5 h-3.5 text-blue-600" />
                          <span>Gemini FunctionDeclaration</span>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyText(
                              'gemini',
                              JSON.stringify(geminiDecl, null, 2)
                            )
                          }
                          className="text-[11px] text-blue-700 hover:underline cursor-pointer"
                        >
                          {copiedKey === 'gemini' ? 'הועתק' : 'העתק JSON'}
                        </button>
                      </div>
                      <pre
                        dir="ltr"
                        className="p-3 bg-white text-[11px] code-font text-slate-800 overflow-x-auto max-h-60 studio-scroll"
                      >
                        {JSON.stringify(geminiDecl, null, 2)}
                      </pre>
                    </div>

                    <div className="border border-slate-200 rounded-lg overflow-hidden">
                      <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-800 flex items-center gap-1.5">
                          <FileCode2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>קוד שרת (.mjs)</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyText('serverjs', serverSnippet)}
                          className="text-[11px] text-blue-700 hover:underline cursor-pointer"
                        >
                          {copiedKey === 'serverjs' ? 'הועתק' : 'העתק JS'}
                        </button>
                      </div>
                      <pre
                        dir="ltr"
                        className="p-3 bg-white text-[11px] code-font text-slate-800 overflow-x-auto max-h-60 studio-scroll"
                      >
                        {serverSnippet}
                      </pre>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
};
