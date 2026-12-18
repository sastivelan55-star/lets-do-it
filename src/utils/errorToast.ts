// Global App Error & Recovery Toast Dispatcher (Pub/Sub)
import { sanitizeDiagnostics } from './errorUtils';

export interface AppToastItem {
  id: string;
  variant: 'error' | 'info' | 'success';
  message: string;
  createdAt: number;
}

type ToastListener = (toasts: ReadonlyArray<AppToastItem>) => void;

const listeners = new Set<ToastListener>();
let activeToasts: AppToastItem[] = [];
const MAX_TOASTS = 3;

function emit(): void {
  const snapshot = [...activeToasts];
  for (const listener of listeners) {
    listener(snapshot);
  }
}

export function subscribeAppToasts(listener: ToastListener): () => void {
  listeners.add(listener);
  listener([...activeToasts]);
  return () => {
    listeners.delete(listener);
  };
}

export function dismissAppToast(id: string): void {
  activeToasts = activeToasts.filter((t) => t.id !== id);
  emit();
}

export function clearAppToasts(): void {
  activeToasts = [];
  emit();
}

export function pushAppToast(
  message: string,
  variant: AppToastItem['variant'] = 'info',
  durationMs = 6000
): string {
  const cleaned = sanitizeDiagnostics(message.trim());
  if (!cleaned) return '';

  // Deduplicate identical consecutive toast spam
  const existing = activeToasts.find((t) => t.message === cleaned && t.variant === variant);
  if (existing) {
    return existing.id;
  }

  const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  activeToasts = [...activeToasts.slice(-(MAX_TOASTS - 1)), { id, variant, message: cleaned, createdAt: Date.now() }];
  emit();

  if (durationMs > 0 && typeof window !== 'undefined') {
    window.setTimeout(() => {
      dismissAppToast(id);
    }, durationMs);
  }

  return id;
}

export function notifyErrorToast(message: string): string {
  return pushAppToast(message, 'error', 6500);
}

export function notifySuccessToast(message: string): string {
  return pushAppToast(message, 'success', 4000);
}
