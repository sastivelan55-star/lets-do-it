import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import { registerAppServiceWorker } from './utils/swUpdate';

// Apply cached or system theme before first React paint to prevent theme flicker
try {
  const root = document.documentElement;
  const cachedRaw = localStorage.getItem('lifeos_theme_cache');
  const cached = cachedRaw ? (JSON.parse(cachedRaw) as { mode?: string; preset?: string }) : null;
  const prefersLight =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: light)').matches;
  const isLight = cached?.mode ? cached.mode === 'light' : prefersLight;
  if (isLight) {
    root.classList.remove('dark');
    root.classList.add('light');
    root.setAttribute('data-theme-mode', 'light');
    root.setAttribute('data-theme-preset', 'clean-light');
  } else {
    root.classList.add('dark');
    root.classList.remove('light');
    root.setAttribute('data-theme-mode', 'dark');
    root.setAttribute('data-theme-preset', cached?.preset && cached.preset !== 'clean-light' ? cached.preset : 'navy-purple');
  }
} catch {
  // ignore
}

// Register the app shell so the installed app can load after its first visit,
// including when the device is temporarily offline, and surface update notifications.
registerAppServiceWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
