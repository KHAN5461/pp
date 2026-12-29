import React, { useEffect } from 'react';
import {
  AtSign,
  Check,
  Image as ImageIcon,
  Loader2,
  ScanSearch,
  Send,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import type { FiberNodeInfo } from '../../../types/editor';
import type { MorphAiProvider } from '../../../utils/settingsStore';
import type { GeminiModelTier } from '../../../utils/aiClient';
import type {
  CompanionCommandDef,
  CompanionCommandId,
} from '../../../utils/companionMentions';
import { CompanionMentionMenu } from '../CompanionMentionMenu';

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
  aiProvider: MorphAiProvider;
  geminiTier: GeminiModelTier;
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
  onChangeGeminiTier: (tier: GeminiModelTier) => void;
}

/**
 * Lean @beui/prompt-input primitive.
 * Fixed-height base with auto-growing textarea (max-h-[120px]), top attachment strip
 * for selected <Component /> chip or pasted screenshot ("Borrow Style" / "Save as DESIGN.md"),
 * bottom-left @ trigger + image attach + Fast/Deep tier toggle (Gemini only),
 * bottom-right Send / Stop button. Omits voice/mic button.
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
  aiProvider,
  geminiTier,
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
  onChangeGeminiTier,
}) => {
  const hasContextStrip = Boolean(selectedNode || pinnedCommand || pendingImage);
  const canSend = Boolean(draft.trim() || pendingImage || pinnedCommand);

  // Auto-grow textarea up to max-h-[120px] while preserving a fixed 40px floor
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = '40px';
    if (draft) {
      el.style.height = `${Math.min(120, Math.max(40, el.scrollHeight))}px`;
    }
  }, [draft, textareaRef]);

  return (
    <div
      className="morph-composer-pill relative flex shrink-0 flex-col gap-2 rounded-[16px] bg-surface-sc-high p-3"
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

      {hasContextStrip && (
        <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {selectedNode && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-[8px] bg-surface-sc px-2 py-0.5 font-mono text-[11px] font-medium text-ink">
              <ScanSearch className="h-3 w-3 shrink-0 text-[#2563EB]" strokeWidth={1.5} />
              <span className="max-w-[136px] truncate">&lt;{selectedNode.componentName} /&gt;</span>
              {onClearSelection && (
                <button
                  type="button"
                  onClick={onClearSelection}
                  aria-label="Detach selected component"
                  className="text-ink-subtle hover:text-ink"
                >
                  <X className="h-3 w-3" strokeWidth={1.5} />
                </button>
              )}
            </span>
          )}
          {pinnedCommand && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-[8px] bg-[#2563EB]/15 px-2 py-0.5 font-mono text-[11px] font-medium text-[#2563EB]">
              @{pinnedCommand}
              <button
                type="button"
                aria-label={`Remove @${pinnedCommand} command`}
                onClick={onClearCommand}
                className="hover:opacity-75"
              >
                <X className="h-3 w-3" strokeWidth={1.5} />
              </button>
            </span>
          )}
          {pendingImage && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-[8px] bg-surface-sc px-2 py-0.5 text-[11px] font-medium text-ink">
              <ImageIcon className="h-3 w-3 shrink-0 text-[#2563EB]" strokeWidth={1.5} />
              <span className="max-w-[96px] truncate">{pendingImage.fileName || 'screenshot'}</span>
              <button
                type="button"
                aria-label="Remove pasted image"
                onClick={onClearImage}
                className="text-ink-subtle hover:text-ink"
              >
                <X className="h-3 w-3" strokeWidth={1.5} />
              </button>
            </span>
          )}
        </div>
      )}

      {pendingImage && (
        <div className="space-y-1.5 rounded-[12px] bg-surface-sc p-2">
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
                Borrow style only — layout stays intact.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={isBusy || savingDesignMd}
              onClick={onBorrowStyleFromImage}
              className="morph-press inline-flex h-6 items-center gap-1 rounded-[8px] bg-[#2563EB] px-2 text-[11px] font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              <Sparkles className="h-3 w-3" strokeWidth={1.5} />
              <span>Borrow Style</span>
            </button>
            {canSaveDesignMd && (
              <button
                type="button"
                disabled={savingDesignMd}
                onClick={onSaveImageAsDesignMd}
                className="morph-press inline-flex h-6 items-center gap-1 rounded-[8px] bg-surface-sc-high px-2 text-[11px] font-medium text-ink hover:bg-surface-sc-highest disabled:opacity-50"
              >
                {savingDesignMd ? (
                  <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.5} />
                ) : (
                  <Check className="h-3 w-3 text-[#10B981]" strokeWidth={2} />
                )}
                <span>Save as DESIGN.md</span>
              </button>
            )}
          </div>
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
        className="morph-composer-textarea h-[40px] max-h-[120px] min-h-[40px] w-full resize-none overflow-y-auto bg-transparent text-[12px] leading-snug text-ink outline-none placeholder:text-ink-subtle"
      />

      <div className="flex h-8 shrink-0 items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleMentionMenu}
            aria-label="Open @ command menu"
            title="Commands (@review, @diff, @issue)"
            className={`morph-press flex h-8 w-8 items-center justify-center rounded-[12px] ${
              mentionQuery !== null
                ? 'bg-[#2563EB]/15 text-[#2563EB]'
                : 'text-ink-muted hover:bg-surface-sc-highest hover:text-ink'
            }`}
          >
            <AtSign className="h-4 w-4" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Attach reference screenshot"
            title="Attach image"
            className="morph-press flex h-8 w-8 items-center justify-center rounded-[12px] text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
          >
            <ImageIcon className="h-4 w-4" strokeWidth={1.5} />
          </button>

          {aiProvider === 'gemini' ? (
            <div
              role="group"
              aria-label="Gemini model tier"
              className="ml-1 inline-flex items-center rounded-[12px] bg-surface-sc p-0.5"
            >
              <button
                type="button"
                aria-pressed={geminiTier === 'fast'}
                onClick={() => onChangeGeminiTier('fast')}
                title="Fast · gemini-2.5-flash"
                className={`morph-press rounded-[8px] px-2 py-0.5 text-[11px] font-medium ${
                  geminiTier === 'fast'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                Fast
              </button>
              <button
                type="button"
                aria-pressed={geminiTier === 'deep'}
                onClick={() => onChangeGeminiTier('deep')}
                title="Deep · gemini-2.5-pro"
                className={`morph-press rounded-[8px] px-2 py-0.5 text-[11px] font-medium ${
                  geminiTier === 'deep'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                Deep
              </button>
            </div>
          ) : aiProvider !== 'none' ? (
            <span className="ml-1 rounded-[8px] bg-surface-sc px-2 py-0.5 font-mono text-[11px] font-medium uppercase text-ink-muted">
              {aiProvider === 'anthropic' ? 'claude' : aiProvider}
            </span>
          ) : null}
        </div>

        <button
          type="button"
          onClick={isBusy && onStop ? onStop : onSubmit}
          disabled={!isBusy && !canSend}
          aria-label={isBusy ? 'Stop generating' : 'Send design intent'}
          title={isBusy ? 'Stop' : 'Send'}
          className={`morph-press flex h-8 w-8 shrink-0 items-center justify-center rounded-[12px] text-white disabled:opacity-35 ${
            isBusy ? 'bg-surface-sc-highest text-ink' : 'bg-[#2563EB] hover:opacity-90'
          }`}
        >
          {isBusy ? (
            <Square className="h-3.5 w-3.5 fill-current" strokeWidth={1.5} />
          ) : (
            <Send className="h-4 w-4" strokeWidth={1.5} />
          )}
        </button>
      </div>
    </div>
  );
};
