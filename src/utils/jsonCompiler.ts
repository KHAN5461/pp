import type { AgentJsonManifest, EditSession, KeyframeStop, MotionSpec } from '../types/editor';

export const EASING_PRESETS: Array<{ label: string; value: string; framerEase: string }> = [
  { label: 'Ease Out (Cubic)', value: 'cubic-bezier(0.22, 1, 0.36, 1)', framerEase: '[0.22, 1, 0.36, 1]' },
  { label: 'Spring Snappy', value: 'cubic-bezier(0.16, 1, 0.3, 1)', framerEase: '[0.16, 1, 0.3, 1]' },
  { label: 'Spring Bouncy', value: 'cubic-bezier(0.34, 1.56, 0.64, 1)', framerEase: '[0.34, 1.56, 0.64, 1]' },
  { label: 'Ease In-Out', value: 'cubic-bezier(0.4, 0, 0.2, 1)', framerEase: '[0.4, 0, 0.2, 1]' },
  { label: 'Linear', value: 'linear', framerEase: '"linear"' },
];

function formatTransform(kf: KeyframeStop): string {
  const parts: string[] = [];
  if (kf.translateX !== 0 || kf.translateY !== 0) {
    parts.push(`translate(${kf.translateX}px, ${kf.translateY}px)`);
  }
  if (kf.scale !== 1) {
    parts.push(`scale(${kf.scale})`);
  }
  if (kf.rotate !== 0) {
    parts.push(`rotate(${kf.rotate}deg)`);
  }
  return parts.length > 0 ? parts.join(' ') : 'translateY(0px)';
}

function keyframeToFramerObject(kf: KeyframeStop): string {
  const entries: string[] = [];
  if (kf.translateX !== 0) entries.push(`x: ${kf.translateX}`);
  if (kf.translateY !== 0) entries.push(`y: ${kf.translateY}`);
  if (kf.scale !== 1) entries.push(`scale: ${kf.scale}`);
  if (kf.rotate !== 0) entries.push(`rotate: ${kf.rotate}`);
  if (kf.opacity !== 1) entries.push(`opacity: ${kf.opacity}`);
  if (kf.boxShadow) entries.push(`boxShadow: "${kf.boxShadow}"`);
  return `{ ${entries.join(', ')} }`;
}

export function buildCssScrollHint(motion: MotionSpec): string | undefined {
  if (motion.trigger !== 'onScroll') return undefined;
  const sc = motion.scrollConfig;
  const timeline = sc?.mode === 'page' ? 'scroll(root)' : 'view()';
  const range = sc ? `${sc.startOffset} ${sc.endOffset}` : 'entry 0% exit 100%';
  return `animation: morph-scroll linear both; animation-timeline: ${timeline}; animation-range: ${range};`;
}

export function buildFramerMotionHint(motion: MotionSpec): string {
  const sorted = motion.keyframes.slice().sort((a, b) => a.offset - b.offset);
  const start = sorted[0];
  const end = sorted[sorted.length - 1];
  const preset = EASING_PRESETS.find((e) => e.value === motion.easing);
  const easeStr = preset ? preset.framerEase : `"${motion.easing}"`;
  const durationSec = Number((motion.duration_ms / 1000).toFixed(2));
  const delayPart = motion.delay_ms > 0 ? `, delay: ${Number((motion.delay_ms / 1000).toFixed(2))}` : '';
  const transition = `transition={{ duration: ${durationSec}${delayPart}, ease: ${easeStr} }}`;

  if (!start || !end) return transition;

  if (motion.trigger === 'onScroll') {
    const offsets = sorted.map((k) => Number(k.offset.toFixed(2)));
    const offsetsStr = `[${offsets.join(', ')}]`;
    const sc = motion.scrollConfig;
    const scrollCall =
      sc?.mode === 'page'
        ? `const { scrollYProgress } = useScroll();`
        : `const { scrollYProgress } = useScroll({ target: ref, offset: ["${sc?.startOffset ?? 'start end'}", "${sc?.endOffset ?? 'end start'}"] });`;

    const transforms: string[] = [];
    if (sorted.some((k) => k.translateY !== 0)) {
      transforms.push(`const y = useTransform(scrollYProgress, ${offsetsStr}, [${sorted.map((k) => k.translateY).join(', ')}]);`);
    }
    if (sorted.some((k) => k.translateX !== 0)) {
      transforms.push(`const x = useTransform(scrollYProgress, ${offsetsStr}, [${sorted.map((k) => k.translateX).join(', ')}]);`);
    }
    if (sorted.some((k) => k.scale !== 1)) {
      transforms.push(`const scale = useTransform(scrollYProgress, ${offsetsStr}, [${sorted.map((k) => k.scale).join(', ')}]);`);
    }
    if (sorted.some((k) => k.rotate !== 0)) {
      transforms.push(`const rotate = useTransform(scrollYProgress, ${offsetsStr}, [${sorted.map((k) => k.rotate).join(', ')}]);`);
    }
    if (sorted.some((k) => k.opacity !== 1)) {
      transforms.push(`const opacity = useTransform(scrollYProgress, ${offsetsStr}, [${sorted.map((k) => k.opacity).join(', ')}]);`);
    }
    return `${scrollCall} ${transforms.join(' ')}`.trim();
  }

  const endObj = keyframeToFramerObject(end);
  const startObj = keyframeToFramerObject(start);

  switch (motion.trigger) {
    case 'onHover':
      return `whileHover={${endObj}} ${transition}`;
    case 'onClick':
      return `whileTap={${endObj}} ${transition}`;
    case 'inView':
      return `initial={${startObj}} whileInView={${endObj}} viewport={{ once: true }} ${transition}`;
    case 'onMount':
    default:
      return `initial={${startObj}} animate={${endObj}} ${transition}`;
  }
}

