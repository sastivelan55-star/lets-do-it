import React, { Suspense, useEffect, useState } from 'react';
import Aquarium404Page from './Aquarium404Page';

const LazyAquariumScene = React.lazy(() => import('../features/aquarium/AquariumScene'));

export interface NotFoundProps {
  numerals?: [string, string, string];
  headline?: string;
  subtext?: string;
  onTryAgain?: () => void;
}

function hasWebGL2Support(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2'));
  } catch {
    return false;
  }
}

export default function NotFound({
  numerals = ['4', '0', '4'],
  headline = 'Page not found',
  subtext = 'The page you requested could not be found. Return home or shake the tank.',
  onTryAgain,
}: NotFoundProps) {
  const [useFallback, setUseFallback] = useState(() => {
    if (typeof window === 'undefined') return true;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    return reducedMotion || !hasWebGL2Support();
  });

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex';
    document.head.appendChild(meta);
    return () => {
      document.head.removeChild(meta);
    };
  }, []);

  if (useFallback) {
    return <Aquarium404Page />;
  }

  return (
    <WebGLChunkErrorBoundary onError={() => setUseFallback(true)}>
      <Suspense
        fallback={
          <div
            style={{
              position: 'fixed',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: '#090d16',
              color: '#eef6fb',
              fontFamily: '"Inter", system-ui, sans-serif',
            }}
          >
            Loading…
          </div>
        }
      >
        <LazyAquariumScene
          numerals={numerals}
          headline={headline}
          subtext={subtext}
          onTryAgain={onTryAgain}
        />
      </Suspense>
    </WebGLChunkErrorBoundary>
  );
}

class WebGLChunkErrorBoundary extends React.Component<
  { children: React.ReactNode; onError: () => void },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    if (this.state.hasError) return <Aquarium404Page />;
    return this.props.children;
  }
}
