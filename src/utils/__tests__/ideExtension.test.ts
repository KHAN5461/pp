import * as http from 'http';
import * as net from 'net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  parseCssVariablesToTokens,
  parseRepoSkillMarkdown,
  parseTailwindConfigToTokens,
} from '../../../ide-extension/src/tokenParser';
import {
  applyPendingEditsToSource,
  formatCodeLensLabel,
  groupEditsForFileByLine,
  matchesSourceFileSuffix,
} from '../../../ide-extension/src/jsxPatchBridge';
import {
  MorphProtocolRouter,
  normalizeFilePath,
  type ProtocolSocket,
} from '../../../ide-extension/src/protocol';
import { MorphBridgeServer } from '../../../ide-extension/src/server';
import type { PendingEdit, ServerStatus } from '../../../ide-extension/src/types';

function createMockSocket(): ProtocolSocket & { sent: string[]; open: boolean } {
  const sock = {
    sent: [] as string[],
    open: true,
    send(data: string) {
      sock.sent.push(data);
    },
    close() {
      sock.open = false;
    },
    isOpen() {
      return sock.open;
    },
  };
  return sock;
}

function httpGet(
  port: number,
  path: string,
  headers: Record<string, string> = {}
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, path, method: 'GET', headers },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString('utf8'),
          })
        );
      }
    );
    req.on('error', reject);
    req.end();
  });
}

function httpPost(
  port: number,
  path: string,
  payload: unknown,
  headers: Record<string, string> = {}
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(payload);
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data),
          ...headers,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString('utf8'),
          })
        );
      }
    );
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

describe('ide-extension tokenParser', () => {
  it('parses CSS custom properties while skipping --morph-* internal vars', () => {
    const css = `
      :root {
        /* brand tokens */
        --brand-primary: #2563eb;
        --surface-muted: oklch(0.97 0.01 250);
        --card-radius: 12px;
        --section-spacing: 32px;
        --morph-accent: #ff0000;
        --morph-overlay-z: 99999;
        --font-sans: Inter, sans-serif;
      }
    `;
    const tokens = parseCssVariablesToTokens(css);
    expect(tokens).toEqual([
      { name: '--brand-primary', value: '#2563eb', category: 'color' },
      { name: '--surface-muted', value: 'oklch(0.97 0.01 250)', category: 'color' },
      { name: '--card-radius', value: '12px', category: 'radius' },
      { name: '--section-spacing', value: '32px', category: 'spacing' },
    ]);
  });

  it('extracts theme.extend and theme colors, spacing, and borderRadius from tailwind.config', () => {
    const config = `
      module.exports = {
        content: ['./src/**/*.tsx'],
        theme: {
          colors: {
            brand: {
              DEFAULT: '#2563eb',
              dark: '#1d4ed8',
            },
          },
          extend: {
            colors: {
              surface: '#f8fafc',
            },
            spacing: {
              '18': '4.5rem',
            },
            borderRadius: {
              xl: '1rem',
            },
          },
        },
      };
    `;
    const tokens = parseTailwindConfigToTokens(config);
    expect(tokens).toContainEqual({
      name: '--tw-color-surface',
      value: '#f8fafc',
      category: 'color',
    });
    expect(tokens).toContainEqual({
      name: '--tw-color-brand',
      value: '#2563eb',
      category: 'color',
    });
    expect(tokens).toContainEqual({
      name: '--tw-color-brand-dark',
      value: '#1d4ed8',
      category: 'color',
    });
    expect(tokens).toContainEqual({
      name: '--tw-spacing-18',
      value: '4.5rem',
      category: 'spacing',
    });
    expect(tokens).toContainEqual({
      name: '--tw-radius-xl',
      value: '1rem',
      category: 'radius',
    });
  });

  it('parses .morph/skills/*.md with frontmatter, defaults source to repo, and enforces length caps', () => {
    const manyTokens = Array.from({ length: 30 }, (_, i) => `  - --tok-${i}`).join('\n');
    const manyMatch = Array.from({ length: 20 }, (_, i) => `tag${i}`).join(', ');
    const longName = 'A'.repeat(80);
    const longDesc = 'D'.repeat(220);

    const md = `---
name: "${longName}"
description: "${longDesc}"
scope: audit
trigger: repo-check
tokens:
${manyTokens}
autoMatch: [${manyMatch}]
---
# Heading Ignored
Ensure generous whitespace and crisp cobalt accents.
`;

    const parsed = parseRepoSkillMarkdown(md);
    expect(parsed).not.toBeNull();
    expect(parsed!.source).toBe('repo');
    expect(parsed!.builtIn).toBe(false);
    expect(parsed!.scope).toBe('audit');
    expect(parsed!.trigger).toBe('/repo-check');
    expect(parsed!.name.length).toBeLessThanOrEqual(64);
    expect(parsed!.description.length).toBeLessThanOrEqual(180);
    expect(parsed!.id.length).toBeLessThanOrEqual(80);
    expect(parsed!.tokenConstraints).toHaveLength(24);
    expect(parsed!.autoMatch).toHaveLength(16);
    expect(parsed!.instructions).toContain('Ensure generous whitespace');
  });

  it('returns null for empty skill markdown', () => {
    expect(parseRepoSkillMarkdown('   \n  ')).toBeNull();
    expect(parseRepoSkillMarkdown('---\nname: Empty\n---\n')).toBeNull();
  });
});

