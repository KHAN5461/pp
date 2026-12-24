export type PopupStatus =
  | 'checking'
  | 'preview'
  | 'restricted'
  | 'ready'
  | 'loading-tab'
  | 'launching'
  | 'active'
  | 'stale'
  | 'error';

export type PopupActionKind = 'canvas' | 'scan' | 'grab' | 'bugbot' | 'system' | 'studio' | 'toggle' | 'reload';

export interface LastScanSummary {
  url: string;
  title: string;
  componentsCount: number;
  colorCount: number;
  contrastPassCount: number;
  contrastTotalCount: number;
  h1BodyRatio: number;
  auditCount: number;
  paletteHexes: string[];
  score?: number;
  bugBotScore?: number;
  bugBotOpenCount?: number;
  scannedAt: number;
}

export interface PageUrlClassification {
  kind: 'preview' | 'restricted' | 'file' | 'ok';
  hostLabel: string;
  pathLabel: string;
  reason?: string;
}

export interface RuntimeErrorClassification {
  status: 'stale' | 'restricted' | 'timeout' | 'error';
  message: string;
  canReloadTab: boolean;
  canRetry: boolean;
}

export interface StatusPresentation {
  label: string;
  dotClass: string;
  textClassDark: string;
  textClassLight: string;
  bgClassDark: string;
  bgClassLight: string;
}

export interface PrimaryActionMeta {
  label: string;
  shortcut: string;
  disabled: boolean;
  busy: boolean;
}

const RESTRICTED_PROTOCOLS = new Set([
  'chrome:',
  'edge:',
  'brave:',
  'opera:',
  'vivaldi:',
  'about:',
  'devtools:',
  'view-source:',
  'chrome-extension:',
  'moz-extension:',
  'safari-web-extension:',
]);

const RESTRICTED_HOSTS = [
  'chromewebstore.google.com',
  'chrome.google.com/webstore',
  'microsoftedge.microsoft.com/addons',
];

export function classifyPageUrl(
  url: string,
  hasChromeTabs: boolean
): PageUrlClassification {
  if (!hasChromeTabs) {
    return {
      kind: 'preview',
      hostLabel: 'Web Preview',
      pathLabel: 'Load dist/ in Chrome to attach to tabs',
      reason: 'Chrome tab APIs are unavailable outside the extension popup.',
    };
  }

  const trimmed = (url || '').trim();
  if (!trimmed) {
    return {
      kind: 'restricted',
      hostLabel: 'No page URL',
      pathLabel: 'Switch to a standard website tab',
      reason: 'This tab does not expose an inspectable web address.',
    };
  }

  const lower = trimmed.toLowerCase();
  if (RESTRICTED_HOSTS.some((h) => lower.includes(h))) {
    return {
      kind: 'restricted',
      hostLabel: 'Browser Store',
      pathLabel: 'Protected extension gallery',
      reason: 'Browsers block content scripts on extension store pages.',
    };
  }

  try {
    const parsed = new URL(trimmed);
    const proto = parsed.protocol.toLowerCase();
    if (RESTRICTED_PROTOCOLS.has(proto)) {
      return {
        kind: 'restricted',
        hostLabel: proto.replace(':', '').toUpperCase() + ' page',
        pathLabel: parsed.hostname || parsed.pathname || trimmed.slice(0, 28),
        reason: 'Browser internal pages cannot be inspected by extensions.',
      };
    }

    if (proto === 'file:') {
      const fileName = parsed.pathname.split('/').filter(Boolean).pop() || 'local file';
      return {
        kind: 'file',
        hostLabel: 'Local file',
        pathLabel: fileName,
        reason: 'If scanning fails, enable "Allow access to file URLs" in extension settings.',
      };
    }

    return {
      kind: 'ok',
      hostLabel: parsed.host || proto.replace(':', ''),
      pathLabel: (parsed.pathname || '/') + (parsed.hash ? parsed.hash.slice(0, 14) : ''),
    };
  } catch {
    return {
      kind: 'restricted',
      hostLabel: 'Restricted page',
      pathLabel: trimmed.slice(0, 32),
      reason: 'This page URL cannot be parsed or scripted.',
    };
  }
}

