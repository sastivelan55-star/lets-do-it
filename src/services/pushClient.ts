import { supabase, ensureActiveSupabaseSession } from './supabaseClient';
import { executeServiceCall, type ServiceResult } from './serviceResult';

export interface RegisteredPushDevice {
  id: string;
  endpoint: string;
  device_name?: string | null;
  user_agent?: string | null;
  created_at: string;
  last_used_at: string;
}

export interface NotificationPreferences {
  user_id?: string;
  push_enabled: boolean;
  email_enabled: boolean;
  due_enabled: boolean;
  custom_enabled: boolean;
  overdue_enabled: boolean;
  daily_briefing_enabled: boolean;
  quiet_hours_start: string;
  quiet_hours_end: string;
  timezone: string;
  daily_briefing_time: string;
}

export interface NotificationHistoryItem {
  id: string;
  user_id: string;
  task_id: string | null;
  title: string;
  body: string;
  type: string;
  read_at: string | null;
  created_at: string;
}

export function isIosSafariWithoutPwa(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!isIos) return false;
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return !isStandalone;
}

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function getAccessToken(): Promise<string | null> {
  if (!supabase) return null;
  const authCheck = await ensureActiveSupabaseSession({
    requireUserMatch: false,
    leewaySeconds: 30,
    client: supabase,
  });
  return authCheck.valid ? authCheck.accessToken : null;
}

export async function fetchPushState(): Promise<{
  vapidPublicKey: string;
  devices: RegisteredPushDevice[];
  preferences: NotificationPreferences;
} | null> {
  const token = await getAccessToken();
  if (!token) return null;
  const res = await fetch('/api/push-subscribe', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  return res.json();
}

export async function subscribeBrowserToPush(
  vapidPublicKeyOverride?: string,
  deviceName = 'This Device'
): Promise<{ success: boolean; error?: string }> {
  if (isIosSafariWithoutPwa()) {
    return {
      success: false,
      error: 'On iPhone/iPad (iOS 16.4+), tap Share -> Add to Home Screen first, then open Life OS from your Home Screen.',
    };
  }
  if (!isPushSupported()) {
    return { success: false, error: 'Push notifications are not supported on this browser.' };
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      success: false,
      error:
        permission === 'denied'
          ? 'Notification permission was blocked. Allow notifications in your browser site settings.'
          : 'Notification permission was dismissed.',
    };
  }

  const token = await getAccessToken();
  if (!token) {
    return { success: false, error: 'Please sign in to enable push notifications across devices.' };
  }

  let vapidKey =
    vapidPublicKeyOverride || (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) || '';
  if (!vapidKey) {
    const state = await fetchPushState();
    vapidKey = state?.vapidPublicKey || '';
  }
  if (!vapidKey) {
    return { success: false, error: 'VAPID public key is not configured on the server.' };
  }

  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const appServerKey = urlBase64ToUint8Array(vapidKey);
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: appServerKey.buffer as ArrayBuffer,
    });
  }

  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const saveRes = await fetch('/api/push-subscribe', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      subscription: sub.toJSON(),
      deviceName,
      timezone,
    }),
  });

  if (!saveRes.ok) {
    const err = await saveRes.json().catch(() => ({}));
    return { success: false, error: err.error || 'Failed to register device subscription.' };
  }

  return { success: true };
}

export async function removePushDevice(id: string): Promise<boolean> {
  const token = await getAccessToken();
  if (!token) return false;
  const res = await fetch(`/api/push-subscribe?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.ok;
}

export async function updateNotificationPreferences(
  prefs: NotificationPreferences
): Promise<NotificationPreferences | null> {
  const token = await getAccessToken();
  if (!token) return null;
  const res = await fetch('/api/push-subscribe', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(prefs),
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.preferences || null;
}

export async function fetchNotificationHistory(): Promise<NotificationHistoryItem[]> {
  const token = await getAccessToken();
  if (!token) return [];
  const res = await fetch('/api/notifications/history', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data.notifications) ? data.notifications : [];
}

export async function markNotificationsRead(id?: string): Promise<boolean> {
  const token = await getAccessToken();
  if (!token) return false;
  const res = await fetch('/api/notifications/history', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(id ? { id } : { markAll: true }),
  });
  return res.ok;
}

export async function rescheduleOrSnoozeTask(params: {
  taskId: string;
  remindAt: string;
  type?: 'due' | 'custom';
  snooze?: boolean;
}): Promise<boolean> {
  const token = await getAccessToken();
  if (!token) return false;
  const res = await fetch('/api/notifications/history', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(params),
  });
  return res.ok;
}

export const fetchPushStateSafe = () =>
  executeServiceCall('Fetch push notification state', () => fetchPushState(), { toastOnError: false });

export const subscribeBrowserToPushSafe = (
  vapidPublicKeyOverride?: string,
  deviceName = 'This Device'
): Promise<ServiceResult<{ success: boolean; error?: string }>> =>
  executeServiceCall('Enable push notifications', () =>
    subscribeBrowserToPush(vapidPublicKeyOverride, deviceName)
  );

export const removePushDeviceSafe = (id: string): Promise<ServiceResult<boolean>> =>
  executeServiceCall('Remove push device', () => removePushDevice(id));

export const updateNotificationPreferencesSafe = (
  prefs: NotificationPreferences
): Promise<ServiceResult<NotificationPreferences | null>> =>
  executeServiceCall('Update notification preferences', () => updateNotificationPreferences(prefs));

export const fetchNotificationHistorySafe = (): Promise<ServiceResult<NotificationHistoryItem[]>> =>
  executeServiceCall('Fetch notifications', () => fetchNotificationHistory());

export const markNotificationsReadSafe = (id?: string): Promise<ServiceResult<boolean>> =>
  executeServiceCall('Mark notifications read', () => markNotificationsRead(id));

export const rescheduleOrSnoozeTaskSafe = (params: {
  taskId: string;
  remindAt: string;
  type?: 'due' | 'custom';
  snooze?: boolean;
}): Promise<ServiceResult<boolean>> =>
  executeServiceCall('Reschedule reminder', () => rescheduleOrSnoozeTask(params));
