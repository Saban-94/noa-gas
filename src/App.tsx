import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Calendar,
  Check,
  CloudCog,
  Copy,
  Download,
  FolderSync,
  LayoutTemplate,
  MessageSquare,
  Radio,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import {
  DEFAULT_ENV_CONFIG,
  DEFAULT_PROMPT_V71,
  INITIAL_BEHAVIOR_RULES,
  INITIAL_CATALOG,
  INITIAL_GAS_ACTIONS,
  INITIAL_TOOLS,
  INITIAL_TRUCKS,
  OPERATOR_PROFILES,
} from './data/initialServerData';
import type {
  AutoRepairResult,
  BehaviorRuleDef,
  CatalogProduct,
  CodeModuleBlock,
  FileDiagnosticReport,
  GasActionStatus,
  GeminiKeyMetric,
  IturanTruck,
  LiveConnectionEndpoint,
  MenuDesignConfig,
  OperatorRole,
  ParallelInterventionRule,
  ParsedEnvConfig,
  ServerToolDef,
  StudioTab,
} from './types/studio';
import {
  assembleFullServerCode,
  buildServerModules,
  splitLoadedCodeIntoModules,
} from './utils/serverCodeBuilder';
import { autoRepairServerCode } from './utils/autoRepairEngine';
import { validateJavaScriptSyntax } from './utils/syntaxValidator';
import { analyzeUploadedFile } from './utils/fileAnalyzer';
import { useFirebaseRealtimeLayer } from './services/firebaseRealtimeLayer';
import {
  normalizePhoneKey,
  useWorkspaceLiveSync,
} from './services/firestoreWorkspaceSync';
import {
  ensureApiAvailability,
  isApiAvailable,
  probeGasDirect,
  runDirectBrowserEndpointSweep,
  safeJsonFetch,
} from './services/clientTransport';
import {
  WhatsAppLiveCanvas,
  type FocusedChatJumpRequest,
} from './components/WhatsAppLiveCanvas';
import { RamiCalendarAndOpsPanel } from './components/RamiCalendarAndOpsPanel';
import { NoaDesignAndServerTab } from './components/NoaDesignAndServerTab';
import { GoogleAuthBanner } from './components/GoogleAuthBanner';
import { MenuDesignerCanvas } from './components/MenuDesignerCanvas';
import { CloudEditorAndToolsStudio } from './components/CloudEditorAndToolsStudio';
import type { LiveToolTestResult } from './components/DynamicToolsStudio';
import { AdminCommandDashboard } from './components/AdminCommandDashboard';
import { FilesEnvLoader } from './components/FilesEnvLoader';
import {
  mediaAssetToProductCard,
  STUDIO_MEDIA_ITEMS,
  type StudioMediaAsset,
} from './utils/mediaStudio';
import { DEFAULT_MENU_DESIGN } from './utils/menuDesigner';
import {
  extractToolsFromServerCode,
  patchToolsIntoServerCode,
} from './utils/serverToolPatcher';
import { normalizeMenuDesign, normalizeServerTools } from './utils/safeArrays';

const STORAGE_KEY = 'noa_studio_architect_state_v2';
const MENU_DESIGN_STORAGE_KEY = 'noa_studio_menu_design_v1';

const INITIAL_REPORTS: FileDiagnosticReport[] = [
  {
    fileName: '.env (סונכרן מלא מהשרת)',
    fileType: 'env',
    linesCount: 36,
    detectedIssues: [
      'נמצא מפתח Gemini כפול במשתנה GEMINI_API_KEY (מפתח #2 ומפתח #3 זהים)',
      'GAS_TOKEN הוגדר תחת השם WA_TOKEN בלבד — סונכרן אוטומטית ב-callSabanBackend',
      'CHAMELEON_PHONES היה ריק — הופעל גיבוי אוטומטי ל-OWNER_PHONE (972508861080)',
    ],
    appliedFixes: [
      'חוברו כתובות GAS_EXEC_URL, HUB_URL, APPS_SCRIPT_URL ו-FIREBASE_RTDB_URL',
      'עודכן מזהה הגיליון המאוחד (UNIFIED_SPREADSHEET_ID) והוספו MOM_PHONES ו-AGENT_HOURS',
    ],
    extractedToolsCount: 0,
    extractedKeysCount: 3,
    duplicateKeysDetected: 1,
    timestamp: 'סונכרן מהשרת',
  },
  {
    fileName: 'noa_server_2_988b76d9.mjs',
    fileType: 'server',
    linesCount: 800,
    detectedIssues: [
      'פונקציית handleRamiControlCommand נקטעה בשורה 800 ללא סגירה',
      'חסרה סגירת נתיבי Express ו-app.listen בסוף הקובץ',
      'חסר אתחול whatsapp-web.js (clientNoa) ונתב הודעות נכנסות',
    ],
    appliedFixes: [
      'שוחזרה ונסגרה handleRamiControlCommand עם מענה גיבוי מלא',
      'הוטמע סנכרון Firebase RTDB + Hot Reload + בקרת השתלטות לכל צ׳אט',
      'הושלמו נתיבי Express ו-app.listen ואתחול clientNoa עם הגנות הראל וקבוצות',
    ],
    extractedToolsCount: 10,
    extractedKeysCount: 0,
    duplicateKeysDetected: 0,
    timestamp: 'סונכרן בפתיחה',
  },
  {
    fileName: 'gas_connector_426e6d2e.mjs',
    fileType: 'gas_connector',
    linesCount: 211,
    detectedIssues: [],
    appliedFixes: [
      'אוחדו 20+ פעולות GET_CAPABLE_ACTIONS עם תמיכה ב-WA_TOKEN וגיבוי Worker',
    ],
    extractedToolsCount: 0,
    extractedKeysCount: 0,
    duplicateKeysDetected: 0,
    timestamp: 'סונכרן בפתיחה',
  },
];

function maskApiKey(key: string): string {
  const clean = key.trim();
  if (clean.length <= 10) return '••••••';
  return `${clean.slice(0, 6)}••••••${clean.slice(-4)}`;
}

