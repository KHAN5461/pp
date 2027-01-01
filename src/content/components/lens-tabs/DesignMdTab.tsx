import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Code2,
  Copy,
  Download,
  LocateFixed,
  MoreHorizontal,
  RotateCcw,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type { ExtractedAssetItem, VisualScanSnapshot } from '../../../types/editor';
import {
  parseDesignMdTokens,
  type ParsedDesignMdTokens,
} from '../../../core/tokens/designMdParser';
import { downloadFile } from '../../../utils/download';
import { analyzeTokenDrift } from '../../../core/tokens/tokenDrift';
import { hexToHslString } from '../../../core/tokens/visualAnalyzer';
import {
  createSkillFromDesignMd,
  loadSkillsState,
  upsertCustomSkill,
} from '../../../core/ai/skillsStore';
import {
  applyThemeRemixToDocument,
  DEFAULT_THEME_REMIX,
  DENSITY_PRESETS,
  exportThemeRemixDiff,
  FONT_PAIRINGS,
  PALETTE_PRESETS,
  RADIUS_MOODS,
  type ThemeRemixConfig,
} from '../../../core/tokens/themeRemix';

interface ImportedDesignMdPayload {
  fileName: string;
  rawMarkdown: string;
  parsed: ParsedDesignMdTokens;
}

interface DesignMdTabProps {
  snapshot: VisualScanSnapshot;
  designMdText: string;
  cssVarsText: string;
  importedDesignMd?: { fileName: string; parsed: ParsedDesignMdTokens } | null;
  extractedAssets?: ExtractedAssetItem[];
  loadedFonts?: string[];
  theme?: 'dark' | 'light';
  onDownloadAssetZip?: () => void;
  onLocateElement?: (vreId: string) => void;
  onImportDesignMd?: (payload: ImportedDesignMdPayload) => void;
  onClearImportedDesignMd?: () => void;
  onTweakElementStyle: (vreId: string, styles: Record<string, string>) => void;
  onCopyText: (text: string, label: string) => void;
}

