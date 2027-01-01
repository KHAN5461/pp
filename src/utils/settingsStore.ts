import type { IdeProtocol } from './ideLinks';

export type MorphThemePreference = 'system' | 'dark' | 'light';
export type MorphDefaultDrawer = 'none' | 'system';
export type MorphPanelWindowMode = 'side' | 'floating';
export type MorphAiProvider = 'none' | 'gemini' | 'openai' | 'anthropic' | 'custom';
export type MorphAiAutonomyMode = 'autopilot' | 'review-first';
export type PreferredIde = 'cursor' | 'windsurf' | 'vscode' | 'claude-code';

export interface FloatingBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MorphSettings {
  theme: MorphThemePreference;
  autoAttach: boolean;
  autoStageSafeFixes: boolean;
  defaultOpenDrawer: MorphDefaultDrawer;
  panelWindowMode: MorphPanelWindowMode;
  floatingBounds?: FloatingBounds;
  hasSeenOnboarding: boolean;
  mcpEnabled: boolean;
  tastePresetId: string;
  customTasteRules: string;
  ideProtocol: IdeProtocol;
  preferredIde: PreferredIde;
  repoPath: string;
  mcpPort: number;
  mcpToken: string;
  blockedHosts: string[];
  aiProvider: MorphAiProvider;
  aiApiKey: string;
  aiModel: string;
  aiBaseUrl: string;
  serverBaseUrl?: string;
  aiAutonomyMode: MorphAiAutonomyMode;
}

export const MORPH_SETTINGS_KEY = 'morph_settings_v1';
export const DEFAULT_MCP_PORT = 4567;
export const DEFAULT_CUSTOM_AI_BASE_URL = 'http://localhost:11434/v1';
export const DEFAULT_AI_MODELS: Record<MorphAiProvider, string> = {
  none: '',
  gemini: 'gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-sonnet-latest',
  custom: 'llama3.2-vision',
};

export const DEFAULT_MORPH_SETTINGS: MorphSettings = {
  theme: 'dark',
  autoAttach: true,
  autoStageSafeFixes: false,
  defaultOpenDrawer: 'none',
  panelWindowMode: 'side',
  hasSeenOnboarding: false,
  mcpEnabled: false,
  tastePresetId: 'linear-craft',
  customTasteRules: '',
  ideProtocol: 'cursor',
  preferredIde: 'cursor',
  repoPath: '',
  mcpPort: DEFAULT_MCP_PORT,
  mcpToken: '',
  blockedHosts: [],
  aiProvider: 'none',
  aiApiKey: '',
  aiModel: DEFAULT_AI_MODELS.gemini,
  aiBaseUrl: DEFAULT_CUSTOM_AI_BASE_URL,
  aiAutonomyMode: 'autopilot',
};

const VALID_THEMES = new Set<MorphThemePreference>(['system', 'dark', 'light']);
const VALID_DRAWERS = new Set<MorphDefaultDrawer>(['none', 'system']);
const VALID_WINDOW_MODES = new Set<MorphPanelWindowMode>(['side', 'floating']);
const VALID_IDES = new Set<IdeProtocol>(['vscode', 'cursor', 'windsurf', 'zed']);
const VALID_PREFERRED_IDES = new Set<PreferredIde>(['cursor', 'windsurf', 'vscode', 'claude-code']);
const VALID_AI_PROVIDERS = new Set<MorphAiProvider>(['none', 'gemini', 'openai', 'anthropic', 'custom']);
const VALID_AI_AUTONOMY_MODES = new Set<MorphAiAutonomyMode>(['autopilot', 'review-first']);

const LEGACY_STORAGE_KEYS = {
  theme: 'morph_studio_theme',
  autoAttach: 'morph_auto_attach',
  ideProtocol: 'morph_ide_protocol',
  repoPath: 'morph_repo_path',
  mcpToken: 'morph_mcp_token',
  tasteProfile: 'morph_ai_taste_profile',
} as const;

export function normalizeMcpPort(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw.trim()) : NaN;
  if (!Number.isFinite(num)) return DEFAULT_MCP_PORT;
  const rounded = Math.round(num);
  if (rounded < 1 || rounded > 65535) return DEFAULT_MCP_PORT;
  return rounded;
}

