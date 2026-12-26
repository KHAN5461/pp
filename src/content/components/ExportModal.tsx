import React, { useEffect, useRef, useState } from 'react';
import { Z_LAYERS } from '../zLayers';
import { Camera, Check, ChevronDown, Copy, Download, FileCode2, FileDiff, RotateCcw, Send, Code2, Terminal, Ticket, Upload, Wifi, X } from 'lucide-react';
import { MorphEmptyState } from './ui/MorphEmptyState';
import { WaveReveal } from '../../components/motion/wave-reveal';
import type { EditSession, ExtensionMessage, ScreenshotPair } from '../../types/editor';
import { compileAgentJson, generateTailwindCssPatch, type TargetStack } from '../../utils/jsonCompiler';
import { buildShareableHtmlReport } from '../../utils/htmlReport';
import { buildPlaywrightSpec } from '../../utils/playwrightExporter';
import {
  buildAgentPrompt,
  buildIssueMarkdown,
  detectFramework,
  estimatePromptTokens,
  frameworkLabel,
  type IssueFixSummary,
  type PromptBuildMode,
} from '../../utils/promptBuilder';
import { copyToClipboardSafe, downloadFile } from '../../utils/download';
import { buildPrSummaryMarkdown } from '../../utils/ideLinks';
import type { AiTasteProfile } from '../../utils/antiSlop';
import { compileResponsiveSummary } from '../../utils/studioBridge';
import { captureHudFreeTab, cropDataUrl } from '../utils/snapshot';
import {
  DEFAULT_MCP_PORT,
  buildMcpConfigJson,
  buildMcpEndpoints,
  loadMorphSettings,
  subscribeMorphSettings,
  saveMorphSettings,
} from '../../utils/settingsStore';

export type ExportViewMode = 'prompt' | 'issue' | 'json' | 'summary' | 'diff' | 'patch' | 'setup';

interface ExportModalProps {
  edits: EditSession[];
  beforeSnapshots?: Record<string, string>;
  extraInstruction?: string;
  tasteProfile?: AiTasteProfile;
  initialViewMode?: ExportViewMode;
  fixItems?: IssueFixSummary[];
  onToggleEditEnabled?: (id: string) => void;
  onImportSession: (edits: EditSession[]) => void;
  onRevertAll: () => void;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  edits,
  beforeSnapshots = {},
  extraInstruction,
  tasteProfile,
  initialViewMode = 'prompt',
  fixItems = [],
  onToggleEditEnabled,
  onImportSession,
  onRevertAll,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [includeWrapper, setIncludeWrapper] = useState(true);
  const [minified, setMinified] = useState(false);
  const [stack, setStack] = useState<TargetStack>('react-tailwind');
  const [viewMode, setViewMode] = useState<ExportViewMode>(initialViewMode);
  const [promptMode, setPromptMode] = useState<PromptBuildMode>('compact');
  const [copied, setCopied] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [mcpToken, setMcpToken] = useState<string>('');
  const [repoPath, setRepoPath] = useState<string>('');
  const [mcpPort, setMcpPort] = useState<number>(DEFAULT_MCP_PORT);
  const [mcpEnabled, setMcpEnabled] = useState<boolean>(false);
  const [bridgeStatus, setBridgeStatus] = useState<{
    state: 'idle' | 'sending' | 'ok' | 'error';
    msg?: string;
    lastTransport?: 'http' | 'ws';
  }>({
    state: 'idle',
  });
  const [mcpHealth, setMcpHealth] = useState<'checking' | 'online' | 'offline'>('offline');
  const endpoints = buildMcpEndpoints(mcpPort);

  const checkMcpHealth = (portOverride?: number) => {
    if (!chrome.runtime?.id) return;
    setMcpHealth('checking');
    const targetHealth = buildMcpEndpoints(portOverride ?? mcpPort).healthUrl;
    try {
      chrome.runtime.sendMessage(
        { type: 'CHECK_MCP_HEALTH', endpoint: targetHealth } satisfies ExtensionMessage,
        (res?: { ok?: boolean }) => {
          setMcpHealth(res?.ok ? 'online' : 'offline');
        }
      );
    } catch {
      setMcpHealth('offline');
    }
  };

