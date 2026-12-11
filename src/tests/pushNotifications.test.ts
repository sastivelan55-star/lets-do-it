import { describe, it, expect, vi } from 'vitest';
import {
  computeNextRecurrence,
  deliverPushToSubscriptions,
  isReminderTypeAllowed,
  isWithinQuietHours,
  signNotificationActionToken,
  verifyNotificationActionToken,
  type NotificationPreferencesRecord,
  type PushSubscriptionRecord,
} from '../../api/_lib/push';

describe('Mobile Push Notifications, Recurrence, Quiet Hours & Security', () => {
  const SECRET = 'test-signing-secret-32-chars-minimum!!';

  it('signs and verifies single-use action tokens and rejects expired/tampered/mismatched tokens', () => {
    const token = signNotificationActionToken(
      { jti: 'tok-1', userId: 'user-1', taskId: 'task-abc', ttlSeconds: 300 },
      SECRET
    );

    const ok = verifyNotificationActionToken(token, 'task-abc', SECRET);
    expect(ok.valid).toBe(true);
    if (ok.valid) {
      expect(ok.payload.userId).toBe('user-1');
      expect(ok.payload.taskId).toBe('task-abc');
    }

    // Wrong taskId
    const wrongTask = verifyNotificationActionToken(token, 'task-other', SECRET);
    expect(wrongTask.valid).toBe(false);

    // Expired
    const expired = verifyNotificationActionToken(token, 'task-abc', SECRET, Math.floor(Date.now() / 1000) + 600);
    expect(expired.valid).toBe(false);

    // Tampered signature
    const tampered = `${token.slice(0, -3)}xxx`;
    expect(verifyNotificationActionToken(tampered, 'task-abc', SECRET).valid).toBe(false);
  });

  it('evaluates midnight-wrapping quiet hours accurately', () => {
    // 23:30 UTC inside 22:00 - 07:00
    expect(isWithinQuietHours(new Date('2026-12-11T23:30:00Z'), '22:00', '07:00', 'UTC')).toBe(true);
    // 12:00 UTC outside 22:00 - 07:00
    expect(isWithinQuietHours(new Date('2026-12-11T12:00:00Z'), '22:00', '07:00', 'UTC')).toBe(false);
    // 06:15 UTC inside 22:00 - 07:00
    expect(isWithinQuietHours(new Date('2026-12-11T06:15:00Z'), '22:00', '07:00', 'UTC')).toBe(true);
  });

  it('enforces push_enabled and per-type preference toggles', () => {
    const prefs: NotificationPreferencesRecord = {
      user_id: 'u1',
      push_enabled: true,
      email_enabled: false,
      due_enabled: true,
      custom_enabled: false,
      overdue_enabled: true,
      daily_briefing_enabled: true,
      quiet_hours_start: '22:00',
      quiet_hours_end: '07:00',
      timezone: 'UTC',
      daily_briefing_time: '08:00',
    };
    expect(isReminderTypeAllowed(prefs, 'due')).toBe(true);
    expect(isReminderTypeAllowed(prefs, 'custom')).toBe(false);
    expect(isReminderTypeAllowed({ ...prefs, push_enabled: false }, 'due')).toBe(false);
  });

  it('computes next recurrence dates for daily, weekly, monthly, and none', () => {
    expect(computeNextRecurrence('2026-12-11T09:00:00.000Z', 'none')).toBeNull();
    expect(computeNextRecurrence('2026-12-11T09:00:00.000Z', 'daily')).toBe('2026-12-12T09:00:00.000Z');
    expect(computeNextRecurrence('2026-12-11T09:00:00.000Z', 'weekly')).toBe('2026-12-18T09:00:00.000Z');
    expect(computeNextRecurrence('2026-12-11T09:00:00.000Z', 'monthly')).toBe('2027-01-11T09:00:00.000Z');
  });

  it('removes dead 404/410 subscriptions during web-push delivery', async () => {
    const subs: PushSubscriptionRecord[] = [
      { id: 's1', user_id: 'u1', endpoint: 'https://push.example/1', p256dh: 'k1', auth: 'a1' },
      { id: 's2', user_id: 'u1', endpoint: 'https://push.example/2', p256dh: 'k2', auth: 'a2' },
    ];
    const deleted: string[] = [];
    const mockSender = vi.fn(async (sub: { endpoint: string }) => {
      if (sub.endpoint.endsWith('/2')) {
        const err = new Error('Gone') as Error & { statusCode?: number };
        err.statusCode = 410;
        throw err;
      }
      return { statusCode: 201, body: '', headers: {} };
    }) as unknown as typeof import('web-push').sendNotification;

    const result = await deliverPushToSubscriptions(
      subs,
      { title: 'Test', body: 'Due now', taskId: 't1', unreadCount: 1, type: 'due' },
      async (id) => {
        deleted.push(id);
      },
      mockSender
    );

    expect(result.sent).toBe(1);
    expect(result.removedDead).toBe(1);
    expect(deleted).toEqual(['s2']);
  });
});
