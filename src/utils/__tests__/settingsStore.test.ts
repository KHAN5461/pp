import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_AI_MODELS,
  DEFAULT_CUSTOM_AI_BASE_URL,
  DEFAULT_MCP_PORT,
  DEFAULT_MORPH_SETTINGS,
  MORPH_SETTINGS_KEY,
  buildMcpConfigJson,
  buildMcpEndpoints,
  isHostBlocked,
  loadMorphSettings,
  normalizeAiBaseUrl,
  normalizeBlockedHosts,
  normalizeMcpPort,
  normalizeMorphSettings,
  resolveEffectiveTheme,
  saveMorphSettings,
  subscribeMorphSettings,
  toggleBlockedHost,
} from '../settingsStore';

function createMemoryStorage() {
  const data = new Map<string, unknown>();
  const listeners = new Set<(changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void>();

  return {
    data,
    chrome: {
      storage: {
        local: {
          get: vi.fn(async (keys?: string | string[] | null) => {
            if (!keys) {
              return Object.fromEntries(data.entries());
            }
            const list = typeof keys === 'string' ? [keys] : keys;
            const out: Record<string, unknown> = {};
            for (const k of list) {
              if (data.has(k)) out[k] = data.get(k);
            }
            return out;
          }),
          set: vi.fn(async (items: Record<string, unknown>) => {
            const changes: Record<string, { oldValue?: unknown; newValue?: unknown }> = {};
            for (const [k, v] of Object.entries(items)) {
              changes[k] = { oldValue: data.get(k), newValue: v };
              data.set(k, v);
            }
            for (const fn of listeners) fn(changes, 'local');
          }),
        },
        onChanged: {
          addListener: vi.fn((fn: (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void) => {
            listeners.add(fn);
          }),
          removeListener: vi.fn((fn: (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void) => {
            listeners.delete(fn);
          }),
        },
      },
    },
  };
}

function createMemoryLocalStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, val: string) => {
      store.set(key, String(val));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

describe('settingsStore', () => {
  beforeEach(() => {
    const g = globalThis as unknown as {
      chrome?: unknown;
      localStorage?: unknown;
    };
    g.chrome = undefined;
    g.localStorage = createMemoryLocalStorage();
  });

  it('returns safe defaults when storage is empty', async () => {
    const mem = createMemoryStorage();
    (globalThis as unknown as { chrome: unknown }).chrome = mem.chrome;

    const settings = await loadMorphSettings();
    expect(settings).toEqual(DEFAULT_MORPH_SETTINGS);
    expect(settings.mcpPort).toBe(4567);
    expect(settings.mcpEnabled).toBe(false);
    expect(settings.panelWindowMode).toBe('side');
    expect(settings.hasSeenOnboarding).toBe(false);
    expect(settings.blockedHosts).toEqual([]);
  });

  it('normalizes invalid fields and clamps mcpPort to valid range', () => {
    expect(normalizeMcpPort(8080)).toBe(8080);
    expect(normalizeMcpPort('9123')).toBe(9123);
    expect(normalizeMcpPort(0)).toBe(DEFAULT_MCP_PORT);
    expect(normalizeMcpPort(99999)).toBe(DEFAULT_MCP_PORT);
    expect(normalizeMcpPort('abc')).toBe(DEFAULT_MCP_PORT);

    const normalized = normalizeMorphSettings({
      theme: 'neon' as 'dark',
      defaultOpenDrawer: 'invalid' as 'none',
      ideProtocol: 'sublime' as 'cursor',
      mcpPort: -5,
      tastePresetId: '   ',
      blockedHosts: ['  LOCALHOST:3000 ', 'http://example.com/path', 'localhost:3000', ''],
    });
    expect(normalized.theme).toBe(DEFAULT_MORPH_SETTINGS.theme);
    expect(normalized.defaultOpenDrawer).toBe('none');
    expect(normalized.ideProtocol).toBe('cursor');
    expect(normalized.mcpPort).toBe(DEFAULT_MCP_PORT);
    expect(normalized.tastePresetId).toBe('linear-craft');
    expect(normalized.blockedHosts).toEqual(['localhost:3000', 'example.com']);
  });

  it('patches settings and notifies chrome.storage.onChanged subscribers', async () => {
    const mem = createMemoryStorage();
    (globalThis as unknown as { chrome: unknown }).chrome = mem.chrome;

    const listener = vi.fn();
    const unsub = subscribeMorphSettings(listener);

    const saved = await saveMorphSettings({
      theme: 'light',
      mcpPort: 5555,
      ideProtocol: 'zed',
      repoPath: '/Users/dev/app',
    });

    expect(saved.theme).toBe('light');
    expect(saved.mcpPort).toBe(5555);
    expect(saved.ideProtocol).toBe('zed');
    expect(saved.repoPath).toBe('/Users/dev/app');
    expect(saved.autoAttach).toBe(true); // preserved

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0][0].mcpPort).toBe(5555);

    unsub();
    await saveMorphSettings({ mcpEnabled: true });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('persists panelWindowMode, floatingBounds, and hasSeenOnboarding', async () => {
    const mem = createMemoryStorage();
    (globalThis as unknown as { chrome: unknown }).chrome = mem.chrome;

    const saved = await saveMorphSettings({
      panelWindowMode: 'floating',
      floatingBounds: { x: 40, y: 80, width: 320, height: 520 },
      hasSeenOnboarding: true,
    });
    expect(saved.panelWindowMode).toBe('floating');
    expect(saved.floatingBounds).toEqual({ x: 40, y: 80, width: 320, height: 520 });
    expect(saved.hasSeenOnboarding).toBe(true);

    const reloaded = await loadMorphSettings();
    expect(reloaded.panelWindowMode).toBe('floating');
    expect(reloaded.floatingBounds).toEqual({ x: 40, y: 80, width: 320, height: 520 });
    expect(reloaded.hasSeenOnboarding).toBe(true);
  });

  it('migrates legacy chrome.storage and localStorage keys on first load', async () => {
    const mem = createMemoryStorage();
    mem.data.set('morph_auto_attach', false);
    mem.data.set('morph_studio_theme', 'light');
    (globalThis as unknown as { chrome: unknown }).chrome = mem.chrome;

    localStorage.setItem('morph_ide_protocol', 'windsurf');
    localStorage.setItem('morph_repo_path', '/work/my-app');
    localStorage.setItem('morph_mcp_token', 'tok_123');
    localStorage.setItem('morph_ai_taste_profile', JSON.stringify({ preset: 'vercel-mono' }));

    const settings = await loadMorphSettings();
    expect(settings.autoAttach).toBe(false);
    expect(settings.theme).toBe('light');
    expect(settings.ideProtocol).toBe('windsurf');
    expect(settings.repoPath).toBe('/work/my-app');
    expect(settings.mcpToken).toBe('tok_123');
    expect(settings.tastePresetId).toBe('vercel-mono');
    expect(mem.data.has(MORPH_SETTINGS_KEY)).toBe(true);
  });

  it('matches blockedHosts across exact host:port, port-less hostname, and wildcards', () => {
    const blocked = normalizeBlockedHosts(['localhost:3000', 'staging.internal', '*.example.com']);

    expect(isHostBlocked('http://localhost:3000/dashboard', blocked)).toBe(true);
    expect(isHostBlocked('http://localhost:5173/', blocked)).toBe(false);
    expect(isHostBlocked('http://staging.internal:8080/login', blocked)).toBe(true);
    expect(isHostBlocked('https://app.example.com/pricing', blocked)).toBe(true);
    expect(isHostBlocked('https://example.com', blocked)).toBe(true);
    expect(isHostBlocked('https://notexample.com', blocked)).toBe(false);
    expect(isHostBlocked('https://vercel.app', blocked)).toBe(false);
  });

  it('adds and removes hosts via toggleBlockedHost cleanly', () => {
    let list: string[] = [];
    list = toggleBlockedHost(list, 'http://localhost:3000/settings', true);
    expect(list).toEqual(['localhost:3000']);

    list = toggleBlockedHost(list, 'localhost:3000', true);
    expect(list).toEqual(['localhost:3000']);

    list = toggleBlockedHost(list, '*.preview.dev', true);
    expect(list).toEqual(['localhost:3000', '*.preview.dev']);

    list = toggleBlockedHost(list, 'https://branch.preview.dev/app', false);
    expect(list).toEqual(['localhost:3000']);

    list = toggleBlockedHost(list, 'http://localhost:3000/', false);
    expect(list).toEqual([]);
  });

  it('resolves effective theme and builds MCP endpoints & config JSON', () => {
    expect(resolveEffectiveTheme('dark', false)).toBe('dark');
    expect(resolveEffectiveTheme('light', true)).toBe('light');
    expect(resolveEffectiveTheme('system', true)).toBe('dark');
    expect(resolveEffectiveTheme('system', false)).toBe('light');

    const endpoints = buildMcpEndpoints(4888);
    expect(endpoints.healthUrl).toBe('http://127.0.0.1:4888/health');
    expect(endpoints.wsUrl).toBe('ws://127.0.0.1:4888');
    expect(endpoints.scanUrl).toBe('http://127.0.0.1:4888/api/scan');

    const parsed = JSON.parse(
      buildMcpConfigJson({
        repoPath: '/Users/me/morph/',
        mcpToken: 'secret-tok',
        mcpPort: 4888,
      })
    );
    expect(parsed.mcpServers.morph.args).toEqual(['/Users/me/morph/mcp-server/morph-mcp.mjs']);
    expect(parsed.mcpServers.morph.env).toEqual({
      MORPH_TOKEN: 'secret-tok',
      MORPH_PORT: '4888',
    });

    const parsedDefault = JSON.parse(buildMcpConfigJson({}));
    expect(parsedDefault.mcpServers.morph.env).toEqual({ MORPH_NO_AUTH: '1' });
  });

  it('defaults, normalizes, and persists BYOK AI provider settings', async () => {
    const mem = createMemoryStorage();
    (globalThis as unknown as { chrome: unknown }).chrome = mem.chrome;

    const initial = await loadMorphSettings();
    expect(initial.aiProvider).toBe('none');
    expect(initial.aiApiKey).toBe('');
    expect(initial.aiModel).toBe(DEFAULT_AI_MODELS.gemini);

    const normalized = normalizeMorphSettings({
      aiProvider: 'unknown-provider',
      aiApiKey: '  sk-test-123  ',
      aiModel: '   ',
    });
    expect(normalized.aiProvider).toBe('none');
    expect(normalized.aiApiKey).toBe('sk-test-123');
    expect(normalized.aiModel).toBe(DEFAULT_AI_MODELS.gemini);

    const legacyLocal = normalizeMorphSettings({ aiProvider: 'local' });
    expect(legacyLocal.aiProvider).toBe('none');

    const saved = await saveMorphSettings({
      aiProvider: 'anthropic',
      aiModel: DEFAULT_AI_MODELS.anthropic,
      aiApiKey: 'sk-ant-demo',
    });
    expect(saved.aiProvider).toBe('anthropic');
    expect(saved.aiModel).toBe('claude-3-5-sonnet-latest');
    expect(saved.aiApiKey).toBe('sk-ant-demo');
  });

  it('supports custom OpenAI-compatible provider with backward-compatible aiBaseUrl default', async () => {
    const mem = createMemoryStorage();
    // Simulate legacy record missing aiBaseUrl
    mem.data.set(MORPH_SETTINGS_KEY, {
      theme: 'dark',
      aiProvider: 'openai',
      aiApiKey: 'sk-old',
      aiModel: 'gpt-4o-mini',
    });
    (globalThis as unknown as { chrome: unknown }).chrome = mem.chrome;

    const loaded = await loadMorphSettings();
    expect(loaded.aiProvider).toBe('openai');
    expect(loaded.aiBaseUrl).toBe(DEFAULT_CUSTOM_AI_BASE_URL);

    expect(normalizeAiBaseUrl('http://localhost:11434/v1///')).toBe('http://localhost:11434/v1');
    expect(normalizeAiBaseUrl('ftp://invalid.host/v1')).toBe(DEFAULT_CUSTOM_AI_BASE_URL);
    expect(normalizeAiBaseUrl('')).toBe(DEFAULT_CUSTOM_AI_BASE_URL);

    const custom = await saveMorphSettings({
      aiProvider: 'custom',
      aiBaseUrl: 'https://openrouter.ai/api/v1/',
      aiModel: 'qwen2.5-coder',
      aiApiKey: '',
    });
    expect(custom.aiProvider).toBe('custom');
    expect(custom.aiBaseUrl).toBe('https://openrouter.ai/api/v1');
    expect(custom.aiModel).toBe('qwen2.5-coder');
    expect(custom.aiApiKey).toBe('');
  });

  it('defaults, normalizes, and persists aiAutonomyMode', async () => {
    const mem = createMemoryStorage();
    (globalThis as unknown as { chrome: unknown }).chrome = mem.chrome;

    const initial = await loadMorphSettings();
    expect(initial.aiAutonomyMode).toBe('autopilot');

    const normalized = normalizeMorphSettings({ aiAutonomyMode: 'yolo' as 'autopilot' });
    expect(normalized.aiAutonomyMode).toBe('autopilot');

    const saved = await saveMorphSettings({ aiAutonomyMode: 'review-first' });
    expect(saved.aiAutonomyMode).toBe('review-first');

    const reloaded = await loadMorphSettings();
    expect(reloaded.aiAutonomyMode).toBe('review-first');
  });
});
