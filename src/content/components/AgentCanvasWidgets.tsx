import React, { useEffect, useState } from 'react';
import { Z_LAYERS } from '../zLayers';
import { Bot, Check, RotateCcw, Send, Sparkles, X } from 'lucide-react';
import type {
  AgentQuestionState,
  AgentStatusState,
  AgentVariantOption,
  AgentVariantProposal,
} from '../../types/editor';
import type { AgentCursorState, AgentHaloState } from '../hooks/useAgentChoreographer';
import { safeQueryVreElement } from '../../core/dom/domHelpers';
import {
  clampFloatingToolbarRect,
  isRectInViewport,
  type SafeViewportBounds,
} from '../../core/dom/geometry';

export interface MicroDeltaBadge {
  id: string;
  vreId: string;
  label: string;
  createdAt: number;
}

export interface AiTouchedCssDelta {
  property: string;
  before: string;
  after: string;
}

export interface AiTouchedElementItem {
  vreId: string;
  label: string;
  cssOverrides: Record<string, string>;
  cssDeltas?: AiTouchedCssDelta[];
}

export interface MultiAgentCursorItem {
  id: string;
  role: 'Layout' | 'A11y' | 'Copy';
  x: number;
  y: number;
  status: string;
}

const MULTI_AGENT_COLORS: Record<MultiAgentCursorItem['role'], string> = {
  Layout: '#2563EB',
  A11y: '#10B981',
  Copy: '#F59E0B',
};

interface AgentCanvasWidgetsProps {
  agentStatus: AgentStatusState | null;
  agentQuestion: AgentQuestionState | null;
  agentVariants: AgentVariantProposal | null;
  activeVariantId: string | null;
  agentCursor?: AgentCursorState | null;
  multiAgentCursors?: MultiAgentCursorItem[];
  agentHalo?: AgentHaloState | null;
  microDeltaBadges?: MicroDeltaBadge[];
  aiTouchedItems?: AiTouchedElementItem[];
  onRevertAiTouched?: (vreId: string) => void;
  onReplyQuestion: (requestId: string, answer: string) => void;
  onPreviewVariant: (variant: AgentVariantOption | null) => void;
  onAcceptVariant: (requestId: string, variant: AgentVariantOption) => void;
  onDismissVariants: (requestId: string) => void;
  safeBounds?: SafeViewportBounds;
}

function getElementRect(vreId: string): DOMRect | null {
  const el = safeQueryVreElement(vreId);
  return el ? el.getBoundingClientRect() : null;
}

/**
 * Non-blocking Canva AI × Figma multiplayer presence layer:
 * - GPU-transformed Agent Emerald (#10B981) pointer cursor + compact `Morph AI` pill tag
 * - Breathing 1.5px Emerald halo (`rgba(16,185,129,0.06)` tint) + lite-frosted top-left status badge
 * - Auto-fading (1.4s) Emerald micro-delta tags at the top-right corner after each step
 * - Persistent 6px Emerald dots on AI-edited elements revealing a 1-click Revert action on hover
 * - Spatial agent questions and A/B variant switcher
 */
