import React, { useEffect, useState } from 'react';
import { Check, Circle } from 'lucide-react';
import { Z_LAYERS } from '../zLayers';
import {
  FIRST_RUN_CHECKLIST_STEPS,
  countChecklistCompleted,
  isChecklistComplete,
  type FirstRunChecklistState,
} from '../../utils/discoveryState';

import { useCanvasUiState } from '../hooks/useCanvasUiState';

interface FirstLaunchHintProps {
  checklist: FirstRunChecklistState;
  onDismiss: () => void;
}

/**
 * Interactive 3-step live first-run checklist perched calmly above the bottom rail.
 * Each item ticks Emerald (#10B981) automatically when completed.
 * Once all 3 finish, it fades out cleanly and stays dismissed permanently.
 */
export const FirstLaunchHint: React.FC<FirstLaunchHintProps> = ({ checklist, onDismiss }) => {
  const { openFlyout } = useCanvasUiState();
  const [fadingOut, setFadingOut] = useState(false);
  const completedCount = countChecklistCompleted(checklist);
  const allComplete = isChecklistComplete(checklist);

  useEffect(() => {
    if (checklist.dismissed || !allComplete) return;
    const fadeTimer = window.setTimeout(() => setFadingOut(true), 1200);
    const doneTimer = window.setTimeout(() => onDismiss(), 1650);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [allComplete, checklist.dismissed, onDismiss]);

  if (checklist.dismissed || openFlyout !== 'none') return null;

  return (
    <aside
      data-morph-ignore="true"
      role="status"
      aria-live="polite"
      aria-label="First-run checklist"
      style={{ zIndex: Z_LAYERS.DOCKED_CHROME }}
      className={`morph-enter pointer-events-auto fixed bottom-[76px] left-1/2 w-[308px] max-w-[calc(100vw-24px)] -translate-x-1/2 rounded-[20px] bg-surface-sc p-3 text-ink shadow-2xl ring-1 ring-outline-variant/85 transition-opacity duration-300 sm:left-4 sm:translate-x-0 ${
        fadingOut ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold tracking-[-0.01em] text-ink">
            {allComplete ? 'You are all set' : 'Quick start'}
          </span>
          <span
            className={`font-mono text-[11px] font-semibold tabular-nums ${
              allComplete ? 'text-[var(--morph-emerald-fg)]' : 'text-ink-subtle'
            }`}
          >
            {completedCount}/3
          </span>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Skip checklist"
          className="morph-press rounded-full bg-surface-sc-low px-2 py-0.5 text-[11px] font-medium text-ink-muted hover:bg-surface-sc-high hover:text-ink"
        >
          Skip
        </button>
      </div>

      <ul className="space-y-1.5">
        {FIRST_RUN_CHECKLIST_STEPS.map((step) => {
          const done = checklist[step.key];
          return (
            <li
              key={step.key}
              className="flex items-center gap-2 text-[11px] leading-snug"
            >
              {done ? (
                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--morph-emerald-btn)] text-white">
                  <Check className="h-2.5 w-2.5" strokeWidth={2.75} />
                </span>
              ) : (
                <Circle
                  className="h-4 w-4 shrink-0 text-ink-subtle/70"
                  strokeWidth={1.75}
                />
              )}
              <span className={done ? 'text-ink-muted line-through' : 'text-ink'}>
                {step.label}
              </span>
            </li>
          );
        })}
      </ul>
    </aside>
  );
};
