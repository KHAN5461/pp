export type MorphErrorCode =
  | 'EXT_CONTEXT_INVALIDATED'
  | 'STORAGE_QUOTA_EXCEEDED'
  | 'AI_MISSING_KEY'
  | 'AI_AUTH_INVALID'
  | 'AI_RATE_LIMITED'
  | 'AI_TIMEOUT'
  | 'AI_OFFLINE'
  | 'AI_CSP_BLOCKED'
  | 'AI_PARSE_FAILED'
  | 'AI_ABORTED'
  | 'BRIDGE_TIMEOUT'
  | 'BRIDGE_DISCONNECTED'
  | 'RESTRICTED_PAGE'
  | 'CROSS_ORIGIN_IFRAME'
  | 'STALE_DOM_NODE'
  | 'UNKNOWN';

export interface MorphError {
  code: MorphErrorCode;
  userMessage: string;
  recoveryLabel?: string;
  retryAfterMs?: number;
  cause?: unknown;
}

/**
 * Safe runtime check for Chrome MV3 extension context validity.
 * Returns `false` after an extension reload/update invalidates this content script.
 */
export function isExtensionContextValid(): boolean {
  try {
    return typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id);
  } catch {
    return false;
  }
}

function readHttpStatus(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null;
  const record = err as Record<string, unknown>;
  const direct = record.status ?? record.statusCode;
  if (typeof direct === 'number' && Number.isFinite(direct)) return direct;
  return null;
}

function readRetryAfterMs(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const record = err as Record<string, unknown>;
  if (typeof record.retryAfterMs === 'number' && Number.isFinite(record.retryAfterMs)) {
    return Math.max(0, record.retryAfterMs);
  }
  if (typeof record.retryAfter === 'number' && Number.isFinite(record.retryAfter)) {
    return Math.max(0, record.retryAfter * 1000);
  }
  return undefined;
}

function readErrorMessage(err: unknown): string {
  if (typeof err === 'string') return err;
  if (err instanceof Error) return err.message || err.name;
  if (err && typeof err === 'object') {
    const rec = err as Record<string, unknown>;
    if (typeof rec.message === 'string') return rec.message;
    if (typeof rec.error === 'string') return rec.error;
  }
  return '';
}

function readErrorName(err: unknown): string {
  if (err instanceof Error) return err.name;
  if (err && typeof err === 'object' && typeof (err as Record<string, unknown>).name === 'string') {
    return (err as Record<string, unknown>).name as string;
  }
  return '';
}

/**
 * Normalizes arbitrary thrown values, HTTP status failures, DOMExceptions, and
 * MV3 runtime errors into typed, user-actionable `MorphError` records.
 */
