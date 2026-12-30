import React, { useState } from 'react';
import { ExternalLink, KeyRound, X } from 'lucide-react';
import { saveMorphSettings } from '../../../utils/settingsStore';

interface QuickGeminiKeySetupProps {
  compact?: boolean;
  onSavedAndRun: (apiKey: string) => void;
  onDismiss?: () => void;
}

/**
 * Compact 1-field inline Gemini API key setup card rendered in place when
 * a user triggers Morph AI without a configured key.
 */
export const QuickGeminiKeySetup: React.FC<QuickGeminiKeySetupProps> = ({
  compact = false,
  onSavedAndRun,
  onDismiss,
}) => {
  const [keyDraft, setKeyDraft] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const trimmed = keyDraft.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      await saveMorphSettings({
        aiProvider: 'gemini',
        aiApiKey: trimmed,
      });
    } catch {
      // Keep running with in-memory key even if storage is unavailable
    } finally {
      setSaving(false);
    }
    onSavedAndRun(trimmed);
  };

  return (
    <form
      onSubmit={(e) => {
        void handleSubmit(e);
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      data-morph-quick-gemini-setup="true"
      className={`morph-glass flex flex-col gap-2 rounded-[14px] text-ink ring-1 ring-[#2563EB]/45 ${
        compact ? 'p-2' : 'p-3'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold text-ink">
          <KeyRound className="h-3.5 w-3.5 shrink-0 text-[var(--morph-primary-fg)]" strokeWidth={1.75} />
          <span className="truncate">Connect Gemini to run Morph AI</span>
        </span>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Cancel API key setup"
            className="morph-press inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface-hover hover:text-ink"
          >
            <X className="h-3 w-3" strokeWidth={1.75} />
          </button>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <input
          type="password"
          value={keyDraft}
          onChange={(e) => setKeyDraft(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
          placeholder="Paste free Gemini API key"
          aria-label="Paste free Gemini API key"
          autoComplete="off"
          autoFocus
          className="h-7 min-w-0 flex-1 rounded-[9px] bg-surface-sc-high px-2.5 font-mono text-[11px] text-ink placeholder:text-ink-subtle outline-none focus-visible:ring-1 focus-visible:ring-[#2563EB]"
        />
        <button
          type="submit"
          disabled={!keyDraft.trim() || saving}
          className="morph-press inline-flex h-7 shrink-0 items-center justify-center rounded-[9px] bg-[#2563EB] px-2.5 text-[11px] font-semibold whitespace-nowrap text-white hover:opacity-90 disabled:opacity-40"
        >
          {saving ? 'Saving…' : 'Save & Run'}
        </button>
      </div>

      <a
        href="https://aistudio.google.com/apikey"
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex w-fit items-center gap-1 text-[11px] font-medium text-[var(--morph-primary-fg)] hover:underline"
      >
        <span>Get free key in AI Studio</span>
        <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
      </a>
    </form>
  );
};