  useEffect(() => {
    let active = true;
    void loadMorphSettings().then((s) => {
      if (!active) return;
      setMcpToken(s.mcpToken);
      setRepoPath(s.repoPath);
      setMcpPort(s.mcpPort);
      setMcpEnabled(s.mcpEnabled);
      if (s.mcpEnabled && chrome.runtime?.id && chrome.runtime.id !== 'morph-web-studio') {
        checkMcpHealth(s.mcpPort);
      }
    });
    const unsub = subscribeMorphSettings((next) => {
      setMcpToken(next.mcpToken);
      setRepoPath(next.repoPath);
      setMcpPort(next.mcpPort);
      setMcpEnabled(next.mcpEnabled);
      if (next.mcpEnabled && chrome.runtime?.id && chrome.runtime.id !== 'morph-web-studio') {
        checkMcpHealth(next.mcpPort);
      } else {
        setMcpHealth('offline');
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // MCP health check runs after settings load above

  const responsiveSummary = compileResponsiveSummary(edits);

  const manifest = compileAgentJson(
    edits,
    window.location.href,
    {
      width: window.innerWidth,
      height: window.innerHeight,
    },
    stack,
    extraInstruction
  );

  const handleDownloadSession = () => {
    downloadFile(`session-${Date.now()}.morph.json`, JSON.stringify(edits, null, 2), 'application/json');
    setBridgeStatus({ state: 'ok', msg: 'Exported shareable .morph.json session.' });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (Array.isArray(parsed)) {
        onImportSession(parsed as EditSession[]);
        setBridgeStatus({ state: 'ok', msg: `Imported ${parsed.length} edit(s) from ${file.name}.` });
      }
    } catch {
      setBridgeStatus({ state: 'error', msg: 'Invalid .morph.json session file.' });
    }
  };

  const handleScreenshot = () => {
    if (!chrome.runtime?.id) return;
    if (!chrome.runtime?.id) {
      setBridgeStatus({ state: 'error', msg: 'Extension reloaded — refresh page to reconnect.', lastTransport: 'http' });
      return;
    }
    try {
      chrome.runtime.sendMessage(
      { type: 'CAPTURE_TAB' } satisfies ExtensionMessage,
      (res?: { ok?: boolean; dataUrl?: string; error?: string }) => {
        if (res?.ok && res.dataUrl) {
          const a = document.createElement('a');
          a.href = res.dataUrl;
          a.download = `morph-snapshot-${Date.now()}.png`;
          a.click();
          setBridgeStatus({ state: 'ok', msg: 'Downloaded viewport PNG snapshot.' });
        } else {
          setBridgeStatus({ state: 'error', msg: res?.error || 'Could not capture screenshot.' });
        }
      }
    );
    } catch {
      setBridgeStatus({ state: 'error', msg: 'Extension reloaded — refresh page to reconnect.', lastTransport: 'http' });
    }
  };

  const jsonText = minified ? JSON.stringify(manifest) : JSON.stringify(manifest, null, 2);
  const detectedFw = detectFramework(typeof document !== 'undefined' ? document : null);
  const promptText = buildAgentPrompt(manifest, detectedFw, { mode: promptMode });
  const promptTokens = estimatePromptTokens(promptText);
  const fullJsonPromptTokens = estimatePromptTokens(
    buildAgentPrompt(manifest, detectedFw, { mode: 'json' })
  );
  const patchText = generateTailwindCssPatch(edits);
  const mcpSetupConfig = buildMcpConfigJson({ repoPath, mcpToken, mcpPort });
  const prSummaryText = buildPrSummaryMarkdown({
    pageUrl: window.location.href,
    edits,
  });
  const issueMarkdownText = buildIssueMarkdown({
    manifest,
    fixItems,
    framework: detectedFw,
  });

  const displayCode =
    viewMode === 'json'
      ? jsonText
      : viewMode === 'prompt'
      ? promptText
      : viewMode === 'issue'
      ? issueMarkdownText
      : viewMode === 'summary'
      ? prSummaryText
      : viewMode === 'patch'
      ? patchText
      : mcpSetupConfig;

  const handleCopy = async () => {
    const payload =
      viewMode === 'diff'
        ? patchText
        : viewMode === 'json' && includeWrapper
        ? `Apply the following UI diff to my codebase:\n\n\`\`\`json\n${jsonText}\n\`\`\``
        : displayCode;
    const ok = await copyToClipboardSafe(payload);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } else {
      setBridgeStatus({ state: 'error', msg: 'Clipboard unavailable — select and copy manually.' });
    }
  };

  const captureCroppedScreenshots = async (): Promise<Record<string, ScreenshotPair> | undefined> => {
    const activeEdits = edits.filter((e) => e.enabled);
    if (!chrome.runtime?.id || activeEdits.length === 0) return undefined;
    try {
      const tabCap = await captureHudFreeTab();
      const screenshots: Record<string, ScreenshotPair> = {};

      for (let i = 0; i < Math.min(activeEdits.length, 6); i++) {
        const ed = activeEdits[i];
        const id = `edit_${String(i + 1).padStart(2, '0')}`;
        const before = beforeSnapshots[ed.vreId];
        const after = tabCap.dataUrl ? await cropDataUrl(tabCap.dataUrl, ed.baselineBox.rect) : null;
        if (before || after) {
          screenshots[id] = {
            ...(before ? { before } : {}),
            ...(after ? { after } : {}),
          };
        }
      }
      return Object.keys(screenshots).length > 0 ? screenshots : undefined;
    } catch {
      return undefined;
    }
  };

  const handlePushHttp = async () => {
    setBridgeStatus({ state: 'sending', msg: `Capturing element snapshots & sending to localhost:${endpoints.port}...`, lastTransport: 'http' });
    const screenshots = await captureCroppedScreenshots();
    const payload = screenshots ? { ...manifest, screenshots } : manifest;
    if (!chrome.runtime?.id) {
      setBridgeStatus({ state: 'error', msg: 'Extension reloaded — refresh page to reconnect.', lastTransport: 'http' });
      return;
    }
    try {
      chrome.runtime.sendMessage(
      {
        type: 'PUSH_TO_MCP',
        endpoint: endpoints.uiEditsUrl,
        payload,
        token: mcpToken.trim() || undefined,
      } satisfies ExtensionMessage,
      (res: { ok?: boolean; error?: string } | undefined) => {
        if (res?.ok) {
          window.dispatchEvent(new CustomEvent('morph-mcp-connected'));
          const snapCount = screenshots ? Object.keys(screenshots).length : 0;
          setBridgeStatus({
            state: 'ok',
            msg: snapCount > 0 ? `Delivered to MCP with ${snapCount} element snapshot(s).` : 'Delivered to local MCP HTTP bridge.',
            lastTransport: 'http',
          });
        } else {
          setBridgeStatus({
            state: 'error',
            msg: res?.error || `No local MCP server listening on localhost:${endpoints.port}.`,
            lastTransport: 'http',
          });
        }
      }
    );
    } catch {
      setBridgeStatus({ state: 'error', msg: 'Extension reloaded — refresh page to reconnect.', lastTransport: 'http' });
    }
  };

  const handlePushWs = async () => {
    setBridgeStatus({ state: 'sending', msg: `Capturing snapshots & connecting ${endpoints.wsUrl}...`, lastTransport: 'ws' });
    const screenshots = await captureCroppedScreenshots();
    const payload = screenshots ? { ...manifest, screenshots } : manifest;
    if (!chrome.runtime?.id) {
      setBridgeStatus({ state: 'error', msg: 'Extension reloaded — refresh page to reconnect.', lastTransport: 'http' });
      return;
    }
    try {
      chrome.runtime.sendMessage(
      {
        type: 'PUSH_WS_MCP',
        wsUrl: endpoints.wsUrl,
        payload,
        token: mcpToken.trim() || undefined,
      } satisfies ExtensionMessage,
      (res: { ok?: boolean; error?: string } | undefined) => {
        if (res?.ok) {
          setBridgeStatus({ state: 'ok', msg: `Sent over WebSocket to ${endpoints.wsUrl}.`, lastTransport: 'ws' });
        } else {
          setBridgeStatus({
            state: 'error',
            msg: res?.error || `WebSocket bridge unavailable at ${endpoints.wsUrl}.`,
            lastTransport: 'ws',
          });
        }
      }
    );
    } catch {
      setBridgeStatus({ state: 'error', msg: 'Extension reloaded — refresh page to reconnect.', lastTransport: 'http' });
    }
  };

  return (
    <div
      style={{ zIndex: Z_LAYERS.OVERLAY_MENUS }}
      className="pointer-events-auto fixed inset-0 flex items-center justify-center bg-black/65 p-4 backdrop-blur-md"
    >
      <div className="morph-surface morph-enter morph-glass flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-[22px] text-ink ring-1 ring-outline-variant/85">
        <div className="flex items-center justify-between gap-3 border-b border-outline-variant/60 px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-ink">Export Visual Intent</h2>
            <p className="mt-0.5 text-[11px] text-ink-muted">
              {manifest.edits.length} active edit{manifest.edits.length === 1 ? '' : 's'} compiled to{' '}
              <span className="inline-block whitespace-nowrap rounded-full bg-primary-container/60 px-2 py-0.5 font-mono text-[11px] font-medium text-on-primary-container">
                react-visual-intent/v1
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-sc-high hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col gap-2.5 border-b border-outline-variant/60 bg-surface-sc-low px-5 py-3">
          <div className="flex flex-wrap items-center gap-1 rounded-full bg-surface-input p-0.5">
            {(
              [
                ['prompt', `Prompt (${frameworkLabel(detectedFw)})`],
                ['issue', 'Issue'],
                ['json', 'Agent JSON'],
                ['summary', 'PR Summary'],
                ['patch', 'CSS Patch'],
                ['diff', 'Diff'],
                ['setup', 'Connect IDE'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setViewMode(id)}
                className={`flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  viewMode === id
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {id === 'issue' && <Ticket className="h-3 w-3" />}
                {id === 'patch' && <Code2 className="h-3 w-3" />}
                {id === 'diff' && <FileCode2 className="h-3 w-3" />}
                {id === 'setup' && <Terminal className="h-3 w-3" />}
                <span>{label}</span>
              </button>
            ))}
          </div>

          {viewMode === 'prompt' && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
              <div className="inline-flex items-center gap-0.5 rounded-full bg-surface-input p-0.5 ring-1 ring-outline-variant/60">
                {(
                  [
                    ['compact', 'Compact'],
                    ['json', 'Full JSON'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={promptMode === mode}
                    onClick={() => setPromptMode(mode)}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                      promptMode === mode
                        ? 'bg-primary text-white shadow-sm'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                {`~${promptTokens} tok`}
                {promptMode === 'compact' && fullJsonPromptTokens > promptTokens
                  ? ` · ${Math.round((1 - promptTokens / fullJsonPromptTokens) * 100)}% smaller`
                  : ''}
              </span>
            </div>
          )}

          {viewMode === 'json' && (
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
              <select
                value={stack}
                onChange={(e) => setStack(e.target.value as TargetStack)}
                title="Target Stack Instruction"
                className="rounded-full bg-surface-input px-2.5 py-1 text-[11px] text-ink outline-none ring-1 ring-outline-variant/60"
              >
                <option value="react-tailwind">React + Tailwind</option>
                <option value="nextjs-framer">Next.js + Framer</option>
                <option value="shadcn">shadcn/ui</option>
              </select>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={includeWrapper}
                  onChange={(e) => setIncludeWrapper(e.target.checked)}
                  className="accent-figma-blue"
                />
                Prompt wrapper
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={minified}
                  onChange={(e) => setMinified(e.target.checked)}
                  className="accent-figma-blue"
                />
                Minify
              </label>
              <input
                type="password"
                value={mcpToken}
                onChange={(e) => {
                  const val = e.target.value;
                  setMcpToken(val);
                  void saveMorphSettings({ mcpToken: val });
                }}
                placeholder="MCP Token"
                title="Bearer token printed by morph-mcp (X-Morph-Token)"
                className="ml-auto w-28 rounded-full bg-surface-input px-2.5 py-1 font-mono text-[11px] text-ink outline-none ring-1 ring-outline-variant/60 placeholder:text-ink-subtle"
              />
            </div>
          )}
          {viewMode === 'setup' && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
              <label className="text-ink-subtle">Local Repo Path</label>
              <input
                type="text"
                value={repoPath}
                onChange={(e) => {
                  const val = e.target.value;
                  setRepoPath(val);
                  void saveMorphSettings({ repoPath: val });
                }}
                placeholder="c:/Users/you/Documents/morph"
                className="min-w-[220px] flex-1 rounded-full bg-surface-input px-3 py-1 font-mono text-[11px] text-ink outline-none ring-1 ring-outline-variant/60 placeholder:text-ink-subtle"
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/60 bg-surface-sc-low px-5 py-2 font-mono text-[11px] text-ink-muted tabular-nums">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-ink">
              {manifest.page_context.breakpoint} · {manifest.page_context.viewport.width}×{manifest.page_context.viewport.height}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {manifest.edits.reduce((s, e) => s + e.style_deltas.length, 0)} style delta(s)
            </span>
            <span aria-hidden="true">·</span>
            <span>{manifest.edits.filter((e) => e.text_delta).length} text</span>
            <span aria-hidden="true">·</span>
            <span>{manifest.edits.filter((e) => e.motion_spec).length} motion</span>
            {edits.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-sky-400">
                  D:{responsiveSummary.desktop} T:{responsiveSummary.tablet} M:{responsiveSummary.mobile}
                </span>
              </>
            )}
          </div>
          {(mcpEnabled || mcpHealth === 'online') && (
            <button
              type="button"
              onClick={() => checkMcpHealth()}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium whitespace-nowrap transition ${
                mcpHealth === 'online'
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : mcpHealth === 'checking'
                  ? 'bg-blue-500/15 text-blue-400'
                  : 'bg-surface-input text-ink-muted hover:text-ink'
              }`}
              title={`Ping local Morph MCP server on localhost:${endpoints.port}`}
            >
              <Wifi className="h-2.5 w-2.5" />
              <span>
                {mcpHealth === 'online' ? 'MCP Online' : mcpHealth === 'checking' ? 'Pinging...' : 'MCP Offline · Ping'}
              </span>
            </button>
          )}
        </div>

        <div className="flex-1 overflow-auto bg-surface-sc-low p-4 text-ink">
          {viewMode === 'diff' ? (
            <div className="space-y-2.5">
              {edits.length === 0 ? (
                <MorphEmptyState
                  icon={FileDiff}
                  title="No edits recorded yet"
                  description="Adjust styles, copy, or layout on any element to preview live diffs and export patches."
                  action={{ label: 'Back to Canvas', onClick: onClose, variant: 'tonal' }}
                />
              ) : (
                edits.map((ed) => (
                  <div
                    key={ed.id}
                    className={`rounded-lg border p-2.5 text-[11px] transition-opacity ${
                      ed.enabled
                        ? 'border-surface-border bg-surface opacity-100'
                        : 'border-surface-border/60 bg-surface/50 opacity-55'
                    }`}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label className="flex cursor-pointer items-center gap-2">
                        {onToggleEditEnabled && (
                          <input
                            type="checkbox"
                            checked={ed.enabled}
                            onChange={() => onToggleEditEnabled(ed.id)}
                            className="h-3.5 w-3.5 accent-emerald-500"
                            aria-label={`Include ${ed.target.component_name} in export`}
                          />
                        )}
                        <span className="font-mono font-semibold text-primary">
                          &lt;{ed.target.component_name} /&gt;
                        </span>
                      </label>
                      <span className="truncate font-mono text-[11px] text-ink-subtle">
                        {ed.applyScope === 'all_instances' ? 'all .map() instances' : ed.target.source_file || ed.target.fallback_selector}
                      </span>
                    </div>
                    {ed.styleDeltas.length > 0 ? (
                      <div className="space-y-1 font-mono text-[11px]">
                        {ed.styleDeltas.map((d) => (
                          <div
                            key={`${ed.id}_${d.property}`}
                            className="flex flex-wrap items-center gap-1.5 rounded bg-surface-elevated px-2 py-1"
                          >
                            <span className="text-ink-muted">{d.property}:</span>
                            <span className="rounded bg-rose-500/12 px-1.5 py-0.5 text-figma-red">- {d.before || 'auto'}</span>
                            <span className="rounded bg-emerald-500/12 px-1.5 py-0.5 text-figma-green">+ {d.after}</span>
                            <span className="ml-auto rounded-full bg-surface-sc-high px-2 py-0.5 text-[11px] font-medium text-primary">
                              {d.tailwindSuggestion}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-ink-muted">
                        {ed.userIntentNote || `${(ed.comments ?? []).length} comment(s)`}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          ) : (
            <pre className="whitespace-pre-wrap break-words rounded-2xl bg-surface-sc p-3.5 font-mono text-[11.5px] leading-relaxed text-ink ring-1 ring-outline-variant/60">
              {displayCode}
            </pre>
          )}
        </div>

        {bridgeStatus.state !== 'idle' && (
          <div
            role={bridgeStatus.state === 'error' ? 'alert' : 'status'}
            className={`flex items-center justify-between gap-2 border-t border-surface-border px-4 py-2 text-[10px] ${
              bridgeStatus.state === 'ok'
                ? 'bg-figma-green/10 text-figma-green'
                : bridgeStatus.state === 'error'
                ? 'bg-figma-red/10 text-figma-red'
                : 'bg-figma-blue/10 text-figma-blue'
            }`}
          >
            <span className="min-w-0 truncate">{bridgeStatus.msg}</span>
            {bridgeStatus.state === 'error' && bridgeStatus.lastTransport && (
              <button
                type="button"
                onClick={bridgeStatus.lastTransport === 'ws' ? handlePushWs : handlePushHttp}
                className="shrink-0 rounded bg-figma-red/20 px-2 py-0.5 font-semibold text-figma-red hover:bg-figma-red/30"
              >
                Retry
              </button>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-surface-border bg-surface px-3.5 py-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onRevertAll();
                onClose();
              }}
              className="flex items-center gap-1 whitespace-nowrap rounded-lg border border-figma-red/30 bg-figma-red/10 px-2.5 py-1.5 text-[11px] font-medium text-figma-red hover:bg-figma-red/20"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Revert
            </button>
            <button
              type="button"
              onClick={() => {
                const html = buildShareableHtmlReport(edits, window.location.href, tasteProfile);
                downloadFile(`morph-critique-${Date.now()}.html`, html, 'text/html;charset=utf-8');
              }}
              className="flex items-center gap-1 whitespace-nowrap rounded-lg border border-surface-border bg-surface-input px-2.5 py-1.5 text-[11px] font-medium text-ink hover:bg-surface-hover"
              title="Download self-contained shareable HTML critique report"
            >
              <Download className="h-3.5 w-3.5" />
              HTML
            </button>
            <button
              type="button"
              onClick={() => {
                const spec = buildPlaywrightSpec(window.location.href, edits);
                downloadFile('morph.spec.ts', spec, 'text/typescript;charset=utf-8');
              }}
              className="flex items-center gap-1 whitespace-nowrap rounded-lg border border-surface-border bg-surface-input px-2.5 py-1.5 text-[11px] font-medium text-ink hover:bg-surface-hover"
              title="Download runnable Playwright regression spec (morph.spec.ts)"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              Spec
            </button>
          </div>

          <div className="relative flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.morph.json"
              onChange={handleImportFile}
              className="hidden"
            />

            <WaveReveal
              type="center"
              duration={0.45}
              colors={['#10B981', '#34D399', '#2563EB']}
              revealed={copied}
              className="rounded-lg"
              revealedContent={
                <div
                  role="status"
                  className="flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-600 px-3.5 py-1.5 text-[11px] font-semibold text-white"
                >
                  <Check className="h-3.5 w-3.5 shrink-0" />
                  <span>Copied — paste into Cursor or Claude Code</span>
                </div>
              }
            >
              <div className="flex items-center gap-2">
                {mcpEnabled && (
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface-input px-3 py-1.5 text-[11px] font-medium text-ink hover:bg-surface-hover"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {viewMode === 'json'
                      ? 'Copy JSON'
                      : viewMode === 'prompt'
                      ? 'Copy Prompt'
                      : viewMode === 'issue'
                      ? 'Copy Issue'
                      : viewMode === 'summary'
                      ? 'Copy Summary'
                      : viewMode === 'diff'
                      ? 'Copy Diff'
                      : viewMode === 'patch'
                      ? 'Copy Patch'
                      : 'Copy Config'}
                  </button>
                )}

                <div className="relative flex items-center">
                  {mcpEnabled ? (
                    <button
                      type="button"
                      onClick={handlePushHttp}
                      className="flex items-center gap-1.5 whitespace-nowrap rounded-l-lg bg-primary px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-primary-hover"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Push to MCP
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="flex items-center gap-1.5 whitespace-nowrap rounded-l-lg bg-primary px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-primary-hover"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {viewMode === 'json'
                        ? 'Copy JSON'
                        : viewMode === 'prompt'
                        ? 'Copy Prompt'
                        : viewMode === 'issue'
                        ? 'Copy Issue'
                        : viewMode === 'summary'
                        ? 'Copy Summary'
                        : viewMode === 'diff'
                        ? 'Copy Diff'
                        : viewMode === 'patch'
                        ? 'Copy Patch'
                        : 'Copy Config'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowMoreMenu((v) => !v)}
                    aria-label="More export options"
                    title="More export options"
                    className="flex items-center rounded-r-lg border-l border-white/20 bg-primary px-2 py-1.5 text-white hover:bg-primary-hover"
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </WaveReveal>

            <div className="relative">

              {showMoreMenu && (
                <div className="morph-surface absolute bottom-full right-0 z-50 mb-1.5 w-48 overflow-hidden rounded-xl border border-surface-border bg-surface py-1 opacity-100 shadow-2xl">
                  {!mcpEnabled && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        handlePushHttp();
                      }}
                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] text-ink hover:bg-surface-hover"
                    >
                      <Send className="h-3.5 w-3.5 text-primary" />
                      Push to MCP
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      handlePushWs();
                    }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] text-ink hover:bg-surface-hover"
                  >
                    <Wifi className="h-3.5 w-3.5 text-figma-blue" />
                    Push via WebSocket
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      handleScreenshot();
                    }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] text-ink hover:bg-surface-hover"
                  >
                    <Camera className="h-3.5 w-3.5 text-figma-violet" />
                    Download PNG Snapshot
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      handleDownloadSession();
                    }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] text-ink hover:bg-surface-hover"
                  >
                    <Download className="h-3.5 w-3.5 text-ink-muted" />
                    Export .morph.json
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      fileInputRef.current?.click();
                    }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] text-ink hover:bg-surface-hover"
                  >
                    <Upload className="h-3.5 w-3.5 text-ink-muted" />
                    Import .morph.json
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
