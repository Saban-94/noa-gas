import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Download,
  Edit3,
  FileCode2,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import {
  AutoRepairResult,
  CodeModuleBlock,
  ServerToolDef,
  SyntaxValidationResult,
  ToolParamDef,
} from '../types/studio';

interface ServerCodeCanvasProps {
  modules: CodeModuleBlock[];
  fullCode: string;
  validation: SyntaxValidationResult;
  autoRepair: AutoRepairResult;
  loadedFileName: string | null;
  nodeVerifyState: {
    status: 'idle' | 'checking' | 'valid' | 'invalid';
    errors: Array<{ line: number; column: number; text: string }>;
  };
  tools: ServerToolDef[];
  onCopyFull: () => void;
  onRepairAndCopyAll: () => void;
  onDownloadFull: () => void;
  onVerifyWithNode: () => void;
  onLoadRawServerCode: (fileName: string, rawCode: string) => void;
  onLoadAttachedServerFile: () => Promise<void>;
  onResetToStudioTemplate: () => void;
  onUpdateModuleCode: (moduleId: string, code: string) => void;
  onResetModuleCode: (moduleId: string) => void;
  onSaveTool: (tool: ServerToolDef) => void;
  onDeleteTool: (toolId: string) => void;
}

const REPAIR_CATEGORY_LABEL: Record<string, string> = {
  string: 'סגירת מחרוזת',
  template: 'Template Literal',
  comment: 'סגירת הערה',
  bracket: 'איזון סוגריים (LIFO)',
  expression: 'השלמת ביטוי קטוע',
  boot: 'השלמת Express / WhatsApp',
};