export type TargetStack = 'react-tailwind' | 'nextjs-framer' | 'shadcn';

const STACK_INSTRUCTIONS: Record<TargetStack, string> = {
  'react-tailwind':
    'Apply these layout, styling, and motion updates to the corresponding React components. Prefer existing Tailwind CSS utility classes.',
  'nextjs-framer':
    'Apply these updates to the Next.js React components using Tailwind CSS and Framer Motion (useScroll/useTransform for scroll-linked specs).',
  shadcn:
    'Apply these updates to the shadcn/ui + Tailwind CSS components, preserving existing design tokens, cn() utilities, and Radix primitives.',
};

function prefixTailwindForViewport(cls: string, vp?: 'full' | 'tablet' | 'mobile'): string {
  if (!cls || !vp || vp === 'full') return cls;
  const prefix = vp === 'tablet' ? 'md:' : 'max-sm:';
  return cls
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => (token.includes(':') ? token : `${prefix}${token}`))
    .join(' ');
}

export function compileAgentJson(
  edits: EditSession[],
  url: string,
  viewport: { width: number; height: number },
  stack: TargetStack = 'react-tailwind'
): AgentJsonManifest {
  const activeEdits = edits.filter((e) => e.enabled);

  return {
    protocol: 'react-visual-intent/v1',
    page_context: {
      url,
      viewport,
    },
    global_instruction: STACK_INSTRUCTIONS[stack],
    edits: activeEdits.map((edit, idx) => {
      const id = `edit_${String(idx + 1).padStart(2, '0')}`;
      const action = edit.deleted ? ('delete' as const) : edit.duplicated ? ('duplicate' as const) : undefined;
      return {
        id,
        ...(action ? { action } : {}),
        ...(edit.viewportContext && edit.viewportContext !== 'full'
          ? { viewport_context: edit.viewportContext }
          : {}),
        target: edit.target,
        user_intent_note: edit.userIntentNote,
        ...(edit.comments && edit.comments.length > 0
          ? {
              comments: edit.comments.map((c) => ({
                text: c.text,
                created_at: new Date(c.createdAt).toISOString(),
              })),
            }
          : {}),
        ...(edit.textDelta ? { text_delta: edit.textDelta } : {}),
        style_deltas: edit.styleDeltas.map((d) => ({
          property: d.property,
          before: d.before,
          after: d.after,
          tailwind_suggestion: prefixTailwindForViewport(d.tailwindSuggestion, edit.viewportContext),
        })),
        layout_reorder: edit.layoutReorder,
        motion_spec: edit.motionSpec
          ? {
              trigger: edit.motionSpec.trigger,
              duration_ms: edit.motionSpec.duration_ms,
              ...(edit.motionSpec.delay_ms > 0 ? { delay_ms: edit.motionSpec.delay_ms } : {}),
              easing: edit.motionSpec.easing,
              ...(edit.motionSpec.trigger === 'onScroll' && edit.motionSpec.scrollConfig
                ? { scroll_config: edit.motionSpec.scrollConfig }
                : {}),
              keyframes: edit.motionSpec.keyframes
                .slice()
                .sort((a, b) => a.offset - b.offset)
                .map((kf) => ({
                  offset: kf.offset,
                  transform: formatTransform(kf),
                  ...(kf.opacity !== 1 ? { opacity: kf.opacity } : {}),
                  ...(kf.blur !== undefined && kf.blur > 0 ? { filter: `blur(${kf.blur}px)` } : {}),
                  ...(kf.boxShadow ? { boxShadow: kf.boxShadow } : {}),
                })),
              framer_motion_hint: edit.motionSpec.framer_motion_hint || buildFramerMotionHint(edit.motionSpec),
              ...(edit.motionSpec.trigger === 'onScroll'
                ? { css_scroll_hint: edit.motionSpec.css_scroll_hint || buildCssScrollHint(edit.motionSpec) }
                : {}),
            }
          : null,
      };
    }),
  };
}

export function generateTailwindCssPatch(edits: EditSession[]): string {
  const active = edits.filter((e) => e.enabled);
  if (active.length === 0) {
    return '// No active edits selected.';
  }

  return active
    .map((edit) => {
      const lines: string[] = [];
      const loc = edit.target.source_file
        ? `${edit.target.source_file}:${edit.target.source_line ?? 1}`
        : edit.target.fallback_selector;
      lines.push(`// <${edit.target.component_name} /> (${loc})`);
      if (edit.userIntentNote) {
        lines.push(`// Note: ${edit.userIntentNote}`);
      }
      const twClasses = edit.styleDeltas
        .map((d) => prefixTailwindForViewport(d.tailwindSuggestion, edit.viewportContext))
        .filter(Boolean);
      if (twClasses.length > 0) {
        lines.push(`className="... ${twClasses.join(' ')}"`);
      }
      if (edit.layoutReorder) {
        if (edit.layoutReorder.mode === 'flex_grid') {
          lines.push(`// Reorder child from index ${edit.layoutReorder.fromIndex} -> ${edit.layoutReorder.toIndex}`);
        } else {
          lines.push(
            `// Offset translate(${edit.layoutReorder.translateX ?? 0}px, ${edit.layoutReorder.translateY ?? 0}px)`
          );
        }
      }
      if (edit.motionSpec) {
        const hint = edit.motionSpec.framer_motion_hint || buildFramerMotionHint(edit.motionSpec);
        lines.push(`<motion.div ${hint}>`);
      }
      return lines.join('\n');
    })
    .join('\n\n');
}
