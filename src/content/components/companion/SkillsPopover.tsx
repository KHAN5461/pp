import React, { useRef, useState } from 'react';
import { ArrowLeft, Check, Plus, Trash2, Upload, Wand2, X } from 'lucide-react';
import {
  MAX_ACTIVE_SKILLS,
  parseMorphSkillMarkdown,
  type MorphAgentSkill,
  type MorphSkillScope,
} from '../../../core/ai/skillsStore';

interface SkillsPopoverProps {
  theme: 'dark' | 'light';
  allSkills: MorphAgentSkill[];
  activeSkillIds: string[];
  onToggleSkill: (skillId: string) => void;
  onAddSkill: (skill: MorphAgentSkill) => void;
  onDeleteSkill: (skillId: string) => void;
  onClose: () => void;
}

const SCOPE_LABELS: Record<MorphSkillScope, string> = {
  structure: 'Structure',
  style: 'Style',
  audit: 'Audit',
};

export const SkillsPopover: React.FC<SkillsPopoverProps> = ({
  theme,
  allSkills,
  activeSkillIds,
  onToggleSkill,
  onAddSkill,
  onDeleteSkill,
  onClose,
}) => {
  const [adding, setAdding] = useState(false);
  const [rawText, setRawText] = useState('');
  const [customName, setCustomName] = useState('');
  const [customScope, setCustomScope] = useState<MorphSkillScope>('style');
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const activeSet = new Set(activeSkillIds);

  const handleSaveRaw = () => {
    setError(null);
    const parsed = parseMorphSkillMarkdown(rawText, {
      name: customName.trim() || undefined,
      scope: customScope,
      source: 'custom',
    });
    if (!parsed) {
      setError('Paste Markdown rules or plain English instructions first.');
      return;
    }
    onAddSkill(parsed);
    setRawText('');
    setCustomName('');
    setAdding(false);
  };

  const handleFileUpload = (file: File | null | undefined) => {
    if (!file) return;
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const fallbackName = file.name.replace(/\.(morph-skill\.)?md$/i, '').replace(/[-_]+/g, ' ').trim();
      const parsed = parseMorphSkillMarkdown(content, {
        name: fallbackName || undefined,
        scope: customScope,
        source: 'custom',
      });
      if (!parsed) {
        setError('Could not find valid skill instructions in that file.');
        return;
      }
      onAddSkill(parsed);
      setAdding(false);
    };
    reader.onerror = () => setError('Could not read the selected file.');
    reader.readAsText(file);
  };

  return (
    <div
      role="dialog"
      aria-label="Agent Skills"
      data-theme={theme}
      className="morph-glass morph-popover-enter absolute bottom-full left-0 z-40 mb-2 w-[312px] max-w-[calc(100vw-32px)] overflow-hidden rounded-[14px] text-ink shadow-xl"
      style={{ border: '1px solid var(--morph-hairline)' }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between gap-2 px-3 py-2"
        style={{ borderBottom: '1px solid var(--morph-hairline)' }}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <Wand2 className="h-3.5 w-3.5 shrink-0 text-[var(--morph-primary-fg)]" strokeWidth={1.75} />
          <span className="text-[12px] font-semibold tracking-[-0.01em] text-ink">
            Agent Skills
          </span>
          <span className="font-mono text-[11px] text-ink-subtle tabular-nums">
            {activeSkillIds.length}/{MAX_ACTIVE_SKILLS}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setAdding((v) => !v);
              setError(null);
            }}
            className="morph-press inline-flex h-6 items-center gap-1 rounded-[7px] bg-surface-sc-high px-2 text-[11px] font-medium text-ink hover:bg-surface-sc-highest"
          >
            {adding ? (
              <>
                <ArrowLeft className="h-3 w-3" strokeWidth={1.75} />
                <span>Back</span>
              </>
            ) : (
              <>
                <Plus className="h-3 w-3" strokeWidth={1.75} />
                <span>Add</span>
              </>
            )}
          </button>
          <button
            type="button"
            aria-label="Close Skills menu"
            onClick={onClose}
            className="morph-press flex h-6 w-6 items-center justify-center rounded-[7px] text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {adding ? (
        <div className="space-y-2 p-3">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="Skill name (optional)"
              aria-label="Skill name"
              className="h-7 min-w-0 flex-1 rounded-[8px] bg-surface-input px-2 text-[11px] text-ink outline-none placeholder:text-ink-subtle"
              style={{ border: '1px solid var(--morph-hairline)' }}
            />
            <select
              value={customScope}
              onChange={(e) => setCustomScope(e.target.value as MorphSkillScope)}
              aria-label="Skill scope"
              className="h-7 rounded-[8px] bg-surface-input px-2 text-[11px] text-ink outline-none"
              style={{ border: '1px solid var(--morph-hairline)' }}
            >
              <option value="style">Style</option>
              <option value="structure">Structure</option>
              <option value="audit">Audit</option>
            </select>
          </div>
          <textarea
            rows={4}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="Paste SKILL.md / .morph-skill.md frontmatter or plain English rules..."
            aria-label="Skill markdown or instructions"
            className="w-full resize-none rounded-[8px] bg-surface-input p-2 font-mono text-[11px] leading-relaxed text-ink outline-none placeholder:text-ink-subtle"
            style={{ border: '1px solid var(--morph-hairline)' }}
          />
          {error && (
            <p className="text-[11px] text-[var(--morph-warning-fg)]">{error}</p>
          )}
          <div className="flex items-center justify-between gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".md,.txt,.cursorrules"
              className="hidden"
              onChange={(e) => {
                handleFileUpload(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="morph-press inline-flex h-7 items-center gap-1 rounded-[8px] bg-surface-sc-high px-2 text-[11px] font-medium text-ink hover:bg-surface-sc-highest"
            >
              <Upload className="h-3 w-3" strokeWidth={1.75} />
              <span>Upload .md</span>
            </button>
            <button
              type="button"
              onClick={handleSaveRaw}
              className="morph-press inline-flex h-7 items-center gap-1 rounded-[8px] bg-[#2563EB] px-2.5 text-[11px] font-medium text-white hover:bg-[#1D4ED8]"
            >
              <Check className="h-3 w-3" strokeWidth={2} />
              <span>Save &amp; Enable</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="max-h-64 overflow-y-auto py-1">
          {allSkills.map((skill) => {
            const active = activeSet.has(skill.id);
            return (
              <div
                key={skill.id}
                className={`group flex items-start gap-2 px-3 py-2 transition-colors duration-[120ms] ${
                  active ? 'bg-[#2563EB]/10' : 'hover:bg-surface-sc-high'
                }`}
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={active}
                  onClick={() => onToggleSkill(skill.id)}
                  className="flex min-w-0 flex-1 items-start gap-2 text-left"
                >
                  <span
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] transition-colors ${
                      active
                        ? 'bg-[#2563EB] text-white'
                        : 'border border-[var(--morph-hairline)] bg-surface-input'
                    }`}
                  >
                    {active && <Check className="h-2.5 w-2.5" strokeWidth={2.5} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-[12px] font-medium text-ink">
                        {skill.name}
                      </span>
                      <span className="shrink-0 rounded-[5px] bg-surface-sc-high px-1.5 py-0.5 text-[11px] leading-none text-ink-muted">
                        {SCOPE_LABELS[skill.scope]}
                      </span>
                    </span>
                    <span className="mt-0.5 line-clamp-1 block text-[11px] text-ink-muted">
                      {skill.description}
                    </span>
                  </span>
                </button>
                {!skill.builtIn && (
                  <button
                    type="button"
                    aria-label={`Delete ${skill.name}`}
                    onClick={() => onDeleteSkill(skill.id)}
                    className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-ink-subtle opacity-0 transition-opacity hover:bg-figma-red/15 hover:text-[var(--morph-danger-fg)] group-hover:opacity-100 focus-visible:opacity-100"
                  >
                    <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                  </button>
                )}
              </div>
            );
          })}
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="mt-1 flex h-8 w-full items-center gap-1.5 px-3 text-left text-[11px] font-medium text-[var(--morph-pill-active-fg)] transition-colors hover:bg-surface-sc-high"
            style={{ borderTop: '1px solid var(--morph-hairline)' }}
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>+ Add / Import Skill</span>
          </button>
        </div>
      )}
    </div>
  );
};