export function classifyRuntimeError(raw: string): RuntimeErrorClassification {
  const msg = (raw || '').trim();
  const lower = msg.toLowerCase();

  if (
    lower.includes('receiving end does not exist') ||
    lower.includes('could not establish connection') ||
    lower.includes('extension context invalidated') ||
    lower.includes('message port closed') ||
    lower.includes('no sw') ||
    lower.includes('disconnected')
  ) {
    return {
      status: 'stale',
      message: 'Tab needs a quick reload to reconnect Morph.',
      canReloadTab: true,
      canRetry: true,
    };
  }

  if (
    lower.includes('cannot access contents') ||
    lower.includes('extensions gallery') ||
    lower.includes('chrome://') ||
    lower.includes('restricted') ||
    lower.includes('cannot be scripted') ||
    lower.includes('missing host permission')
  ) {
    return {
      status: 'restricted',
      message: 'This browser page blocks visual inspection scripts.',
      canReloadTab: false,
      canRetry: false,
    };
  }

  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('did not respond')) {
    return {
      status: 'timeout',
      message: 'Extension worker took too long to respond. Retry or reload the tab.',
      canReloadTab: true,
      canRetry: true,
    };
  }

  return {
    status: 'error',
    message: msg || 'Could not reach Morph on this tab.',
    canReloadTab: true,
    canRetry: true,
  };
}

export interface ResolveStatusInput {
  loading: boolean;
  pageKind: PageUrlClassification['kind'];
  tabLoading: boolean;
  tabDiscarded: boolean;
  connected?: boolean;
  pendingAction: PopupActionKind | null;
  active: boolean;
  errorStatus: RuntimeErrorClassification['status'] | null;
}

export function resolvePopupStatus(input: ResolveStatusInput): PopupStatus {
  if (input.loading) return 'checking';
  if (input.pageKind === 'preview') return 'preview';
  if (input.pageKind === 'restricted') return 'restricted';
  if (input.errorStatus === 'stale') return 'stale';
  if (input.errorStatus === 'restricted') return 'restricted';
  if (input.errorStatus === 'timeout' || input.errorStatus === 'error') return 'error';
  if (input.tabDiscarded) return 'stale';
  if (input.pendingAction) return 'launching';
  if (input.tabLoading) return 'loading-tab';
  if (input.active && input.connected === false) return 'stale';
  if (input.active) return 'active';
  return 'ready';
}

export function normalizeComparableUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    const cleanPath = u.pathname.replace(/\/+$/, '') || '/';
    return `${u.origin}${cleanPath}`.toLowerCase();
  } catch {
    return (rawUrl || '').trim().toLowerCase();
  }
}

export function isScanForCurrentPage(
  scan: LastScanSummary | null,
  pageUrl: string
): boolean {
  if (!scan?.url || !pageUrl) return false;
  return normalizeComparableUrl(scan.url) === normalizeComparableUrl(pageUrl);
}

export function extractShortHost(rawUrl: string): string {
  try {
    return new URL(rawUrl).host;
  } catch {
    return rawUrl.slice(0, 24);
  }
}

