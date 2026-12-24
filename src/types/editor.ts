export interface SourceLocation {
  fileName: string;
  lineNumber: number;
  columnNumber?: number;
}

export interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

export interface BoxSides {
  top: string;
  right: string;
  bottom: string;
  left: string;
}

export interface ComputedBox {
  rect: RectBox;
  margin: BoxSides;
  padding: BoxSides;
  display: string;
  flexDirection: string;
  justifyContent: string;
  alignItems: string;
  gap: string;
  backgroundColor: string;
  color: string;
  borderRadius: string;
  borderWidth: string;
  borderColor: string;
  boxShadow: string;
  opacity: string;
  fontSize: string;
  fontWeight: string;
  lineHeight: string;
  letterSpacing: string;
  width: string;
  height: string;
  parentDisplay: string;
  parentFlexDirection: string;
  siblingIndex: number;
  siblingCount: number;
}

export interface HierarchyNode {
  componentName: string;
  vreId: string;
  sourceLocation: SourceLocation | null;
  fallbackSelector: string;
}

export interface SiblingGuide {
  direction: 'top' | 'bottom' | 'left' | 'right';
  distance: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface AncestorNode {
  vreId: string;
  componentName: string;
  tagName: string;
}

export interface StackedLayerItem {
  vreId: string;
  componentName: string;
  tagName: string;
  depth: number;
}

export type StructuralIntentType =
  | 'detach-instance'
  | 'ungroup-wrapper'
  | 'group-flex'
  | 'tidy-up'
  | 'z-order'
  | 'swap-component';

export interface StructuralIntent {
  id: string;
  type: StructuralIntentType;
  targetVreIds: string[];
  instruction: string;
  meta?: Record<string, string | number | boolean>;
  createdAt: number;
}

export interface FiberNodeInfo {
  vreId: string;
  componentName: string;
  sourceLocation: SourceLocation | null;
  fallbackSelector: string;
  propsSnapshot: Record<string, unknown>;
  textContent: string | null;
  computedBox: ComputedBox;
  hierarchy: HierarchyNode[];
  ancestors?: AncestorNode[];
  instanceCount?: number;
  isDetached?: boolean;
  isLocked?: boolean;
  isHidden?: boolean;
  siblingGuides: SiblingGuide[];
}

export interface StyleDelta {
  property: string;
  before: string;
  after: string;
  tailwindSuggestion: string;
}

export interface LayoutReorder {
  mode: 'transform' | 'flex_grid';
  fromIndex?: number;
  toIndex?: number;
  translateX?: number;
  translateY?: number;
}

export interface KeyframeStop {
  offset: number;
  translateX: number;
  translateY: number;
  scale: number;
  rotate: number;
  opacity: number;
  blur?: number;
  boxShadow?: string;
  backgroundColor?: string;
  color?: string;
}

export type MotionTrigger = 'onMount' | 'onHover' | 'onClick' | 'inView' | 'onScroll';

export interface ScrollConfig {
  mode: 'view' | 'page';
  startOffset: string;
  endOffset: string;
  scrub: boolean;
}

export interface SpringConfig {
  enabled: boolean;
  stiffness: number;
  damping: number;
  mass: number;
}

export interface StaggerConfig {
  delayMs: number;
  direction: 'first-to-last' | 'center-out' | 'random';
}

export type PointerEffect = 'none' | 'tilt-3d' | 'magnetic' | 'spotlight';

export interface MotionSpec {
  trigger: MotionTrigger;
  duration_ms: number;
  delay_ms: number;
  easing: string;
  spring?: SpringConfig;
  stagger?: StaggerConfig;
  pointerEffect?: PointerEffect;
  keyframes: KeyframeStop[];
  scrollConfig?: ScrollConfig;
  framer_motion_hint: string;
  css_scroll_hint?: string;
}

export interface PageSkeletonNode {
  vreId: string;
  tag: string;
  componentName: string;
  display: string;
  childCount: number;
  fontSize: string;
  rect: { top: number; left: number; width: number; height: number };
}

export interface PageSkeleton {
  url: string;
  viewport: { width: number; height: number };
  h1BodyRatio: number;
  overflowCount: number;
  nodes: PageSkeletonNode[];
}

export interface LayoutProposal {
  id: string;
  title: string;
  rationale: string;
  impactTags: string[];
  livePreviewPatches: Array<{ vreId: string; styles: Record<string, string> }>;
  codeIntent: string;
}

export interface EditTarget {
  component_name: string;
  source_file: string | null;
  source_line: number | null;
  fallback_selector: string;
  props_context: Record<string, unknown>;
}

export type StudioMode = 'design' | 'dev' | 'annotate' | 'motion' | 'ai';

export type ActiveSurface = 'none' | 'studio' | 'lens' | 'bugbot';

export type RightDrawerSlot = 'none' | 'inspector' | 'bugbot' | 'system';
export type InspectorSubTab = 'design' | 'dev' | 'motion';
export type SystemSubTab = 'design-md' | 'assets' | 'audit' | 'ux';
export type BottomDrawerSlot = 'none' | 'timeline' | 'layers';

export interface MorphShellState {
  rightDrawer: RightDrawerSlot;
  inspectorTab: InspectorSubTab;
  systemTab: SystemSubTab;
  systemWideView: boolean;
  companionOpen: boolean;
  miniToolbarOpen: boolean;
  peekMode: boolean;
  commandPaletteOpen: boolean;
  bottomDrawer: BottomDrawerSlot;
}

export type QuickActionKind =
  | 'design-md'
  | 'grab-component'
  | 'ai-layout'
  | 'page-audit'
  | 'motion-flow'
  | 'assets'
  | 'theme-remix';

export interface VisualColorSwatch {
  hex: string;
  rgb: string;
  role: string;
  usageCount: number;
}

export interface VisualTypeSpecimen {
  role: string;
  fontFamily: string;
  fontSize: string;
  fontWeight: string;
  lineHeight: string;
}

export interface VisualAuditIssue {
  id: string;
  severity: 'high' | 'medium' | 'info';
  category: 'contrast' | 'overflow' | 'tap-target' | 'typography' | 'a11y';
  title: string;
  detail: string;
  vreId?: string;
  componentName?: string;
  sourceLocation?: SourceLocation | null;
  rect?: RectBox;
  quickFix?: Record<string, string>;
}

export interface VisualRegionBox {
  vreId: string;
  componentName: string;
  sourceLocation?: SourceLocation | null;
  tag: string;
  role: 'navigation' | 'hero' | 'metric' | 'card' | 'cta' | 'section';
  rect: RectBox;
  backgroundColor?: string;
  borderRadius?: string;
}

export type BugBotSeverity = 'critical' | 'warning' | 'suggestion';

export type BugBotCategory =
  | 'contrast'
  | 'layout-overflow'
  | 'token-drift'
  | 'anti-slop'
  | 'typography'
  | 'component-reuse'
  | 'runtime-error';

export interface DesignBugFinding {
  id: string;
  vreId?: string;
  selector?: string;
  componentName?: string;
  sourceLocation?: SourceLocation;
  category: BugBotCategory;
  severity: BugBotSeverity;
  title: string;
  detail: string;
  currentCss?: Record<string, string>;
  fixedCss?: Record<string, string>;
  suggestedTailwind?: { add: string[]; remove: string[] };
  suggestedTasteRule?: string;
  status: 'open' | 'previewing' | 'fixed' | 'dismissed';
}

export interface DesignBugReport {
  score: number;
  previousScore?: number;
  delta?: number;
  timestamp: number;
  pageKey: string;
  findings: DesignBugFinding[];
}

export interface ExtractedAssetItem {
  id: string;
  kind: 'svg' | 'img';
  vreId: string;
  label: string;
  width: number;
  height: number;
  content: string;
  alt?: string;
}

export interface HeadingOutlineItem {
  vreId: string;
  level: 1 | 2 | 3 | 4;
  text: string;
  fontSize: string;
}

export interface LoadedFontItem {
  family: string;
  weight: string;
  style: string;
  status: 'loaded' | 'loading' | 'unloaded';
}

export interface FocusableOrderItem {
  vreId: string;
  order: number;
  tag: string;
  label: string;
  rect: RectBox;
}

export interface VisualScanSnapshot {
  url: string;
  title: string;
  frameworkHint?: string;
  viewport: { width: number; height: number };
  h1BodyRatio: number;
  overflowCount: number;
  componentsCount: number;
  contrastPassCount: number;
  contrastTotalCount: number;
  palette: VisualColorSwatch[];
  typography: VisualTypeSpecimen[];
  spacingScale: string[];
  radiiScale: string[];
  assets?: {
    svgCount: number;
    imgCount: number;
    fonts: string[];
  };
  extractedAssets?: ExtractedAssetItem[];
  headingOutline?: HeadingOutlineItem[];
  loadedFonts?: LoadedFontItem[];
  focusableElements?: FocusableOrderItem[];
  regions: VisualRegionBox[];
  auditIssues: VisualAuditIssue[];
  scannedAt: number;
}

export type CommentCategory = 'Layout' | 'Polish' | 'Bug' | 'Copy';

export interface ElementComment {
  id: string;
  text: string;
  category?: CommentCategory;
  pinNumber?: number;
  createdAt: number;
}

export interface SketchStroke {
  id: string;
  tool: 'pen' | 'rect' | 'arrow';
  color: string;
  points: Array<{ x: number; y: number }>;
}

export interface RuntimeErrorEntry {
  message: string;
  source?: string;
  timestamp: number;
}

export interface ZIndexBadge {
  vreId: string;
  zIndex: string;
  rect: { top: number; left: number; width: number; height: number };
}

export interface OverflowCulprit {
  vreId: string;
  componentName: string;
  overflowX: number;
  rect: { top: number; left: number; width: number; height: number };
}

export interface EditSession {
  id: string;
  vreId: string;
  enabled: boolean;
  deleted?: boolean;
  duplicated?: boolean;
  viewportContext?: 'full' | 'tablet' | 'mobile';
  applyScope?: 'single' | 'all_instances';
  isDetached?: boolean;
  isLocked?: boolean;
  isHidden?: boolean;
  structuralIntents?: StructuralIntent[];
  target: EditTarget;
  userIntentNote: string;
  comments?: ElementComment[];
  sketchStrokes?: SketchStroke[];
  textDelta?: { before: string; after: string } | null;
  styleDeltas: StyleDelta[];
  layoutReorder: LayoutReorder | null;
  motionSpec: MotionSpec | null;
  overrides: Record<string, string>;
  baselineBox: ComputedBox;
  updatedAt: number;
}

export interface ScreenshotPair {
  before?: string;
  after?: string;
}

export interface AgentStatusState {
  vreId: string;
  state: 'reading' | 'editing' | 'done' | 'error';
  message?: string;
  sourceLabel?: string;
  updatedAt: number;
}

export interface AgentQuestionState {
  requestId: string;
  vreId: string;
  question: string;
  options: string[];
}

export interface AgentVariantOption {
  id: string;
  label: string;
  tailwindClasses?: string;
  styles: Record<string, string>;
}

export interface AgentVariantProposal {
  requestId: string;
  vreId: string;
  prompt?: string;
  variants: AgentVariantOption[];
}

export interface LiveInspectPayload {
  vreId: string;
  computedBox: ComputedBox;
  overflow: { horizontal: boolean; vertical: boolean };
  textContent: string | null;
}

export interface AgentJsonManifest {
  protocol: 'react-visual-intent/v1';
  page_context: {
    url: string;
    viewport: { width: number; height: number };
    breakpoint: 'desktop' | 'tablet' | 'mobile';
  };
  global_instruction: string;
  screenshots?: Record<string, string | ScreenshotPair>;
  runtime_errors?: RuntimeErrorEntry[];
  edits: Array<{
    id: string;
    summary: string;
    action?: 'modify' | 'delete' | 'duplicate';
    viewport_context?: 'full' | 'tablet' | 'mobile';
    scope?: 'single' | 'all_instances';
    is_detached?: boolean;
    structural_intents?: Array<{
      type: StructuralIntentType;
      target_vre_ids: string[];
      instruction: string;
      meta?: Record<string, string | number | boolean>;
    }>;
    target: EditTarget & { current_tailwind?: string };
    user_intent_note: string;
    design_tokens_used?: string[];
    comments?: Array<{ text: string; category?: CommentCategory; pin_number?: number; created_at: string }>;
    text_delta?: { before: string; after: string } | null;
    style_deltas: Array<{
      property: string;
      before: string;
      after: string;
      tailwind_suggestion: string;
    }>;
    layout_reorder: LayoutReorder | null;
    motion_spec: {
      trigger: MotionTrigger;
      duration_ms: number;
      delay_ms?: number;
      easing: string;
      scroll_config?: ScrollConfig;
      keyframes: Array<Record<string, string | number>>;
      framer_motion_hint: string;
      css_scroll_hint?: string;
    } | null;
  }>;
}

export interface DesignToken {
  name: string;
  value: string;
  category: 'color' | 'spacing' | 'radius';
}

// Strict typed postMessage protocol between page-bridge.ts (MAIN) and content script (ISOLATED)
export type PageToContentMessage =
  | { source: 'morph-page-bridge'; type: 'BRIDGE_READY'; hasReact: boolean }
  | { source: 'morph-page-bridge'; type: 'HOVER_NODE'; payload: FiberNodeInfo | null }
  | { source: 'morph-page-bridge'; type: 'SELECT_NODE'; payload: FiberNodeInfo | null }
  | { source: 'morph-page-bridge'; type: 'CONTEXT_SELECT_NODE'; payload: FiberNodeInfo; x: number; y: number }
  | { source: 'morph-page-bridge'; type: 'REFRESH_BOX'; payload: { vreId: string; computedBox: ComputedBox; siblingGuides: SiblingGuide[] } }
  | { source: 'morph-page-bridge'; type: 'INLINE_EDIT_COMMIT'; vreId: string; text: string }
  | { source: 'morph-page-bridge'; type: 'INLINE_EDIT_CANCEL'; vreId: string }
  | { source: 'morph-page-bridge'; type: 'DESIGN_TOKENS'; tokens: DesignToken[] }
  | { source: 'morph-page-bridge'; type: 'LIVE_INSPECT_RESULT'; requestId: string; payload: LiveInspectPayload | null }
  | { source: 'morph-page-bridge'; type: 'LAYOUT_DEBUG_OVERLAYS'; zIndices: ZIndexBadge[]; overflows: OverflowCulprit[] }
  | { source: 'morph-page-bridge'; type: 'RUNTIME_ERRORS'; errors: RuntimeErrorEntry[] }
  | { source: 'morph-page-bridge'; type: 'ASSET_EXTRACT_RESULT'; kind: 'svg' | 'img'; content: string | null }
  | { source: 'morph-page-bridge'; type: 'PAGE_SKELETON'; requestId?: string; skeleton: PageSkeleton }
  | { source: 'morph-page-bridge'; type: 'HMR_SETTLED'; timestamp: number }
  | { source: 'morph-page-bridge'; type: 'LAYERS_AT_POINT_RESULT'; layers: StackedLayerItem[]; x: number; y: number }
  | { source: 'morph-page-bridge'; type: 'VISUAL_SCAN_RESULT'; snapshot: VisualScanSnapshot };

export type ContentToPageMessage =
  | { source: 'morph-content-script'; type: 'SET_ACTIVE'; active: boolean }
  | { source: 'morph-content-script'; type: 'SET_PICK_MODE'; enabled: boolean }
  | { source: 'morph-content-script'; type: 'RUN_VISUAL_SCAN' }
  | { source: 'morph-content-script'; type: 'SCROLL_TO_VRE_ID'; vreId: string }
  | { source: 'morph-content-script'; type: 'SELECT_BY_VRE_ID'; vreId: string }
  | { source: 'morph-content-script'; type: 'REQUEST_REFRESH'; vreId: string }
  | { source: 'morph-content-script'; type: 'REQUEST_LIVE_INSPECT'; requestId: string; vreId: string }
  | { source: 'morph-content-script'; type: 'REQUEST_DESIGN_TOKENS' }
  | { source: 'morph-content-script'; type: 'SET_LAYOUT_DEBUG'; zIndexMap: boolean; overflowAudit: boolean; renderFlash: boolean }
  | { source: 'morph-content-script'; type: 'SET_PUSH_CANVAS'; enabled: boolean; side: 'left' | 'right' | 'center'; widthPx: number }
  | { source: 'morph-content-script'; type: 'EXTRACT_ASSET'; vreId: string }
  | { source: 'morph-content-script'; type: 'REQUEST_RUNTIME_ERRORS' }
  | { source: 'morph-content-script'; type: 'SET_POINTER_EFFECT'; vreId: string; effect: PointerEffect }
  | { source: 'morph-content-script'; type: 'PREVIEW_STAGGER'; vreId: string; delayMs: number; direction: 'first-to-last' | 'center-out' | 'random'; keyframes: KeyframeStop[]; duration: number; easing: string }
  | { source: 'morph-content-script'; type: 'EXTRACT_PAGE_SKELETON'; requestId?: string }
  | { source: 'morph-content-script'; type: 'APPLY_OVERRIDES'; rules: Array<{ vreId: string; styles: Record<string, string> }> }
  | { source: 'morph-content-script'; type: 'PREVIEW_BUG_FIX'; vreId: string; fixedCss: Record<string, string>; enabled: boolean }
  | { source: 'morph-content-script'; type: 'APPLY_GLOBAL_CSS'; css: string }
  | { source: 'morph-content-script'; type: 'APPLY_TEXT'; vreId: string; text: string }
  | { source: 'morph-content-script'; type: 'START_INLINE_EDIT'; vreId: string; mode: 'cursor' | 'overwrite' | 'backspace'; initialChar?: string }
  | { source: 'morph-content-script'; type: 'PREVIEW_ANIMATION'; vreId: string; keyframes: KeyframeStop[]; duration: number; delay: number; easing: string }
  | { source: 'morph-content-script'; type: 'SCRUB_ANIMATION'; vreId: string; keyframes: KeyframeStop[]; easing: string; progress: number | null }
  | { source: 'morph-content-script'; type: 'SET_SCROLL_PREVIEW'; enabled: boolean; vreId: string; keyframes: KeyframeStop[]; easing: string; mode: 'view' | 'page' }
  | { source: 'morph-content-script'; type: 'SET_WIREFRAME'; enabled: boolean }
  | { source: 'morph-content-script'; type: 'SET_VIEWPORT'; width: number | null }
  | { source: 'morph-content-script'; type: 'SET_COMPARE'; active: boolean }
  | { source: 'morph-content-script'; type: 'DUPLICATE_ELEMENT'; vreId: string }
  | { source: 'morph-content-script'; type: 'SET_MULTI_SELECT'; vreIds: string[] }
  | { source: 'morph-content-script'; type: 'SELECT_ANCESTOR'; vreId: string }
  | { source: 'morph-content-script'; type: 'QUERY_LAYERS_AT_POINT'; x: number; y: number }
  | { source: 'morph-content-script'; type: 'SET_EDIT_SCOPE'; vreId: string; scope: 'instance' | 'all-instances' }
  | { source: 'morph-content-script'; type: 'DETACH_INSTANCE'; vreId: string }
  | { source: 'morph-content-script'; type: 'UNGROUP_WRAPPER'; vreId: string }
  | { source: 'morph-content-script'; type: 'GROUP_IN_FLEX'; vreIds: string[]; direction?: 'row' | 'col' }
  | { source: 'morph-content-script'; type: 'APPLY_STYLE_SNAPSHOT'; vreId: string; styles: Record<string, string> }
  | { source: 'morph-content-script'; type: 'SET_LAYER_LOCK'; vreId: string; locked: boolean }
  | { source: 'morph-content-script'; type: 'SET_LAYER_VISIBILITY'; vreId: string; hidden: boolean }
  | { source: 'morph-content-script'; type: 'TIDY_UP_SIBLINGS'; vreId: string; gapPx?: number }
  | { source: 'morph-content-script'; type: 'LOAD_FONT'; fontFamily: string }
  | { source: 'morph-content-script'; type: 'REHYDRATE_TARGETS'; targets: Array<{ vreId: string; selector: string; text?: string }> }
  | { source: 'morph-content-script'; type: 'REVERT_ALL' };

// Messages between Popup / Background / Content Script
export type ExtensionMessage =
  | { type: 'GET_TAB_STATE'; tabId?: number }
  | { type: 'PING_CONTENT'; tabId?: number }
  | { type: 'TOGGLE_EDITOR'; tabId?: number; active?: boolean }
  | { type: 'OPEN_SURFACE'; tabId?: number; surface: ActiveSurface; vreId?: string }
  | { type: 'UPDATE_BUGBOT_BADGE'; tabId?: number; openCount: number; criticalCount: number; score: number }
  | { type: 'EDITOR_STATE_CHANGED'; active: boolean }
  | { type: 'ROUTE_CHANGED'; url: string }
  | { type: 'RUN_QUICK_ACTION'; tabId?: number; quickAction: QuickActionKind; theme?: 'dark' | 'light' }
  | { type: 'SET_STUDIO_MODE'; tabId?: number; mode: StudioMode; action?: 'export' | 'audit' | 'theme' | 'design-md' | 'revert' | 'bugbot' | 'system'; theme?: 'dark' | 'light'; ideProtocol?: 'cursor' | 'vscode' | 'windsurf' | 'zed' }
  | { type: 'RESET_DISMISSED_BUGS'; tabId?: number }
  | { type: 'CLEAR_SITE_OVERRIDES'; tabId?: number }
  | { type: 'SAVE_SESSION'; sessionKey: string; edits: EditSession[] }
  | { type: 'LOAD_SESSION'; sessionKey: string }
  | { type: 'CAPTURE_TAB' }
  | { type: 'SET_DEVICE_VIEWPORT'; width: number | null; height?: number; mobile?: boolean }
  | { type: 'PUSH_TO_MCP'; endpoint: string; payload: AgentJsonManifest; token?: string }
  | { type: 'PUSH_WS_MCP'; wsUrl: string; payload: AgentJsonManifest; token?: string }
  | { type: 'CHECK_MCP_HEALTH'; endpoint?: string }
  | { type: 'WS_CONNECT_STUDIO'; wsUrl: string; pageKey: string; token?: string }
  | { type: 'WS_STUDIO_STATUS'; connected: boolean; error?: string }
  | { type: 'AGENT_STATUS'; payload: AgentStatusState }
  | { type: 'AGENT_ASK_USER'; payload: AgentQuestionState }
  | { type: 'AGENT_PROPOSE_VARIANTS'; payload: AgentVariantProposal }
  | { type: 'AGENT_HMR_CLEARED'; pageKey: string }
  | { type: 'INSPECT_LIVE_ELEMENT_REQ'; requestId: string; vreId: string }
  | { type: 'CAPTURE_ELEMENT_SNAPSHOT_REQ'; requestId: string; vreId: string }
  | { type: 'USER_REPLY_TO_AGENT'; requestId: string; answer: string }
  | { type: 'USER_ACCEPT_VARIANT'; requestId: string; variantId: string | null; variant: AgentVariantOption | null }
  | { type: 'LIVE_INSPECT_RESULT'; requestId: string; payload: LiveInspectPayload | null }
  | { type: 'SNAPSHOT_RESULT'; requestId: string; dataUrl: string | null; fallback?: LiveInspectPayload | null; error?: string }
  | { type: 'GET_PAGE_SKELETON_REQ'; requestId: string }
  | { type: 'PAGE_SKELETON_RESULT'; requestId: string; skeleton: PageSkeleton; screenshot?: string | null }
  | { type: 'GET_DESIGN_TOKENS_REQ'; requestId: string }
  | { type: 'DESIGN_TOKENS_RESULT'; requestId: string; tokens: DesignToken[] }
  | { type: 'GET_RUNTIME_ERRORS_REQ'; requestId: string }
  | { type: 'RUNTIME_ERRORS_RESULT'; requestId: string; errors: RuntimeErrorEntry[] }
  | { type: 'RUN_DESIGN_BUG_BOT_REQ'; requestId: string }
  | { type: 'DESIGN_BUG_BOT_RESULT'; requestId: string; report: DesignBugReport | null }
  | { type: 'SYNC_TASTE_PROFILE'; profile: { preset: 'linear-craft' | 'vercel-mono' | 'editorial-swiss' | 'stripe-crisp' | 'bento-minimal' | 'custom'; antiSlopRules: string[]; customPrompt: string } }
  | { type: 'PROPOSE_LAYOUT_UPGRADES'; proposals: LayoutProposal[] }
  | { type: 'PUSH_PAGE_SKELETON'; pageKey: string; skeleton: PageSkeleton; screenshot?: string | null; token?: string };
