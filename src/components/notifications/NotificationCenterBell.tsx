import {useEvents,openEvent} from '../../events/EventsContext';
import { useEffect, useState } from 'react';
import { Bell, CheckCheck, Clock } from 'lucide-react';
import {
  fetchNotificationHistory,
  markNotificationsRead,
  type NotificationHistoryItem,
} from '../../services/pushClient';

export interface NotificationCenterBellProps {
  onOpenTask?: (taskId: string) => void;
  onRescheduleTask?: (taskId: string) => void;
}

export default function NotificationCenterBell({
  onOpenTask,
  onRescheduleTask,
}: NotificationCenterBellProps) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);

  const loadHistory = async () => {
    setLoading(true);
    try {
      const list = await fetchNotificationHistory();
      setItems(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHistory();
  }, []);

  const events=useEvents();
  const alerts=events?.reminders||[];
  const unreadCount = alerts.length+items.filter((i) => !i.read_at).length;

  const handleMarkAllRead = async () => {
    events?.preferences({read:[...new Set([...events.prefs.read,...alerts.map(a=>a.key)])].slice(-500)});
    if(items.length)await markNotificationsRead();
    setItems((prev) => prev.map((i) => ({ ...i, read_at: i.read_at || new Date().toISOString() })));
  };

  const handleMarkOneRead = async (item: NotificationHistoryItem) => {
    if (!item.read_at) {
      await markNotificationsRead(item.id);
      setItems((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, read_at: new Date().toISOString() } : i))
      );
    }
    if (item.task_id && onOpenTask) {
      onOpenTask(item.task_id);
      setOpen(false);
    }
  };

  return (
    <div style={{ position: 'relative' }}>
      <button
        type="button"
        className="btn btn-secondary btn-xs"
        aria-label="Notification Center"
        aria-expanded={open}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void loadHistory();
        }}
        style={{ position: 'relative', padding: '6px 9px' }}
        title="Notifications"
      >
        <Bell size={14} />
        {unreadCount > 0 && (
          <span
            className="tabular-nums"
            style={{
              position: 'absolute',
              top: '-4px',
              right: '-4px',
              minWidth: '16px',
              height: '16px',
              padding: '0 4px',
              borderRadius: '999px',
              background: '#8b5cf6',
              color: '#fff',
              fontSize: '0.64rem',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notification Center"
          style={{
            position: 'fixed',
            top: '56px',
            right: '16px',
            width: 'min(360px, calc(100vw - 24px))',
            maxHeight: '420px',
            zIndex: 1200,
            borderRadius: '16px',
            background: 'var(--bg-surface, #0f172a)',
            border: '1px solid rgba(168, 85, 247, 0.25)',
            boxShadow: '0 20px 45px rgba(2, 6, 23, 0.65)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 14px',
              borderBottom: '1px solid rgba(255,255,255,0.08)',
            }}
          >
            <span style={{ fontSize: '0.86rem', fontWeight: 700 }}>Notifications</span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="btn btn-secondary btn-xs"
                style={{ fontSize: '0.7rem' }}
              >
                <CheckCheck size={12} />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          <div style={{ overflowY: 'auto', flex: 1, padding: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {alerts.map(a=><button key={a.key} className="btn btn-ghost" style={{whiteSpace:'normal',height:'auto',textAlign:'left',overflowWrap:'anywhere'}} onClick={()=>{if(events)events.preferences({read:[...events.prefs.read,a.key].slice(-500)});setOpen(false);openEvent(a.event.id,a.target)}}>{a.title} · {a.event.name} · {new Date(a.at).toLocaleString(undefined,{timeZone:events?.events.find(e=>e.id===a.event.id)?.zone})} {a.event.zone}</button>)}
            {alerts.length&&!items.length?null:loading && items.length === 0 ? (
              <div style={{ padding: '20px', textAlign: 'center', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Loading notifications…
              </div>
            ) : items.length === 0 ? (
              <div style={{ padding: '24px 12px', textAlign: 'center', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                No notifications yet.
              </div>
            ) : (
              items.map((item) => (
                <div
                  key={item.id}
                  onClick={() => handleMarkOneRead(item)}
                  style={{
                    padding: '9px 10px',
                    borderRadius: '10px',
                    background: item.read_at ? 'rgba(255,255,255,0.02)' : 'rgba(139, 92, 246, 0.12)',
                    border: '1px solid rgba(255,255,255,0.07)',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: item.read_at ? 500 : 700 }}>
                      {item.title}
                    </span>
                    {item.task_id && onRescheduleTask && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRescheduleTask(item.task_id!);
                          setOpen(false);
                        }}
                        title="Snooze or reschedule"
                        style={{ background: 'none', border: 'none', color: '#c084fc', cursor: 'pointer', padding: '2px' }}
                      >
                        <Clock size={12} />
                      </button>
                    )}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                    {item.body}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