export const ServerCodeCanvas: React.FC<ServerCodeCanvasProps> = ({
  modules,
  fullCode,
  validation,
  autoRepair,
  loadedFileName,
  nodeVerifyState,
  tools,
  onCopyFull,
  onRepairAndCopyAll,
  onDownloadFull,
  onVerifyWithNode,
  onLoadRawServerCode,
  onLoadAttachedServerFile,
  onResetToStudioTemplate,
  onUpdateModuleCode,
  onResetModuleCode,
  onSaveTool,
  onDeleteTool,
}) => {
  const safeModules = Array.isArray(modules) ? modules : [];
  const safeTools = Array.isArray(tools) ? tools : [];
  const safeRepairs = Array.isArray(autoRepair?.repairs) ? autoRepair.repairs : [];
  const safeRawErrors = Array.isArray(autoRepair?.rawErrorsBeforeRepair)
    ? autoRepair.rawErrorsBeforeRepair
    : [];
  const safeValidationErrors = Array.isArray(validation?.errors) ? validation.errors : [];
  const safeNodeErrors = Array.isArray(nodeVerifyState?.errors) ? nodeVerifyState.errors : [];

  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({
    env_loader: false,
    central_brain_tasks: false,
    brain_tools_loop: true,
    gas_connector: true,
    customer_agent_state: false,
    rami_commands: true,
    express_whatsapp_boot: true,
  });
  const [editingModuleId, setEditingModuleId] = useState<string | null>(null);
  const [copiedModuleId, setCopiedModuleId] = useState<string | null>(null);
  const [copiedRepaired, setCopiedRepaired] = useState(false);

  // Direct .mjs Upload / Paste Auto-Repair state
  const [pasteFileName, setPasteFileName] = useState('noa_server_2.mjs');
  const [pasteDraft, setPasteDraft] = useState('');
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isLoadingAttached, setIsLoadingAttached] = useState(false);
  const [showRepairedPreview, setShowRepairedPreview] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Tool Builder form state
  const [editingToolId, setEditingToolId] = useState<string | null>(null);
  const [toolName, setToolName] = useState('');
  const [toolDesc, setToolDesc] = useState('');
  const [toolCircle, setToolCircle] = useState<'customer' | 'owner' | 'both'>('customer');
  const [toolGasAction, setToolGasAction] = useState('getSites');
  const [toolGasMethod, setToolGasMethod] = useState<'GET' | 'POST' | 'internal'>('GET');
  const [toolParams, setToolParams] = useState<ToolParamDef[]>([
    { name: 'query', type: 'string', description: 'ערך לחיפוש', required: true },
  ]);
  const [toolFormMsg, setToolFormMsg] = useState<string | null>(null);
  const safeToolParams = Array.isArray(toolParams) ? toolParams : [];

  const toggleExpand = (id: string) => {
    setExpandedModules((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopyBlock = async (mod: CodeModuleBlock) => {
    await navigator.clipboard.writeText(mod.code);
    setCopiedModuleId(mod.id);
    setTimeout(() => setCopiedModuleId(null), 1800);
  };

  const handleRepairAndCopyClick = () => {
    onRepairAndCopyAll();
    setCopiedRepaired(true);
    setTimeout(() => setCopiedRepaired(false), 2200);
  };

  const handleFileInput = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    const content = await file.text();
    onLoadRawServerCode(file.name, content);
    setPasteDraft('');
  };

  const handlePasteAnalyze = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteDraft.trim()) return;
    onLoadRawServerCode(pasteFileName.trim() || 'noa_server_2.mjs', pasteDraft);
    setPasteDraft('');
  };

  const handleLoadAttachedClick = async () => {
    setIsLoadingAttached(true);
    try {
      await onLoadAttachedServerFile();
    } finally {
      setIsLoadingAttached(false);
    }
  };

  const handleEditToolLoad = (tool: ServerToolDef) => {
    const tParams = Array.isArray(tool.params) ? tool.params : [];
    setEditingToolId(tool.id);
    setToolName(tool.name);
    setToolDesc(tool.description);
    setToolCircle(tool.circle);
    setToolGasAction(tool.gasAction);
    setToolGasMethod(tool.gasMethod);
    setToolParams(tParams.length > 0 ? [...tParams] : []);
    setToolFormMsg(null);
  };

  const resetToolForm = () => {
    setEditingToolId(null);
    setToolName('');
    setToolDesc('');
    setToolCircle('customer');
    setToolGasAction('getSites');
    setToolGasMethod('GET');
    setToolParams([{ name: 'query', type: 'string', description: 'ערך לחיפוש', required: true }]);
  };

  const handleAddParam = () => {
    setToolParams((prev) => [
      ...(Array.isArray(prev) ? prev : []),
      { name: '', type: 'string', description: '', required: false },
    ]);
  };

  const handleParamChange = (idx: number, patch: Partial<ToolParamDef>) => {
    setToolParams((prev) =>
      (Array.isArray(prev) ? prev : []).map((p, i) => (i === idx ? { ...p, ...patch } : p))
    );
  };

  const handleRemoveParam = (idx: number) => {
    setToolParams((prev) => (Array.isArray(prev) ? prev : []).filter((_, i) => i !== idx));
  };

  const handleSubmitTool = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = toolName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_');

    if (!cleanName || cleanName.length < 3) {
      setToolFormMsg('יש להזין שם כלי חוקי באנגלית (לפחות 3 תווים, אותיות ומספרים)');
      return;
    }
    if (!toolDesc.trim()) {
      setToolFormMsg('יש להזין תיאור כלי כדי שנועה תדע מתי להפעיל אותו');
      return;
    }

    const existing = editingToolId ? safeTools.find((t) => t.id === editingToolId) : null;
    const cleanedParams = safeToolParams
      .filter((p) => p.name.trim())
      .map((p) => ({
        ...p,
        name: p.name.trim().replace(/[^a-zA-Z0-9_]/g, '_'),
      }));

    const newTool: ServerToolDef = {
      id: editingToolId || `custom-${cleanName}-${Date.now()}`,
      name: cleanName,
      description: toolDesc.trim(),
      circle: toolCircle,
      gasAction: toolGasAction.trim() || cleanName,
      gasMethod: toolGasMethod,
      params: cleanedParams,
      isCore: existing?.isCore ?? false,
    };

    onSaveTool(newTool);
    setExpandedModules((prev) => ({ ...prev, brain_tools_loop: true }));
    setToolFormMsg(`הכלי "${cleanName}" נשמר ועודכן בקוד השרת (מודול 03)`);
    resetToolForm();
  };

  const isOverallValid = validation.valid && nodeVerifyState.status !== 'invalid';

  return (
    <div className="space-y-6">
      {/* 1. Live Syntax Validation & Auto-Repair Sanitizer Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-3 flex-wrap">
              {isOverallValid ? (
                <div className="inline-flex items-center gap-2 text-emerald-700 font-semibold text-sm">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Syntax OK — הקוד נקי מ-SyntaxError ומוכן להרצה ב-Node.js</span>
                </div>
              ) : (
                <div className="inline-flex items-center gap-2 text-red-700 font-semibold text-sm">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>נמצאו שגיאות תחביר בקוד השרת</span>
                </div>
              )}

              {nodeVerifyState.status === 'valid' && (
                <span className="text-xs font-medium text-emerald-700">
                  · אומת ע״י מפרסר esbuild / Node ESM
                </span>
              )}

              {autoRepair.wasRepaired && isOverallValid && (
                <span className="text-xs font-medium text-blue-700">
                  · תוקן אוטומטית ({safeRepairs.length} תיקונים דטרמיניסטיים)
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 tabular-nums">
              <span>
                מקור פעיל:{' '}
                <strong className="font-semibold text-slate-900" dir="ltr">
                  {loadedFileName || 'noa_server_2.mjs (תבנית הסטודיו)'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>{validation.stats.lines} שורות</span>
              <span aria-hidden="true">·</span>
              <span>{fullCode.length.toLocaleString()} תווים</span>
              <span aria-hidden="true">·</span>
              <span className={validation.stats.hasAppListen ? 'text-emerald-700 font-medium' : 'text-red-700'}>
                app.listen: {validation.stats.hasAppListen ? 'קיים ותקין' : 'חסר'}
              </span>
              <span aria-hidden="true">·</span>
              <span className={validation.stats.hasWhatsAppBoot ? 'text-emerald-700 font-medium' : 'text-amber-700'}>
                אתחול WhatsApp: {validation.stats.hasWhatsAppBoot ? 'קיים ותקין' : 'חסר'}
              </span>
              <span aria-hidden="true">·</span>
              <span className={validation.stats.hasHarelBlock && validation.stats.hasGroupSilence ? 'text-emerald-700 font-medium' : 'text-amber-700'}>
                הגנות הראל וקבוצות: {validation.stats.hasHarelBlock && validation.stats.hasGroupSilence ? 'מאומת' : 'נדרשת בדיקה'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onVerifyWithNode}
              disabled={nodeVerifyState.status === 'checking'}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <ShieldCheck className="w-4 h-4 text-blue-600" />
              <span>{nodeVerifyState.status === 'checking' ? 'מאמת תחביר...' : 'אמת תחביר Node.js'}</span>
            </button>

            <a
              href="/assets/aistudio/gemini-code-1796892618665_b7e9b839.js"
              download="noa_server_v2_3.mjs"
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              <span>הורד noa_server_v2_3.mjs המוכן</span>
            </a>

            <button
              type="button"
              onClick={onDownloadFull}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4 text-slate-600" />
              <span>הורד .mjs מהעורך</span>
            </button>

            <button
              type="button"
              onClick={handleRepairAndCopyClick}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedRepaired ? <Check className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
              <span>{copiedRepaired ? 'תוקן והועתק (100%)!' : 'תקן הכל והעתק קובץ תקין'}</span>
            </button>
          </div>
        </div>

        {/* Live Deterministic Auto-Repair Report inside Syntax Validation card */}
        <div
          className={`rounded-lg border p-4 space-y-2.5 ${
            autoRepair.wasRepaired
              ? isOverallValid
                ? 'bg-emerald-50/70 border-emerald-200'
                : 'bg-amber-50 border-amber-200'
              : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <Sparkles className={`w-4 h-4 shrink-0 ${autoRepair.wasRepaired ? 'text-emerald-600' : 'text-blue-600'}`} />
              <span>
                דוח בדיקת תחביר ותיקון אוטומטי (Auto-Repair & Syntax Sanitizer)
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs tabular-nums">
              {safeRawErrors.length > 0 && (
                <span className="text-amber-800 font-medium">
                  אותרו {safeRawErrors.length} קטיעות/שגיאות במקור
                </span>
              )}
              <span className={isOverallValid ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
                {isOverallValid ? 'מצב נוכחי: 0 שגיאות תחביר' : `${safeValidationErrors.length + safeNodeErrors.length} שגיאות שנותרו`}
              </span>
              {autoRepair.wasRepaired && (
                <button
                  type="button"
                  onClick={() => setShowRepairedPreview((v) => !v)}
                  className="text-blue-700 hover:underline font-medium cursor-pointer"
                >
                  {showRepairedPreview ? 'הסתר תצוגת סוף הקובץ' : 'הצג סוף הקובץ המתוקן'}
                </button>
              )}
            </div>
          </div>

          {safeRepairs.length > 0 ? (
            <ul className="space-y-1.5 pt-1">
              {safeRepairs.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white/90 border border-emerald-200/80 rounded-md px-3 py-2"
                >
                  <div className="flex items-center gap-2 text-slate-800">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="font-medium text-emerald-900">
                      [{REPAIR_CATEGORY_LABEL[item.category] || item.category}]
                    </span>
                    <span>{item.description}</span>
                  </div>
                  <code
                    dir="ltr"
                    className="font-mono text-[11px] bg-slate-100 text-slate-800 px-2 py-0.5 rounded border border-slate-200 shrink-0"
                  >
                    {item.addedSnippet}
                  </code>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-600">
              הקובץ שלם תחבירית — כל המחרוזות, תבניות הטקסט (${'{...}'}), הסוגריים (`{'{'}`, `(`, `[`) ובלוק ההרצה (`app.listen` + WhatsApp) סגורים ומאוזנים.
            </p>
          )}

          {showRepairedPreview && (
            <div className="pt-2">
              <div className="text-[11px] font-medium text-slate-600 mb-1">
                תצוגת 35 השורות האחרונות בקובץ המתוקן (מוכן להרצה):
              </div>
              <pre
                dir="ltr"
                className="text-[11px] code-font bg-white border border-slate-200 rounded-lg p-3 overflow-x-auto max-h-60 studio-scroll text-slate-800"
              >
                {fullCode.split('\n').slice(-35).join('\n')}
              </pre>
            </div>
          )}
        </div>

        {/* Display remaining syntax errors if any */}
        {(!validation.valid || nodeVerifyState.status === 'invalid') && (
          <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg space-y-1">
            {[...safeValidationErrors, ...safeNodeErrors].map((err, idx) => (
              <div key={idx} className="text-xs text-red-800 flex items-center gap-2 tabular-nums">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-red-600" />
                <span>
                  שורה {err.line}, עמודה {err.column}: {err.text}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 2. Direct .mjs Input Bar (Drag/Drop + Upload + Paste -> Instant Auto-Repair) */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingFile(true);
        }}
        onDragLeave={() => setIsDraggingFile(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingFile(false);
          handleFileInput(e.dataTransfer.files);
        }}
        className={`bg-white border rounded-xl p-5 transition-colors space-y-4 ${
          isDraggingFile ? 'border-blue-500 bg-blue-50/40' : 'border-slate-200'
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              טעינה או הדבקה של קובץ שרת (.mjs) לתיקון תחביר אוטומטי בקנבס
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              גרור לכאן קובץ <code dir="ltr" className="font-mono">.mjs</code> או הדבק קוד שנקטע — המנוע יסגור אוטומטית מחרוזות פתוחות, סוגריים (<code dir="ltr">{'{'} ( [</code>) ובלוק <code dir="ltr">app.listen</code> + WhatsApp לפני ההצגה וההעתקה.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".mjs,.js,.txt"
              onChange={(e) => {
                handleFileInput(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>העלה קובץ .mjs מהמחשב</span>
            </button>

            <button
              type="button"
              onClick={handleLoadAttachedClick}
              disabled={isLoadingAttached}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <FileCode2 className="w-3.5 h-3.5 text-slate-600" />
              <span>{isLoadingAttached ? 'טוען...' : 'טען noa_server_v2_3.mjs (1,213 שורות) מהשרת'}</span>
            </button>

            {loadedFileName && (
              <button
                type="button"
                onClick={onResetToStudioTemplate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>חזור לתבנית הסטודיו (7 מודולים)</span>
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handlePasteAnalyze} className="space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <input
              dir="ltr"
              type="text"
              value={pasteFileName}
              onChange={(e) => setPasteFileName(e.target.value)}
              placeholder="noa_server_2.mjs"
              className="sm:w-56 px-3 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
            />
            <span className="text-xs text-slate-500">
              הדבק כאן תוכן קובץ שרת מלא או קטוע (לדוגמה: קובץ שנקטע בשורה 1032 או בתוך מחרוזת פתוחה):
            </span>
          </div>

          <textarea
            dir="ltr"
            spellCheck={false}
            rows={4}
            value={pasteDraft}
            onChange={(e) => setPasteDraft(e.target.value)}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData('text');
              if (pasted && pasted.length > 80) {
                // Allow immediate paste preview, user can click button or it updates cleanly
                setPasteDraft(pasted);
              }
            }}
            placeholder="// הדבק כאן את קוד השרת (.mjs) — המערכת תתקן אוטומטית כל מחרוזת פתוחה, סוגריים חסרים ו-app.listen..."
            className="w-full code-font text-xs bg-slate-50 text-slate-900 border border-slate-200 rounded-lg p-3 focus:outline-none focus:bg-white focus:border-blue-500 studio-scroll"
          />

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onCopyFull}
              className="text-xs text-slate-500 hover:text-slate-800 underline cursor-pointer"
            >
              העתק קוד נוכחי מהקנבס ישירות
            </button>
            <button
              type="submit"
              disabled={!pasteDraft.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>הפעל תיקון תחביר אוטומטי וטען לקנבס</span>
            </button>
          </div>
        </form>
      </section>

      {/* 3. Main Split: Code Modules Canvas + Tool Builder */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Modules List (8 cols) */}
        <div className="xl:col-span-8 space-y-4">
          {safeModules.length === 0 ? (
            <div className="bg-white border border-dashed border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
              אין נתונים להצגה כרגע
            </div>
          ) : (
            safeModules.map((mod) => {
              const isExpanded = expandedModules[mod.id] ?? (mod.id.startsWith('loaded_block_') ? mod.order >= safeModules.length - 1 : false);
              const isEditing = editingModuleId === mod.id;
              const isCopied = copiedModuleId === mod.id;
              const codeLines = String(mod.code || '').split('\n');

            return (
              <article
                key={mod.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
              >
                <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100">
                  <button
                    type="button"
                    onClick={() => toggleExpand(mod.id)}
                    className="flex items-start gap-3 text-right cursor-pointer group"
                  >
                    <span className="mt-0.5 text-xs font-mono font-semibold text-blue-600 tabular-nums shrink-0">
                      {String(mod.order).padStart(2, '0')}.
                    </span>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
                          {mod.title}
                        </h3>
                        {mod.isEdited && (
                          <span className="text-xs text-amber-700 font-medium">
                            · נערך ידנית
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {mod.subtitle} · שורות {mod.startLine}–{mod.endLine} ({codeLines.length} שורות)
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    {mod.isEdited && (
                      <button
                        type="button"
                        onClick={() => onResetModuleCode(mod.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>שחזר</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (!isExpanded) setExpandedModules((p) => ({ ...p, [mod.id]: true }));
                        setEditingModuleId(isEditing ? null : mod.id);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isEditing
                          ? 'text-blue-700 bg-blue-50 border-blue-200'
                          : 'text-slate-700 bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{isEditing ? 'סיים עריכה' : 'ערוך בלוק'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyBlock(mod)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{isCopied ? 'הועתק' : 'העתק בלוק'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleExpand(mod.id)}
                      aria-label={isExpanded ? 'כווץ בלוק' : 'הרחב בלוק'}
                      className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="bg-[#F8FAFC]">
                    {isEditing ? (
                      <div className="p-4">
                        <textarea
                          dir="ltr"
                          spellCheck={false}
                          value={mod.code}
                          onChange={(e) => onUpdateModuleCode(mod.id, e.target.value)}
                          rows={Math.min(28, Math.max(10, codeLines.length + 2))}
                          className="w-full code-font text-xs leading-relaxed bg-white text-slate-900 border border-blue-300 rounded-lg p-3.5 focus:outline-none focus:ring-2 focus:ring-blue-500/20 studio-scroll"
                        />
                      </div>
                    ) : (
                      <div className="max-h-[420px] overflow-auto studio-scroll" dir="ltr">
                        <table className="w-full border-collapse text-xs font-mono leading-5">
                          <tbody>
                            {codeLines.map((lineText, idx) => (
                              <tr key={idx} className="hover:bg-slate-100/80">
                                <td className="select-none text-right pr-3 pl-3 py-0.5 text-slate-400 border-r border-slate-200 w-12 tabular-nums">
                                  {mod.startLine + idx}
                                </td>
                                <td className="px-4 py-0.5 whitespace-pre text-slate-800">
                                  {lineText || ' '}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
            })
          )}
        </div>

        {/* Add / Edit Tool Builder Sidebar (4 cols) */}
        <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-5 sticky top-6">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Wrench className="w-4 h-4 text-blue-600 shrink-0" />
              <h2 className="text-base font-semibold text-slate-900">
                {editingToolId ? 'עריכת כלי קיים' : 'מחולל כלים דינמי'}
              </h2>
            </div>
            <span className="text-xs text-slate-500 tabular-nums">{safeTools.length} כלים פעילים</span>
          </div>

          <form onSubmit={handleSubmitTool} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                שם הכלי (snake_case באנגלית)
              </label>
              <input
                dir="ltr"
                type="text"
                value={toolName}
                onChange={(e) => setToolName(e.target.value)}
                placeholder="e.g. check_ituran_eta"
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                תיאור הכלי והוראת שימוש למוח של נועה
              </label>
              <textarea
                rows={2}
                value={toolDesc}
                onChange={(e) => setToolDesc(e.target.value)}
                placeholder="למשל: בודק מיקום עדכני של משאית המנוף ומחזיר זמן הגעה משוער..."
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  מעגל הרשאה
                </label>
                <select
                  value={toolCircle}
                  onChange={(e) => setToolCircle(e.target.value as 'customer' | 'owner' | 'both')}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                >
                  <option value="customer">לקוחות (customer)</option>
                  <option value="owner">ראמי בלבד (owner)</option>
                  <option value="both">שניהם (both)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  שיטת תקשורת
                </label>
                <select
                  value={toolGasMethod}
                  onChange={(e) => setToolGasMethod(e.target.value as 'GET' | 'POST' | 'internal')}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                >
                  <option value="GET">GAS doGet (קריאה)</option>
                  <option value="POST">GAS doPost (כתיבה)</option>
                  <option value="internal">לוגיקה פנימית בשרת</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                שם Action ב-GAS / Google Sheets
              </label>
              <input
                dir="ltr"
                type="text"
                value={toolGasAction}
                onChange={(e) => setToolGasAction(e.target.value)}
                placeholder="getIturanPto / getSites / injectOrder"
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
              />
            </div>

            {/* Parameters builder */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700">פרמטרים ({safeToolParams.length})</span>
                <button
                  type="button"
                  onClick={handleAddParam}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>הוסף פרמטר</span>
                </button>
              </div>

              {safeToolParams.map((param, idx) => (
                <div key={idx} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      dir="ltr"
                      type="text"
                      value={param.name}
                      onChange={(e) => handleParamChange(idx, { name: e.target.value })}
                      placeholder="param_name"
                      className="flex-1 px-2 py-1 text-xs font-mono bg-white border border-slate-200 rounded"
                    />
                    <select
                      value={param.type}
                      onChange={(e) =>
                        handleParamChange(idx, { type: e.target.value as 'string' | 'integer' | 'boolean' })
                      }
                      className="px-2 py-1 text-xs bg-white border border-slate-200 rounded"
                    >
                      <option value="string">string</option>
                      <option value="integer">integer</option>
                      <option value="boolean">boolean</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleRemoveParam(idx)}
                      className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                      aria-label="מחק פרמטר"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={param.description}
                      onChange={(e) => handleParamChange(idx, { description: e.target.value })}
                      placeholder="תיאור הפרמטר..."
                      className="flex-1 px-2 py-1 text-xs bg-white border border-slate-200 rounded"
                    />
                    <label className="inline-flex items-center gap-1 text-xs text-slate-600 shrink-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={param.required}
                        onChange={(e) => handleParamChange(idx, { required: e.target.checked })}
                      />
                      <span>חובה</span>
                    </label>
                  </div>
                </div>
              ))}
            </div>

            {toolFormMsg && (
              <p className="text-xs text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
                {toolFormMsg}
              </p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors cursor-pointer"
              >
                <Code2 className="w-4 h-4" />
                <span>{editingToolId ? 'עדכן כלי בקוד השרת' : 'שמור והוסף כלי לקוד'}</span>
              </button>
              {editingToolId && (
                <button
                  type="button"
                  onClick={resetToolForm}
                  className="px-3 py-2 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  ביטול
                </button>
              )}
            </div>
          </form>

          {/* Active Tools List */}
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <h3 className="text-xs font-semibold text-slate-700">כלים רשומים ב-BRAIN_TOOLS</h3>
            <div className="max-h-64 overflow-y-auto studio-scroll divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {safeTools.length === 0 ? (
                <div className="p-5 text-center text-xs text-slate-500">
                  אין נתונים להצגה כרגע
                </div>
              ) : (
                safeTools.map((tool) => (
                  <div
                    key={tool.id}
                    className="px-3 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-semibold text-slate-900 truncate" dir="ltr">
                          {tool.name}
                        </span>
                        <span className="text-xs text-slate-500">
                          · {tool.gasMethod} ({tool.gasAction})
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 truncate mt-0.5">{tool.description}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleEditToolLoad(tool)}
                        className="p-1.5 text-slate-500 hover:text-blue-600 rounded hover:bg-blue-50 cursor-pointer"
                        aria-label={`ערוך ${tool.name}`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {!tool.isCore && (
                        <button
                          type="button"
                          onClick={() => onDeleteTool(tool.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 cursor-pointer"
                          aria-label={`מחק ${tool.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
