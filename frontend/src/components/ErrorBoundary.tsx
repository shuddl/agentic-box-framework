'use client';

import React, { Component, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export default class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary] Caught render error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-4 bg-[var(--bg-primary)]">
          <div className="border-l-2 border-[var(--error)] bg-[var(--error-soft)] px-6 py-4 max-w-sm">
            <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--error)] mb-2">Something went wrong</p>
            <p className="text-sm text-[var(--text-secondary)] mb-4">
              A display error occurred. Your build is safe — reload to continue.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="font-mono text-[10px] uppercase tracking-[0.15em] border border-[var(--border)] px-3 py-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              Reload
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
