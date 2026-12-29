import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Eraser,
  Eye,
  EyeOff,
  LayoutPanelLeft,
  Loader2,
  Moon,
  PictureInPicture2,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Wifi,
  type LucideIcon,
} from 'lucide-react';
import { testAiConnection } from '../core/ai/aiClient';
import { IDE_PROTOCOL_OPTIONS } from '../utils/ideLinks';
import { copyToClipboardSafe } from '../utils/download';
import {
  DEFAULT_AI_MODELS,
  DEFAULT_CUSTOM_AI_BASE_URL,
  type MorphAiAutonomyMode,
  type MorphAiProvider,
  type MorphPanelWindowMode,
  type MorphSettings,
  buildMcpConfigJson,
  normalizeAiBaseUrl,
  normalizeMcpPort,
  resolveEffectiveTheme,
} from '../utils/settingsStore';
import type { McpHealthStatus } from './PopupHome';

interface PopupSettingsProps {
  isDark: boolean;
  settings: MorphSettings;
  canControlSite: boolean;
  mcpHealth: McpHealthStatus;
  onUpdateSettings: (patch: Partial<MorphSettings>) => void;
  onTestMcpConnection: () => void;
  onClearSiteOverrides: () => void;
}

type SettingsTab = 'general' | 'ai';

const AI_PROVIDER_OPTIONS: Array<{ id: MorphAiProvider; label: string }> = [
  { id: 'none', label: 'Local' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'anthropic', label: 'Claude' },
  { id: 'custom', label: 'Custom' },
];

const AI_PROVIDER_ORIGINS: Partial<Record<Exclude<MorphAiProvider, 'none'>, string>> = {
  gemini: 'https://generativelanguage.googleapis.com/*',
  openai: 'https://api.openai.com/*',
  anthropic: 'https://api.anthropic.com/*',
};

const AI_PROVIDER_DISPLAY_NAMES: Record<Exclude<MorphAiProvider, 'none'>, string> = {
  gemini: 'Gemini',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  custom: 'Custom / Local',
};

const GEMINI_MODEL_PRESETS: Array<{ id: string; label: string; hint: string }> = [
  { id: 'gemini-2.5-flash', label: 'Fast', hint: '2.5 Flash' },
  { id: 'gemini-2.5-pro', label: 'Deep', hint: '2.5 Pro' },
];

function resolveCustomHostOrigin(baseUrl: string): { origin: string | null; isLocalhost: boolean } {
  const safeUrl = normalizeAiBaseUrl(baseUrl || DEFAULT_CUSTOM_AI_BASE_URL);
  try {
    const parsed = new URL(safeUrl);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {
      return { origin: null, isLocalhost: true };
    }
    return { origin: `${parsed.protocol}//${parsed.hostname}/*`, isLocalhost: false };
  } catch {
    return { origin: null, isLocalhost: true };
  }
}

