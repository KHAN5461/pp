import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  Code2,
  Copy,
  Eraser,
  Eye,
  EyeOff,
  LayoutPanelLeft,
  Loader2,
  Monitor,
  Moon,
  PictureInPicture2,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Wifi,
} from 'lucide-react';
import { TASTE_PRESETS } from '../utils/antiSlop';
import { IDE_PROTOCOL_OPTIONS } from '../utils/ideLinks';
import { copyToClipboardSafe } from '../utils/download';
import {
  DEFAULT_AI_MODELS,
  DEFAULT_OLLAMA_BASE_URL,
  type MorphAiProvider,
  type MorphDefaultDrawer,
  type MorphPanelWindowMode,
  type MorphSettings,
  type MorphThemePreference,
  buildMcpConfigJson,
  isHostBlocked,
  normalizeMcpPort,
  normalizeOllamaBaseUrl,
  toggleBlockedHost,
} from '../utils/settingsStore';
import type { McpHealthStatus } from './PopupHome';

interface PopupSettingsProps {
  isDark: boolean;
  settings: MorphSettings;
  activeHost: string;
  canControlSite: boolean;
  mcpHealth: McpHealthStatus;
  onUpdateSettings: (patch: Partial<MorphSettings>) => void;
  onTestMcpConnection: () => void;
  onClearSiteOverrides: () => void;
}

const isMac =
  typeof navigator !== 'undefined' &&
  /mac/i.test(navigator.platform || navigator.userAgent || '');

const SHORTCUTS = [
  { keys: 'Alt+M', label: 'Toggle Studio' },
  { keys: 'Hold Space', label: 'Peek Mode' },
  { keys: isMac ? '⌘K' : 'Ctrl+K', label: 'Commands' },
  { keys: 'C', label: 'Pin Comment' },
];

type SectionKey = 'workspace' | 'site' | 'ai' | 'mcp';

const AI_PROVIDER_OPTIONS: Array<{ id: MorphAiProvider; label: string }> = [
  { id: 'local', label: 'Local' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'ollama', label: 'Ollama' },
];

