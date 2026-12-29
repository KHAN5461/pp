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
 * Compact right-aligned matte pill for user turns (#262932 dark / #E8EBF0 light).
 */
export const UserMessageRow: React.FC<UserMessageRowProps> = ({ children, rowRef }) => (
  <div
    ref={rowRef}
    className="ml-auto w-fit max-w-[88%] rounded-2xl rounded-tr-md bg-surface-sc-highest px-3 py-1.5 text-[13px] leading-snug text-ink"
  >
    {children}
  </div>
);

/**
 * Borderless calm layout for assistant turns placed directly on the panel base
 * (#141519 dark / #FFFFFF light) with vertical slot spacing (no nested card wrapper).
 */
export const AssistantMessageRow: React.FC<AssistantMessageRowProps> = ({
  children,
  className = '',
}) => (
  <div
    className={`morph-card-rise mr-auto w-full space-y-2.5 px-0.5 text-[13px] leading-relaxed text-ink ${className}`}
  >
    {children}
  </div>
);
