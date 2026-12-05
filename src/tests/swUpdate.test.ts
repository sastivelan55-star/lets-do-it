import { describe, it, expect, beforeEach } from 'vitest';
import {
  monitorServiceWorkerRegistration,
  subscribeSwUpdate,
  getSwUpdateState,
  applyServiceWorkerUpdate,
  dismissSwUpdate,
  resetSwUpdateStateForTest,
  type SwUpdateState,
} from '../utils/swUpdate';

class FakeEventTarget {
  private listeners = new Map<string, Set<(event?: unknown) => void>>();

  addEventListener(type: string, listener: (event?: unknown) => void) {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: (event?: unknown) => void) {
    this.listeners.get(type)?.delete(listener);
  }

  dispatch(type: string, event?: unknown) {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }
}

class FakeServiceWorker extends FakeEventTarget {
  state: ServiceWorkerState;
  postedMessages: unknown[] = [];

  constructor(initialState: ServiceWorkerState = 'installing') {
    super();
    this.state = initialState;
  }

  postMessage(message: unknown) {
    this.postedMessages.push(message);
  }
}

class FakeRegistration extends FakeEventTarget {
  waiting: ServiceWorker | null = null;
  installing: ServiceWorker | null = null;
}

class FakeContainer extends FakeEventTarget {
  controller: ServiceWorker | null = null;
}

describe('Service Worker In-App Update Toast Lifecycle', () => {
  beforeEach(() => {
    resetSwUpdateStateForTest();
  });

  it('ignores initial install when no previous controller exists', () => {
    const registration = new FakeRegistration();
    const container = new FakeContainer(); // controller = null (first visit)
    const states: SwUpdateState[] = [];

    const unsub = subscribeSwUpdate((s) => states.push(s));
    const cleanup = monitorServiceWorkerRegistration(
      registration as unknown as ServiceWorkerRegistration,
      container as unknown as ServiceWorkerContainer
    );

    const worker = new FakeServiceWorker('installing');
    registration.installing = worker as unknown as ServiceWorker;
    registration.dispatch('updatefound');

    worker.state = 'installed';
    worker.dispatch('statechange');

    // First-visit claim fires controllerchange without prior controller
    container.controller = worker as unknown as ServiceWorker;
    container.dispatch('controllerchange');

    expect(getSwUpdateState().available).toBe(false);
    expect(states).toHaveLength(0);

    cleanup();
    unsub();
  });

  it('detects pre-existing waiting worker and applies SKIP_WAITING + reload on Refresh', () => {
    const waiting = new FakeServiceWorker('installed');
    const registration = new FakeRegistration();
    registration.waiting = waiting as unknown as ServiceWorker;
    const container = new FakeContainer();
    container.controller = new FakeServiceWorker('activated') as unknown as ServiceWorker;

    const states: SwUpdateState[] = [];
    const unsub = subscribeSwUpdate((s) => states.push(s));

    const cleanup = monitorServiceWorkerRegistration(
      registration as unknown as ServiceWorkerRegistration,
      container as unknown as ServiceWorkerContainer
    );

    expect(getSwUpdateState().available).toBe(true);
    expect(getSwUpdateState().waitingWorker).toBe(waiting);
    expect(states).toHaveLength(1);

    let reloaded = 0;
    applyServiceWorkerUpdate({
      container: container as unknown as ServiceWorkerContainer,
      reload: () => {
        reloaded++;
      },
      timeoutMs: 5000,
    });

    expect(waiting.postedMessages).toEqual([{ type: 'SKIP_WAITING' }]);
    expect(getSwUpdateState().available).toBe(false);

    // Simulate browser firing controllerchange once SKIP_WAITING completes
    container.dispatch('controllerchange');
    expect(reloaded).toBe(1);

    cleanup();
    unsub();
  });

  it('detects newly downloaded update via updatefound -> installed when controller is active', () => {
    const registration = new FakeRegistration();
    const container = new FakeContainer();
    container.controller = new FakeServiceWorker('activated') as unknown as ServiceWorker;

    const cleanup = monitorServiceWorkerRegistration(
      registration as unknown as ServiceWorkerRegistration,
      container as unknown as ServiceWorkerContainer
    );

    const newWorker = new FakeServiceWorker('installing');
    registration.installing = newWorker as unknown as ServiceWorker;
    registration.dispatch('updatefound');

    expect(getSwUpdateState().available).toBe(false);

    newWorker.state = 'installed';
    newWorker.dispatch('statechange');

    expect(getSwUpdateState().available).toBe(true);
    expect(getSwUpdateState().waitingWorker).toBe(newWorker);

    dismissSwUpdate();
    expect(getSwUpdateState().available).toBe(false);

    cleanup();
  });

  it('detects unexpected controllerchange from an active controller as update available', () => {
    const registration = new FakeRegistration();
    const container = new FakeContainer();
    container.controller = new FakeServiceWorker('activated') as unknown as ServiceWorker;

    const cleanup = monitorServiceWorkerRegistration(
      registration as unknown as ServiceWorkerRegistration,
      container as unknown as ServiceWorkerContainer
    );

    container.dispatch('controllerchange');

    expect(getSwUpdateState().available).toBe(true);

    let reloaded = 0;
    applyServiceWorkerUpdate({
      container: container as unknown as ServiceWorkerContainer,
      reload: () => {
        reloaded++;
      },
    });
    expect(reloaded).toBe(1);

    cleanup();
  });
});