export const AgentCanvasWidgets: React.FC<AgentCanvasWidgetsProps> = ({
  agentStatus,
  agentQuestion,
  agentVariants,
  activeVariantId,
  agentCursor = null,
  multiAgentCursors = [],
  agentHalo = null,
  microDeltaBadges = [],
  aiTouchedItems = [],
  onRevertAiTouched,
  onReplyQuestion,
  onPreviewVariant,
  onAcceptVariant,
  onDismissVariants,
  safeBounds,
}) => {
  const [, setTick] = useState(0);
  const [replyDraft, setReplyDraft] = useState('');
  const [hoveredDotVreId, setHoveredDotVreId] = useState<string | null>(null);

  const needsScrollSync =
    Boolean(agentStatus) ||
    Boolean(agentQuestion) ||
    Boolean(agentVariants) ||
    microDeltaBadges.length > 0 ||
    aiTouchedItems.length > 0;

  useEffect(() => {
    if (!needsScrollSync) return;
    let rafId = 0;
    const bump = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        setTick((t) => t + 1);
      });
    };
    window.addEventListener('scroll', bump, { passive: true, capture: true });
    window.addEventListener('resize', bump, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', bump, { capture: true });
      window.removeEventListener('resize', bump);
    };
  }, [needsScrollSync]);

  const statusRect = agentStatus ? getElementRect(agentStatus.vreId) : null;
  const questionRect = agentQuestion ? getElementRect(agentQuestion.vreId) : null;
  const variantRect = agentVariants ? getElementRect(agentVariants.vreId) : null;

  const haloRect = agentHalo?.rect ?? null;
  const haloPlaceBelow = haloRect ? haloRect.top < 36 : false;
  const haloIsRollback = agentHalo?.phase === 'rolled-back';
  const haloIsDone = agentHalo?.phase === 'done';
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const resolvedSafeBounds: SafeViewportBounds = safeBounds ?? {
    left: 12,
    top: 12,
    right: vw - 12,
    bottom: vh - 12,
  };
  const variantPos =
    agentVariants && variantRect && agentVariants.variants.length > 0 && isRectInViewport(variantRect, vw, vh)
      ? clampFloatingToolbarRect(
          variantRect,
          { width: 308, height: 34 },
          resolvedSafeBounds,
          { gap: 8, align: 'start', preferPlacement: 'above', viewportWidth: vw, viewportHeight: vh }
        )
      : null;

  return (
    <div className="pointer-events-none fixed inset-0" style={{ zIndex: Z_LAYERS.AGENT_WIDGETS }}>
      {/* Multi-Agent Live Cursors (Layout Cobalt, A11y Emerald, Copy Amber) */}
      {multiAgentCursors.slice(0, 3).map((agent) => {
        const color = MULTI_AGENT_COLORS[agent.role];
        return (
          <div
            key={agent.id}
            aria-hidden="true"
            data-morph-multi-agent={agent.role.toLowerCase()}
            className="pointer-events-none fixed left-0 top-0 transition-transform duration-300 ease-out"
            style={{
              transform: `translate3d(${Math.round(agent.x)}px, ${Math.round(agent.y)}px, 0)`,
              zIndex: Z_LAYERS.AGENT_WIDGETS + 2,
            }}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" className="drop-shadow-md">
              <path
                d="M2 2L6.5 14L8.5 8.5L14 6.5L2 2Z"
                fill={color}
                stroke="#FFFFFF"
                strokeWidth="1.25"
                strokeLinejoin="round"
              />
            </svg>
            <span
              className="ml-3 -mt-1 inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-full px-2 text-[11px] font-semibold leading-none text-white shadow-md"
              style={{ backgroundColor: color }}
            >
              <span>{agent.role}</span>
              <span className="font-normal opacity-90">· {agent.status}</span>
            </span>
          </div>
        );
      })}

      {/* 0a. Embodied Canva-AI "Editing by Morph AI" Halo (non-blocking) */}
      {agentHalo && haloRect && (
        <div
          aria-hidden="true"
          data-morph-agent-halo={agentHalo.phase}
          className={`morph-agent-halo pointer-events-none fixed left-0 top-0 rounded-[10px] ${
            !haloIsRollback && !haloIsDone
              ? 'morph-agent-halo-breathing'
              : haloIsDone
                ? 'morph-applied-shimmer'
                : ''
          }`}
          style={{
            transform: `translate3d(${Math.round(haloRect.left - 3)}px, ${Math.round(haloRect.top - 3)}px, 0)`,
            width: Math.max(24, Math.round(haloRect.width + 6)),
            height: Math.max(24, Math.round(haloRect.height + 6)),
            border: haloIsRollback
              ? '1.5px solid rgba(245, 158, 11, 0.85)'
              : agentHalo.isCodePlan
                ? '1.5px dashed rgba(16, 185, 129, 0.8)'
                : '1.5px solid #10B981',
            backgroundColor: haloIsRollback
              ? 'rgba(245, 158, 11, 0.06)'
              : 'rgba(16, 185, 129, 0.06)',
          }}
        >
          <div
            className="morph-agent-badge pointer-events-none absolute left-0 flex max-w-[260px] items-center gap-1.5 truncate whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium tracking-[-0.005em]"
            style={{
              top: haloPlaceBelow ? 'calc(100% + 6px)' : -26,
            }}
          >
            {haloIsDone ? (
              <Check className="h-3 w-3 shrink-0 text-[var(--morph-emerald-fg)]" strokeWidth={2.5} />
            ) : (
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                  haloIsRollback ? 'bg-amber-500' : 'bg-[#10B981]'
                } ${agentHalo.phase === 'scanning' || agentHalo.phase === 'editing' ? 'morph-preview-dot' : ''}`}
              />
            )}
            <span className="truncate">{agentHalo.badgeText}</span>
          </div>
        </div>
      )}

      {/* 0b. Auto-fading (1.4s) Emerald micro-delta badges at top-right corner of edited elements */}
      {microDeltaBadges.map((badge) => {
        const rect = getElementRect(badge.vreId);
        if (!rect || !isRectInViewport(rect, vw, vh)) return null;
        const top = rect.top > 28 ? rect.top - 24 : rect.top + 4;
        const left = Math.min(vw - 140, Math.max(12, rect.right - 96));
        return (
          <div
            key={badge.id}
            role="status"
            data-morph-micro-delta="true"
            style={{
              top: Math.round(top),
              left: Math.round(left),
            }}
            className="morph-delta-badge-fade pointer-events-none fixed inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[var(--morph-emerald-btn)] px-2 py-0.5 font-mono text-[11px] font-semibold leading-none text-white tabular-nums shadow-[0_6px_16px_rgba(4,120,87,0.34)]"
          >
            <Check className="h-3 w-3 shrink-0" strokeWidth={2.5} />
            <span>{badge.label}</span>
          </div>
        );
      })}

      {/* 0c. Persistent 6px Emerald dots on AI-touched elements with 1-click Revert on hover */}
      {aiTouchedItems.map((item) => {
        const rect = getElementRect(item.vreId);
        if (!rect || rect.width === 0 || rect.height === 0 || !isRectInViewport(rect, vw, vh)) return null;
        const isHovered = hoveredDotVreId === item.vreId;
        const dotTop = Math.max(8, Math.min(vh - 24, Math.round(rect.top - 3)));
        const dotLeft = Math.max(8, Math.min(vw - 20, Math.round(rect.right - 3)));
        return (
          <div
            key={item.vreId}
            data-morph-ai-dot={item.vreId}
            onMouseEnter={() => setHoveredDotVreId(item.vreId)}
            onMouseLeave={() => setHoveredDotVreId((cur) => (cur === item.vreId ? null : cur))}
            style={{ top: dotTop, left: dotLeft }}
            className="pointer-events-auto fixed z-[2]"
          >
            {isHovered && (onRevertAiTouched || (item.cssDeltas && item.cssDeltas.length > 0)) ? (
              (() => {
                const deltas =
                  item.cssDeltas && item.cssDeltas.length > 0
                    ? item.cssDeltas.slice(0, 3)
                    : Object.entries(item.cssOverrides)
                        .slice(0, 3)
                        .map(([property, after]) => ({
                          property: property.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`),
                          before: 'auto',
                          after,
                        }));
                const flipRight = dotLeft < 236;
                return (
                  <div
                    role="tooltip"
                    data-morph-ai-diff-popover={item.vreId}
                    onClick={(e) => e.stopPropagation()}
                    className={`morph-enter morph-glass flex min-w-[184px] max-w-[236px] flex-col gap-1.5 rounded-[12px] p-2 text-ink shadow-xl ${
                      flipRight ? 'translate-x-1 -translate-y-1' : '-translate-x-full -translate-y-1'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[11px] font-semibold text-ink">
                        &lt;{item.label} /&gt;
                      </span>
                      {onRevertAiTouched && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setHoveredDotVreId(null);
                            onRevertAiTouched(item.vreId);
                          }}
                          aria-label={`Revert Morph AI edit on ${item.label}`}
                          title={`Revert Morph AI edit on ${item.label}`}
                          className="morph-press inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-surface-sc-high px-2 py-0.5 text-[11px] font-medium text-ink hover:bg-surface-hover"
                        >
                          <RotateCcw className="h-3 w-3 text-[var(--morph-emerald-fg)]" strokeWidth={1.75} />
                          <span>Revert</span>
                        </button>
                      )}
                    </div>
                    {deltas.length > 0 && (
                      <div className="flex flex-col gap-0.5 border-t border-outline-variant/40 pt-1">
                        {deltas.map((d) => (
                          <div
                            key={`${d.property}-${d.after}`}
                            className="flex items-center gap-1 truncate font-mono text-[11px] leading-snug tabular-nums"
                          >
                            <span className="shrink-0 text-ink-subtle">{d.property}:</span>
                            <span className="truncate text-ink-muted line-through decoration-rose-400/70">
                              {d.before}
                            </span>
                            <span className="shrink-0 text-ink-subtle">→</span>
                            <span className="truncate font-medium text-[var(--morph-emerald-fg)]">{d.after}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()
            ) : (
              <button
                type="button"
                onFocus={() => setHoveredDotVreId(item.vreId)}
                aria-label={`AI-edited element ${item.label} — hover to inspect & revert`}
                title={`Morph AI edited ${item.label} · Hover to inspect & revert`}
                className="flex h-4 w-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
              >
                <span className="h-[6px] w-[6px] rounded-full bg-[#10B981] ring-2 ring-[rgb(var(--morph-panel))]" />
              </button>
            )}
          </div>
        );
      })}

      {/* 0d. Figma Multiplayer-Style `Morph AI` Cursor (GPU translate3d, non-blocking) */}
      {agentCursor && (
        <div
          aria-hidden="true"
          data-morph-agent-cursor={agentCursor.visible ? 'visible' : 'hidden'}
          className="morph-agent-cursor pointer-events-none fixed left-0 top-0"
          style={{
            transform: `translate3d(${Math.round(agentCursor.x)}px, ${Math.round(agentCursor.y)}px, 0)`,
            opacity: agentCursor.visible ? 1 : 0,
          }}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 18 18"
            fill="none"
            className="-ml-[2px] -mt-[2px] drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)]"
          >
            <path
              d="M2.25 1.75L15.1 7.2L9.2 9.15L7.15 15.15L2.25 1.75Z"
              fill="#10B981"
              stroke="#FFFFFF"
              strokeWidth="1.25"
              strokeLinejoin="round"
            />
          </svg>
          <div className="ml-3 -mt-1 inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[var(--morph-emerald-btn)] px-2 py-0.5 text-[11px] font-semibold leading-none text-white shadow-[0_6px_18px_rgba(4,120,87,0.35)]">
            <span>Morph AI</span>
          </div>
        </div>
      )}

      {/* 1. External MCP Agent Ghost Halo & Presence Tag */}
      {!agentHalo && agentStatus && statusRect && (
        <div
          className={`pointer-events-none fixed left-0 top-0 rounded-[8px] transition-[transform,opacity] duration-200 ${
            agentStatus.state === 'editing'
              ? 'border-[1.5px] border-[#10B981] bg-[#10B981]/[0.06] morph-agent-halo-breathing'
              : agentStatus.state === 'done'
                ? 'border-[1.5px] border-[#10B981] morph-applied-shimmer'
                : agentStatus.state === 'error'
                  ? 'border-[1.5px] border-rose-500'
                  : 'border-[1.5px] border-[#10B981]/80 bg-[#10B981]/[0.05] morph-agent-halo-breathing'
          }`}
          style={{
            transform: `translate3d(${Math.round(statusRect.left - 2)}px, ${Math.round(statusRect.top - 2)}px, 0)`,
            width: Math.max(8, Math.round(statusRect.width + 4)),
            height: Math.max(8, Math.round(statusRect.height + 4)),
          }}
        >
          <div className="morph-agent-badge absolute -top-6 left-0 flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                agentStatus.state === 'error' ? 'bg-rose-500' : 'bg-[#10B981]'
              }`}
            />
            <span>
              Morph AI · {agentStatus.state}
              {agentStatus.message ? ` — ${agentStatus.message}` : ''}
            </span>
          </div>
        </div>
      )}

      {/* 2. Spatial Clarifying Question Bubble */}
      {agentQuestion && questionRect && isRectInViewport(questionRect, vw, vh) && (
        <div
          style={{
            top: Math.min(vh - 190, Math.max(12, questionRect.bottom + 10)),
            left: Math.min(vw - 296, Math.max(12, questionRect.left)),
          }}
          className="morph-enter pointer-events-auto fixed w-72 rounded-xl border border-figma-violet bg-surface-sc p-3 text-ink shadow-2xl ring-1 ring-outline-variant"
        >
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-indigo-400">
              <Bot className="h-3.5 w-3.5" />
              Agent Question
            </span>
            <button
              type="button"
              onClick={() => onReplyQuestion(agentQuestion.requestId, 'Dismissed by user')}
              className="rounded p-0.5 text-ink-subtle hover:text-ink"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          <p className="mb-2 text-[11px] leading-snug text-ink">{agentQuestion.question}</p>
          {agentQuestion.options.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1">
              {agentQuestion.options.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onReplyQuestion(agentQuestion.requestId, opt)}
                  className="rounded-lg border border-figma-violet/40 bg-figma-violet/15 px-2 py-1 text-[11px] font-medium text-ink transition hover:bg-figma-violet hover:text-white"
                >
                  {opt}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center gap-1">
            <input
              type="text"
              value={replyDraft}
              onChange={(e) => setReplyDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && replyDraft.trim()) {
                  onReplyQuestion(agentQuestion.requestId, replyDraft.trim());
                  setReplyDraft('');
                }
              }}
              placeholder="Or type a custom reply..."
              className="min-w-0 flex-1 rounded-md bg-surface-input px-2 py-1 text-[11px] text-ink outline-none focus:ring-1 focus:ring-figma-violet"
            />
            <button
              type="button"
              onClick={() => {
                if (!replyDraft.trim()) return;
                onReplyQuestion(agentQuestion.requestId, replyDraft.trim());
                setReplyDraft('');
              }}
              className="rounded-md bg-figma-violet p-1.5 text-white hover:opacity-90"
            >
              <Send className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}

      {/* 3. Live A/B Variant Switcher */}
      {agentVariants && variantRect && variantPos && agentVariants.variants.length > 0 && (
        <div
          style={{
            top: variantPos.top,
            left: variantPos.left,
          }}
          className="morph-enter pointer-events-auto fixed flex items-center gap-1 rounded-xl border border-figma-blue bg-surface-sc p-1 text-ink shadow-2xl ring-1 ring-outline-variant"
        >
          <span className="flex items-center gap-1 px-1.5 text-[11px] font-semibold text-[var(--morph-primary-fg)]">
            <Sparkles className="h-3 w-3" />
            Variants
          </span>
          {agentVariants.variants.map((v, idx) => {
            const isSelected = activeVariantId === v.id;
            return (
              <button
                key={v.id}
                type="button"
                onMouseEnter={() => onPreviewVariant(v)}
                onFocus={() => onPreviewVariant(v)}
                onMouseLeave={() => onPreviewVariant(null)}
                onBlur={() => onPreviewVariant(null)}
                onClick={() => onAcceptVariant(agentVariants.requestId, v)}
                title={v.tailwindClasses || v.label}
                className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                  isSelected
                    ? 'bg-figma-blue text-white'
                    : 'bg-surface-input text-ink-muted hover:bg-surface-hover hover:text-ink'
                }`}
              >
                {idx + 1}. {v.label}
              </button>
            );
          })}
          {activeVariantId && (
            <button
              type="button"
              onClick={() => {
                const chosen = agentVariants.variants.find((v) => v.id === activeVariantId);
                if (chosen) onAcceptVariant(agentVariants.requestId, chosen);
              }}
              className="flex items-center gap-1 rounded-lg bg-figma-green px-2 py-1 text-[11px] font-semibold text-white hover:opacity-90"
            >
              <Check className="h-3 w-3" />
              Apply
            </button>
          )}
          <button
            type="button"
            onClick={() => onDismissVariants(agentVariants.requestId)}
            title="Dismiss variants"
            className="rounded p-1 text-ink-subtle hover:text-ink"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}
    </div>
  );
};
