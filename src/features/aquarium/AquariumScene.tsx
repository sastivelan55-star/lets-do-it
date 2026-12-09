import { useEffect } from 'react';
import { SankApp } from './sank/SankApp';

export interface AquariumSceneProps {
  numerals?: [string, string, string];
  headline?: string;
  subtext?: string;
  onTryAgain?: () => void;
}

export default function AquariumScene({
  headline = 'Page not found',
  subtext = 'The page you are looking for does not exist or has moved.',
  onTryAgain,
}: AquariumSceneProps) {
  useEffect(() => {
    const prevBg = document.body.style.background;
    document.body.style.background = '#090d16';
    return () => {
      document.body.style.background = prevBg;
    };
  }, []);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: '#090d16',
        color: '#eef6fb',
        fontFamily: '"Inter", "Plus Jakarta Sans", system-ui, sans-serif',
        zIndex: 9999,
      }}
    >
      <SankApp />
      <div
        style={{
          position: 'fixed',
          top: '16px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 10010,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '8px',
          pointerEvents: 'none',
          textAlign: 'center',
          padding: '10px 18px',
          borderRadius: '14px',
          background: 'rgba(9, 13, 22, 0.72)',
          backdropFilter: 'blur(10px)',
          border: '1px solid rgba(255, 255, 255, 0.12)',
        }}
      >
        <div style={{ fontWeight: 700, fontSize: '18px', letterSpacing: '-0.01em' }}>{headline}</div>
        <div style={{ fontSize: '13px', color: '#94a3b8', maxWidth: '38ch' }}>{subtext}</div>
        <div style={{ display: 'flex', gap: '8px', pointerEvents: 'auto', marginTop: '4px' }}>
          {onTryAgain && (
            <button
              type="button"
              onClick={onTryAgain}
              style={{
                padding: '7px 14px',
                borderRadius: '999px',
                border: '1px solid rgba(255,255,255,0.2)',
                background: 'rgba(255,255,255,0.1)',
                color: '#eef6fb',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Try again
            </button>
          )}
          <a
            href="/"
            style={{
              padding: '7px 14px',
              borderRadius: '999px',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              background: 'rgba(14, 165, 233, 0.22)',
              color: '#eef6fb',
              fontSize: '13px',
              fontWeight: 600,
              textDecoration: 'none',
            }}
          >
            Back to home
          </a>
        </div>
      </div>
    </div>
  );
}
