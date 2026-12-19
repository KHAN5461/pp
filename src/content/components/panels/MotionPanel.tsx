import React from 'react';
import { Play, Sparkles } from 'lucide-react';
import type { FiberNodeInfo, MotionSpec } from '../../../types/editor';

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
        <Sparkles className="h-3.5 w-3.5 text-figma-blue" />
        <span>Motion &amp; Choreography</span>
      </div>
      {!selectedNode ? (
        <p className="text-[11px] text-ink-muted">
          Select any React component to animate position, color, scroll scrub, or hover dynamics.
        </p>
      ) : (
        <>
          <div className="rounded-lg border border-surface-border bg-surface-elevated p-2.5 text-[10px]">
            <div className="font-mono font-semibold text-figma-blue">&lt;{selectedNode.componentName} /&gt;</div>
            <div className="mt-1 text-ink-muted tabular-nums">
              {motionSpec
                ? `Trigger: ${motionSpec.trigger} · ${motionSpec.keyframes.length} keyframe(s)`
                : 'No motion spec yet — open Animation Layer to author A → B motion.'}
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenTimeline}
            className="flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-figma-blue py-2 text-[11px] font-semibold text-white hover:bg-figma-blueHover"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>Open Animation Layer</span>
          </button>
        </>
      )}
    </div>
  );
};
