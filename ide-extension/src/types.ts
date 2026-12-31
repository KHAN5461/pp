export interface SourceLocation {
  fileName: string;
  lineNumber: number;
  columnNumber?: number;
}

export interface DesignToken {
  name: string;
  value: string;
  category: 'color' | 'spacing' | 'radius';
}

export type MorphSkillScope = 'style' | 'structure' | 'audit';
export type MorphSkillSource = 'built-in' | 'custom' | 'lens' | 'edits' | 'repo';

export interface ParsedRepoSkill {
  id: string;
  name: string;
  description: string;
  scope: MorphSkillScope;
  trigger?: string;
  instructions: string;
  tokenConstraints?: string[];
  autoMatch?: string[];
  builtIn: false;
  source: MorphSkillSource;
  enabled: boolean;
  updatedAt: number;
}

export interface RepoSkillPayload {
  fileName: string;
  content: string;
  parsed?: ParsedRepoSkill;
}

export type CommentCategory = 'Layout' | 'Polish' | 'Bug' | 'Copy';

export interface ElementComment {
  id: string;
  text: string;
  category?: CommentCategory;
  pinNumber?: number;
  resolved?: boolean;
  createdAt: number;
}

export interface CommentPin {
  vreId: string;
  componentName: string;
  sourceLocation: SourceLocation | null;
  fallbackSelector: string;
  comment: ElementComment;
}

export interface PendingEdit {
  id: string;
  vreId: string;
  pageKey?: string;
  componentName: string;
  sourceFile: string;
  lineNumber: number;
  columnNumber?: number;
  fallbackSelector?: string;
  addClasses: string[];
  removeClasses: string[];
  textDelta?: { before: string; after: string } | null;
  userIntentNote?: string;
  structural?: boolean;
  styleDeltas?: Array<{ property: string; from: string; to: string; tailwind?: string }>;
  updatedAt: number;
}

export interface ConnectedTab {
  socketKey: string;
  pageKey: string;
  tabId: string;
  connectedAt: number;
  lastPingAt: number;
}

export interface SelectNodeMessage {
  type: 'SELECT_NODE';
  vreId: string;
  componentName: string;
  sourceLocation: SourceLocation | null;
  fallbackSelector: string;
}

export interface SpotlightSourceLocationMessage {
  type: 'SPOTLIGHT_SOURCE_LOCATION';
  fileName: string;
  lineNumber: number;
  columnNumber?: number;
  componentName?: string;
}

export interface SyncRepoDesignTokensMessage {
  type: 'SYNC_REPO_DESIGN_TOKENS';
  tokens: DesignToken[];
  source?: string;
}

export interface SyncRepoSkillsMessage {
  type: 'SYNC_REPO_SKILLS';
  skills: RepoSkillPayload[];
}

export interface SyncCommentPinsMessage {
  type: 'SYNC_COMMENT_PINS';
  pageKey: string;
  pins: CommentPin[];
}

export interface ResolveCommentPinMessage {
  type: 'RESOLVE_COMMENT_PIN';
  vreId: string;
  commentId: string;
  resolved: boolean;
}

export interface PendingEditsSyncMessage {
  type: 'PENDING_EDITS_SYNC';
  pageKey?: string;
  edits: PendingEdit[];
}

export type ServerStatus = 'stopped' | 'listening' | 'connected' | 'backoff';

export interface ServerHealthResponse {
  ok: true;
  server: 'morph-ide-extension';
  port: number;
  connectedTabs: number;
}