describe('ide-extension jsxPatchBridge & CodeLens matching', () => {
  const sampleEdits: PendingEdit[] = [
    {
      id: 'e1',
      vreId: 'v1',
      componentName: 'HeroCard',
      sourceFile: 'src/components/HeroCard.tsx',
      lineNumber: 4,
      addClasses: ['p-8', 'rounded-xl'],
      removeClasses: ['p-4'],
      updatedAt: 100,
    },
    {
      id: 'e2',
      vreId: 'v2',
      componentName: 'HeroCard',
      sourceFile: 'src/components/HeroCard.tsx',
      lineNumber: 4,
      addClasses: ['bg-slate-900'],
      removeClasses: [],
      updatedAt: 101,
    },
    {
      id: 'e3',
      vreId: 'v3',
      componentName: 'Footer',
      sourceFile: 'src/components/Footer.tsx',
      lineNumber: 12,
      addClasses: ['mt-10'],
      removeClasses: [],
      updatedAt: 102,
    },
  ];

  it('matches normalized workspace file paths by suffix', () => {
    expect(
      matchesSourceFileSuffix(
        '/Users/dev/app/src/components/HeroCard.tsx',
        'src/components/HeroCard.tsx'
      )
    ).toBe(true);
    expect(
      matchesSourceFileSuffix(
        'C:\\repo\\src\\components\\HeroCard.tsx',
        'src/components/HeroCard.tsx'
      )
    ).toBe(true);
    expect(
      matchesSourceFileSuffix(
        '/Users/dev/app/src/components/Button.tsx',
        'src/components/HeroCard.tsx'
      )
    ).toBe(false);
  });

  it('groups pending edits by line and builds Morph label', () => {
    const groups = groupEditsForFileByLine(
      '/repo/src/components/HeroCard.tsx',
      sampleEdits
    );
    expect(groups).toHaveLength(1);
    expect(groups[0].lineNumber).toBe(4);
    expect(groups[0].label).toBe(formatCodeLensLabel(2));
    expect(groups[0].edits).toHaveLength(2);
  });

  it('patches JSX className using mcp-server/jsx-patch.mjs result.ok and result.content', async () => {
    const source = [
      'export function HeroCard() {',
      '  return (',
      '    <section',
      '      className="flex p-4 text-white"',
      '    >',
      '      <h1>Hello Morph</h1>',
      '    </section>',
      '  );',
      '}',
    ].join('\n');

    const res = await applyPendingEditsToSource(
      source,
      sampleEdits.slice(0, 2),
      'src/components/HeroCard.tsx'
    );
    expect(res.ok).toBe(true);
    expect(res.appliedCount).toBe(2);
    expect(res.content).toContain('p-8');
    expect(res.content).toContain('rounded-xl');
    expect(res.content).toContain('bg-slate-900');
    expect(res.content).not.toContain('p-4');
    expect(res.diff).toContain('-      className="flex p-4 text-white"');
    expect(res.diff).toContain('+      className="flex text-white p-8 rounded-xl bg-slate-900"');
  });
});

