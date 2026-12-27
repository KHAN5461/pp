import React, { useEffect, useState } from 'react';
import { Z_LAYERS } from '../zLayers';
import { Bot, Check, Send, Sparkles, X } from 'lucide-react';
import type { AgentQuestionState, AgentStatusState, AgentVariantOption, AgentVariantProposal } from '../../types/editor';
import { safeQueryVreElement } from '../../utils/domHelpers';

interface AgentCanvasWidgetsProps {
  agentStatus: AgentStatusState | null;
  agentQuestion: AgentQuestionState | null;
  agentVariants: AgentVariantProposal | null;
  activeVariantId: string | null;
  onReplyQuestion: (requestId: string, answer: string) => void;
  onPreviewVariant: (variant: AgentVariantOption | null) => void;
  onAcceptVariant: (requestId: string, variant: AgentVariantOption) => void;
  onDismissVariants: (requestId: string) => void;
}

function getElementRect(vreId: string): DOMRect | null {
  const el = safeQueryVreElement(vreId);
  return el ? el.getBoundingClientRect() : null;
}

export const AgentCanvasWidgets: React.FC<AgentCanvasWidgetsProps> = ({
  agentStatus,
  agentQuestion,
  agentVariants,
  activeVariantId,
  onReplyQuestion,
  onPreviewVariant,
  onAcceptVariant,
  onDismissVariants,
}) => {
  const [, setTick] = useState(0);
  const [replyDraft, setReplyDraft] = useState('');

  useEffect(() => {
    if (!agentStatus && !agentQuestion && !agentVariants) return;
    const bump = () => setTick((t) => t + 1);
    window.addEventListener('scroll', bump, true);
    window.addEventListener('resize', bump);
    return () => {
      window.removeEventListener('scroll', bump, true);
      window.removeEventListener('resize', bump);
    };
  }, [agentStatus, agentQuestion, agentVariants]);

  const statusRect = agentStatus ? getElementRect(agentStatus.vreId) : null;
  const questionRect = agentQuestion ? getElementRect(agentQuestion.vreId) : null;
  const variantRect = agentVariants ? getElementRect(agentVariants.vreId) : null;

  return (
    <div className="pointer-events-none fixed inset-0" style={{ zIndex: Z_LAYERS.AGENT_WIDGETS }}>
      {/* 1. Ghost Halo & Multiplayer Presence Tag */}
      {agentStatus && statusRect && (
        <div
          className={`fixed rounded-sm transition-all duration-200 ${
            agentStatus.state === 'editing'
              ? 'animate-pulse border-2 border-emerald-400 shadow-[0_0_20px_rgba(52,211,153,0.35)]'
              : agentStatus.state === 'done'
              ? 'border-2 border-figma-green'
              : agentStatus.state === 'error'
              ? 'border-2 border-figma-red'
              : 'animate-pulse border-2 border-figma-violet shadow-[0_0_16px_rgba(139,92,246,0.3)]'
          }`}
          style={{
            top: statusRect.top - 2,
            left: statusRect.left - 2,
            width: statusRect.width + 4,
            height: statusRect.height + 4,
          }}
        >
          <div
            className={`absolute -top-6 left-0 flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold text-white shadow-lg ${
              agentStatus.state === 'editing'
                ? 'bg-emerald-600'
                : agentStatus.state === 'done'
                ? 'bg-figma-green'
                : agentStatus.state === 'error'
                ? 'bg-figma-red'
                : 'bg-figma-violet'
            }`}
          >
            <Bot className="h-3 w-3" />
            <span>
              Agent · {agentStatus.state}
              {agentStatus.message ? ` — ${agentStatus.message}` : ''}
            </span>
          </div>
        </div>
      )}

      {/* 2. Spatial Clarifying Question Bubble */}
      {agentQuestion && questionRect && (
        <div
          style={{
            top: Math.min(window.innerHeight - 190, Math.max(12, questionRect.bottom + 10)),
            left: Math.min(window.innerWidth - 296, Math.max(12, questionRect.left)),
          }}
          className="morph-surface morph-enter pointer-events-auto fixed w-72 rounded-xl border border-figma-violet bg-surface/95 p-3 text-ink shadow-2xl backdrop-blur-md"
        >
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[10px] font-semibold text-figma-violet">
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
                  className="rounded-lg border border-figma-violet/40 bg-figma-violet/15 px-2 py-1 text-[10px] font-medium text-ink transition hover:bg-figma-violet hover:text-white"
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
      {agentVariants && variantRect && agentVariants.variants.length > 0 && (
        <div
          style={{
            top: Math.max(12, variantRect.top - 40),
            left: Math.min(window.innerWidth - 320, Math.max(12, variantRect.left)),
          }}
          className="morph-surface morph-enter pointer-events-auto fixed flex items-center gap-1 rounded-xl border border-figma-blue bg-surface/95 p-1 text-ink shadow-2xl backdrop-blur-md"
        >
          <span className="flex items-center gap-1 px-1.5 text-[10px] font-semibold text-figma-blue">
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
                className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition ${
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
              className="flex items-center gap-1 rounded-lg bg-figma-green px-2 py-1 text-[10px] font-semibold text-white hover:opacity-90"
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
