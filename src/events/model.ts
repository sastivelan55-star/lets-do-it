import { pending, readiness, workspace, type Work } from './work';
export const types = [
  'Hackathon',
  'Paper presentation',
  'Project expo',
  'Innovation competition',
  'Coding competition',
  'Startup pitch',
  'Technical symposium',
  'Workshop',
  'Conference',
  'College competition',
  'Research competition',
  'Other',
];
export const stages = [
  'Draft',
  'Interested',
  'Registration pending',
  'Registered',
  'Preparing',
  'Submitted',
  'Awaiting results',
  'Shortlisted',
  'Final round',
  'Attended',
  'Completed',
  'Winner',
  'Not selected',
  'Withdrawn',
  'Cancelled',
];
export const kinds = [
  'Registration',
  'Abstract',
  'PPT',
  'Prototype',
  'Presentation',
  'Result announcement',
  'Submission',
  'Demo video',
  'Team confirmation',
  'Payment',
  'Certificate',
  'Organizer update',
  'Custom milestone',
];
export const modes = ['Online', 'Offline', 'Hybrid'];
export const registration = [
  'Unknown',
  'Not started',
  'Pending',
  'Payment pending',
  'Confirmed',
  'Not required',
];
export const tabs = ['Overview', 'All events', 'Calendar', 'Archive'];
export const sorts = [
  'Upcoming deadline',
  'Recently updated',
  'Recently created',
  'Event date',
  'Event name',
  'Participation stage',
];
export const blankFilters = {
  query: '',
  type: '',
  status: '',
  mode: '',
  project: '',
  from: '',
  to: '',
  organizer: '',
  due: '',
  registration: '',
  team: '',
  year: '',
};
export const defaults = {
  tab: 'Overview',
  grid: false,
  filters: blankFilters,
  sort: sorts[0],
  date: '',
  calendar: 'Month',
  calendarType: '',
  read: [] as string[],
};
export type Preferences = typeof defaults;
export type Step = {
  id: string;
  kind: string;
  title: string;
  date: string;
  required: boolean;
  done: boolean;
  task: string;
  files: string[];
};
export type Wait = { id: string; title: string; person: string; date: string; status: string };
export function newStep(): Step {
  return {
    id: crypto.randomUUID(),
    kind: 'Registration',
    title: '',
    date: '',
    required: false,
    done: false,
    task: '',
    files: [],
  };
}
export function newWait(): Wait {
  return { id: crypto.randomUUID(), title: '', person: '', date: '', status: 'Waiting' };
}
export function createEvent(zone: string, start = '') {
  return {
    id: crypto.randomUUID() as string,
    name: '',
    type: '',
    extra: {} as Record<string, string>,
    evidence: {} as Record<string, string>,
    source: '',
    sourceFile: '',
    review: {} as Record<string, string>,
    work: undefined as Work | undefined,
    customType: '',
    domain: '',
    organizer: '',
    college: '',
    mode: '',
    venue: '',
    start,
    end: '',
    zone,
    status: 'Interested',
    customStatus: '',
    registration: 'Unknown',
    registrationId: '',
    registrationLink: '',
    submissionLink: '',
    contact: '',
    team: '',
    members: '',
    project: '',
    description: '',
    notes: '',
    result: '',
    files: [] as string[],
    milestones: [] as Step[],
    waiting: [] as Wait[],
    archived: false,
    created: '',
    updated: '',
    log: [] as { at: string; text: string; files: string[] }[],
  };
}
export type Participation = ReturnType<typeof createEvent>;
export const typeName = (e: Participation) =>
  e.type === 'Other' ? e.customType || e.type : e.type;
export const stage = (e: Participation) =>
  e.status === 'Custom' ? e.customStatus || e.status : e.status;
