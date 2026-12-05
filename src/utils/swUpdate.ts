export const SW_UPDATE_EVENT = 'lifeos:sw-update';

export interface SwUpdateState {
  available: boolean;
  waitingWorker: ServiceWorker | null;
}

type SwUpdateListener = (state: SwUpdateState) => void;

let currentState: SwUpdateState = { available: false, waitingWorker: null };
const listeners = new Set<SwUpdateListener>();
let refreshingForUpdate = false;

function notifyListeners() {
  for (const listener of listeners) {
    listener(currentState);
  }
}

export function getSwUpdateState(): SwUpdateState {
  return currentState;
}

export function subscribeSwUpdate(listener: SwUpdateListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function markSwUpdateAvailable(waitingWorker: ServiceWorker | null = null): void {
  currentState = {
    available: true,
    waitingWorker: waitingWorker ?? currentState.waitingWorker,
  };
  notifyListeners();
  if (
    typeof window !== 'undefined' &&
    typeof window.dispatchEvent === 'function' &&
    typeof CustomEvent === 'function'
  ) {
    window.dispatchEvent(new CustomEvent(SW_UPDATE_EVENT, { detail: currentState }));
  }
}

export function dismissSwUpdate(): void {
  currentState = { ...currentState, available: false };
  notifyListeners();
}

export function resetSwUpdateStateForTest(): void {
  currentState = { available: false, waitingWorker: null };
  refreshingForUpdate = false;
  listeners.clear();
}

/**
 * Watches a ServiceWorkerRegistration and ServiceWorkerContainer for updated builds
 * (waiting worker, updatefound -> installed with active controller, or controllerchange).
 */
export function monitorServiceWorkerRegistration(
  registration: Pick<ServiceWorkerRegistration, 'waiting' | 'installing' | 'addEventListener'>,
  container: Pick<ServiceWorkerContainer, 'controller' | 'addEventListener'>
): () => void {
  const hadInitialController = Boolean(container.controller);

  const watchInstallingWorker = (worker: ServiceWorker | null) => {
    if (!worker) return;
    const handleStateChange = () => {
      if (worker.state === 'installed' && container.controller) {
        markSwUpdateAvailable(worker);
      }
    };
    worker.addEventListener('statechange', handleStateChange);
  };

  if (registration.waiting && container.controller) {
    markSwUpdateAvailable(registration.waiting);
  }
  if (registration.installing) {
    watchInstallingWorker(registration.installing);
  }

  const handleUpdateFound = () => {
    watchInstallingWorker(registration.installing);
  };

  const handleControllerChange = () => {
    if (refreshingForUpdate || !hadInitialController) return;
    markSwUpdateAvailable(null);
  };

  registration.addEventListener('updatefound', handleUpdateFound);
  container.addEventListener('controllerchange', handleControllerChange);

  return () => {
    if (typeof (registration as ServiceWorkerRegistration).removeEventListener === 'function') {
      (registration as ServiceWorkerRegistration).removeEventListener('updatefound', handleUpdateFound);
    }
    if (typeof (container as ServiceWorkerContainer).removeEventListener === 'function') {
      (container as ServiceWorkerContainer).removeEventListener('controllerchange', handleControllerChange);
    }
  };
}

/**
 * Instructs a waiting service worker to take over and reloads the app cleanly.
 */
export function applyServiceWorkerUpdate(options?: {
  container?: Pick<ServiceWorkerContainer, 'addEventListener' | 'removeEventListener'> | null;
  reload?: () => void;
  timeoutMs?: number;
}): void {
  const container =
    options?.container !== undefined
      ? options.container
      : typeof navigator !== 'undefined' && 'serviceWorker' in navigator
        ? navigator.serviceWorker
        : null;

  const reload =
    options?.reload ??
    (() => {
      if (typeof window !== 'undefined' && window.location) {
        window.location.reload();
      }
    });

  const waiting = currentState.waitingWorker;
  refreshingForUpdate = true;
  currentState = { available: false, waitingWorker: null };
  notifyListeners();

  if (!waiting) {
    reload();
    return;
  }

  let didReload = false;
  const finishReload = () => {
    if (didReload) return;
    didReload = true;
    reload();
  };

  if (container && typeof container.addEventListener === 'function') {
    const onControllerChange = () => {
      container.removeEventListener('controllerchange', onControllerChange);
      finishReload();
    };
    container.addEventListener('controllerchange', onControllerChange);
  }

  try {
    waiting.postMessage({ type: 'SKIP_WAITING' });
  } catch {
    finishReload();
    return;
  }

  const waitMs = options?.timeoutMs ?? 600;
  if (typeof setTimeout === 'function') {
    setTimeout(finishReload, waitMs);
  } else {
    finishReload();
  }
}

/**
 * Registers the app shell service worker and checks for new builds on load and tab focus.
 */
export function registerAppServiceWorker(): void {
  if (
    typeof window === 'undefined' ||
    typeof navigator === 'undefined' ||
    !('serviceWorker' in navigator)
  ) {
    return;
  }

  const start = async () => {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js');
      monitorServiceWorkerRegistration(registration, navigator.serviceWorker);

      const checkForUpdate = () => {
        if (document.visibilityState === 'visible') {
          registration.update().catch(() => {});
        }
      };
      document.addEventListener('visibilitychange', checkForUpdate);
    } catch (error: unknown) {
      // The app still works online if a browser or deployment blocks service workers.
      console.warn('Life OS offline support could not be enabled.', error);
    }
  };

  if (document.readyState === 'complete') {
    void start();
  } else {
    window.addEventListener('load', () => {
      void start();
    });
  }
}
