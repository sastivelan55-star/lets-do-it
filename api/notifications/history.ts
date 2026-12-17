import crypto from 'node:crypto';
import { supabaseServiceFetch, verifySupabaseJwt } from '../_lib/push.js';
import { applyCorsToNodeResponse } from '../_lib/cors.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  const cors = applyCorsToNodeResponse(req, res, 'GET, POST, PATCH, OPTIONS');
  if (cors.handled) return;

  const auth = await verifySupabaseJwt(req?.headers?.authorization);
  if (!auth) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  try {
    if (req.method === 'GET') {
      const listRes = await supabaseServiceFetch(
        `notifications?user_id=eq.${encodeURIComponent(
          auth.userId
        )}&select=*&order=created_at.desc&limit=50`
      );
      const notifications = listRes.ok ? await listRes.json() : [];
      return res.status(200).json({ notifications });
    }

    if (req.method === 'PATCH') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
      const nowIso = new Date().toISOString();
      if (body.markAll) {
        await supabaseServiceFetch(
          `notifications?user_id=eq.${encodeURIComponent(auth.userId)}&read_at=is.null`,
          { method: 'PATCH', body: { read_at: nowIso } }
        );
        return res.status(200).json({ success: true });
      }
      if (body.id) {
        await supabaseServiceFetch(
          `notifications?id=eq.${encodeURIComponent(String(body.id))}&user_id=eq.${encodeURIComponent(
            auth.userId
          )}`,
          { method: 'PATCH', body: { read_at: nowIso } }
        );
        return res.status(200).json({ success: true });
      }
      return res.status(400).json({ error: 'Notification id or markAll flag is required.' });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
      const taskId = typeof body.taskId === 'string' ? body.taskId.trim() : '';
      const remindAt = typeof body.remindAt === 'string' ? body.remindAt.trim() : '';
      if (!taskId || !remindAt || Number.isNaN(Date.parse(remindAt))) {
        return res.status(400).json({ error: 'Valid taskId and remindAt ISO date are required.' });
      }
      const nowIso = new Date().toISOString();
      const isoRemind = new Date(remindAt).toISOString();
      const dueDatePart = isoRemind.slice(0, 10);

      if (!body.snooze) {
        await supabaseServiceFetch(
          `tasks?id=eq.${encodeURIComponent(taskId)}&user_id=eq.${encodeURIComponent(auth.userId)}`,
          {
            method: 'PATCH',
            body: {
              due_date: dueDatePart,
              reminder_date: dueDatePart,
              reminder_time: isoRemind.slice(11, 16),
              reminder_enabled: true,
              updated_at: nowIso,
            },
          }
        );
      }

      // Cancel old pending reminders and insert new scheduled/snoozed reminder
      await supabaseServiceFetch(
        `reminders?task_id=eq.${encodeURIComponent(taskId)}&user_id=eq.${encodeURIComponent(
          auth.userId
        )}&status=in.(pending,snoozed)`,
        { method: 'PATCH', body: { status: 'cancelled', updated_at: nowIso } }
      );

      await supabaseServiceFetch('reminders', {
        method: 'POST',
        body: [
          {
            id: crypto.randomUUID(),
            task_id: taskId,
            user_id: auth.userId,
            remind_at: isoRemind,
            type: body.type === 'due' ? 'due' : 'custom',
            recurrence_rule: 'none',
            status: body.snooze ? 'snoozed' : 'pending',
            snoozed_until: body.snooze ? isoRemind : null,
            created_at: nowIso,
            updated_at: nowIso,
          },
        ],
      });

      return res.status(200).json({ success: true, remindAt: isoRemind });
    }

    return res.status(405).json({ error: 'Method not allowed.' });
  } catch {
    return res.status(500).json({ error: 'Notification history error.' });
  }
}
