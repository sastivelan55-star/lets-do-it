import crypto from 'node:crypto';
import { supabaseServiceFetch, verifySupabaseJwt } from '../_lib/push.js';
import { applyCorsToNodeResponse } from '../_lib/cors.js';
import {
  computeHunterProgress,
  getTaskRewardValues,
  HUNTER_ACHIEVEMENTS,
  COSMETIC_CATALOG,
  type XpLedgerEntry,
} from '../../src/utils/rpgEngine.js';

interface DbTaskRow {
  id: string;
  user_id: string;
  title: string;
  priority?: string;
  status?: string;
  is_routine?: boolean;
  recurring?: string;
  completed_at?: string;
}

function mapDbLedgerRow(row: {
  id: string;
  user_id: string;
  source_key: string;
  source_type: XpLedgerEntry['sourceType'];
  task_id?: string | null;
  xp_delta: number;
  gold_delta: number;
  reason: string;
  created_at: string;
}): XpLedgerEntry {
  return {
    id: row.id,
    userId: row.user_id,
    sourceKey: row.source_key,
    sourceType: row.source_type,
    taskId: row.task_id ?? undefined,
    xpDelta: row.xp_delta,
    goldDelta: row.gold_delta,
    reason: row.reason,
    createdAt: row.created_at,
  };
}

export async function insertIdempotentLedgerRow(params: {
  userId: string;
  sourceKey: string;
  sourceType: XpLedgerEntry['sourceType'];
  taskId?: string;
  xpDelta: number;
  goldDelta: number;
  reason: string;
}): Promise<{ inserted: boolean; row?: XpLedgerEntry }> {
  const res = await supabaseServiceFetch('xp_ledger?on_conflict=user_id,source_key', {
    method: 'POST',
    headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
    body: [
      {
        id: crypto.randomUUID(),
        user_id: params.userId,
        source_key: params.sourceKey,
        source_type: params.sourceType,
        task_id: params.taskId ?? null,
        xp_delta: params.xpDelta,
        gold_delta: params.goldDelta,
        reason: params.reason,
      },
    ],
  });
  if (!res.ok) return { inserted: false };
  const rows = (await res.json()) as Array<{
    id: string;
    user_id: string;
    source_key: string;
    source_type: XpLedgerEntry['sourceType'];
    task_id?: string | null;
    xp_delta: number;
    gold_delta: number;
    reason: string;
    created_at: string;
  }>;
  if (!Array.isArray(rows) || rows.length === 0) return { inserted: false };
  return { inserted: true, row: mapDbLedgerRow(rows[0]) };
}

export async function fetchUserRpgSnapshot(userId: string) {
  const [ledgerRes, profileRes, achRes] = await Promise.all([
    supabaseServiceFetch(
      `xp_ledger?user_id=eq.${encodeURIComponent(userId)}&select=*&order=created_at.desc&limit=200`
    ),
    supabaseServiceFetch(
      `hunter_profiles?user_id=eq.${encodeURIComponent(userId)}&select=*`
    ),
    supabaseServiceFetch(
      `hunter_achievements?user_id=eq.${encodeURIComponent(userId)}&select=*`
    ),
  ]);

  const rawLedger = ledgerRes.ok ? ((await ledgerRes.json()) as any[]) : [];
  const ledger = rawLedger.map(mapDbLedgerRow);
  const progress = computeHunterProgress(ledger);
  const profileRows = profileRes.ok ? ((await profileRes.json()) as any[]) : [];
  const achievements = achRes.ok ? ((await achRes.json()) as any[]) : [];

  return {
    profile: profileRows[0] || {
      user_id: userId,
      hunter_name: 'Hunter',
      total_xp: progress.totalXp,
      gold_balance: progress.goldBalance,
      best_streak: 0,
      equipped_title: 'Beginner',
      unlocked_cosmetics: [],
    },
    progress,
    ledger,
    achievements,
  };
}

