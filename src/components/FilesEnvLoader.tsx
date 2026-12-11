import React, { useState } from 'react';
import { isApiAvailable } from '../services/clientTransport';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileCode2,
  FileText,
  Upload,
  Settings2,
} from 'lucide-react';
import { FileDiagnosticReport, ParsedEnvConfig } from '../types/studio';

interface FilesEnvLoaderProps {
  env: ParsedEnvConfig;
  reports: FileDiagnosticReport[];
  secretsConfigured: {
    gasToken: boolean;
    hubToken: boolean;
    workerToken: boolean;
    anthropicKey: boolean;
    whatsappToken: boolean;
    geminiKeysCount: number;
  };
  onProcessFileContent: (fileName: string, content: string) => FileDiagnosticReport;
  onUpdateEnvField: (patch: Partial<ParsedEnvConfig>) => void;
  onNavigateToCanvas: () => void;
}

export const FilesEnvLoader: React.FC<FilesEnvLoaderProps> = ({
  env,
  reports,
  secretsConfigured,
  onProcessFileContent,
  onUpdateEnvField,
  onNavigateToCanvas,
}) => {
  const [pasteFileName, setPasteFileName] = useState<string>('noa_server_2.mjs');
  const [pasteContent, setPasteContent] = useState<string>('');
  const [isDragging, setIsDragging] = useState(false);
  const [lastSyncedMsg, setLastSyncedMsg] = useState<string | null>(null);
  const safeReports = Array.isArray(reports) ? reports : [];

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    let processedCount = 0;

    for (const file of Array.from(files)) {
      const content = await file.text();
      onProcessFileContent(file.name, content);
      processedCount += 1;
    }

    setLastSyncedMsg(`סונכרנו ${processedCount} קבצים בהצלחה אל הקנבס והמדדים.`);
  };

  const handlePasteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteContent.trim()) return;
    const report = onProcessFileContent(pasteFileName, pasteContent);
    setLastSyncedMsg(
      `הקובץ ${report.fileName} נותח (${report.linesCount} שורות) והוטמע בקוד השרת המאוחד.`
    );
    setPasteContent('');
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left/Main 7 cols: File Upload + Paste Synchronizer */}
        <div className="xl:col-span-7 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  העלאה וסנכרון קבצי שרת (noa_server_2.mjs, gas_connector.mjs, .env)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  המערכת מאתרת קטיעות קוד, משדרגת קריאות GAS ל-GET, ומזהה כפילויות מפתחות אוטומטית.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href="/skills/noa-gas-architect/SKILL.md"
                  download="noa-gas-architect-SKILL.md"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-blue-600" />
                  <span>הורד קובץ Skill (.md)</span>
                </a>
                {isApiAvailable() ? (
                  <a
                    href="/api/env-clean-download"
                    download=".env"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>הורד .env נקי מכפילויות</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      const rawKeys = Array.isArray(env.geminiKeys) ? env.geminiKeys : [];
                      const uniqueKeys = Array.from(new Set(rawKeys.map((k) => String(k || '').trim()).filter(Boolean)));
                      const lines = [
                        '# Noa AI Server .env — נוצר מהדפדפן',
                        `BRIDGE_PORT=${env.bridgePort || '3001'}`,
                        `GAS_EXEC_URL=${env.gasExecUrl}`,
                        `HUB_URL=${env.hubUrl}`,
                        `APPS_SCRIPT_URL=${env.workerProxyUrl}`,
                        `FIREBASE_RTDB_URL=${env.firebaseRtdbUrl}`,
                        `UNIFIED_SPREADSHEET_ID=${env.unifiedSpreadsheetId}`,
                        `DISPATCH_GROUP_ID=${env.dispatchGroupId}`,
                        `OWNER_PHONE=${env.ownerPhone}`,
                        `RAMI_PHONES=${env.ramiPhones}`,
                        `HAREL_PHONES=${env.harelPhones}`,
                        `CHAMELEON_PHONES=${env.chameleonPhones}`,
                        `AGENT_HOURS=${env.agentHours}`,
                        `GEMINI_API_KEY=${uniqueKeys.join(',')}`,
                      ].join('\n');
                      const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = '.env';
                      document.body.appendChild(a);
                      a.click();
                      document.body.removeChild(a);
                      URL.revokeObjectURL(url);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>הורד .env נקי מכפילויות</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onNavigateToCanvas}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>עבור לקנבס הקוד</span>
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <label
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                handleFilesSelected(e.dataTransfer.files);
              }}
              className={`block border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${
                isDragging
                  ? 'border-blue-500 bg-blue-50'
                  : 'border-slate-300 bg-slate-50 hover:bg-slate-100/70'
              }`}
            >
              <input
                type="file"
                multiple
                accept=".mjs,.js,.ts,.md,.txt,.env,.json"
                onChange={(e) => handleFilesSelected(e.target.files)}
                className="hidden"
              />
              <Upload className="w-7 h-7 text-blue-600 mx-auto mb-2.5" />
              <div className="text-sm font-semibold text-slate-900">
                גרור לכאן קבצי שרת או לחץ לבחירה מהמחשב
              </div>
              <p className="text-xs text-slate-500 mt-1">
                נתמכים: noa_server_2.mjs, gas_connector.mjs, check_gas.mjs, .env, prompt_v71.md
              </p>
            </label>

            <form onSubmit={handlePasteSubmit} className="space-y-3 pt-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700">
                  או הדבק תוכן קובץ ישירות לסנכרון:
                </label>
                <select
                  value={pasteFileName}
                  onChange={(e) => setPasteFileName(e.target.value)}
                  className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                >
                  <option value="noa_server_2.mjs">noa_server_2.mjs (קובץ שרת ראשי)</option>
                  <option value="gas_connector.mjs">gas_connector.mjs (מחבר GAS)</option>
                  <option value="check_gas.mjs">check_gas.mjs (בדיקת GAS)</option>
                  <option value=".env">.env (מפתחות וכתובות)</option>
                  <option value="prompt_v71.md">prompt_v71.md (חוקת המערכת)</option>
                </select>
              </div>

              <textarea
                dir="ltr"
                rows={7}
                value={pasteContent}
                onChange={(e) => setPasteContent(e.target.value)}
                placeholder="// הדבק כאן את תוכן הקובץ המלא או החלקי (לדוגמה: GEMINI_API_KEYS=..., GAS_EXEC_URL=...)"
                className="w-full code-font text-xs bg-slate-50 text-slate-900 border border-slate-200 rounded-lg p-3 focus:outline-none focus:bg-white focus:border-blue-500 studio-scroll"
              />

              <div className="flex items-center justify-between gap-3">
                <div className="text-xs text-emerald-700 font-medium">
                  {lastSyncedMsg || ''}
                </div>
                <button
                  type="submit"
                  disabled={!pasteContent.trim()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileCode2 className="w-4 h-4" />
                  <span>נתח וסנכרן לקוד השרת</span>
                </button>
              </div>
            </form>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-3">
              דוח אבחון והשלמות שבוצעו ({safeReports.length} קבצים מסונכרנים)
            </h3>

            <div className="space-y-3">
              {safeReports.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-lg">
                  אין נתונים להצגה כרגע
                </div>
              ) : (
                safeReports.map((rep, idx) => {
                  const issues = Array.isArray(rep.detectedIssues) ? rep.detectedIssues : [];
                  const fixes = Array.isArray(rep.appliedFixes) ? rep.appliedFixes : [];
                  return (
                    <div
                      key={`${rep.fileName}-${idx}`}
                      className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-semibold text-slate-900">
                          <FileText className="w-4 h-4 text-blue-600" />
                          <span dir="ltr">{rep.fileName}</span>
                        </div>
                        <span className="text-slate-500 tabular-nums">
                          {rep.linesCount} שורות · {rep.timestamp}
                        </span>
                      </div>

                      {issues.length > 0 && (
                        <div className="space-y-1">
                          {issues.map((issue, iIdx) => (
                            <div key={iIdx} className="flex items-start gap-1.5 text-amber-800">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                              <span>{issue}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {fixes.length > 0 && (
                        <div className="space-y-1">
                          {fixes.map((fix, fIdx) => (
                            <div key={fIdx} className="flex items-start gap-1.5 text-emerald-800">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-600" />
                              <span>{fix}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>

        {/* Right 5 cols: Live .env & Script Properties Editor */}
        <aside className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Settings2 className="w-4 h-4 text-blue-600" />
              <h2 className="text-base font-semibold text-slate-900">
                הגדרות סביבה וחיבורי GAS (.env)
              </h2>
            </div>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1.5">
            <div className="font-semibold text-slate-800">סטטוס טוקנים מאובטחים בצד השרת:</div>
            <div className="flex flex-wrap gap-2 text-slate-600">
              <span>GAS/WA_TOKEN: {secretsConfigured.gasToken ? 'נטען' : 'חסר'}</span>
              <span>·</span>
              <span>HUB_TOKEN: {secretsConfigured.hubToken ? 'נטען' : 'חסר'}</span>
              <span>·</span>
              <span>WORKER_TOKEN: {secretsConfigured.workerToken ? 'נטען' : 'חסר'}</span>
              <span>·</span>
              <span>ANTHROPIC: {secretsConfigured.anthropicKey ? 'נטען' : 'חסר'}</span>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">GAS_EXEC_URL (/exec ראשי)</label>
              <input
                dir="ltr"
                type="text"
                value={env.gasExecUrl}
                onChange={(e) => onUpdateEnvField({ gasExecUrl: e.target.value })}
                className="w-full px-3 py-2 font-mono text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">HUB_URL (צינור סקריפט משני)</label>
              <input
                dir="ltr"
                type="text"
                value={env.hubUrl}
                onChange={(e) => onUpdateEnvField({ hubUrl: e.target.value })}
                className="w-full px-3 py-2 font-mono text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">BRIDGE_PORT</label>
                <input
                  dir="ltr"
                  type="text"
                  value={env.bridgePort}
                  onChange={(e) => onUpdateEnvField({ bridgePort: e.target.value })}
                  className="w-full px-3 py-2 font-mono text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">AGENT_HOURS</label>
                <input
                  dir="ltr"
                  type="text"
                  value={env.agentHours}
                  onChange={(e) => onUpdateEnvField({ agentHours: e.target.value })}
                  className="w-full px-3 py-2 font-mono text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">DISPATCH_GROUP_ID (שקט בקבוצה)</label>
              <input
                dir="ltr"
                type="text"
                value={env.dispatchGroupId}
                onChange={(e) => onUpdateEnvField({ dispatchGroupId: e.target.value })}
                className="w-full px-3 py-2 font-mono text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">HAREL_PHONES (חסימת מענה אוטומטי)</label>
              <input
                dir="ltr"
                type="text"
                value={env.harelPhones}
                onChange={(e) => onUpdateEnvField({ harelPhones: e.target.value })}
                className="w-full px-3 py-2 font-mono text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">RAMI_PHONES (מפקד ומנהל תפעול)</label>
              <input
                dir="ltr"
                type="text"
                value={env.ramiPhones}
                onChange={(e) => onUpdateEnvField({ ramiPhones: e.target.value })}
                className="w-full px-3 py-2 font-mono text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">MOM_PHONES (קשר אישי אמא)</label>
              <input
                dir="ltr"
                type="text"
                value={env.momPhones}
                onChange={(e) => onUpdateEnvField({ momPhones: e.target.value })}
                className="w-full px-3 py-2 font-mono text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">UNIFIED_SPREADSHEET_ID</label>
              <input
                dir="ltr"
                type="text"
                value={env.unifiedSpreadsheetId}
                onChange={(e) => onUpdateEnvField({ unifiedSpreadsheetId: e.target.value })}
                className="w-full px-3 py-2 font-mono text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
              />
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
