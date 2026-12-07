
interface ProgressRingProps {
  value: number; // 0–100
  size?: number;
  strokeWidth?: number;
  color?: string;
  trackColor?: string;
  label?: string;
  sublabel?: string;
}

export default function ProgressRing({
  value,
  size = 80,
  strokeWidth = 7,
  color = 'var(--accent)',
  trackColor = 'var(--border)',
  label,
  sublabel,
}: ProgressRingProps) {
  const r = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ - (Math.min(value, 100) / 100) * circ;

  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} className="progress-ring">
        {/* Track */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        {/* Progress */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.5s var(--ease-standard)' }}
        />
      </svg>
      {/* Center text */}
      {(label !== undefined || sublabel) && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {label !== undefined && (
            <span
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
                fontSize: size > 60 ? 'var(--text-lg)' : 'var(--text-sm)',
                color: 'var(--text-primary)',
                lineHeight: 1,
              }}
            >
              {label}
            </span>
          )}
          {sublabel && (
            <span style={{ fontSize: '0.6rem', color: 'var(--text-muted)', marginTop: '2px' }}>
              {sublabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