export function normalizeHostEntry(hostOrUrl: string): string {
  const raw = (hostOrUrl || '').trim().toLowerCase();
  if (!raw) return '';
  if (raw.startsWith('*.')) {
    const rest = raw.slice(2).split('/')[0].trim();
    return rest ? `*.${rest}` : '';
  }
  try {
    const parsed = raw.includes('://') ? new URL(raw) : new URL(`http://${raw}`);
    return (parsed.host || parsed.hostname || '').toLowerCase();
  } catch {
    return raw.split('/')[0].replace(/:\/*$/, '').trim();
  }
}

export function extractHostFromUrl(url: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  try {
    return new URL(trimmed).host.toLowerCase();
  } catch {
    return normalizeHostEntry(trimmed);
  }
}

export function normalizeBlockedHosts(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const norm = normalizeHostEntry(item);
    if (norm) unique.add(norm);
  }
  return Array.from(unique);
}

/**
 * Matches exact host (e.g. `localhost:3000`), port-less hostname (e.g. `localhost` matches `localhost:3000`),
 * or wildcard domain (`*.example.com` matches `app.example.com` and `example.com`).
 */
export function isHostBlocked(hostOrUrl: string, blockedHosts: string[]): boolean {
  const targetHost = extractHostFromUrl(hostOrUrl);
  if (!targetHost || !Array.isArray(blockedHosts) || blockedHosts.length === 0) return false;
  const targetHostname = targetHost.includes(':') ? targetHost.split(':')[0] : targetHost;

  for (const entryRaw of blockedHosts) {
    const entry = normalizeHostEntry(entryRaw);
    if (!entry) continue;
    if (entry === targetHost) return true;
    if (entry.startsWith('*.')) {
      const suffix = entry.slice(2);
      if (targetHostname === suffix || targetHostname.endsWith(`.${suffix}`)) return true;
      continue;
    }
    // Port-less entry blocks all ports on that hostname
    if (!entry.includes(':') && targetHostname === entry) return true;
  }
  return false;
}

export function toggleBlockedHost(
  blockedHosts: string[],
  hostOrUrl: string,
  paused: boolean
): string[] {
  const target = normalizeHostEntry(hostOrUrl);
  if (!target) return normalizeBlockedHosts(blockedHosts);
  const current = normalizeBlockedHosts(blockedHosts);
  if (paused) {
    if (current.includes(target)) return current;
    return [...current, target];
  }
  const targetHostname = target.includes(':') ? target.split(':')[0] : target;
  return current.filter((entry) => {
    if (entry === target) return false;
    if (!entry.includes(':') && entry === targetHostname) return false;
    if (entry.startsWith('*.')) {
      const suffix = entry.slice(2);
      if (targetHostname === suffix || targetHostname.endsWith(`.${suffix}`)) return false;
    }
    return true;
  });
}

function normalizeFloatingBounds(raw: unknown): FloatingBounds | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const b = raw as Partial<FloatingBounds>;
  if (
    typeof b.x !== 'number' ||
    typeof b.y !== 'number' ||
    typeof b.width !== 'number' ||
    typeof b.height !== 'number' ||
    !Number.isFinite(b.x) ||
    !Number.isFinite(b.y) ||
    !Number.isFinite(b.width) ||
    !Number.isFinite(b.height)
  ) {
    return undefined;
  }
  return {
    x: Math.round(b.x),
    y: Math.round(b.y),
    width: Math.max(240, Math.round(b.width)),
    height: Math.max(240, Math.round(b.height)),
  };
}

export function normalizeMorphSettings(raw: unknown): MorphSettings {
  const src = raw && typeof raw === 'object' ? (raw as Partial<MorphSettings>) : {};
  const theme = VALID_THEMES.has(src.theme as MorphThemePreference)
    ? (src.theme as MorphThemePreference)
    : DEFAULT_MORPH_SETTINGS.theme;
  const defaultOpenDrawer = VALID_DRAWERS.has(src.defaultOpenDrawer as MorphDefaultDrawer)
    ? (src.defaultOpenDrawer as MorphDefaultDrawer)
    : DEFAULT_MORPH_SETTINGS.defaultOpenDrawer;
  const panelWindowMode = VALID_WINDOW_MODES.has(src.panelWindowMode as MorphPanelWindowMode)
    ? (src.panelWindowMode as MorphPanelWindowMode)
    : DEFAULT_MORPH_SETTINGS.panelWindowMode;
  const floatingBounds = normalizeFloatingBounds(src.floatingBounds);
  const ideProtocol = VALID_IDES.has(src.ideProtocol as IdeProtocol)
    ? (src.ideProtocol as IdeProtocol)
    : DEFAULT_MORPH_SETTINGS.ideProtocol;
  const preferredIde = VALID_PREFERRED_IDES.has(src.preferredIde as PreferredIde)
    ? (src.preferredIde as PreferredIde)
    : DEFAULT_MORPH_SETTINGS.preferredIde;
  const aiProvider = VALID_AI_PROVIDERS.has(src.aiProvider as MorphAiProvider)
    ? (src.aiProvider as MorphAiProvider)
    : DEFAULT_MORPH_SETTINGS.aiProvider;
  const aiModelRaw = typeof src.aiModel === 'string' ? src.aiModel.trim() : '';
  const aiModel = aiModelRaw || DEFAULT_AI_MODELS[aiProvider === 'none' ? 'gemini' : aiProvider];
  const aiBaseUrl = normalizeAiBaseUrl(src.aiBaseUrl);
  const serverBaseUrl = normalizeOptionalServerBaseUrl(src.serverBaseUrl);
  const aiAutonomyMode = VALID_AI_AUTONOMY_MODES.has(src.aiAutonomyMode as MorphAiAutonomyMode)
    ? (src.aiAutonomyMode as MorphAiAutonomyMode)
    : DEFAULT_MORPH_SETTINGS.aiAutonomyMode;

  return {
    theme,
    autoAttach: typeof src.autoAttach === 'boolean' ? src.autoAttach : DEFAULT_MORPH_SETTINGS.autoAttach,
    autoStageSafeFixes:
      typeof src.autoStageSafeFixes === 'boolean'
        ? src.autoStageSafeFixes
        : DEFAULT_MORPH_SETTINGS.autoStageSafeFixes,
    defaultOpenDrawer,
    panelWindowMode,
    ...(floatingBounds ? { floatingBounds } : {}),
    hasSeenOnboarding:
      typeof src.hasSeenOnboarding === 'boolean'
        ? src.hasSeenOnboarding
        : DEFAULT_MORPH_SETTINGS.hasSeenOnboarding,
    mcpEnabled:
      typeof src.mcpEnabled === 'boolean' ? src.mcpEnabled : DEFAULT_MORPH_SETTINGS.mcpEnabled,
    tastePresetId:
      typeof src.tastePresetId === 'string' && src.tastePresetId.trim().length > 0
        ? src.tastePresetId.trim()
        : DEFAULT_MORPH_SETTINGS.tastePresetId,
    customTasteRules:
      typeof src.customTasteRules === 'string' ? src.customTasteRules : DEFAULT_MORPH_SETTINGS.customTasteRules,
    ideProtocol,
    preferredIde,
    repoPath: typeof src.repoPath === 'string' ? src.repoPath : DEFAULT_MORPH_SETTINGS.repoPath,
    mcpPort: normalizeMcpPort(src.mcpPort),
    mcpToken: typeof src.mcpToken === 'string' ? src.mcpToken : DEFAULT_MORPH_SETTINGS.mcpToken,
    blockedHosts: normalizeBlockedHosts(src.blockedHosts),
    aiProvider,
    aiApiKey: typeof src.aiApiKey === 'string' ? src.aiApiKey.trim() : DEFAULT_MORPH_SETTINGS.aiApiKey,
    aiModel,
    aiBaseUrl,
    ...(serverBaseUrl ? { serverBaseUrl } : {}),
    aiAutonomyMode,
  };
}

function normalizeOptionalServerBaseUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
    return `${parsed.protocol}//${parsed.host}${parsed.pathname === '/' ? '' : parsed.pathname}`.replace(/\/+$/, '');
  } catch {
    return undefined;
  }
}

