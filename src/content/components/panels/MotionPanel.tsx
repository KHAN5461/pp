import React from 'react';
import { Play, PlayCircle } from 'lucide-react';
import type { FiberNodeInfo, MotionSpec } from '../../../types/editor';
import { MorphEmptyState } from '../ui/MorphEmptyState';

interface MotionPanelProps {
  selectedNode: FiberNodeInfo | null;
  motionSpec: MotionSpec | null;
  onOpenTimeline: () => void;
}

export const MotionPanel: React.FC<MotionPanelProps> = ({
  selectedNode,
  motionSpec,
  onOpenTimeline,
}) => {
  return (
    <div className="space-y-3 p-3">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink">
        <PlayCircle className="h-3.5 w-3.5 text-primary" />
        <span>Motion &amp; Choreography</span>
      </div>
      {!selectedNode ? (
        <MorphEmptyState
          compact
          icon={PlayCircle}
          title="No component selected"
          description="Pick any React component to author position, color, scroll scrub, or hover motion."
        />
      ) : (
        <>
          <div className="rounded-2xl bg-surface-sc-low p-3 text-[10.5px] ring-1 ring-outline-variant/60">
            <div className="font-mono font-semibold text-primary">&lt;{selectedNode.componentName} /&gt;</div>
            <div className="mt-1 text-ink-muted tabular-nums">
              {motionSpec
                ? `Trigger: ${motionSpec.trigger} · ${motionSpec.keyframes.length} keyframe(s)`
                : 'No motion spec yet — open Animation Layer to author A → B motion.'}
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenTimeline}
            className="flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-primary py-2 text-[11px] font-semibold text-white transition-colors hover:bg-primary-hover"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>Open Animation Layer</span>
          </button>
        </>
      )}
    </div>
  );
};