export function formatRelativeAge(timestampMs: number, nowMs = Date.now()): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 15) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export function getStatusPresentation(status: PopupStatus): StatusPresentation {
  switch (status) {
    case 'active':
      return {
        label: 'Live',
        dotClass: 'bg-emerald-400',
        textClassDark: 'text-emerald-300',
        textClassLight: 'text-emerald-700',
        bgClassDark: 'bg-emerald-500/12 border-emerald-500/30',
        bgClassLight: 'bg-emerald-50 border-emerald-600/25',
      };
    case 'launching':
    case 'checking':
    case 'loading-tab':
      return {
        label: status === 'loading-tab' ? 'Tab loading' : status === 'checking' ? 'Checking' : 'Starting',
        dotClass: 'bg-blue-400 animate-pulse',
        textClassDark: 'text-blue-300',
        textClassLight: 'text-blue-700',
        bgClassDark: 'bg-blue-500/12 border-blue-500/30',
        bgClassLight: 'bg-blue-50 border-blue-600/25',
      };
    case 'stale':
      return {
        label: 'Reload tab',
        dotClass: 'bg-amber-400',
        textClassDark: 'text-amber-300',
        textClassLight: 'text-amber-800',
        bgClassDark: 'bg-amber-500/12 border-amber-500/30',
        bgClassLight: 'bg-amber-50 border-amber-600/25',
      };
    case 'error':
      return {
        label: 'Issue',
        dotClass: 'bg-rose-400',
        textClassDark: 'text-rose-300',
        textClassLight: 'text-rose-700',
        bgClassDark: 'bg-rose-500/12 border-rose-500/30',
        bgClassLight: 'bg-rose-50 border-rose-600/25',
      };
    case 'restricted':
      return {
        label: 'Blocked',
        dotClass: 'bg-zinc-400',
        textClassDark: 'text-zinc-300',
        textClassLight: 'text-zinc-700',
        bgClassDark: 'bg-zinc-500/10 border-zinc-500/25',
        bgClassLight: 'bg-zinc-100 border-zinc-400/30',
      };
    case 'preview':
      return {
        label: 'Preview',
        dotClass: 'bg-sky-400',
        textClassDark: 'text-sky-300',
        textClassLight: 'text-sky-700',
        bgClassDark: 'bg-sky-500/12 border-sky-500/30',
        bgClassLight: 'bg-sky-50 border-sky-600/25',
      };
    case 'ready':
    default:
      return {
        label: 'Ready',
        dotClass: 'bg-zinc-400',
        textClassDark: 'text-zinc-300',
        textClassLight: 'text-zinc-600',
        bgClassDark: 'bg-white/[0.04] border-[#262933]',
        bgClassLight: 'bg-white border-[#dedcd5]',
      };
  }
}

export function getPrimaryActionMeta(
  status: PopupStatus,
  pendingAction: PopupActionKind | null,
  hasCurrentScan: boolean
): PrimaryActionMeta {
  if (status === 'restricted' || status === 'preview') {
    return {
      label: status === 'preview' ? 'Extension Required' : 'Unavailable Here',
      shortcut: 'Alt+M',
      disabled: true,
      busy: false,
    };
  }

  if (status === 'stale') {
    return {
      label: pendingAction === 'reload' ? 'Reloading Tab…' : 'Reload Tab to Attach',
      shortcut: 'R',
      disabled: pendingAction !== null,
      busy: pendingAction === 'reload',
    };
  }

  if (status === 'checking' || status === 'loading-tab') {
    return {
      label: status === 'loading-tab' ? 'Waiting for Page…' : 'Connecting…',
      shortcut: 'Alt+M',
      disabled: true,
      busy: true,
    };
  }

  if (pendingAction === 'canvas' || pendingAction === 'toggle') {
    return {
      label: status === 'active' ? 'Hiding Morph…' : 'Opening Canvas…',
      shortcut: 'Alt+M',
      disabled: true,
      busy: true,
    };
  }

  if (pendingAction === 'scan') {
    return {
      label: 'Scanning Page…',
      shortcut: 'Alt+M',
      disabled: true,
      busy: true,
    };
  }

  return {
    label: status === 'active' ? 'Hide Morph' : 'Open Canvas',
    shortcut: 'Alt+M',
    disabled: pendingAction !== null && !hasCurrentScan && status !== 'active' ? true : pendingAction !== null,
    busy: false,
  };
}
