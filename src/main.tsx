import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import { registerAppServiceWorker } from './utils/swUpdate';

// Register the app shell so the installed app can load after its first visit,
// including when the device is temporarily offline, and surface update notifications.
registerAppServiceWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
