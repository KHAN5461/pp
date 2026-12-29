import React from 'react';

interface UserMessageRowProps {
  children: React.ReactNode;
  rowRef?: React.Ref<HTMLDivElement>;
}

interface AssistantMessageRowProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Right-aligned soft-fill prompt pill for user turns (solid #1C1D22 dark / #F1F0EC light).
 */
export const UserMessageRow: React.FC<UserMessageRowProps> = ({ children, rowRef }) => (
  <div
    ref={rowRef}
    className="ml-auto w-fit max-w-[88%] rounded-[16px] bg-surface-sc-high px-[14px] py-[10px] text-[13px] leading-[1.45] text-ink"
    style={{ border: '1px solid var(--morph-hairline)' }}
  >
    {children}
  </div>
);

/**
 * Borderless calm editorial prose container placed directly on the lite frosted sheet.
 */
export const AssistantMessageRow: React.FC<AssistantMessageRowProps> = ({
  children,
  className = '',
}) => (
  <div
    className={`morph-card-rise mr-auto w-full space-y-2.5 text-[13px] leading-[1.55] text-ink ${className}`}
  >
    {children}
  </div>
);
