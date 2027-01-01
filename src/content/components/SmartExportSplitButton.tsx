import React, { useEffect, useMemo, useRef } from 'react';
import {
  ChevronDown,
  Copy,
  FileCode2,
  FileDiff,
  GitBranch,
  Plug,
  Send,
  Sparkles,
  Zap,
} from 'lucide-react';
import { Z_LAYERS } from '../zLayers';
import { useCanvasUiState } from '../hooks/useCanvasUiState';

export type SmartExportActionId =
  | 'smart-push'
  | 'push-branch'
  | 'direct-patch'
  | 'send-agent-prompt'
  | 'review-diff'
  | 'copy-prompt'
  | 'copy-diff'
  | 'copy-json'
  | 'review-snapshot'
  | 'connect-ide';

export interface SmartExportFlyoutItem {
  id: SmartExportActionId;
  label: string;
  isDefault?: boolean;
}

export interface SmartExportConfig {
  isOnline: boolean;
  primaryLabel: string;
  primaryActionId: SmartExportActionId;
  flyoutItems: SmartExportFlyoutItem[];
}

export interface SmartExportConfigInput {
  ideBridgeConnected: boolean;
  ideName?: string;
  editCount: number;
  directPatchCount?: number;
  aiPlanCount?: number;
}

/**
 * Pure state resolver for the context-aware Export split-button and flyout menu.
 */
export function getSmartExportConfig(input: SmartExportConfigInput): SmartExportConfig {
  const {
    ideBridgeConnected,
    ideName = 'IDE',
    editCount,
    directPatchCount = editCount,
    aiPlanCount = 0,
  } = input;

  if (ideBridgeConnected) {
    const flyoutItems: SmartExportFlyoutItem[] = [
      {
        id: 'smart-push',
        label: `Smart Push (${directPatchCount} direct · ${aiPlanCount} AI)`,
        isDefault: true,
      },
      ...(aiPlanCount > 0
        ? [
            {
              id: 'push-branch' as const,
              label: 'Push to Branch (morph/ui-polish)',
            },
          ]
        : []),
      { id: 'direct-patch', label: 'Direct Patch Only' },
      { id: 'send-agent-prompt', label: `Send Full Prompt to ${ideName} Agent` },
      { id: 'review-diff', label: 'Review Diff & Export Modal' },
    ];
    return {
      isOnline: true,
      primaryLabel: editCount > 0 ? `Push (${editCount})` : 'Push',
      primaryActionId: 'smart-push',
      flyoutItems,
    };
  }

  return {
    isOnline: false,
    primaryLabel: editCount > 0 ? `Copy Prompt (${editCount})` : 'Copy Prompt',
    primaryActionId: 'copy-prompt',
    flyoutItems: [
      { id: 'copy-prompt', label: 'Copy AI Prompt', isDefault: true },
      { id: 'copy-diff', label: 'Copy CSS / Tailwind Diff' },
      { id: 'copy-json', label: 'Copy JSON Patch' },
      { id: 'connect-ide', label: 'Connect IDE Plugin…' },
    ],
  };
}

function renderActionIcon(id: SmartExportActionId): React.ReactNode {
  switch (id) {
    case 'smart-push':
      return <Zap className="h-3.5 w-3.5 shrink-0 text-[#10B981]" strokeWidth={1.75} />;
    case 'push-branch':
      return <GitBranch className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" strokeWidth={1.75} />;
    case 'direct-patch':
      return <FileCode2 className="h-3.5 w-3.5 shrink-0 text-ink-muted" strokeWidth={1.75} />;
    case 'send-agent-prompt':
      return <Send className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" strokeWidth={1.75} />;
    case 'review-diff':
      return <FileDiff className="h-3.5 w-3.5 shrink-0 text-ink-muted" strokeWidth={1.75} />;
    case 'copy-prompt':
      return <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" strokeWidth={1.75} />;
    case 'copy-diff':
      return <FileDiff className="h-3.5 w-3.5 shrink-0 text-ink-muted" strokeWidth={1.75} />;
    case 'copy-json':
      return <Copy className="h-3.5 w-3.5 shrink-0 text-ink-muted" strokeWidth={1.75} />;
    case 'connect-ide':
      return <Plug className="h-3.5 w-3.5 shrink-0 text-[#10B981]" strokeWidth={1.75} />;
  }
}

export interface SmartExportSplitButtonProps {
  ideBridgeConnected: boolean;
  ideName?: string;
  editCount: number;
  directPatchCount?: number;
  aiPlanCount?: number;
  wcagIssues?: number;
  mobileOverflows?: number;
  snapshotArmed?: boolean;
  onAction: (action: SmartExportActionId) => void;
  className?: string;
}

/**
 * Context-aware Export split-button rendered in Morph's primary Studio action slot.
 * Switches live between `Push (N) ▾` (IDE Plugin online) and `Copy Prompt (N) ▾` (offline).
 * All inner button and flyout menu surfaces are 100% solid.
 */