export const historical = (e: Participation) => e.archived || stages.slice(9).includes(e.status);
const clocks = new Map<string, Intl.DateTimeFormat>();
function clock(zone: string) {
  if (!clocks.has(zone))
    clocks.set(
      zone,
      new Intl.DateTimeFormat('sv-SE', {
        timeZone: zone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }),
    );
  return clocks.get(zone)!;
}
export function safeZone(zone?: string) {
  if (zone)
    try {
      clock(zone);
      return zone;
    } catch {
      /* invalid legacy setting */
    }
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}
export const day = (ms: number, zone: string) => clock(zone).format(ms).slice(0, 10);
export const plus = (iso: string, n: number) =>
  new Date(Date.parse(iso + 'T12:00Z') + n * 86400000).toISOString().slice(0, 10);
export const label = (iso: string) =>
  new Date(iso + 'T12:00').toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
// A date with no hour is due at the end of that day in the event zone.
export function instant(date: string, zone: string) {
  if (!date) return Infinity;
  const local = date.length === 10 ? date + 'T23:59' : date.slice(0, 16);
  const wall = Date.parse(local + 'Z');
  if (!Number.isFinite(wall)) return NaN;
  let ms = wall;
  for (let i = 0; i < 4; i++) {
    const rendered = clock(zone).format(ms).replace(' ', 'T');
    if (rendered === local) return ms;
    ms += wall - Date.parse(rendered + 'Z');
  }
  return NaN;
}
export type Entry = {
  event: Participation;
  key: string;
  title: string;
  target: string;
  at: number;
  label: string;
  priority: number;
  waiting?: Wait;
};
export function schedule(e: Participation, now: number) {
  const out: Entry[] = [];
  function add(
    target: string,
    title: string,
    date: string,
    button: string,
    priority: number,
    waiting?: Wait,
  ) {
    const at = instant(date, e.zone);
    out.push({
      event: e,
      key: [e.id, target, date].join(':'),
      title,
      target,
      at,
      label: button,
      priority: !waiting && priority < 9 && at < now ? 0 : priority,
      waiting,
    });
  }
  if (e.start)
    add(
      'dates',
      e.end && e.end !== e.start ? 'Event begins' : 'Event date',
      e.start + 'T' + (e.extra?.time || '00:00'),
      'View dates',
      9,
    );
  if (e.end && e.end !== e.start) add('end', 'Event ends', e.end, 'View dates', 9);
  for (const m of e.milestones) {
    const due = instant(m.date, e.zone);
    const missing = m.required && !m.files.length;
    const button = missing
      ? 'Upload ' + (m.kind === 'PPT' ? 'PPT' : 'file')
      : m.kind === 'Team confirmation'
        ? 'Review team'
        : m.kind === 'Registration'
          ? 'Complete registration'
          : 'Review submission';
    add(
      m.id,
      (m.title || m.kind) + (missing ? ' · File missing' : m.done ? ' · Done' : ''),
      m.date,
      button,
      missing ? 1 : m.done ? 10 : due <= now + 86400000 ? 2 : m.kind === 'Registration' ? 3 : 5,
    );
  }
  if (
    (['Not started', 'Pending', 'Payment pending'].includes(e.registration) ||
      (e.status === 'Registration pending' && e.registration === 'Unknown')) &&
    !e.milestones.some((m) => m.kind === 'Registration' && !m.done)
  )
    add(
      'registration',
      e.registration === 'Payment pending' ? 'Payment pending' : 'Registration incomplete',
      '',
      'Complete registration',
      3,
    );
  for (const w of e.waiting)
    if (w.status === 'Waiting') {
      const date = w.date ? w.date + 'T09:00' : '';
      add(
        w.id,
        w.title || 'Follow up',
        date,
        'Check status',
        instant(date, e.zone) <= now ? 4 : 9,
        w,
      );
    }
  const w = workspace(e);
  for (const r of pending(e)) {
    const errors = readiness(w, r);
    if (r.date || errors.length)
      add(
        'round-' + r.id,
        r.name + ' · ' + (errors[0] || 'Review submission'),
        r.date,
        'Review round',
        errors.length ? 2 : 5,
      );
    for (const i of r.items) {
      if (i.date && (!i.member || i.received))
        add('item-' + i.id, i.name, i.date, 'Review requirement', 5);
      if (i.member && !i.received && i.status !== 'Not applicable') {
        const person = w.people.find((m) => m.id === i.member)?.name || 'Team';
        const date = i.date || r.date;
        add('item-' + i.id, i.name + ' · ' + person, date, 'Check status', 9, {
          id: i.id,
          title: i.name,
          person,
          date: date.slice(0, 10),
          status: 'Waiting',
        });
      }
    }
  }
  return out;
}
export const chronological = (a: Entry, b: Entry) => a.at - b.at || a.title.localeCompare(b.title);
export const actions = (entries: Entry[]) =>
  entries
    .filter((a) => a.priority < 9)
    .sort((a, b) => a.priority - b.priority || chronological(a, b));
