export type StudioTab = 'whatsapp' | 'cloud_studio' | 'admin' | 'files';

export type ChatWorkMode = 'auto' | 'takeover' | 'readonly' | 'parallel';

export type ParallelInterventionRule =
  | 'silent_when_rami_writes'
  | 'assist_on_request'
  | 'fill_tools_only';

export type MessageRole = 'customer' | 'noa' | 'rami' | 'system';

export type MessageReadStatus = 'sent' | 'delivered' | 'read';

export type ChatType = 'private' | 'dispatch_group';

export type ChatFilterMode = 'all' | 'unread' | 'takeover' | 'dispatch_group' | 'private';

export type OperatorRole = 'rami' | 'harel' | 'unauthorized';

export interface OperatorProfile {
  id: OperatorRole;
  name: string;
  phone: string;
  roleTitle: string;
  canEditCloud: boolean;
  canTakeoverChat: boolean;
  canSendManual: boolean;
  canRollback: boolean;
  canViewAdmin: boolean;
}

export interface ToolParamDef {
  name: string;
  type: 'string' | 'integer' | 'boolean';
  description: string;
  required: boolean;
  enumValues?: string[];
}

export interface ServerToolDef {
  id: string;
  name: string;
  description: string;
  circle: 'customer' | 'owner' | 'both';
  gasAction: string;
  gasMethod: 'GET' | 'POST' | 'internal';
  params: ToolParamDef[];
  isCore?: boolean;
  handlerCode?: string;
}

export interface BehaviorRuleDef {
  id: string;
  title: string;
  instruction: string;
  category: 'guardrail' | 'logistics' | 'tone' | 'dispatch';
  enabled: boolean;
  locked?: boolean;
}

export interface CloudConfigPayload {
  tools: ServerToolDef[];
  behaviorRules: BehaviorRuleDef[];
  systemPrompt: string;
  hotReloadEnabled: boolean;
  noaAutoReplyEnabled?: boolean;
  defaultParallelRule: ParallelInterventionRule;
}

export interface CloudConfigVersion {
  versionId: string;
  versionNumber: number;
  updatedAt: string;
  authorName: string;
  authorPhone: string;
  diffSummary: string;
  tools: ServerToolDef[];
  behaviorRules: BehaviorRuleDef[];
  systemPrompt: string;
  hotReloadEnabled: boolean;
  noaAutoReplyEnabled?: boolean;
  defaultParallelRule: ParallelInterventionRule;
}

export interface FirebaseChatRecord {
  chatId: string;
  phone: string;
  name: string;
  tier: string;
  comaxNumber?: string;
  activeSite?: string;
  chatType: ChatType;
  unreadCount: number;
  workMode: ChatWorkMode;
  parallelRule: ParallelInterventionRule;
  lastMessageText: string;
  lastMessageAt: string;
  lastMessageTs: number;
  lastMessageSource: string;
  blocked?: boolean;
  notes?: string;
}

export interface FirebaseMessageMeta {
  sender: string;
  role: MessageRole;
  timestamp: string;
  ts: number;
  readStatus: MessageReadStatus;
  acked: boolean;
  source: string;
  chatType: ChatType;
  seenByNoa?: boolean;
  blocked?: boolean;
  blockReason?: string;
  waMessageId?: string;
}

export interface FirebaseMessageRecord {
  id: string;
  chatId: string;
  text: string;
  meta: FirebaseMessageMeta;
  productCard?: CatalogProduct;
  trace?: {
    detectedTier: string;
    activeStage: string;
    recommendedTruck?: string;
    toolsTriggered: ToolTraceItem[];
    guardrailsChecked: GuardrailCheckItem[];
    latencyMs: number;
    modelUsed: string;
    blocked?: boolean;
    blockReason?: string;
  };
}

export interface RealtimeAlertItem {
  id: string;
  level: 'info' | 'warning' | 'critical';
  title: string;
  detail: string;
  chatId?: string;
  timestamp: string;
}

export interface OutboxDispatchItem {
  id: string;
  chatId: string;
  text: string;
  senderName: string;
  role: 'rami' | 'noa';
  status: 'pending' | 'dispatched' | 'failed';
  createdAt: number;
  dispatchedAt?: number;
  waMessageId?: string;
  error?: string;
}

export interface FirebaseSyncStatus {
  mode: 'connected_rtdb' | 'local_server_fallback' | 'offline_browser_cache';
  rtdbUrl: string;
  lastSyncedAt: string;
  detail: string;
  sseConnected: boolean;
  wsConnected?: boolean;
  localBridgeUrl?: string;
  localBridgeConnected?: boolean;
  localWhatsappReady?: boolean;
  apiAvailable?: boolean;
  transportLabel?: string;
  hotReloadRevision: number;
}