export const PopupSettings: React.FC<PopupSettingsProps> = ({
  isDark,
  settings,
  activeHost,
  canControlSite,
  mcpHealth,
  onUpdateSettings,
  onTestMcpConnection,
  onClearSiteOverrides,
}) => {
  const [openSection, setOpenSection] = useState<SectionKey>('workspace');
  const [showToken, setShowToken] = useState(false);
  const [showAiKey, setShowAiKey] = useState(false);
  const [portDraft, setPortDraft] = useState(String(settings.mcpPort));
  const [copiedConfig, setCopiedConfig] = useState(false);
  const [clearedDone, setClearedDone] = useState(false);
  const [testedOnce, setTestedOnce] = useState(false);

  const borderCol = isDark ? 'border-[#252833]' : 'border-[#E0DED6]';
  const cardBg = isDark ? 'bg-[#14161B]' : 'bg-white';
  const inputBg = isDark
    ? 'bg-[#0F1115] border-[#292D3A] text-[#F4F3EF] placeholder:text-[#666E80] [color-scheme:dark]'
    : 'bg-[#FAF9F6] border-[#D9D6CD] text-[#14161B] placeholder:text-[#8E94A3] [color-scheme:light]';
  const mutedText = isDark ? 'text-[#969EAE]' : 'text-[#5C6270]';
  const segTrack = isDark ? 'bg-[#0F1115] border-[#252833]' : 'bg-[#F0EFE9] border-[#E0DED6]';
  const segActive = isDark ? 'bg-[#232734] text-white' : 'bg-white text-[#14161B] shadow-sm';
  const focusRing =
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-1 ' +
    (isDark ? 'focus-visible:ring-offset-[#14161B]' : 'focus-visible:ring-offset-white');

  const sitePaused =
    canControlSite && Boolean(activeHost) && isHostBlocked(activeHost, settings.blockedHosts);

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
        {checked && <Check className="h-2 w-2" />}
      </span>
    </button>
  );

  const renderSectionHeader = (
    key: SectionKey,
    title: string,
    Icon: React.FC<{ className?: string }>,
    iconClass: string,
    badge?: string
  ) => {
    const isOpen = openSection === key;
    return (
      <button
        type="button"
        onClick={() => setOpenSection(isOpen ? 'workspace' : key)}
        aria-expanded={isOpen}
        className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition ${focusRing}`}
      >
        <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-tight">
          <Icon className={`h-3.5 w-3.5 ${iconClass}`} />
          <span>{title}</span>
        </span>
        <span className="flex items-center gap-1.5">
          {badge && (
            <span className={`rounded-md px-1.5 py-0.5 font-mono text-[9.5px] ${segTrack} border ${mutedText}`}>
              {badge}
            </span>
          )}
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${mutedText} ${isOpen ? 'rotate-180' : ''}`}
          />
        </span>
      </button>
    );
  };

  return (
    <div
      className="flex max-h-[420px] flex-col gap-2 overflow-y-auto pr-0.5 [isolation:isolate] [scrollbar-width:thin]"
      style={{
        scrollbarColor: isDark ? '#2E3342 transparent' : '#CFCBC0 transparent',
      }}
    >
      {/* 1. Workspace */}
      <section className={`relative z-10 overflow-hidden rounded-2xl border ${borderCol} ${cardBg}`}>
        {renderSectionHeader('workspace', 'Workspace', SlidersHorizontal, 'text-[#2563EB]', settings.theme)}
        {openSection === 'workspace' && (
          <div className={`flex flex-col gap-2.5 border-t px-3 pb-3 pt-2.5 ${borderCol}`}>
            <div className="flex items-center justify-between gap-2">
              <span className={`text-[11px] ${mutedText}`}>Theme</span>
              <div className={`inline-flex rounded-lg border p-0.5 text-[10.5px] ${segTrack}`}>
                {(
                  [
                    ['system', 'System', Monitor],
                    ['dark', 'Dark', Moon],
                    ['light', 'Light', Sun],
                  ] as Array<[MorphThemePreference, string, React.FC<{ className?: string }>]>
                ).map(([id, label, Icon]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={settings.theme === id}
                    onClick={() => onUpdateSettings({ theme: id })}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${focusRing} ${
                      settings.theme === id ? segActive : `${mutedText} hover:text-current`
                    }`}
                  >
                    <Icon className="h-2.5 w-2.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className={`text-[11px] ${mutedText}`}>Panel mode</span>
              <div className={`inline-flex rounded-lg border p-0.5 text-[10.5px] ${segTrack}`}>
                {(
                  [
                    ['side', 'Side', LayoutPanelLeft],
                    ['floating', 'Floating', PictureInPicture2],
                  ] as Array<[MorphPanelWindowMode, string, React.FC<{ className?: string }>]>
                ).map(([id, label, Icon]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={settings.panelWindowMode === id}
                    onClick={() => onUpdateSettings({ panelWindowMode: id })}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium whitespace-nowrap transition ${focusRing} ${
                      settings.panelWindowMode === id ? segActive : `${mutedText} hover:text-current`
                    }`}
                  >
                    <Icon className="h-2.5 w-2.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className={`text-[11px] ${mutedText}`}>Auto-attach on localhost</span>
              {renderSwitch(settings.autoAttach, 'Auto-attach on localhost', () =>
                onUpdateSettings({ autoAttach: !settings.autoAttach })
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className={`text-[11px] ${mutedText}`}>Default drawer</span>
              <div className={`inline-flex rounded-lg border p-0.5 text-[10.5px] ${segTrack}`}>
                {(
                  [
                    ['none', 'None'],
                    ['system', 'System'],
                  ] as Array<[MorphDefaultDrawer, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={settings.defaultOpenDrawer === id}
                    onClick={() => onUpdateSettings({ defaultOpenDrawer: id })}
                    className={`rounded-md px-2 py-0.5 font-medium whitespace-nowrap transition ${focusRing} ${
                      settings.defaultOpenDrawer === id ? segActive : `${mutedText} hover:text-current`
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="morph-taste-preset" className={`text-[10.5px] ${mutedText}`}>
                Design Taste preset
              </label>
              <select
                id="morph-taste-preset"
                value={settings.tastePresetId}
                onChange={(e) => onUpdateSettings({ tastePresetId: e.target.value })}
                className={`w-full rounded-lg border px-2 py-1.5 text-[11px] font-medium outline-none transition ${inputBg} ${focusRing}`}
              >
                {TASTE_PRESETS.map((preset) => (
                  <option
                    key={preset.id}
                    value={preset.id}
                    className={isDark ? 'bg-[#14161B] text-[#F4F3EF]' : 'bg-white text-[#14161B]'}
                  >
                    {preset.label} — {preset.tagline}
                  </option>
                ))}
              </select>
            </div>

            <div className={`grid grid-cols-2 gap-1.5 border-t pt-2 ${borderCol}`}>
              {SHORTCUTS.map((s) => (
                <div key={s.keys} className="flex items-center justify-between gap-1 text-[10px]">
                  <span className={`truncate ${mutedText}`}>{s.label}</span>
                  <kbd
                    className={`shrink-0 rounded border px-1 py-0.5 font-mono text-[9px] font-medium ${borderCol} ${
                      isDark ? 'bg-[#0F1115] text-[#CBD0DC]' : 'bg-[#F5F4F0] text-[#353945]'
                    }`}
                  >
                    {s.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 2. Site Controls */}
      <section className={`relative z-10 overflow-hidden rounded-2xl border ${borderCol} ${cardBg}`}>
        {renderSectionHeader('site', 'Site Controls', Shield, 'text-sky-500', sitePaused ? 'Paused' : undefined)}
        {openSection === 'site' && (
          <div className={`flex flex-col gap-2.5 border-t px-3 pb-3 pt-2.5 ${borderCol}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-[11px] font-medium">Pause Morph on this site</p>
                <p className={`truncate font-mono text-[9.5px] ${mutedText}`}>
                  {canControlSite && activeHost ? activeHost : 'Unavailable on this page'}
                </p>
              </div>
              {renderSwitch(
                sitePaused,
                'Pause Morph on this site',
                () => {
                  if (!activeHost) return;
                  const nextBlocked = toggleBlockedHost(settings.blockedHosts, activeHost, !sitePaused);
                  onUpdateSettings({ blockedHosts: nextBlocked });
                },
                !canControlSite || !activeHost
              )}
            </div>

            <button
              type="button"
              disabled={!canControlSite}
              onClick={() => {
                onClearSiteOverrides();
                setClearedDone(true);
                window.setTimeout(() => setClearedDone(false), 1600);
              }}
              className={`flex w-full items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition disabled:opacity-40 ${focusRing} ${borderCol} ${
                isDark
                  ? 'text-rose-300 hover:border-rose-500/40 hover:bg-rose-500/10'
                  : 'text-rose-700 hover:border-rose-500/40 hover:bg-rose-50'
              }`}
            >
              {clearedDone ? (
                <Check className="h-3 w-3 text-emerald-500" />
              ) : (
                <Eraser className="h-3 w-3" />
              )}
              <span>{clearedDone ? 'Site overrides cleared' : 'Clear site overrides'}</span>
            </button>
          </div>
        )}
      </section>

      {/* 3. Collapsible Advanced · AI Provider (BYOK, optional — local zero-key default) */}
      <section className={`relative z-10 overflow-hidden rounded-2xl border ${borderCol} ${cardBg}`}>
        {renderSectionHeader(
          'ai',
          'Advanced · AI Provider (BYOK)',
          Sparkles,
          'text-violet-500',
          settings.aiProvider === 'local'
            ? 'Local'
            : settings.aiProvider === 'gemini'
              ? 'Gemini'
              : settings.aiProvider === 'openai'
                ? 'OpenAI'
                : 'Ollama'
        )}
        {openSection === 'ai' && (
          <div className={`flex flex-col gap-2.5 border-t px-3 pb-3 pt-2.5 ${borderCol}`}>
            <div className={`grid grid-cols-4 gap-1 rounded-lg border p-0.5 text-[10px] ${segTrack}`}>
              {AI_PROVIDER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={settings.aiProvider === opt.id}
                  onClick={() =>
                    onUpdateSettings({
                      aiProvider: opt.id,
                      aiModel:
                        opt.id === 'local' ? DEFAULT_AI_MODELS.gemini : DEFAULT_AI_MODELS[opt.id],
                    })
                  }
                  className={`rounded-md py-1 font-medium whitespace-nowrap transition ${focusRing} ${
                    settings.aiProvider === opt.id ? segActive : `${mutedText} hover:text-current`
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {settings.aiProvider === 'local' ? (
              <p className={`rounded-lg border px-2.5 py-2 text-[10px] leading-relaxed ${borderCol} ${mutedText}`}>
                Zero-key local intent engine active. Instant CSS previews run on-device with no network requests.
              </p>
            ) : (
              <>
                {(settings.aiProvider === 'gemini' || settings.aiProvider === 'openai') && (
                  <div className="flex flex-col gap-1">
                    <label htmlFor="morph-ai-key" className={`text-[10.5px] ${mutedText}`}>
                      {settings.aiProvider === 'gemini' ? 'Gemini API Key' : 'OpenAI API Key'}
                    </label>
                    <div className="relative flex items-center">
                      <input
                        id="morph-ai-key"
                        type={showAiKey ? 'text' : 'password'}
                        value={settings.aiApiKey}
                        onChange={(e) => onUpdateSettings({ aiApiKey: e.target.value })}
                        placeholder={settings.aiProvider === 'gemini' ? 'AIza…' : 'sk-…'}
                        autoComplete="off"
                        className={`w-full rounded-lg border py-1 pl-2 pr-7 font-mono text-[10.5px] outline-none ${inputBg} ${focusRing}`}
                      />
                      <button
                        type="button"
                        aria-label={showAiKey ? 'Hide API key' : 'Show API key'}
                        onClick={() => setShowAiKey((v) => !v)}
                        className={`absolute right-1.5 rounded p-0.5 ${mutedText} hover:text-current ${focusRing}`}
                      >
                        {showAiKey ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                      </button>
                    </div>
                  </div>
                )}

                {settings.aiProvider === 'ollama' && (
                  <div className="flex flex-col gap-1">
                    <label htmlFor="morph-ollama-url" className={`text-[10.5px] ${mutedText}`}>
                      Ollama Base URL
                    </label>
                    <input
                      id="morph-ollama-url"
                      type="url"
                      value={settings.ollamaBaseUrl}
                      onChange={(e) => onUpdateSettings({ ollamaBaseUrl: e.target.value })}
                      onBlur={(e) =>
                        onUpdateSettings({
                          ollamaBaseUrl: normalizeOllamaBaseUrl(e.target.value),
                        })
                      }
                      placeholder={DEFAULT_OLLAMA_BASE_URL}
                      className={`w-full rounded-lg border px-2 py-1 font-mono text-[10.5px] outline-none ${inputBg} ${focusRing}`}
                    />
                  </div>
                )}

                <div className="flex flex-col gap-1">
                  <label htmlFor="morph-ai-model" className={`text-[10.5px] ${mutedText}`}>
                    Model
                  </label>
                  <input
                    id="morph-ai-model"
                    type="text"
                    value={settings.aiModel}
                    onChange={(e) => onUpdateSettings({ aiModel: e.target.value })}
                    placeholder={DEFAULT_AI_MODELS[settings.aiProvider]}
                    className={`w-full rounded-lg border px-2 py-1 font-mono text-[10.5px] outline-none ${inputBg} ${focusRing}`}
                  />
                </div>

                <p className={`text-[9.5px] leading-snug ${mutedText}`}>
                  Stored locally in Chrome extension storage. Requests run through the extension worker for 3-variant canvas previews.
                </p>
              </>
            )}
          </div>
        )}
      </section>

      {/* 4. Collapsible Advanced · MCP Bridge (opt-in, collapsed by default) */}
      <section className={`relative z-10 overflow-hidden rounded-2xl border ${borderCol} ${cardBg}`}>
        {renderSectionHeader(
          'mcp',
          'Advanced · MCP Bridge',
          Code2,
          'text-emerald-500',
          settings.mcpEnabled ? (mcpHealth === 'online' ? 'Online' : `:${settings.mcpPort}`) : 'Off'
        )}
        {openSection === 'mcp' && (
          <div className={`flex flex-col gap-2.5 border-t px-3 pb-3 pt-2.5 ${borderCol}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-[11px] font-medium">Enable local MCP Bridge</p>
                <p className={`truncate text-[9.5px] ${mutedText}`}>
                  Optional live sync with coding agents
                </p>
              </div>
              {renderSwitch(settings.mcpEnabled, 'Enable local MCP Bridge', () =>
                onUpdateSettings({ mcpEnabled: !settings.mcpEnabled })
              )}
            </div>

            <div className={`grid grid-cols-4 gap-1 rounded-lg border p-0.5 text-[10px] ${segTrack}`}>
              {IDE_PROTOCOL_OPTIONS.map((ide) => (
                <button
                  key={ide.id}
                  type="button"
                  aria-pressed={settings.ideProtocol === ide.id}
                  onClick={() => onUpdateSettings({ ideProtocol: ide.id })}
                  className={`rounded-md py-1 font-medium whitespace-nowrap transition ${focusRing} ${
                    settings.ideProtocol === ide.id ? segActive : `${mutedText} hover:text-current`
                  }`}
                >
                  {ide.label}
                </button>
              ))}
            </div>

            {settings.mcpEnabled && (
              <>
                <div className="flex flex-col gap-1">
                  <label htmlFor="morph-repo-path" className={`text-[10.5px] ${mutedText}`}>
                    Repo Path
                  </label>
                  <input
                    id="morph-repo-path"
                    type="text"
                    value={settings.repoPath}
                    onChange={(e) => onUpdateSettings({ repoPath: e.target.value })}
                    placeholder="/Users/you/project"
                    className={`w-full rounded-lg border px-2 py-1 font-mono text-[10.5px] outline-none ${inputBg} ${focusRing}`}
                  />
                </div>

                <div className="grid grid-cols-[78px_1fr] gap-2">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="morph-mcp-port" className={`text-[10.5px] ${mutedText}`}>
                      MCP Port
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
                      className={`w-full rounded-lg border px-2 py-1 font-mono text-[10.5px] outline-none tabular-nums ${inputBg} ${focusRing}`}
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="morph-mcp-token" className={`text-[10.5px] ${mutedText}`}>
                      MCP Token
                    </label>
                    <div className="relative flex items-center">
                      <input
                        id="morph-mcp-token"
                        type={showToken ? 'text' : 'password'}
                        value={settings.mcpToken}
                        onChange={(e) => onUpdateSettings({ mcpToken: e.target.value })}
                        placeholder="Optional bearer token"
                        className={`w-full rounded-lg border py-1 pl-2 pr-7 font-mono text-[10.5px] outline-none ${inputBg} ${focusRing}`}
                      />
                      <button
                        type="button"
                        aria-label={showToken ? 'Hide MCP token' : 'Show MCP token'}
                        onClick={() => setShowToken((v) => !v)}
                        className={`absolute right-1.5 rounded p-0.5 ${mutedText} hover:text-current ${focusRing}`}
                      >
                        {showToken ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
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
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[10.5px] font-medium transition disabled:opacity-50 ${focusRing} ${borderCol} ${
                      mcpHealth === 'online'
                        ? isDark
                          ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300'
                          : 'border-emerald-600/30 bg-emerald-50 text-emerald-700'
                        : isDark
                          ? 'hover:bg-[#1E212B]'
                          : 'hover:bg-[#F5F4F0]'
                    }`}
                  >
                    {mcpHealth === 'checking' ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Wifi className="h-3 w-3" />
                    )}
                    <span>
                      {mcpHealth === 'checking'
                        ? 'Testing…'
                        : mcpHealth === 'online'
                          ? 'Online'
                          : 'Test Connection'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyConfig()}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[10.5px] font-medium transition ${focusRing} ${borderCol} ${
                      isDark ? 'hover:bg-[#1E212B]' : 'hover:bg-[#F5F4F0]'
                    }`}
                  >
                    {copiedConfig ? (
                      <Check className="h-3 w-3 text-emerald-500" />
                    ) : (
                      <Copy className="h-3 w-3 opacity-75" />
                    )}
                    <span>{copiedConfig ? 'Copied JSON' : 'Copy mcp.json'}</span>
                  </button>
                </div>

                {testedOnce && mcpHealth === 'offline' && (
                  <p className={`rounded-lg border px-2.5 py-1.5 font-mono text-[9.5px] leading-snug ${borderCol} ${
                    isDark ? 'bg-rose-500/10 text-rose-300 border-rose-500/30' : 'bg-rose-50 text-rose-800 border-rose-300'
                  }`}>
                    Unreachable on 127.0.0.1:{settings.mcpPort} — run <span className="font-semibold">npx morph-mcp</span>
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
