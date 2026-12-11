import crypto from 'node:crypto';
import webpush from 'web-push';

export type ReminderType = 'due' | 'custom' | 'overdue' | 'daily_briefing';
export type RecurrenceRule = 'none' | 'daily' | 'weekly' | 'monthly' | 'custom';

export interface PushSubscriptionRecord {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  device_name?: string | null;
  user_agent?: string | null;
}

export interface NotificationPreferencesRecord {
  user_id: string;
  push_enabled: boolean;
  email_enabled: boolean;
  due_enabled: boolean;
  custom_enabled: boolean;
  overdue_enabled: boolean;
  daily_briefing_enabled: boolean;
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
  timezone: string;
  daily_briefing_time: string;
}

export function getServerEnv(name: string): string {
  return (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.[name] || '';
}

export function getSupabaseConfig(): { url: string; serviceRoleKey: string; anonKey: string } {
  const url = getServerEnv('SUPABASE_URL') || getServerEnv('VITE_SUPABASE_URL');
  const serviceRoleKey = getServerEnv('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = getServerEnv('SUPABASE_ANON_KEY') || getServerEnv('VITE_SUPABASE_ANON_KEY');
  return { url: url.replace(/\/$/, ''), serviceRoleKey, anonKey };
}

export async function supabaseServiceFetch(
  path: string,
  options: { method?: string; body?: unknown; headers?: Record<string, string> } = {}
): Promise<Response> {
  const { url, serviceRoleKey } = getSupabaseConfig();
  if (!url || !serviceRoleKey) {
    throw new Error('Server Supabase configuration missing (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).');
  }
  const headers: Record<string, string> = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    'Content-Type': 'application/json',
    ...options.headers,
  };
  return fetch(`${url}/rest/v1/${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

export async function verifySupabaseJwt(authHeader?: string): Promise<{ userId: string } | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  const { url, anonKey, serviceRoleKey } = getSupabaseConfig();
  const key = anonKey || serviceRoleKey;
  if (!url || !key) return null;

  try {
    const res = await fetch(`${url}/auth/v1/user`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { id?: string };
    return data?.id ? { userId: data.id } : null;
  } catch {
    return null;
  }
}

export interface SignedActionTokenPayload {
  jti: string;
  userId: string;
  taskId: string;
  exp: number;
}

export function signNotificationActionToken(
  payload: Omit<SignedActionTokenPayload, 'exp'> & { ttlSeconds?: number },
  secretOverride?: string
): string {
  const secret = secretOverride || getServerEnv('NOTIFICATION_SIGNING_SECRET');
  if (!secret) {
    throw new Error('NOTIFICATION_SIGNING_SECRET is not configured.');
  }
  const exp = Math.floor(Date.now() / 1000) + (payload.ttlSeconds ?? 60 * 60 * 24);
  const fullPayload: SignedActionTokenPayload = {
    jti: payload.jti,
    userId: payload.userId,
    taskId: payload.taskId,
    exp,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyNotificationActionToken(
  token: string,
  expectedTaskId: string,
  secretOverride?: string,
  nowSeconds = Math.floor(Date.now() / 1000)
): { valid: true; payload: SignedActionTokenPayload } | { valid: false; reason: string } {
  if (!token || typeof token !== 'string' || !token.includes('.')) {
    return { valid: false, reason: 'Malformed action token.' };
  }
  const secret = secretOverride || getServerEnv('NOTIFICATION_SIGNING_SECRET');
  if (!secret) {
    return { valid: false, reason: 'Server signing secret is not configured.' };
  }
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return { valid: false, reason: 'Invalid token structure.' };

  const expectedSig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: 'Invalid signature.' };
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SignedActionTokenPayload;
    if (!parsed.jti || !parsed.userId || !parsed.taskId || !parsed.exp) {
      return { valid: false, reason: 'Incomplete token claims.' };
    }
    if (parsed.exp < nowSeconds) {
      return { valid: false, reason: 'Action token has expired.' };
    }
    if (parsed.taskId !== expectedTaskId) {
      return { valid: false, reason: 'Action token does not match the target task.' };
    }
    return { valid: true, payload: parsed };
  } catch {
    return { valid: false, reason: 'Corrupt token payload.' };
  }
}

export function isWithinQuietHours(
  now: Date,
  quietStart?: string | null,
  quietEnd?: string | null,
  timezone = 'UTC'
): boolean {
  if (!quietStart || !quietEnd) return false;
  const parseHHMM = (s: string): number | null => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return h * 60 + min;
  };
  const startMin = parseHHMM(quietStart);
  const endMin = parseHHMM(quietEnd);
  if (startMin === null || endMin === null || startMin === endMin) return false;

  let currentMinutes: number;
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone || 'UTC',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
    const min = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    currentMinutes = h * 60 + min;
  } catch {
    currentMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  }

  if (startMin < endMin) {
    return currentMinutes >= startMin && currentMinutes < endMin;
  }
  // Wraps across midnight (e.g. 22:00 -> 07:00)
  return currentMinutes >= startMin || currentMinutes < endMin;
}

export function isReminderTypeAllowed(
  prefs: NotificationPreferencesRecord | null,
  type: ReminderType
): boolean {
  if (!prefs) return true;
  if (!prefs.push_enabled) return false;
  switch (type) {
    case 'due':
      return prefs.due_enabled;
    case 'custom':
      return prefs.custom_enabled;
    case 'overdue':
      return prefs.overdue_enabled;
    case 'daily_briefing':
      return prefs.daily_briefing_enabled;
    default:
      return true;
  }
}

export function computeNextRecurrence(currentIso: string, rule: RecurrenceRule): string | null {
  if (!rule || rule === 'none') return null;
  const dt = new Date(currentIso);
  if (Number.isNaN(dt.getTime())) return null;
  if (rule === 'daily' || rule === 'custom') {
    dt.setUTCDate(dt.getUTCDate() + 1);
    return dt.toISOString();
  }
  if (rule === 'weekly') {
    dt.setUTCDate(dt.getUTCDate() + 7);
    return dt.toISOString();
  }
  if (rule === 'monthly') {
    dt.setUTCMonth(dt.getUTCMonth() + 1);
    return dt.toISOString();
  }
  return null;
}

export function configureVapid(): boolean {
  const pub = getServerEnv('VAPID_PUBLIC_KEY') || getServerEnv('VITE_VAPID_PUBLIC_KEY');
  const priv = getServerEnv('VAPID_PRIVATE_KEY');
  const subject = getServerEnv('VAPID_SUBJECT') || 'mailto:notifications@lifeos.app';
  if (!pub || !priv) return false;
  webpush.setVapidDetails(subject, pub, priv);
  return true;
}

export async function deliverPushToSubscriptions(
  subscriptions: readonly PushSubscriptionRecord[],
  payload: {
    title: string;
    body: string;
    taskId?: string | null;
    unreadCount: number;
    actionToken?: string;
    type: ReminderType;
  },
  deleteDeadSubscription: (id: string) => Promise<void>,
  sender: typeof webpush.sendNotification = webpush.sendNotification.bind(webpush)
): Promise<{ sent: number; removedDead: number; failed: number }> {
  let sent = 0;
  let removedDead = 0;
  let failed = 0;
  const serialized = JSON.stringify(payload);

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await sender(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          serialized
        );
        sent += 1;
      } catch (err: unknown) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await deleteDeadSubscription(sub.id);
          removedDead += 1;
        } else {
          failed += 1;
        }
      }
    })
  );

  return { sent, removedDead, failed };
}
