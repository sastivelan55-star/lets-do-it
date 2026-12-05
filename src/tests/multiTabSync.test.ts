import { describe, it, expect, afterEach } from 'vitest';
import {
  createMultiTabSyncBridge,
  MULTI_TAB_SYNC_CHANNEL,
  MULTI_TAB_SYNC_STORAGE_KEY,
  type MultiTabSyncMessage,
} from '../context/AppContext';
import { getDefaultSettings } from '../db/storage';

const originalBroadcastChannel = globalThis.BroadcastChannel;
const originalWindow = globalThis.window;

afterEach(() => {
  globalThis.BroadcastChannel = originalBroadcastChannel;
  globalThis.window = originalWindow;
});

function createMockBroadcastChannelClass() {
  const rooms = new Map<string, Set<MockBroadcastChannel>>();

  class MockBroadcastChannel {
    name: string;
    closed = false;
    private listeners = new Set<(event: MessageEvent) => void>();

    constructor(name: string) {
      this.name = name;
      let set = rooms.get(name);
      if (!set) {
        set = new Set();
        rooms.set(name, set);
      }
      set.add(this);
    }

    addEventListener(_type: 'message', listener: (event: MessageEvent) => void) {
      this.listeners.add(listener);
    }

    removeEventListener(_type: 'message', listener: (event: MessageEvent) => void) {
      this.listeners.delete(listener);
    }

    postMessage(data: unknown) {
      if (this.closed) throw new Error('Channel is closed');
      const peers = rooms.get(this.name);
      if (!peers) return;
      for (const peer of peers) {
        if (peer === this || peer.closed) continue;
        const event = { data } as MessageEvent;
        for (const listener of peer.listeners) {
          listener(event);
        }
      }
    }

    close() {
      this.closed = true;
      rooms.get(this.name)?.delete(this);
    }
  }

  return MockBroadcastChannel as unknown as typeof BroadcastChannel;
}

function createMockBrowserWindow() {
  const storageListeners = new Set<(event: StorageEvent) => void>();
  const store = new Map<string, string>();

  const mockWindow = {
    addEventListener(type: string, listener: EventListenerOrEventListenerObject) {
      if (type === 'storage' && typeof listener === 'function') {
        storageListeners.add(listener as (event: StorageEvent) => void);
      }
    },
    removeEventListener(type: string, listener: EventListenerOrEventListenerObject) {
      if (type === 'storage' && typeof listener === 'function') {
        storageListeners.delete(listener as (event: StorageEvent) => void);
      }
    },
    dispatchStorage(event: Partial<StorageEvent>) {
      for (const listener of storageListeners) {
        listener(event as StorageEvent);
      }
    },
    localStorage: {
      setItem(key: string, value: string) {
        const oldValue = store.get(key) ?? null;
        store.set(key, value);
        // Browser storage events only fire when the value changes
        if (oldValue !== value) {
          mockWindow.dispatchStorage({ key, newValue: value, oldValue });
        }
      },
      getItem(key: string) {
        return store.get(key) ?? null;
      },
    },
  };

  return { mockWindow, storageListeners, store };
}

describe('Multi-Tab State Sync Bridge', () => {
  it('syncs theme settings, tasks/routines, and notes across tabs via BroadcastChannel("lifeos-sync")', () => {
    globalThis.BroadcastChannel = createMockBroadcastChannelClass();
    const { mockWindow } = createMockBrowserWindow();
    globalThis.window = mockWindow as unknown as Window & typeof globalThis;

    const receivedByTabA: MultiTabSyncMessage[] = [];
    const receivedByTabB: MultiTabSyncMessage[] = [];

    const tabA = createMultiTabSyncBridge('tab-a', (msg) => receivedByTabA.push(msg));
    const tabB = createMultiTabSyncBridge('tab-b', (msg) => receivedByTabB.push(msg));

    expect(tabA.transport).toBe('broadcast-channel');
    expect(tabB.transport).toBe('broadcast-channel');
    expect(MULTI_TAB_SYNC_CHANNEL).toBe('lifeos-sync');

    const lightSettings = {
      ...getDefaultSettings(),
      theme: 'light' as const,
      appearance: {
        ...getDefaultSettings().appearance,
        theme: 'light' as const,
        themePreset: 'clean-light' as const,
      },
    };

    tabA.post('settings', { userId: 'user-1', settings: lightSettings });
    tabA.post('tasks', { userId: 'user-1' });
    tabA.post('notes', { userId: 'user-1' });

    expect(receivedByTabA).toHaveLength(0);
    expect(receivedByTabB.map((m) => m.scope)).toEqual(['settings', 'tasks', 'notes']);
    expect(receivedByTabB[0]?.settings?.theme).toBe('light');
    expect(receivedByTabB[0]?.userId).toBe('user-1');

    tabA.close();
    tabB.close();
  });

  it('falls back to window storage events when BroadcastChannel is unavailable', () => {
    // @ts-expect-error testing missing BroadcastChannel fallback
    globalThis.BroadcastChannel = undefined;
    const { mockWindow, store, storageListeners } = createMockBrowserWindow();
    globalThis.window = mockWindow as unknown as Window & typeof globalThis;

    const receivedByTab1: MultiTabSyncMessage[] = [];
    const receivedByTab2: MultiTabSyncMessage[] = [];

    const tab1 = createMultiTabSyncBridge('tab-1', (msg) => receivedByTab1.push(msg));
    const tab2 = createMultiTabSyncBridge('tab-2', (msg) => receivedByTab2.push(msg));

    expect(tab1.transport).toBe('storage');
    expect(tab2.transport).toBe('storage');

    // Two consecutive identical-scope mutations still trigger storage events due to unique nonces
    tab1.post('tasks', { userId: null });
    tab1.post('tasks', { userId: null });
    tab1.post('notes', { userId: null });

    expect(store.get(MULTI_TAB_SYNC_STORAGE_KEY)).toBeTruthy();
    expect(receivedByTab1).toHaveLength(0);
    expect(receivedByTab2.map((m) => m.scope)).toEqual(['tasks', 'tasks', 'notes']);
    expect(receivedByTab2[0]?.nonce).not.toBe(receivedByTab2[1]?.nonce);

    // Unrelated localStorage keys and malformed JSON payloads are safely ignored
    mockWindow.dispatchStorage({ key: 'unrelated-key', newValue: '{"scope":"all"}' });
    mockWindow.dispatchStorage({ key: MULTI_TAB_SYNC_STORAGE_KEY, newValue: '{broken-json' });
    expect(receivedByTab2).toHaveLength(3);

    tab1.close();
    tab2.close();
    expect(storageListeners.size).toBe(0);
  });

  it('falls back to storage transport when BroadcastChannel constructor throws', () => {
    class ThrowingBroadcastChannel {
      constructor() {
        throw new Error('BroadcastChannel blocked');
      }
    }
    globalThis.BroadcastChannel = ThrowingBroadcastChannel as unknown as typeof BroadcastChannel;
    const { mockWindow } = createMockBrowserWindow();
    globalThis.window = mockWindow as unknown as Window & typeof globalThis;

    const received: MultiTabSyncMessage[] = [];
    const sender = createMultiTabSyncBridge('tab-x', () => {});
    const receiver = createMultiTabSyncBridge('tab-y', (msg) => received.push(msg));

    expect(sender.transport).toBe('storage');
    sender.post('all', { userId: 'u-99' });

    expect(received).toHaveLength(1);
    expect(received[0]?.scope).toBe('all');
    expect(received[0]?.userId).toBe('u-99');

    sender.close();
    receiver.close();
  });
});
