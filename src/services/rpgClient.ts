import { supabase, ensureActiveSupabaseSession } from './supabaseClient';
import type { HunterProgressSummary, XpLedgerEntry } from '../utils/rpgEngine';
import { executeServiceCall, type ServiceResult } from './serviceResult';

async function getBearerToken(): Promise<string | null> {
  if (!supabase) return null;
  const authCheck = await ensureActiveSupabaseSession({
    requireUserMatch: false,
    leewaySeconds: 30,
    client: supabase,
  });
  return authCheck.valid ? authCheck.accessToken : null;
}

export interface ServerRpgSnapshot {
  progress: HunterProgressSummary;
  ledger: XpLedgerEntry[];
  profile: {
    equipped_title?: string;
    unlocked_cosmetics?: string[];
  };
}

export async function fetchServerRpgSnapshot(): Promise<ServerRpgSnapshot | null> {
  const token = await getBearerToken();
  if (!token) return null;
  try {
    const res = await fetch('/api/rpg/progression', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    return (await res.json()) as ServerRpgSnapshot;
  } catch {
    return null;
  }
}

export async function postServerRpgAction(payload: Record<string, unknown>): Promise<ServerRpgSnapshot | null> {
  const token = await getBearerToken();
  if (!token) return null;
  try {
    const res = await fetch('/api/rpg/progression', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    return (await res.json()) as ServerRpgSnapshot;
  } catch {
    return null;
  }
}

export const fetchServerRpgSnapshotSafe = (): Promise<ServiceResult<ServerRpgSnapshot | null>> =>
  executeServiceCall('Fetch RPG progress', () => fetchServerRpgSnapshot());

export const postServerRpgActionSafe = (
  payload: Record<string, unknown>
): Promise<ServiceResult<ServerRpgSnapshot | null>> =>
  executeServiceCall('Update RPG progress', () => postServerRpgAction(payload));