export function normalizeAiBaseUrl(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_CUSTOM_AI_BASE_URL;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_CUSTOM_AI_BASE_URL;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return DEFAULT_CUSTOM_AI_BASE_URL;
    }
    return trimmed;
  } catch {
    return DEFAULT_CUSTOM_AI_BASE_URL;
  }
}

export function resolveEffectiveTheme(
  preference: MorphThemePreference,
  systemPrefersDark?: boolean
): 'dark' | 'light' {
  if (preference === 'dark' || preference === 'light') return preference;
  if (typeof systemPrefersDark === 'boolean') return systemPrefersDark ? 'dark' : 'light';
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'dark';
}

export function buildMcpEndpoints(port: number = DEFAULT_MCP_PORT) {
  const safePort = normalizeMcpPort(port);
  const httpBase = `http://127.0.0.1:${safePort}`;
  const wsUrl = `ws://127.0.0.1:${safePort}`;
  return {
    port: safePort,
    httpBase,
    wsUrl,
    healthUrl: `${httpBase}/health`,
    scanUrl: `${httpBase}/api/scan`,
    uiEditsUrl: `${httpBase}/api/ui-edits`,
    mcpCallUrl: `${httpBase}/api/mcp-call`,
  };
}

export function buildMcpConfigJson(opts: {
  repoPath?: string;
  mcpToken?: string;
  mcpPort?: number;
}): string {
  const normalizedRepo = (opts.repoPath || '').trim().replace(/[\\/]+$/, '');
  const mcpScriptArg = normalizedRepo
    ? `${normalizedRepo}/mcp-server/morph-mcp.mjs`
    : '<path-to-morph>/mcp-server/morph-mcp.mjs';
  const env: Record<string, string> = {};
  if (opts.mcpToken?.trim()) {
    env.MORPH_TOKEN = opts.mcpToken.trim();
  } else {
    env.MORPH_NO_AUTH = '1';
  }
  const safePort = normalizeMcpPort(opts.mcpPort);
  if (safePort !== DEFAULT_MCP_PORT) {
    env.MORPH_PORT = String(safePort);
  }
  return JSON.stringify(
    {
      mcpServers: {
        morph: {
          command: 'node',
          args: [mcpScriptArg],
          env,
        },
      },
    },
    null,
    2
  );
}

