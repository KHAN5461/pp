import * as vscode from 'vscode';
import * as path from 'path';
import type { MorphProtocolRouter } from './protocol';
import type { DesignToken, RepoSkillPayload } from './types';
import {
  parseCssVariablesToTokens,
  parseRepoSkillMarkdown,
  parseTailwindConfigToTokens,
} from './tokenParser';
import { extractDesignRulesSection } from './skillsSync';
import { parseCodeAnchors, type CodeDesignAnchor } from './anchorParser';

const TOKEN_GLOBS = [
  '**/tailwind.config.{js,ts,mjs,cjs}',
  '**/globals.css',
  '**/index.css',
];
const SKILL_GLOB = '.morph/skills/*.md';
const ANCHOR_GLOB = '**/*.{tsx,jsx}';
const EXCLUDE_GLOB = '{**/node_modules/**,**/.git/**,**/dist/**,**/.next/**}';

/**
 * Watches workspace Tailwind configs, CSS custom property sheets, and
 * .morph/skills/*.md files and streams them to connected Chrome tabs.
 */
export class RepoContextWatcher implements vscode.Disposable {
  private readonly disposables: vscode.Disposable[] = [];
  private readonly router: MorphProtocolRouter;
  private cachedTokens: DesignToken[] = [];
  private cachedSkills: RepoSkillPayload[] = [];
  private cachedAnchors: CodeDesignAnchor[] = [];
  private tokenTimer: NodeJS.Timeout | null = null;
  private skillTimer: NodeJS.Timeout | null = null;
  private anchorTimer: NodeJS.Timeout | null = null;

  constructor(router: MorphProtocolRouter) {
    this.router = router;
  }

  start(): void {
    for (const pattern of TOKEN_GLOBS) {
      const watcher = vscode.workspace.createFileSystemWatcher(pattern);
      this.disposables.push(
        watcher,
        watcher.onDidCreate(() => this.scheduleSync('tokens')),
        watcher.onDidChange(() => this.scheduleSync('tokens')),
        watcher.onDidDelete(() => this.scheduleSync('tokens'))
      );
    }

    const skillWatcher = vscode.workspace.createFileSystemWatcher(SKILL_GLOB);
    this.disposables.push(
      skillWatcher,
      skillWatcher.onDidCreate(() => this.scheduleSync('skills')),
      skillWatcher.onDidChange(() => this.scheduleSync('skills')),
      skillWatcher.onDidDelete(() => this.scheduleSync('skills'))
    );

    this.disposables.push(
      vscode.workspace.onDidSaveTextDocument((doc) => {
        const fsPath = doc.uri.fsPath.replace(/\\/g, '/');
        if (
          /tailwind\.config\.(js|ts|mjs|cjs)$/i.test(fsPath) ||
          /\/(globals|index)\.css$/i.test(fsPath)
        ) {
          this.scheduleSync('tokens');
        } else if (/\.morph\/skills\/[^/]+\.md$/i.test(fsPath)) {
          this.scheduleSync('skills');
        } else if (/\.(tsx|jsx)$/i.test(fsPath)) {
          this.scheduleSync('anchors');
        }
      })
    );

    void this.refreshAndPushAll();
  }

  private scheduleSync(kind: 'tokens' | 'skills' | 'anchors' | 'all'): void {
    if (kind === 'tokens' || kind === 'all') {
      if (this.tokenTimer) clearTimeout(this.tokenTimer);
      this.tokenTimer = setTimeout(() => {
        this.tokenTimer = null;
        void this.refreshAndPushTokens();
      }, 150);
    }
    if (kind === 'skills' || kind === 'all') {
      if (this.skillTimer) clearTimeout(this.skillTimer);
      this.skillTimer = setTimeout(() => {
        this.skillTimer = null;
        void this.refreshAndPushSkills();
      }, 150);
    }
    if (kind === 'anchors' || kind === 'all') {
      if (this.anchorTimer) clearTimeout(this.anchorTimer);
      this.anchorTimer = setTimeout(() => {
        this.anchorTimer = null;
        void this.refreshAndPushAnchors();
      }, 250);
    }
  }

  async pushCachedToClient(send: (payload: unknown) => void): Promise<void> {
    if (
      this.cachedTokens.length === 0 &&
      this.cachedSkills.length === 0 &&
      this.cachedAnchors.length === 0
    ) {
      await this.scanAll();
    }
    if (this.cachedTokens.length > 0) {
      send({
        type: 'SYNC_REPO_DESIGN_TOKENS',
        tokens: this.cachedTokens,
        source: 'workspace',
      });
    }
    if (this.cachedSkills.length > 0) {
      send({
        type: 'SYNC_REPO_SKILLS',
        skills: this.cachedSkills,
      });
    }
    if (this.cachedAnchors.length > 0) {
      send({
        type: 'SYNC_CODE_ANCHORS',
        anchors: this.cachedAnchors,
      });
    }
  }

