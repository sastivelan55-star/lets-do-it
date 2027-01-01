import { useEffect, useState } from 'react';
import { EyeOff, Fingerprint, KeyRound, Lock, ShieldAlert, X } from 'lucide-react';
import type { Note } from '../../../types';
import {
  detectNoteLockCapabilities,
  verifyOrEnrollPlatformPasskey,
  verifySupabasePasswordReauth,
  type NoteLockCapabilities,
} from '../../../services/noteLockService';

interface NoteUnlockModalProps {
  mode: 'unlock' | 'configure';
  note: Note | null;
  isAuthenticated: boolean;
  userEmail?: string;
  existingCredentialId?: string;
  onUnlockSuccess: (note: Note, newCredentialId?: string) => void;
  onUpdateLockState: (note: Note, locked: boolean, newCredentialId?: string) => Promise<void> | void;
  onFallbackHidePreview: (note: Note) => Promise<void> | void;
  onClose: () => void;
}

export default function NoteUnlockModal({
  mode,
  note,
  isAuthenticated,
  userEmail,
  existingCredentialId,
  onUnlockSuccess,
  onUpdateLockState,
  onFallbackHidePreview,
  onClose,
}: NoteUnlockModalProps) {
  const [caps, setCaps] = useState<NoteLockCapabilities | null>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!note) return;
    setPassword('');
    setError('');
    let active = true;
    void detectNoteLockCapabilities({
      isAuthenticated,
      hasEmail: Boolean(userEmail),
    }).then((detected) => {
      if (active) setCaps(detected);
    });
    return () => {
      active = false;
    };
  }, [note, isAuthenticated, userEmail]);

  if (!note) return null;

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userEmail) return;
    setLoading(true);
    setError('');
    const res = await verifySupabasePasswordReauth(userEmail, password);
    setLoading(false);
    if (!res.ok) {
      setError(res.error || 'Authentication failed');
      return;
    }
    if (mode === 'unlock') {
      onUnlockSuccess(note);
    } else {
      await onUpdateLockState(note, !note.isLocked);
    }
    onClose();
  };

  const handlePasskey = async () => {
    setLoading(true);
    setError('');
    const res = await verifyOrEnrollPlatformPasskey({
      existingCredentialId,
      userName: userEmail || 'orbit-user',
    });
    setLoading(false);
    if (!res.ok) {
      setError(res.error || 'Passkey check failed.');
      return;
    }
    if (mode === 'unlock') {
      onUnlockSuccess(note, res.credentialId);
    } else {
      await onUpdateLockState(note, !note.isLocked, res.credentialId);
    }
    onClose();
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={mode === 'unlock' ? 'Unlock Note' : 'Note Lock Protection'} onClick={onClose}>
      <div className="notes-customizer-modal" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
        <div className="notes-drawer-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Lock size={16} color="var(--accent)" aria-hidden="true" />
            <h2 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700 }}>
              {mode === 'unlock'
                ? 'Authenticate to View Protected Note'
                : note.isLocked
                  ? 'Remove Note Lock'
                  : 'Enable Note Authentication Lock'}
            </h2>
          </div>
          <button type="button" className="btn btn-ghost btn-icon" aria-label="Close" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="notes-drawer-body">
          {error && (
            <div className="alert alert-error" role="alert" style={{ marginBottom: '0.75rem' }}>
              {error}
            </div>
          )}

          {!caps ? (
            <p className="notes-pref-help">Checking available authentication methods…</p>
          ) : !caps.canLockNotes ? (
            <div className="notes-pref-group">
              <div className="notes-privacy-legend">
                <ShieldAlert size={16} aria-hidden="true" />
                <div>
                  <strong>Authentication Lock Unavailable Here</strong>
                  <p>{caps.reasonIfUnavailable}</p>
                </div>
              </div>
              {mode === 'configure' && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={async () => {
                    await onFallbackHidePreview(note);
                    onClose();
                  }}
                >
                  <EyeOff size={13} aria-hidden="true" />
                  <span>Use Visual Hide Preview Instead</span>
                </button>
              )}
            </div>
          ) : (
            <div className="notes-pref-group">
              {caps.supportsAccountPasswordReauth && (
                <form onSubmit={(e) => void handlePasswordSubmit(e)} className="notes-pref-group">
                  <label htmlFor="note-reauth-pass" className="notes-pref-label">
                    <KeyRound size={12} style={{ display: 'inline', marginRight: 5 }} />
                    Verify Orbit Account Password ({userEmail})
                  </label>
                  <input
                    id="note-reauth-pass"
                    type="password"
                    className="input"
                    placeholder="Enter your account password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoFocus
                  />
                  <button type="submit" className="btn btn-primary btn-sm" disabled={loading || !password}>
                    {loading
                      ? 'Verifying…'
                      : mode === 'unlock'
                        ? 'Unlock Note'
                        : note.isLocked
                          ? 'Verify & Remove Lock'
                          : 'Verify & Lock Note'}
                  </button>
                </form>
              )}

              {caps.supportsWebAuthnPlatform && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={loading}
                  onClick={() => void handlePasskey()}
                >
                  <Fingerprint size={14} aria-hidden="true" />
                  <span>
                    {existingCredentialId
                      ? 'Verify with Device Biometric / Passkey'
                      : 'Set Up & Verify Device Passkey'}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
