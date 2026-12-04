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
          background: fullScreen ? 'var(--bg-base, #070314)' : 'transparent',
          color: 'var(--text-primary, #f8fafc)',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: '460px',
            background: 'var(--bg-surface, rgba(18, 13, 38, 0.94))',
            border: '1px solid var(--border, rgba(168, 85, 247, 0.28))',
            borderRadius: '20px',
            padding: 'clamp(1.5rem, 4vw, 2rem)',
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.28)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <div
            style={{
              width: '54px',
              height: '54px',
              borderRadius: '16px',
              background: 'linear-gradient(135deg, rgba(244, 63, 94, 0.16), rgba(99, 102, 241, 0.18))',
              border: '1px solid rgba(244, 63, 94, 0.35)',
              color: '#f43f5e',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <AlertTriangle size={26} />
          </div>

          <div>
            <h1
              style={{
                margin: '0 0 0.4rem 0',
                fontSize: '1.25rem',
                fontWeight: 800,
                color: 'var(--text-primary, #f8fafc)',
                letterSpacing: '-0.01em',
              }}
            >
              {title}
            </h1>
            <p
              style={{
                margin: 0,
                fontSize: '0.86rem',
                color: 'var(--text-secondary, #94a3b8)',
                lineHeight: 1.5,
              }}
            >
              Orbit caught an unexpected display error so your workspace stays safe.
            </p>
          </div>

          <div
            style={{
              width: '100%',
              padding: '0.75rem 0.95rem',
              borderRadius: '12px',
              background: 'var(--bg-surface-2, rgba(255, 255, 255, 0.04))',
              border: '1px solid var(--border, rgba(148, 163, 184, 0.2))',
              fontSize: '0.8rem',
              color: '#f87171',
              wordBreak: 'break-word',
              textAlign: 'left',
              lineHeight: 1.45,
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
