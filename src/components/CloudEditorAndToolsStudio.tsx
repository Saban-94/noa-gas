import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  Code2,
  FileText,
  History,
  Lock,
  Plus,
  RotateCcw,
  Shield,
  Sliders,
  Trash2,
  Wrench,
  Zap,
} from 'lucide-react';
import type {
  AutoRepairResult,
  BehaviorRuleDef,
  CloudConfigVersion,
  CodeModuleBlock,
  FirebaseSyncStatus,
  OperatorProfile,
  ParallelInterventionRule,
  ServerToolDef,
  SyntaxValidationResult,
} from '../types/studio';
import { ServerCodeCanvas } from './ServerCodeCanvas';
import { DynamicToolsStudio, type LiveToolTestResult } from './DynamicToolsStudio';

interface CloudEditorAndToolsStudioProps {
  tools: ServerToolDef[];
  behaviorRules: BehaviorRuleDef[];
  systemPrompt: string;
  hotReloadEnabled: boolean;
  noaAutoReplyEnabled: boolean;
  defaultParallelRule: ParallelInterventionRule;
  versions: CloudConfigVersion[];
  syncStatus: FirebaseSyncStatus;
  operator: OperatorProfile;
  onChangeBehaviorRules: (rules: BehaviorRuleDef[]) => void;
  onChangeSystemPrompt: (prompt: string) => void;
  onChangeHotReload: (enabled: boolean) => void;
  onChangeNoaAutoReply: (enabled: boolean) => void;
  onChangeDefaultParallelRule: (rule: ParallelInterventionRule) => void;
  onSaveToCloud: (diffSummary: string) => Promise<{ ok: boolean; error?: string; hotReloadRevision?: number }>;
  onRollbackVersion: (versionId: string) => Promise<{ ok: boolean; error?: string }>;
  // Embedded ServerCodeCanvas props (100% compatibility with existing server code generator & Auto-Repair)
  modules: CodeModuleBlock[];
  fullCode: string;
  validation: SyntaxValidationResult;
  autoRepair: AutoRepairResult;
  loadedFileName: string | null;
  nodeVerifyState: {
    status: 'idle' | 'checking' | 'valid' | 'invalid';
    errors: Array<{ line: number; column: number; text: string }>;
  };
  onCopyFull: () => Promise<void>;
  onRepairAndCopyAll: () => Promise<void>;
  onDownloadFull: () => void;
  onVerifyWithNode: () => Promise<void>;
  onLoadRawServerCode: (fileName: string, rawCode: string) => void;
  onLoadAttachedServerFile: () => Promise<void>;
  onResetToStudioTemplate: () => void;
  onUpdateModuleCode: (id: string, code: string) => void;
  onResetModuleCode: (id: string) => void;
  onSaveTool: (tool: ServerToolDef) => void;
  onDeleteTool: (id: string) => void;
  onTestTool: (
    tool: ServerToolDef,
    args: Record<string, unknown>
  ) => Promise<LiveToolTestResult>;
}

type StudioSubView = 'dynamic_tools' | 'cloud_editor' | 'versions' | 'server_code';