export const DesignMdTab: React.FC<DesignMdTabProps> = ({
  snapshot,
  designMdText,
  cssVarsText,
  importedDesignMd = null,
  extractedAssets = [],
  loadedFonts = [],
  theme = 'dark',
  onDownloadAssetZip,
  onLocateElement,
  onImportDesignMd,
  onClearImportedDesignMd,
  onTweakElementStyle,
  onCopyText,
}) => {
  const [colorFormat, setColorFormat] = useState<'hex' | 'rgb' | 'hsl'>('hex');
  const [showActionsMenu, setShowActionsMenu] = useState(false);
  const [assetsOpen, setAssetsOpen] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const actionsMenuRef = useRef<HTMLDivElement | null>(null);
  const [cascadePreview, setCascadePreview] = useState<{
    role: string;
    originalHex: string;
    nextHex: string;
  } | null>(null);
  const [remixConfig, setRemixConfig] = useState<ThemeRemixConfig>(DEFAULT_THEME_REMIX);
  const [remixActive, setRemixActive] = useState(false);

  const isLight = theme === 'light';

  const updateRemix = (patch: Partial<ThemeRemixConfig>) => {
    setRemixConfig((prev) => {
      const next: ThemeRemixConfig = { ...prev, ...patch };
      applyThemeRemixToDocument(document, next);
      return next;
    });
    setRemixActive(true);
  };

  const resetRemix = () => {
    applyThemeRemixToDocument(document, null);
    setRemixConfig(DEFAULT_THEME_REMIX);
    setRemixActive(false);
  };

  const applyTokenCascadePreview = (role: string, originalHex: string, nextHex: string) => {
    setCascadePreview({ role, originalHex, nextHex });
    const styleId = 'morph-token-cascade-preview';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    const roleLower = role.toLowerCase();
    const rules: string[] = [];
    if (/primary|accent|brand/.test(roleLower)) {
      rules.push(
        `:root { --primary: ${nextHex} !important; --accent: ${nextHex} !important; --color-primary: ${nextHex} !important; }`,
        `button[class*="bg-blue"], button[class*="bg-indigo"], button[class*="bg-primary"], a[class*="bg-blue"], a[class*="bg-indigo"] { background-color: ${nextHex} !important; }`
      );
    } else if (/canvas|background|bg/.test(roleLower)) {
      rules.push(
        `:root { --background: ${nextHex} !important; --color-canvas: ${nextHex} !important; }`,
        `body, main { background-color: ${nextHex} !important; }`
      );
    } else if (/surface|card/.test(roleLower)) {
      rules.push(
        `:root { --surface: ${nextHex} !important; --card: ${nextHex} !important; --color-surface: ${nextHex} !important; }`,
        `article, [class*="bg-zinc-9"], [class*="bg-slate-9"] { background-color: ${nextHex} !important; }`
      );
    } else {
      rules.push(`:root { --color-ink: ${nextHex} !important; --foreground: ${nextHex} !important; }`);
    }
    styleEl.textContent = rules.join('\n');
  };

  const resetTokenCascadePreview = () => {
    document.getElementById('morph-token-cascade-preview')?.remove();
    setCascadePreview(null);
  };

  const handleImportFile = (file: File | null | undefined) => {
    if (!file) return;
    setImportError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const rawMarkdown = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseDesignMdTokens(rawMarkdown);
      const total =
        parsed.colors.length +
        parsed.fonts.length +
        parsed.spacingScale.length +
        parsed.radiiScale.length;
      if (total === 0) {
        setImportError('No colors, fonts, or spacing tokens found in that file.');
        return;
      }
      onImportDesignMd?.({
        fileName: file.name || 'DESIGN.md',
        rawMarkdown,
        parsed,
      });
    };
    reader.onerror = () => {
      setImportError('Could not read the selected file.');
    };
    reader.readAsText(file);
  };

  useEffect(() => {
    if (!showActionsMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      const node = actionsMenuRef.current;
      if (!node) return;
      const inside =
        typeof e.composedPath === 'function'
          ? e.composedPath().includes(node)
          : e.target instanceof Node && node.contains(e.target);
      if (!inside) setShowActionsMenu(false);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, [showActionsMenu]);

  const driftFindings = useMemo(() => {
    if (!importedDesignMd) return [];
    return analyzeTokenDrift(snapshot, {
      colors: importedDesignMd.parsed.colors.map((c) => c.hex.toUpperCase()),
      radii: importedDesignMd.parsed.radiiScale
        .map((r) => parseFloat(r))
        .filter((n) => Number.isFinite(n)),
      spacing: importedDesignMd.parsed.spacingScale
        .map((s) => parseFloat(s))
        .filter((n) => Number.isFinite(n)),
    });
  }, [importedDesignMd, snapshot]);

  const formatSwatchColor = (hex: string, rgb: string) => {
    if (colorFormat === 'rgb') return rgb;
    if (colorFormat === 'hsl') return hexToHslString(hex);
    return hex;
  };

  const uniqueFamilies = useMemo(() => {
    const names = new Set<string>();
    snapshot.typography.forEach((t) => {
      if (t.fontFamily) names.add(t.fontFamily);
    });
    loadedFonts.forEach((f) => {
      if (f) names.add(f);
    });
    return Array.from(names).slice(0, 4);
  }, [loadedFonts, snapshot.typography]);

  return (
    <div className="min-w-0 space-y-4 overflow-x-hidden">
      {/* 1. Color Palette */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-ink">Color Palette</h3>
          <div className="flex items-center gap-1.5">
            {cascadePreview && (
              <button
                type="button"
                onClick={resetTokenCascadePreview}
                className="inline-flex h-7 items-center gap-1 rounded-[8px] bg-surface-sc-high px-2 text-[11px] font-medium text-ink transition-colors duration-[120ms] hover:bg-surface-sc-highest"
              >
                <RotateCcw className="h-3 w-3" strokeWidth={1.5} />
                <span>Reset</span>
              </button>
            )}
            <div
              role="radiogroup"
              aria-label="Color format"
              className="inline-flex rounded-[12px] bg-surface-sc-high p-0.5 text-[11px]"
              style={{ border: '1px solid var(--morph-hairline)' }}
            >
              {(['hex', 'rgb', 'hsl'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  role="radio"
                  aria-checked={colorFormat === fmt}
                  onClick={() => setColorFormat(fmt)}
                  className={`h-6 rounded-[8px] px-2 font-medium uppercase transition-colors duration-[120ms] morph-ease ${
                    colorFormat === fmt
                      ? 'bg-[#2563EB] text-white'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {snapshot.palette.map((sw) => {
            const isPreviewed = cascadePreview?.role === sw.role;
            const displayHex = isPreviewed ? cascadePreview.nextHex : sw.hex;
            const formatted = formatSwatchColor(displayHex, sw.rgb);
            return (
              <div
                key={`${sw.role}-${sw.hex}`}
                style={{
                  border: isPreviewed
                    ? '1px solid #2563EB'
                    : '1px solid var(--morph-hairline)',
                }}
                className="group relative flex min-w-0 items-center gap-2 rounded-[12px] bg-surface-sc-high p-2 transition-colors duration-[120ms] hover:bg-surface-sc-highest"
              >
                <label
                  title={`Live-preview cascading ${sw.role} token across page`}
                  className="relative h-7 w-7 shrink-0 cursor-pointer overflow-hidden rounded-[8px]"
                  style={{
                    backgroundColor: displayHex,
                    border: '1px solid var(--morph-hairline)',
                  }}
                >
                  <input
                    type="color"
                    aria-label={`Preview ${sw.role} color cascade`}
                    value={/^#[0-9a-fA-F]{6}$/.test(displayHex) ? displayHex : '#2563EB'}
                    onChange={(e) => applyTokenCascadePreview(sw.role, sw.hex, e.target.value)}
                    className="absolute inset-0 cursor-pointer opacity-0"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => onCopyText(formatted, `Copied ${formatted}`)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="truncate text-[12px] font-medium leading-tight text-ink">
                    {sw.role}
                  </div>
                  <div className="truncate font-mono text-[11px] leading-tight text-ink-muted tabular-nums">
                    {formatted}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onCopyText(formatted, `Copied ${formatted}`)}
                  aria-label={`Copy ${formatted}`}
                  className="absolute right-1.5 top-1/2 flex h-6 w-6 shrink-0 -translate-y-1/2 items-center justify-center rounded-[8px] bg-surface-sc-highest text-ink-muted opacity-0 transition-opacity duration-[120ms] hover:text-ink group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <Copy className="h-3 w-3" strokeWidth={1.5} />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* 1b. Theme & Vibe Remix */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-ink">
            Theme &amp; Vibe Remix
          </h3>
          {remixActive && (
            <button
              type="button"
              onClick={resetRemix}
              className="inline-flex h-6 items-center gap-1 rounded-[8px] bg-surface-sc-high px-2 text-[11px] font-medium text-ink transition-colors duration-[120ms] hover:bg-surface-sc-highest"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
              <span>Reset</span>
            </button>
          )}
        </div>

        <div
          className="space-y-3 rounded-[12px] bg-surface-sc-high p-3"
          style={{ border: '1px solid var(--morph-hairline)' }}
        >
          {/* Palette Preset */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-ink-muted">Palette Preset</div>
            <div className="grid grid-cols-2 gap-1.5">
              {PALETTE_PRESETS.map((preset) => {
                const active = remixActive && remixConfig.palette === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateRemix({ palette: preset.id })}
                    style={{
                      border: active
                        ? '1px solid #2563EB'
                        : '1px solid var(--morph-hairline)',
                    }}
                    className={`flex h-7 items-center gap-2 rounded-[8px] px-2 text-left text-[11px] font-medium transition-colors duration-[120ms] ${
                      active
                        ? 'bg-[#2563EB]/12 text-ink'
                        : 'bg-surface-input text-ink-muted hover:text-ink'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0 rounded-[4px]"
                      style={{
                        backgroundColor: preset.swatch,
                        border: '1px solid var(--morph-hairline)',
                      }}
                    />
                    <span className="truncate">{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Font Pairing */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-ink-muted">Font Pairing</div>
            <div className="grid grid-cols-3 gap-1">
              {FONT_PAIRINGS.map((pairing) => {
                const active = remixActive && remixConfig.fontPairing === pairing.id;
                return (
                  <button
                    key={pairing.id}
                    type="button"
                    aria-pressed={active}
                    title={pairing.label}
                    onClick={() => updateRemix({ fontPairing: pairing.id })}
                    style={{
                      border: active
                        ? '1px solid #2563EB'
                        : '1px solid var(--morph-hairline)',
                    }}
                    className={`flex h-7 items-center justify-center rounded-[8px] px-1.5 text-[11px] font-medium whitespace-nowrap transition-colors duration-[120ms] ${
                      active
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-surface-input text-ink-muted hover:text-ink'
                    }`}
                  >
                    <span className="truncate">{pairing.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Radius Mood & Density */}
          <div className="space-y-2.5">
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-ink-muted">Radius Mood</div>
              <div className="grid grid-cols-3 gap-1">
                {RADIUS_MOODS.map((mood) => {
                  const active = remixActive && remixConfig.radiusMood === mood.id;
                  const shortText =
                    mood.id === 'sharp' ? 'Sharp · 0px' : mood.id === 'soft' ? 'Soft · 8px' : 'Pill · 16px';
                  return (
                    <button
                      key={mood.id}
                      type="button"
                      aria-pressed={active}
                      title={mood.label}
                      onClick={() => updateRemix({ radiusMood: mood.id })}
                      style={{
                        border: active
                          ? '1px solid #2563EB'
                          : '1px solid var(--morph-hairline)',
                      }}
                      className={`flex h-7 items-center justify-center rounded-[8px] px-1.5 font-mono text-[11px] font-medium whitespace-nowrap tabular-nums transition-colors duration-[120ms] ${
                        active
                          ? 'bg-[#2563EB] text-white'
                          : 'bg-surface-input text-ink-muted hover:text-ink'
                      }`}
                    >
                      {shortText}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-ink-muted">Density</div>
              <div className="grid grid-cols-3 gap-1">
                {DENSITY_PRESETS.map((density) => {
                  const active = remixActive && remixConfig.density === density.id;
                  return (
                    <button
                      key={density.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => updateRemix({ density: density.id })}
                      style={{
                        border: active
                          ? '1px solid #2563EB'
                          : '1px solid var(--morph-hairline)',
                      }}
                      className={`flex h-7 items-center justify-center rounded-[8px] px-1.5 text-[11px] font-medium whitespace-nowrap transition-colors duration-[120ms] ${
                        active
                          ? 'bg-[#2563EB] text-white'
                          : 'bg-surface-input text-ink-muted hover:text-ink'
                      }`}
                    >
                      <span className="whitespace-nowrap">{density.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Export Tokens / Tailwind Config Diff */}
          <div className="flex items-center gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => {
                const diff = exportThemeRemixDiff(remixConfig);
                onCopyText(diff.tokensCss, 'Copied tokens.css diff');
              }}
              className="inline-flex h-7 flex-1 items-center justify-center gap-1 rounded-[8px] bg-surface-input px-2 text-[11px] font-medium text-ink transition-colors duration-[120ms] hover:bg-surface-sc-highest"
              style={{ border: '1px solid var(--morph-hairline)' }}
            >
              <Copy className="h-3 w-3 shrink-0 text-ink-muted" strokeWidth={1.75} />
              <span className="truncate">tokens.css</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const diff = exportThemeRemixDiff(remixConfig);
                onCopyText(diff.tailwindExtend, 'Copied Tailwind theme diff');
              }}
              className="inline-flex h-7 flex-1 items-center justify-center gap-1 rounded-[8px] bg-surface-input px-2 text-[11px] font-medium text-ink transition-colors duration-[120ms] hover:bg-surface-sc-highest"
              style={{ border: '1px solid var(--morph-hairline)' }}
            >
              <Code2 className="h-3 w-3 shrink-0 text-ink-muted" strokeWidth={1.75} />
              <span className="truncate">Tailwind diff</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. Typography & Spacing Summary */}
      <section className="space-y-2">
        <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-ink">
          Typography &amp; Spacing
        </h3>
        <div
          className="grid grid-cols-2 rounded-[12px] bg-surface-sc-high"
          style={{ border: '1px solid var(--morph-hairline)' }}
        >
          <div className="min-w-0 space-y-2 p-3">
            <div className="text-[11px] font-medium text-ink-muted">Typefaces</div>
            <div className="space-y-1">
              {uniqueFamilies.length > 0 ? (
                uniqueFamilies.map((fam) => (
                  <div key={fam} className="truncate text-[12px] font-medium text-ink">
                    {fam}
                  </div>
                ))
              ) : (
                <div className="text-[12px] text-ink-muted">System stack</div>
              )}
            </div>
            <div className="text-[11px] text-ink-muted tabular-nums">
              H1/Body <span className="font-semibold text-ink">{snapshot.h1BodyRatio}×</span>
            </div>
          </div>

          <div
            className="min-w-0 space-y-2 p-3"
            style={{ borderLeft: '1px solid var(--morph-hairline)' }}
          >
            <div>
              <div className="text-[11px] font-medium text-ink-muted">Spacing</div>
              <div className="mt-1 truncate font-mono text-[11px] text-ink tabular-nums">
                {snapshot.spacingScale.slice(0, 5).join(' · ') || '—'}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-ink-muted">Radii</div>
              <div className="mt-1 truncate font-mono text-[11px] text-ink tabular-nums">
                {snapshot.radiiScale.slice(0, 5).join(' · ') || '—'}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. DESIGN.md */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-ink">DESIGN.md</h3>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onCopyText(designMdText, 'Copied DESIGN.md')}
              className="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[#2563EB] px-3 text-[12px] font-medium text-white whitespace-nowrap transition-colors duration-[120ms] morph-ease hover:bg-[#1D4ED8]"
            >
              <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Copy DESIGN.md</span>
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".md,.txt"
              className="hidden"
              onChange={(e) => {
                handleImportFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-surface-sc-high px-2.5 text-[12px] font-medium text-ink whitespace-nowrap transition-colors duration-[120ms] morph-ease hover:bg-surface-sc-highest"
              style={{ border: '1px solid var(--morph-hairline)' }}
            >
              <Upload className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Import .md</span>
            </button>
            <div ref={actionsMenuRef} className="relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={showActionsMenu}
                aria-label="More DESIGN.md actions"
                onClick={() => setShowActionsMenu((v) => !v)}
                className="flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted transition-colors duration-[120ms] morph-ease hover:bg-surface-sc-highest hover:text-ink"
              >
                <MoreHorizontal className="h-4 w-4" strokeWidth={1.5} />
              </button>
              {showActionsMenu && (
                <div
                  role="menu"
                  data-theme={isLight ? 'light' : 'dark'}
                  className="morph-surface morph-popover-enter absolute right-0 top-full z-30 mt-1.5 w-44 overflow-hidden rounded-[12px] py-1 shadow-xl"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowActionsMenu(false);
                      downloadFile('DESIGN.md', designMdText, 'text/markdown;charset=utf-8');
                    }}
                    className="flex h-8 w-full items-center gap-2 px-3 text-left text-[12px] text-ink transition-colors duration-[120ms] hover:bg-surface-sc-highest"
                  >
                    <Download className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.5} />
                    <span>Download .md</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowActionsMenu(false);
                      onCopyText(cssVarsText, 'Copied :root CSS Variables');
                    }}
                    className="flex h-8 w-full items-center gap-2 px-3 text-left text-[12px] text-ink transition-colors duration-[120ms] hover:bg-surface-sc-highest"
                  >
                    <Code2 className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.5} />
                    <span>Copy CSS :root</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowActionsMenu(false);
                      const skill = createSkillFromDesignMd({
                        snapshot,
                        loadedFonts,
                      });
                      upsertCustomSkill(loadSkillsState(), skill, true);
                      onCopyText(skill.name, `Saved skill "${skill.name}"`);
                    }}
                    className="flex h-8 w-full items-center gap-2 px-3 text-left text-[12px] text-ink transition-colors duration-[120ms] hover:bg-surface-sc-highest"
                  >
                    <Wand2 className="h-3.5 w-3.5 text-[var(--morph-primary-fg)]" strokeWidth={1.5} />
                    <span>Save as Agent Skill</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            const skill = createSkillFromDesignMd({
              snapshot,
              loadedFonts,
            });
            upsertCustomSkill(loadSkillsState(), skill, true);
            onCopyText(skill.name, `Saved skill "${skill.name}"`);
          }}
          className="inline-flex h-7 items-center gap-1.5 rounded-[8px] bg-surface-sc-high px-2.5 text-[11px] font-medium text-[var(--morph-pill-active-fg)] whitespace-nowrap transition-colors duration-[120ms] morph-ease hover:bg-surface-sc-highest"
          style={{ border: '1px solid var(--morph-hairline)' }}
        >
          <Wand2 className="h-3 w-3 shrink-0" strokeWidth={1.75} />
          <span>Save as Agent Skill</span>
        </button>

        {importError && (
          <p
            className="rounded-[12px] bg-amber-500/10 px-3 py-2 text-[11px] text-[var(--morph-warning-fg)]"
            style={{ border: '1px solid var(--morph-hairline)' }}
          >
            {importError}
          </p>
        )}

        {/* Automatic Drift Findings (only after Import .md) */}
        {importedDesignMd && (
          <div
            className="overflow-hidden rounded-[12px] bg-surface-sc-high"
            style={{ border: '1px solid var(--morph-hairline)' }}
          >
            <div className="flex items-center justify-between gap-2 px-3 py-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[12px] font-medium text-ink">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#10B981]" aria-hidden="true" />
                  <span className="truncate font-mono text-[11px]">{importedDesignMd.fileName}</span>
                </div>
                <div className="text-[11px] text-ink-muted tabular-nums">
                  {driftFindings.length === 0
                    ? 'All tokens align with imported baseline'
                    : `${driftFindings.length} drift finding${driftFindings.length === 1 ? '' : 's'} detected`}
                </div>
              </div>
              {onClearImportedDesignMd && (
                <button
                  type="button"
                  onClick={onClearImportedDesignMd}
                  aria-label="Clear imported DESIGN.md"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-ink-muted transition-colors duration-[120ms] hover:bg-surface-sc-highest hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              )}
            </div>

            {driftFindings.length > 0 && (
              <div style={{ borderTop: '1px solid var(--morph-hairline)' }}>
                {driftFindings.slice(0, 6).map((finding, idx) => (
                  <div
                    key={finding.id}
                    style={idx > 0 ? { borderTop: '1px solid var(--morph-hairline)' } : undefined}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-[11px]"
                  >
                    <div className="flex min-w-0 items-center gap-1.5 font-mono tabular-nums">
                      {finding.kind === 'color' && (
                        <span
                          className="h-3 w-3 shrink-0 rounded-[4px]"
                          style={{
                            backgroundColor: finding.foundValue,
                            border: '1px solid var(--morph-hairline)',
                          }}
                        />
                      )}
                      <span className="truncate text-ink">{finding.foundValue}</span>
                      <span className="text-ink-subtle">→</span>
                      <span className="truncate font-medium text-[var(--morph-emerald-fg)]">
                        {finding.nearestToken}
                      </span>
                    </div>
                    {finding.vreId && finding.quickFix && (
                      <button
                        type="button"
                        onClick={() => onTweakElementStyle(finding.vreId!, finding.quickFix!)}
                        className="h-6 shrink-0 rounded-[8px] bg-[#2563EB] px-2 text-[11px] font-medium text-white transition-colors duration-[120ms] hover:bg-[#1D4ED8]"
                      >
                        Snap
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <pre
          className="max-h-44 min-w-0 overflow-auto rounded-[12px] bg-surface-sc-high p-3 font-mono text-[11px] leading-relaxed text-ink-muted"
          style={{ border: '1px solid var(--morph-hairline)' }}
        >
          {designMdText}
        </pre>
      </section>

      {/* 4. Collapsed Assets (N) Accordion */}
      <section
        className="overflow-hidden rounded-[12px] bg-surface-sc-high"
        style={{ border: '1px solid var(--morph-hairline)' }}
      >
        <button
          type="button"
          aria-expanded={assetsOpen}
          onClick={() => setAssetsOpen((open) => !open)}
          className="flex h-10 w-full items-center justify-between gap-2 px-3 text-left text-[12px] font-medium text-ink transition-colors duration-[120ms] morph-ease hover:bg-surface-sc-highest"
        >
          <span className="flex items-center gap-2">
            <ChevronDown
              className="morph-chevron h-4 w-4 text-ink-muted"
              data-open={assetsOpen ? 'true' : 'false'}
              strokeWidth={1.5}
            />
            <span className="text-[13px] font-semibold tracking-[-0.01em]">
              Assets ({extractedAssets.length + loadedFonts.length})
            </span>
          </span>
          <span className="text-[11px] text-ink-muted tabular-nums">
            {loadedFonts.length} font{loadedFonts.length === 1 ? '' : 's'} · {extractedAssets.length} SVG/img
          </span>
        </button>

        <div className="morph-collapse" data-open={assetsOpen ? 'true' : 'false'}>
          <div className="morph-collapse-inner">
            <div
              className="space-y-3 p-3"
              style={{ borderTop: '1px solid var(--morph-hairline)' }}
            >
              {/* Loaded Fonts */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-ink-muted">Fonts</div>
                {loadedFonts.length === 0 ? (
                  <p className="text-[11px] text-ink-subtle">
                    System stack ({snapshot.assets?.fonts.join(', ') || 'system-ui'}).
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {loadedFonts.map((font) => (
                      <button
                        key={font}
                        type="button"
                        onClick={() => onCopyText(font, `Copied font "${font}"`)}
                        className="rounded-[8px] bg-surface-sc px-2 py-1 font-mono text-[11px] text-ink transition-colors duration-[120ms] hover:bg-surface-sc-highest"
                      >
                        {font}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Extracted SVGs & Images */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-ink-muted">
                    SVGs &amp; Images ({extractedAssets.length})
                  </span>
                  {onDownloadAssetZip && extractedAssets.some((a) => a.kind === 'svg') && (
                    <button
                      type="button"
                      onClick={onDownloadAssetZip}
                      className="inline-flex h-6 items-center gap-1 rounded-[8px] bg-surface-sc px-2 text-[11px] font-medium text-ink transition-colors duration-[120ms] hover:bg-surface-sc-highest"
                    >
                      <Download className="h-3 w-3" strokeWidth={1.5} />
                      <span>ZIP</span>
                    </button>
                  )}
                </div>

                {extractedAssets.length === 0 ? (
                  <p className="text-[11px] text-ink-subtle">No extracted SVGs or images.</p>
                ) : (
                  <div className="max-h-52 overflow-y-auto rounded-[8px] bg-surface-sc">
                    {extractedAssets.map((asset, idx) => (
                      <div
                        key={`${asset.kind}-${asset.label}-${idx}`}
                        style={idx > 0 ? { borderTop: '1px solid var(--morph-hairline)' } : undefined}
                        className="group flex items-center gap-2 px-2.5 py-1.5 transition-colors duration-[120ms] hover:bg-surface-sc-highest"
                      >
                        <span
                          className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink"
                          title={asset.label}
                        >
                          {asset.label}
                        </span>
                        <div className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity duration-[120ms] group-hover:opacity-100 focus-within:opacity-100">
                          {asset.vreId && onLocateElement && (
                            <button
                              type="button"
                              onClick={() => onLocateElement(asset.vreId)}
                              aria-label={`Locate ${asset.label}`}
                              title="Locate on page"
                              className="flex h-6 w-6 items-center justify-center rounded-[6px] text-ink-muted hover:text-ink"
                            >
                              <LocateFixed className="h-3 w-3" strokeWidth={1.5} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              onCopyText(
                                asset.content,
                                asset.kind === 'svg'
                                  ? `Copied ${asset.label} SVG`
                                  : `Copied ${asset.label} URL`
                              )
                            }
                            aria-label={`Copy ${asset.label}`}
                            title={asset.kind === 'svg' ? 'Copy SVG' : 'Copy URL'}
                            className="flex h-6 w-6 items-center justify-center rounded-[6px] text-ink-muted hover:text-ink"
                          >
                            <Copy className="h-3 w-3" strokeWidth={1.5} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