export function classifyMorphError(err: unknown): MorphError {
  if (
    err &&
    typeof err === 'object' &&
    'code' in err &&
    'userMessage' in err &&
    typeof (err as MorphError).userMessage === 'string'
  ) {
    return err as MorphError;
  }

  const name = readErrorName(err);
  const message = readErrorMessage(err);
  const lower = `${name} ${message}`.toLowerCase();
  const status = readHttpStatus(err);
  const retryAfterMs = readRetryAfterMs(err);

  if (lower.includes('extension context invalidated') || lower.includes('runtime unavailable')) {
    return {
      code: 'EXT_CONTEXT_INVALIDATED',
      userMessage: 'Morph was updated — reload this tab to reconnect.',
      recoveryLabel: 'Reload tab',
      cause: err,
    };
  }

  if (
    name === 'QuotaExceededError' ||
    lower.includes('quotaexceeded') ||
    lower.includes('quota exceeded') ||
    lower.includes('storage quota')
  ) {
    return {
      code: 'STORAGE_QUOTA_EXCEEDED',
      userMessage: 'Browser storage is full. Old sessions were pruned, please retry.',
      recoveryLabel: 'Retry',
      cause: err,
    };
  }

  if (name === 'AbortError' || lower.includes('aborted') || lower.includes('cancelled')) {
    if (lower.includes('timed out') || lower.includes('timeout')) {
      return {
        code: lower.includes('bridge') ? 'BRIDGE_TIMEOUT' : 'AI_TIMEOUT',
        userMessage: lower.includes('bridge')
          ? 'Page bridge timed out while inspecting this element.'
          : 'Request timed out. Please try again.',
        recoveryLabel: 'Retry now',
        cause: err,
      };
    }
    return {
      code: 'AI_ABORTED',
      userMessage: 'Request stopped.',
      cause: err,
    };
  }

  if (
    status === 401 ||
    status === 403 ||
    /\b(401|403)\b/.test(message) ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('unauthorized')
  ) {
    return {
      code: 'AI_AUTH_INVALID',
      userMessage: 'API key was rejected. Check your AI settings.',
      recoveryLabel: 'Open API Settings',
      cause: err,
    };
  }

  if (
    lower.includes('missing api key') ||
    lower.includes('no api key') ||
    lower.includes('api key required')
  ) {
    return {
      code: 'AI_MISSING_KEY',
      userMessage: 'Add an API key in Morph Settings to run AI requests.',
      recoveryLabel: 'Open API Settings',
      cause: err,
    };
  }

  if (status === 429 || /\b429\b/.test(message) || lower.includes('rate limit') || lower.includes('too many requests')) {
    return {
      code: 'AI_RATE_LIMITED',
      userMessage: 'Rate limit reached — please wait a moment before retrying.',
      recoveryLabel: 'Retry now',
      retryAfterMs: retryAfterMs ?? 15_000,
      cause: err,
    };
  }

  if (lower.includes('content security policy') || lower.includes('csp')) {
    return {
      code: 'AI_CSP_BLOCKED',
      userMessage: 'This page blocked the request due to Content Security Policy.',
      cause: err,
    };
  }

  if (lower.includes('cross-origin') || lower.includes('blocked a frame with origin')) {
    return {
      code: 'CROSS_ORIGIN_IFRAME',
      userMessage: 'This element is inside a cross-origin iframe protected by browser security.',
      cause: err,
    };
  }

  if (lower.includes('cannot access a chrome://') || lower.includes('restricted page')) {
    return {
      code: 'RESTRICTED_PAGE',
      userMessage: 'Chrome blocks extensions on this page.',
      cause: err,
    };
  }

  if (lower.includes('bridge disconnected') || lower.includes('port disconnected') || lower.includes('receiving end does not exist')) {
    return {
      code: 'BRIDGE_DISCONNECTED',
      userMessage: 'Disconnected from the page bridge. Reconnecting…',
      recoveryLabel: 'Reconnect',
      cause: err,
    };
  }

  if (lower.includes('bridge timeout') || lower.includes('worker did not respond')) {
    return {
      code: 'BRIDGE_TIMEOUT',
      userMessage: 'Page bridge did not respond in time.',
      recoveryLabel: 'Retry',
      cause: err,
    };
  }

  if (lower.includes('stale') || lower.includes('no longer in dom') || lower.includes('element not found')) {
    return {
      code: 'STALE_DOM_NODE',
      userMessage: 'Selected element was removed by the page.',
      recoveryLabel: 'Clear selection',
      cause: err,
    };
  }

  if (lower.includes('json') && (lower.includes('parse') || lower.includes('unexpected token'))) {
    return {
      code: 'AI_PARSE_FAILED',
      userMessage: 'Could not parse the AI response. Please try again.',
      recoveryLabel: 'Retry now',
      cause: err,
    };
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('offline') ||
    lower.includes('err_internet_disconnected')
  ) {
    return {
      code: 'AI_OFFLINE',
      userMessage: 'You appear to be offline or the endpoint is unreachable.',
      recoveryLabel: 'Retry now',
      cause: err,
    };
  }

  if (status !== null && status >= 500) {
    return {
      code: 'AI_TIMEOUT',
      userMessage: `Upstream service error (${status}). Please retry shortly.`,
      recoveryLabel: 'Retry now',
      retryAfterMs: retryAfterMs ?? 5_000,
      cause: err,
    };
  }

  return {
    code: 'UNKNOWN',
    userMessage: message || 'Something went wrong. Please try again.',
    recoveryLabel: 'Retry',
    cause: err,
  };
}