export function filterEvents(
  rows: Participation[],
  f: typeof blankFilters,
  sort: string,
  projects: Map<string, string>,
  now: number,
) {
  const list = rows
    .map((e) => {
      const dates = schedule(e, now);
      const next = dates
        .filter((x) => x.priority !== 10 && x.at >= now && Number.isFinite(x.at))
        .sort(chronological)[0];
      return { e, next, dates };
    })
    .filter(({ e, next, dates }) => {
      const fields = [
        e.name,
        e.organizer,
        e.college,
        projects.get(e.project),
        e.team,
        typeName(e),
        e.venue,
        e.domain,
        e.registrationId,
      ]
        .join(' ')
        .toLocaleLowerCase();
      return (
        fields.includes(f.query.trim().toLocaleLowerCase()) &&
        (!f.type || typeName(e) === f.type) &&
        (!f.mode || e.mode === f.mode) &&
        (!f.status || stage(e) === f.status) &&
        (!f.registration || f.registration === e.registration) &&
        (!f.project || e.project === f.project) &&
        (!f.organizer || f.organizer === e.organizer) &&
        (!f.team || Boolean(e.team) === (f.team === 'Team')) &&
        (!f.year || (e.start || e.created).startsWith(f.year)) &&
        (!f.from || (e.end || e.start) >= f.from) &&
        (!f.to || (!!e.start && e.start <= f.to)) &&
        (!f.due ||
          (f.due === 'Upcoming'
            ? !!next
            : dates.some((d) => d.priority === 1) ||
              e.milestones.some((m) => m.required && !m.files.length)))
      );
    });
  return list.sort(({ e: a, next: x }, { e: b, next: y }) => {
    switch (sort) {
      case 'Event name':
        return a.name.localeCompare(b.name);
      case 'Event date':
        return (a.start || 'z').localeCompare(b.start || 'z');
      case 'Recently created':
        return b.created.localeCompare(a.created);
      case 'Recently updated':
        return b.updated.localeCompare(a.updated);
      case 'Participation stage':
        return stage(a).localeCompare(stage(b));
      default:
        return (x?.at ?? Infinity) - (y?.at ?? Infinity) || b.updated.localeCompare(a.updated);
    }
  });
}
export function changes(e: Participation, old?: Participation) {
  const notes: string[] = [];
  if (!old || stage(old) !== stage(e)) notes.push(stage(e));
  if (old && old.archived !== e.archived) notes.push(e.archived ? 'Archived' : 'Restored');
  if (!old || old.registration !== e.registration) notes.push('Registration · ' + e.registration);
  for (const m of e.milestones) {
    const prior = old?.milestones.find((v) => v.id === m.id);
    if (JSON.stringify(prior) !== JSON.stringify(m))
      notes.push(
        [m.title || m.kind, m.date, m.done ? 'Done' : 'Pending'].filter(Boolean).join(' · '),
      );
  }
  if (e.result && old?.result !== e.result) notes.push(e.result);
  return {
    at: e.updated,
    text: notes.join(' / ') || 'Event updated',
    files: [...new Set([...e.files, ...e.milestones.flatMap((m) => m.files)])],
  };
}
