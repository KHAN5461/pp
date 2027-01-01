/**
 * Pure parser for explicit code-to-design comment anchors placed above React components:
 *   // @morph-skill editorial-saas
 *   // @morph-tokens
 * Broadcast to Chrome on connect so opening that route auto-activates the matching skill
 * and locks deterministic DIRECT patching.
 */

export interface CodeDesignAnchor {
  fileName: string;
  componentName: string;
  lineNumber: number;
  skills: string[];
  lockTokens: boolean;
}

const SKILL_ANCHOR_RE = /@morph-skill\s+([a-zA-Z0-9_.:-]+)/g;
const TOKENS_ANCHOR_RE = /@morph-tokens\b/;
const COMPONENT_DECL_RE =
  /^(?:export\s+(?:default\s+)?)?(?:async\s+)?(?:function|const|class)\s+([A-Z][A-Za-z0-9_]*)\b/;

/**
 * Parse all `@morph-skill` and `@morph-tokens` comment annotations in a TSX/JSX/TS/JS file
 * and associate them with the nearest React component declaration immediately below.
 */
export function parseCodeAnchors(source: string, fileName: string): CodeDesignAnchor[] {
  const lines = source.split(/\r?\n/);
  const anchors: CodeDesignAnchor[] = [];
  let pendingSkills: string[] = [];
  let pendingLockTokens = false;
  let pendingStartLine = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (
      trimmed.startsWith('//') ||
      trimmed.startsWith('/*') ||
      trimmed.startsWith('*')
    ) {
      let matchedAny = false;
      SKILL_ANCHOR_RE.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = SKILL_ANCHOR_RE.exec(trimmed)) !== null) {
        const skillName = match[1].trim();
        if (skillName && !pendingSkills.includes(skillName)) {
          pendingSkills.push(skillName);
        }
        matchedAny = true;
      }
      if (TOKENS_ANCHOR_RE.test(trimmed)) {
        pendingLockTokens = true;
        matchedAny = true;
      }
      if (matchedAny && pendingStartLine === 0) {
        pendingStartLine = i + 1;
      }
      continue;
    }

    if (!trimmed) {
      continue;
    }

    const compMatch = COMPONENT_DECL_RE.exec(trimmed);
    if (compMatch && (pendingSkills.length > 0 || pendingLockTokens)) {
      anchors.push({
        fileName,
        componentName: compMatch[1],
        lineNumber: i + 1,
        skills: [...pendingSkills],
        lockTokens: pendingLockTokens,
      });
      pendingSkills = [];
      pendingLockTokens = false;
      pendingStartLine = 0;
      continue;
    }

    // Reset if a non-comment, non-component statement separates an anchor from declarations
    pendingSkills = [];
    pendingLockTokens = false;
    pendingStartLine = 0;
  }

  return anchors;
}
