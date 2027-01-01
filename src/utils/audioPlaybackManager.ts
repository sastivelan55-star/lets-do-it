// Global single-player coordinator for dashboard inline audio previews.
type StopCallback = () => void;

let activePlayerId: string | null = null;
let activeStopCallback: StopCallback | null = null;
const activeListeners = new Set<(id: string | null) => void>();

export function requestAudioPlayFocus(playerId: string, onForcePause: StopCallback): void {
  if (activePlayerId && activePlayerId !== playerId && activeStopCallback) {
    try {
      activeStopCallback();
    } catch {
      // ignore stale callback error
    }
  }
  activePlayerId = playerId;
  activeStopCallback = onForcePause;
  for (const listener of activeListeners) {
    listener(activePlayerId);
  }
}

export function releaseAudioPlayFocus(playerId: string): void {
  if (activePlayerId === playerId) {
    activePlayerId = null;
    activeStopCallback = null;
    for (const listener of activeListeners) {
      listener(null);
    }
  }
}

export function stopAllDashboardAudio(): void {
  if (activeStopCallback) {
    try {
      activeStopCallback();
    } catch {
      // ignore
    }
  }
  activePlayerId = null;
  activeStopCallback = null;
  for (const listener of activeListeners) {
    listener(null);
  }
}

export function getActiveAudioPlayerId(): string | null {
  return activePlayerId;
}

export function subscribeAudioFocus(listener: (id: string | null) => void): () => void {
  activeListeners.add(listener);
  return () => {
    activeListeners.delete(listener);
  };
}
