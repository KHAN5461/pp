import React from 'react';
import type { MorphIcon } from '../../icons';

export interface MorphEmptyStateProps {
  icon: MorphIcon;
  title: string;
  description?: string;
  tone?: 'neutral' | 'success' | 'warning' | 'primary';
  compact?: boolean;
  action?: {
    label: string;
    icon?: MorphIcon;
    onClick: () => void;
    variant?: 'primary' | 'tonal';
  };
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
  children?: React.ReactNode;
}

const TONE_ICON_STYLES: Record<NonNullable<MorphEmptyStateProps['tone']>, string> = {
  neutral: 'bg-surface-sc-high text-ink-muted ring-1 ring-outline-variant/60',
  success: 'bg-emerald-500/12 text-emerald-400 ring-1 ring-emerald-500/25',
  warning: 'bg-amber-500/12 text-amber-400 ring-1 ring-amber-500/25',
  primary: 'bg-primary-container/60 text-primary-on-container ring-1 ring-primary/25',
};

/**
 * Shared Stitch / Material 3 tonal empty state component.
 * Gives every empty view a calm icon anchor, crisp copy, and optional action.
 */
export const MorphEmptyState: React.FC<MorphEmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  tone = 'neutral',
  compact = false,
  action,
  secondaryAction,
  children,
}) => {
  const ActionIcon = action?.icon;

  return (
    <div
      className={`flex flex-col items-center justify-center rounded-2xl bg-surface-sc-low text-center ${
        compact ? 'gap-2 px-4 py-5' : 'gap-2.5 px-5 py-7'
      }`}
    >
      <div
        className={`flex shrink-0 items-center justify-center rounded-2xl ${
          compact ? 'h-9 w-9' : 'h-11 w-11'
        } ${TONE_ICON_STYLES[tone]}`}
      >
        <Icon className={compact ? 'h-4 w-4' : 'h-5 w-5'} />
      </div>

      <div className="max-w-[260px] space-y-1">
        <p className={`${compact ? 'text-[11.5px]' : 'text-[12.5px]'} font-semibold tracking-[-0.01em] text-ink`}>
          {title}
        </p>
        {description && (
          <p className={`${compact ? 'text-[10.5px]' : 'text-[11px]'} leading-relaxed text-ink-muted`}>
            {description}
          </p>
        )}
      </div>

      {children}

      {(action || secondaryAction) && (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
          {action && (
            <button
              type="button"
              onClick={action.onClick}
              className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                action.variant === 'tonal'
                  ? 'bg-surface-sc-high text-ink hover:bg-surface-sc-highest'
                  : 'bg-primary text-white hover:bg-primary-hover'
              }`}
            >
              {ActionIcon && <ActionIcon className="h-3.5 w-3.5 shrink-0" />}
              <span>{action.label}</span>
            </button>
          )}
          {secondaryAction && (
            <button
              type="button"
              onClick={secondaryAction.onClick}
              className="rounded-full px-2.5 py-1 text-[11px] font-medium text-ink-muted transition-colors hover:bg-surface-sc-high hover:text-ink"
            >
              {secondaryAction.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
