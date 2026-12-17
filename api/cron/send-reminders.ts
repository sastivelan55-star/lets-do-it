import crypto from 'node:crypto';
import {
  computeNextRecurrence,
  configureVapid,
  deliverPushToSubscriptions,
  getServerEnv,
  isReminderTypeAllowed,
  isWithinQuietHours,
  signNotificationActionToken,
  supabaseServiceFetch,
  type NotificationPreferencesRecord,
  type PushSubscriptionRecord,
  type RecurrenceRule,
  type ReminderType,
} from '../_lib/push.js';
import { applyCorsToNodeResponse } from '../_lib/cors.js';

interface ReminderRow {
  id: string;
  task_id: string | null;
  user_id: string;
  remind_at: string;
  type: ReminderType;
  recurrence_rule: RecurrenceRule;
  status: string;
}

function isAuthorizedCron(req: any): boolean {
  const secret = getServerEnv('CRON_SECRET');
  if (!secret) return false;
  const authHeader = String(req?.headers?.authorization || '');
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const altHeader = String(req?.headers?.['x-cron-secret'] || '').trim();
  const candidate = bearer || altHeader;
  if (!candidate) return false;
  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(secret, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export default async function handler(req: any, res: any) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  const cors = applyCorsToNodeResponse(req, res, 'GET, POST, OPTIONS');
  if (cors.handled) return;

  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  if (!isAuthorizedCron(req)) {
    return res.status(401).json({ error: 'Unauthorized cron request.' });
  }

  if (!configureVapid()) {
    return res.status(500).json({ error: 'VAPID keys are not configured.' });
  }

  const now = new Date();
  const nowIso = now.toISOString();

  try {
    // 1. Fetch due pending/snoozed reminders
    const dueRes = await supabaseServiceFetch(
      `reminders?status=in.(pending,snoozed)&remind_at=lte.${encodeURIComponent(
        nowIso
      )}&select=*&limit=100`
    );
    if (!dueRes.ok) {
      return res.status(500).json({ error: 'Failed to query due reminders.' });
    }
    const candidates = (await dueRes.json()) as ReminderRow[];
    let processed = 0;
    let pushed = 0;
    let deadRemoved = 0;
    let skippedQuietOrDisabled = 0;

    for (const rem of candidates) {
      // Idempotently claim this reminder so concurrent cron invocations never double-send
      const claimRes = await supabaseServiceFetch(
        `reminders?id=eq.${encodeURIComponent(rem.id)}&status=in.(pending,snoozed)`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: { status: 'sent', sent_at: nowIso, updated_at: nowIso },
        }
      );
      if (!claimRes.ok) continue;
      const claimed = (await claimRes.json()) as ReminderRow[];
      if (!Array.isArray(claimed) || claimed.length === 0) continue; // Already claimed concurrently
      processed += 1;

      // Schedule next occurrence immediately if recurring
      const nextIso = computeNextRecurrence(rem.remind_at, rem.recurrence_rule);
      if (nextIso) {
        await supabaseServiceFetch('reminders', {
          method: 'POST',
          body: [
            {
              id: crypto.randomUUID(),
              task_id: rem.task_id,
              user_id: rem.user_id,
              remind_at: nextIso,
              type: rem.type,
              recurrence_rule: rem.recurrence_rule,
              status: 'pending',
              created_at: nowIso,
              updated_at: nowIso,
            },
          ],
        });
      }

      // Check user's preferences & quiet hours
      const prefRes = await supabaseServiceFetch(
        `notification_preferences?user_id=eq.${encodeURIComponent(rem.user_id)}&select=*`
      );
      const prefRows = prefRes.ok ? ((await prefRes.json()) as NotificationPreferencesRecord[]) : [];
      const prefs = prefRows[0] || null;

      if (
        !isReminderTypeAllowed(prefs, rem.type) ||
        (prefs && isWithinQuietHours(now, prefs.quiet_hours_start, prefs.quiet_hours_end, prefs.timezone))
      ) {
        skippedQuietOrDisabled += 1;
        continue;
      }

      // Lookup task title if linked
      let taskTitle = 'Life OS Reminder';
      let notifBody = 'Scheduled task reminder';
      if (rem.task_id) {
        const taskRes = await supabaseServiceFetch(
          `tasks?id=eq.${encodeURIComponent(rem.task_id)}&user_id=eq.${encodeURIComponent(
            rem.user_id
          )}&select=title,due_date,priority`
        );
        const taskRows = taskRes.ok ? ((await taskRes.json()) as Array<{ title?: string; due_date?: string }>) : [];
        if (taskRows[0]?.title) {
          taskTitle = taskRows[0].title;
          notifBody =
            rem.type === 'overdue'
              ? 'Overdue task'
              : taskRows[0].due_date
                ? `Due ${taskRows[0].due_date}`
                : 'Due reminder';
        }
      } else if (rem.type === 'daily_briefing') {
        taskTitle = 'Daily Life OS Briefing';
        notifBody = "Review today's missions and schedule.";
      }

      // Record in notifications history
      await supabaseServiceFetch('notifications', {
        method: 'POST',
        body: [
          {
            id: crypto.randomUUID(),
            user_id: rem.user_id,
            task_id: rem.task_id,
            title: taskTitle,
            body: notifBody,
            type: rem.type,
            created_at: nowIso,
          },
        ],
      });

      // Count unread notifications
      const unreadRes = await supabaseServiceFetch(
        `notifications?user_id=eq.${encodeURIComponent(rem.user_id)}&read_at=is.null&select=id`
      );
      const unreadRows = unreadRes.ok ? ((await unreadRes.json()) as Array<{ id: string }>) : [];
      const unreadCount = unreadRows.length || 1;

      // Issue single-use signed action token when task_id exists
      let actionToken: string | undefined;
      if (rem.task_id) {
        const jti = crypto.randomUUID();
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
        await supabaseServiceFetch('notification_action_tokens', {
          method: 'POST',
          body: [
            {
              jti,
              user_id: rem.user_id,
              task_id: rem.task_id,
              expires_at: expiresAt,
            },
          ],
        });
        actionToken = signNotificationActionToken({ jti, userId: rem.user_id, taskId: rem.task_id });
      }

      // Fetch active push subscriptions for user
      const subRes = await supabaseServiceFetch(
        `push_subscriptions?user_id=eq.${encodeURIComponent(rem.user_id)}&select=*`
      );
      const subs = subRes.ok ? ((await subRes.json()) as PushSubscriptionRecord[]) : [];
      if (subs.length === 0) continue;

      const delivery = await deliverPushToSubscriptions(
        subs,
        {
          title: taskTitle,
          body: notifBody,
          taskId: rem.task_id,
          unreadCount,
          actionToken,
          type: rem.type,
        },
        async (deadId) => {
          await supabaseServiceFetch(`push_subscriptions?id=eq.${encodeURIComponent(deadId)}`, {
            method: 'DELETE',
          });
        }
      );
      pushed += delivery.sent;
      deadRemoved += delivery.removedDead;
    }

    return res.status(200).json({
      success: true,
      processed,
      pushed,
      deadRemoved,
      skippedQuietOrDisabled,
    });
  } catch {
    return res.status(500).json({ error: 'Reminder scheduler execution failed.' });
  }
}
