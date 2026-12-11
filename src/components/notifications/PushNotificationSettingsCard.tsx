import { useEffect, useState } from 'react';
import { Bell, Smartphone, Trash2, CheckCircle2, AlertCircle, Share } from 'lucide-react';
import {
  fetchPushState,
  isIosSafariWithoutPwa,
  isPushSupported,
  removePushDevice,
  subscribeBrowserToPush,
  updateNotificationPreferences,
  type NotificationPreferences,
  type RegisteredPushDevice,
} from '../../services/pushClient';

const DEFAULT_PREFS: NotificationPreferences = {
  push_enabled: false,
  email_enabled: false,
  due_enabled: true,
  custom_enabled: true,
  overdue_enabled: true,
  daily_briefing_enabled: true,
  quiet_hours_start: '22:00',
  quiet_hours_end: '07:00',
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  daily_briefing_time: '08:00',
};

export default function PushNotificationSettingsCard() {
  const [devices, setDevices] = useState<RegisteredPushDevice[]>([]);
  const [prefs, setPrefs] = useState<NotificationPreferences>(DEFAULT_PREFS);
  const [vapidKey, setVapidKey] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const iosNeedPwa = isIosSafariWithoutPwa();
  const supported = isPushSupported();
  const permission =
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'default';

  const loadState = async () => {
    const data = await fetchPushState();
    if (data) {
      setDevices(data.devices);
      setPrefs(data.preferences);
      setVapidKey(data.vapidPublicKey);
    }
  };

  useEffect(() => {
    void loadState();
  }, []);

  const handleEnablePush = async () => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const label = /Android/i.test(navigator.userAgent)
        ? 'Android Phone'
        : /iPhone|iPad/i.test(navigator.userAgent)
          ? 'iOS Device'
          : 'Desktop Browser';
      const result = await subscribeBrowserToPush(vapidKey, label);
      if (!result.success) {
        setErrorMsg(result.error || 'Could not enable push notifications.');
      } else {
        setStatusMsg('Push notifications enabled for this device.');
        await loadState();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDevice = async (id: string) => {
    setBusy(true);
    try {
      const ok = await removePushDevice(id);
      if (ok) {
        setDevices((prev) => prev.filter((d) => d.id !== id));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSavePrefs = async (next: NotificationPreferences) => {
    setPrefs(next);
    const saved = await updateNotificationPreferences(next);
    if (saved) {
      setPrefs(saved);
      setStatusMsg('Notification preferences saved.');
    }
  };

  return (
    <div className="card" style={{ padding: 'var(--space-5)', marginBottom: 'var(--space-4)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Bell size={18} style={{ color: 'var(--accent)' }} />
          <div>
            <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700 }}>
              Mobile Push &amp; Reminder Alerts
            </h3>
            <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              Google Tasks-style shade notifications with Mark completed &amp; Reschedule actions
            </p>
          </div>
        </div>

        {!iosNeedPwa && supported && (
          <button
            type="button"
            disabled={busy || permission === 'denied'}
            onClick={handleEnablePush}
            className="btn btn-primary btn-sm"
          >
            <Bell size={13} />
            <span>{busy ? 'Enabling…' : devices.length > 0 ? 'Re-sync Device' : 'Enable notifications'}</span>
          </button>
        )}
      </div>

      {iosNeedPwa && (
        <div
          style={{
            padding: '10px 12px',
            borderRadius: '10px',
            background: 'rgba(56, 189, 248, 0.12)',
            border: '1px solid rgba(56, 189, 248, 0.28)',
            fontSize: '0.78rem',
            color: '#bae6fd',
            marginBottom: '12px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <Share size={15} style={{ flexShrink: 0 }} />
          <span>
            <strong>iPhone / iPad (iOS 16.4+):</strong> Tap Safari&apos;s <strong>Share</strong> icon and choose <strong>Add to Home Screen</strong>, then open Life OS from your Home Screen to enable push notifications.
          </span>
        </div>
      )}

      {!supported && !iosNeedPwa && (
        <div style={{ fontSize: '0.78rem', color: '#fbbf24', marginBottom: '10px' }}>
          Web Push notifications are not supported by this browser.
        </div>
      )}

      {permission === 'denied' && (
        <div
          style={{
            padding: '8px 12px',
            borderRadius: '10px',
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            fontSize: '0.76rem',
            color: '#fca5a5',
            marginBottom: '10px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <AlertCircle size={14} />
          <span>
            Notifications are blocked in your browser site settings. Enable them via the lock icon in your address bar and reload.
          </span>
        </div>
      )}

      {statusMsg && (
        <div style={{ fontSize: '0.76rem', color: '#34d399', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <CheckCircle2 size={14} />
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div style={{ fontSize: '0.76rem', color: '#f87171', marginBottom: '10px' }}>
          {errorMsg}
        </div>
      )}

      {/* Registered Devices */}
      {devices.length > 0 && (
        <div style={{ marginBottom: '14px' }}>
          <div style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>
            Registered Devices ({devices.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {devices.map((dev) => (
              <div
                key={dev.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '8px 10px',
                  borderRadius: '10px',
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px solid rgba(255,255,255,0.07)',
                  fontSize: '0.78rem',
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Smartphone size={14} style={{ color: 'var(--accent)' }} />
                  <span>{dev.device_name || 'Registered Browser'}</span>
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDeleteDevice(dev.id)}
                  className="btn btn-secondary btn-xs"
                  aria-label="Remove device"
                  style={{ color: '#f87171' }}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Preferences: types, quiet hours, daily briefing */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px', fontSize: '0.78rem' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={prefs.due_enabled}
            onChange={(e) => void handleSavePrefs({ ...prefs, due_enabled: e.target.checked })}
          />
          <span>Due deadline alerts</span>
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={prefs.custom_enabled}
            onChange={(e) => void handleSavePrefs({ ...prefs, custom_enabled: e.target.checked })}
          />
          <span>Custom reminders</span>
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={prefs.overdue_enabled}
            onChange={(e) => void handleSavePrefs({ ...prefs, overdue_enabled: e.target.checked })}
          />
          <span>Overdue task alerts</span>
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={prefs.daily_briefing_enabled}
            onChange={(e) => void handleSavePrefs({ ...prefs, daily_briefing_enabled: e.target.checked })}
          />
          <span>Daily morning briefing</span>
        </label>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginTop: '12px', fontSize: '0.76rem' }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span style={{ color: 'var(--text-muted)' }}>Daily Briefing Time</span>
          <input
            type="time"
            className="input"
            value={prefs.daily_briefing_time}
            onChange={(e) => void handleSavePrefs({ ...prefs, daily_briefing_time: e.target.value })}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span style={{ color: 'var(--text-muted)' }}>Quiet Hours Start</span>
          <input
            type="time"
            className="input"
            value={prefs.quiet_hours_start}
            onChange={(e) => void handleSavePrefs({ ...prefs, quiet_hours_start: e.target.value })}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span style={{ color: 'var(--text-muted)' }}>Quiet Hours End</span>
          <input
            type="time"
            className="input"
            value={prefs.quiet_hours_end}
            onChange={(e) => void handleSavePrefs({ ...prefs, quiet_hours_end: e.target.value })}
          />
        </label>
      </div>
    </div>
  );
}
