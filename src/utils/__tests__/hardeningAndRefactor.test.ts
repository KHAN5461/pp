import { describe, expect, it } from 'vitest';
import {
  classifyEnvironmentHost,
  createElementFlasher,
  getSafePostMessageOrigin,
  isAllowedGeminiProxyUrl,
  shouldBootstrapPageBridge,
} from '../hardening';
import { classifyMorphError, isExtensionContextValid } from '../morphErrors';
import { pruneLocalStorageLru, safeLocalStorageSet } from '../safeStorage';
import {
  INITIAL_STUDIO_STATE,
  studioActions,
  studioReducer,
} from '../../state/studioReducer';
import {
  derivePartialSuccessSummary,
  mapErrorCodeToAiPhase,
} from '../../content/hooks/useAgentChoreographer';
import { checkNodeStaleness } from '../../content/hooks/useStudioSelection';
import { buildFallbackNodeMarkdown, elementToCleanMarkdown } from '../domToMarkdown';
import type { FiberNodeInfo } from '../../types/editor';

describe('morphErrors classification', () => {
  it('maps HTTP status codes, AbortError, QuotaExceededError, and context invalidation', () => {
    expect(classifyMorphError({ status: 401, message: 'Unauthorized' }).code).toBe(
      'AI_AUTH_INVALID'
    );
    expect(classifyMorphError({ status: 403, message: 'Forbidden' }).code).toBe(
      'AI_AUTH_INVALID'
    );
    const rate = classifyMorphError({ status: 429, message: 'Too many requests', retryAfter: 12 });
    expect(rate.code).toBe('AI_RATE_LIMITED');
    expect(rate.retryAfterMs).toBe(12_000);
    expect(classifyMorphError({ status: 503, message: 'Unavailable' }).code).toBe('AI_TIMEOUT');

    const abort = Object.assign(new Error('Aborted'), { name: 'AbortError' });
    expect(classifyMorphError(abort).code).toBe('AI_ABORTED');

    const timeout = Object.assign(new Error('Request timed out'), { name: 'AbortError' });
    expect(classifyMorphError(timeout).code).toBe('AI_TIMEOUT');

    const quota = Object.assign(new Error('Quota exceeded'), { name: 'QuotaExceededError' });
    expect(classifyMorphError(quota).code).toBe('STORAGE_QUOTA_EXCEEDED');

    expect(classifyMorphError(new Error('Extension context invalidated.')).code).toBe(
      'EXT_CONTEXT_INVALIDATED'
    );
    expect(classifyMorphError(new TypeError('Failed to fetch')).code).toBe('AI_OFFLINE');
    expect(classifyMorphError(new Error('Blocked a frame with origin')).code).toBe(
      'CROSS_ORIGIN_IFRAME'
    );
    expect(classifyMorphError(new Error('Cannot access a chrome:// URL')).code).toBe(
      'RESTRICTED_PAGE'
    );
    expect(classifyMorphError(new Error('Selected element is stale')).code).toBe('STALE_DOM_NODE');
    expect(classifyMorphError(new Error('Unexpected token in JSON parse')).code).toBe(
      'AI_PARSE_FAILED'
    );
    expect(classifyMorphError(new Error('Mystery failure')).code).toBe('UNKNOWN');
  });

  it('returns false safely for isExtensionContextValid outside Chrome extensions', () => {
    expect(isExtensionContextValid()).toBe(false);
  });
});