function hasChromeStorageLocal(): boolean {
  return (
    typeof chrome !== 'undefined' &&
    typeof chrome.storage?.local?.get === 'function' &&
    typeof chrome.storage?.local?.set === 'function'
  );
}

function isUntrustedHostPageContext(): boolean {
  if (typeof window === 'undefined' || !window.location) return false;
  const proto = window.location.protocol;
  return proto === 'http:' || proto === 'https:';
}

function readLegacyFromLocalStorage(options?: { includeSensitive?: boolean }): Partial<MorphSettings> {
  const includeSensitive = options?.includeSensitive ?? true;
  const patch: Partial<MorphSettings> = {};
  if (typeof localStorage === 'undefined') return patch;
  try {
    const legacyTheme = localStorage.getItem(LEGACY_STORAGE_KEYS.theme);
    if (legacyTheme === 'light' || legacyTheme === 'dark' || legacyTheme === 'system') {
      patch.theme = legacyTheme;
    }
    const legacyAutoAttach = localStorage.getItem(LEGACY_STORAGE_KEYS.autoAttach);
    if (legacyAutoAttach === 'true' || legacyAutoAttach === 'false') {
      patch.autoAttach = legacyAutoAttach === 'true';
    }
    const legacyIde = localStorage.getItem(LEGACY_STORAGE_KEYS.ideProtocol);
    if (legacyIde && VALID_IDES.has(legacyIde as IdeProtocol)) {
      patch.ideProtocol = legacyIde as IdeProtocol;
    }
    if (includeSensitive) {
      const legacyRepo = localStorage.getItem(LEGACY_STORAGE_KEYS.repoPath);
      if (legacyRepo) patch.repoPath = legacyRepo;
      const legacyToken = localStorage.getItem(LEGACY_STORAGE_KEYS.mcpToken);
      if (legacyToken) patch.mcpToken = legacyToken;
    }
    const legacyTasteRaw = localStorage.getItem(LEGACY_STORAGE_KEYS.tasteProfile);
    if (legacyTasteRaw) {
      const parsed = JSON.parse(legacyTasteRaw) as { preset?: unknown };
      if (typeof parsed?.preset === 'string' && parsed.preset.trim()) {
        patch.tastePresetId = parsed.preset.trim();
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return patch;
}

async function readMorphSettings(persistMigration: boolean): Promise<MorphSettings> {
  if (hasChromeStorageLocal()) {
    const includeSensitive = !isUntrustedHostPageContext();
    try {
      const data = await chrome.storage.local.get([
        MORPH_SETTINGS_KEY,
        LEGACY_STORAGE_KEYS.autoAttach,
        LEGACY_STORAGE_KEYS.theme,
      ]);
      const existing = data?.[MORPH_SETTINGS_KEY];
      if (existing && typeof existing === 'object') {
        return normalizeMorphSettings(existing);
      }

      // First-time migration from legacy chrome.storage + safe localStorage keys
      const migratedPatch: Partial<MorphSettings> = {
        ...readLegacyFromLocalStorage({ includeSensitive }),
      };
      if (typeof data?.[LEGACY_STORAGE_KEYS.autoAttach] === 'boolean') {
        migratedPatch.autoAttach = data[LEGACY_STORAGE_KEYS.autoAttach];
      }
      const storedTheme = data?.[LEGACY_STORAGE_KEYS.theme];
      if (storedTheme === 'light' || storedTheme === 'dark' || storedTheme === 'system') {
        migratedPatch.theme = storedTheme;
      }

      const migrated = normalizeMorphSettings({
        ...DEFAULT_MORPH_SETTINGS,
        ...migratedPatch,
      });
      if (persistMigration) {
        await chrome.storage.local.set({ [MORPH_SETTINGS_KEY]: migrated });
      }
      return migrated;
    } catch {
      return normalizeMorphSettings({
        ...DEFAULT_MORPH_SETTINGS,
        ...readLegacyFromLocalStorage({ includeSensitive }),
      });
    }
  }

  // Fallback for tests or non-extension environments without chrome.storage.local
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(MORPH_SETTINGS_KEY);
      if (raw) return normalizeMorphSettings(JSON.parse(raw));
    } catch {
      // Ignore malformed JSON
    }
    return normalizeMorphSettings({
      ...DEFAULT_MORPH_SETTINGS,
      ...readLegacyFromLocalStorage(),
    });
  }

  return { ...DEFAULT_MORPH_SETTINGS };
}

export async function loadMorphSettings(): Promise<MorphSettings> {
  return readMorphSettings(true);
}

export async function saveMorphSettings(patch: Partial<MorphSettings>): Promise<MorphSettings> {
  const current = await readMorphSettings(false);
  const next = normalizeMorphSettings({ ...current, ...patch });

  if (hasChromeStorageLocal()) {
    try {
      await chrome.storage.local.set({ [MORPH_SETTINGS_KEY]: next });
    } catch {
      // Ignore quota / teardown errors
    }
    return next;
  }

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(MORPH_SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  return next;
}

export function subscribeMorphSettings(
  cb: (settings: MorphSettings, prev: MorphSettings) => void
): () => void {
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged?.addListener) {
    return () => undefined;
  }
  const listener = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string
  ) => {
    if (areaName !== 'local') return;
    const change = changes[MORPH_SETTINGS_KEY];
    if (!change || change.newValue === undefined) return;
    const next = normalizeMorphSettings(change.newValue);
    const prev = normalizeMorphSettings(change.oldValue);
    cb(next, prev);
  };
  chrome.storage.onChanged.addListener(listener);
  return () => {
    try {
      chrome.storage.onChanged.removeListener(listener);
    } catch {
      // Ignore listener teardown errors
    }
  };
}
