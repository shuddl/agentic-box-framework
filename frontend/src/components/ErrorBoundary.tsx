'use client';

import React, { Component, ReactNode } from 'react';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export default class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary] Caught render error:', error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;

      return (
        <div className="flex h-full flex-col items-center justify-center gap-4 bg-[var(--bg-primary)]">
          <div className="border-l-2 border-[var(--error)] bg-[var(--error-soft)] px-6 py-4 max-w-sm">
            <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--error)] mb-2">Something went wrong</p>
            <p className="text-sm text-[var(--text-secondary)] mb-4">
              A display error occurred. Your build is safe.
            </p>
            <div className="flex gap-2">
              <button
                onClick={this.handleReset}
                className="font-mono text-[10px] uppercase tracking-[0.15em] border border-[var(--border)] px-3 py-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                Try again
              </button>
              <button
                onClick={() => window.location.reload()}
                className="font-mono text-[10px] uppercase tracking-[0.15em] border border-[var(--border)] px-3 py-1.5 text-[var(--text-tertiary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                Reload page
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
