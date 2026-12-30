import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  LiveDesignPatch,
  RuntimeErrorEntry,
  SiteDesignDirectorPlan,
  StructuralRedesignCard,
} from '../../types/editor';
import {
  buildChoreographerSteps,
  buildHaloBadgeText,
  computeCursorPointFromRect,
  isRectOffscreen,
  type ChoreographerPhase,
  type ChoreographerRunStatus,
  type ChoreographerStep,
} from '../../utils/agentChoreographer';
import { classifyMorphError, type MorphError } from '../../utils/morphErrors';

export type AiExecutionPhase =
  | 'idle'
  | 'thinking'
  | 'streaming'
  | 'applying'
  | 'partial-success'
  | 'rate-limited'
  | 'auth-error'
  | 'offline'
  | 'aborted'
  | 'error';

export function mapErrorCodeToAiPhase(code: MorphError['code']): AiExecutionPhase {
  switch (code) {
    case 'AI_RATE_LIMITED':
      return 'rate-limited';
    case 'AI_AUTH_INVALID':
    case 'AI_MISSING_KEY':
      return 'auth-error';
    case 'AI_OFFLINE':
      return 'offline';
    case 'AI_ABORTED':
      return 'aborted';
    default:
      return 'error';
  }
}

export function derivePartialSuccessSummary(
  appliedCount: number,
  failedCount: number,
  queuedPlanCount = 0
): { phase: AiExecutionPhase; message: string } {
  const succeeded = appliedCount + queuedPlanCount;
  const total = succeeded + failedCount;
  if (succeeded > 0 && failedCount > 0) {
    return {
      phase: 'partial-success',
      message: `Applied ${succeeded} of ${total} changes · ${failedCount} target${failedCount === 1 ? '' : 's'} not found`,
    };
  }
  if (succeeded === 0 && failedCount > 0) {
    return {
      phase: 'error',
      message: `Could not apply ${failedCount} change${failedCount === 1 ? '' : 's'}`,
    };
  }
  return {
    phase: 'idle',
    message: '',
  };
}

export interface AgentCursorState {
  x: number;
  y: number;
  visible: boolean;
}

export interface AgentHaloRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface AgentHaloState {
  vreId?: string;
  rect: AgentHaloRect | null;
  phase: ChoreographerPhase;
  badgeText: string;
  isCodePlan?: boolean;
}

export interface AgentChoreographerSummary {
  appliedCount: number;
  rolledBackCount: number;
  queuedPlanCount: number;
  appliedPatchIds: string[];
  queuedPlanIds: string[];
}

export interface AgentRegressionNotice {
  count: number;
  summary: string;
  prompt: string;
  vreId?: string;
}

export interface UseAgentChoreographerOptions {
  resolveLiveElement: (patch: LiveDesignPatch) => HTMLElement | null;
  resolveCodeSectionElement: (card: StructuralRedesignCard) => HTMLElement | null;
  applyLivePatch: (
    patch: LiveDesignPatch,
    el: HTMLElement | null
  ) => Promise<{ ok: boolean; note?: string; reason?: string }>;
  stageCodePlan: (card: StructuralRedesignCard) => void;
  onPreviewCodePlan: (card: StructuralRedesignCard | null) => void;
  onUndoBatch: (appliedLiveCount: number, queuedPlanIds: string[]) => void;
  getRuntimeErrors?: () => RuntimeErrorEntry[];
  onStepComplete?: (step: ChoreographerStep, ok: boolean, note?: string) => void;
  onComplete?: (summary: AgentChoreographerSummary) => void;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function readRect(el: HTMLElement | null): AgentHaloRect | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (!Number.isFinite(r.width) || !Number.isFinite(r.height)) return null;
  if (r.width === 0 && r.height === 0) return null;
  return {
    top: r.top,
    left: r.left,
    width: r.width,
    height: r.height,
  };
}

/**
 * Orchestrates Morph's embodied Gemini agent sweep over a Director plan:
 * moves the GPU multiplayer cursor to each target, scrolls off-screen nodes
 * into view, transitions the breathing Emerald halo through scanning → editing → done/rolled-back,
 * applies live CSS overrides with a smooth 240ms transition, and stages structural
 * code plans with their wireframe ghost slot preview.
 */
