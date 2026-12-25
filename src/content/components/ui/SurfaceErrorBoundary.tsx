import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface SurfaceErrorBoundaryProps {
  name: string;
  onReset?: () => void;
  children: React.ReactNode;
}

interface SurfaceErrorBoundaryState {
  error: Error | null;
  resetKey: number;
}

/**
 * Lightweight per-surface Error Boundary so a single panel failure never crashes
 * Morph Studio. Displays a calm matte M3 fallback card with Retry + Reset Panel.
 */
export class SurfaceErrorBoundary extends React.Component<
  SurfaceErrorBoundaryProps,
  SurfaceErrorBoundaryState
> {
  constructor(props: SurfaceErrorBoundaryProps) {
    super(props);
    this.state = { error: null, resetKey: 0 };
  }

  static getDerivedStateFromError(error: Error): Partial<SurfaceErrorBoundaryState> {
    return { error };
  }

  private handleRetry = () => {
    this.setState((s) => ({ error: null, resetKey: s.resetKey + 1 }));
  };

  private handleReset = () => {
    this.setState((s) => ({ error: null, resetKey: s.resetKey + 1 }));
    this.props.onReset?.();
  };

  render() {
    if (this.state.error) {
      return (
        <div
          data-morph-ignore="true"
          role="alert"
          className="morph-surface morph-glass morph-enter pointer-events-auto flex max-w-[300px] flex-col gap-2.5 rounded-2xl p-3.5 text-ink"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" strokeWidth={1.75} />
            <div className="min-w-0">
              <p className="text-[12px] font-semibold text-ink">
                {this.props.name} hit an unexpected error
              </p>
              <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                {this.state.error.message || 'Please retry or reset this panel.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={this.handleRetry}
              className="morph-press inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-[11px] font-semibold text-white hover:bg-primary-hover"
            >
              <RotateCcw className="h-3 w-3" />
              Retry
            </button>
            {this.props.onReset && (
              <button
                type="button"
                onClick={this.handleReset}
                className="morph-press rounded-full bg-surface-sc-high px-3 py-1 text-[11px] font-medium text-ink hover:bg-surface-sc-highest"
              >
                Reset Panel
              </button>
            )}
          </div>
        </div>
      );
    }

    return <React.Fragment key={this.state.resetKey}>{this.props.children}</React.Fragment>;
  }
}