describe('safeStorage LRU quota pruning', () => {
  it('prunes oldest Morph session keys and retries once on QuotaExceededError', () => {
    const map = new Map<string, string>([
      ['morph_session_old', JSON.stringify({ updatedAt: 100 })],
      ['morph_route_mid', JSON.stringify({ updatedAt: 200 })],
      ['user_pref', 'keep-me'],
    ]);
    let failedOnce = false;
    const mockStorage: Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'> = {
      get length() {
        return map.size;
      },
      key: (i: number) => Array.from(map.keys())[i] ?? null,
      getItem: (k: string) => map.get(k) ?? null,
      removeItem: (k: string) => {
        map.delete(k);
      },
      setItem: (k: string, v: string) => {
        if (!failedOnce) {
          failedOnce = true;
          throw Object.assign(new Error('Quota exceeded'), { name: 'QuotaExceededError' });
        }
        map.set(k, v);
      },
    };

    const res = safeLocalStorageSet('morph_session_new', JSON.stringify({ updatedAt: 300 }), mockStorage);
    expect(res.ok).toBe(true);
    expect(res.prunedKeys).toBe(2);
    expect(map.has('user_pref')).toBe(true);
    expect(map.has('morph_session_new')).toBe(true);
  });

  it('returns typed STORAGE_QUOTA_EXCEEDED if retry still fails', () => {
    const map = new Map<string, string>([['morph_session_old', JSON.stringify({ updatedAt: 1 })]]);
    const alwaysFull: Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'> = {
      get length() {
        return map.size;
      },
      key: (i: number) => Array.from(map.keys())[i] ?? null,
      getItem: (k: string) => map.get(k) ?? null,
      removeItem: (k: string) => {
        map.delete(k);
      },
      setItem: () => {
        throw Object.assign(new Error('Quota exceeded'), { name: 'QuotaExceededError' });
      },
    };

    const res = safeLocalStorageSet('morph_session_big', 'x', alwaysFull);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('STORAGE_QUOTA_EXCEEDED');
    }
  });

  it('prunes strictly Morph-prefixed keys in oldest-first order', () => {
    const map = new Map<string, string>([
      ['morph_session_b', JSON.stringify({ updatedAt: 20 })],
      ['morph_session_a', JSON.stringify({ updatedAt: 5 })],
      ['app_theme', 'dark'],
    ]);
    const removed = pruneLocalStorageLru(
      {
        get length() {
          return map.size;
        },
        key: (i: number) => Array.from(map.keys())[i] ?? null,
        getItem: (k: string) => map.get(k) ?? null,
        removeItem: (k: string) => {
          map.delete(k);
        },
      },
      'morph_session_current',
      1
    );
    expect(removed).toBe(1);
    expect(map.has('morph_session_a')).toBe(false);
    expect(map.has('morph_session_b')).toBe(true);
    expect(map.has('app_theme')).toBe(true);
  });
});

describe('studioReducer state transitions', () => {
  it('closes companion drawer when opening export modal and toggles interaction mode', () => {
    let s = INITIAL_STUDIO_STATE;
    s = studioReducer(s, studioActions.setLeftDrawer('companion'));
    expect(s.leftDrawer).toBe('companion');

    s = studioReducer(s, studioActions.openModal('export'));
    expect(s.activeModal).toBe('export');
    expect(s.leftDrawer).toBe('none');

    s = studioReducer(s, studioActions.toggleInteractionMode());
    expect(s.interactionMode).toBe('action');
    s = studioReducer(s, studioActions.toggleInteractionMode());
    expect(s.interactionMode).toBe('design');

    s = studioReducer(s, studioActions.setBridgeStatus('reconnecting'));
    s = studioReducer(s, studioActions.setStaleNodeReason('Removed'));
    s = studioReducer(s, studioActions.setContextInvalidated(true));
    s = studioReducer(s, studioActions.setCrossOriginIframeNotice('Isolated frame'));
    expect(s.bridgeStatus).toBe('reconnecting');
    expect(s.staleNodeReason).toBe('Removed');
    expect(s.contextInvalidated).toBe(true);
    expect(s.crossOriginIframeNotice).toBe('Isolated frame');

    s = studioReducer(s, studioActions.resetTransientUi());
    expect(s.activeModal).toBe('none');
    expect(s.staleNodeReason).toBeNull();
    expect(s.crossOriginIframeNotice).toBeNull();
  });
});

describe('AI execution state machine helpers & stale-node detection', () => {
  it('derives partial-success, error, and idle summaries accurately', () => {
    const partial = derivePartialSuccessSummary(3, 1, 0);
    expect(partial.phase).toBe('partial-success');
    expect(partial.message).toContain('Applied 3 of 4 changes');
    expect(partial.message).toContain('1 target not found');

    const fail = derivePartialSuccessSummary(0, 2, 0);
    expect(fail.phase).toBe('error');

    const ok = derivePartialSuccessSummary(2, 0, 1);
    expect(ok.phase).toBe('idle');
  });

  it('maps MorphError codes onto explicit AI execution phases', () => {
    expect(mapErrorCodeToAiPhase('AI_RATE_LIMITED')).toBe('rate-limited');
    expect(mapErrorCodeToAiPhase('AI_AUTH_INVALID')).toBe('auth-error');
    expect(mapErrorCodeToAiPhase('AI_MISSING_KEY')).toBe('auth-error');
    expect(mapErrorCodeToAiPhase('AI_OFFLINE')).toBe('offline');
    expect(mapErrorCodeToAiPhase('AI_ABORTED')).toBe('aborted');
    expect(mapErrorCodeToAiPhase('AI_TIMEOUT')).toBe('error');
  });

  it('detects stale or disconnected DOM nodes cleanly', () => {
    expect(checkNodeStaleness(null, () => null)).toEqual({ stale: false, reason: null });
    expect(checkNodeStaleness('vre-1', () => null).stale).toBe(true);
    expect(
      checkNodeStaleness('vre-1', () => ({ isConnected: false }) as unknown as Element).stale
    ).toBe(true);
    expect(
      checkNodeStaleness('vre-1', () => ({ isConnected: true }) as unknown as Element).stale
    ).toBe(false);
  });
});

