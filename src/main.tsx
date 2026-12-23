import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import './styles/responsive.css';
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

// Only register the offline/push Service Worker in production builds; in local dev,
// actively unregister any old service worker so UI & CSS edits reflect immediately.
if (import.meta.env.PROD) {
  registerAppServiceWorker();
} else if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((regs) => Promise.all(regs.map((r) => r.unregister())))
    .catch(() => {});
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
