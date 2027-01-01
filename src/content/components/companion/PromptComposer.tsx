import React, { useEffect } from 'react';
import {
  ArrowUp,
  AtSign,
  Check,
  Loader2,
  Plus,
  ScanSearch,
  Sparkles,
  Square,
  Wand2,
  X,
} from 'lucide-react';
import type { FiberNodeInfo } from '../../../types/editor';
import type { MorphAgentSkill, SkillSuggestion } from '../../../core/ai/skillsStore';
import type {
  CompanionCommandDef,
  CompanionCommandId,
} from '../../../utils/companionMentions';
import { CompanionMentionMenu } from '../CompanionMentionMenu';
import { SkillsPopover } from './SkillsPopover';

interface PromptComposerProps {
  draft: string;
  placeholder: string;
  theme: 'dark' | 'light';
  textareaRef: React.RefObject<HTMLTextAreaElement>;
  fileInputRef: React.RefObject<HTMLInputElement>;
  selectedNode: FiberNodeInfo | null;
  pinnedCommand: CompanionCommandId | null;
  pendingImage: { dataUrl: string; fileName?: string } | null;
  mentionQuery: string | null;
  mentionItems: CompanionCommandDef[];
  mentionIndex: number;
  isBusy: boolean;
  savingDesignMd: boolean;
  canSaveDesignMd: boolean;
  onDraftChange: (value: string, cursor: number) => void;
  onSubmit: () => void;
  onStop?: () => void;
  onClearSelection?: () => void;
  onClearCommand: () => void;
  onClearImage: () => void;
  onImageFile: (file: File | null | undefined) => void;
  onBorrowStyleFromImage: () => void;
  onSaveImageAsDesignMd: () => void;
  onToggleMentionMenu: () => void;
  onCloseMentionMenu: () => void;
  onHoverMentionIndex: (idx: number) => void;
  onSelectMentionItem: (item: CompanionCommandDef) => void;
  allSkills?: MorphAgentSkill[];
  activeSkills?: MorphAgentSkill[];
  skillsPopoverOpen?: boolean;
  suggestedSkill?: SkillSuggestion | null;
  onToggleSkillsPopover?: () => void;
  onCloseSkillsPopover?: () => void;
  onToggleSkill?: (skillId: string) => void;
  onAddSkill?: (skill: MorphAgentSkill) => void;
  onDeleteSkill?: (skillId: string) => void;
  onAcceptSuggestion?: (skillId: string) => void;
  onDismissSuggestion?: (skillId: string) => void;
}

/**
 * Elevated Google Stitch composer:
 * rounded-[16px] solid recessed container (#1C1D22 / #F1F0EC, 12px 14px padding),
 * subtle 1px Cobalt focus-within ring, top context strip, auto-growing textarea,
 * bottom-left @ + Skills + Attach image, bottom-right 32x32 circular Send/Stop button.
 */
