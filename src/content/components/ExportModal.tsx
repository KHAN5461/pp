import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Z_LAYERS } from '../zLayers';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  FileCode2,
  FileDiff,
  MoreHorizontal,
  RotateCcw,
  Send,
  Sparkles,
  Terminal,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import { MorphEmptyState } from './ui/MorphEmptyState';
import { WaveReveal } from '../../components/motion/wave-reveal';
import type {
  AcceptedCodePlan,
  EditSession,
  ExtensionMessage,
  ScreenshotPair,
} from '../../types/editor';
import { compileAgentJson, generateTailwindCssPatch } from '../../core/export/jsonCompiler';
import {
  PREFERRED_IDE_OPTIONS,
  PROMPT_PREAMBLE_OPTIONS,
  buildAgentPrompt,
  detectFramework,
  type PromptTargetPreamble,
} from '../../core/export/promptBuilder';
import { copyToClipboardSafe, downloadFile } from '../../utils/download';
import { compileResponsiveSummary } from '../../core/export/studioBridge';
import { safeQueryVreElement } from '../../core/dom/domHelpers';
import { computePreExportGuardrails } from '../../core/export/preExportGuardrails';
import { buildReviewSnapshotHtml } from '../../core/export/reviewSnapshot';
import { captureHudFreeTab, cropDataUrl } from '../utils/snapshot';
import {
  DEFAULT_MCP_PORT,
  buildMcpConfigJson,
  buildMcpEndpoints,
  loadMorphSettings,
  saveMorphSettings,
  subscribeMorphSettings,
  type PreferredIde,
} from '../../utils/settingsStore';

export type ExportViewMode = 'prompt' | 'diff' | 'setup';