export async function handleRpgPostAction(
  userId: string,
  body: Record<string, unknown>
): Promise<{ status: number; body: Record<string, unknown> }> {
  const action = String(body.action || '');

  if (action === 'complete_task') {
    const taskId = String(body.taskId || '').trim();
    const dateStr = typeof body.dateStr === 'string' ? body.dateStr.slice(0, 10) : '';
    if (!taskId) return { status: 400, body: { error: 'taskId is required.' } };

    // Verify task ownership in DB & fetch authoritative priority
    const taskRes = await supabaseServiceFetch(
      `tasks?id=eq.${encodeURIComponent(taskId)}&user_id=eq.${encodeURIComponent(userId)}&select=id,user_id,title,priority,status,is_routine,recurring`
    );
    if (!taskRes.ok) return { status: 500, body: { error: 'Failed to validate task.' } };
    const taskRows = (await taskRes.json()) as DbTaskRow[];
    const task = taskRows[0];
    if (!task) return { status: 404, body: { error: 'Task not found for user.' } };

    const isRecurring = Boolean(task.is_routine || (task.recurring && task.recurring !== 'none'));
    const sourceKey = isRecurring && dateStr ? `task:${task.id}:${dateStr}` : `task:${task.id}`;
    const rewards = getTaskRewardValues(task.priority as any);

    // Check before snapshot level
    const before = await fetchUserRpgSnapshot(userId);
    const { inserted } = await insertIdempotentLedgerRow({
      userId,
      sourceKey,
      sourceType: 'task',
      taskId: task.id,
      xpDelta: rewards.xp,
      goldDelta: rewards.gold,
      reason: `Completed: ${task.title}`,
    });

    const after = await fetchUserRpgSnapshot(userId);
    // Sync authoritative profile totals
    await supabaseServiceFetch('hunter_profiles?on_conflict=user_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates' },
      body: [
        {
          user_id: userId,
          total_xp: after.progress.totalXp,
          gold_balance: after.progress.goldBalance,
          updated_at: new Date().toISOString(),
        },
      ],
    });

    return {
      status: 200,
      body: {
        success: true,
        added: inserted,
        xpAwarded: inserted ? rewards.xp : 0,
        goldAwarded: inserted ? rewards.gold : 0,
        leveledUp: after.progress.level > before.progress.level,
        ...after,
      },
    };
  }

  if (action === 'reverse_task') {
    const taskId = String(body.taskId || '').trim();
    const dateStr = typeof body.dateStr === 'string' ? body.dateStr.slice(0, 10) : '';
    if (!taskId) return { status: 400, body: { error: 'taskId is required.' } };

    const snap = await fetchUserRpgSnapshot(userId);
    const candidateKeys = dateStr ? [`task:${taskId}:${dateStr}`, `task:${taskId}`] : [`task:${taskId}`];
    const earnedForKey = snap.ledger.filter((e) => candidateKeys.includes(e.sourceKey));
    const netXp = earnedForKey.reduce((s, e) => s + e.xpDelta, 0);
    const netGold = earnedForKey.reduce((s, e) => s + e.goldDelta, 0);

    if (netXp > 0 || netGold > 0) {
      await insertIdempotentLedgerRow({
        userId,
        sourceKey: `reversal:${candidateKeys[0]}:${Date.now()}`,
        sourceType: 'reversal',
        taskId,
        xpDelta: -netXp,
        goldDelta: -netGold,
        reason: 'Task reopened',
      });
    }

    const updated = await fetchUserRpgSnapshot(userId);
    await supabaseServiceFetch('hunter_profiles?on_conflict=user_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates' },
      body: [
        {
          user_id: userId,
          total_xp: updated.progress.totalXp,
          gold_balance: updated.progress.goldBalance,
          updated_at: new Date().toISOString(),
        },
      ],
    });
    return { status: 200, body: { success: true, reversed: netXp > 0, ...updated } };
  }

  if (action === 'claim_quest' || action === 'claim_raid' || action === 'claim_achievement') {
    const sourceKey = String(body.sourceKey || '').trim();
    const xp = Math.min(500, Math.max(0, Number(body.xp) || 0));
    const gold = Math.min(250, Math.max(0, Number(body.gold) || 0));
    const reason = String(body.reason || 'Progression reward').slice(0, 180);
    if (!sourceKey) return { status: 400, body: { error: 'sourceKey is required.' } };

    const sourceType =
      action === 'claim_quest'
        ? 'quest'
        : action === 'claim_raid'
          ? 'project_raid'
          : 'achievement';

    // Validate achievement exists in catalog when claiming achievement
    if (action === 'claim_achievement') {
      const achId = sourceKey.replace(/^achievement:/, '');
      const def = HUNTER_ACHIEVEMENTS.find((a) => a.id === achId);
      if (!def) return { status: 400, body: { error: 'Unknown achievement.' } };
    }

    const { inserted } = await insertIdempotentLedgerRow({
      userId,
      sourceKey,
      sourceType,
      xpDelta: xp,
      goldDelta: gold,
      reason,
    });
    const after = await fetchUserRpgSnapshot(userId);
    await supabaseServiceFetch('hunter_profiles?on_conflict=user_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates' },
      body: [
        {
          user_id: userId,
          total_xp: after.progress.totalXp,
          gold_balance: after.progress.goldBalance,
          updated_at: new Date().toISOString(),
        },
      ],
    });
    return { status: 200, body: { success: true, added: inserted, ...after } };
  }

  if (action === 'spend_cosmetic') {
    const cosmeticId = String(body.cosmeticId || '').trim();
    const item = COSMETIC_CATALOG.find((c) => c.id === cosmeticId);
    if (!item) return { status: 400, body: { error: 'Invalid cosmetic item.' } };

    const snap = await fetchUserRpgSnapshot(userId);
    if (snap.progress.goldBalance < item.costGold) {
      return { status: 400, body: { error: 'Insufficient Gold balance.' } };
    }

    const { inserted } = await insertIdempotentLedgerRow({
      userId,
      sourceKey: `cosmetic_spend:${item.id}`,
      sourceType: 'cosmetic_spend',
      xpDelta: 0,
      goldDelta: -item.costGold,
      reason: `Unlocked title: ${item.titleGrant}`,
    });

    const after = await fetchUserRpgSnapshot(userId);
    const unlocked = Array.isArray(after.profile.unlocked_cosmetics)
      ? Array.from(new Set([...after.profile.unlocked_cosmetics, item.id]))
      : [item.id];

    await supabaseServiceFetch('hunter_profiles?on_conflict=user_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates' },
      body: [
        {
          user_id: userId,
          total_xp: after.progress.totalXp,
          gold_balance: after.progress.goldBalance,
          equipped_title: item.titleGrant,
          unlocked_cosmetics: unlocked,
          updated_at: new Date().toISOString(),
        },
      ],
    });

    return { status: 200, body: { success: true, unlocked: inserted, ...after } };
  }

  return { status: 400, body: { error: 'Unsupported RPG action.' } };
}

export default async function handler(req: any, res: any) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  const cors = applyCorsToNodeResponse(req, res, 'GET, POST, OPTIONS');
  if (cors.handled) return;

  const auth = await verifySupabaseJwt(req?.headers?.authorization);
  if (!auth) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  try {
    if (req.method === 'GET') {
      const snapshot = await fetchUserRpgSnapshot(auth.userId);
      return res.status(200).json(snapshot);
    }
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
      const result = await handleRpgPostAction(auth.userId, body);
      return res.status(result.status).json(result.body);
    }
    return res.status(405).json({ error: 'Method not allowed.' });
  } catch {
    return res.status(500).json({ error: 'RPG progression service error.' });
  }
}