export const SmartExportSplitButton: React.FC<SmartExportSplitButtonProps> = React.memo(({
  ideBridgeConnected,
  ideName = 'IDE',
  editCount,
  directPatchCount,
  aiPlanCount,
  wcagIssues = 0,
  mobileOverflows = 0,
  snapshotArmed = true,
  onAction,
  className = '',
}) => {
  const { activePopover, setActivePopover } = useCanvasUiState();
  const open = activePopover === 'export-flyout';
  const rootRef = useRef<HTMLDivElement | null>(null);

  const config = useMemo(
    () =>
      getSmartExportConfig({
        ideBridgeConnected,
        ideName,
        editCount,
        directPatchCount,
        aiPlanCount,
      }),
    [ideBridgeConnected, ideName, editCount, directPatchCount, aiPlanCount]
  );

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const node = rootRef.current;
      if (!node) return;
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      if (!path.includes(node) && !(e.target instanceof Node && node.contains(e.target))) {
        setActivePopover('none');
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setActivePopover('none');
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, setActivePopover]);

  const primaryBgClass = config.isOnline
    ? 'bg-[#047857] hover:bg-[#065F46] text-white'
    : 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white';

  return (
    <div
      ref={rootRef}
      data-morph-smart-export={config.isOnline ? 'online' : 'offline'}
      className={`relative inline-flex items-stretch rounded-[10px] shadow-sm ${className}`}
    >
      <button
        type="button"
        aria-label={config.primaryLabel}
        onClick={() => onAction(config.primaryActionId)}
        className={`morph-press inline-flex h-8 items-center gap-1 rounded-l-[10px] px-2 text-[12px] font-medium whitespace-nowrap tabular-nums transition-colors duration-[120ms] sm:gap-1.5 sm:px-3 ${primaryBgClass}`}
      >
        {config.isOnline ? (
          <span
            aria-hidden="true"
            className="h-2 w-2 shrink-0 rounded-full bg-[#34D399]"
          />
        ) : (
          <Copy className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        )}
        <span className="hidden sm:inline">{config.primaryLabel}</span>
        {editCount > 0 && (
          <span className="inline-flex rounded-[6px] bg-black/20 px-1 py-0.5 font-mono text-[11px] leading-none font-medium tabular-nums sm:hidden">
            {editCount}
          </span>
        )}
      </button>

      <span
        aria-hidden="true"
        className={`w-px ${config.isOnline ? 'bg-[#065F46]' : 'bg-[#1D4ED8]'}`}
      />

      <button
        type="button"
        aria-label="Export options"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setActivePopover(open ? 'none' : 'export-flyout');
        }}
        className={`morph-press inline-flex h-8 w-6 items-center justify-center rounded-r-[10px] transition-colors duration-[120ms] sm:w-7 ${primaryBgClass}`}
      >
        <ChevronDown
          className={`h-3.5 w-3.5 transition-transform duration-[120ms] ${open ? 'rotate-180' : ''}`}
          strokeWidth={2}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Smart export actions"
          className="morph-popover-enter absolute bottom-full right-0 mb-2 w-72 rounded-[12px] bg-surface-sc p-1.5 text-ink shadow-xl"
          style={{ border: '1px solid var(--morph-hairline)', zIndex: Z_LAYERS.OVERLAY_MENUS }}
        >
          {/* Ready to Ship 4-chip pre-push quality gate */}
          <div
            data-morph-ready-gate="true"
            className="mb-1.5 flex flex-wrap items-center gap-1 border-b border-[var(--morph-hairline)] px-1 pb-1.5"
          >
            <span
              className={`inline-flex items-center rounded-[6px] px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums ${
                wcagIssues === 0
                  ? 'bg-emerald-500/12 text-[var(--morph-emerald-fg)]'
                  : 'bg-amber-500/12 text-[var(--morph-warning-fg)]'
              }`}
            >
              {wcagIssues === 0 ? 'WCAG AA ✓' : `WCAG ${wcagIssues}!`}
            </span>
            <span
              className={`inline-flex items-center rounded-[6px] px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums ${
                mobileOverflows === 0
                  ? 'bg-emerald-500/12 text-[var(--morph-emerald-fg)]'
                  : 'bg-amber-500/12 text-[var(--morph-warning-fg)]'
              }`}
            >
              {mobileOverflows === 0 ? 'Mobile 390px ✓' : `390px ${mobileOverflows}!`}
            </span>
            <span className="inline-flex items-center rounded-[6px] bg-surface-sc-high px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-muted tabular-nums">
              {directPatchCount ?? editCount} Direct / {aiPlanCount ?? 0} AI
            </span>
            <span
              className={`inline-flex items-center rounded-[6px] px-1.5 py-0.5 font-mono text-[11px] font-medium ${
                snapshotArmed
                  ? 'bg-emerald-500/12 text-[var(--morph-emerald-fg)]'
                  : 'bg-surface-sc-high text-ink-subtle'
              }`}
            >
              {snapshotArmed ? 'Snapshot Armed' : 'No Snapshot'}
            </span>
          </div>
          {config.flyoutItems.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              onClick={() => {
                setActivePopover('none');
                onAction(item.id);
              }}
              className={`flex h-8 w-full items-center gap-2 rounded-[8px] px-2.5 text-left text-[12px] transition-colors duration-[120ms] hover:bg-surface-sc-highest ${
                item.isDefault ? 'bg-surface-sc-high font-semibold text-ink' : 'font-medium text-ink'
              }`}
            >
              {renderActionIcon(item.id)}
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
});