describe('ide-extension MorphProtocolRouter', () => {
  it('routes REGISTER_STUDIO, PING, SELECT_NODE, PENDING_EDITS_SYNC, SYNC_COMMENT_PINS, RESOLVE_COMMENT_PIN, and outbound sync messages', () => {
    const onSelectNode = vi.fn();
    const onCommentPinsSync = vi.fn();
    const onCommentPinResolved = vi.fn();
    const onPendingEditsChange = vi.fn();
    const onClientConnected = vi.fn();

    const router = new MorphProtocolRouter({
      onSelectNode,
      onCommentPinsSync,
      onCommentPinResolved,
      onPendingEditsChange,
      onClientConnected,
    });

    const sock = createMockSocket();
    router.handleRawMessage(
      sock,
      JSON.stringify({
        type: 'REGISTER_STUDIO',
        pageKey: 'http://localhost:3000/',
        tabId: 7,
      })
    );
    expect(router.getConnectedTabs()).toHaveLength(1);
    expect(onClientConnected).toHaveBeenCalledTimes(1);

    router.handleRawMessage(sock, JSON.stringify({ type: 'PING' }));
    expect(JSON.parse(sock.sent[0]).type).toBe('PONG');

    router.handleRawMessage(
      sock,
      JSON.stringify({
        type: 'SELECT_NODE',
        vreId: 'vre-1',
        componentName: 'Header',
        sourceLocation: { fileName: 'src/Header.tsx', lineNumber: 14 },
        fallbackSelector: 'header',
      })
    );
    expect(onSelectNode).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'SELECT_NODE',
        componentName: 'Header',
        sourceLocation: { fileName: 'src/Header.tsx', lineNumber: 14, columnNumber: undefined },
      }),
      expect.objectContaining({ tabId: '7' })
    );

    router.handleRawMessage(
      sock,
      JSON.stringify({
        type: 'PENDING_EDITS_SYNC',
        pageKey: 'http://localhost:3000/',
        edits: [
          {
            id: 'edit-1',
            vreId: 'vre-1',
            componentName: 'Header',
            sourceFile: 'src/Header.tsx',
            lineNumber: 14,
            addClasses: ['gap-6'],
            removeClasses: [],
            updatedAt: 1,
          },
        ],
      })
    );
    expect(onPendingEditsChange).toHaveBeenCalled();
    expect(router.getPendingEdits()).toHaveLength(1);

    router.handleRawMessage(
      sock,
      JSON.stringify({
        type: 'SYNC_COMMENT_PINS',
        pageKey: 'http://localhost:3000/',
        pins: [
          {
            vreId: 'vre-1',
            componentName: 'Header',
            sourceLocation: { fileName: 'src/Header.tsx', lineNumber: 14 },
            fallbackSelector: 'header',
            comment: {
              id: 'c1',
              text: 'Tighten spacing',
              category: 'Layout',
              pinNumber: 1,
              resolved: false,
              createdAt: 100,
            },
          },
        ],
      })
    );
    expect(onCommentPinsSync).toHaveBeenCalledTimes(1);
    expect(router.getCommentPins('http://localhost:3000/')).toHaveLength(1);

    router.handleRawMessage(
      sock,
      JSON.stringify({
        type: 'RESOLVE_COMMENT_PIN',
        vreId: 'vre-1',
        commentId: 'c1',
        resolved: true,
      })
    );
    expect(onCommentPinResolved).toHaveBeenCalledWith({
      type: 'RESOLVE_COMMENT_PIN',
      vreId: 'vre-1',
      commentId: 'c1',
      resolved: true,
    });
    expect(router.getCommentPins()[0].comment.resolved).toBe(true);

    // Outbound IDE -> Chrome broadcasts
    router.sendSpotlight({
      fileName: 'src/Header.tsx',
      lineNumber: 14,
      componentName: 'Header',
    });
    router.sendRepoDesignTokens([
      { name: '--brand', value: '#2563eb', category: 'color' },
    ]);
    router.sendRepoSkills([
      { fileName: 'brand.md', content: '# Brand\nUse cobalt.' },
    ]);

    const sentTypes = sock.sent.map((raw) => JSON.parse(raw).type);
    expect(sentTypes).toContain('SPOTLIGHT_SOURCE_LOCATION');
    expect(sentTypes).toContain('SYNC_REPO_DESIGN_TOKENS');
    expect(sentTypes).toContain('SYNC_REPO_SKILLS');
  });
});