describe('MV3 hardening helpers', () => {
  it('guards page-bridge bootstrap against duplicate injection', () => {
    const target: Record<string, unknown> = {};
    expect(shouldBootstrapPageBridge(target, 1)).toBe(true);
    expect(shouldBootstrapPageBridge(target, 1)).toBe(false);
  });

  it('prevents stuck green outline race in createElementFlasher', () => {
    const timers = new Map<number, () => void>();
    let nextId = 1;
    const flasher = createElementFlasher({
      durationMs: 240,
      outlineValue: '2px solid green',
      setTimer: (fn) => {
        const id = nextId++;
        timers.set(id, fn);
        return id;
      },
      clearTimer: (id) => {
        timers.delete(id);
      },
    });
    const el = { style: { outline: '1px solid red' } } as unknown as HTMLElement;
    flasher.flash(el);
    expect(el.style.outline).toBe('2px solid green');
    flasher.flash(el);
    // First timer must be cancelled so only timer 2 remains
    expect(timers.size).toBe(1);
    const [remaining] = Array.from(timers.values());
    remaining();
    expect(el.style.outline).toBe('1px solid red');
    expect(flasher.hasActiveFlash(el)).toBe(false);
  });

  it('validates safe postMessage origins, Gemini proxy URLs, and environments', () => {
    expect(getSafePostMessageOrigin('https://example.com')).toBe('https://example.com');
    expect(getSafePostMessageOrigin('null')).toBe('*');

    expect(
      isAllowedGeminiProxyUrl('https://generativelanguage.googleapis.com/v1beta/models')
    ).toBe(true);
    expect(isAllowedGeminiProxyUrl('https://evil.example.com/v1')).toBe(false);
    expect(
      isAllowedGeminiProxyUrl('http://generativelanguage.googleapis.com/v1beta/models')
    ).toBe(false);

    expect(classifyEnvironmentHost('localhost').label).toBe('LOCAL');
    expect(classifyEnvironmentHost('127.0.0.1').label).toBe('LOCAL');
    expect(classifyEnvironmentHost('staging.myapp.com').label).toBe('STAGING');
    expect(classifyEnvironmentHost('preview.vercel.app').label).toBe('STAGING');
    expect(classifyEnvironmentHost('app.example.com').label).toBe('PROD');
  });
});

describe('domToMarkdown converter', () => {
  it('converts headings, links, buttons, lists, images, and fallback nodes into Markdown', () => {
    const makeText = (text: string): Node =>
      ({ nodeType: 3, textContent: text }) as unknown as Node;
    const makeEl = (
      tag: string,
      attrs: Record<string, string>,
      children: Array<Element | Node>,
      textFallback = ''
    ): Element => {
      const childEls = children.filter((c) => (c as Element).nodeType === 1) as Element[];
      return {
        nodeType: 1,
        tagName: tag.toUpperCase(),
        getAttribute: (name: string) => attrs[name] ?? null,
        childNodes: children,
        children: childEls,
        textContent:
          textFallback ||
          children.map((c) => c.textContent ?? '').join(' '),
      } as unknown as Element;
    };

    const heading = makeEl('h2', {}, [makeText('Pricing Plans')]);
    const link = makeEl('a', { href: 'https://example.com' }, [makeText('Docs')]);
    const button = makeEl('button', {}, [makeText('Upgrade')]);
    const img = makeEl('img', { src: 'https://img.example.com/a.png', alt: 'Hero Banner' }, []);
    const li = makeEl('li', {}, [makeText('Unlimited projects')]);
    const ul = makeEl('ul', {}, [li]);
    const root = makeEl('section', { class: 'py-12 px-6 morph-ignore bg-white' }, [
      heading,
      link,
      button,
      img,
      ul,
    ]);

    const md = elementToCleanMarkdown(root, {
      componentName: 'PricingSection',
      sourceLabel: 'Pricing.tsx:10',
    });
    expect(md).toContain('<!-- <PricingSection /> (section) · Pricing.tsx:10 -->');
    expect(md).toContain('py-12 px-6 bg-white');
    expect(md).toContain('## Pricing Plans');
    expect(md).toContain('[Docs](https://example.com)');
    expect(md).toContain('- [Button] Upgrade');
    expect(md).toContain('![Hero Banner](https://img.example.com/a.png)');
    expect(md).toContain('- Unlimited projects');

    const fallback = buildFallbackNodeMarkdown({
      componentName: 'HeroCard',
      sourceLocation: { fileName: 'src/HeroCard.tsx', lineNumber: 42 },
      fallbackSelector: 'section > div.hero-card',
      textContent: 'Build faster',
    } as unknown as FiberNodeInfo);
    expect(fallback).toContain('### <HeroCard />');
    expect(fallback).toContain('src/HeroCard.tsx:42');
    expect(fallback).toContain('section > div.hero-card');
    expect(fallback).toContain('Build faster');
  });
});