interface ExportModalProps {
  edits: EditSession[];
  acceptedCodePlans?: AcceptedCodePlan[];
  onRemoveCodePlan?: (id: string) => void;
  designMdSummary?: string;
  lockedMood?: string;
  scoreBefore?: number | null;
  scoreAfter?: number | null;
  beforeSnapshots?: Record<string, string>;
  extraInstruction?: string;
  initialViewMode?: ExportViewMode;
  mcpConnected?: boolean;
  responsiveOverflowCount?: number;
  onAutoFixGuardrails?: (affectedContrastVreIds: string[]) => void;
  onToggleEditEnabled?: (id: string) => void;
  onImportSession: (edits: EditSession[]) => void;
  onExportComplete?: (count: number) => void;
  theme?: 'dark' | 'light';
  onReviewPage?: () => void;
  onRevertAll: () => void;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  edits,
  acceptedCodePlans = [],
  onRemoveCodePlan,
  designMdSummary,
  lockedMood,
  scoreBefore = null,
  scoreAfter = null,
  beforeSnapshots = {},
  extraInstruction,
  initialViewMode = 'prompt',
  mcpConnected = false,
  responsiveOverflowCount = 0,
  onAutoFixGuardrails,
  onToggleEditEnabled,
  onImportSession,
  onExportComplete,
  theme: _theme = 'dark',
  onReviewPage,
  onRevertAll,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const [viewMode, setViewMode] = useState<ExportViewMode>(initialViewMode);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [preamble, setPreamble] = useState<PromptTargetPreamble>('cursor-claude');
  const [preferredIde, setPreferredIde] = useState<PreferredIde>('cursor');
  const [copied, setCopied] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);

  const [mcpToken, setMcpToken] = useState<string>('');
  const [repoPath, setRepoPath] = useState<string>('');
  const [mcpPort, setMcpPort] = useState<number>(DEFAULT_MCP_PORT);
  const [bridgeStatus, setBridgeStatus] = useState<{
    state: 'idle' | 'sending' | 'ok' | 'error';
    msg?: string;
    lastTransport?: 'http' | 'ws';
  }>({ state: 'idle' });
  const [mcpHealth, setMcpHealth] = useState<'checking' | 'online' | 'offline'>(
    mcpConnected ? 'online' : 'offline'
  );
  const endpoints = buildMcpEndpoints(mcpPort);

  useEffect(() => {
    setViewMode(initialViewMode);
  }, [initialViewMode]);

  useEffect(() => {
    let alive = true;
    void loadMorphSettings().then((s) => {
      if (alive) setPreferredIde(s.preferredIde);
    });
    const unsub = subscribeMorphSettings((s) => {
      if (alive) setPreferredIde(s.preferredIde);
    });
    return () => {
      alive = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    if (mcpConnected) setMcpHealth('online');
  }, [mcpConnected]);

  const mountedRef = useRef(true);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const showMoreMenuRef = useRef(showMoreMenu);
  showMoreMenuRef.current = showMoreMenu;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const handleDialogEscape = useCallback(() => {
    if (showMoreMenuRef.current) {
      setShowMoreMenu(false);
    } else {
      onCloseRef.current();
    }
  }, []);

  useDialogFocusTrap(dialogRef, true, handleDialogEscape);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const checkMcpHealth = (portOverride?: number) => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.id) return;
    setMcpHealth('checking');
    const targetHealth = buildMcpEndpoints(portOverride ?? mcpPort).healthUrl;
    try {
      chrome.runtime.sendMessage(
        { type: 'CHECK_MCP_HEALTH', endpoint: targetHealth } satisfies ExtensionMessage,
        (res?: { ok?: boolean }) => {
          if (!mountedRef.current) return;
          setMcpHealth(res?.ok ? 'online' : 'offline');
        }
      );
    } catch {
      if (mountedRef.current) setMcpHealth('offline');
    }
  };

  useEffect(() => {
    let active = true;
    void loadMorphSettings().then((s) => {
      if (!active) return;
      setMcpToken(s.mcpToken);
      setRepoPath(s.repoPath);
      setMcpPort(s.mcpPort);
      if (
        s.mcpEnabled &&
        typeof chrome !== 'undefined' &&
        chrome.runtime?.id &&
        chrome.runtime.id !== 'morph-web-studio'
      ) {
        checkMcpHealth(s.mcpPort);
      }
    });
    const unsub = subscribeMorphSettings((next) => {
      setMcpToken(next.mcpToken);
      setRepoPath(next.repoPath);
      setMcpPort(next.mcpPort);
      if (
        next.mcpEnabled &&
        typeof chrome !== 'undefined' &&
        chrome.runtime?.id &&
        chrome.runtime.id !== 'morph-web-studio'
      ) {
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
    if (!showMoreMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      const container = moreMenuRef.current;
      if (!container) return;
      const inside =
        typeof e.composedPath === 'function'
          ? e.composedPath().includes(container)
          : e.target instanceof Node && container.contains(e.target);
      if (!inside) setShowMoreMenu(false);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, [showMoreMenu]);

  const responsiveSummary = compileResponsiveSummary(edits);
  const guardrails = computePreExportGuardrails(edits, responsiveOverflowCount, (id) =>
    safeQueryVreElement(id)
  );

  const manifest = compileAgentJson(
    edits,
    window.location.href,
    {
      width: window.innerWidth,
      height: window.innerHeight,
    },
    'react-tailwind',
    extraInstruction
  );

  const detectedFw = detectFramework(typeof document !== 'undefined' ? document : null);
  const promptText = buildAgentPrompt(manifest, detectedFw, {
    mode: 'compact',
    preamble,
    preferredIde,
    acceptedCodePlans,
    designMdSummary,
    lockedMood,
    scoreBefore,
    scoreAfter,
  });
  const patchText = generateTailwindCssPatch(edits);
  const mcpSetupConfig = buildMcpConfigJson({ repoPath, mcpToken, mcpPort });

  const displayCode =
    viewMode === 'prompt'
      ? promptText
      : viewMode === 'diff'
        ? patchText
        : mcpSetupConfig;

  const primaryCopyLabel =
    viewMode === 'prompt'
      ? 'Copy Prompt'
      : viewMode === 'diff'
        ? 'Copy Diff'
        : 'Copy Config';

  const handleDownloadSession = () => {
    downloadFile(
      `session-${Date.now()}.morph.json`,
      JSON.stringify(edits, null, 2),
      'application/json'
    );
    setBridgeStatus({ state: 'ok', msg: 'Exported .morph.json session.' });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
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

  const handleCopy = async () => {
    const ok = await copyToClipboardSafe(displayCode);
    if (ok) {
      setCopied(true);
      const count = edits.filter((e) => e.enabled).length + acceptedCodePlans.length;
      if (count > 0) {
        onExportComplete?.(count);
      }
      setTimeout(() => setCopied(false), 1800);
    } else {
      setBridgeStatus({ state: 'error', msg: 'Clipboard unavailable — select and copy manually.' });
    }
  };

  const captureCroppedScreenshots = async (): Promise<Record<string, ScreenshotPair> | undefined> => {
    const activeEdits = edits.filter((e) => e.enabled);
    if (typeof chrome === 'undefined' || !chrome.runtime?.id || activeEdits.length === 0) {
      return undefined;
    }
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
    setBridgeStatus({
      state: 'sending',
      msg: `Sending to localhost:${endpoints.port}...`,
      lastTransport: 'http',
    });
    const screenshots = await captureCroppedScreenshots();
    const payload = screenshots ? { ...manifest, screenshots } : manifest;
    if (typeof chrome === 'undefined' || !chrome.runtime?.id) {
      setBridgeStatus({
        state: 'error',
        msg: 'Local MCP bridge requires the Chrome extension.',
        lastTransport: 'http',
      });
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
            setMcpHealth('online');
            const count =
              edits.filter((e) => e.enabled).length +
              edits.reduce((acc, ed) => acc + (ed.comments?.length ?? 0), 0) +
              acceptedCodePlans.length;
            if (count > 0) {
              onExportComplete?.(count);
            }
            const snapCount = screenshots ? Object.keys(screenshots).length : 0;
            setBridgeStatus({
              state: 'ok',
              msg:
                snapCount > 0
                  ? `Delivered to MCP with ${snapCount} snapshot(s).`
                  : 'Delivered to local MCP HTTP bridge.',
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
      setBridgeStatus({
        state: 'error',
        msg: 'Extension reloaded — refresh page to reconnect.',
        lastTransport: 'http',
      });
    }
  };

  const handlePushWs = async () => {
    setBridgeStatus({
      state: 'sending',
      msg: `Connecting ${endpoints.wsUrl}...`,
      lastTransport: 'ws',
    });
    const screenshots = await captureCroppedScreenshots();
    const payload = screenshots ? { ...manifest, screenshots } : manifest;
    if (typeof chrome === 'undefined' || !chrome.runtime?.id) {
      setBridgeStatus({
        state: 'error',
        msg: 'Local MCP bridge requires the Chrome extension.',
        lastTransport: 'ws',
      });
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
            setBridgeStatus({
              state: 'ok',
              msg: `Sent over WebSocket to ${endpoints.wsUrl}.`,
              lastTransport: 'ws',
            });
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
      setBridgeStatus({
        state: 'error',
        msg: 'Extension reloaded — refresh page to reconnect.',
        lastTransport: 'ws',
      });
    }
  };

  return (
    <div
      style={{ zIndex: Z_LAYERS.OVERLAY_MENUS }}
      className="pointer-events-auto fixed inset-0 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Export Visual Intent"
        className="morph-surface morph-popover-enter flex h-[min(560px,84vh)] max-h-[84vh] min-h-[420px] w-full max-w-2xl flex-col overflow-hidden rounded-[20px] text-ink"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-outline-variant/60 px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-ink">
              Export Visual Intent
            </h2>
            <p className="mt-0.5 text-[11px] text-ink-muted tabular-nums">
              {manifest.edits.length} live edit{manifest.edits.length === 1 ? '' : 's'}
              {acceptedCodePlans.length > 0
                ? ` · ${acceptedCodePlans.length} queued code plan${acceptedCodePlans.length === 1 ? '' : 's'}`
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            title="Close (Esc)"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-sc-high hover:text-ink"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* 3 Primary Tabs with GPU sliding active indicator: Prompt | Diff | Connect IDE */}
        <div className="flex flex-col gap-2.5 border-b border-outline-variant/60 bg-surface-sc-low px-5 py-3">
          <div
            role="tablist"
            aria-label="Export views"
            className="relative grid grid-cols-3 rounded-full bg-surface-input p-0.5"
          >
            <span
              aria-hidden="true"
              className="morph-segmented-indicator pointer-events-none absolute bottom-0.5 left-0.5 top-0.5 w-[calc((100%-4px)/3)] rounded-full bg-[#2563EB] shadow-sm"
              style={
                {
                  '--morph-seg-idx': viewMode === 'diff' ? 1 : viewMode === 'setup' ? 2 : 0,
                } as React.CSSProperties
              }
            />
            {(
              [
                ['prompt', 'Prompt'],
                ['diff', 'Diff'],
                ['setup', 'Connect IDE'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={viewMode === id}
                onClick={() => setViewMode(id)}
                className={`relative z-10 flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-medium transition-colors ${
                  viewMode === id
                    ? 'font-semibold text-white'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {id === 'diff' && <FileCode2 className="h-3.5 w-3.5" />}
                {id === 'setup' && <Terminal className="h-3.5 w-3.5" />}
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* Prompt Tab: Single-row preamble selector + Session Design Receipt */}
          {viewMode === 'prompt' && (
            <div className="space-y-2 pt-0.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
                <div
                  role="group"
                  aria-label="Target coding tool preamble"
                  className="inline-flex items-center gap-0.5 rounded-full bg-surface-input p-0.5 ring-1 ring-outline-variant/60"
                >
                  {PROMPT_PREAMBLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={preamble === opt.id}
                      onClick={() => setPreamble(opt.id)}
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
                        preamble === opt.id
                          ? 'bg-surface-sc-highest font-semibold text-ink'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <select
                  aria-label="Preferred IDE file reference format"
                  value={preferredIde}
                  onChange={(e) => {
                    const next = e.target.value as PreferredIde;
                    setPreferredIde(next);
                    void saveMorphSettings({ preferredIde: next });
                  }}
                  className="h-6 rounded-full bg-surface-input px-2.5 text-[11px] font-medium text-ink outline-none ring-1 ring-outline-variant/60"
                >
                  {PREFERRED_IDE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] tabular-nums text-ink-muted">
                  {typeof scoreBefore === 'number' && typeof scoreAfter === 'number' && (
                    <span className="rounded-full bg-[#10B981]/15 px-2 py-0.5 font-semibold text-[var(--morph-emerald-fg)]">
                      {scoreBefore !== scoreAfter
                        ? `Score ${scoreBefore} → ${scoreAfter}`
                        : `Score ${scoreAfter}/100`}
                    </span>
                  )}
                  <span className="rounded-full bg-surface-sc-high px-2 py-0.5">
                    {manifest.edits.length} live · {acceptedCodePlans.length} code
                  </span>
                  {lockedMood && (
                    <span className="rounded-full bg-surface-sc-high px-2 py-0.5 text-ink">
                      {lockedMood}
                    </span>
                  )}
                </div>
              </div>

              {acceptedCodePlans.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                    Queued plans:
                  </span>
                  {acceptedCodePlans.map((plan) => (
                    <span
                      key={plan.id}
                      className="inline-flex items-center gap-1 rounded-full bg-primary-container px-2.5 py-0.5 text-[11px] font-medium text-primary-on-container"
                    >
                      <span className="max-w-[200px] truncate">{plan.title}</span>
                      <span className="font-mono text-[11px] opacity-80">
                        ({plan.targetFiles[0] || plan.sectionLabel})
                      </span>
                      {onRemoveCodePlan && (
                        <button
                          type="button"
                          aria-label={`Remove ${plan.title}`}
                          onClick={() => onRemoveCodePlan(plan.id)}
                          className="ml-0.5 rounded-full hover:bg-black/15"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              )}
              {mcpHealth !== 'online' && (
                <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                  <span>Push changes straight to your IDE via local MCP.</span>
                  <button
                    type="button"
                    onClick={() => setViewMode('setup')}
                    className="shrink-0 font-medium text-[var(--morph-primary-fg)] hover:underline"
                  >
                    Connect IDE →
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Diff Tab: Unified Diff Summary (no sub-toggle) */}
          {viewMode === 'diff' && (
            <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
              <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                <FileDiff className="h-3.5 w-3.5 text-ink-subtle" strokeWidth={1.75} />
                <span>Unified Diff</span>
              </span>
              <span className="font-mono text-[11px] text-ink-subtle tabular-nums">
                {edits.filter((e) => e.enabled).length} selected · D:{responsiveSummary.desktop} T:{responsiveSummary.tablet} M:{responsiveSummary.mobile}
              </span>
            </div>
          )}

          {/* Connect IDE Tab: Single Test & Connect action + collapsed Advanced settings */}
          {viewMode === 'setup' && (
            <div className="space-y-2 text-[11px] text-ink-muted">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => checkMcpHealth()}
                    className="morph-press inline-flex h-8 items-center gap-1.5 rounded-[10px] bg-[#2563EB] px-3 text-[12px] font-medium text-white hover:bg-primary-hover"
                  >
                    <Wifi className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>{mcpHealth === 'checking' ? 'Testing…' : 'Test & Connect'}</span>
                  </button>
                  <span
                    role="status"
                    className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${
                      mcpHealth === 'online'
                        ? 'text-[var(--morph-emerald-fg)]'
                        : mcpHealth === 'checking'
                          ? 'text-ink-muted'
                          : 'text-ink-subtle'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${
                        mcpHealth === 'online'
                          ? 'bg-[#10B981]'
                          : mcpHealth === 'checking'
                            ? 'bg-[#2563EB]'
                            : 'bg-ink-subtle/60'
                      }`}
                    />
                    {mcpHealth === 'online'
                      ? `Connected (:${mcpPort})`
                      : mcpHealth === 'checking'
                        ? 'Checking…'
                        : 'Not connected'}
                  </span>
                </div>

                <button
                  type="button"
                  aria-expanded={advancedOpen}
                  onClick={() => setAdvancedOpen((v) => !v)}
                  className="morph-press inline-flex items-center gap-1 rounded-[8px] px-2 py-1 text-[11px] font-medium text-ink-muted hover:bg-surface-input hover:text-ink"
                >
                  <span>Advanced</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform duration-200 morph-ease ${
                      advancedOpen ? 'rotate-180' : ''
                    }`}
                    strokeWidth={1.75}
                  />
                </button>
              </div>

              {advancedOpen && (
                <div className="space-y-2 border-t border-[var(--morph-hairline)] pt-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={repoPath}
                      onChange={(e) => {
                        const val = e.target.value;
                        setRepoPath(val);
                        void saveMorphSettings({ repoPath: val });
                      }}
                      placeholder="Local repo path (/path/to/your-project)"
                      aria-label="Local repo path"
                      className="h-8 min-w-[200px] flex-1 rounded-[10px] bg-surface-input px-3 font-mono text-[11px] text-ink outline-none ring-1 ring-[var(--morph-hairline)] placeholder:text-ink-subtle focus:ring-2 focus:ring-[#2563EB]"
                    />
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      value={mcpPort}
                      onChange={(e) => {
                        const parsed = parseInt(e.target.value, 10);
                        if (!Number.isNaN(parsed) && parsed > 0 && parsed <= 65535) {
                          setMcpPort(parsed);
                          void saveMorphSettings({ mcpPort: parsed });
                        }
                      }}
                      aria-label="MCP port"
                      title="MCP server port"
                      className="h-8 w-20 rounded-[10px] bg-surface-input px-2.5 font-mono text-[11px] text-ink outline-none ring-1 ring-[var(--morph-hairline)] tabular-nums focus:ring-2 focus:ring-[#2563EB]"
                    />
                    <input
                      type="password"
                      value={mcpToken}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMcpToken(val);
                        void saveMorphSettings({ mcpToken: val });
                      }}
                      placeholder="Auth token"
                      aria-label="MCP auth token"
                      className="h-8 w-32 rounded-[10px] bg-surface-input px-3 font-mono text-[11px] text-ink outline-none ring-1 ring-[var(--morph-hairline)] placeholder:text-ink-subtle focus:ring-2 focus:ring-[#2563EB]"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handlePushHttp}
                      className="morph-press inline-flex h-7 items-center gap-1.5 rounded-[8px] bg-surface-input px-2.5 text-[11px] font-medium text-ink hover:bg-surface-hover"
                    >
                      <Send className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} />
                      Push HTTP
                    </button>
                    <button
                      type="button"
                      onClick={handlePushWs}
                      className="morph-press inline-flex h-7 items-center gap-1.5 rounded-[8px] bg-surface-input px-2.5 text-[11px] font-medium text-ink hover:bg-surface-hover"
                    >
                      <Wifi className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} />
                      Push WS
                    </button>
                    <span className="ml-auto truncate font-mono text-[11px] text-ink-subtle">
                      {endpoints.uiEditsUrl}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Ready to Ship Pre-Push Quality Gate (4-chip readiness bar) */}
        <div
          role="status"
          aria-live="polite"
          data-morph-ready-gate="true"
          className={`flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/60 px-5 py-2 text-[11px] font-medium ${
            guardrails.allClear ? 'bg-emerald-500/[0.06]' : 'bg-amber-500/[0.07]'
          }`}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center rounded-[6px] px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                guardrails.contrastIssues === 0
                  ? 'bg-emerald-500/15 text-[var(--morph-emerald-fg)]'
                  : 'bg-amber-500/15 text-[var(--morph-warning-fg)]'
              }`}
            >
              {guardrails.contrastIssues === 0
                ? 'WCAG AA ✓'
                : `WCAG AA · ${guardrails.contrastIssues} issue${guardrails.contrastIssues === 1 ? '' : 's'}`}
            </span>
            <span
              className={`inline-flex items-center rounded-[6px] px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                guardrails.overflowIssues === 0
                  ? 'bg-emerald-500/15 text-[var(--morph-emerald-fg)]'
                  : 'bg-amber-500/15 text-[var(--morph-warning-fg)]'
              }`}
            >
              {guardrails.overflowIssues === 0
                ? 'Mobile 390px ✓'
                : `Mobile 390px · ${guardrails.overflowIssues} overflow${guardrails.overflowIssues === 1 ? '' : 's'}`}
            </span>
            <span className="inline-flex items-center rounded-[6px] bg-surface-sc-high px-2 py-0.5 font-mono text-[11px] font-medium text-ink-muted tabular-nums">
              {edits.filter((e) => e.enabled).length} Direct / {acceptedCodePlans.length} AI
            </span>
            <span className="inline-flex items-center gap-1 rounded-[6px] bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--morph-emerald-fg)]">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
              Snapshot Armed
            </span>
          </div>
          {!guardrails.allClear && onAutoFixGuardrails && (
            <button
              type="button"
              onClick={() => onAutoFixGuardrails(guardrails.affectedContrastVreIds)}
              className="morph-press inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--morph-warning-fg)] ring-1 ring-amber-400/35 hover:bg-amber-500/30"
            >
              Auto-Fix
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto p-4 text-ink">
          {viewMode === 'diff' ? (
            <div className="space-y-2.5">
              {edits.length === 0 ? (
                <MorphEmptyState
                  icon={FileDiff}
                  title="Start editing or review this page"
                  description="Click any element to refine styles, or let Morph AI surface quick polish wins."
                  action={
                    onReviewPage
                      ? {
                          label: 'Review Page with Morph AI',
                          icon: Sparkles,
                          onClick: () => {
                            onClose();
                            onReviewPage();
                          },
                        }
                      : { label: 'Back to Canvas', onClick: onClose, variant: 'tonal' }
                  }
                />
              ) : (
                edits.map((ed) => (
                  <div
                    key={ed.id}
                    className={`rounded-[12px] bg-surface-input p-3 text-[11px] ring-1 ring-[var(--morph-hairline)] transition-opacity ${
                      ed.enabled ? 'opacity-100' : 'opacity-60'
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
                        <span className="whitespace-nowrap font-mono font-semibold text-[var(--morph-primary-fg)]">
                          &lt;{ed.target.component_name} /&gt;
                        </span>
                      </label>
                      <span
                        className="truncate font-mono text-[11px] text-ink-subtle"
                        title={
                          ed.applyScope === 'all_instances'
                            ? 'all .map() instances'
                            : ed.target.source_file || ed.target.fallback_selector
                        }
                      >
                        {ed.applyScope === 'all_instances'
                          ? 'all .map() instances'
                          : ed.target.source_file || ed.target.fallback_selector}
                      </span>
                    </div>
                    {ed.styleDeltas.length > 0 || ed.textDelta || ed.deleted || ed.overrides?.display === 'none' ? (
                      <div className="space-y-1 font-mono text-[11px]">
                        {(ed.deleted || ed.overrides?.display === 'none') &&
                          !ed.styleDeltas.some((d) => d.property === 'display' && d.after === 'none') && (
                            <div className="flex flex-wrap items-center gap-1.5 rounded bg-surface-elevated px-2 py-1">
                              <span className="text-ink-muted">visibility:</span>
                              <span className="rounded bg-rose-500/12 px-1.5 py-0.5 text-[var(--morph-danger-fg)]">
                                - visible
                              </span>
                              <span className="rounded bg-emerald-500/12 px-1.5 py-0.5 text-[var(--morph-emerald-fg)]">
                                + display: none (hidden)
                              </span>
                            </div>
                          )}
                        {ed.textDelta && (
                          <div className="flex flex-wrap items-center gap-1.5 rounded bg-surface-elevated px-2 py-1">
                            <span className="text-ink-muted">text:</span>
                            <span className="rounded bg-rose-500/12 px-1.5 py-0.5 text-[var(--morph-danger-fg)]">
                              - &quot;{ed.textDelta.before || ''}&quot;
                            </span>
                            <span className="rounded bg-emerald-500/12 px-1.5 py-0.5 text-[var(--morph-emerald-fg)]">
                              + &quot;{ed.textDelta.after || ''}&quot;
                            </span>
                          </div>
                        )}
                        {ed.styleDeltas.map((d) => (
                          <div
                            key={`${ed.id}_${d.property}`}
                            className="flex flex-wrap items-center gap-1.5 rounded bg-surface-elevated px-2 py-1"
                          >
                            <span className="text-ink-muted">{d.property}:</span>
                            <span className="rounded bg-rose-500/12 px-1.5 py-0.5 text-[var(--morph-danger-fg)]">
                              - {d.before || 'auto'}
                            </span>
                            <span className="rounded bg-emerald-500/12 px-1.5 py-0.5 text-[var(--morph-emerald-fg)]">
                              + {d.after}
                            </span>
                            <span className="ml-auto rounded-full bg-surface-sc-high px-2 py-0.5 text-[11px] font-medium text-[var(--morph-primary-fg)]">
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
          ) : viewMode === 'prompt' && edits.length === 0 && acceptedCodePlans.length === 0 ? (
            <MorphEmptyState
              icon={Sparkles}
              tone="primary"
              title="Ready to build your IDE prompt"
              description="Click any element to start editing, or run a page review to queue high-impact fixes."
              action={
                onReviewPage
                  ? {
                      label: 'Review Page with Morph AI',
                      icon: Sparkles,
                      onClick: () => {
                        onClose();
                        onReviewPage();
                      },
                    }
                  : { label: 'Back to Canvas', onClick: onClose, variant: 'tonal' }
              }
            />
          ) : (
            <pre
              className="whitespace-pre-wrap break-words rounded-[12px] bg-surface-input p-3.5 font-mono text-[11px] leading-relaxed text-ink"
              style={{ border: '1px solid var(--morph-hairline)' }}
            >
              {displayCode}
            </pre>
          )}
        </div>

        {/* Status Bar */}
        {bridgeStatus.state !== 'idle' && (
          <div
            role={bridgeStatus.state === 'error' ? 'alert' : 'status'}
            className={`flex items-center justify-between gap-2 border-t border-surface-border px-4 py-2 text-[11px] ${
              bridgeStatus.state === 'ok'
                ? 'bg-figma-green/10 text-[var(--morph-emerald-fg)]'
                : bridgeStatus.state === 'error'
                  ? 'bg-figma-red/10 text-[var(--morph-danger-fg)]'
                  : 'bg-figma-blue/10 text-[var(--morph-primary-fg)]'
            }`}
          >
            <span className="min-w-0 truncate">{bridgeStatus.msg}</span>
            {bridgeStatus.state === 'error' && bridgeStatus.lastTransport && (
              <button
                type="button"
                onClick={bridgeStatus.lastTransport === 'ws' ? handlePushWs : handlePushHttp}
                className="shrink-0 rounded bg-figma-red/20 px-2 py-0.5 font-semibold text-[var(--morph-danger-fg)] hover:bg-figma-red/30"
              >
                Retry
              </button>
            )}
          </div>
        )}

        {/* Footer: Revert All | ⋯ Overflow (Download Session JSON / Import Session) | Single Primary Copy CTA */}
        <div className="flex items-center justify-between gap-2 border-t border-[var(--morph-hairline)] px-4 py-2.5">
          <button
            type="button"
            onClick={() => {
              onRevertAll();
              onClose();
            }}
            className="flex items-center gap-1 whitespace-nowrap rounded-lg border border-figma-red/30 bg-figma-red/10 px-2.5 py-1.5 text-[11px] font-medium text-[var(--morph-danger-fg)] hover:bg-figma-red/20"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Revert All
          </button>

          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.morph.json"
              onChange={handleImportFile}
              className="hidden"
            />

            <div ref={moreMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setShowMoreMenu((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={showMoreMenu}
                aria-label="More export options"
                title="Export or import session JSON"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-surface-border bg-surface-input text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>

              {showMoreMenu && (
                <div
                  role="menu"
                  className="morph-surface morph-popover-enter absolute bottom-full right-0 z-50 mb-1.5 w-44 overflow-hidden rounded-[12px] py-1 shadow-2xl"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowMoreMenu(false);
                      const html = buildReviewSnapshotHtml({
                        pageUrl: window.location.href,
                        pageTitle: document.title || 'Morph Review Snapshot',
                        edits,
                        acceptedCodePlans,
                        beforeSnapshots,
                      });
                      downloadFile('morph-review-snapshot.html', html, 'text/html;charset=utf-8');
                    }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] text-ink hover:bg-surface-hover"
                  >
                    <FileDiff className="h-3.5 w-3.5 text-ink-muted" />
                    Download Review Snapshot (.html)
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowMoreMenu(false);
                      handleDownloadSession();
                    }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] text-ink hover:bg-surface-hover"
                  >
                    <Download className="h-3.5 w-3.5 text-ink-muted" />
                    Download Session JSON
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowMoreMenu(false);
                      fileInputRef.current?.click();
                    }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] text-ink hover:bg-surface-hover"
                  >
                    <Upload className="h-3.5 w-3.5 text-ink-muted" />
                    Import Session
                  </button>
                </div>
              )}
            </div>

            {viewMode === 'prompt' && mcpHealth === 'online' ? (
              <>
                <WaveReveal
                  type="center"
                  duration={0.45}
                  colors={['#10B981', '#34D399', '#2563EB']}
                  revealed={copied}
                  className="rounded-lg"
                  revealedContent={
                    <div
                      role="status"
                      className="flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--morph-emerald-btn)] px-3 text-[11px] font-semibold text-white"
                    >
                      <Check className="h-3.5 w-3.5 shrink-0" />
                      <span>Copied</span>
                    </div>
                  }
                >
                  <button
                    type="button"
                    onClick={handleCopy}
                    aria-label="Copy Prompt"
                    title="Copy Prompt"
                    className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-surface-border bg-surface-input px-3 text-[11px] font-medium text-ink transition-colors hover:bg-surface-hover"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy Prompt</span>
                  </button>
                </WaveReveal>
                <button
                  type="button"
                  onClick={handlePushHttp}
                  disabled={bridgeStatus.state === 'sending'}
                  className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--morph-emerald-btn)] px-4 text-[11px] font-semibold text-white transition-colors hover:bg-[var(--morph-emerald-btn-hover)] disabled:opacity-60"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{bridgeStatus.state === 'sending' ? 'Sending...' : 'Send to Agent'}</span>
                </button>
              </>
            ) : (
              <WaveReveal
                type="center"
                duration={0.45}
                colors={['#10B981', '#34D399', '#2563EB']}
                revealed={copied}
                className="rounded-lg"
                revealedContent={
                  <div
                    role="status"
                    className="flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--morph-emerald-btn)] px-3.5 text-[11px] font-semibold text-white"
                  >
                    <Check className="h-3.5 w-3.5 shrink-0" />
                    <span>Copied to clipboard</span>
                  </div>
                }
              >
                <button
                  type="button"
                  onClick={handleCopy}
                  className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-4 text-[11px] font-semibold text-white hover:bg-primary-hover"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {primaryCopyLabel}
                </button>
              </WaveReveal>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
