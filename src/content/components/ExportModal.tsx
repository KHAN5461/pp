import React, { useEffect, useRef, useState } from 'react';
import { Camera, Check, ChevronDown, Copy, Download, FileCode2, RotateCcw, Send, Code2, Terminal, Upload, Wifi, X } from 'lucide-react';
import type { EditSession, ExtensionMessage, ScreenshotPair } from '../../types/editor';
import { compileAgentJson, generateTailwindCssPatch, type TargetStack } from '../../utils/jsonCompiler';
import { buildShareableHtmlReport } from '../../utils/htmlReport';
import { buildPlaywrightSpec } from '../../utils/playwrightExporter';
import { buildAgentPrompt, detectFramework, frameworkLabel } from '../../utils/promptBuilder';
import type { AiTasteProfile } from '../../utils/antiSlop';
import { compileResponsiveSummary } from '../../utils/studioBridge';
import { captureHudFreeTab, cropDataUrl } from '../utils/snapshot';

interface ExportModalProps {
  edits: EditSession[];
  beforeSnapshots?: Record<string, string>;
  extraInstruction?: string;
  tasteProfile?: AiTasteProfile;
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
  onToggleEditEnabled,
  onImportSession,
  onRevertAll,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [includeWrapper, setIncludeWrapper] = useState(true);
  const [minified, setMinified] = useState(false);
  const [stack, setStack] = useState<TargetStack>('react-tailwind');
  const [viewMode, setViewMode] = useState<'json' | 'prompt' | 'diff' | 'patch' | 'setup'>('json');
  const [copied, setCopied] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [mcpToken, setMcpToken] = useState<string>(() => {
    try {
      return localStorage.getItem('morph_mcp_token') || '';
    } catch {
      return '';
    }
  });
  const [repoPath, setRepoPath] = useState<string>(() => {
    try {
      return localStorage.getItem('morph_repo_path') || '';
    } catch {
      return '';
    }
  });
  const [bridgeStatus, setBridgeStatus] = useState<{
    state: 'idle' | 'sending' | 'ok' | 'error';
    msg?: string;
    lastTransport?: 'http' | 'ws';
  }>({
    state: 'idle',
  });
  const [mcpHealth, setMcpHealth] = useState<'checking' | 'online' | 'offline'>('offline');

  const checkMcpHealth = () => {
    if (!chrome.runtime?.id) return;
    setMcpHealth('checking');
    try {
      chrome.runtime.sendMessage(
        { type: 'CHECK_MCP_HEALTH', endpoint: 'http://127.0.0.1:4567/health' } satisfies ExtensionMessage,
        (res?: { ok?: boolean }) => {
          setMcpHealth(res?.ok ? 'online' : 'offline');
        }
      );
    } catch {
      setMcpHealth('offline');
    }
  };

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