export const PopupSettings: React.FC<PopupSettingsProps> = ({
  isDark,
  settings,
  canControlSite,
  mcpHealth,
  onUpdateSettings,
  onTestMcpConnection,
  onClearSiteOverrides,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [showAiKey, setShowAiKey] = useState(false);
  const [portDraft, setPortDraft] = useState(String(settings.mcpPort));
  const [copiedConfig, setCopiedConfig] = useState(false);
  const [clearedDone, setClearedDone] = useState(false);
  const [testedOnce, setTestedOnce] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState(settings.aiApiKey);
  const [baseUrlDraft, setBaseUrlDraft] = useState(settings.aiBaseUrl || DEFAULT_CUSTOM_AI_BASE_URL);
  const [apiPermStatus, setApiPermStatus] = useState<'checking' | 'granted' | 'needed' | 'unsupported'>('checking');
  const [keySavedFlash, setKeySavedFlash] = useState(false);
  const [aiTestStatus, setAiTestStatus] = useState<
    | { state: 'idle' }
    | { state: 'testing' }
    | { state: 'ok'; model: string }
    | { state: 'error'; error: string }
  >({ state: 'idle' });

  useEffect(() => {
    setApiKeyDraft(settings.aiApiKey);
  }, [settings.aiApiKey]);

  useEffect(() => {
    setAiTestStatus({ state: 'idle' });
  }, [settings.aiProvider, settings.aiModel]);

  useEffect(() => {
    setBaseUrlDraft(settings.aiBaseUrl || DEFAULT_CUSTOM_AI_BASE_URL);
  }, [settings.aiBaseUrl]);

  useEffect(() => {
    if (settings.aiProvider === 'none') {
      setApiPermStatus('granted');
      return;
    }
    const origin =
      settings.aiProvider === 'custom'
        ? (() => {
            const info = resolveCustomHostOrigin(settings.aiBaseUrl);
            return info.isLocalhost ? null : info.origin;
          })()
        : AI_PROVIDER_ORIGINS[settings.aiProvider] ?? null;

    if (!origin) {
      setApiPermStatus('granted');
      return;
    }
    if (typeof chrome === 'undefined' || !chrome.permissions?.contains) {
      setApiPermStatus('unsupported');
      return;
    }
    let cancelled = false;
    setApiPermStatus('checking');
    chrome.permissions.contains({ origins: [origin] }, (has) => {
      if (cancelled) return;
      setApiPermStatus(has ? 'granted' : 'needed');
    });
    return () => {
      cancelled = true;
    };
  }, [settings.aiProvider, settings.aiBaseUrl]);

  const requestProviderPermission = async (provider: Exclude<MorphAiProvider, 'none'>) => {
    const origin =
      provider === 'custom'
        ? (() => {
            const info = resolveCustomHostOrigin(baseUrlDraft);
            return info.isLocalhost ? null : info.origin;
          })()
        : AI_PROVIDER_ORIGINS[provider] ?? null;

    if (!origin) {
      setApiPermStatus('granted');
      return;
    }
    if (typeof chrome === 'undefined' || !chrome.permissions?.contains || !chrome.permissions?.request) {
      return;
    }
    try {
      const already = await chrome.permissions.contains({ origins: [origin] });
      if (already) {
        setApiPermStatus('granted');
        return;
      }
      const granted = await chrome.permissions.request({ origins: [origin] });
      setApiPermStatus(granted ? 'granted' : 'needed');
    } catch {
      setApiPermStatus('needed');
    }
  };

  const handleSaveApiKey = async () => {
    if (settings.aiProvider === 'none') return;
    onUpdateSettings({
      aiApiKey: apiKeyDraft.trim(),
      ...(settings.aiProvider === 'custom' ? { aiBaseUrl: normalizeAiBaseUrl(baseUrlDraft) } : {}),
    });
    await requestProviderPermission(settings.aiProvider);
    setKeySavedFlash(true);
    window.setTimeout(() => setKeySavedFlash(false), 1600);
  };

  const handleTestAiKey = async () => {
    if (settings.aiProvider === 'none') return;
    const key = apiKeyDraft.trim();
    if (!key && settings.aiProvider !== 'custom' && settings.aiProvider !== 'gemini') return;
    setAiTestStatus({ state: 'testing' });
    if (settings.aiProvider !== 'gemini' || key) {
      await requestProviderPermission(settings.aiProvider);
    }
    const res = await testAiConnection({
      aiProvider: settings.aiProvider,
      aiApiKey: key,
      aiModel: settings.aiModel,
      aiBaseUrl: settings.aiProvider === 'custom' ? normalizeAiBaseUrl(baseUrlDraft) : undefined,
    });
    if (res.ok) {
      setAiTestStatus({ state: 'ok', model: res.model });
    } else {
      setAiTestStatus({ state: 'error', error: res.error });
    }
  };

  const effectiveTheme = resolveEffectiveTheme(settings.theme);
  const cardBg = isDark ? 'bg-[#17181E]' : 'bg-[#FFFFFF]';
  const inputBg = isDark
    ? 'bg-[#21242D] border-transparent text-[#F4F3EF] placeholder:text-[#7C8598] [color-scheme:dark]'
    : 'bg-[#ECEEF3] border-transparent text-[#14161B] placeholder:text-[#7A8191] [color-scheme:light]';
  const mutedText = isDark ? 'text-[#BAC0CC]' : 'text-[#4A505E]';
  const segTrack = isDark ? 'bg-[#21242D]' : 'bg-[#ECEEF3]';
  const segActive = isDark ? 'bg-[#1E3A8A] text-[#DBEAFE]' : 'bg-[#DBEAFE] text-[#1E3A8A]';
  const focusRing =
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-1 ' +
    (isDark ? 'focus-visible:ring-offset-[#17181E]' : 'focus-visible:ring-offset-white');

  const handleCopyConfig = async () => {
    const json = buildMcpConfigJson({
      repoPath: settings.repoPath,
      mcpToken: settings.mcpToken,
      mcpPort: settings.mcpPort,
    });
    const ok = await copyToClipboardSafe(json);
    if (ok) {
      setCopiedConfig(true);
      window.setTimeout(() => setCopiedConfig(false), 1600);
    }
  };

  const renderSwitch = (checked: boolean, label: string, onToggle: () => void, disabled = false) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={`relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full p-0.5 transition-colors disabled:opacity-40 ${focusRing} ${
        checked ? 'bg-[#2563EB]' : isDark ? 'bg-[#282C38]' : 'bg-[#D4D1C8]'
      }`}
    >
      <span
        className={`flex h-3.5 w-3.5 items-center justify-center rounded-full bg-white text-[#2563EB] transition-transform ${
          checked ? 'translate-x-3.5' : 'translate-x-0'
        }`}
      >
        {checked && <Check className="h-2 w-2" strokeWidth={2.5} />}
      </span>
    </button>
  );

  return (
    <div
      className="flex max-h-[520px] flex-col gap-2.5 overflow-y-auto pr-0.5 [isolation:isolate] [scrollbar-width:thin]"
      style={{
        scrollbarColor: isDark ? '#2E3342 transparent' : '#CFCBC0 transparent',
      }}
    >
      {/* 2 Clean Tabs: General | AI */}
      <div
        role="tablist"
        aria-label="Settings sections"
        className={`grid shrink-0 grid-cols-2 gap-0.5 rounded-full p-1 text-[11px] ${segTrack}`}
      >
        {(
          [
            ['general', 'General'],
            ['ai', 'AI'],
          ] as Array<[SettingsTab, string]>
        ).map(([id, label]) => {
          const selected = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(id)}
              className={`rounded-full py-1.5 font-semibold transition-all duration-150 ${focusRing} ${
                selected ? segActive : `${mutedText} hover:text-current`
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {activeTab === 'general' && (
        <>
          {/* Theme & Inspector Dock */}
          <section className={`flex shrink-0 flex-col gap-2.5 rounded-[16px] p-3 ${cardBg}`}>
            <div className="flex items-center justify-between gap-2">
              <span className={`text-[11px] font-medium ${mutedText}`}>Theme</span>
              <div className={`grid grid-cols-2 gap-0.5 rounded-full p-0.5 text-[11px] ${segTrack}`}>
                {(
                  [
                    ['dark', 'Dark', Moon],
                    ['light', 'Light', Sun],
                  ] as Array<['dark' | 'light', string, LucideIcon]>
                ).map(([id, label, Icon]) => {
                  const selected = effectiveTheme === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onUpdateSettings({ theme: id })}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1 font-medium transition-all duration-150 active:scale-[0.97] ${focusRing} ${
                        selected ? segActive : `${mutedText} hover:text-current`
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className={`text-[11px] font-medium ${mutedText}`}>Inspector Dock</span>
              <div className={`grid grid-cols-2 gap-0.5 rounded-full p-0.5 text-[11px] ${segTrack}`}>
                {(
                  [
                    ['side', 'Side', LayoutPanelLeft],
                    ['floating', 'Float', PictureInPicture2],
                  ] as Array<[MorphPanelWindowMode, string, LucideIcon]>
                ).map(([id, label, Icon]) => {
                  const selected = settings.panelWindowMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onUpdateSettings({ panelWindowMode: id })}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1 font-medium whitespace-nowrap transition-all duration-150 active:scale-[0.97] ${focusRing} ${
                        selected ? segActive : `${mutedText} hover:text-current`
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Collapsed Advanced Disclosure */}
          <section className={`shrink-0 overflow-hidden rounded-[16px] ${cardBg}`}>
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              aria-expanded={showAdvanced}
              className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition-colors ${focusRing}`}
            >
              <span className="text-[12px] font-semibold tracking-tight">Advanced</span>
              <span className="flex items-center gap-1.5">
                {settings.mcpEnabled && (
                  <span className={`rounded-full px-2 py-0.5 font-mono text-[11px] ${segTrack} ${mutedText}`}>
                    {mcpHealth === 'online' ? 'MCP On' : `:${settings.mcpPort}`}
                  </span>
                )}
                <ChevronDown
                  className={`h-4 w-4 transition-transform duration-200 ${mutedText} ${
                    showAdvanced ? 'rotate-180' : ''
                  }`}
                  strokeWidth={1.75}
                />
              </span>
            </button>

            {showAdvanced && (
              <div className="flex flex-col gap-3 px-3 pb-3 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-medium">Auto-stage low-risk fixes</p>
                    <p className={`truncate text-[11px] ${mutedText}`}>
                      Contrast, 44px tap targets &amp; nowrap only
                    </p>
                  </div>
                  {renderSwitch(
                    Boolean(settings.autoStageSafeFixes),
                    'Auto-stage low-risk fixes',
                    () => onUpdateSettings({ autoStageSafeFixes: !settings.autoStageSafeFixes })
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[11px] ${mutedText}`}>Auto-attach on localhost</span>
                  {renderSwitch(settings.autoAttach, 'Auto-attach on localhost', () =>
                    onUpdateSettings({ autoAttach: !settings.autoAttach })
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-medium">MCP Bridge</p>
                    <p className={`truncate text-[11px] ${mutedText}`}>
                      Optional sync with local coding agents
                    </p>
                  </div>
                  {renderSwitch(settings.mcpEnabled, 'Enable local MCP Bridge', () =>
                    onUpdateSettings({ mcpEnabled: !settings.mcpEnabled })
                  )}
                </div>

                {settings.mcpEnabled && (
                  <>
                    <div className={`grid grid-cols-4 gap-0.5 rounded-full p-0.5 text-[11px] ${segTrack}`}>
                      {IDE_PROTOCOL_OPTIONS.map((ide) => (
                        <button
                          key={ide.id}
                          type="button"
                          aria-pressed={settings.ideProtocol === ide.id}
                          onClick={() => onUpdateSettings({ ideProtocol: ide.id })}
                          className={`rounded-full py-1 font-medium whitespace-nowrap transition-all duration-150 ${focusRing} ${
                            settings.ideProtocol === ide.id ? segActive : `${mutedText} hover:text-current`
                          }`}
                        >
                          {ide.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-[78px_1fr] gap-2">
                      <div className="flex flex-col gap-1">
                        <label htmlFor="morph-mcp-port" className={`text-[11px] ${mutedText}`}>
                          Port
                        </label>
                        <input
                          id="morph-mcp-port"
                          type="number"
                          min={1}
                          max={65535}
                          value={portDraft}
                          onChange={(e) => {
                            setPortDraft(e.target.value);
                            const parsed = Number(e.target.value);
                            if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535) {
                              onUpdateSettings({ mcpPort: parsed });
                            }
                          }}
                          onBlur={() => {
                            const safe = normalizeMcpPort(portDraft);
                            setPortDraft(String(safe));
                            onUpdateSettings({ mcpPort: safe });
                          }}
                          className={`h-8 w-full rounded-lg border px-2 font-mono text-[11px] outline-none tabular-nums ${inputBg} ${focusRing}`}
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <label htmlFor="morph-mcp-token" className={`text-[11px] ${mutedText}`}>
                          Token
                        </label>
                        <div className="relative flex items-center">
                          <input
                            id="morph-mcp-token"
                            type={showToken ? 'text' : 'password'}
                            value={settings.mcpToken}
                            onChange={(e) => onUpdateSettings({ mcpToken: e.target.value })}
                            placeholder="Optional token"
                            className={`h-8 w-full rounded-lg border pl-2 pr-7 font-mono text-[11px] outline-none ${inputBg} ${focusRing}`}
                          />
                          <button
                            type="button"
                            aria-label={showToken ? 'Hide MCP token' : 'Show MCP token'}
                            onClick={() => setShowToken((v) => !v)}
                            className={`absolute right-1.5 rounded p-0.5 ${mutedText} hover:text-current ${focusRing}`}
                          >
                            {showToken ? (
                              <EyeOff className="h-3.5 w-3.5" strokeWidth={1.75} />
                            ) : (
                              <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={mcpHealth === 'checking'}
                        onClick={() => {
                          setTestedOnce(true);
                          onTestMcpConnection();
                        }}
                        className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-full px-3 text-[11px] font-medium transition-all duration-150 disabled:opacity-50 ${focusRing} ${
                          mcpHealth === 'online'
                            ? isDark
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-emerald-100 text-emerald-800'
                            : isDark
                              ? 'bg-[#21242D] text-[#F4F3EF] hover:bg-[#2A2E3A]'
                              : 'bg-[#ECEEF3] text-[#14161B] hover:bg-[#E1E4EC]'
                        }`}
                      >
                        {mcpHealth === 'checking' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
                        ) : (
                          <Wifi className="h-3.5 w-3.5" strokeWidth={1.75} />
                        )}
                        <span>
                          {mcpHealth === 'checking'
                            ? 'Testing…'
                            : mcpHealth === 'online'
                              ? 'Online'
                              : 'Test'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCopyConfig()}
                        className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-full px-3 text-[11px] font-medium transition-all duration-150 ${focusRing} ${
                          isDark
                            ? 'bg-[#21242D] text-[#F4F3EF] hover:bg-[#2A2E3A]'
                            : 'bg-[#ECEEF3] text-[#14161B] hover:bg-[#E1E4EC]'
                        }`}
                      >
                        {copiedConfig ? (
                          <Check className="h-3.5 w-3.5 text-emerald-500" strokeWidth={1.75} />
                        ) : (
                          <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                        )}
                        <span>{copiedConfig ? 'Copied' : 'mcp.json'}</span>
                      </button>
                    </div>

                    {testedOnce && mcpHealth === 'offline' && (
                      <p
                        className={`rounded-[12px] px-2.5 py-1.5 font-mono text-[11px] leading-snug ${
                          isDark ? 'bg-rose-500/15 text-rose-300' : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        Unreachable on 127.0.0.1:{settings.mcpPort}
                      </p>
                    )}
                  </>
                )}

                <button
                  type="button"
                  disabled={!canControlSite}
                  onClick={() => {
                    onClearSiteOverrides();
                    setClearedDone(true);
                    window.setTimeout(() => setClearedDone(false), 1600);
                  }}
                  className={`flex h-8 w-full items-center justify-center gap-1.5 rounded-full px-3 text-[11px] font-medium transition-all duration-150 disabled:opacity-40 ${focusRing} ${
                    isDark
                      ? 'bg-[#21242D] text-rose-300 hover:bg-rose-500/15'
                      : 'bg-[#ECEEF3] text-rose-700 hover:bg-rose-100'
                  }`}
                >
                  {clearedDone ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500" strokeWidth={1.75} />
                  ) : (
                    <Eraser className="h-3.5 w-3.5" strokeWidth={1.75} />
                  )}
                  <span>{clearedDone ? 'Overrides cleared' : 'Clear site overrides'}</span>
                </button>
              </div>
            )}
          </section>
        </>
      )}

      {activeTab === 'ai' && (
        <section className={`flex shrink-0 flex-col gap-3 rounded-[16px] p-3 ${cardBg}`}>
          <div className={`grid grid-cols-5 gap-0.5 rounded-full p-1 text-[11px] ${segTrack}`}>
            {AI_PROVIDER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={settings.aiProvider === opt.id}
                onClick={() =>
                  onUpdateSettings({
                    aiProvider: opt.id,
                    aiModel:
                      opt.id === 'none' ? DEFAULT_AI_MODELS.gemini : DEFAULT_AI_MODELS[opt.id],
                  })
                }
                className={`rounded-full px-1 py-1 font-medium whitespace-nowrap transition-all duration-150 ${focusRing} ${
                  settings.aiProvider === opt.id ? segActive : `${mutedText} hover:text-current`
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {settings.aiProvider === 'none' ? (
            <p className={`rounded-[12px] px-3 py-2 text-[11px] leading-relaxed ${segTrack} ${mutedText}`}>
              Offline local engine active. Natural-language styling, @review, and @diff work with zero API keys.
            </p>
          ) : (
            <>
              {settings.aiProvider === 'custom' && (
                <div className="flex flex-col gap-1">
                  <label htmlFor="morph-ai-base-url" className={`text-[11px] ${mutedText}`}>
                    Base URL
                  </label>
                  <input
                    id="morph-ai-base-url"
                    type="url"
                    value={baseUrlDraft}
                    onChange={(e) => setBaseUrlDraft(e.target.value)}
                    onBlur={() => {
                      const safe = normalizeAiBaseUrl(baseUrlDraft);
                      setBaseUrlDraft(safe);
                      onUpdateSettings({ aiBaseUrl: safe });
                    }}
                    placeholder="http://localhost:11434/v1 or https://openrouter.ai/api/v1"
                    className={`h-8 w-full rounded-lg border px-2.5 font-mono text-[11px] outline-none ${inputBg} ${focusRing}`}
                  />
                </div>
              )}

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="morph-ai-key" className={`text-[11px] ${mutedText}`}>
                    {settings.aiProvider === 'gemini'
                      ? 'Gemini API Key'
                      : settings.aiProvider === 'openai'
                        ? 'OpenAI API Key'
                        : settings.aiProvider === 'custom'
                          ? 'API Key (optional for local)'
                          : 'Anthropic API Key'}
                  </label>
                  {settings.aiProvider === 'gemini' && (
                    <a
                      href="https://aistudio.google.com/apikey"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-medium text-[#2563EB] hover:underline whitespace-nowrap"
                    >
                      Get a Gemini API key →
                    </a>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="relative flex flex-1 items-center">
                    <input
                      id="morph-ai-key"
                      type={showAiKey ? 'text' : 'password'}
                      value={apiKeyDraft}
                      onChange={(e) => {
                        setApiKeyDraft(e.target.value);
                        setAiTestStatus({ state: 'idle' });
                        onUpdateSettings({ aiApiKey: e.target.value });
                      }}
                      placeholder={
                        settings.aiProvider === 'gemini'
                          ? 'AIza… (optional)'
                          : settings.aiProvider === 'openai'
                            ? 'sk-…'
                            : settings.aiProvider === 'custom'
                              ? 'Optional for localhost'
                              : 'sk-ant-…'
                      }
                      autoComplete="off"
                      className={`h-8 w-full rounded-lg border pl-2.5 pr-8 font-mono text-[11px] outline-none ${inputBg} ${focusRing}`}
                    />
                    <button
                      type="button"
                      aria-label={showAiKey ? 'Hide API key' : 'Show API key'}
                      onClick={() => setShowAiKey((v) => !v)}
                      className={`absolute right-2 rounded p-0.5 ${mutedText} hover:text-current ${focusRing}`}
                    >
                      {showAiKey ? (
                        <EyeOff className="h-3.5 w-3.5" strokeWidth={1.75} />
                      ) : (
                        <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
                      )}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={
                      aiTestStatus.state === 'testing' ||
                      (!apiKeyDraft.trim() &&
                        settings.aiProvider !== 'custom' &&
                        settings.aiProvider !== 'gemini')
                    }
                    onClick={() => void handleTestAiKey()}
                    className={`inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold whitespace-nowrap transition-all duration-150 disabled:opacity-40 ${focusRing} ${
                      isDark
                        ? 'bg-[#21242D] text-[#F4F3EF] hover:bg-[#2A2E3A]'
                        : 'bg-[#ECEEF3] text-[#14161B] hover:bg-[#E1E4EC]'
                    }`}
                  >
                    {aiTestStatus.state === 'testing' && (
                      <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />
                    )}
                    <span>{aiTestStatus.state === 'testing' ? 'Testing…' : 'Test Key'}</span>
                  </button>
                </div>
                {aiTestStatus.state === 'ok' && (
                  <div
                    className={`mt-0.5 inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      isDark ? 'bg-[#10B981]/20 text-[#34D399]' : 'bg-[#10B981]/15 text-[#047857]'
                    }`}
                  >
                    <Check className="h-3 w-3" strokeWidth={2.25} />
                    <span>Connected · {aiTestStatus.model}</span>
                  </div>
                )}
                {aiTestStatus.state === 'error' && (
                  <p
                    className={`mt-0.5 rounded-[12px] px-2.5 py-1 text-[11px] leading-snug ${
                      isDark ? 'bg-rose-500/15 text-rose-300' : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {aiTestStatus.error}
                  </p>
                )}
              </div>

              {settings.aiProvider === 'gemini' && (
                <div className="flex flex-col gap-1">
                  <span className={`text-[11px] ${mutedText}`}>Speed / Depth</span>
                  <div className={`grid grid-cols-2 gap-1 rounded-full p-0.5 text-[11px] ${segTrack}`}>
                    {GEMINI_MODEL_PRESETS.map((preset) => {
                      const activePreset = settings.aiModel === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          aria-pressed={activePreset}
                          onClick={() => onUpdateSettings({ aiModel: preset.id })}
                          className={`flex items-center justify-center gap-1.5 rounded-full px-2 py-1 font-medium whitespace-nowrap transition-all duration-150 ${focusRing} ${
                            activePreset ? segActive : `${mutedText} hover:text-current`
                          }`}
                        >
                          <span className="font-semibold">{preset.label}</span>
                          <span className="opacity-75">· {preset.hint}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {settings.aiProvider === 'custom' && (
                <div className="flex flex-col gap-1">
                  <label htmlFor="morph-ai-model" className={`text-[11px] ${mutedText}`}>
                    Model ID
                  </label>
                  <input
                    id="morph-ai-model"
                    type="text"
                    value={settings.aiModel}
                    onChange={(e) => onUpdateSettings({ aiModel: e.target.value })}
                    placeholder="llama3.2-vision"
                    className={`h-8 w-full rounded-lg border px-2.5 font-mono text-[11px] outline-none ${inputBg} ${focusRing}`}
                  />
                </div>
              )}

              {(settings.aiProvider !== 'gemini' || apiKeyDraft.trim().length > 0) && (
                <>
                  {apiPermStatus === 'granted' ? (
                    <div
                      className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                        isDark ? 'bg-emerald-500/15 text-emerald-300' : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                      <span>API access granted</span>
                    </div>
                  ) : apiPermStatus === 'needed' ? (
                    <div
                      className={`flex items-center justify-between gap-2 rounded-[12px] px-2.5 py-1.5 text-[11px] ${
                        isDark ? 'bg-amber-500/15 text-amber-200' : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                        <span className="truncate">
                          Permission needed for {AI_PROVIDER_DISPLAY_NAMES[settings.aiProvider]}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void requestProviderPermission(
                            settings.aiProvider as Exclude<MorphAiProvider, 'none'>
                          )
                        }
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${focusRing} ${
                          isDark
                            ? 'bg-amber-400/20 text-amber-100 hover:bg-amber-400/30'
                            : 'bg-amber-200 text-amber-950 hover:bg-amber-300'
                        }`}
                      >
                        Grant Access
                      </button>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => void handleSaveApiKey()}
                    className={`inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-full px-3 text-[11px] font-semibold transition-all duration-150 ${focusRing} ${
                      keySavedFlash
                        ? isDark
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-emerald-100 text-emerald-800'
                        : isDark
                          ? 'bg-[#21242D] text-[#F4F3EF] hover:bg-[#2A2E3A]'
                          : 'bg-[#ECEEF3] text-[#14161B] hover:bg-[#E1E4EC]'
                    }`}
                  >
                    {keySavedFlash ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" strokeWidth={2} />
                    ) : (
                      <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                    )}
                    <span>
                      {keySavedFlash
                        ? 'Key saved'
                        : apiPermStatus === 'granted'
                          ? 'Save Key'
                          : 'Grant & Save Key'}
                    </span>
                  </button>
                </>
              )}
            </>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="min-w-0">
              <p className="truncate text-[11px] font-medium">Agent Execution</p>
              <p className={`truncate text-[11px] ${mutedText}`}>
                {settings.aiAutonomyMode === 'autopilot'
                  ? 'Apply live edits with undo & summary'
                  : 'Stage proposals for approval first'}
              </p>
            </div>
            <div
              role="group"
              aria-label="Agent autonomy mode"
              className={`grid shrink-0 grid-cols-2 gap-0.5 rounded-full p-0.5 text-[11px] ${segTrack}`}
            >
              {(
                [
                  ['autopilot', 'Autopilot'],
                  ['review-first', 'Review first'],
                ] as Array<[MorphAiAutonomyMode, string]>
              ).map(([id, label]) => {
                const selected = settings.aiAutonomyMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onUpdateSettings({ aiAutonomyMode: id })}
                    className={`rounded-full px-2 py-1 font-medium whitespace-nowrap transition-all duration-150 ${focusRing} ${
                      selected ? segActive : `${mutedText} hover:text-current`
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
