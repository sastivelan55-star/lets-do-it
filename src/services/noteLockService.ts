import { getSupabase } from './supabaseClient';

export interface NoteLockCapabilities {
  canLockNotes: boolean;
  supportsAccountPasswordReauth: boolean;
  supportsWebAuthnPlatform: boolean;
  reasonIfUnavailable?: string;
}

// Strict in-memory only unlocked session map (noteId -> expiresAtMs).
// Never persisted in localStorage; cleared on reload, sign-out, lock-all, or backgrounding.
const unlockedNoteSessions = new Map<string, number>();
const unlockedFolderSessions = new Map<string, number>();

export function clearAllUnlockedNoteSessions(): void {
  unlockedNoteSessions.clear();
  unlockedFolderSessions.clear();
}

if (typeof window !== 'undefined') {
  window.addEventListener('lifeos:clear-note-cache', () => {
    clearAllUnlockedNoteSessions();
  });
}

export function markNoteUnlockedInMemory(noteId: string, timeoutMinutes: number): void {
  const ttlMs = timeoutMinutes > 0 ? timeoutMinutes * 60 * 1000 : Number.MAX_SAFE_INTEGER;
  unlockedNoteSessions.set(noteId, Date.now() + ttlMs);
}

export function markFolderUnlockedInMemory(folderId: string, timeoutMinutes: number): void {
  const ttlMs = timeoutMinutes > 0 ? timeoutMinutes * 60 * 1000 : Number.MAX_SAFE_INTEGER;
  unlockedFolderSessions.set(folderId, Date.now() + ttlMs);
}

export function isNoteUnlockedInMemory(noteId: string): boolean {
  const exp = unlockedNoteSessions.get(noteId);
  if (!exp) return false;
  if (Date.now() > exp) {
    unlockedNoteSessions.delete(noteId);
    return false;
  }
  return true;
}

export function isFolderUnlockedInMemory(folderId: string): boolean {
  const exp = unlockedFolderSessions.get(folderId);
  if (!exp) return false;
  if (Date.now() > exp) {
    unlockedFolderSessions.delete(folderId);
    return false;
  }
  return true;
}

export function getUnlockedCount(): number {
  const now = Date.now();
  let count = 0;
  for (const [id, exp] of unlockedNoteSessions.entries()) {
    if (now > exp) unlockedNoteSessions.delete(id);
    else count++;
  }
  for (const [id, exp] of unlockedFolderSessions.entries()) {
    if (now > exp) unlockedFolderSessions.delete(id);
    else count++;
  }
  return count;
}

export async function detectNoteLockCapabilities(options: {
  isAuthenticated: boolean;
  hasEmail: boolean;
}): Promise<NoteLockCapabilities> {
  let supportsWebAuthnPlatform = false;
  try {
    if (
      typeof window !== 'undefined' &&
      typeof PublicKeyCredential !== 'undefined' &&
      typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
    ) {
      supportsWebAuthnPlatform =
        await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
  } catch {
    supportsWebAuthnPlatform = false;
  }

  const supportsAccountPasswordReauth = Boolean(options.isAuthenticated && options.hasEmail);
  const canLockNotes = supportsAccountPasswordReauth || supportsWebAuthnPlatform;

  return {
    canLockNotes,
    supportsAccountPasswordReauth,
    supportsWebAuthnPlatform,
    reasonIfUnavailable: canLockNotes
      ? undefined
      : 'Sign in with an email account or enable device passkey biometrics to use authentication locking. Visual Hide Preview remains available.',
  };
}

/**
 * Genuine Supabase credential reauthentication check without storing passwords/PINs locally.
 */
export async function verifySupabasePasswordReauth(
  email: string,
  password: string
): Promise<{ ok: boolean; error?: string }> {
  const supabase = getSupabase();
  if (!supabase || !email || !password) {
    return { ok: false, error: 'Account authentication is unavailable offline.' };
  }
  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data?.session) {
      return { ok: false, error: 'Incorrect account password.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Unable to verify credentials right now.' };
  }
}

function bufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUint8Array(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export async function verifyOrEnrollPlatformPasskey(options: {
  existingCredentialId?: string;
  userName: string;
}): Promise<{ ok: boolean; credentialId?: string; error?: string }> {
  if (typeof navigator === 'undefined' || !navigator.credentials) {
    return { ok: false, error: 'Device passkey verification is unsupported in this browser.' };
  }
  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    if (options.existingCredentialId) {
      const credIdBytes = base64UrlToUint8Array(options.existingCredentialId);
      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge: challenge.buffer as ArrayBuffer,
          allowCredentials: [
            { id: credIdBytes.buffer as ArrayBuffer, type: 'public-key' },
          ],
          userVerification: 'required',
          timeout: 60000,
        },
      });
      if (!assertion) return { ok: false, error: 'Verification cancelled.' };
      return { ok: true, credentialId: options.existingCredentialId };
    } else {
      const userIdBytes = crypto.getRandomValues(new Uint8Array(16));
      const created = (await navigator.credentials.create({
        publicKey: {
          challenge: challenge.buffer as ArrayBuffer,
          rp: { name: 'ORBIT Life OS' },
          user: {
            id: userIdBytes.buffer as ArrayBuffer,
            name: options.userName || 'orbit-user',
            displayName: options.userName || 'ORBIT User',
          },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required',
          },
          timeout: 60000,
        },
      })) as PublicKeyCredential | null;

      if (!created) return { ok: false, error: 'Passkey setup cancelled.' };
      return { ok: true, credentialId: bufferToBase64Url(created.rawId) };
    }
  } catch {
    return { ok: false, error: 'Platform biometric/passkey check was cancelled or failed.' };
  }
}