  useEffect(() => {
    if (chrome.runtime?.id && chrome.runtime.id !== 'morph-web-studio') {
      checkMcpHealth();
    }
  }, []);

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
    const blob = new Blob([JSON.stringify(edits, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `session-${Date.now()}.morph.json`;
    a.click();
    URL.revokeObjectURL(url);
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
  const promptText = buildAgentPrompt(manifest, detectedFw);
  const patchText = generateTailwindCssPatch(edits);
  const normalizedRepo = repoPath.trim().replace(/[\\/]+$/, '');
  const mcpScriptArg = normalizedRepo
    ? `${normalizedRepo}/mcp-server/morph-mcp.mjs`
    : '<path-to-morph>/mcp-server/morph-mcp.mjs';
  const mcpSetupConfig = JSON.stringify(
    {
      mcpServers: {
        morph: {
          command: 'node',
          args: [mcpScriptArg],
          env: mcpToken.trim()
            ? { MORPH_TOKEN: mcpToken.trim() }
            : { MORPH_NO_AUTH: '1' },
        },
      },
    },
    null,
    2
  );
  const displayCode =
    viewMode === 'json'
      ? jsonText
      : viewMode === 'prompt'
      ? promptText
      : viewMode === 'patch'
      ? patchText
      : mcpSetupConfig;

  const handleCopy = async () => {
    const payload =
      viewMode === 'json' && includeWrapper
        ? `Apply the following UI diff to my codebase:\n\n\`\`\`json\n${jsonText}\n\`\`\``
        : displayCode;
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = payload;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        if (ok) {
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
          return;
        }
      } catch {
        // Fallback also blocked
      }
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
    setBridgeStatus({ state: 'sending', msg: 'Capturing element snapshots & sending to localhost:4567...', lastTransport: 'http' });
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
        endpoint: 'http://localhost:4567/api/ui-edits',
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
            msg: res?.error || 'No local MCP server listening on localhost:4567.',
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
    setBridgeStatus({ state: 'sending', msg: 'Capturing snapshots & connecting ws://localhost:4567...', lastTransport: 'ws' });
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
        wsUrl: 'ws://localhost:4567',
        payload,
        token: mcpToken.trim() || undefined,
      } satisfies ExtensionMessage,
      (res: { ok?: boolean; error?: string } | undefined) => {
        if (res?.ok) {
          setBridgeStatus({ state: 'ok', msg: 'Sent over WebSocket to ws://localhost:4567.', lastTransport: 'ws' });
        } else {
          setBridgeStatus({
            state: 'error',
            msg: res?.error || 'WebSocket bridge unavailable at ws://localhost:4567.',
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
    <div className="pointer-events-auto fixed inset-0 z-[2147483647] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="morph-surface morph-enter flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-surface-border bg-surface text-ink">
        <div className="flex items-center justify-between border-b border-surface-border px-4 py-3">
          <div>
            <h2 className="text-xs font-semibold text-ink">Export Visual Intent</h2>
            <p className="text-[10px] text-ink-muted">
              {manifest.edits.length} active edit{manifest.edits.length === 1 ? '' : 's'} compiled to{' '}
              <span className="font-mono text-figma-violet">react-visual-intent/v1</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="rounded-md p-1.5 text-ink-muted hover:bg-surface-hover hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-border bg-surface-elevated px-4 py-2">
          <div className="flex items-center gap-0.5 rounded-lg bg-surface p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('json')}
              className={`whitespace-nowrap rounded-md px-2.5 py-1 text-[10px] font-medium transition ${
                viewMode === 'json' ? 'bg-figma-blue text-white' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Agent JSON
            </button>
            <button
              type="button"
              onClick={() => setViewMode('prompt')}
              className={`flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 text-[10px] font-medium transition ${
                viewMode === 'prompt' ? 'bg-violet-600 text-white' : 'text-ink-muted hover:text-ink'
              }`}
              title={`Auto-detected: ${frameworkLabel(detectedFw)}`}
            >
              Prompt ({frameworkLabel(detectedFw)})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('patch')}
              className={`flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 text-[10px] font-medium transition ${
                viewMode === 'patch' ? 'bg-figma-blue text-white' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Code2 className="h-3 w-3" />
              Tailwind / CSS Patch
            </button>
            <button
              type="button"
              onClick={() => setViewMode('diff')}
              className={`flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 text-[10px] font-medium transition ${
                viewMode === 'diff' ? 'bg-emerald-600 text-white' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <FileCode2 className="h-3 w-3" />
              PR Diff Preview
            </button>
            <button
              type="button"
              onClick={() => setViewMode('setup')}
              className={`flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 text-[10px] font-medium transition ${
                viewMode === 'setup' ? 'bg-surface-input text-ink ring-1 ring-surface-border' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Terminal className="h-3 w-3" />
              Connect IDE
            </button>
          </div>

          {viewMode === 'json' && (
            <div className="flex items-center gap-3 text-[10px] text-ink-muted">
              <select
                value={stack}
                onChange={(e) => setStack(e.target.value as TargetStack)}
                title="Target Stack Instruction"
                className="rounded bg-surface-input px-2 py-1 text-[10px] text-ink outline-none"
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
                  try {
                    localStorage.setItem('morph_mcp_token', val);
                  } catch {
                    // Ignore storage error
                  }
                }}
                placeholder="MCP Token"
                title="Bearer token printed by morph-mcp (X-Morph-Token)"
                className="w-24 rounded bg-surface-input px-2 py-1 font-mono text-[10px] text-ink outline-none placeholder:text-ink-muted"
              />
            </div>
          )}
          {viewMode === 'setup' && (
            <div className="flex flex-wrap items-center gap-2 text-[10px] text-ink-muted">
              <label className="text-ink-subtle">Local Repo Path:</label>
              <input
                type="text"
                value={repoPath}
                onChange={(e) => {
                  const val = e.target.value;
                  setRepoPath(val);
                  try {
                    localStorage.setItem('morph_repo_path', val);
                  } catch {
                    // Ignore storage error
                  }
                }}
                placeholder="c:/Users/you/Documents/morph"
                className="min-w-[220px] flex-1 rounded bg-surface-input px-2 py-1 font-mono text-[10px] text-ink outline-none placeholder:text-ink-subtle"
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-border bg-surface-elevated/60 px-4 py-2 font-mono text-[10px] text-ink-muted tabular-nums">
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
          <button
            type="button"
            onClick={checkMcpHealth}
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium whitespace-nowrap transition ${
              mcpHealth === 'online'
                ? 'bg-emerald-500/15 text-emerald-400'
                : mcpHealth === 'checking'
                ? 'bg-blue-500/15 text-blue-400'
                : 'bg-surface-input text-ink-muted hover:text-ink'
            }`}
            title="Ping local Morph MCP server on localhost:4567"
          >
            <Wifi className="h-2.5 w-2.5" />
            <span>
              {mcpHealth === 'online' ? 'MCP Online' : mcpHealth === 'checking' ? 'Pinging...' : 'MCP Offline · Ping'}
            </span>
          </button>
        </div>

        <div className="flex-1 overflow-auto bg-[#161616] p-4">
          {viewMode === 'diff' ? (
            <div className="space-y-2.5">
              {edits.length === 0 ? (
                <p className="text-[11px] text-ink-muted">No edits recorded yet.</p>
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
                        <span className="font-mono font-semibold text-sky-400">
                          &lt;{ed.target.component_name} /&gt;
                        </span>
                      </label>
                      <span className="truncate font-mono text-[9px] text-ink-subtle">
                        {ed.applyScope === 'all_instances' ? 'all .map() instances' : ed.target.source_file || ed.target.fallback_selector}
                      </span>
                    </div>
                    {ed.styleDeltas.length > 0 ? (
                      <div className="space-y-1 font-mono text-[10px]">
                        {ed.styleDeltas.map((d) => (
                          <div
                            key={`${ed.id}_${d.property}`}
                            className="flex flex-wrap items-center gap-1.5 rounded bg-surface-elevated px-2 py-1"
                          >
                            <span className="text-ink-muted">{d.property}:</span>
                            <span className="text-rose-300">- {d.before || 'auto'}</span>
                            <span className="text-emerald-300">+ {d.after}</span>
                            <span className="ml-auto rounded bg-surface-input px-1.5 py-0.5 text-[9px] text-sky-300">
                              {d.tailwindSuggestion}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[10px] text-ink-muted">
                        {ed.userIntentNote || `${(ed.comments ?? []).length} comment(s)`}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          ) : (
            <pre className="whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-slate-200">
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

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-surface-border bg-surface px-4 py-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onRevertAll();
                onClose();
              }}
              className="flex items-center gap-1.5 rounded-lg border border-figma-red/30 bg-figma-red/10 px-3 py-1.5 text-[11px] font-medium text-figma-red hover:bg-figma-red/20"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Revert Live DOM
            </button>
            <button
              type="button"
              onClick={() => {
                const html = buildShareableHtmlReport(edits, window.location.href, tasteProfile);
                const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `morph-critique-${Date.now()}.html`;
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface-input px-2.5 py-1.5 text-[11px] font-medium text-ink hover:bg-surface-hover"
              title="Download self-contained shareable HTML critique report"
            >
              <Download className="h-3.5 w-3.5" />
              HTML Report
            </button>
            <button
              type="button"
              onClick={() => {
                const spec = buildPlaywrightSpec(window.location.href, edits);
                const blob = new Blob([spec], { type: 'text/typescript;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'morph.spec.ts';
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface-input px-2.5 py-1.5 text-[11px] font-medium text-ink hover:bg-surface-hover"
              title="Download runnable Playwright regression spec (morph.spec.ts)"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              morph.spec.ts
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

            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface-input px-3 py-1.5 text-[11px] font-medium text-ink hover:bg-surface-hover"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-figma-green" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied!' : viewMode === 'json' ? 'Copy JSON' : viewMode === 'prompt' ? 'Copy Prompt' : viewMode === 'patch' ? 'Copy Patch' : 'Copy Config'}
            </button>

            <div className="relative flex items-center">
              <button
                type="button"
                onClick={handlePushHttp}
                className="flex items-center gap-1.5 whitespace-nowrap rounded-l-lg bg-figma-blue px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-figma-blueHover"
              >
                <Send className="h-3.5 w-3.5" />
                Push to MCP
              </button>
              <button
                type="button"
                onClick={() => setShowMoreMenu((v) => !v)}
                aria-label="More export options"
                title="More export options"
                className="flex items-center rounded-r-lg border-l border-white/20 bg-figma-blue px-2 py-1.5 text-white hover:bg-figma-blueHover"
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </button>

              {showMoreMenu && (
                <div className="morph-surface absolute bottom-full right-0 mb-1.5 w-48 overflow-hidden rounded-lg border border-surface-border bg-surface py-1 shadow-xl">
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