describe('ide-extension MorphBridgeServer', () => {
  const servers: MorphBridgeServer[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      const s = servers.pop();
      if (s) await s.stop();
    }
  });

  it('serves GET /health, ingests /api/ui-edits, rejects foreign origins, and backs off on EADDRINUSE', async () => {
    const router1 = new MorphProtocolRouter();
    const server1 = new MorphBridgeServer({ port: 0, router: router1, backoffMs: 5000 });
    servers.push(server1);
    const start1 = await server1.start();
    expect(start1).toBe('listening');

    const port = server1.getPort();
    const health = await httpGet(port, '/health');
    expect(health.status).toBe(200);
    expect(JSON.parse(health.body)).toEqual({
      ok: true,
      server: 'morph-ide-extension',
      port,
      connectedTabs: 0,
    });

    const forbidden = await httpGet(port, '/health', {
      Origin: 'https://evil.example.com',
    });
    expect(forbidden.status).toBe(403);

    const postRes = await httpPost(port, '/api/ui-edits', {
      page_context: { url: 'http://localhost:3000/' },
      edits: [
        {
          id: 'm1',
          vre_id: 'v1',
          target: {
            component_name: 'Button',
            source_file: 'src/Button.tsx',
            source_line: 8,
          },
          tailwind_patch: { add: ['px-6'], remove: ['px-4'] },
        },
      ],
    });
    expect(postRes.status).toBe(200);
    expect(JSON.parse(postRes.body)).toEqual({ ok: true, ingested: 1 });

    const statusRes = await httpGet(port, '/api/ui-edits/status');
    expect(statusRes.status).toBe(200);
    expect(JSON.parse(statusRes.body)).toEqual({
      ok: true,
      connectedTabs: 0,
      pendingEditCount: 1,
      commentPinCount: 0,
    });

    const listRes = await httpGet(port, '/api/ui-edits');
    expect(listRes.status).toBe(200);
    expect(JSON.parse(listRes.body).edits).toHaveLength(1);

    // Second server on same port should detect EADDRINUSE + healthy /health and enter backoff
    const statuses: ServerStatus[] = [];
    const server2 = new MorphBridgeServer({
      port,
      router: new MorphProtocolRouter(),
      backoffMs: 60_000,
      onStatusChange: (s) => statuses.push(s),
    });
    servers.push(server2);
    const start2 = await server2.start();
    expect(start2).toBe('backoff');
    expect(server2.getStatus()).toBe('backoff');
    expect(statuses).toContain('backoff');
  });

  it('returns 400 cleanly for invalid HTTP and WebSocket upgrade URLs without crashing', async () => {
    const router = new MorphProtocolRouter();
    const server = new MorphBridgeServer({ port: 0, router });
    servers.push(server);
    await server.start();
    const port = server.getPort();

    const sendRaw = (raw: string): Promise<string> =>
      new Promise((resolve, reject) => {
        const sock = net.createConnection({ host: '127.0.0.1', port }, () => {
          sock.write(raw);
        });
        const chunks: Buffer[] = [];
        sock.on('data', (c) => chunks.push(typeof c === 'string' ? Buffer.from(c) : c));
        sock.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        sock.on('close', () => resolve(Buffer.concat(chunks).toString('utf8')));
        sock.on('error', reject);
      });

    const httpResp = await sendRaw(
      `GET http://[invalid HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: close\r\n\r\n`
    );
    expect(httpResp).toMatch(/^HTTP\/1\.1 400 Bad Request/);

    const wsResp = await sendRaw(
      `GET http://[invalid HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: abc\r\n\r\n`
    );
    expect(wsResp).toMatch(/^HTTP\/1\.1 400 Bad Request/);

    // Server remains healthy afterwards
    const health = await httpGet(port, '/health');
    expect(health.status).toBe(200);
  });

  it('returns HTTP 413 JSON response for oversized body instead of ECONNRESET', async () => {
    const router = new MorphProtocolRouter();
    const server = new MorphBridgeServer({ port: 0, router });
    servers.push(server);
    await server.start();
    const port = server.getPort();

    const bigPayload = 'x'.repeat(5 * 1024 * 1024 + 1024);
    const res = await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = http.request(
        {
          host: '127.0.0.1',
          port,
          path: '/api/ui-edits',
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(bigPayload),
            Connection: 'close',
          },
        },
        (resp) => {
          const chunks: Buffer[] = [];
          resp.on('data', (c: Buffer) => chunks.push(c));
          resp.on('end', () =>
            resolve({
              status: resp.statusCode ?? 0,
              body: Buffer.concat(chunks).toString('utf8'),
            })
          );
        }
      );
      req.on('error', reject);
      req.write(bigPayload);
      req.end();
    });

    expect(res.status).toBe(413);
    expect(JSON.parse(res.body)).toEqual({ ok: false, error: 'Payload too large' });
  });
});

