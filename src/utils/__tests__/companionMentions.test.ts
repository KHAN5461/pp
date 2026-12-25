import { describe, expect, it } from 'vitest';
import {
  COMPANION_PARTNERS,
  detectMentionTrigger,
  filterMentionItems,
  parsePromptMentions,
  routeCompanionPrompt,
} from '../companionMentions';

describe('companionMentions', () => {
  it('registers all 7 partner commands', () => {
    expect(COMPANION_PARTNERS.map((p) => p.id)).toEqual([
      'style',
      'critic',
      'copy',
      'a11y',
      'diff',
      'brand',
      'issue',
    ]);
  });

  it('detects @mention triggers immediately before cursor', () => {
    expect(detectMentionTrigger('@cr', 3)).toEqual({ start: 0, end: 3, query: 'cr' });
    expect(detectMentionTrigger('check @a11y now', 11)).toEqual({
      start: 6,
      end: 11,
      query: 'a11y',
    });
    expect(detectMentionTrigger('email@example.com', 17)).toBeNull();
    expect(detectMentionTrigger('plain prompt', 12)).toBeNull();
  });

  it('filters partner and scope items including selected component name', () => {
    const mockNode = { componentName: 'PricingCard' } as Parameters<typeof filterMentionItems>[1];
    const all = filterMentionItems('', mockNode);
    expect(all.some((i) => i.kind === 'partner' && i.def.id === 'critic')).toBe(true);
    expect(all.some((i) => i.kind === 'scope' && i.def.handle === '@PricingCard')).toBe(true);

    const narrowed = filterMentionItems('pricing', mockNode);
    expect(narrowed).toHaveLength(1);
    expect(narrowed[0].kind).toBe('scope');
    expect(narrowed[0].def.id).toBe('selected');
  });

  it('parses chained partner mentions and scope tags cleanly', () => {
    const parsed = parsePromptMentions('@critic @copy @PricingCard tighten this CTA', 'PricingCard');
    expect(parsed.partners).toEqual(['critic', 'copy']);
    expect(parsed.scope).toBe('selected');
    expect(parsed.cleanedPrompt).toBe('tighten this CTA');

    const unknown = parsePromptMentions('@page email @notapartner check layout');
    expect(unknown.partners).toEqual([]);
    expect(unknown.scope).toBe('page');
    expect(unknown.cleanedPrompt).toContain('@notapartner');
  });

  it('routes turns using explicit mentions, pinned chips, pasted image, and auto-routing', () => {
    expect(
      routeCompanionPrompt({
        prompt: '@critic @copy tighten header',
        pinnedPartners: ['style'],
        selectedComponentName: 'Hero',
      })
    ).toEqual({
      partners: ['critic', 'copy'],
      scope: 'selected',
      cleanedPrompt: 'tighten header',
      autoRouted: false,
    });

    expect(
      routeCompanionPrompt({
        prompt: 'push back on contrast',
        pinnedPartners: ['critic'],
        selectedComponentName: 'Hero',
      }).partners
    ).toEqual(['critic']);

    expect(
      routeCompanionPrompt({
        prompt: '',
        pinnedPartners: [],
        hasPastedImage: true,
        selectedComponentName: 'Hero',
      })
    ).toMatchObject({ partners: ['diff'], autoRouted: true });

    expect(
      routeCompanionPrompt({
        prompt: 'audit this card for UX issues',
        pinnedPartners: [],
      })
    ).toMatchObject({ partners: ['critic'], autoRouted: true });

    expect(
      routeCompanionPrompt({
        prompt: 'check WCAG contrast',
        pinnedPartners: [],
      })
    ).toMatchObject({ partners: ['a11y'], autoRouted: true });

    expect(
      routeCompanionPrompt({
        prompt: 'more padding and glass card',
        pinnedPartners: [],
      })
    ).toMatchObject({ partners: ['style'], autoRouted: true });
  });
});