  async refreshAndPushAll(): Promise<void> {
    await this.scanAll();
    if (this.cachedTokens.length > 0) {
      this.router.sendRepoDesignTokens(this.cachedTokens, 'workspace');
    }
    if (this.cachedSkills.length > 0) {
      this.router.sendRepoSkills(this.cachedSkills);
    }
    if (this.cachedAnchors.length > 0) {
      this.router.sendCodeAnchors(this.cachedAnchors);
    }
  }

  async refreshAndPushTokens(): Promise<void> {
    this.cachedTokens = await this.scanTokens();
    this.router.sendRepoDesignTokens(this.cachedTokens, 'workspace');
  }

  async refreshAndPushSkills(): Promise<void> {
    this.cachedSkills = await this.scanSkills();
    this.router.sendRepoSkills(this.cachedSkills);
  }

  async refreshAndPushAnchors(): Promise<void> {
    this.cachedAnchors = await this.scanAnchors();
    this.router.sendCodeAnchors(this.cachedAnchors);
  }

  private async scanAll(): Promise<void> {
    const [tokens, skills, anchors] = await Promise.all([
      this.scanTokens(),
      this.scanSkills(),
      this.scanAnchors(),
    ]);
    this.cachedTokens = tokens;
    this.cachedSkills = skills;
    this.cachedAnchors = anchors;
  }

  private async scanAnchors(): Promise<CodeDesignAnchor[]> {
    const uris = await vscode.workspace.findFiles(ANCHOR_GLOB, EXCLUDE_GLOB, 120);
    const anchors: CodeDesignAnchor[] = [];
    for (const uri of uris) {
      try {
        const bytes = await vscode.workspace.fs.readFile(uri);
        const content = Buffer.from(bytes).toString('utf8');
        if (!content.includes('@morph-skill') && !content.includes('@morph-tokens')) {
          continue;
        }
        const relPath = vscode.workspace.asRelativePath(uri);
        anchors.push(...parseCodeAnchors(content, relPath));
      } catch {
        // Skip unreadable component files
      }
    }
    return anchors;
  }

  private async scanTokens(): Promise<DesignToken[]> {
    const byName = new Map<string, DesignToken>();

    for (const pattern of TOKEN_GLOBS) {
      const uris = await vscode.workspace.findFiles(pattern, EXCLUDE_GLOB, 12);
      for (const uri of uris) {
        try {
          const bytes = await vscode.workspace.fs.readFile(uri);
          const content = Buffer.from(bytes).toString('utf8');
          const parsed = uri.fsPath.endsWith('.css')
            ? parseCssVariablesToTokens(content)
            : parseTailwindConfigToTokens(content);
          for (const tok of parsed) {
            if (!byName.has(tok.name)) {
              byName.set(tok.name, tok);
            }
          }
        } catch {
          // Skip unreadable files
        }
      }
    }

    return Array.from(byName.values());
  }

  private async scanSkills(): Promise<RepoSkillPayload[]> {
    const uris = await vscode.workspace.findFiles(SKILL_GLOB, EXCLUDE_GLOB, 32);
    const skills: RepoSkillPayload[] = [];

    for (const uri of uris) {
      try {
        const bytes = await vscode.workspace.fs.readFile(uri);
        const content = Buffer.from(bytes).toString('utf8');
        const fileName = path.basename(uri.fsPath);
        const parsed = parseRepoSkillMarkdown(content, {
          name: fileName.replace(/\.md$/i, ''),
          source: 'repo',
        });
        if (parsed) {
          skills.push({
            fileName,
            content,
            parsed: { ...parsed, source: 'repo' },
          });
        }
      } catch {
        // Skip unreadable skill files
      }
    }

    for (const ruleFile of ['.cursorrules', 'CLAUDE.md']) {
      const ruleUris = await vscode.workspace.findFiles(ruleFile, EXCLUDE_GLOB, 2);
      for (const uri of ruleUris) {
        try {
          const bytes = await vscode.workspace.fs.readFile(uri);
          const content = Buffer.from(bytes).toString('utf8');
          const extracted = extractDesignRulesSection(content, path.basename(uri.fsPath));
          if (extracted) {
            skills.push(extracted);
          }
        } catch {
          // Skip unreadable rule files
        }
      }
    }

    return skills;
  }

  dispose(): void {
    if (this.tokenTimer) {
      clearTimeout(this.tokenTimer);
      this.tokenTimer = null;
    }
    if (this.skillTimer) {
      clearTimeout(this.skillTimer);
      this.skillTimer = null;
    }
    if (this.anchorTimer) {
      clearTimeout(this.anchorTimer);
      this.anchorTimer = null;
    }
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
  }
}
