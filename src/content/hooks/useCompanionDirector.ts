import { useEffect, useState } from 'react';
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

  useEffect(() => {
    setReviewBlinkActive(false);
  }, [stagedReviewFocus?.itemId]);

  useEffect(() => {
    if (!reviewBlinkActive || !stagedReviewFocus?.targetVreId || !stagedReviewFocus.patch) {
      return;
    }
    const baseRules = buildOverrideRulesFromSessions(edits);
    const targetVreId = stagedReviewFocus.targetVreId;
    const patch = stagedReviewFocus.patch;
    let showingAfter = false;
    const toggle = () => {
      showingAfter = !showingAfter;
      if (!showingAfter) {
        onSyncOverrideRules(baseRules, { transient: true });
      } else {
        const existingRule = baseRules.find((r) => r.vreId === targetVreId);
        onSyncOverrideRules(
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
      onSyncOverrideRules(baseRules, { transient: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewBlinkActive, stagedReviewFocus?.itemId]);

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
