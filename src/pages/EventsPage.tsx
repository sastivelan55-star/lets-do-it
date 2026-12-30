import Workspace from '../events/Workspace'
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Trophy,
  Plus,
  Search,
  SlidersHorizontal,
  List,
  LayoutGrid,
  ChevronRight,
  MoreHorizontal,
  CalendarDays,
  Clock3,
  CircleAlert,
  FolderKanban,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useEvents, go, openEvent } from '../events/EventsContext';
import {
  type Participation,
  blankFilters,
  tabs,
  sorts,
  stage,
  typeName,
  day,
  safeZone,
  plus,
  historical,
  filterEvents,
  chronological,
  registration,
  modes,
} from '../events/model';
import Editor from '../events/Editor';
import Calendar, { Timeline } from '../events/Calendar';
import '../events/events.css';

function exportEvent(e: Participation) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(e, null, 2)], { type: 'application/json' }));
  a.download = 'orbit-event-' + e.id + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const unique = (v: string[]) => [...new Set(v.filter(Boolean))].sort();
function tone(e: Participation) {
  if (e.archived || ['Withdrawn', 'Cancelled', 'Not selected'].includes(e.status)) return 'muted';
  if (['Completed', 'Winner', 'Attended', 'Shortlisted'].includes(e.status)) return 'success';
  if (['Preparing', 'Registration pending'].includes(e.status)) return 'warning';
  if (['Submitted', 'Awaiting results'].includes(e.status)) return 'info';
  return 'accent';
}
function EventList({
  rows,
  zone,
  archive,
  ask,
}: {
  rows: Participation[];
  zone: string;
  archive: boolean;
  ask: (e: Participation) => void;
}) {
  const { projects } = useApp();
  const { prefs, preferences, save, now } = useEvents()!;
  const { grid, filters: f, sort } = prefs;
  const [query, setQuery] = useState(f.query);
  const [q, debounce] = useState(query);
  useEffect(() => {
    setQuery(f.query);
  }, [f.query]);
  const [search, showSearch] = useState(!!query);
  const [filter, showFilter] = useState(false);
  const [menu, showMenu] = useState('');
  const [limit, more] = useState(60);
  const input = useRef<HTMLInputElement>(null);
  const map = useMemo(() => new Map(projects.map((p) => [p.id, p.name])), [projects]);
  useEffect(() => {
    const t = setTimeout(() => {
      debounce(query);
      if (query !== f.query) preferences({ filters: { ...f, query } });
    }, 220);
    return () => clearTimeout(t);
  }, [query, f, preferences]);
  useEffect(() => {
    if (search) input.current?.focus({ preventScroll: true });
  }, [search]);
  const list = useMemo(
    () => filterEvents(rows, { ...f, query: q }, sort, map, now),
    [rows, f, q, sort, map, now],
  );
  const update = (key: keyof typeof f, value: string) =>
    preferences({ filters: { ...f, [key]: value } });
  const select = (key: keyof typeof f, title: string, options: string[]) => (
    <label>
      {title}
      <select value={f[key]} onChange={(e) => update(key, e.target.value)}>
        <option value="">Any</option>
        {options.map((v) => (
          <option key={v} value={v}>
            {key === 'project' ? map.get(v) || 'Unavailable project' : v}
          </option>
        ))}
      </select>
    </label>
  );
  const active = Object.entries(f).filter(([key, v]) => key !== 'query' && v);
  return (
    <section className="ev-panel ev-active">
      <div className="ev-head">
        <h2>
          <Trophy />
          {prefs.tab === 'Overview' ? 'Active events' : prefs.tab} <small>{list.length}</small>
        </h2>
        <div className="ev-line">
          <button
            aria-label="List view"
            title="List view"
            aria-pressed={!grid}
            onClick={() => preferences({ grid: false })}
          >
            <List />
          </button>
          <button
            aria-label="Grid view"
            title="Grid view"
            aria-pressed={grid}
            onClick={() => preferences({ grid: true })}
          >
            <LayoutGrid />
          </button>
          <button
            aria-label="Search events"
            title="Search events"
            aria-pressed={search}
            onClick={() => {
              showSearch(!search);
              if (search) setQuery('');
            }}
          >
            <Search />
          </button>
          <button
            aria-label="Filter and sort"
            title="Filter and sort"
            aria-expanded={filter}
            onClick={() => showFilter(!filter)}
          >
            <SlidersHorizontal />
          </button>
        </div>
      </div>
      {search && (
        <input
          ref={input}
          type="search"
          aria-label="Search events"
          value={query}
          placeholder="Search events, projects or registration IDs"
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {(filter || prefs.tab !== 'Overview') && (
        <label>
          Sort by
          <select value={sort} onChange={(e) => preferences({ sort: e.target.value })}>
            {sorts.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      )}
      {filter && (
        <div className="ev-fields">
          {select('type', 'Event type', unique(rows.map(typeName)))}
          {select('status', 'Stage', unique(rows.map(stage)))}
          {select('mode', 'Mode', modes)}
          {select('project', 'Project', unique(rows.map((e) => e.project)))}
          {select('organizer', 'Organizer', unique(rows.map((e) => e.organizer)))}
          {select('registration', 'Registration', registration)}
          {select('due', 'Deadlines', ['Upcoming', 'Missing requirements'])}
          {select('team', 'Participation', ['Team', 'Solo'])}
          {archive &&
            select('year', 'Year', unique(rows.map((e) => (e.start || e.created).slice(0, 4))))}
          <label>
            From
            <input type="date" value={f.from} onChange={(e) => update('from', e.target.value)} />
          </label>
          <label>
            To
            <input type="date" value={f.to} onChange={(e) => update('to', e.target.value)} />
          </label>
        </div>
      )}
      {(active.length > 0 || query) && (
        <div className="ev-line">
          {active.map(([k, v]) => (
            <button key={k} onClick={() => update(k as keyof typeof f, '')}>
              {k === 'project' ? map.get(v) : v} ×
            </button>
          ))}
          <button
            onClick={() => {
              setQuery('');
              debounce('');
              preferences({ filters: blankFilters });
            }}
          >
            Clear filters
          </button>
        </div>
      )}
      {!list.length && (
        <p>
          {rows.length
            ? 'No matching events. Try clearing your filters.'
            : archive
              ? 'No archived events yet.'
              : 'Add an event to track registration and submissions.'}
        </p>
      )}
      <div className={grid ? 'ev-grid' : ''}>
        {list.slice(0, limit).map(({ e, next }) => (
          <div key={e.id} className="ev-item">
            <div className="ev-line">
              <button className="ev-row" onClick={() => openEvent(e.id)}>
                <span className="ev-icon">
                  <Trophy />
                </span>
                <span className="ev-copy">
                  <strong>{e.name}</strong>
                  <small>
                    {typeName(e)}
                    {e.organizer ? ' · ' + e.organizer : ''}
                  </small>
                </span>
                <ChevronRight />
              </button>
              <button
                aria-label={'Actions for ' + e.name}
                aria-expanded={menu === e.id}
                onClick={() => showMenu(menu === e.id ? '' : e.id)}
              >
                <MoreHorizontal />
              </button>
            </div>
            <div className="ev-meta">
              <span className={'ev-tag ' + tone(e)}>
                {e.archived ? 'Archived · ' : ''}
                {stage(e)}
              </span>
              {next ? (
                <button onClick={() => openEvent(e.id, next.target)}>
                  {next.title} ·{' '}
                  {new Date(next.at).toLocaleDateString(undefined, {
                    timeZone: zone,
                    month: 'short',
                    day: 'numeric',
                  })}
                </button>
              ) : (
                <small>No upcoming date</small>
              )}
              {map.has(e.project) && (
                <button
                  onClick={() => go('/#section=projects&project=' + encodeURIComponent(e.project))}
                >
                  <FolderKanban />
                  {map.get(e.project)}
                </button>
              )}
            </div>
            {menu === e.id && (
              <div className="ev-line ev-options">
                <button onClick={() => go("/events/"+e.id+"/edit")}>Edit</button>
                <button onClick={() => go('/events/new?copy=' + e.id)}>Duplicate</button>
                <button
                  onClick={() => {
                    if (archive) {
                      save({
                        ...e,
                        archived: false,
                        status: historical({ ...e, archived: false }) ? 'Interested' : e.status,
                      });
                    } else save({ ...e, archived: true });
                    showMenu('');
                  }}
                >
                  {archive ? 'Restore' : 'Archive'}
                </button>
                <button onClick={() => exportEvent(e)}>Export</button>
                <button className="ev-danger" onClick={() => ask(e)}>
                  Delete
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      {list.length > limit && (
        <button onClick={() => more(limit + 60)}>Show more events ({list.length - limit})</button>
      )}
    </section>
  );
}
function DeleteDialog({
  e,
  close,
  remove,
}: {
  e: Participation;
  close: () => void;
  remove: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog className="ev-panel" ref={dialog} onCancel={close} aria-label="Delete event">
      <h2>Delete {e.name}?</h2>
      <p>This removes the event and its history. Linked projects, tasks and Vault files will stay.</p>
      <div className="ev-line">
        <button autoFocus onClick={close}>
          Cancel
        </button>
        <button className="ev-danger" onClick={remove}>
          Delete event
        </button>
      </div>
    </dialog>
  );
}
export default function EventsPage() {
  const ctx = useEvents()!;
  const { settings } = useApp();
  const { events, prefs, preferences, entries, attention, now, status } = ctx;
  const [all, showAll] = useState(false);
  const [deleting, ask] = useState<Participation>();
  const [undo, setUndo] = useState<Participation>();
  const [adding, setAdding] = useState(false);
  const zone = safeZone(settings.timezone),
    today = day(now, zone);
  const tab = prefs.tab,
    overview = tab === 'Overview',
    archive = tab === 'Archive';
  const id = location.pathname.split('/')[2];
  const existing = events.find((e) => e.id === id);
  const copy = events.find((e) => e.id === new URLSearchParams(location.search).get('copy'));
  const active = useMemo(() => events.filter((e) => !historical(e)), [events]);
  const rows = useMemo(
    () => (overview ? active : events.filter((e) => (archive ? historical(e) : !e.archived))),
    [events, overview, active, archive],
  );
  const wait = entries.filter((x) => x.waiting).sort(chronological);
  const end = plus(today, 7 - ((new Date(today + 'T12:00').getDay() + 6) % 7));
  const week = entries
    .filter((x) => x.at >= now && Number.isFinite(x.at) && day(x.at, zone) < end && x.priority !== 10)
    .sort(chronological);
  const scrollKey = ctx.key + '.scroll.' + tab;
  useEffect(() => {
    if (id) return;
    const el = document.querySelector('.route-transition');
    if (!el) return;
    el.scrollTop = Number(sessionStorage.getItem(scrollKey) || 0);
    const store = () => sessionStorage.setItem(scrollKey, String(el.scrollTop));
    el.addEventListener('scroll', store);
    return () => el.removeEventListener('scroll', store);
  }, [id, scrollKey]);
  const back = () => {
    history.replaceState(null, '', '/events');
    window.dispatchEvent(new PopStateEvent('popstate'));
  };
  const when = (ms: number) =>
    Number.isFinite(ms)
      ? new Date(ms).toLocaleString(undefined, {
          timeZone: zone,
          dateStyle: 'medium',
          timeStyle: 'short',
        })
      : 'No date';
  return (
    <div className="ev-shell">
      <div className="ev-wrap">
        {status.includes('Retry') && (
          <button className="ev-danger" onClick={() => void ctx.sync()}>
            {status}
          </button>
        )}
        {id ? (
          existing && location.pathname.split('/')[3]!=='edit'&&!new URLSearchParams(location.search).has('focus')?<Workspace e={existing} back={back} exportFile={()=>exportEvent(existing)}/>:id === 'new' || existing ? (
            <Editor key={location.pathname+location.search} existing={existing} copy={copy} back={back} />
          ) : (
            <div className="ev-panel">
              {status === 'Loading…' ? 'Loading…' : 'Event unavailable.'}{' '}
              <button onClick={back}>My events</button>
            </div>
          )
        ) : (
          <>
            <header className="ev-head">
              <div className="ev-line">
                <span className="ev-icon ev-hero">
                  <Trophy />
                </span>
                <div className="ev-copy">
                  <h1>My events</h1>
                  <small>Manage, track, and stay on top of your events.</small>
                </div>
              </div>
              <button className="ev-primary" onClick={() => go('/events/new')}>
                <Plus /> Add event
              </button>
            </header>
            <div className="ev-tabs">
              {tabs.map((t) => (
                <button
                  key={t}
                  aria-current={tab === t ? 'page' : undefined}
                  onClick={() => preferences({ tab: t })}
                >
                  {t}
                </button>
              ))}
              <small role="status">
                {!status.includes('Retry') && (ctx.message ? ctx.message + ' · ' + status : status)}
              </small>
            </div>
            {undo && (
              <div className="ev-line">
                Event deleted
                <button
                  onClick={() => {
                    if (ctx.save(undo)) setUndo(undefined);
                  }}
                >
                  Undo
                </button>
                <button onClick={() => setUndo(undefined)}>Dismiss</button>
              </div>
            )}
            {tab === 'Calendar' ? (
              <Calendar rows={events.filter((e) => !e.archived)} zone={zone} />
            ) : (
              <div className={overview ? 'ev-board' : ''}>
                {overview && (
                  <>
                    <section className="ev-panel ev-attention">
                      <h2>
                        <CircleAlert />
                        Needs your attention
                      </h2>
                      {attention.slice(0, all ? undefined : 3).map((a) => (
                        <div key={a.key} className="ev-line ev-action">
                          <span className="ev-copy">
                            <strong>{a.event.name}</strong>
                            <small>
                              {a.title}
                              {Number.isFinite(a.at)
                                ? ' · ' +
                                  (a.waiting ? 'Follow up · ' : a.at < now ? 'Overdue · ' : 'Due ') +
                                  when(a.at)
                                : ''}
                            </small>
                          </span>
                          <button onClick={() => openEvent(a.event.id, a.target)}>{a.label}</button>
                        </div>
                      ))}
                      {!attention.length && <p>You're all caught up.</p>}
                      {attention.length > 3 && (
                        <button onClick={() => showAll(!all)}>
                          {all ? 'Show less' : 'View all actions'}
                        </button>
                      )}
                    </section>
                    <section className="ev-panel ev-week">
                      <h2>
                        <CalendarDays />
                        This week
                      </h2>
                      <Timeline items={week} zone={zone} />
                      {!week.length && <p>No more deadlines this week.</p>}
                      <button
                        onClick={() =>
                          preferences({
                            tab: 'Calendar',
                            calendar: 'Agenda',
                            date: today,
                            calendarType: '',
                          })
                        }
                      >
                        View all upcoming <ChevronRight />
                      </button>
                    </section>
                  </>
                )}
                <EventList key={tab} rows={rows} zone={zone} archive={archive} ask={ask} />
                {overview && (
                  <section className="ev-panel ev-wait">
                    <div className="ev-head">
                      <h2>
                        <Clock3 />
                        Waiting for
                      </h2>
                      <button
                        aria-label="Add waiting item"
                        title="Add waiting item"
                        onClick={() => setAdding(!adding)}
                      >
                        <Plus />
                      </button>
                    </div>
                    {adding &&
                      (active.length ? (
                        <select
                          aria-label="Choose an event"
                          value=""
                          onChange={(e) => openEvent(e.target.value, 'add-wait')}
                        >
                          <option value="" disabled>
                            Choose an event
                          </option>
                          {active.map((e) => (
                            <option value={e.id} key={e.id}>
                              {e.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <p>Add an active event first.</p>
                      ))}
                    {!wait.length && !adding && <p>No pending responses.</p>}
                    {wait.map((w) => (
                      <button
                        key={w.key}
                        className="ev-row"
                        onClick={() => openEvent(w.event.id, w.target)}
                      >
                        <span className="ev-copy">
                          <strong>{w.title}</strong>
                          <small>
                            {w.event.name} · {w.waiting?.person || 'Unassigned'}
                          </small>
                          <small>
                            Waiting · {w.waiting?.date ? 'Follow up ' + when(w.at) : 'No follow-up date'}
                          </small>
                        </span>
                        <ChevronRight />
                      </button>
                    ))}
                  </section>
                )}
              </div>
            )}
            {deleting && (
              <DeleteDialog
                e={deleting}
                close={() => ask(undefined)}
                remove={() => {
                  if (ctx.remove(deleting.id)) {
                    sessionStorage.removeItem(ctx.key + '.draft.' + deleting.id);
                    setUndo(deleting);
                    ask(undefined);
                  }
                }}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
