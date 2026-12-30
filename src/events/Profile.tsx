import { useState } from 'react';
import { Copy } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useEvents } from './EventsContext';

const fields = [
  'Full name',
  'College',
  'Department',
  'Academic year',
  'Email',
  'Phone',
  'GitHub',
  'LinkedIn',
  'Portfolio',
  'Short biography',
  'Team name',
  'Team members',
];
const bytes = new TextEncoder();
async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey('raw', bytes.encode(password), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}
export default function Profile({ onTeam }: { onTeam: (team: string, members: string) => void }) {
  const { user } = useAuth();
  const key = useEvents()!.key + '.participation-profile';
  const [info, change] = useState<Record<string, string>>({
    'Full name': user?.user_metadata?.full_name || user?.user_metadata?.name || '',
    Email: user?.email || '',
    Phone: user?.phone || '',
  });
  const [password, set] = useState(''),
    [message, tell] = useState(''),
    [busy, wait] = useState(false);
  const [locked, lock] = useState(() => !!localStorage.getItem(key));
  async function submit() {
    if (password.length < 12) return tell('Use at least 12 characters.');
    wait(true);
    try {
      if (locked) {
        const stored = JSON.parse(localStorage.getItem(key)!);
        const decrypted = await crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: new Uint8Array(stored.iv) },
          await derive(password, new Uint8Array(stored.salt)),
          new Uint8Array(stored.data),
        );
        change(JSON.parse(new TextDecoder().decode(decrypted)));
        lock(false);
        tell('Unlocked for this editor.');
      } else {
        const salt = crypto.getRandomValues(new Uint8Array(16)),
          iv = crypto.getRandomValues(new Uint8Array(12));
        const data = await crypto.subtle.encrypt(
          { name: 'AES-GCM', iv },
          await derive(password, salt),
          bytes.encode(JSON.stringify(info)),
        );
        localStorage.setItem(
          key,
          JSON.stringify({ salt: [...salt], iv: [...iv], data: [...new Uint8Array(data)] }),
        );
        tell('Encrypted profile saved on this device.');
      }
      set('');
    } catch {
      tell('Check your passphrase and device storage.');
    } finally {
      wait(false);
    }
  }
  return (
    <details className="ev-panel">
      <summary>Participation profile</summary>
      <small>
        Optional · saved encrypted on this device only. Use a separate passphrase. No automatic form
        submission.
      </small>
      {!locked && (
        <>
          <div className="ev-fields">
            {fields.map((k) => (
              <div key={k}>
                <label>
                  {k}
                  <input
                    value={info[k] || ''}
                    onChange={(e) => change({ ...info, [k]: e.target.value })}
                  />
                </label>
                <button
                  disabled={!info[k]}
                  aria-label={'Copy ' + k}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(info[k]);
                      tell(k + ' copied.');
                    } catch {
                      tell('Select and copy the field manually.');
                    }
                  }}
                >
                  <Copy />
                  Copy
                </button>
              </div>
            ))}
          </div>
          <button
            disabled={!info['Team name'] && !info['Team members']}
            onClick={() => onTeam(info['Team name'] || '', info['Team members'] || '')}
          >
            Use team in event
          </button>
        </>
      )}
      <label>
        Profile passphrase
        <input
          type="password"
          autoComplete="off"
          value={password}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <button disabled={busy} onClick={submit}>
        {locked ? 'Unlock profile' : 'Save profile'}
      </button>
      <button
        disabled={busy}
        onClick={() => {
          if (confirm('Remove the saved profile from this device?')) {
            localStorage.removeItem(key);
            lock(false);
            change({});
            set('');
            tell('Profile removed.');
          }
        }}
      >
        Remove profile
      </button>
      <p role="status">{message}</p>
    </details>
  );
}
