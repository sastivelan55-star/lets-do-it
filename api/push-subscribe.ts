import { getServerEnv, supabaseServiceFetch, verifySupabaseJwt } from './_lib/push.js';
import { applyCorsToNodeResponse } from './_lib/cors.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  const cors = applyCorsToNodeResponse(req, res, 'GET, POST, PATCH, DELETE, OPTIONS');
  if (cors.handled) return;

  const auth = await verifySupabaseJwt(req?.headers?.authorization);
  if (!auth) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  try {
    if (req.method === 'GET') {
      const [subsRes, prefsRes] = await Promise.all([
        supabaseServiceFetch(
          `push_subscriptions?user_id=eq.${encodeURIComponent(auth.userId)}&select=id,endpoint,device_name,user_agent,created_at,last_used_at&order=created_at.desc`
        ),
        supabaseServiceFetch(
          `notification_preferences?user_id=eq.${encodeURIComponent(auth.userId)}&select=*`
        ),
      ]);
      const devices = subsRes.ok ? await subsRes.json() : [];
      const prefsList = prefsRes.ok ? await prefsRes.json() : [];
      return res.status(200).json({
        vapidPublicKey: getServerEnv('VAPID_PUBLIC_KEY') || getServerEnv('VITE_VAPID_PUBLIC_KEY') || '',
        devices,
        preferences: (Array.isArray(prefsList) && prefsList[0]) || {
          user_id: auth.userId,
          push_enabled: false,
          email_enabled: false,
          due_enabled: true,
          custom_enabled: true,
          overdue_enabled: true,
          daily_briefing_enabled: true,
          quiet_hours_start: '22:00',
          quiet_hours_end: '07:00',
          timezone: 'UTC',
          daily_briefing_time: '08:00',
        },
      });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
      const subscription = body.subscription;
      if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
        return res.status(400).json({ error: 'Invalid push subscription payload.' });
      }
      const upsertRes = await supabaseServiceFetch('push_subscriptions?on_conflict=endpoint', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: [
          {
            user_id: auth.userId,
            endpoint: String(subscription.endpoint),
            p256dh: String(subscription.keys.p256dh),
            auth: String(subscription.keys.auth),
            device_name: body.deviceName ? String(body.deviceName).slice(0, 120) : 'Browser Device',
            user_agent: String(req.headers['user-agent'] || '').slice(0, 250),
            last_used_at: new Date().toISOString(),
          },
        ],
      });
      if (!upsertRes.ok) {
        return res.status(500).json({ error: 'Failed to save push subscription.' });
      }
      // Enable push_enabled automatically on first subscription
      await supabaseServiceFetch('notification_preferences?on_conflict=user_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates' },
        body: [
          {
            user_id: auth.userId,
            push_enabled: true,
            timezone: body.timezone ? String(body.timezone) : 'UTC',
            updated_at: new Date().toISOString(),
          },
        ],
      });
      const saved = await upsertRes.json();
      if (!Array.isArray(saved) || !saved[0]) throw new Error('Missing saved subscription');
      return res.status(200).json({ success: true, device: saved[0] });
    }

    if (req.method === 'PATCH') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
      const prefPayload = {
        user_id: auth.userId,
        push_enabled: Boolean(body.push_enabled),
        email_enabled: Boolean(body.email_enabled),
        due_enabled: body.due_enabled !== false,
        custom_enabled: body.custom_enabled !== false,
        overdue_enabled: body.overdue_enabled !== false,
        daily_briefing_enabled: body.daily_briefing_enabled !== false,
        quiet_hours_start: body.quiet_hours_start || '22:00',
        quiet_hours_end: body.quiet_hours_end || '07:00',
        timezone: body.timezone || 'UTC',
        daily_briefing_time: body.daily_briefing_time || '08:00',
        updated_at: new Date().toISOString(),
      };
      const prefRes = await supabaseServiceFetch('notification_preferences?on_conflict=user_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: [prefPayload],
      });
      if (!prefRes.ok) {
        return res.status(500).json({ error: 'Failed to update notification preferences.' });
      }
      const rows = await prefRes.json();
      if (!Array.isArray(rows) || !rows[0]) throw new Error('Missing saved preferences');
      return res.status(200).json({ success: true, preferences: rows[0] });
    }

    if (req.method === 'DELETE') {
      const id = String(req.query?.id || (typeof req.body === 'object' ? req.body?.id : '') || '');
      if (!id) {
        return res.status(400).json({ error: 'Device subscription id is required.' });
      }
      await supabaseServiceFetch(
        `push_subscriptions?id=eq.${encodeURIComponent(id)}&user_id=eq.${encodeURIComponent(auth.userId)}`,
        { method: 'DELETE' }
      );
      return res.status(200).json({ success: true });
    }

    return res.status(405).json({ error: 'Method not allowed.' });
  } catch {
    return res.status(500).json({ error: 'Notification subscription error.' });
  }
}
