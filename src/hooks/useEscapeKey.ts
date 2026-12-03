import { useEffect, useRef } from 'react';

interface StackEntry {
  id: number;
  handler: () => void;
}

let nextId = 1;
const escapeStack: StackEntry[] = [];
let listenerAttached = false;

export function handleGlobalEscapeEvent(e: Pick<KeyboardEvent, 'key' | 'defaultPrevented' | 'preventDefault' | 'stopPropagation'>): boolean {
  if (e.key !== 'Escape' || e.defaultPrevented || escapeStack.length === 0) return false;
  const top = escapeStack[escapeStack.length - 1];
  if (!top) return false;
  e.preventDefault();
  e.stopPropagation();
  top.handler();
  return true;
}

function syncGlobalListener() {
  if (typeof window === 'undefined') return;
  if (escapeStack.length > 0 && !listenerAttached) {
    window.addEventListener('keydown', handleGlobalEscapeEvent);
    listenerAttached = true;
  } else if (escapeStack.length === 0 && listenerAttached) {
    window.removeEventListener('keydown', handleGlobalEscapeEvent);
    listenerAttached = false;
  }
}

export function registerEscapeHandler(handler: () => void): () => void {
  const id = nextId++;
  escapeStack.push({ id, handler });
  syncGlobalListener();
  return () => {
    const idx = escapeStack.findIndex((item) => item.id === id);
    if (idx !== -1) {
      escapeStack.splice(idx, 1);
      syncGlobalListener();
    }
  };
}

export function getActiveEscapeDepth(): number {
  return escapeStack.length;
}

/**
 * Registers an Escape-key close handler on a LIFO overlay stack while `active` is true.
 * Pressing Escape closes only the topmost active modal, popover, or drawer.
 */
export function useEscapeKey(active: boolean, onClose: () => void): void {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!active) return;
    return registerEscapeHandler(() => onCloseRef.current());
  }, [active]);
}
