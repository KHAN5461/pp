import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { buildIdeOpenUrl } from '../ideLinks';
import { sanitizeCssDeclarationValue } from '../../core/dom/domHelpers';
import { isAllowedHostHeader, isAllowedOrigin } from '../../../ide-extension/src/server';
import { loadMorphSettings, MORPH_SETTINGS_KEY } from '../settingsStore';

function readProjectFile(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), 'utf8');
}

describe('codebase audit fixes', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('IDE deep link hardening (buildIdeOpenUrl)', () => {
    it('allows valid IDE protocols and normalizes Windows/POSIX paths', () => {
      expect(buildIdeOpenUrl('src/App.tsx', 42, 'cursor', '/Users/dev/app')).toBe(
        'cursor://file/Users/dev/app/src/App.tsx:42'
      );
      expect(buildIdeOpenUrl('C:\\repo\\src\\Button.tsx', 10, 'vscode')).toBe(
        'vscode://file/C:/repo/src/Button.tsx:10'
      );
      expect(buildIdeOpenUrl('/abs/path.tsx', 7, 'zed')).toBe('zed://file/abs/path.tsx:7');
    });

    it('rejects unknown protocols and strips control, query, and hash characters', () => {
      expect(buildIdeOpenUrl('src/App.tsx', 1, 'javascript' as never)).toBeNull();
      expect(buildIdeOpenUrl('src/App.tsx', 1, 'file' as never)).toBeNull();
      expect(buildIdeOpenUrl('src/App.tsx?cmd=1#frag\n\r', 5, 'vscode', '/repo')).toBe(
        'vscode://file/repo/src/App.tsxcmd=1frag:5'
      );
      expect(buildIdeOpenUrl('src/App.tsx', Number.NaN, 'vscode')).toBe('vscode://file/src/App.tsx');
    });
  });

  describe('CSS declaration sanitization', () => {
    it('rejects executable data URL MIME types inside url()', () => {
      expect(sanitizeCssDeclarationValue('url(data:text/html,<script>alert(1)</script>)')).toBeNull();
      expect(
        sanitizeCssDeclarationValue('url("data:application/xhtml+xml,<svg/>")')
      ).toBeNull();
      expect(sanitizeCssDeclarationValue('url(data:text/javascript,alert(1))')).toBeNull();
      expect(
        sanitizeCssDeclarationValue("url('data:application/javascript,alert(1)')")
      ).toBeNull();
    });

    it('still allows normal image/color CSS values', () => {
      expect(sanitizeCssDeclarationValue('#2563eb')).toBe('#2563eb');
      expect(sanitizeCssDeclarationValue('12px 16px')).toBe('12px 16px');
      expect(sanitizeCssDeclarationValue('url(https://example.com/bg.png)')).toBe(
        'url(https://example.com/bg.png)'
      );
    });
  });

  describe('IDE bridge server host/origin validation', () => {
    it('allows only loopback Host headers to block DNS rebinding', () => {
      expect(isAllowedHostHeader('127.0.0.1:4567')).toBe(true);
      expect(isAllowedHostHeader('localhost:4567')).toBe(true);
      expect(isAllowedHostHeader('[::1]:4567')).toBe(true);
      expect(isAllowedHostHeader('localhost.evil.com:4567')).toBe(false);
      expect(isAllowedHostHeader('127.0.0.1.evil.com:4567')).toBe(false);
      expect(isAllowedHostHeader('127.0.0.1@evil.com:4567')).toBe(false);
      expect(isAllowedHostHeader('attacker.example')).toBe(false);
      expect(isAllowedHostHeader(undefined)).toBe(false);
      expect(isAllowedHostHeader('')).toBe(false);
    });

    it('keeps origin allowlist scoped to empty, loopback, and extension origins', () => {
      expect(isAllowedOrigin(undefined)).toBe(true);
      expect(isAllowedOrigin('http://localhost:3000')).toBe(true);
      expect(isAllowedOrigin('chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')).toBe(true);
      expect(isAllowedOrigin('https://evil.example')).toBe(false);
    });
  });

  describe('extension settings migration isolation', () => {
    it('does not seed mcpToken or repoPath from host-page https localStorage when chrome.storage.local is active', async () => {
      const store: Record<string, unknown> = {};
      const pageStorage = new Map<string, string>([
        ['morph_studio_theme', 'dark'],
        ['morph_mcp_token', 'attacker-token'],
        ['morph_repo_path', '/etc/evil'],
      ]);
      vi.stubGlobal('window', {
        location: { protocol: 'https:', origin: 'https://untrusted.example' },
      });
      vi.stubGlobal('localStorage', {
        getItem: (k: string) => pageStorage.get(k) ?? null,
        setItem: (k: string, v: string) => pageStorage.set(k, v),
        removeItem: (k: string) => pageStorage.delete(k),
        clear: () => pageStorage.clear(),
      });
      vi.stubGlobal('chrome', {
        storage: {
          local: {
            get: vi.fn(async (keys: string[]) => {
              const out: Record<string, unknown> = {};
              for (const k of keys) {
                if (k in store) out[k] = store[k];
              }
              return out;
            }),
            set: vi.fn(async (obj: Record<string, unknown>) => {
              Object.assign(store, obj);
            }),
          },
        },
      });

      const loaded = await loadMorphSettings();
      expect(loaded.theme).toBe('dark');
      expect(loaded.mcpToken).toBe('');
      expect(loaded.repoPath).toBe('');
      expect(store[MORPH_SETTINGS_KEY]).toBeDefined();
    });
  });

  describe('source-level hardening invariants', () => {
    it('verifies background worker loopback, keepalive, timeout, and sessionKey safeguards', () => {
      const bg = readProjectFile('src/background.ts');
      expect(bg).toContain('isValidSessionKey(message.sessionKey)');
      expect(bg).toContain('isTrustedExtensionSender(sender)');
      expect(bg).toContain('isTrustedExtensionSender(port.sender)');
      expect(bg).toContain('clearChannelKeepalive(channel);');
      expect(bg).toContain('if (!isAllowedLoopbackWsUrl(wsUrl))');
      expect(bg).toContain('isAllowedLoopbackHttpUrl(tab.url)');
      expect(bg).not.toContain("tab.url.startsWith('http://localhost')");
      expect(bg).toContain('resolveMessageTabId(message.tabId, sender)');
      expect(bg).toContain('const pushTimer = setTimeout(() => pushController.abort(), 5000);');
      expect(bg).toContain('const streamTimer = setTimeout(() => controller.abort(), 60_000);');
    });

    it('verifies content script avoids full storage dumps and enforces pre-handshake nonce checks', () => {
      const content = readProjectFile('src/content/index.tsx');
      const bridge = readProjectFile('src/page-bridge.ts');
      const extFetch = readProjectFile('src/core/ai/extensionFetch.ts');
      const ideServer = readProjectFile('ide-extension/src/server.ts');
      const ideExt = readProjectFile('ide-extension/src/extension.ts');

      expect(content).not.toContain('chrome.storage.local.get(null');
      expect(content).toContain('OVERRIDE_ORIGINS_KEY');
      expect(content).toContain('if (msg.nonce !== MORPH_SESSION_NONCE)');
      expect(bridge).toContain('if (sessionNonce === null || msg.nonce !== sessionNonce)');
      expect(extFetch).toContain("redirect: 'manual'");
      expect(ideServer).toContain('if (fragmentBytes > MAX_BODY_BYTES)');
      expect(ideServer).toContain('let cleaned = false;');
      expect(ideExt).toContain('sanitizeRelativeSourceFile(sourceFile)');
      expect(ideExt).toContain('isWithinWorkspace(u)');
    });
  });
});
