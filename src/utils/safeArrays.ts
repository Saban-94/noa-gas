import { DEFAULT_NOA_LIVE_CONFIG } from '../data/noaServer2Defaults';
import type {
  FirebaseMessageRecord,
  MenuDesignConfig,
  NoaLiveConfig,
  ServerToolDef,
} from '../types/studio';

export function asArray<T>(value: readonly T[] | null | undefined, fallback?: T[]): T[];
export function asArray<T = unknown>(value: unknown, fallback?: T[]): T[];
export function asArray<T>(value: unknown, fallback: T[] = []): T[] {
  return Array.isArray(value) ? (value as T[]) : fallback;
}

export function normalizeServerTools(
  raw: unknown,
  fallback: ServerToolDef[] = []
): ServerToolDef[] {
  if (!Array.isArray(raw)) return fallback;
  return raw
    .filter((t): t is ServerToolDef => Boolean(t && typeof t === 'object'))
    .map((t) => ({
      ...t,
      params: Array.isArray(t.params)
        ? t.params.map((p) => ({
            ...p,
            ...(Array.isArray(p?.enumValues) ? { enumValues: p.enumValues } : {}),
          }))
        : [],
    }));
}

export function normalizeMenuDesign(
  raw: unknown,
  base: MenuDesignConfig
): MenuDesignConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ...base,
      routes: asArray(base.routes),
    };
  }
  const src = raw as Partial<MenuDesignConfig>;
  return {
    ...base,
    ...src,
    routes: Array.isArray(src.routes) ? src.routes : asArray(base.routes),
  };
}

export function normalizeMessagesByChat(
  raw: unknown
): Record<string, FirebaseMessageRecord[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const out: Record<string, FirebaseMessageRecord[]> = {};
  for (const [chatId, list] of Object.entries(raw as Record<string, unknown>)) {
    out[chatId] = Array.isArray(list) ? (list as FirebaseMessageRecord[]) : [];
  }
  return out;
}

export function normalizeNoaLiveConfig(
  raw: unknown,
  base: NoaLiveConfig = DEFAULT_NOA_LIVE_CONFIG
): NoaLiveConfig {
  const src = raw && typeof raw === 'object' ? (raw as Partial<NoaLiveConfig>) : {};
  const srcMenu =
    src.menuConfig && typeof src.menuConfig === 'object' ? src.menuConfig : undefined;
  const srcRouting =
    src.routingConfig && typeof src.routingConfig === 'object' ? src.routingConfig : undefined;

  return {
    ...base,
    ...src,
    version: typeof src.version === 'number' && Number.isFinite(src.version) ? src.version : base.version,
    brainProvider: src.brainProvider === 'claude' ? 'claude' : 'gemini',
    brainModel: typeof src.brainModel === 'string' && src.brainModel ? src.brainModel : base.brainModel,
    temperaturePercent:
      typeof src.temperaturePercent === 'number' && Number.isFinite(src.temperaturePercent)
        ? src.temperaturePercent
        : base.temperaturePercent,
    maxHistory:
      typeof src.maxHistory === 'number' && Number.isFinite(src.maxHistory)
        ? src.maxHistory
        : base.maxHistory,
    maxRounds:
      typeof src.maxRounds === 'number' && Number.isFinite(src.maxRounds)
        ? src.maxRounds
        : base.maxRounds,
    menuConfig: {
      ...base.menuConfig,
      ...(srcMenu || {}),
      routes: Array.isArray(srcMenu?.routes) ? srcMenu.routes : asArray(base.menuConfig.routes),
      replyCardStyle: {
        ...base.menuConfig.replyCardStyle,
        ...(srcMenu?.replyCardStyle && typeof srcMenu.replyCardStyle === 'object'
          ? srcMenu.replyCardStyle
          : {}),
      },
    },
    routingConfig: {
      ...base.routingConfig,
      ...(srcRouting || {}),
      ramiPhones: Array.isArray(srcRouting?.ramiPhones)
        ? srcRouting.ramiPhones
        : asArray(base.routingConfig.ramiPhones),
      harelPhones: Array.isArray(srcRouting?.harelPhones)
        ? srcRouting.harelPhones
        : asArray(base.routingConfig.harelPhones),
      momPhones: Array.isArray(srcRouting?.momPhones)
        ? srcRouting.momPhones
        : asArray(base.routingConfig.momPhones),
      chameleonSimPhones: Array.isArray(srcRouting?.chameleonSimPhones)
        ? srcRouting.chameleonSimPhones
        : asArray(base.routingConfig.chameleonSimPhones),
      friendsList: Array.isArray(srcRouting?.friendsList)
        ? srcRouting.friendsList
        : asArray(base.routingConfig.friendsList),
      chameleonRoles: Array.isArray(srcRouting?.chameleonRoles)
        ? srcRouting.chameleonRoles
        : asArray(base.routingConfig.chameleonRoles),
      botMenuMarkers: Array.isArray(srcRouting?.botMenuMarkers)
        ? srcRouting.botMenuMarkers
        : asArray(base.routingConfig.botMenuMarkers),
    },
    mediaPool: Array.isArray(src.mediaPool) ? src.mediaPool : asArray(base.mediaPool),
    toolsConfig: Array.isArray(src.toolsConfig) ? src.toolsConfig : asArray(base.toolsConfig),
    tasks: Array.isArray(src.tasks) ? src.tasks : asArray(base.tasks),
  };
}
