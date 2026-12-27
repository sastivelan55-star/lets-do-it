import { useMemo } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import {
  day,
  plus,
  label,
  schedule,
  chronological,
  typeName,
  type Participation,
  type Entry,
} from './model';
import { go, openEvent, useEvents } from './EventsContext';
export function Timeline({ items, zone }: { items: Entry[]; zone: string }) {
  return (
    <>
      {items.map((x) => {
        const d = day(x.at, zone),
          date = new Date(d + 'T12:00');
        return (
          <button className="ev-row" key={x.key} onClick={() => openEvent(x.event.id, x.target)}>
            <span className="ev-date">
              {date.toLocaleString(undefined, { month: 'short' })}
              <b>{date.getDate()}</b>
            </span>
            <span className="ev-copy">
              <strong>{x.title}</strong>
              <small>
                {x.event.name} · {date.getFullYear()}{' '}
                {x.target !== 'dates' &&
                  x.target !== 'end' &&
                  !x.waiting &&
                  new Date(x.at).toLocaleTimeString(undefined, {
                    hour: 'numeric',
                    minute: '2-digit',
                    timeZone: zone,
                  })}
              </small>
            </span>
            <ChevronRight />
          </button>
        );
      })}
    </>
  );
}
export default function Calendar({ rows, zone }: { rows: Participation[]; zone: string }) {
  const { prefs, preferences, now } = useEvents()!;
  const today = day(now, zone),
    current = prefs.date || today;
  const week = prefs.calendar === 'Week',
    agenda = prefs.calendar === 'Agenda';
  const first = current.slice(0, 7) + '-01';
  const base = week ? current : first;
  const start = plus(base, -((new Date(base + 'T12:00').getDay() + 6) % 7));
  const advance = (n: number) =>
    preferences({
      date: week
        ? plus(current, n * 7)
        : n < 0
          ? plus(first, -1).slice(0, 7) + '-01'
          : plus(first, 32).slice(0, 7) + '-01',
    });
  const grouped = useMemo(() => {
    const entries = rows
      .filter((e) => !prefs.calendarType || typeName(e) === prefs.calendarType)
      .flatMap((e) => schedule(e, now))
      .filter((x) => Number.isFinite(x.at))
      .sort(chronological);
    const dates = new Map<string, Entry[]>();
    for (const a of entries) {
      const d = day(a.at, zone);
      dates.set(d, [...(dates.get(d) || []), a]);
    }
    return { entries, dates };
  }, [rows, prefs.calendarType, now, zone]);
  const selected = agenda
    ? grouped.entries.filter((x) => day(x.at, zone) >= current)
    : grouped.dates.get(current) || [];
  return (
    <section className="ev-panel">
      <div className="ev-head">
        <div className="ev-line">
          <button aria-label="Previous period" onClick={() => advance(-1)}>
            <ChevronLeft />
          </button>
          <h2>
            {week
              ? label(start) + ' – ' + label(plus(start, 6))
              : new Date(first + 'T12:00').toLocaleString(undefined, { month: 'long', year: 'numeric' })}
          </h2>
          <button aria-label="Next period" onClick={() => advance(1)}>
            <ChevronRight />
          </button>
          <button onClick={() => preferences({ date: today })}>Today</button>
        </div>
        <div className="ev-line">
          <select
            aria-label="Calendar event type"
            value={prefs.calendarType}
            onChange={(e) => preferences({ calendarType: e.target.value })}
          >
            <option value="">All types</option>
            {Array.from(new Set(rows.map(typeName))).map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          {['Month', 'Week', 'Agenda'].map((c) => (
            <button
              key={c}
              aria-pressed={prefs.calendar === c}
              onClick={() => preferences({ calendar: c })}
            >
              {c}
            </button>
          ))}
        </div>
      </div>
      {!agenda && (
        <div className="ev-calendar">
          {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => (
            <small key={d}>{d}</small>
          ))}
          {Array.from({ length: week ? 7 : 42 }, (_, i) => {
            const date = plus(start, i),
              items = grouped.dates.get(date) || [];
            return (
              <button
                key={date}
                className={date === today ? 'ev-today' : ''}
                aria-pressed={date === current}
                aria-label={label(date) + ' · ' + items.length + ' dates'}
                onClick={() => preferences({ date })}
              >
                <span style={{ opacity: !week && date.slice(0, 7) !== first.slice(0, 7) ? 0.55 : 1 }}>
                  {Number(date.slice(-2))}
                </span>
                {!!items.length && <b>{items.length}</b>}
              </button>
            );
          })}
        </div>
      )}
      <div className="ev-head">
        <h3>
          {agenda ? 'From ' : ''}
          {label(current)}
        </h3>
        <button onClick={() => go('/events/new?day=' + current)}>
          <Plus /> Add on this date
        </button>
      </div>
      <small>{zone}</small>
      {!selected.length ? (
        <p>No events or milestones here.</p>
      ) : (
        <Timeline items={selected} zone={zone} />
      )}
    </section>
  );
}
