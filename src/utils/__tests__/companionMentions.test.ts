import { describe, expect, it } from 'vitest';
import {
  COMPANION_COMMANDS,
  VIBE_QUICK_CHIPS,
  buildCompanionFollowUpChips,
  buildWholeSiteAgentTrace,
  detectMentionTrigger,
  filterMentionCommands,
  parsePromptMention,
  routeCompanionPrompt,
} from '../companionMentions';

describe('companionMentions', () => {
  it('registers exactly 3 clean commands: @review, @diff, and @issue', () => {
    expect(COMPANION_COMMANDS.map((c) => c.id)).toEqual(['review', 'diff', 'issue']);
    expect(COMPANION_COMMANDS.map((c) => c.handle)).toEqual(['@review', '@diff', '@issue']);
  });

  it('detects @mention triggers immediately before cursor', () => {
    expect(detectMentionTrigger('@re', 3)).toEqual({ start: 0, end: 3, query: 're' });
    expect(detectMentionTrigger('run @diff now', 9)).toEqual({
      start: 4,
      end: 9,
      query: 'diff',
    });
    expect(detectMentionTrigger('email@example.com', 17)).toBeNull();
    expect(detectMentionTrigger('plain prompt', 12)).toBeNull();
  });

  it('filters commands by handle or label without scope clutter', () => {
    expect(filterMentionCommands('')).toHaveLength(3);
    expect(filterMentionCommands('rev').map((c) => c.id)).toEqual(['review']);
    expect(filterMentionCommands('screenshot').map((c) => c.id)).toEqual(['diff']);
    expect(filterMentionCommands('ticket').map((c) => c.id)).toEqual(['issue']);
  });

  it('parses known command tokens and preserves unknown @ text', () => {
    expect(parsePromptMention('@review tighten this CTA')).toEqual({
      command: 'review',
      cleanedPrompt: 'tighten this CTA',
    });
    expect(parsePromptMention('@issue checkout overlap')).toEqual({
      command: 'issue',
      cleanedPrompt: 'checkout overlap',
    });
    expect(parsePromptMention('ping @someone check layout')).toEqual({
      command: null,
      cleanedPrompt: 'ping @someone check layout',
    });
  });

  it('routes explicit commands, pinned command follow-ups, pasted images, copy intent, and default style', () => {
    expect(
      routeCompanionPrompt({
        prompt: '@review push back on contrast',
        pinnedCommand: 'diff',
      })
    ).toEqual({
      action: 'review',
      command: 'review',
      cleanedPrompt: 'push back on contrast',
      autoRouted: false,
    });

    expect(
      routeCompanionPrompt({
        prompt: 'skip contrast',
        pinnedCommand: 'review',
      })
    ).toEqual({
      action: 'review',
      command: 'review',
      cleanedPrompt: 'skip contrast',
      autoRouted: false,
    });

    expect(
      routeCompanionPrompt({
        prompt: '',
        hasPastedImage: true,
      })
    ).toMatchObject({ action: 'diff', command: 'diff', autoRouted: true });

    expect(
      routeCompanionPrompt({
        prompt: 'rewrite this headline to be punchier',
      })
    ).toMatchObject({ action: 'copy', command: null, autoRouted: true });

    expect(
      routeCompanionPrompt({
        prompt: 'more padding and glass card',
      })
    ).toMatchObject({ action: 'style', command: null, autoRouted: true });
  });

  it('formats concise whole-site agent log trace lines', () => {
    expect(
      buildWholeSiteAgentTrace({
        paletteCount: 5,
        fontCount: 2,
        rulesCount: 7,
        archetype: 'saas',
        blueprintsCount: 1,
        liveCount: 3,
      })
    ).toEqual([
      'Extracted DESIGN.md (5 colors · 2 fonts)',
      'Matched 7 saas rules + 1 blueprint',
      'Prepared 3 Safe Live Fixes & verified CSS safety',
    ]);
  });

  it('returns contextual follow-up chips and 4 vibe presets', () => {
    expect(VIBE_QUICK_CHIPS.map((v) => v.label)).toEqual([
      'Editorial',
      'Minimal',
      'Bold',
      'Warm',
    ]);

    expect(
      buildCompanionFollowUpChips({ action: 'review', isWholeSiteReview: true }).map(
        (c) => c.label
      )
    ).toEqual(['Tighten spacing', 'Check contrast', 'Review mobile']);

    expect(
      buildCompanionFollowUpChips({ action: 'style' }).map((c) => c.label)
    ).toEqual(['Match sibling cards', 'Try calmer contrast', 'Check mobile']);

    expect(
      buildCompanionFollowUpChips({ action: 'diff' }).map((c) => c.label)
    ).toEqual(['Copy visual brief', 'Review selected']);
  });
});