export interface ParsedEnvConfig {
  bridgePort: string;
  gasExecUrl: string;
  gasToken: string;
  hubUrl: string;
  hubToken: string;
  workerProxyUrl: string;
  workerToken: string;
  dispatchGroupId: string;
  unifiedSpreadsheetId: string;
  deliveryAuditSpreadsheetId: string;
  firebaseRtdbUrl: string;
  makeWebhookUrl: string;
  ownerPhone: string;
  ramiPhones: string;
  harelPhones: string;
  momPhones: string;
  chameleonPhones: string;
  agentHours: string;
  agentFullDays: string;
  brainProvider: 'gemini' | 'claude';
  geminiKeys: string[];
  ituranLastStopsJson: string;
  draftMode: boolean;
}

export interface GeminiKeyMetric {
  index: number;
  label: string;
  maskedKey: string;
  rawHash: string;
  status: 'active' | 'standby' | 'quota_exceeded' | 'duplicate' | 'error';
  isDuplicate: boolean;
  duplicateOfIndex?: number;
  requestsCount: number;
  avgLatencyMs: number;
  quotaPercent: number;
  liveNote?: string;
}

export interface LiveConnectionEndpoint {
  id: string;
  name: string;
  target: string;
  status: 'idle' | 'checking' | 'connected' | 'error';
  latencyMs?: number;
  detail: string;
}

export interface CodeModuleBlock {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  code: string;
  startLine: number;
  endLine: number;
  isEdited: boolean;
}

export interface SyntaxErrorItem {
  line: number;
  column: number;
  text: string;
}

export interface RepairActionItem {
  id: string;
  category: 'string' | 'template' | 'comment' | 'bracket' | 'expression' | 'boot';
  line?: number;
  column?: number;
  addedSnippet: string;
  description: string;
}

export interface AutoRepairResult {
  originalCode: string;
  repairedCode: string;
  wasRepaired: boolean;
  repairs: RepairActionItem[];
  rawErrorsBeforeRepair: SyntaxErrorItem[];
  appendedBootBlocks: {
    addedExpressListen: boolean;
    addedWhatsAppBoot: boolean;
  };
}

export interface SyntaxValidationResult {
  valid: boolean;
  errors: SyntaxErrorItem[];
  source: 'local' | 'node_esbuild';
  stats: {
    lines: number;
    chars: number;
    modulesCount: number;
    hasEnvLoader: boolean;
    hasGetGasConnector: boolean;
    hasHarelBlock: boolean;
    hasGroupSilence: boolean;
    hasAppListen: boolean;
    hasWhatsAppBoot: boolean;
  };
}

export interface CatalogProduct {
  sku: string;
  name: string;
  category: string;
  unit: string;
  pkg: string;
  weightTon: number | string;
  rules: string;
  keywords: string[];
  imageUrl: string;
  youtubeUrl: string;
}

export interface IturanTruck {
  id: string;
  driver: string;
  vehicleName: string;
  plate: string;
  gvwKg: number;
  payloadLicenseKg: number;
  safetyLimitKg: number;
  craneModel: string;
  ptoActive: boolean;
  lastEventTime: string;
  lastLocation: string;
  currentLoadSummary: string;
}

export interface GasActionStatus {
  action: string;
  method: 'GET' | 'POST';
  description: string;
  status: 'idle' | 'ok' | 'error' | 'testing';
  latencyMs?: number;
  lastChecked?: string;
  sampleNote?: string;
}

export interface SimulatorPersona {
  id: string;
  label: string;
  name: string;
  phone: string;
  tier: string;
  comaxNumber?: string;
  activeSite?: string;
  description: string;
  notes: string;
  quickPrompts: string[];
}

export interface ToolTraceItem {
  name: string;
  args: Record<string, unknown>;
  resultSummary: string;
  latencyMs: number;
}

export interface GuardrailCheckItem {
  rule: string;
  passed: boolean;
  detail: string;
}

export interface SimulatorMessage {
  id: string;
  sender: 'user' | 'noa' | 'system';
  text: string;
  timestamp: string;
  productCard?: CatalogProduct;
  trace?: {
    detectedTier: string;
    activeStage: string;
    recommendedTruck?: string;
    toolsTriggered: ToolTraceItem[];
    guardrailsChecked: GuardrailCheckItem[];
    latencyMs: number;
    modelUsed: string;
    blocked?: boolean;
    blockReason?: string;
  };
}

export interface FileDiagnosticReport {
  fileName: string;
  fileType: 'server' | 'gas_connector' | 'check_gas' | 'env' | 'prompt';
  linesCount: number;
  detectedIssues: string[];
  appliedFixes: string[];
  extractedToolsCount: number;
  extractedKeysCount: number;
  duplicateKeysDetected: number;
  timestamp: string;
}