export function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>('whatsapp');
  const [operatorRole, setOperatorRole] = useState<OperatorRole>('rami');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

  const operator = OPERATOR_PROFILES[operatorRole];

  const [env, setEnv] = useState<ParsedEnvConfig>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.env) return { ...DEFAULT_ENV_CONFIG, ...parsed.env };
      }
    } catch {}
    return DEFAULT_ENV_CONFIG;
  });

  const realtime = useFirebaseRealtimeLayer(operator, soundEnabled, env.firebaseRtdbUrl);
  const workspaceSync = useWorkspaceLiveSync(operator.phone);
  const [focusedChatRequest, setFocusedChatRequest] = useState<FocusedChatJumpRequest | null>(null);

  const handleJumpToChatFromCalendar = useCallback(
    (req: Omit<FocusedChatJumpRequest, 'nonce'>) => {
      setFocusedChatRequest({ ...req, nonce: Date.now() });
      setActiveTab('whatsapp');
    },
    []
  );

  const [tools, setTools] = useState<ServerToolDef[]>(INITIAL_TOOLS);
  const [behaviorRules, setBehaviorRules] = useState<BehaviorRuleDef[]>(INITIAL_BEHAVIOR_RULES);
  const [systemPrompt, setSystemPrompt] = useState<string>(DEFAULT_PROMPT_V71);
  const [hotReloadEnabled, setHotReloadEnabled] = useState<boolean>(true);
  const [noaAutoReplyEnabled, setNoaAutoReplyEnabled] = useState<boolean>(true);
  const [defaultParallelRule, setDefaultParallelRule] =
    useState<ParallelInterventionRule>('silent_when_rami_writes');

  const [menuDesign, setMenuDesign] = useState<MenuDesignConfig>(() => {
    try {
      const saved = localStorage.getItem(MENU_DESIGN_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.menuDesign) return normalizeMenuDesign(parsed.menuDesign, DEFAULT_MENU_DESIGN);
      }
    } catch {}
    return DEFAULT_MENU_DESIGN;
  });

  const [mediaAssets, setMediaAssets] = useState<StudioMediaAsset[]>(() => {
    try {
      const saved = localStorage.getItem(MENU_DESIGN_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.mediaAssets) && parsed.mediaAssets.length > 0) {
          return parsed.mediaAssets;
        }
      }
    } catch {}
    return STUDIO_MEDIA_ITEMS;
  });

  useEffect(() => {
    try {
      localStorage.setItem(MENU_DESIGN_STORAGE_KEY, JSON.stringify({ menuDesign, mediaAssets }));
    } catch {}
  }, [menuDesign, mediaAssets]);

  // Keep editable cloud studio draft synchronized whenever server cloudConfig updates (including Rollback / initial sync)
  useEffect(() => {
    if (realtime.cloudConfig) {
      if (Array.isArray(realtime.cloudConfig.tools) && realtime.cloudConfig.tools.length > 0) {
        setTools(normalizeServerTools(realtime.cloudConfig.tools, INITIAL_TOOLS));
      }
      if (
        Array.isArray(realtime.cloudConfig.behaviorRules) &&
        realtime.cloudConfig.behaviorRules.length > 0
      ) {
        setBehaviorRules(realtime.cloudConfig.behaviorRules);
      }
      if (realtime.cloudConfig.systemPrompt) {
        setSystemPrompt(realtime.cloudConfig.systemPrompt);
      }
      setHotReloadEnabled(Boolean(realtime.cloudConfig.hotReloadEnabled));
      if (typeof realtime.cloudConfig.noaAutoReplyEnabled === 'boolean') {
        setNoaAutoReplyEnabled(realtime.cloudConfig.noaAutoReplyEnabled);
      }
      if (realtime.cloudConfig.defaultParallelRule) {
        setDefaultParallelRule(realtime.cloudConfig.defaultParallelRule);
      }
      if (realtime.cloudConfig.menuDesign) {
        setMenuDesign((prev) => normalizeMenuDesign(realtime.cloudConfig!.menuDesign, prev));
      }
    }
  }, [realtime.cloudConfig]);

  const [moduleOverrides, setModuleOverrides] = useState<Record<string, string>>({});
  const [loadedServerFile, setLoadedServerFile] = useState<{
    fileName: string;
    initialRepair: AutoRepairResult;
    blocks: CodeModuleBlock[];
    blockOverrides: Record<string, string>;
  } | null>(null);
  const [dedupeGeminiKeys, setDedupeGeminiKeys] = useState<boolean>(true);
  const [reports, setReports] = useState<FileDiagnosticReport[]>(INITIAL_REPORTS);

  const [secretsConfigured, setSecretsConfigured] = useState({
    gasToken: true,
    hubToken: true,
    workerToken: true,
    anthropicKey: true,
    whatsappToken: true,
    geminiKeysCount: 3,
  });

  const [serverGeminiMetrics, setServerGeminiMetrics] = useState<GeminiKeyMetric[]>([]);
  const [endpoints, setEndpoints] = useState<LiveConnectionEndpoint[]>([
    {
      id: 'gas_primary',
      name: 'GAS ראשי (doGet/doPost)',
      target: DEFAULT_ENV_CONFIG.gasExecUrl,
      status: 'idle',
      detail: 'מוכן לבדיקה',
    },
    {
      id: 'hub',
      name: 'GAS Hub (צינור כתיבה/קריאה)',
      target: DEFAULT_ENV_CONFIG.hubUrl,
      status: 'idle',
      detail: 'מוכן לבדיקה',
    },
    {
      id: 'worker',
      name: 'Cloudflare Worker Proxy',
      target: DEFAULT_ENV_CONFIG.workerProxyUrl,
      status: 'idle',
      detail: 'מוכן לבדיקה',
    },
    {
      id: 'firebase',
      name: 'Firebase RTDB (גיבוי סבן)',
      target: DEFAULT_ENV_CONFIG.firebaseRtdbUrl,
      status: 'idle',
      detail: 'מוכן לבדיקה',
    },
  ]);
  const [isFullConnecting, setIsFullConnecting] = useState(false);

  const [gasActions, setGasActions] = useState<GasActionStatus[]>(INITIAL_GAS_ACTIONS);
  const [isProbingAll, setIsProbingAll] = useState(false);
  const [catalog, setCatalog] = useState<CatalogProduct[]>(INITIAL_CATALOG);
  const [trucks] = useState<IturanTruck[]>(INITIAL_TRUCKS);
  const [simRequestsCount, setSimRequestsCount] = useState(0);
  const [simAvgLatency, setSimAvgLatency] = useState(0);
  const [headerCopied, setHeaderCopied] = useState(false);

  const [nodeVerifyState, setNodeVerifyState] = useState<{
    status: 'idle' | 'checking' | 'valid' | 'invalid';
    errors: Array<{ line: number; column: number; text: string }>;
  }>({ status: 'idle', errors: [] });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ env }));
    } catch {}
  }, [env]);

  const mapCatalogRows = useCallback((rows: Array<Record<string, unknown>>) => {
    const safeRows = Array.isArray(rows) ? rows : [];
    const mappedRows: CatalogProduct[] = safeRows.slice(0, 40).map((r) => {
      const sku = String(r['מק"ט (SKU)'] || r['מק״ט (SKU)'] || r.sku || '').trim();
      const existing = INITIAL_CATALOG.find((c) => c.sku === sku);
      return {
        sku,
        name: String(r['שם מוצר רשמי (קומקס)'] || r.name || sku),
        category: String(r['קטגוריה לוגיסטית'] || r.category || 'כללי'),
        unit: String(r['יחידת מידה'] || r.unit || "יח'"),
        pkg: String(r['אריזה'] || r.pkg || ''),
        weightTon: (r['משקל בטון'] as number | string) ?? r.weightTon ?? '',
        rules: String(r['כללי לוגיסטיקה'] || r.rules || ''),
        keywords: String(r['סלנג ומילות מפתח לנרמול AI'] || '')
          .split(/[,;|]+/)
          .map((s) => s.trim())
          .filter(Boolean),
        imageUrl: String(r['תמונה'] || existing?.imageUrl || ''),
        youtubeUrl: String(r['סרטון יוטיוב'] || existing?.youtubeUrl || ''),
      };
    });
    if (mappedRows.length > 0) setCatalog(mappedRows);
  }, []);

  const simRequestsCountRef = useRef(0);
  simRequestsCountRef.current = simRequestsCount;
  const envRef = useRef(env);
  envRef.current = env;
  const gasActionsRef = useRef(gasActions);
  gasActionsRef.current = gasActions;
  const didInitialConnectRef = useRef(false);

  const runDirectFallbackSweep = useCallback(async () => {
    const sweep = await runDirectBrowserEndpointSweep(envRef.current, gasActionsRef.current);
    setEndpoints(sweep.endpoints);
    setGasActions((prev) =>
      prev.map((act) => {
        const found = sweep.gasUpdates.find((g) => g.action === act.action);
        if (!found) return act;
        if (found.action === 'getCatalog' && found.ok && Array.isArray(found.rows)) {
          mapCatalogRows(found.rows);
        }
        return {
          ...act,
          status: found.ok ? 'ok' : 'idle',
          latencyMs: found.latencyMs,
          lastChecked: new Date().toLocaleTimeString('he-IL'),
          sampleNote: found.ok ? undefined : found.error,
        };
      })
    );
  }, [mapCatalogRows]);

  const runFullConnect = useCallback(async () => {
    setIsFullConnecting(true);
    setEndpoints((prev) => prev.map((e) => ({ ...e, status: 'checking', detail: 'בודק חיבור...' })));

    try {
      const apiOk = await ensureApiAvailability();
      if (!apiOk) {
        await runDirectFallbackSweep();
        return;
      }

      const snapRes = await safeJsonFetch<{
        config?: Record<string, unknown>;
        secretsConfigured?: typeof secretsConfigured;
      }>('/api/connection-snapshot');
      if (snapRes.is404) {
        await runDirectFallbackSweep();
        return;
      }
      if (snapRes.ok && snapRes.data) {
        const snap = snapRes.data;
        if (snap.config) {
          const nonEmptyConfig = Object.fromEntries(
            Object.entries(snap.config).filter(([, v]) => v !== '' && v !== null && v !== undefined)
          );
          setEnv((prev) => ({
            ...prev,
            ...nonEmptyConfig,
          }));
        }
        if (snap.secretsConfigured) {
          setSecretsConfigured(snap.secretsConfigured);
        }
      }

      const fullRes = await safeJsonFetch<{
        endpoints?: LiveConnectionEndpoint[];
        gasResults?: Array<{
          action: string;
          ok: boolean;
          status?: number;
          latencyMs?: number;
          error?: string;
          data?: { rows?: Array<Record<string, unknown>> };
        }>;
        geminiKeysStatus?: Array<{
          index: number;
          label: string;
          maskedKey: string;
          rawHash: string;
          status: GeminiKeyMetric['status'];
          isDuplicate: boolean;
          duplicateOfIndex?: number;
          avgLatencyMs: number;
          liveNote?: string;
        }>;
      }>('/api/full-connect', { method: 'POST' }, 15000);

      if (fullRes.is404 || !fullRes.ok || !fullRes.data) {
        await runDirectFallbackSweep();
        return;
      }

      const data = fullRes.data;
      if (Array.isArray(data.endpoints)) {
        setEndpoints(data.endpoints);
      }
      if (Array.isArray(data.gasResults)) {
        setGasActions((prev) =>
          prev.map((act) => {
            const found = data.gasResults?.find((g) => g.action === act.action);
            if (!found) return act;
            if (found.action === 'getCatalog' && found.ok && Array.isArray(found.data?.rows)) {
              mapCatalogRows(found.data.rows);
            }
            return {
              ...act,
              status: found.ok ? 'ok' : 'error',
              latencyMs: found.latencyMs,
              lastChecked: new Date().toLocaleTimeString('he-IL'),
              sampleNote: found.ok ? undefined : found.error || `HTTP ${found.status}`,
            };
          })
        );
      }
      if (Array.isArray(data.geminiKeysStatus)) {
        setServerGeminiMetrics(
          data.geminiKeysStatus.map((k) => ({
            ...k,
            requestsCount: k.index === 0 ? simRequestsCountRef.current : 0,
            quotaPercent: k.status === 'active' ? 12 : 0,
          }))
        );
      }
    } catch {
      await runDirectFallbackSweep();
    } finally {
      setIsFullConnecting(false);
    }
  }, [mapCatalogRows, runDirectFallbackSweep]);

  useEffect(() => {
    if (didInitialConnectRef.current) return;
    didInitialConnectRef.current = true;
    runFullConnect();
  }, [runFullConnect]);

  const modules = useMemo(() => {
    if (loadedServerFile) {
      let currentLine = 1;
      const rawBlocks = Array.isArray(loadedServerFile.blocks) ? loadedServerFile.blocks : [];
      return rawBlocks.map((block) => {
        const override = loadedServerFile.blockOverrides[block.id];
        const finalCode = typeof override === 'string' ? override : block.code;
        const lineCount = finalCode.split('\n').length;
        const startLine = currentLine;
        const endLine = currentLine + lineCount - 1;
        currentLine = endLine + 1;
        return {
          ...block,
          code: finalCode,
          startLine,
          endLine,
          isEdited: typeof override === 'string',
        };
      });
    }

    return buildServerModules({
      env,
      tools,
      behaviorRules,
      systemPrompt,
      dedupeGeminiKeys,
      moduleOverrides,
      menuDesign,
      mediaAssets,
    });
  }, [loadedServerFile, env, tools, behaviorRules, systemPrompt, dedupeGeminiKeys, moduleOverrides, menuDesign, mediaAssets]);

  const rawAssembledCode = useMemo(
    () => assembleFullServerCode(modules, loadedServerFile ? '\n' : '\n\n'),
    [modules, loadedServerFile]
  );

  const liveRepairPass = useMemo(
    () => autoRepairServerCode(rawAssembledCode, { ensureBootBlock: true }),
    [rawAssembledCode]
  );

  const autoRepair: AutoRepairResult = useMemo(() => {
    if (!loadedServerFile) return liveRepairPass;

    const initialRepairs = Array.isArray(loadedServerFile.initialRepair?.repairs)
      ? loadedServerFile.initialRepair.repairs
      : [];
    const liveRepairs = Array.isArray(liveRepairPass?.repairs) ? liveRepairPass.repairs : [];
    const combinedRepairs = [...initialRepairs, ...liveRepairs];
    const rawErrorsBeforeRepair = Array.isArray(
      loadedServerFile.initialRepair?.rawErrorsBeforeRepair
    )
      ? loadedServerFile.initialRepair.rawErrorsBeforeRepair
      : [];
    return {
      originalCode: loadedServerFile.initialRepair?.originalCode || '',
      repairedCode: liveRepairPass.repairedCode,
      wasRepaired: combinedRepairs.length > 0,
      repairs: combinedRepairs,
      rawErrorsBeforeRepair,
      appendedBootBlocks: {
        addedExpressListen:
          Boolean(loadedServerFile.initialRepair?.appendedBootBlocks?.addedExpressListen) ||
          liveRepairPass.appendedBootBlocks.addedExpressListen,
        addedWhatsAppBoot:
          Boolean(loadedServerFile.initialRepair?.appendedBootBlocks?.addedWhatsAppBoot) ||
          liveRepairPass.appendedBootBlocks.addedWhatsAppBoot,
      },
    };
  }, [loadedServerFile, liveRepairPass]);

  const fullCode = autoRepair.repairedCode;
  const validation = useMemo(
    () => validateJavaScriptSyntax(fullCode, modules.length),
    [fullCode, modules.length]
  );

  const geminiMetrics: GeminiKeyMetric[] = useMemo(() => {
    const safeGeminiKeys = Array.isArray(env.geminiKeys) ? env.geminiKeys : [];
    if (safeGeminiKeys.length > 0) {
      const seen = new Map<string, number>();
      const rawKeys = dedupeGeminiKeys ? Array.from(new Set(safeGeminiKeys)) : safeGeminiKeys;
      return rawKeys.map((rawKey, idx) => {
        const normalized = String(rawKey || '').trim();
        const firstIdx = seen.get(normalized);
        const isDuplicate = firstIdx !== undefined;
        if (!isDuplicate) seen.set(normalized, idx);
        return {
          index: idx,
          label: idx === 0 ? 'מפתח ראשי' : `מפתח גיבוי #${idx}`,
          maskedKey: maskApiKey(normalized),
          rawHash: normalized.slice(-6),
          status: isDuplicate ? 'duplicate' : idx === 0 ? 'active' : 'standby',
          isDuplicate,
          duplicateOfIndex: firstIdx,
          requestsCount: idx === 0 ? simRequestsCount : 0,
          avgLatencyMs: idx === 0 ? simAvgLatency : 0,
          quotaPercent: idx === 0 ? 12 : 0,
        };
      });
    }

    const safeServerMetrics = Array.isArray(serverGeminiMetrics) ? serverGeminiMetrics : [];
    if (dedupeGeminiKeys) {
      return safeServerMetrics.filter((k) => !k.isDuplicate);
    }
    return safeServerMetrics;
  }, [env.geminiKeys, serverGeminiMetrics, dedupeGeminiKeys, simRequestsCount, simAvgLatency]);

  const verifyCodeWithServer = useCallback(
    async (
      codeToVerify: string,
      fallbackValid: boolean,
      fallbackErrors: Array<{ line: number; column: number; text: string }>
    ) => {
      if (!isApiAvailable()) {
        setNodeVerifyState({
          status: fallbackValid ? 'valid' : 'invalid',
          errors: fallbackErrors,
        });
        return;
      }
      setNodeVerifyState({ status: 'checking', errors: [] });
      const res = await safeJsonFetch<{
        valid?: boolean;
        errors?: Array<{ line: number; column: number; text: string }>;
      }>('/api/validate-syntax', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: codeToVerify }),
      });
      if (!res.ok || !res.data) {
        setNodeVerifyState({
          status: fallbackValid ? 'valid' : 'invalid',
          errors: fallbackErrors,
        });
        return;
      }
      if (res.data.valid) {
        setNodeVerifyState({ status: 'valid', errors: [] });
      } else {
        setNodeVerifyState({ status: 'invalid', errors: res.data.errors || [] });
      }
    },
    []
  );

  const handleCopyFullCode = async () => {
    await navigator.clipboard.writeText(fullCode);
    setHeaderCopied(true);
    setTimeout(() => setHeaderCopied(false), 2000);
  };

  const handleRepairAndCopyAll = async () => {
    const cleanRes = autoRepairServerCode(rawAssembledCode, { ensureBootBlock: true });
    if (cleanRes.wasRepaired) {
      if (loadedServerFile) {
        const reSplit = splitLoadedCodeIntoModules(cleanRes.repairedCode, loadedServerFile.fileName);
        setLoadedServerFile({
          fileName: loadedServerFile.fileName,
          initialRepair: {
            ...cleanRes,
            repairs: autoRepair.repairs,
            rawErrorsBeforeRepair: autoRepair.rawErrorsBeforeRepair,
          },
          blocks: reSplit,
          blockOverrides: {},
        });
      } else {
        const lastMod = modules[modules.length - 1];
        if (
          lastMod &&
          cleanRes.repairedCode.startsWith(
            rawAssembledCode.slice(0, Math.max(0, rawAssembledCode.length - 10))
          )
        ) {
          const addedTail = cleanRes.repairedCode.slice(rawAssembledCode.length);
          if (addedTail) {
            setModuleOverrides((prev) => ({
              ...prev,
              [lastMod.id]: (prev[lastMod.id] ?? lastMod.code) + addedTail,
            }));
          }
        }
      }
    }

    await navigator.clipboard.writeText(cleanRes.repairedCode);
    setHeaderCopied(true);
    setTimeout(() => setHeaderCopied(false), 2000);
    verifyCodeWithServer(cleanRes.repairedCode, validation.valid, validation.errors);
  };

  const handleDownloadFullCode = () => {
    const blob = new Blob([fullCode], { type: 'text/javascript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = loadedServerFile?.fileName || 'noa_server_v2.mjs';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleVerifyWithNode = async () => {
    await verifyCodeWithServer(fullCode, validation.valid, validation.errors);
  };

  const handleLoadRawServerCode = useCallback(
    (fileName: string, rawCode: string) => {
      const repair = autoRepairServerCode(rawCode, { ensureBootBlock: true });
      const blocks = splitLoadedCodeIntoModules(repair.repairedCode, fileName);
      setLoadedServerFile({
        fileName,
        initialRepair: repair,
        blocks,
        blockOverrides: {},
      });
      setTools((prevTools) => extractToolsFromServerCode(repair.repairedCode, prevTools));
      const postValid = validateJavaScriptSyntax(repair.repairedCode, blocks.length);
      verifyCodeWithServer(repair.repairedCode, postValid.valid, postValid.errors);
    },
    [verifyCodeWithServer]
  );

  const handleLoadAttachedServerFile = useCallback(async () => {
    try {
      if (isApiAvailable()) {
        const res = await safeJsonFetch<{ ok?: boolean; fileName?: string; content?: string }>(
          '/api/attached-server-file'
        );
        if (res.ok && res.data?.ok && typeof res.data.content === 'string') {
          handleLoadRawServerCode(res.data.fileName || 'noa_server_v2_3.mjs', res.data.content);
          return;
        }
      }
      const staticRes = await fetch('/assets/aistudio/gemini-code-1796892618665_b7e9b839.js');
      if (staticRes.ok) {
        const content = await staticRes.text();
        handleLoadRawServerCode('noa_server_v2_3.mjs', content);
      }
    } catch {
      // ignore offline
    }
  }, [handleLoadRawServerCode]);

  const handleProbeGasAction = async (action: string) => {
    setGasActions((prev) =>
      prev.map((a) => (a.action === action ? { ...a, status: 'testing', sampleNote: undefined } : a))
    );

    if (!isApiAvailable()) {
      const direct = await probeGasDirect(envRef.current, action);
      if (direct.ok && action === 'getCatalog' && Array.isArray(direct.data?.rows)) {
        mapCatalogRows(direct.data.rows as Array<Record<string, unknown>>);
      }
      setGasActions((prev) =>
        prev.map((a) =>
          a.action === action
            ? {
                ...a,
                status: direct.ok ? 'ok' : 'error',
                latencyMs: direct.latencyMs,
                lastChecked: new Date().toLocaleTimeString('he-IL'),
                sampleNote: direct.ok ? undefined : direct.error,
              }
            : a
        )
      );
      return;
    }

    const res = await safeJsonFetch<{
      ok?: boolean;
      status?: number;
      latencyMs?: number;
      error?: string;
      data?: { rows?: Array<Record<string, unknown>> };
    }>('/api/gas-probe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gasExecUrl: env.gasExecUrl,
        gasToken: env.gasToken || '__SERVER_ENV__',
        action,
      }),
    });

    if (res.is404) {
      const direct = await probeGasDirect(envRef.current, action);
      setGasActions((prev) =>
        prev.map((a) =>
          a.action === action
            ? {
                ...a,
                status: direct.ok ? 'ok' : 'error',
                latencyMs: direct.latencyMs,
                lastChecked: new Date().toLocaleTimeString('he-IL'),
                sampleNote: direct.ok ? undefined : direct.error,
              }
            : a
        )
      );
      return;
    }

    const data = res.data;
    if (res.ok && data?.ok) {
      if (action === 'getCatalog' && Array.isArray(data.data?.rows)) {
        mapCatalogRows(data.data.rows);
      }

      setGasActions((prev) =>
        prev.map((a) =>
          a.action === action
            ? {
                ...a,
                status: 'ok',
                latencyMs: data.latencyMs,
                lastChecked: new Date().toLocaleTimeString('he-IL'),
              }
            : a
        )
      );
    } else {
      setGasActions((prev) =>
        prev.map((a) =>
          a.action === action
            ? {
                ...a,
                status: 'error',
                latencyMs: data?.latencyMs,
                sampleNote: data?.error || res.error || `HTTP ${res.status}`,
              }
            : a
        )
      );
    }
  };

  const handleProbeAllGas = async () => {
    setIsProbingAll(true);
    const getList = gasActions.filter((a) => a.method === 'GET').map((a) => a.action);
    await Promise.all(getList.map((act) => handleProbeGasAction(act)));
    setIsProbingAll(false);
  };

  const handleProcessFileContent = (fileName: string, content: string): FileDiagnosticReport => {
    const analyzed = analyzeUploadedFile(fileName, content, tools);
    if (Object.keys(analyzed.envPatch).length > 0) {
      setEnv((prev) => ({ ...prev, ...analyzed.envPatch }));
    }
    if (analyzed.promptUpdate) {
      setSystemPrompt(analyzed.promptUpdate);
    }
    if (analyzed.extractedTools.length > 0) {
      setTools((prev) => {
        const names = new Set(prev.map((t) => t.name));
        const additions = analyzed.extractedTools.filter((t) => !names.has(t.name));
        return [...prev, ...additions];
      });
    }
    if (analyzed.report.fileType === 'server' && analyzed.autoRepairResult) {
      handleLoadRawServerCode(fileName, content);
    }
    setReports((prev) => [analyzed.report, ...prev]);
    return analyzed.report;
  };

  const safeRealtimeChats = Array.isArray(realtime.chats) ? realtime.chats : [];
  const safeHandoffs = Array.isArray(workspaceSync.handoffs) ? workspaceSync.handoffs : [];
  const unreadTotal = safeRealtimeChats.reduce((acc, c) => acc + (c.unreadCount || 0), 0);

  const openHandoffsCount = safeHandoffs.filter((h) => h.status !== 'done').length;

  const navItems: Array<{
    id: StudioTab;
    label: string;
    subLabel: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    {
      id: 'whatsapp',
      label: 'ווטסאפ ווב של נועה',
      subLabel: 'WhatsAppLiveCanvas',
      icon: <MessageSquare className="w-4 h-4 shrink-0" />,
      badge: unreadTotal > 0 ? unreadTotal : undefined,
    },
    {
      id: 'calendar_ops',
      label: 'יומן ראמי, משימות ופניות',
      subLabel: 'rami.msarwa1@gmail.com',
      icon: <Calendar className="w-4 h-4 shrink-0" />,
      badge: openHandoffsCount > 0 ? openHandoffsCount : undefined,
    },
    {
      id: 'noa_design_server',
      label: 'עיצוב ושרת נועה',
      subLabel: 'noa_server_2 LIVE_CONFIG',
      icon: <Sliders className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'menu_studio',
      label: 'קנבס עיצוב תפריט ומדיה',
      subLabel: 'MenuDesignerCanvas',
      icon: <LayoutTemplate className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'cloud_studio',
      label: 'עריכת ענן, כלים וקוד שרת',
      subLabel: 'CloudEditorAndToolsStudio',
      icon: <CloudCog className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'admin',
      label: 'מרכז שליטה, מדדים והרשאות',
      subLabel: 'AdminCommandDashboard',
      icon: <Activity className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'files',
      label: 'טעינת קבצים ו-.env',
      subLabel: 'Files & Env Loader',
      icon: <FolderSync className="w-4 h-4 shrink-0" />,
    },
  ];

  const activeNavItem = navItems.find((n) => n.id === activeTab) || navItems[0];
  const connectedEndpointsCount = endpoints.filter((e) => e.status === 'connected').length;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col lg:flex-row">
      <aside className="w-full lg:w-[272px] bg-white border-b lg:border-b-0 lg:border-l border-slate-200 shrink-0 flex flex-col">
        <div className="px-5 py-5 border-b border-slate-100">
          <div className="text-base font-bold text-slate-900 tracking-tight">
            Noa Gas — Canvas Architect v2
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            ח. סבן חומרי בניין · מרכז שליטה וזמן אמת
          </p>
        </div>

        <nav className="p-3 flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-visible">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg text-right transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-blue-50 text-blue-700 font-semibold border border-blue-200'
                    : 'text-slate-700 hover:bg-slate-50 border border-transparent'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className={isActive ? 'text-blue-600' : 'text-slate-400'}>{item.icon}</span>
                  <div className="min-w-0">
                    <div className="text-xs leading-tight">{item.label}</div>
                    <div className="text-[11px] text-slate-400 font-mono leading-tight mt-0.5" dir="ltr">
                      {item.subLabel}
                    </div>
                  </div>
                </div>
                {item.badge !== undefined && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold bg-emerald-600 text-white rounded-md tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="hidden lg:block mt-auto p-4 border-t border-slate-100 text-xs text-slate-600 space-y-2.5 tabular-nums">
          <div className="flex items-center justify-between">
            <span className="text-slate-500">מפעיל מחובר:</span>
            <span className="font-semibold text-slate-900">{operator.name}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">סנכרון Real-time:</span>
            <span
              className={`inline-flex items-center gap-1 font-semibold ${
                realtime.syncStatus.wsConnected || realtime.syncStatus.sseConnected || realtime.syncStatus.localBridgeConnected
                  ? 'text-emerald-700'
                  : 'text-amber-700'
              }`}
            >
              <Radio className="w-3 h-3" />
              <span>
                {realtime.syncStatus.wsConnected
                  ? 'WebSocket חי'
                  : realtime.syncStatus.sseConnected
                  ? 'SSE חי'
                  : realtime.syncStatus.localBridgeConnected
                  ? 'גשר מקומי'
                  : 'מטמון מקומי'}
              </span>
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Hot Reload:</span>
            <span className="font-mono font-semibold text-blue-700">
              rev #{realtime.syncStatus.hotReloadRevision}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">שירותים מחוברים:</span>
            <span className="font-mono font-semibold text-emerald-700">
              {connectedEndpointsCount}/{endpoints.length}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">תחביר קוד השרת:</span>
            <span className={validation.valid ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
              {validation.valid ? 'Syntax OK' : 'שגיאת תחביר'}
            </span>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="text-sm font-semibold text-slate-900 whitespace-nowrap shrink-0">
              {activeNavItem.label}
            </div>
            <span className="hidden md:inline text-slate-300" aria-hidden="true">/</span>
            <span className="hidden md:inline text-xs font-mono text-slate-500 whitespace-nowrap shrink-0" dir="ltr">
              {activeNavItem.subLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <GoogleAuthBanner
              compact
              user={workspaceSync.user}
              hasCalendarToken={Boolean(workspaceSync.googleAccessToken)}
              onSignIn={workspaceSync.handleGoogleLogin}
              onSignOut={workspaceSync.handleLogout}
              onRefreshCalendar={() => workspaceSync.syncGoogleCalendar()}
              authError={workspaceSync.authError}
            />

            <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <select
                value={operatorRole}
                onChange={(e) => setOperatorRole(e.target.value as OperatorRole)}
                className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer"
                aria-label="בחירת פרופיל מפעיל RBAC"
              >
                <option value="rami">ראמי מסארווה (מנהל מלא)</option>
                <option value="harel">הראל אידלסון (צפייה בלבד)</option>
                <option value="unauthorized">משתמש לא מורשה (בדיקת RBAC)</option>
              </select>
            </div>

            <a
              href="/skills/noa-gas-architect/SKILL.md"
              download="noa-gas-architect-SKILL.md"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-blue-600" />
              <span>הורד קובץ Skill (.md)</span>
            </a>

            <button
              type="button"
              onClick={handleCopyFullCode}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {headerCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{headerCopied ? 'הקוד הועתק!' : 'העתק קובץ שרת מלא'}</span>
            </button>
          </div>
        </header>

        {realtime.lastRbacError && (
          <div className="mx-5 lg:mx-7 mt-4 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5 text-xs text-red-900 flex items-center justify-between gap-3">
            <span>{realtime.lastRbacError}</span>
            <button
              type="button"
              onClick={realtime.clearRbacError}
              className="font-semibold text-red-700 hover:underline cursor-pointer"
            >
              סגור
            </button>
          </div>
        )}

        <main className="flex-1 p-5 lg:p-7 max-w-[1480px] w-full mx-auto">
          {activeTab === 'whatsapp' && (
            <WhatsAppLiveCanvas
              chats={realtime.chats}
              messagesByChat={realtime.messagesByChat}
              activeTools={tools}
              behaviorRules={behaviorRules}
              systemPrompt={systemPrompt}
              catalog={catalog}
              syncStatus={realtime.syncStatus}
              operator={operator}
              soundEnabled={soundEnabled}
              localBridgeUrl={realtime.localBridgeUrl}
              noaAutoReplyEnabled={noaAutoReplyEnabled}
              isLoading={realtime.isInitialSyncing}
              contactsMemory={workspaceSync.contacts}
              handoffs={workspaceSync.handoffs}
              calendarEvents={workspaceSync.calendarEvents}
              focusedChatRequest={focusedChatRequest}
              onSaveContactMemory={workspaceSync.upsertContactMemory}
              onMarkHandoffDone={async (phoneKey) => {
                const normalized = normalizePhoneKey(phoneKey);
                const targets = (Array.isArray(workspaceSync.handoffs) ? workspaceSync.handoffs : []).filter(
                  (h) => normalizePhoneKey(h.contactPhoneKey) === normalized && h.status !== 'done'
                );
                await Promise.all(
                  targets.map((t) =>
                    workspaceSync.upsertHandoff({
                      ...t,
                      status: 'done',
                      updatedAt: new Date().toISOString(),
                    })
                  )
                );
              }}
              onQuickScheduleMeeting={workspaceSync.scheduleCalendarMeeting}
              onOpenCalendarTab={() => setActiveTab('calendar_ops')}
              onToggleSound={() => setSoundEnabled((s) => !s)}
              onChangeLocalBridgeUrl={realtime.setLocalBridgeUrl}
              onToggleAllowLocalBridge={realtime.setAllowLocalBridge}
              onSyncLocalBridge={realtime.syncWithLocalBridge}
              onToggleGlobalNoaAutoReply={async (enabled) => {
                setNoaAutoReplyEnabled(enabled);
                return realtime.toggleGlobalNoaAutoReply(enabled);
              }}
              onUpdateChatSettings={realtime.updateChatSettings}
              onSendMessage={realtime.sendMessage}
              onRecordTelemetry={(latencyMs) => {
                setSimRequestsCount((c) => c + 1);
                setSimAvgLatency((prev) => (prev === 0 ? latencyMs : Math.round((prev + latencyMs) / 2)));
              }}
            />
          )}

          {activeTab === 'calendar_ops' && (
            <RamiCalendarAndOpsPanel
              user={workspaceSync.user}
              hasCalendarToken={Boolean(workspaceSync.googleAccessToken)}
              authError={workspaceSync.authError}
              firestoreConnected={workspaceSync.firestoreConnected}
              isLoading={workspaceSync.isSyncingOps}
              calendarBanner={workspaceSync.calendarBanner}
              contacts={workspaceSync.contacts}
              handoffs={workspaceSync.handoffs}
              tasks={workspaceSync.tasks}
              calendarEvents={workspaceSync.calendarEvents}
              onSignIn={workspaceSync.handleGoogleLogin}
              onSignOut={workspaceSync.handleLogout}
              onRefreshCalendar={() => workspaceSync.syncGoogleCalendar()}
              onJumpToChat={handleJumpToChatFromCalendar}
              onUpdateHandoff={workspaceSync.upsertHandoff}
              onUpsertTask={workspaceSync.upsertTask}
              onScheduleMeeting={workspaceSync.scheduleCalendarMeeting}
            />
          )}

          {activeTab === 'noa_design_server' && (
            <NoaDesignAndServerTab
              config={workspaceSync.noaLiveConfig}
              operator={operator}
              isAdminUser={workspaceSync.isAdminUser}
              firestoreConnected={workspaceSync.firestoreConnected}
              onSaveConfig={workspaceSync.saveNoaLiveConfig}
            />
          )}

          {activeTab === 'menu_studio' && (
            <MenuDesignerCanvas
              menuDesign={menuDesign}
              mediaAssets={mediaAssets}
              operator={operator}
              chats={realtime.chats}
              fullServerCode={fullCode}
              onChangeMenuDesign={(next) => {
                setMenuDesign(next);
                setLoadedServerFile(null);
              }}
              onChangeMediaAssets={(next) => {
                setMediaAssets(next);
                setLoadedServerFile(null);
              }}
              onApplyAndSaveToCloud={() =>
                realtime.saveCloudConfig({
                  tools,
                  behaviorRules,
                  systemPrompt,
                  hotReloadEnabled,
                  noaAutoReplyEnabled,
                  defaultParallelRule,
                  menuDesign,
                  diffSummary: `עדכון עיצוב תפריט ומדיה (${menuDesign.heroMediaKey})`,
                })
              }
              onSendDesignedMenuToChat={async (chatId, menuText, heroAsset) => {
                return realtime.sendMessage({
                  chatId,
                  text: menuText,
                  role: 'noa',
                  senderName: 'נועה AI',
                  source: heroAsset ? `תפריט מעוצב · ${heroAsset.key}` : 'תפריט מעוצב',
                  productCard: heroAsset ? mediaAssetToProductCard(heroAsset) : undefined,
                });
              }}
              onDownloadFullServerCode={handleDownloadFullCode}
              onOpenServerCodeStudio={() => setActiveTab('cloud_studio')}
            />
          )}

          {activeTab === 'cloud_studio' && (
            <CloudEditorAndToolsStudio
              tools={tools}
              behaviorRules={behaviorRules}
              systemPrompt={systemPrompt}
              hotReloadEnabled={hotReloadEnabled}
              noaAutoReplyEnabled={noaAutoReplyEnabled}
              defaultParallelRule={defaultParallelRule}
              versions={realtime.versions}
              syncStatus={realtime.syncStatus}
              operator={operator}
              onChangeBehaviorRules={setBehaviorRules}
              onChangeSystemPrompt={setSystemPrompt}
              onChangeHotReload={setHotReloadEnabled}
              onChangeNoaAutoReply={setNoaAutoReplyEnabled}
              onChangeDefaultParallelRule={setDefaultParallelRule}
              onSaveToCloud={(diffSummary) =>
                realtime.saveCloudConfig({
                  tools,
                  behaviorRules,
                  systemPrompt,
                  hotReloadEnabled,
                  noaAutoReplyEnabled,
                  defaultParallelRule,
                  menuDesign,
                  diffSummary,
                })
              }
              onRollbackVersion={realtime.rollbackVersion}
              modules={modules}
              fullCode={fullCode}
              validation={validation}
              autoRepair={autoRepair}
              loadedFileName={loadedServerFile?.fileName || null}
              nodeVerifyState={nodeVerifyState}
              onCopyFull={handleCopyFullCode}
              onRepairAndCopyAll={handleRepairAndCopyAll}
              onDownloadFull={handleDownloadFullCode}
              onVerifyWithNode={handleVerifyWithNode}
              onLoadRawServerCode={handleLoadRawServerCode}
              onLoadAttachedServerFile={handleLoadAttachedServerFile}
              onResetToStudioTemplate={() => {
                setLoadedServerFile(null);
                setNodeVerifyState({ status: 'idle', errors: [] });
              }}
              onUpdateModuleCode={(id, code) => {
                setNodeVerifyState({ status: 'idle', errors: [] });
                if (loadedServerFile) {
                  setLoadedServerFile((prev) =>
                    prev
                      ? {
                          ...prev,
                          blockOverrides: { ...prev.blockOverrides, [id]: code },
                        }
                      : null
                  );
                } else {
                  setModuleOverrides((p) => ({ ...p, [id]: code }));
                }
              }}
              onResetModuleCode={(id) => {
                setNodeVerifyState({ status: 'idle', errors: [] });
                if (loadedServerFile) {
                  setLoadedServerFile((prev) => {
                    if (!prev) return null;
                    const nextOverrides = { ...prev.blockOverrides };
                    delete nextOverrides[id];
                    return { ...prev, blockOverrides: nextOverrides };
                  });
                } else {
                  setModuleOverrides((p) => {
                    const n = { ...p };
                    delete n[id];
                    return n;
                  });
                }
              }}
              onSaveTool={(tool) => {
                setNodeVerifyState({ status: 'idle', errors: [] });
                const idx = tools.findIndex((t) => t.id === tool.id || t.name === tool.name);
                const nextTools =
                  idx >= 0 ? tools.map((t, i) => (i === idx ? tool : t)) : [...tools, tool];
                setTools(nextTools);
                if (loadedServerFile) {
                  const patched = patchToolsIntoServerCode(fullCode, nextTools);
                  const reSplit = splitLoadedCodeIntoModules(patched, loadedServerFile.fileName);
                  setLoadedServerFile((prev) =>
                    prev ? { ...prev, blocks: reSplit, blockOverrides: {} } : null
                  );
                }
              }}
              onDeleteTool={(id) => {
                setNodeVerifyState({ status: 'idle', errors: [] });
                const nextTools = tools.filter((t) => t.id !== id);
                setTools(nextTools);
                if (loadedServerFile) {
                  const patched = patchToolsIntoServerCode(fullCode, nextTools);
                  const reSplit = splitLoadedCodeIntoModules(patched, loadedServerFile.fileName);
                  setLoadedServerFile((prev) =>
                    prev ? { ...prev, blocks: reSplit, blockOverrides: {} } : null
                  );
                }
              }}
              onTestTool={async (tool, args): Promise<LiveToolTestResult> => {
                const startedAt = Date.now();
                const stringArgs = Object.fromEntries(
                  Object.entries(args).map(([k, v]) => [k, String(v ?? '')])
                );

                if (tool.gasMethod === 'internal') {
                  return {
                    ok: true,
                    latencyMs: Math.max(12, Date.now() - startedAt),
                    sourceLabel: 'סימולציית כלי שרת פנימי',
                    requestPayload: { tool: tool.name, action: tool.gasAction, args },
                    responseData: {
                      ok: true,
                      mode: 'internal_server_tool',
                      tool: tool.name,
                      action: tool.gasAction,
                      executedAt: new Date().toLocaleTimeString('he-IL'),
                      receivedArgs: args,
                    },
                  };
                }

                if (isApiAvailable()) {
                  const res = await safeJsonFetch<{
                    ok?: boolean;
                    status?: number;
                    latencyMs?: number;
                    error?: string;
                    data?: Record<string, unknown>;
                  }>(
                    '/api/gas-probe',
                    {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        gasExecUrl: envRef.current.gasExecUrl,
                        gasToken: envRef.current.gasToken || '__SERVER_ENV__',
                        action: tool.gasAction,
                        ...stringArgs,
                      }),
                    },
                    9000
                  );
                  if (!res.is404 && res.data) {
                    return {
                      ok: Boolean(res.ok && res.data.ok),
                      latencyMs: res.data.latencyMs ?? Date.now() - startedAt,
                      sourceLabel: 'GAS דרך שרת מקומי (/api/gas-probe)',
                      requestPayload: { action: tool.gasAction, ...args },
                      responseData: res.data.data || res.data,
                      error: res.data.error,
                    };
                  }
                }

                const direct = await probeGasDirect(envRef.current, tool.gasAction, stringArgs);
                if (direct.ok) {
                  return {
                    ok: true,
                    latencyMs: direct.latencyMs,
                    sourceLabel: 'GAS ישיר מדפדפן',
                    requestPayload: { action: tool.gasAction, ...args },
                    responseData: direct.data || {},
                  };
                }

                if (tool.gasAction === 'getCatalog' || tool.name === 'lookup_logistics_product') {
                  const q = String(args.query || args.q || '').trim().toLowerCase();
                  const matches = catalog.filter(
                    (c) =>
                      !q ||
                      c.name.toLowerCase().includes(q) ||
                      c.sku.toLowerCase().includes(q) ||
                      c.keywords.some((kw) => kw.toLowerCase().includes(q))
                  );
                  return {
                    ok: true,
                    latencyMs: direct.latencyMs || Date.now() - startedAt,
                    sourceLabel: 'קטלוג מקומי מסונכרן (Fallback)',
                    requestPayload: { action: tool.gasAction, ...args },
                    responseData: {
                      ok: true,
                      fallback: true,
                      gasNote: direct.error,
                      count: matches.length,
                      rows: matches.slice(0, 6),
                    },
                  };
                }

                return {
                  ok: false,
                  latencyMs: direct.latencyMs || Date.now() - startedAt,
                  sourceLabel: 'בדיקת GAS ישירה',
                  requestPayload: { action: tool.gasAction, ...args },
                  responseData: { ok: false, error: direct.error || 'לא התקבלה תגובה תקינה מ-GAS' },
                  error: direct.error,
                };
              }}
            />
          )}

          {activeTab === 'admin' && (
            <AdminCommandDashboard
              operator={operator}
              onSelectOperatorRole={setOperatorRole}
              chats={realtime.chats}
              messagesByChat={realtime.messagesByChat}
              alerts={realtime.alerts}
              syncStatus={realtime.syncStatus}
              tools={tools}
              env={env}
              endpoints={endpoints}
              onRunFullConnect={runFullConnect}
              isFullConnecting={isFullConnecting}
              geminiMetrics={geminiMetrics}
              dedupeGeminiKeys={dedupeGeminiKeys}
              onToggleDedupeKeys={() => setDedupeGeminiKeys((d) => !d)}
              gasActions={gasActions}
              onProbeGasAction={handleProbeGasAction}
              onProbeAllGas={handleProbeAllGas}
              isProbingAll={isProbingAll}
              catalog={catalog}
              trucks={trucks}
              onNavigateToWhatsApp={() => setActiveTab('whatsapp')}
            />
          )}

          {activeTab === 'files' && (
            <FilesEnvLoader
              env={env}
              reports={reports}
              secretsConfigured={secretsConfigured}
              onProcessFileContent={handleProcessFileContent}
              onUpdateEnvField={(patch) => setEnv((prev) => ({ ...prev, ...patch }))}
              onNavigateToCanvas={() => setActiveTab('cloud_studio')}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