export function useAgentChoreographer(options: UseAgentChoreographerOptions) {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const [status, setStatus] = useState<ChoreographerRunStatus>('idle');
  const [paused, setPaused] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [totalSteps, setTotalSteps] = useState(0);
  const [activeStep, setActiveStep] = useState<ChoreographerStep | null>(null);
  const [activePhase, setActivePhase] = useState<ChoreographerPhase | null>(null);
  const [cursor, setCursor] = useState<AgentCursorState>({ x: 0, y: 0, visible: false });
  const [halo, setHalo] = useState<AgentHaloState | null>(null);
  const [appliedPatchIds, setAppliedPatchIds] = useState<string[]>([]);
  const [queuedPlanIds, setQueuedPlanIds] = useState<string[]>([]);
  const [rolledBackCount, setRolledBackCount] = useState(0);
  const [summaryVisible, setSummaryVisible] = useState(false);
  const [regressionNotice, setRegressionNotice] = useState<AgentRegressionNotice | null>(null);
  const [aiPhase, setAiPhase] = useState<AiExecutionPhase>('idle');
  const [aiError, setAiError] = useState<MorphError | null>(null);
  const [partialMessage, setPartialMessage] = useState<string>('');
  const abortControllerRef = useRef<AbortController | null>(null);

  const runTokenRef = useRef(0);
  const pausedRef = useRef(false);
  const resumeResolversRef = useRef<Array<() => void>>([]);
  const activeElementRef = useRef<HTMLElement | null>(null);
  const activeHaloMetaRef = useRef<{ phase: ChoreographerPhase; badgeText: string; isCodePlan?: boolean; vreId?: string } | null>(null);
  const timersRef = useRef<Set<number>>(new Set());
  const appliedIdsRef = useRef<string[]>([]);
  const queuedIdsRef = useRef<string[]>([]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current.clear();
  }, []);

  const sleep = useCallback((ms: number, token: number): Promise<boolean> => {
    if (runTokenRef.current !== token) return Promise.resolve(false);
    if (ms <= 0) return Promise.resolve(true);
    return new Promise((resolve) => {
      const id = window.setTimeout(() => {
        timersRef.current.delete(id);
        resolve(runTokenRef.current === token);
      }, ms);
      timersRef.current.add(id);
    });
  }, []);

  const waitWhilePaused = useCallback(async (token: number): Promise<boolean> => {
    while (pausedRef.current && runTokenRef.current === token) {
      await new Promise<void>((resolve) => {
        resumeResolversRef.current.push(resolve);
      });
    }
    return runTokenRef.current === token;
  }, []);

  const flushResume = useCallback(() => {
    const waiters = resumeResolversRef.current.splice(0);
    for (const fn of waiters) fn();
  }, []);

  // Keep halo and cursor aligned on scroll/resize while active
  useEffect(() => {
    if (status !== 'running' && status !== 'paused') return;
    const sync = () => {
      const el = activeElementRef.current;
      const meta = activeHaloMetaRef.current;
      if (!el || !meta) return;
      const rect = readRect(el);
      if (!rect) return;
      setHalo({
        vreId: meta.vreId,
        rect,
        phase: meta.phase,
        badgeText: meta.badgeText,
        isCodePlan: meta.isCodePlan,
      });
      const pt = computeCursorPointFromRect(rect);
      setCursor({ x: pt.x, y: pt.y, visible: true });
    };
    window.addEventListener('scroll', sync, { passive: true, capture: true });
    window.addEventListener('resize', sync, { passive: true });
    return () => {
      window.removeEventListener('scroll', sync, { capture: true });
      window.removeEventListener('resize', sync);
    };
  }, [status]);

  useEffect(() => {
    return () => {
      runTokenRef.current += 1;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      clearTimers();
      flushResume();
      optionsRef.current.onPreviewCodePlan(null);
    };
  }, [clearTimers, flushResume]);

  const stop = useCallback(() => {
    runTokenRef.current += 1;
    clearTimers();
    pausedRef.current = false;
    setPaused(false);
    flushResume();
    activeElementRef.current = null;
    activeHaloMetaRef.current = null;
    optionsRef.current.onPreviewCodePlan(null);
    setCursor((prev) => ({ ...prev, visible: false }));
    setHalo(null);
    setActiveStep(null);
    setActivePhase(null);
    setStatus('stopped');
    setSummaryVisible(appliedIdsRef.current.length > 0 || queuedIdsRef.current.length > 0);
  }, [clearTimers, flushResume]);

  const pause = useCallback(() => {
    if (status !== 'running') return;
    pausedRef.current = true;
    setPaused(true);
    setStatus('paused');
  }, [status]);

  const resume = useCallback(() => {
    if (!pausedRef.current) return;
    pausedRef.current = false;
    setPaused(false);
    setStatus('running');
    flushResume();
  }, [flushResume]);

  const keepAll = useCallback(() => {
    setSummaryVisible(false);
    setStatus('idle');
    setCurrentIndex(0);
    setTotalSteps(0);
    setActiveStep(null);
    setActivePhase(null);
    setHalo(null);
    setCursor((prev) => ({ ...prev, visible: false }));
    appliedIdsRef.current = [];
    queuedIdsRef.current = [];
    setAppliedPatchIds([]);
    setQueuedPlanIds([]);
    setRolledBackCount(0);
  }, []);

  const undoAll = useCallback(() => {
    const appliedCountToUndo = appliedIdsRef.current.length;
    const planIdsToUndo = [...queuedIdsRef.current];
    if (appliedCountToUndo > 0 || planIdsToUndo.length > 0) {
      optionsRef.current.onUndoBatch(appliedCountToUndo, planIdsToUndo);
    }
    keepAll();
  }, [keepAll]);

  const startPlan = useCallback(
    (plan: SiteDesignDirectorPlan, opts?: { onlySafeLive?: boolean; includeCodePlans?: boolean }) => {
      const steps = buildChoreographerSteps(plan, opts);
      if (steps.length === 0) return;

      const token = ++runTokenRef.current;
      clearTimers();
      pausedRef.current = false;
      setPaused(false);
      flushResume();

      appliedIdsRef.current = [];
      queuedIdsRef.current = [];
      setAppliedPatchIds([]);
      setQueuedPlanIds([]);
      setRolledBackCount(0);
      setSummaryVisible(false);
      setRegressionNotice(null);
      setTotalSteps(steps.length);
      setCurrentIndex(0);
      setStatus('running');

      const reduced = prefersReducedMotion();
      const scanMs = reduced ? 0 : 170;
      const editMs = reduced ? 0 : 260;
      const holdMs = reduced ? 0 : 120;
      const codeHoldMs = reduced ? 0 : 520;

      const run = async () => {
        let localRolledBack = 0;
        const baselineErrorCount = optionsRef.current.getRuntimeErrors?.().length ?? 0;
        const touchedNodes: Array<{ vreId?: string; label: string; el: HTMLElement }> = [];

        for (let i = 0; i < steps.length; i++) {
          if (!(await waitWhilePaused(token))) return;
          const step = steps[i];
          setCurrentIndex(i + 1);
          setActiveStep(step);

          const el =
            step.kind === 'live'
              ? optionsRef.current.resolveLiveElement(step.patch)
              : optionsRef.current.resolveCodeSectionElement(step.card);

          activeElementRef.current = el;

          if (el) {
            const initialRect = el.getBoundingClientRect();
            const vw = typeof window !== 'undefined' ? window.innerWidth : 0;
            const vh = typeof window !== 'undefined' ? window.innerHeight : 0;
            if (isRectOffscreen(initialRect, vw, vh)) {
              try {
                el.scrollIntoView({
                  behavior: reduced ? 'auto' : 'smooth',
                  block: 'center',
                });
              } catch {
                // ignore scroll errors
              }
              if (!reduced) {
                if (!(await sleep(220, token))) return;
              }
            }
          }

          if (!(await waitWhilePaused(token))) return;

          const rect = readRect(el);
          if (rect) {
            const pt = computeCursorPointFromRect(rect);
            setCursor({ x: pt.x, y: pt.y, visible: true });
          }

          // Phase 1: Scanning
          const scanBadge = buildHaloBadgeText('scanning', step.label, {
            kind: step.kind,
            fileLabel: step.kind === 'code' ? step.fileLabel : undefined,
          });
          setActivePhase('scanning');
          activeHaloMetaRef.current = {
            vreId: step.kind === 'live' ? step.patch.targetVreId : undefined,
            phase: 'scanning',
            badgeText: scanBadge,
            isCodePlan: step.kind === 'code',
          };
          setHalo({
            vreId: step.kind === 'live' ? step.patch.targetVreId : undefined,
            rect,
            phase: 'scanning',
            badgeText: scanBadge,
            isCodePlan: step.kind === 'code',
          });

          if (!(await sleep(scanMs, token))) return;
          if (!(await waitWhilePaused(token))) return;

          if (step.kind === 'code') {
            // Structural code plan step: glide + activate wireframe ghost slot + stage into export queue
            const codeBadge = buildHaloBadgeText('editing', step.label, {
              kind: 'code',
              fileLabel: step.fileLabel,
            });
            setActivePhase('editing');
            activeHaloMetaRef.current = {
              phase: 'editing',
              badgeText: codeBadge,
              isCodePlan: true,
            };
            setHalo({
              rect: readRect(el),
              phase: 'editing',
              badgeText: codeBadge,
              isCodePlan: true,
            });
            optionsRef.current.onPreviewCodePlan(step.card);
            optionsRef.current.stageCodePlan(step.card);
            queuedIdsRef.current = [...queuedIdsRef.current, step.card.id];
            setQueuedPlanIds([...queuedIdsRef.current]);
            optionsRef.current.onStepComplete?.(step, true);

            if (!(await sleep(codeHoldMs, token))) return;
            optionsRef.current.onPreviewCodePlan(null);
            continue;
          }

          // Live patch step: Phase 2 Editing with smooth 240ms transition on the DOM element
          const editBadge = buildHaloBadgeText('editing', step.label, {
            kind: 'live',
            deltaSummary: step.deltaSummary,
          });
          setActivePhase('editing');
          activeHaloMetaRef.current = {
            vreId: step.patch.targetVreId,
            phase: 'editing',
            badgeText: editBadge,
            isCodePlan: false,
          };
          setHalo({
            vreId: step.patch.targetVreId,
            rect: readRect(el),
            phase: 'editing',
            badgeText: editBadge,
            isCodePlan: false,
          });

          let prevTransition = '';
          const shouldTransition = Boolean(el && !reduced);
          let verdict: { ok: boolean; note?: string; reason?: string };
          try {
            if (shouldTransition && el) {
              prevTransition = el.style.transition;
              const tween =
                'color 240ms cubic-bezier(0.2, 0, 0, 1), background-color 240ms cubic-bezier(0.2, 0, 0, 1), border-color 240ms cubic-bezier(0.2, 0, 0, 1), padding 240ms cubic-bezier(0.2, 0, 0, 1), margin 240ms cubic-bezier(0.2, 0, 0, 1), min-height 240ms cubic-bezier(0.2, 0, 0, 1), font-size 240ms cubic-bezier(0.2, 0, 0, 1), line-height 240ms cubic-bezier(0.2, 0, 0, 1), border-radius 240ms cubic-bezier(0.2, 0, 0, 1), gap 240ms cubic-bezier(0.2, 0, 0, 1), box-shadow 240ms cubic-bezier(0.2, 0, 0, 1)';
              el.style.transition = prevTransition ? `${prevTransition}, ${tween}` : tween;
            }

            verdict = await optionsRef.current.applyLivePatch(step.patch, el);
            if (runTokenRef.current !== token) {
              return;
            }

            if (!(await sleep(editMs, token))) {
              return;
            }
          } finally {
            if (shouldTransition && el) {
              el.style.transition = prevTransition;
            }
          }

          // Phase 3: Done or Rolled back
          const phase: ChoreographerPhase = verdict.ok ? 'done' : 'rolled-back';
          if (verdict.ok) {
            appliedIdsRef.current = [...appliedIdsRef.current, step.patch.id];
            setAppliedPatchIds([...appliedIdsRef.current]);
            if (el) {
              touchedNodes.push({
                vreId: step.patch.targetVreId,
                label: step.label,
                el,
              });
              if (!reduced && typeof el.animate === 'function') {
                try {
                  el.animate(
                    [
                      { boxShadow: '0 0 0 0 rgba(16, 185, 129, 0.55)' },
                      { boxShadow: '0 0 0 4px rgba(16, 185, 129, 0)' },
                    ],
                    { duration: 480, easing: 'cubic-bezier(0.2, 0, 0, 1)', fill: 'none' }
                  );
                } catch {
                  // Ignore WAAPI errors on detached/restricted nodes
                }
              }
            }
          } else {
            localRolledBack += 1;
            setRolledBackCount(localRolledBack);
          }

          const doneBadge = buildHaloBadgeText(phase, step.label, {
            kind: 'live',
          });
          setActivePhase(phase);
          activeHaloMetaRef.current = {
            vreId: step.patch.targetVreId,
            phase,
            badgeText: doneBadge,
            isCodePlan: false,
          };
          setHalo({
            vreId: step.patch.targetVreId,
            rect: readRect(el),
            phase,
            badgeText: doneBadge,
            isCodePlan: false,
          });
          optionsRef.current.onStepComplete?.(step, verdict.ok, verdict.note);

          if (!(await sleep(holdMs, token))) return;
        }

        if (runTokenRef.current !== token) return;
        optionsRef.current.onPreviewCodePlan(null);
        activeElementRef.current = null;
        activeHaloMetaRef.current = null;
        setCursor((prev) => ({ ...prev, visible: false }));
        setHalo(null);
        setActiveStep(null);
        setActivePhase(null);
        setStatus('completed');
        const hasAny = appliedIdsRef.current.length > 0 || queuedIdsRef.current.length > 0;
        setSummaryVisible(hasAny);
        const partial = derivePartialSuccessSummary(
          appliedIdsRef.current.length,
          localRolledBack,
          queuedIdsRef.current.length
        );
        setAiPhase(partial.phase);
        setPartialMessage(partial.message);
        if (partial.phase === 'error') {
          setAiError({
            code: 'STALE_DOM_NODE',
            userMessage: partial.message,
            recoveryLabel: 'Undo',
          });
        } else {
          setAiError(null);
        }

        // Post-edit visual micro-check on touched nodes
        const detectedIssues: Array<{ message: string; vreId?: string }> = [];
        for (const item of touchedNodes) {
          if (!item.el.isConnected) continue;
          const r = item.el.getBoundingClientRect();
          if (r.height === 0) {
            detectedIssues.push({
              message: `${item.label} collapsed to 0px height`,
              vreId: item.vreId,
            });
          } else if (item.el.scrollWidth > item.el.clientWidth + 2) {
            detectedIssues.push({
              message: `${item.label} overflows horizontally by ${Math.round(item.el.scrollWidth - item.el.clientWidth)}px`,
              vreId: item.vreId,
            });
          }
        }
        const currentErrors = optionsRef.current.getRuntimeErrors?.() ?? [];
        if (currentErrors.length > baselineErrorCount) {
          const latest = currentErrors[currentErrors.length - 1];
          detectedIssues.push({
            message: `New runtime error: ${latest?.message ?? 'Unknown error'}`,
          });
        }
        if (detectedIssues.length > 0) {
          const first = detectedIssues[0];
          const count = detectedIssues.length;
          setRegressionNotice({
            count,
            summary: first.message,
            prompt: `Fix visual regression after AI edits: ${detectedIssues.map((d) => d.message).join('; ')}`,
            vreId: first.vreId,
          });
        } else {
          setRegressionNotice(null);
        }

        optionsRef.current.onComplete?.({
          appliedCount: appliedIdsRef.current.length,
          rolledBackCount: localRolledBack,
          queuedPlanCount: queuedIdsRef.current.length,
          appliedPatchIds: [...appliedIdsRef.current],
          queuedPlanIds: [...queuedIdsRef.current],
        });
      };

      void run();
    },
    [clearTimers, flushResume, sleep, waitWhilePaused]
  );

  const reportAiError = useCallback((err: unknown) => {
    const classified = classifyMorphError(err);
    setAiError(classified);
    setPartialMessage('');
    setAiPhase(mapErrorCodeToAiPhase(classified.code));
    return classified;
  }, []);

  const clearAiExecutionState = useCallback(() => {
    setAiPhase('idle');
    setAiError(null);
    setPartialMessage('');
  }, []);

  const createAbortSignal = useCallback(() => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    return controller.signal;
  }, []);

  const abortActiveRun = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    stop();
    setAiPhase('aborted');
    setAiError(null);
  }, [stop]);

  return {
    status,
    paused,
    currentIndex,
    totalSteps,
    activeStep,
    activePhase,
    cursor,
    halo,
    appliedCount: appliedPatchIds.length,
    rolledBackCount,
    queuedPlanCount: queuedPlanIds.length,
    appliedPatchIds,
    queuedPlanIds,
    summaryVisible,
    regressionNotice,
    dismissRegression: () => setRegressionNotice(null),
    aiPhase,
    setAiPhase,
    aiError,
    partialMessage,
    reportAiError,
    clearAiExecutionState,
    createAbortSignal,
    abortActiveRun,
    startPlan,
    pause,
    resume,
    stop,
    keepAll,
    undoAll,
  };
}
