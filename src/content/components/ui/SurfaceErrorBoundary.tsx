import React from 'react';
import { AlertTriangle, Check, Copy, RotateCcw } from 'lucide-react';

interface SurfaceErrorBoundaryProps {
  name: string;
  onReset?: () => void;
  children: React.ReactNode;
}

interface SurfaceErrorBoundaryState {
  error: Error | null;
  resetKey: number;
  copied: boolean;
}

/**
 * Lightweight per-surface Error Boundary so a single panel failure never crashes
 * Morph Studio. Displays a calm matte M3 fallback card with Retry, Copy summary,
 * and Reset Panel actions.
 */
export class SurfaceErrorBoundary extends React.Component<
  SurfaceErrorBoundaryProps,
  SurfaceErrorBoundaryState
> {
  private copiedTimer: number | null = null;

  constructor(props: SurfaceErrorBoundaryProps) {
    super(props);
    this.state = { error: null, resetKey: 0, copied: false };
  }

  componentWillUnmount(): void {
    if (this.copiedTimer !== null) {
      window.clearTimeout(this.copiedTimer);
      this.copiedTimer = null;
    }
  }

  static getDerivedStateFromError(error: Error): Partial<SurfaceErrorBoundaryState> {
    return { error, copied: false };
  }

  private handleRetry = () => {
    this.setState((s) => ({ error: null, resetKey: s.resetKey + 1, copied: false }));
  };

  private handleReset = () => {
    this.setState((s) => ({ error: null, resetKey: s.resetKey + 1, copied: false }));
    this.props.onReset?.();
  };

  private handleCopySummary = () => {
    const err = this.state.error;
    if (!err) return;
    const summary = [
      `Surface: ${this.props.name}`,
      `Message: ${err.message || err.name}`,
      err.stack ? `Stack:\n${err.stack.split('\n').slice(0, 6).join('\n')}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    try {
      void navigator.clipboard?.writeText(summary);
      this.setState({ copied: true });
      if (this.copiedTimer !== null) window.clearTimeout(this.copiedTimer);
      this.copiedTimer = window.setTimeout(() => {
        this.copiedTimer = null;
        this.setState({ copied: false });
      }, 1600);
    } catch {
      this.setState({ copied: false });
    }
  };

  render() {
    if (this.state.error) {
      return (
        <div
          data-morph-ignore="true"
          role="alert"
          className="morph-surface morph-glass morph-enter pointer-events-auto flex max-w-[320px] flex-col gap-2.5 rounded-2xl p-3.5 text-ink"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" strokeWidth={1.75} />
            <div className="min-w-0">
              <p className="text-[12px] font-semibold text-ink">
                {this.props.name} hit an unexpected error
              </p>
              <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                {this.state.error.message || 'Please retry or copy the error summary.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={this.handleRetry}
              className="morph-press inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-[11px] font-semibold text-white hover:bg-primary-hover"
            >
              <RotateCcw className="h-3 w-3" />
              Retry panel
            </button>
            <button
              type="button"
              onClick={this.handleCopySummary}
              className="morph-press inline-flex items-center gap-1 rounded-full bg-surface-sc-high px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-surface-sc-highest"
            >
              {this.state.copied ? (
                <Check className="h-3 w-3 text-emerald-400" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              {this.state.copied ? 'Copied' : 'Copy error summary'}
            </button>
            {this.props.onReset && (
              <button
                type="button"
                onClick={this.handleReset}
                className="morph-press rounded-full bg-surface-sc-high px-2.5 py-1 text-[11px] font-medium text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      );
    }

    return <React.Fragment key={this.state.resetKey}>{this.props.children}</React.Fragment>;
  }
}