export const CloudEditorAndToolsStudio: React.FC<CloudEditorAndToolsStudioProps> = ({
  tools,
  behaviorRules,
  systemPrompt,
  hotReloadEnabled,
  noaAutoReplyEnabled,
  defaultParallelRule,
  versions,
  syncStatus,
  operator,
  onChangeBehaviorRules,
  onChangeSystemPrompt,
  onChangeHotReload,
  onChangeNoaAutoReply,
  onChangeDefaultParallelRule,
  onSaveToCloud,
  onRollbackVersion,
  modules,
  fullCode,
  validation,
  autoRepair,
  loadedFileName,
  nodeVerifyState,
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
  onTestTool,
}) => {
  const [subView, setSubView] = useState<StudioSubView>('dynamic_tools');
  const [diffSummary, setDiffSummary] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [liveAutoSync, setLiveAutoSync] = useState(false);
  const [cloudBanner, setCloudBanner] = useState<{ ok: boolean; text: string } | null>(null);

  const [newRuleTitle, setNewRuleTitle] = useState('');
  const [newRuleInstruction, setNewRuleInstruction] = useState('');
  const [newRuleCategory, setNewRuleCategory] = useState<BehaviorRuleDef['category']>('logistics');

  const safeTools = Array.isArray(tools) ? tools : [];
  const safeBehaviorRules = Array.isArray(behaviorRules) ? behaviorRules : [];
  const safeVersions = Array.isArray(versions) ? versions : [];

  const lastAutoSyncSignatureRef = useRef<string>('');
  const onSaveRef = useRef(onSaveToCloud);
  onSaveRef.current = onSaveToCloud;

  useEffect(() => {
    const signature = JSON.stringify({
      toolsCount: safeTools.length,
      toolsNames: safeTools.map((t) => t.name),
      behaviorRules: safeBehaviorRules,
      systemPrompt,
      hotReloadEnabled,
      noaAutoReplyEnabled,
      defaultParallelRule,
    });
    if (!liveAutoSync || !operator.canEditCloud) {
      lastAutoSyncSignatureRef.current = signature;
      return;
    }
    if (signature === lastAutoSyncSignatureRef.current) return;

    const timer = setTimeout(async () => {
      lastAutoSyncSignatureRef.current = signature;
      const res = await onSaveRef.current('סנכרון חי אוטומטי אונליין (Live Edit)');
      if (res.ok) {
        setCloudBanner({
          ok: true,
          text: `סונכרן אונליין בזמן אמת (Hot Reload #${res.hotReloadRevision || syncStatus.hotReloadRevision})`,
        });
      }
    }, 900);
    return () => clearTimeout(timer);
  }, [
    liveAutoSync,
    operator.canEditCloud,
    tools,
    behaviorRules,
    systemPrompt,
    hotReloadEnabled,
    noaAutoReplyEnabled,
    defaultParallelRule,
    syncStatus.hotReloadRevision,
  ]);

  const handlePublishCloud = async () => {
    setIsSaving(true);
    setCloudBanner(null);
    const summary =
      diffSummary.trim() ||
      `עדכון כללים (${safeBehaviorRules.filter((r) => r.enabled).length}) ופרומפט v7.1 (${safeTools.length} כלים)`;
    const res = await onSaveToCloud(summary);
    if (res.ok) {
      setDiffSummary('');
      setCloudBanner({
        ok: true,
        text: `נשמר בענן ובוצע Hot Reload (#${res.hotReloadRevision || syncStatus.hotReloadRevision}) בהצלחה!`,
      });
    } else {
      setCloudBanner({
        ok: false,
        text: res.error || 'שמירה בענן נכשלה',
      });
    }
    setIsSaving(false);
  };

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRuleTitle.trim() || !newRuleInstruction.trim() || !operator.canEditCloud) return;
    const created: BehaviorRuleDef = {
      id: `rule-${Date.now()}`,
      title: newRuleTitle.trim(),
      instruction: newRuleInstruction.trim(),
      category: newRuleCategory,
      enabled: true,
    };
    onChangeBehaviorRules([...safeBehaviorRules, created]);
    setNewRuleTitle('');
    setNewRuleInstruction('');
  };

  return (
    <div className="space-y-6">
      {/* Top Cloud Control & Hot Reload Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <CloudUpload className="w-4 h-4 text-blue-600 shrink-0" />
              <h2 className="text-base font-semibold text-slate-900">
                עורך הענן, סנכרון Hot Reload וגרסאות (noa_central_brain)
              </h2>
            </div>
            <p className="text-xs text-slate-500 tabular-nums">
              גרסה פעילה: Hot Reload #{syncStatus.hotReloadRevision} · כלים פעילים: {safeTools.length} · כללי התנהגות: {safeBehaviorRules.filter((r) => r.enabled).length}/{safeBehaviorRules.length}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSubView('dynamic_tools')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subView === 'dynamic_tools'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>עורך כלים דינמי ושרת ({safeTools.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setSubView('cloud_editor')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subView === 'cloud_editor'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>עורך ענן, כללים ופרומפט</span>
            </button>

            <button
              type="button"
              onClick={() => setSubView('versions')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subView === 'versions'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>היסטוריית גרסאות ושחזור ({safeVersions.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setSubView('server_code')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subView === 'server_code'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>קוד שרת מלא (noa_server_2.mjs)</span>
            </button>
          </div>
        </div>

        {/* Publish & Hot Reload Bar */}
        <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={diffSummary}
            onChange={(e) => setDiffSummary(e.target.value)}
            placeholder="תיאור השינוי לגרסה החדשה (למשל: הוספת כלי בדיקת פקדון או עדכון פרומפט v7.1)..."
            disabled={!operator.canEditCloud}
            className="flex-1 min-w-[220px] px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500 disabled:opacity-60"
          />

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={noaAutoReplyEnabled}
              onChange={(e) => onChangeNoaAutoReply(e.target.checked)}
              disabled={!operator.canEditCloud}
              className="rounded border-slate-300 text-emerald-600"
            />
            <span>מענה אוטומטי נועה פעיל</span>
          </label>

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={hotReloadEnabled}
              onChange={(e) => onChangeHotReload(e.target.checked)}
              disabled={!operator.canEditCloud}
              className="rounded border-slate-300 text-blue-600"
            />
            <span>Hot Reload אוטומטי</span>
          </label>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-blue-800 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={liveAutoSync}
              onChange={(e) => setLiveAutoSync(e.target.checked)}
              disabled={!operator.canEditCloud}
              className="rounded border-slate-300 text-blue-600"
            />
            <span>עריכה אונליין חיה (Auto-Push)</span>
          </label>

          <button
            type="button"
            onClick={handlePublishCloud}
            disabled={isSaving || !operator.canEditCloud}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {operator.canEditCloud ? <Zap className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            <span>{isSaving ? 'שומר בענן...' : 'שמור בענן והפעל Hot Reload'}</span>
          </button>
        </div>

        {cloudBanner && (
          <div
            className={`px-3.5 py-2.5 rounded-lg text-xs border ${
              cloudBanner.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            {cloudBanner.text}
          </div>
        )}
      </section>

      {/* Sub-view 0: Dynamic Tools & Server UI/UX */}
      {subView === 'dynamic_tools' && (
        <DynamicToolsStudio
          tools={tools}
          operator={operator}
          loadedFileName={loadedFileName}
          validation={validation}
          onSaveTool={onSaveTool}
          onDeleteTool={onDeleteTool}
          onLoadAttachedServerFile={onLoadAttachedServerFile}
          onDownloadFull={onDownloadFull}
          onOpenServerCode={() => setSubView('server_code')}
          onSaveToCloud={async (summary) => {
            const res = await onSaveToCloud(summary);
            if (res.ok) {
              setCloudBanner({
                ok: true,
                text: `נשמר בענן ובוצע Hot Reload (#${res.hotReloadRevision || syncStatus.hotReloadRevision}) בהצלחה!`,
              });
            }
            return res.ok;
          }}
          onTestTool={onTestTool}
        />
      )}

      {/* Sub-view 1: Cloud Editor (Behavior Rules + Prompt v7.1 + Parallel Default + Tools Summary) */}
      {subView === 'cloud_editor' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: Behavior Rules */}
          <section className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-blue-600" />
                <h3 className="text-sm font-semibold text-slate-900">
                  כללי התנהגות והגנות של נועה AI
                </h3>
              </div>
              <select
                value={defaultParallelRule}
                onChange={(e) => onChangeDefaultParallelRule(e.target.value as ParallelInterventionRule)}
                disabled={!operator.canEditCloud}
                className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700"
              >
                <option value="silent_when_rami_writes">ברירת מחדל במקבילית: שקטה כשראמי כותב</option>
                <option value="assist_on_request">ברירת מחדל במקבילית: מתערבת לבקשה בלבד</option>
                <option value="fill_tools_only">ברירת מחדל במקבילית: ממלאת כלים בלבד</option>
              </select>
            </div>

            <div className="space-y-2.5">
              {safeBehaviorRules.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-lg">
                  אין נתונים להצגה כרגע
                </div>
              ) : (
                safeBehaviorRules.map((rule) => (
                  <div
                    key={rule.id}
                    className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={rule.enabled}
                          disabled={Boolean(rule.locked) || !operator.canEditCloud}
                          onChange={(e) =>
                            onChangeBehaviorRules(
                              safeBehaviorRules.map((r) =>
                                r.id === rule.id ? { ...r, enabled: e.target.checked } : r
                              )
                            )
                          }
                          className="rounded border-slate-300 text-blue-600"
                        />
                        <span>{rule.title}</span>
                        {rule.locked && (
                          <span className="text-[10px] text-emerald-700 font-medium">
                            (נעול חוקתית)
                          </span>
                        )}
                      </label>

                      {!rule.locked && operator.canEditCloud && (
                        <button
                          type="button"
                          onClick={() =>
                            onChangeBehaviorRules(safeBehaviorRules.filter((r) => r.id !== rule.id))
                          }
                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          title="מחק כלל"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <input
                      type="text"
                      value={rule.instruction}
                      disabled={Boolean(rule.locked) || !operator.canEditCloud}
                      onChange={(e) =>
                        onChangeBehaviorRules(
                          safeBehaviorRules.map((r) =>
                            r.id === rule.id ? { ...r, instruction: e.target.value } : r
                          )
                        )
                      }
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded text-slate-700 focus:outline-none focus:border-blue-500 disabled:bg-slate-100"
                    />
                  </div>
                ))
              )}
            </div>

            {operator.canEditCloud && (
              <form onSubmit={handleAddRule} className="pt-3 border-t border-slate-100 space-y-2.5">
                <div className="text-xs font-semibold text-slate-800">הוסף כלל התנהגות חדש</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={newRuleTitle}
                    onChange={(e) => setNewRuleTitle(e.target.value)}
                    placeholder="כותרת הכלל..."
                    className="sm:col-span-2 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
                  />
                  <select
                    value={newRuleCategory}
                    onChange={(e) => setNewRuleCategory(e.target.value as BehaviorRuleDef['category'])}
                    className="px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="logistics">לוגיסטיקה</option>
                    <option value="dispatch">סידור</option>
                    <option value="tone">סגנון דיבור</option>
                    <option value="guardrail">הגנה</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newRuleInstruction}
                    onChange={(e) => setNewRuleInstruction(e.target.value)}
                    placeholder="הנחיה מדויקת למוח נועה..."
                    className="flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>הוסף כלל</span>
                  </button>
                </div>
              </form>
            )}
          </section>

          {/* Right: prompt_v71.md Live Cloud Editor */}
          <section className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-600" />
                <h3 className="text-sm font-semibold text-slate-900">
                  עורך פרומפט ראשי (prompt_v71.md) — סנכרון חי
                </h3>
              </div>
              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                {systemPrompt.split('\n').length} שורות
              </span>
            </div>

            <textarea
              value={systemPrompt}
              onChange={(e) => onChangeSystemPrompt(e.target.value)}
              disabled={!operator.canEditCloud}
              rows={19}
              className="w-full p-3.5 text-xs leading-relaxed bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500 disabled:opacity-70"
            />

            <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
              <span>
                שינויים בפרומפט ובכלים נכנסים מיד לסימולטור ולנתיב <code dir="ltr">/api/hot-reload</code> לשרת המקומי.
              </span>
              <button
                type="button"
                onClick={() => setSubView('server_code')}
                className="text-blue-700 font-semibold hover:underline shrink-0 cursor-pointer"
              >
                פתח עורך כלים וקוד שרת ←
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Sub-view 2: Version History & 1-Click Rollback */}
      {subView === 'versions' && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-semibold text-slate-900">
                היסטוריית גרסאות ענן (cloudConfig/versions) ושחזור מהיר
              </h3>
            </div>
            <span className="text-xs text-slate-500 tabular-nums">{safeVersions.length} גרסאות שמורות</span>
          </div>

          <div className="space-y-3">
            {safeVersions.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-lg">
                אין נתונים להצגה כרגע
              </div>
            ) : (
              safeVersions.map((ver, idx) => {
                const isCurrent = idx === 0;
                const verTools = Array.isArray(ver.tools) ? ver.tools : [];
                const verRules = Array.isArray(ver.behaviorRules) ? ver.behaviorRules : [];
                return (
                  <div
                    key={ver.versionId}
                    className={`p-4 rounded-xl border flex flex-col md:flex-row md:items-center md:justify-between gap-4 ${
                      isCurrent
                        ? 'bg-emerald-50/50 border-emerald-200'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-slate-900">v{ver.versionNumber}</span>
                        {isCurrent && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>גרסה פעילה כרגע</span>
                          </span>
                        )}
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span className="text-slate-600 font-medium">{ver.authorName}</span>
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span className="font-mono text-slate-500 tabular-nums" dir="ltr">
                          {new Date(ver.updatedAt).toLocaleString('he-IL')}
                        </span>
                      </div>
                      <div className="text-xs text-slate-800 font-medium">{ver.diffSummary}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        כלים: {verTools.length} · כללים פעילים:{' '}
                        {verRules.filter((r) => r.enabled).length}/{verRules.length}
                      </div>
                    </div>

                    {!isCurrent && (
                      <button
                        type="button"
                        disabled={!operator.canRollback}
                        onClick={() => onRollbackVersion(ver.versionId)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-blue-600" />
                        <span>שחזר לגרסה זו (Rollback)</span>
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* Sub-view 3: Existing Full ServerCodeCanvas + Auto-Repair */}
      {subView === 'server_code' && (
        <ServerCodeCanvas
          modules={modules}
          fullCode={fullCode}
          validation={validation}
          autoRepair={autoRepair}
          loadedFileName={loadedFileName}
          nodeVerifyState={nodeVerifyState}
          tools={tools}
          onCopyFull={onCopyFull}
          onRepairAndCopyAll={onRepairAndCopyAll}
          onDownloadFull={onDownloadFull}
          onVerifyWithNode={onVerifyWithNode}
          onLoadRawServerCode={onLoadRawServerCode}
          onLoadAttachedServerFile={onLoadAttachedServerFile}
          onResetToStudioTemplate={onResetToStudioTemplate}
          onUpdateModuleCode={onUpdateModuleCode}
          onResetModuleCode={onResetModuleCode}
          onSaveTool={onSaveTool}
          onDeleteTool={onDeleteTool}
        />
      )}
    </div>
  );
};