export const PromptComposer: React.FC<PromptComposerProps> = ({
  draft,
  placeholder,
  theme,
  textareaRef,
  fileInputRef,
  selectedNode,
  pinnedCommand,
  pendingImage,
  mentionQuery,
  mentionItems,
  mentionIndex,
  isBusy,
  savingDesignMd,
  canSaveDesignMd,
  onDraftChange,
  onSubmit,
  onStop,
  onClearSelection,
  onClearCommand,
  onClearImage,
  onImageFile,
  onBorrowStyleFromImage,
  onSaveImageAsDesignMd,
  onToggleMentionMenu,
  onCloseMentionMenu,
  onHoverMentionIndex,
  onSelectMentionItem,
  allSkills = [],
  activeSkills = [],
  skillsPopoverOpen = false,
  suggestedSkill = null,
  onToggleSkillsPopover,
  onCloseSkillsPopover,
  onToggleSkill,
  onAddSkill,
  onDeleteSkill,
  onAcceptSuggestion,
  onDismissSuggestion,
}) => {
  const hasTopStrip = Boolean(
    selectedNode || pinnedCommand || pendingImage || activeSkills.length > 0 || suggestedSkill
  );
  const canSend = Boolean(draft.trim() || pendingImage || pinnedCommand);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = '38px';
    if (draft) {
      el.style.height = `${Math.min(120, Math.max(38, el.scrollHeight))}px`;
    }
  }, [draft, textareaRef]);

  return (
    <div
      className="morph-composer-pill relative flex shrink-0 flex-col gap-2 rounded-[16px] bg-surface-sc-high px-[14px] py-[12px]"
      style={{ border: '1px solid var(--morph-hairline)' }}
    >
      {mentionQuery !== null && (
        <CompanionMentionMenu
          items={mentionItems}
          activeIndex={Math.min(mentionIndex, Math.max(0, mentionItems.length - 1))}
          theme={theme}
          onHoverIndex={onHoverMentionIndex}
          onSelect={onSelectMentionItem}
        />
      )}

      {/* Top context strip: <Component /> + Whole page OR pasted image actions */}
      {hasTopStrip && (
        <div className="space-y-2">
          {(selectedNode || pinnedCommand || activeSkills.length > 0 || suggestedSkill) && !pendingImage && (
            <div className="flex min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {selectedNode && (
                <>
                  <span
                    className="inline-flex shrink-0 items-center gap-1 rounded-[8px] bg-surface-sc px-2 py-0.5 font-mono text-[11px] font-medium text-ink"
                    style={{ border: '1px solid var(--morph-hairline)' }}
                  >
                    <ScanSearch className="h-3.5 w-3.5 shrink-0 text-[var(--morph-primary-fg)]" strokeWidth={1.75} />
                    <span className="max-w-[144px] truncate">
                      &lt;{selectedNode.componentName} /&gt;
                    </span>
                  </span>
                  {onClearSelection && (
                    <button
                      type="button"
                      onClick={onClearSelection}
                      aria-label="Switch scope to whole page"
                      className="morph-press inline-flex shrink-0 items-center rounded-[8px] px-2 py-0.5 text-[11px] font-medium text-ink-muted transition-colors duration-[120ms] hover:bg-surface-sc hover:text-ink"
                    >
                      Whole page
                    </button>
                  )}
                </>
              )}
              {pinnedCommand && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-[8px] bg-[#2563EB]/12 px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--morph-pill-active-fg)]">
                  @{pinnedCommand}
                  <button
                    type="button"
                    aria-label={`Remove @${pinnedCommand} command`}
                    onClick={onClearCommand}
                    className="hover:opacity-75"
                  >
                    <X className="h-3 w-3" strokeWidth={1.75} />
                  </button>
                </span>
              )}
              {activeSkills.map((skill) => (
                <span
                  key={skill.id}
                  className="inline-flex shrink-0 items-center gap-1 rounded-[8px] bg-[#2563EB]/12 px-2 py-0.5 text-[11px] font-medium text-[var(--morph-pill-active-fg)]"
                  title={`${skill.name} (${skill.scope})`}
                >
                  <Wand2 className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                  <span className="max-w-[120px] truncate">{skill.name}</span>
                  {onToggleSkill && (
                    <button
                      type="button"
                      aria-label={`Remove ${skill.name} skill`}
                      onClick={() => onToggleSkill(skill.id)}
                      className="hover:opacity-75"
                    >
                      <X className="h-3 w-3" strokeWidth={1.75} />
                    </button>
                  )}
                </span>
              ))}
              {suggestedSkill && onAcceptSuggestion && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-[8px] border border-dashed border-[var(--morph-hairline)] bg-surface-sc px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                  <button
                    type="button"
                    onClick={() => onAcceptSuggestion(suggestedSkill.skill.id)}
                    title={`Activate ${suggestedSkill.skill.name} (${suggestedSkill.reason})`}
                    className="inline-flex items-center gap-1 hover:text-ink"
                  >
                    <Sparkles className="h-3 w-3 shrink-0 text-[var(--morph-primary-fg)]" strokeWidth={1.75} />
                    <span className="max-w-[130px] truncate">Try {suggestedSkill.skill.name}</span>
                  </button>
                  {onDismissSuggestion && (
                    <button
                      type="button"
                      aria-label={`Dismiss ${suggestedSkill.skill.name} suggestion`}
                      onClick={() => onDismissSuggestion(suggestedSkill.skill.id)}
                      className="hover:text-ink"
                    >
                      <X className="h-3 w-3" strokeWidth={1.75} />
                    </button>
                  )}
                </span>
              )}
            </div>
          )}

          {pendingImage && (
            <div
              className="space-y-2 rounded-[12px] bg-surface-sc p-2"
              style={{ border: '1px solid var(--morph-hairline)' }}
            >
              <div className="flex items-center gap-2">
                <img
                  src={pendingImage.dataUrl}
                  alt={pendingImage.fileName || 'Reference screenshot'}
                  className="h-9 w-12 shrink-0 rounded-[8px] object-cover"
                  style={{ border: '1px solid var(--morph-hairline)' }}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-medium text-ink">
                    {pendingImage.fileName || 'Reference screenshot'}
                  </p>
                  <p className="text-[11px] leading-snug text-ink-subtle">
                    Match layout geometry, spacing &amp; contrast — keep real copy.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Remove pasted image"
                  onClick={onClearImage}
                  className="morph-press flex h-6 w-6 shrink-0 items-center justify-center rounded-[8px] text-ink-subtle hover:bg-surface-sc-high hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={isBusy || savingDesignMd}
                  onClick={onBorrowStyleFromImage}
                  className="morph-press inline-flex h-6 items-center gap-1 rounded-[8px] bg-[#2563EB] px-2 text-[11px] font-medium text-white hover:opacity-90 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  <span>Match This Vibe</span>
                </button>
                {canSaveDesignMd && (
                  <button
                    type="button"
                    disabled={savingDesignMd}
                    onClick={onSaveImageAsDesignMd}
                    className="morph-press inline-flex h-6 items-center gap-1 rounded-[8px] bg-surface-sc-high px-2 text-[11px] font-medium text-ink hover:bg-surface-sc-highest disabled:opacity-50"
                  >
                    {savingDesignMd ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
                    ) : (
                      <Check className="h-3.5 w-3.5 text-[var(--morph-emerald-fg)]" strokeWidth={1.75} />
                    )}
                    <span>Save as DESIGN.md</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <textarea
        ref={textareaRef}
        rows={1}
        value={draft}
        onChange={(e) =>
          onDraftChange(e.target.value, e.target.selectionStart ?? e.target.value.length)
        }
        onPaste={(e) => {
          const items = e.clipboardData?.items;
          if (!items) return;
          for (const item of Array.from(items)) {
            if (item.type.startsWith('image/')) {
              e.preventDefault();
              onImageFile(item.getAsFile());
              return;
            }
          }
        }}
        onKeyDown={(e) => {
          if (mentionQuery !== null && mentionItems.length > 0) {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              onHoverMentionIndex((mentionIndex + 1) % mentionItems.length);
              return;
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              onHoverMentionIndex((mentionIndex - 1 + mentionItems.length) % mentionItems.length);
              return;
            }
            if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault();
              onSelectMentionItem(mentionItems[mentionIndex] ?? mentionItems[0]);
              return;
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              onCloseMentionMenu();
              return;
            }
          }
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            onSubmit();
          }
        }}
        placeholder={placeholder}
        className="morph-composer-textarea h-[38px] max-h-[120px] min-h-[38px] w-full resize-none overflow-y-auto bg-transparent text-[13px] leading-[1.45] text-ink outline-none placeholder:text-ink-subtle"
      />

      <div className="flex h-8 shrink-0 items-center justify-between gap-2">
        <div className="relative flex items-center gap-1">
          {skillsPopoverOpen && onCloseSkillsPopover && onToggleSkill && onAddSkill && onDeleteSkill && (
            <SkillsPopover
              theme={theme}
              allSkills={allSkills}
              activeSkillIds={activeSkills.map((s) => s.id)}
              onToggleSkill={onToggleSkill}
              onAddSkill={onAddSkill}
              onDeleteSkill={onDeleteSkill}
              onClose={onCloseSkillsPopover}
            />
          )}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Attach reference screenshot"
            title="Attach image"
            className="morph-press flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition-colors duration-[120ms] hover:bg-surface-sc-highest hover:text-ink"
          >
            <Plus className="h-4 w-4" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={onToggleMentionMenu}
            aria-label="Open @ command menu"
            title="Commands (@review, @diff)"
            className={`morph-press flex h-8 w-8 items-center justify-center rounded-full transition-colors duration-[120ms] ${
              mentionQuery !== null
                ? 'bg-[#2563EB]/15 text-[var(--morph-pill-active-fg)]'
                : 'text-ink-muted hover:bg-surface-sc-highest hover:text-ink'
            }`}
          >
            <AtSign className="h-4 w-4" strokeWidth={1.75} />
          </button>
          {onToggleSkillsPopover && (
            <button
              type="button"
              onClick={onToggleSkillsPopover}
              aria-expanded={skillsPopoverOpen}
              aria-label="Open Agent Skills menu"
              title="Agent Skills"
              className={`morph-press inline-flex h-8 items-center gap-1 rounded-full px-2 text-[11px] font-medium transition-colors duration-[120ms] ${
                skillsPopoverOpen || activeSkills.length > 0
                  ? 'bg-[#2563EB]/15 text-[var(--morph-pill-active-fg)]'
                  : 'text-ink-muted hover:bg-surface-sc-highest hover:text-ink'
              }`}
            >
              <Wand2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>Skills</span>
              {activeSkills.length > 0 && (
                <span className="font-mono text-[11px] tabular-nums">{activeSkills.length}</span>
              )}
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={isBusy && onStop ? onStop : onSubmit}
          disabled={!isBusy && !canSend}
          aria-label={isBusy ? 'Stop generating' : 'Send design intent'}
          title={isBusy ? 'Stop' : 'Send'}
          className={`morph-press flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white transition-colors duration-[120ms] disabled:opacity-35 ${
            isBusy ? 'bg-surface-sc-highest text-ink' : 'bg-[#2563EB] hover:opacity-90'
          }`}
        >
          {isBusy ? (
            <Square className="h-3 w-3 fill-current" strokeWidth={1.75} />
          ) : (
            <ArrowUp className="h-4 w-4" strokeWidth={1.75} />
          )}
        </button>
      </div>
    </div>
  );
};
