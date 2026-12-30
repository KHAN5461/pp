import { useEffect, useRef, useState } from 'react';
import type {
  EditSession,
  LiveDesignPatch,
  StructuralRedesignCard,
} from '../../types/editor';
import { buildOverrideRulesFromSessions, type LiveOverrideRule } from '../../core/export/studioBridge';

export interface StagedReviewFocus {
  itemId: string;
  kind: 'live' | 'code';
  title: string;
  targetVreId?: string;
  patch?: LiveDesignPatch;
  card?: StructuralRedesignCard;
  onAccept: () => void;
  onDecline: () => void;
}

interface UseCompanionDirectorOptions {
  edits: EditSession[];
  onSyncOverrideRules: (rules: LiveOverrideRule[], opts?: { transient?: boolean }) => void;
}

/**
 * Manages AI companion review staging, live streaming preview text,
 * blink before/after preview timer, and hovered wireframe ghost slots.
 */
export function useCompanionDirector({
  edits,
  onSyncOverrideRules,
}: UseCompanionDirectorOptions) {
  const [streamingPreviewText, setStreamingPreviewText] = useState('');
  const [directorVerificationNotes, setDirectorVerificationNotes] = useState<Record<string, string>>({});
  const [stagedReviewFocus, setStagedReviewFocus] = useState<StagedReviewFocus | null>(null);
  const [reviewBlinkActive, setReviewBlinkActive] = useState(false);
  const [hoveredCodePlan, setHoveredCodePlan] = useState<StructuralRedesignCard | null>(null);
  const editsRef = useRef(edits);
  editsRef.current = edits;
  const onSyncOverrideRulesRef = useRef(onSyncOverrideRules);
  onSyncOverrideRulesRef.current = onSyncOverrideRules;
  const stagedReviewFocusRef = useRef(stagedReviewFocus);
  stagedReviewFocusRef.current = stagedReviewFocus;

  useEffect(() => {
    setReviewBlinkActive(false);
  }, [stagedReviewFocus?.itemId]);

  const stagedItemId = stagedReviewFocus?.itemId;
  useEffect(() => {
    const focus = stagedReviewFocusRef.current;
    if (!reviewBlinkActive || !focus?.targetVreId || !focus.patch) {
      return;
    }
    const targetVreId = focus.targetVreId;
    const patch = focus.patch;
    let showingAfter = false;
    const toggle = () => {
      const baseRules = buildOverrideRulesFromSessions(editsRef.current);
      showingAfter = !showingAfter;
      if (!showingAfter) {
        onSyncOverrideRulesRef.current(baseRules, { transient: true });
      } else {
        const existingRule = baseRules.find((r) => r.vreId === targetVreId);
        onSyncOverrideRulesRef.current(
          [
            ...baseRules.filter((r) => r.vreId !== targetVreId),
            {
              vreId: targetVreId,
              styles: { ...(existingRule?.styles ?? {}), ...patch.cssOverrides },
            },
          ],
          { transient: true }
        );
      }
    };
    toggle();
    const timer = window.setInterval(toggle, 650);
    return () => {
      window.clearInterval(timer);
      onSyncOverrideRulesRef.current(buildOverrideRulesFromSessions(editsRef.current), {
        transient: true,
      });
    };
  }, [reviewBlinkActive, stagedItemId]);

  return {
    streamingPreviewText,
    setStreamingPreviewText,
    directorVerificationNotes,
    setDirectorVerificationNotes,
    stagedReviewFocus,
    setStagedReviewFocus,
    reviewBlinkActive,
    setReviewBlinkActive,
    hoveredCodePlan,
    setHoveredCodePlan,
  };
}
