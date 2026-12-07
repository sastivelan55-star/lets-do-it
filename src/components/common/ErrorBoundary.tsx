import React, { type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';
import { formatSafeErrorMessage, logSafeError } from '../../utils/errorUtils';

export interface ErrorBoundaryProps {
  children: ReactNode;
  resetKey?: string | number;
  fullScreen?: boolean;
  title?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  error: Error | null;
  lastResetKey?: string | number;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      error: null,
      lastResetKey: props.resetKey,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error };
  }

  static getDerivedStateFromProps(
    nextProps: ErrorBoundaryProps,
    prevState: ErrorBoundaryState
  ): Partial<ErrorBoundaryState> | null {
    if (nextProps.resetKey !== prevState.lastResetKey) {
      return {
        error: null,
        lastResetKey: nextProps.resetKey,
      };
    }
    return null;
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    logSafeError('GlobalErrorBoundary', {
      name: error.name,
      message: error.message,
      componentStack: info.componentStack,
    });
  }

  private handleReset = (): void => {
    this.setState({ error: null });
    this.props.onReset?.();
  };

  private handleReloadApp = (): void => {
    this.setState({ error: null });
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render(): ReactNode {
    const { error } = this.state;
    const { children, fullScreen = false, title = 'Something went wrong' } = this.props;

    if (!error) {
      return children;
    }

    const safeMessage = formatSafeErrorMessage(
      error,
      'An unexpected runtime error occurred while rendering this view.'
    );

    return (
      <div
        role="alert"
        style={{
          minHeight: fullScreen ? '100vh' : '60vh',
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 'clamp(1rem, 4vw, 2.5rem)',
          background: fullScreen ? 'var(--bg-base)' : 'transparent',
          color: 'var(--text-primary)',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: '460px',
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--radius-panel)',
            padding: 'clamp(1.5rem, 4vw, 2rem)',
            boxShadow: 'var(--shadow-lg)',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 'var(--space-4)',
          }}
        >
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: 'var(--radius-card)',
              background: 'var(--danger-soft)',
              border: '1px solid var(--danger-border)',
              color: 'var(--danger)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <AlertTriangle size={22} />
          </div>

          <div>
            <h1
              style={{
                margin: '0 0 var(--space-1_5) 0',
                fontSize: 'var(--text-xl)',
                fontWeight: 700,
                color: 'var(--text-primary)',
                letterSpacing: 'var(--tracking-tight)',
              }}
            >
              {title}
            </h1>
            <p
              style={{
                margin: 0,
                fontSize: 'var(--text-sm)',
                color: 'var(--text-secondary)',
                lineHeight: 'var(--leading-normal)',
              }}
            >
              Orbit caught an unexpected display error so your workspace stays safe.
            </p>
          </div>

          <div
            style={{
              width: '100%',
              padding: 'var(--space-3)',
              borderRadius: 'var(--radius-lg)',
              background: 'var(--bg-surface-2)',
              border: '1px solid var(--border)',
              fontSize: 'var(--text-xs)',
              color: 'var(--danger)',
              wordBreak: 'break-word',
              textAlign: 'left',
              lineHeight: 'var(--leading-snug)',
            }}
          >
            {safeMessage}
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.65rem',
              flexWrap: 'wrap',
              width: '100%',
              marginTop: '0.25rem',
            }}
          >
            <button
              type="button"
              className="btn btn-secondary"
              onClick={this.handleReset}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <RotateCcw size={15} />
              <span>Try Again</span>
            </button>

            <button
              type="button"
              className="btn btn-primary"
              onClick={this.handleReloadApp}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <RefreshCw size={15} />
              <span>Reload App</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
