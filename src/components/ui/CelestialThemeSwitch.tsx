import type { ThemeSwitchStyle } from '../../types';

export interface CelestialThemeSwitchProps {
  variant: ThemeSwitchStyle;
  isLight: boolean;
  onToggle: () => void;
  size?: 'sm' | 'md';
  ariaLabel?: string;
  className?: string;
}

function EarthGlobeSvg({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <defs>
        <radialGradient id="earthOcean" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="55%" stopColor="#0284c7" />
          <stop offset="100%" stopColor="#0c4a6e" />
        </radialGradient>
      </defs>
      <circle cx="12" cy="12" r="10.5" fill="url(#earthOcean)" />
      <path
        d="M7.5 7.2c1.8-1 3.6-.8 4.4.4.7 1-.2 2.4-1.3 2.9-1.1.5-1.5 1.8-.8 2.8.8 1.2 2.7 1.3 3.5.3.7-.9 2.2-.8 2.9.2.7 1 .2 2.6-1 3.4-1.5 1-3.8 1.2-5.7.2-2.2-1.1-3.6-3.7-3.2-6.2.2-1.5.2-3.4 1.2-4z"
        fill="#34d399"
        opacity="0.9"
      />
      <path
        d="M15.4 5.5c1.6.7 2.8 2 3.3 3.7-1.1.4-2.1 0-2.7-.9-.6-.8-.8-1.9-.6-2.8z"
        fill="#10b981"
        opacity="0.85"
      />
      <circle cx="12" cy="12" r="10.5" stroke="rgba(186, 230, 253, 0.55)" strokeWidth="1" />
    </svg>
  );
}

function GalaxySpiralSvg({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <defs>
        <radialGradient id="galaxyCore" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#f5d0fe" />
          <stop offset="45%" stopColor="#a855f7" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#3b82f6" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="14" cy="14" r="12" fill="url(#galaxyCore)" />
      <path
        d="M14 14c2.8-2.5 6.8-1.5 7.5 1.8.8 3.6-3.2 6.8-7.5 6.2-4.6-.6-7.6-5.2-6-9.6 1.5-4 6.5-6 10.6-4"
        stroke="#c4b5fd"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.88"
      />
      <path
        d="M14 14c-2.6 2-5.8 1-6.4-1.8-.6-3 2.8-5.5 6.4-5 3.6.5 6 4 4.8 7.5"
        stroke="#93c5fd"
        strokeWidth="1.3"
        strokeLinecap="round"
        opacity="0.78"
      />
      <circle cx="14" cy="14" r="2.3" fill="#ffffff" />
    </svg>
  );
}

function ConstellationSvg({ width, height }: { width: number; height: number }) {
  return (
    <svg width={width} height={height} viewBox="0 0 64 32" fill="none" aria-hidden="true">
      <polyline
        points="11,21 23,11 35,18 47,9 54,19"
        stroke="rgba(165, 180, 252, 0.65)"
        strokeWidth="1.15"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="11" cy="21" r="1.7" fill="#e0e7ff" className="celestial-star celestial-star--1" />
      <circle cx="23" cy="11" r="2.1" fill="#ffffff" className="celestial-star celestial-star--2" />
      <circle cx="35" cy="18" r="1.6" fill="#c7d2fe" className="celestial-star celestial-star--3" />
      <circle cx="47" cy="9" r="2.2" fill="#ffffff" className="celestial-star celestial-star--1" />
      <circle cx="54" cy="19" r="1.5" fill="#a5b4fc" className="celestial-star celestial-star--2" />
    </svg>
  );
}

export default function CelestialThemeSwitch({
  variant,
  isLight,
  onToggle,
  size = 'sm',
  ariaLabel,
  className = '',
}: CelestialThemeSwitchProps) {
  const modeLabel = isLight ? 'Switch to Dark mode' : 'Switch to Light mode';
  const globePx = size === 'md' ? 24 : 20;
  const galaxyPx = size === 'md' ? 28 : 22;

  return (
    <button
      type="button"
      role="switch"
      aria-checked={!isLight}
      aria-label={ariaLabel || modeLabel}
      title={modeLabel}
      onClick={onToggle}
      data-variant={variant}
      data-mode={isLight ? 'light' : 'dark'}
      className={`celestial-switch celestial-switch--${variant} celestial-switch--${size} ${isLight ? 'is-light' : 'is-dark'} ${className}`.trim()}
    >
      {/* Background twinkling stars (visible in dark mode) */}
      <span className="celestial-stars" aria-hidden="true">
        <span className="celestial-dot celestial-dot--1" />
        <span className="celestial-dot celestial-dot--2" />
        <span className="celestial-dot celestial-dot--3" />
        <span className="celestial-dot celestial-dot--4" />
      </span>

      {/* Variant A: Earth Toggle */}
      {variant === 'earth' && (
        <>
          <span className="celestial-earth-orb" aria-hidden="true">
            <EarthGlobeSvg size={globePx} />
          </span>
          <span className="celestial-sun celestial-sun--yellow" aria-hidden="true" />
        </>
      )}

      {/* Variant B: Galaxy Toggle */}
      {variant === 'galaxy' && (
        <>
          <span className="celestial-galaxy-core" aria-hidden="true">
            <GalaxySpiralSvg size={galaxyPx} />
          </span>
          <span className="celestial-sun celestial-sun--orange" aria-hidden="true" />
        </>
      )}

      {/* Variant C: Constellation Toggle */}
      {variant === 'constellation' && (
        <>
          <span className="celestial-constellation-map" aria-hidden="true">
            <ConstellationSvg width={size === 'md' ? 76 : 58} height={size === 'md' ? 36 : 28} />
          </span>
          <span className="celestial-sun celestial-sun--yellow" aria-hidden="true" />
        </>
      )}
    </button>
  );
}
