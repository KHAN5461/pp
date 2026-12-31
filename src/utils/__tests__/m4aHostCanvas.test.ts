import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextFrame } from '../../content/utils/snapshot';
import {
  getSessionRecoveryStorageKey,
  shouldPersistRecoveryEdits,
} from '../../content/hooks/useSessionRecovery';
import { getAuditScoreToneClass } from '../../content/components/lens-tabs/PageAuditTab';

const ROOT = resolve(process.cwd());

function readSrc(relPath: string): string {
  return readFileSync(resolve(ROOT, relPath), 'utf8');
}

describe('M4a: Host Bootstrap, Canvas Overlays, Lens, Hooks & Notification Rail', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('nextFrame() resolves via timeout fallback even when requestAnimationFrame never fires', async () => {
    vi.useFakeTimers();
    const cancelSpy = vi.fn();
    vi.stubGlobal('requestAnimationFrame', () => 42);
    vi.stubGlobal('cancelAnimationFrame', cancelSpy);

    let resolved = false;
    const promise = nextFrame(100).then(() => {
      resolved = true;
    });

    await Promise.resolve();
    expect(resolved).toBe(false);

    vi.advanceTimersByTime(99);
    await Promise.resolve();
    expect(resolved).toBe(false);

    vi.advanceTimersByTime(2);
    await promise;
    expect(resolved).toBe(true);
    expect(cancelSpy).toHaveBeenCalledWith(42);
  });

  it('nextFrame() resolves immediately when requestAnimationFrame fires before timeout', async () => {
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(16);
      return 7;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});

    await expect(nextFrame(100)).resolves.toBeUndefined();
  });

  it('getSessionRecoveryStorageKey() scopes keys by origin, pathname, and hash routes', () => {
    const pricing = getSessionRecoveryStorageKey({
      origin: 'https://app.example.com',
      pathname: '/pricing',
      hash: '',
    });
    const settings = getSessionRecoveryStorageKey({
      origin: 'https://app.example.com',
      pathname: '/settings',
      hash: '',
    });
    const hashA = getSessionRecoveryStorageKey({
      origin: 'https://app.example.com',
      pathname: '/',
      hash: '#/dashboard',
    });
    const hashB = getSessionRecoveryStorageKey({
      origin: 'https://app.example.com',
      pathname: '/',
      hash: '#/billing',
    });
    const anchorOnly = getSessionRecoveryStorageKey({
      origin: 'https://app.example.com',
      pathname: '/docs',
      hash: '#install',
    });
    const noAnchor = getSessionRecoveryStorageKey({
      origin: 'https://app.example.com',
      pathname: '/docs',
      hash: '',
    });

    expect(pricing).not.toBe(settings);
    expect(pricing).toContain('/pricing');
    expect(settings).toContain('/settings');
    expect(hashA).not.toBe(hashB);
    expect(hashA).toContain('#/dashboard');
    expect(anchorOnly).toBe(noAnchor);
  });

  it('shouldPersistRecoveryEdits() blocks cross-route writes and useSessionRecovery cancels timers on route change', () => {
    const keyA = 'morph_session_recovery_v1:http://127.0.0.1/#/route-a';
    const keyB = 'morph_session_recovery_v1:http://127.0.0.1/#/route-b';

    // Same route with edits: allowed
    expect(
      shouldPersistRecoveryEdits({
        active: true,
        routeKey: keyA,
        liveRouteKey: keyA,
        editsRouteKey: keyA,
        editsCount: 1,
      })
    ).toBe(true);

    // Edits originated on #/route-a while currently on #/route-b: blocked
    expect(
      shouldPersistRecoveryEdits({
        active: true,
        routeKey: keyB,
        liveRouteKey: keyB,
        editsRouteKey: keyA,
        editsCount: 1,
      })
    ).toBe(false);

    // Timer scheduled for #/route-a fires after location moved to #/route-b: blocked
    expect(
      shouldPersistRecoveryEdits({
        active: true,
        routeKey: keyA,
        liveRouteKey: keyB,
        editsRouteKey: keyA,
        editsCount: 1,
      })
    ).toBe(false);

    // Inactive or empty edits: blocked
    expect(
      shouldPersistRecoveryEdits({
        active: false,
        routeKey: keyA,
        liveRouteKey: keyA,
        editsRouteKey: keyA,
        editsCount: 1,
      })
    ).toBe(false);
    expect(
      shouldPersistRecoveryEdits({
        active: true,
        routeKey: keyA,
        liveRouteKey: keyA,
        editsRouteKey: keyA,
        editsCount: 0,
      })
    ).toBe(false);

    const hookSrc = readSrc('src/content/hooks/useSessionRecovery.ts');
    expect(hookSrc).toContain("window.addEventListener('hashchange', handleRouteChange)");
    expect(hookSrc).toContain("window.addEventListener('popstate', handleRouteChange)");
    expect(hookSrc).toContain('cancelPendingSave()');
    expect(hookSrc).toContain('shouldPersistRecoveryEdits(');
  });

  it('getAuditScoreToneClass() differentiates >=85 emerald, 65-84 warning, <65 danger, and null', () => {
    expect(getAuditScoreToneClass(null)).toBe('text-ink-muted');
    expect(getAuditScoreToneClass(100)).toBe('text-[var(--morph-emerald-fg)]');
    expect(getAuditScoreToneClass(85)).toBe('text-[var(--morph-emerald-fg)]');
    expect(getAuditScoreToneClass(84)).toBe('text-[var(--morph-warning-fg)]');
    expect(getAuditScoreToneClass(65)).toBe('text-[var(--morph-warning-fg)]');
    expect(getAuditScoreToneClass(64)).toBe('text-[var(--morph-danger-fg)]');
    expect(getAuditScoreToneClass(0)).toBe('text-[var(--morph-danger-fg)]');
  });

  it('contains zero raw [data-vre-id="${ interpolations in owned M4a files', () => {
    const ownedFiles = [
      'src/content/index.tsx',
      'src/content/components/VisualScanOverlay.tsx',
      'src/content/components/CanvasOverlay.tsx',
      'src/content/components/VisualIntelligenceModal.tsx',
      'src/content/components/AgentCanvasWidgets.tsx',
      'src/content/components/lens-tabs/PageAuditTab.tsx',
      'src/content/components/lens-tabs/DesignMdTab.tsx',
      'src/content/components/lens-tabs/GrabComponentTab.tsx',
      'src/content/hooks/useHmrVerifier.ts',
      'src/content/hooks/useSessionRecovery.ts',
      'src/content/hooks/useAgentChoreographer.ts',
      'src/content/hooks/useCompanionDirector.ts',
    ];
    for (const file of ownedFiles) {
      expect(readSrc(file), `raw selector found in ${file}`).not.toContain('data-vre-id="${');
    }
  });

  it('removes dark:ring-[#141518] and unthrottled scroll setTick from AgentCanvasWidgets', () => {
    const src = readSrc('src/content/components/AgentCanvasWidgets.tsx');
    expect(src).not.toContain('dark:ring-[#141518]');
    expect(src).toContain('ring-[rgb(var(--morph-panel))]');
    expect(src).toContain('requestAnimationFrame');
  });

  it('auto-clears postScanHighlights, wires MORPH_HANDSHAKE, debounces safe storage, and unifies notification rail', () => {
    const indexSrc = readSrc('src/content/index.tsx');
    expect(indexSrc).toContain('POST_SCAN_AUTO_CLEAR_MS = 4200');
    expect(indexSrc).toContain('setPostScanHighlights(false)');
    expect(indexSrc).toContain('MORPH_HANDSHAKE');
    expect(indexSrc).toContain('MORPH_SESSION_NONCE');
    expect(indexSrc).toContain('safeLocalStorageSet');
    expect(indexSrc).toContain('safeChromeStorageSet');
    expect(indexSrc).toContain('data-morph-notification-rail="true"');

    const scanSrc = readSrc('src/content/components/VisualScanOverlay.tsx');
    expect(scanSrc).not.toContain('shadow-[0_0_0_9999px');
    expect(scanSrc).toContain('data-morph-hud="pick-mode"');
    expect(scanSrc).toContain('onAnimationEnd');
    expect(scanSrc).toContain('animationPlayState');

    const canvasSrc = readSrc('src/content/components/CanvasOverlay.tsx');
    expect(canvasSrc).not.toContain('setInterval(updateRect, 250)');
    expect(canvasSrc).toContain('setPointerCapture');
    expect(canvasSrc).toContain('role="separator"');
    expect(canvasSrc).toContain('role="slider"');

    const lensModalSrc = readSrc('src/content/components/VisualIntelligenceModal.tsx');
    expect(lensModalSrc).toContain('morph-segmented-indicator');
    expect(lensModalSrc).toContain('morph-surface morph-island');
    expect(lensModalSrc).not.toContain("backdropFilter: 'blur(14px) saturate(135%)'");
  });

  it('hardens hooks against unmount leaks, stale closures, and observer churn', () => {
    const choreographer = readSrc('src/content/hooks/useAgentChoreographer.ts');
    expect(choreographer).toContain('abortControllerRef.current?.abort()');
    expect(choreographer).toContain('} finally {');

    const director = readSrc('src/content/hooks/useCompanionDirector.ts');
    expect(director).toContain('editsRef.current');
    expect(director).not.toContain('eslint-disable-next-line react-hooks/exhaustive-deps');

    const hmr = readSrc('src/content/hooks/useHmrVerifier.ts');
    expect(hmr).toContain('}, [hasPending]);');
  });

  it('removes transition-all from CanvasOverlay and failing raw color classes across overlay/canvas/drawer files', () => {
    const canvasSrc = readSrc('src/content/components/CanvasOverlay.tsx');
    expect(canvasSrc).not.toContain('transition-all');
    expect(canvasSrc).not.toMatch(/bg-amber-500[^\n"]*text-white/);

    const checkedFiles = [
      'src/content/components/CanvasOverlay.tsx',
      'src/content/components/FirstLaunchHint.tsx',
      'src/content/components/LayersDrawer.tsx',
      'src/content/components/AgentCanvasWidgets.tsx',
      'src/content/components/VisualScanOverlay.tsx',
      'src/content/components/CompanionMentionMenu.tsx',
      'src/content/components/ui/QuickGeminiKeySetup.tsx',
    ];
    const forbidden: Array<[string, RegExp]> = [
      ['raw amber-500 white badge', /bg-amber-500[^\n"]*text-white/],
      ['raw emerald-500 white badge', /bg-\[#10B981\][^\n"]*text-white/],
      ['text-figma-green', /\btext-figma-green\b/],
      ['text-figma-red', /\btext-figma-red\b/],
      ['text-figma-blue', /\btext-figma-blue\b/],
      ['text-figma-violet', /\btext-figma-violet\b/],
      ['text-[#10B981]', /text-\[#10B981\]/],
      ['text-[#2563EB]', /text-\[#2563EB\]/],
      ['text-primary', /\btext-primary(?![-\w])/],
    ];
    for (const file of checkedFiles) {
      const src = readSrc(file);
      for (const [label, re] of forbidden) {
        expect(src, `${label} found in ${file}`).not.toMatch(re);
      }
    }
  });
});
