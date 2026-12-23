import {
  supabaseServiceFetch,
  verifyNotificationActionToken,
} from '../_lib/push.js';
import { applyCorsToNodeResponse } from '../_lib/cors.js';

export async function handleCompleteFromNotification(body: {
  taskId?: string;
  actionToken?: string;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const taskId = typeof body?.taskId === 'string' ? body.taskId.trim() : '';
  const actionToken = typeof body?.actionToken === 'string' ? body.actionToken.trim() : '';
  if (!taskId || !actionToken) {
    return { status: 400, body: { error: 'taskId and actionToken are required.' } };
  }

  const verified = verifyNotificationActionToken(actionToken, taskId);
  if (verified.valid === false) {
    return { status: 401, body: { error: verified.reason } };
  }

  const { jti, userId } = verified.payload;

  // Enforce single-use atomically: update only if used_at IS NULL
  const nowIso = new Date().toISOString();
  const claimRes = await supabaseServiceFetch(
    `notification_action_tokens?jti=eq.${encodeURIComponent(jti)}&user_id=eq.${encodeURIComponent(
      userId
    )}&task_id=eq.${encodeURIComponent(taskId)}&used_at=is.null`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: { used_at: nowIso },
    }
  );
  if (!claimRes.ok) {
    return { status: 500, body: { error: 'Could not verify action token state.' } };
  }
  const claimed = (await claimRes.json()) as Array<{ jti: string }>;
  if (!Array.isArray(claimed) || claimed.length === 0) {
    return { status: 409, body: { error: 'Action token has already been used or does not exist.' } };
  }

  // Mark the task complete in PostgreSQL scoped to owner userId
  const taskRes = await supabaseServiceFetch(
    `tasks?id=eq.${encodeURIComponent(taskId)}&user_id=eq.${encodeURIComponent(userId)}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: {
        status: 'completed',
        completed_at: nowIso,
        updated_at: nowIso,
      },
    }
  );
  if (!taskRes.ok) {
    return { status: 500, body: { error: 'Failed to update task completion status.' } };
  }

  // Cancel any pending reminders for this completed task
  await supabaseServiceFetch(
    `reminders?task_id=eq.${encodeURIComponent(taskId)}&user_id=eq.${encodeURIComponent(
      userId
    )}&status=in.(pending,snoozed)`,
    {
      method: 'PATCH',
      body: { status: 'cancelled', updated_at: nowIso },
    }
  );

  return { status: 200, body: { success: true, taskId, completedAt: nowIso } };
}

export default async function handler(req: any, res: any) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  const cors = applyCorsToNodeResponse(req, res, 'GET, POST, OPTIONS');
  if (cors.handled) return;

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const result = await handleCompleteFromNotification(body);
    return res.status(result.status).json(result.body);
  } catch {
    return res.status(500).json({ error: 'Internal server error.' });
  }
}
