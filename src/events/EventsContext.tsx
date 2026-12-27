import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../services/supabaseClient';
import {
  actions,
  changes,
  defaults,
  historical,
  schedule,
  type Participation,
  type Preferences,
} from './model';

type Row = {
  id: string;
  data: Participation | Preferences | Record<string, never>;
  updated_at: string;
  dirty?: boolean;
};
type Records = Record<string, Row>;
function read(key: string): Records {
  try {
    return JSON.parse(localStorage.getItem(key) || '{}') || {};
  } catch {
    return {};
  }
}
export function mergeRecords(local: Records, remote: Row[]) {
  const next = { ...local };
  for (const row of remote) {
    const old = next[row.id];
    if (!old || Date.parse(row.updated_at) > Date.parse(old.updated_at)) next[row.id] = row;
  }
  return next;
}
function useStore(owner: string) {
  const key = 'orbit.events.v1.' + owner;
  const guest = owner === 'guest';
  const [rows, setRows] = useState(() => read(key));
  const ref = useRef(rows);
  const [status, setStatus] = useState(guest ? 'Saved on device' : 'Loading…');
  const busy = useRef(false);
  const [message, notify] = useState('');
  const [now, tick] = useState(Date.now);
  const saveLocal = useCallback(
    (next: Records) => {
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        setStatus('Unable to save — Retry');
        return false;
      }
      ref.current = next;
      setRows(next);
      return true;
    },
    [key],
  );
  const sync = useCallback(async () => {
    if (guest || busy.current) return;
    const client = supabase;
    if (!client) {
      setStatus('Unable to save — Retry');
      return;
    }
    busy.current = true;
    try {
      const remote: Row[] = [];
      for (let start = 0; ; start += 250) {
        const { data, error } = await client
          .from('orbit_events')
          .select('id,data,updated_at')
          .eq('user_id', owner)
          .order('id')
          .range(start, start + 249);
        if (error) throw error;
        remote.push(...(data as Row[]));
        if (data.length < 250) break;
      }
      let next = mergeRecords(ref.current, remote);
      if (Object.keys(next).some((id) => next[id] !== ref.current[id]) && !saveLocal(next)) return;
      for (;;) {
        const pending = Object.values(ref.current)
          .filter((r) => r.dirty)
          .slice(0, 40);
        if (!pending.length) break;
        const { error } = await client.from('orbit_events').upsert(
          pending.map(({ id, data, updated_at }) => ({ user_id: owner, id, data, updated_at })),
          { onConflict: 'user_id,id' },
        );
        if (error) throw error;
        next = { ...ref.current };
        for (const r of pending)
          if (next[r.id]?.updated_at === r.updated_at) next[r.id] = { ...r, dirty: false };
        if (!saveLocal(next)) return;
      }
      setStatus('Saved');
    } catch {
      setStatus(
        Object.values(ref.current).some((r) => r.dirty)
          ? 'Queued on device — Retry'
          : 'Cloud unavailable — Retry',
      );
    } finally {
      busy.current = false;
    }
  }, [guest, owner, saveLocal]);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    void sync();
    const receive = (e: StorageEvent) => {
      if (e.key === key) {
        const next = read(key);
        ref.current = next;
        setRows(next);
      }
    };
    const wake = () => {
      if (!document.hidden) {
        tick(Date.now());
        void sync();
      }
    };
    const interval = setInterval(wake, 60000);
    window.addEventListener('storage', receive);
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      clearTimeout(timer.current);
      clearInterval(interval);
      window.removeEventListener('storage', receive);
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [sync, key]);
  useEffect(() => {
    if (!message) return;
    const id = setTimeout(() => notify(''), 3000);
    return () => clearTimeout(id);
  }, [message]);
  const write = useCallback(
    (id: string, data: Row['data']) => {
      const at = new Date(
        Math.max(Date.now(), (Date.parse(ref.current[id]?.updated_at) || 0) + 1),
      ).toISOString();
      if (!saveLocal({ ...ref.current, [id]: { id, data, updated_at: at, dirty: !guest } }))
        return false;
      setStatus(guest ? 'Saved on device' : 'Saving…');
      if (!guest) {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => void sync(), 350);
      }
      return true;
    },
    [guest, saveLocal, sync],
  );
  const events = useMemo(
    () =>
      Object.values(rows)
        .filter((r) => r.id !== 'preferences' && 'name' in r.data)
        .map((r) => r.data as Participation),
    [rows],
  );
  const prefs = { ...defaults, ...(rows.preferences?.data as Preferences) };
  const preferences = useCallback(
    (patch: Partial<Preferences>) =>
      write('preferences', { ...defaults, ...(ref.current.preferences?.data as Preferences), ...patch }),
    [write],
  );
  const save = (event: Participation) => {
    const updated = new Date().toISOString();
    const e = { ...event, updated, created: event.created || updated };
    const old = ref.current[e.id]?.data as Participation | undefined;
    const saved = write(e.id, { ...e, log: [changes(e, old?.name ? old : undefined), ...e.log] });
    if (saved)
      notify(
        e.archived
          ? 'Event archived'
          : old?.archived
            ? 'Event restored'
            : old?.name
              ? 'Event updated'
              : 'Event added',
      );
    return saved;
  };
  const entries = useMemo(
    () => events.filter((e) => !historical(e)).flatMap((e) => schedule(e, now)),
    [events, now],
  );
  const attention = useMemo(() => actions(entries), [entries]);
  const reminders = attention.filter((x) => x.at <= now + 86400000 && !prefs.read.includes(x.key));
  return {
    events,
    message,
    save,
    remove: (id: string) => write(id, {}),
    prefs,
    preferences,
    status,
    sync,
    key,
    entries,
    attention,
    reminders,
    now,
    guest,
  };
}
const Context = createContext<ReturnType<typeof useStore> | null>(null);
export function useEvents() {
  return useContext(Context);
}
export function EventsProvider({ owner, children }: { owner: string; children: ReactNode }) {
  const value = useStore(owner);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function EventRoot({ children }: { children: ReactNode }) {
  const { user, isGuest } = useAuth();
  const owner = user && !isGuest ? user.id : 'guest';
  return (
    <EventsProvider key={owner} owner={owner}>
      {children}
    </EventsProvider>
  );
}
export function go(url: string) {
  window.history.pushState(null, '', url);
  window.dispatchEvent(new PopStateEvent('popstate'));
}
export function openEvent(id: string, target = '') {
  go('/events/' + id + (target ? '?focus=' + encodeURIComponent(target) : ''));
}
export function EventHighlights() {
  const ctx = useEvents();
  if (!ctx?.attention.length) return null;
  return (
    <section className="card" style={{ padding: '1rem' }}>
      <h3>Event actions</h3>
      {ctx.attention.slice(0, 3).map((a) => (
        <button
          className="btn btn-ghost"
          key={a.key}
          style={{ whiteSpace: 'normal', textAlign: 'left', overflowWrap: 'anywhere', height: 'auto' }}
          onClick={() => openEvent(a.event.id, a.target)}
        >
          {a.event.name} · {a.title}
        </button>
      ))}
    </section>
  );
}