describe('ide-extension Iteration 2 regressions', () => {
  it('merges tailwind theme and theme.extend with extend winning on duplicates', () => {
    const config = `
      module.exports = {
        theme: {
          colors: {
            brand: '#64748b',
            slate: '#475569',
          },
          spacing: {
            card: '1rem',
          },
          extend: {
            colors: {
              brand: '#2563eb',
              accent: '#0ea5e9',
            },
            borderRadius: {
              pill: '9999px',
            },
          },
        },
      };
    `;
    const tokens = parseTailwindConfigToTokens(config);
    expect(tokens).toContainEqual({ name: '--tw-color-brand', value: '#2563eb', category: 'color' });
    expect(tokens).toContainEqual({ name: '--tw-color-slate', value: '#475569', category: 'color' });
    expect(tokens).toContainEqual({ name: '--tw-color-accent', value: '#0ea5e9', category: 'color' });
    expect(tokens).toContainEqual({ name: '--tw-spacing-card', value: '1rem', category: 'spacing' });
    expect(tokens).toContainEqual({ name: '--tw-radius-pill', value: '9999px', category: 'radius' });
  });

  it('handles apostrophes and braces inside inline // comments in tailwind.config', () => {
    const config = `
      export default {
        theme: {
          colors: {
            primary: '#3b82f6', // don't break on apostrophe or { brace
          },
        },
      };
    `;
    const tokens = parseTailwindConfigToTokens(config);
    expect(tokens).toEqual([{ name: '--tw-color-primary', value: '#3b82f6', category: 'color' }]);
  });

  it('parses final CSS variable declaration without trailing semicolon', () => {
    const tokens = parseCssVariablesToTokens(':root { --brand: #ff0000 }');
    expect(tokens).toEqual([{ name: '--brand', value: '#ff0000', category: 'color' }]);
  });

  it('guards repo skill markdown against spoofing source: built-in', () => {
    const md = `---
name: Team Brand
source: built-in
---
Always use cobalt accents.
`;
    const parsed = parseRepoSkillMarkdown(md);
    expect(parsed).not.toBeNull();
    expect(parsed!.source).toBe('repo');
  });

  it('normalizes webpack:///./, webpack://, Vite dev URLs, /@fs/, and query strings', () => {
    expect(normalizeFilePath('webpack:///./src/Hero.tsx')).toBe('src/Hero.tsx');
    expect(normalizeFilePath('webpack:///src/Hero.tsx?v=123')).toBe('src/Hero.tsx');
    expect(normalizeFilePath('webpack://my-app/./src/Hero.tsx')).toBe('src/Hero.tsx');
    expect(normalizeFilePath('http://localhost:5173/src/Hero.tsx?t=999')).toBe('src/Hero.tsx');
    expect(normalizeFilePath('http://localhost:5173/@fs/repo/src/Hero.tsx?t=999')).toBe(
      '/repo/src/Hero.tsx'
    );
    expect(matchesSourceFileSuffix('/repo/src/Hero.tsx', 'webpack:///./src/Hero.tsx?v=2')).toBe(
      true
    );
    expect(
      matchesSourceFileSuffix('/repo/src/Hero.tsx', 'http://localhost:5173/src/Hero.tsx?t=123')
    ).toBe(true);
  });

  it('tracks appliedEditIds and unappliedEditIds separately for structural/manual edits', async () => {
    const source = 'export const Box = () => <div className="p-2">Hi</div>;\n';
    const edits: PendingEdit[] = [
      {
        id: 'class-edit',
        vreId: 'v1',
        componentName: 'Box',
        sourceFile: 'src/Box.tsx',
        lineNumber: 1,
        addClasses: ['p-6'],
        removeClasses: ['p-2'],
        updatedAt: 1,
      },
      {
        id: 'structural-edit',
        vreId: 'v2',
        componentName: 'Box',
        sourceFile: 'src/Box.tsx',
        lineNumber: 1,
        addClasses: [],
        removeClasses: [],
        structural: true,
        updatedAt: 2,
      },
    ];
    const res = await applyPendingEditsToSource(source, edits, 'src/Box.tsx');
    expect(res.appliedCount).toBe(1);
    expect(res.appliedEditIds).toEqual(['class-edit']);
    expect(res.unappliedEditIds).toEqual(['structural-edit']);
  });

  it('skips malformed PENDING_EDITS_SYNC and SYNC_COMMENT_PINS items and isolates omitted pageKey', () => {
    const router = new MorphProtocolRouter();
    const sockA = createMockSocket();
    const sockB = createMockSocket();
    router.registerSocket(sockA, 'http://localhost:3000/page-a', '1');
    router.registerSocket(sockB, 'http://localhost:3000/page-b', '2');

    // Seed valid edit on page-a
    router.handleRawMessage(
      sockA,
      JSON.stringify({
        type: 'PENDING_EDITS_SYNC',
        pageKey: 'http://localhost:3000/page-a',
        edits: [
          {
            id: 'edit-a',
            vreId: 'va',
            componentName: 'Card',
            sourceFile: 'src/Card.tsx',
            lineNumber: 5,
            addClasses: ['p-4'],
            removeClasses: [],
            updatedAt: 1,
          },
        ],
      })
    );

    // Send malformed edits + omitted pageKey from sockB
    expect(() =>
      router.handleRawMessage(
        sockB,
        JSON.stringify({
          type: 'PENDING_EDITS_SYNC',
          edits: [null, 'bad', {}, { sourceFile: '' }],
        })
      )
    ).not.toThrow();

    // page-a edit must NOT have been wiped
    expect(router.getPendingEdits().map((e) => e.id)).toEqual(['edit-a']);

    // Malformed comment pins followed by RESOLVE_COMMENT_PIN must not throw
    expect(() =>
      router.handleRawMessage(
        sockA,
        JSON.stringify({
          type: 'SYNC_COMMENT_PINS',
          pageKey: 'http://localhost:3000/page-a',
          pins: [
            null,
            'bad',
            { vreId: 'v1' },
            { vreId: 'v2', comment: null },
            {
              vreId: 'v3',
              componentName: 'Card',
              sourceLocation: { fileName: 'src/Card.tsx', lineNumber: 5 },
              fallbackSelector: '.card',
              comment: {
                id: 'c3',
                text: 'Valid pin',
                category: 'Layout',
                pinNumber: 1,
                resolved: false,
                createdAt: 1,
              },
            },
          ],
        })
      )
    ).not.toThrow();

    expect(router.getCommentPins('http://localhost:3000/page-a')).toHaveLength(1);
    expect(() => router.sendResolveCommentPin('v3', 'c3', true)).not.toThrow();
    expect(router.getCommentPins('http://localhost:3000/page-a')[0].comment.resolved).toBe(true);
  });
});
