import { workspace, round, item, snapshot } from '../events/work';
import { it, expect } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import {
  instant,
  day,
  plus,
  actions,
  schedule,
  newWait,
  newStep,
  createEvent,
  blankFilters,
  filterEvents,
  historical,
} from '../events/model';

it('handles user and event zones, year rollover and DST', () => {
  expect(day(instant('2027-01-01T00:15', 'Asia/Kolkata'), 'America/New_York')).toBe('2026-12-31');
  expect(plus('2026-12-31', 1)).toBe('2027-01-01');
  expect(instant('2026-03-08T02:30', 'America/New_York')).toBeNaN();
  expect(instant('2026-07-10T12:30', 'America/New_York')).toBe(Date.parse('2026-07-10T16:30Z'));
});
it('prioritizes actual missing files, overdue actions and due follow-ups', () => {
  const e = createEvent('UTC');
  e.milestones = [
    { ...newStep(), kind: 'PPT', required: true },
    { ...newStep(), date: '2026-12-20T09:00' },
    { ...newStep(), done: true },
  ];
  e.waiting = [
    { ...newWait(), title: 'Organizer' },
    { ...newWait(), title: 'Call', date: '2026-12-24' },
  ];
  const rows = actions(schedule(e, Date.parse('2026-12-25T00:00Z')));
  expect(rows.map((x) => x.priority)).toEqual([0, 1, 4]);
  expect(rows[1].label).toBe('Upload PPT');
  expect(historical({ ...e, status: 'Winner' })).toBe(true);
});
it('filters a large collection using project, Tamil text, mode and registration', () => {
  const rows = Array.from({ length: 1000 }, (_, i) => ({
    ...createEvent('UTC'),
    name: 'மாநாடு ' + i,
    project: 'p',
    mode: 'Hybrid',
    registrationId: 'ABC' + i,
  }));
  expect(
    filterEvents(
      rows,
      { ...blankFilters, query: 'abc999', mode: 'Hybrid' },
      'Event name',
      new Map(),
      Date.now(),
    ),
  ).toHaveLength(1);
  for (const query of ['மாநாடு', 'orbit'])
    expect(
      filterEvents(
        rows,
        { ...blankFilters, query },
        'Recently updated',
        new Map([['p', 'Orbit']]),
        Date.now(),
      ),
    ).toHaveLength(1000);
});
it('restricts read, update and insert to the authenticated owner', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql as $$select current_setting('request.jwt.claim.sub')::uuid$$;
 grant usage on schema auth to authenticated;
 insert into auth.users values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');`);
    await db.exec(readFileSync('supabase/migrations/20261227000400_orbit_events.sql', 'utf8'));
    await db.exec(
      "set role authenticated;set request.jwt.claim.sub='00000000-0000-0000-0000-000000000001'",
    );
    const e = { ...createEvent('Asia/Kolkata'), name: 'மாநாடு' };
    const w = workspace(e);
    const r = round();
    r.items.push(item('Abstract'));
    w.rounds.push(r);
    r.history.push(snapshot(e, w, r));
    e.work = w;
    await db.query('insert into orbit_events(id,data)values($1,$2)', [e.id, JSON.stringify(e)]);
    expect((await db.query('select data from orbit_events')).rows).toEqual([{ data: e }]);
    await db.exec("set request.jwt.claim.sub='00000000-0000-0000-0000-000000000002'");
    expect((await db.query('select * from orbit_events')).rows).toHaveLength(0);
    expect(
      (await db.query("update orbit_events set data='{}' where true returning id")).rows,
    ).toHaveLength(0);
    await expect(
      db.query(
        "insert into orbit_events(user_id,id,data) values('00000000-0000-0000-0000-000000000001','preferences','{}')",
      ),
    ).rejects.toThrow();
  } finally {
    await db.close();
  }
}, 60000);
