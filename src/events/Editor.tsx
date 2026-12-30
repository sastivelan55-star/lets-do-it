import { useEffect, useRef, useState } from 'react';
import { Capture, CaptureIcons, initial, methods, type Input } from './Capture';
import Profile from './Profile';
import { storeFile } from './documents';
import { dateKinds, duplicate, labels, type extract } from './extract';
import {
  ArrowLeft,
  ChevronDown,
  TriangleAlert,
  Plus,
  Trash2,
  ExternalLink,
  Save,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { sanitizeExternalUrl } from '../utils/urlSanitizer';
import {
  createEvent,
  types,
  stages,
  kinds,
  modes,
  registration,
  newStep,
  newWait,
  instant,
  safeZone,
  type Participation,
} from './model';
import { openEvent, useEvents } from './EventsContext';

function Field({
  name,
  value,
  set,
  options,
  type = 'text',
  required = false,
}: {
  name: string;
  value: string;
  set: (v: string) => void;
  options?: string[];
  type?: string;
  required?: boolean;
}) {
  const props = {
    value,
    required,
    onChange: (e: { target: { value: string } }) => set(e.target.value),
  };
  const href = type === 'url' && sanitizeExternalUrl(value);
  return (
    <label>
      {name}
      {options ? (
        <select {...props}>
          {!required && <option value="">Not specified</option>}
          {options.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      ) : type === 'area' ? (
        <textarea {...props} rows={3} />
      ) : (
        <input {...props} type={type} maxLength={400} />
      )}
      {href && (
        <a href={href} target="_blank" rel="noreferrer">
          Open link <ExternalLink size={14} />
        </a>
      )}
    </label>
  );
}

export default function Editor({
  existing,
  copy,
  back,
}: {
  existing?: Participation;
  copy?: Participation;
  back: () => void;
}) {
  const ctx = useEvents()!;
  const { settings, projects, tasks, uploads, uploadFile, getDownloadUrl } = useApp();
  const params = new URLSearchParams(location.search);
  const focus = params.get('focus');
  const draftKey = ctx.key + '.draft.' + (existing?.id || (copy?.id && 'copy' + copy.id) || 'new');
  const [restored] = useState<Participation | undefined>(() => {
    try {
      return JSON.parse(
        localStorage.getItem(draftKey) || sessionStorage.getItem(draftKey) || 'null',
      );
    } catch {
      return undefined;
    }
  });
  const [data, set] = useState<Participation>(() => {
    const selected = params.get('day') || '';
    const fresh = createEvent(
      safeZone(settings.timezone),
      /^\d{4}-\d{2}-\d{2}$/.test(selected) ? selected : '',
    );
    const e =
      restored ||
      existing ||
      (copy
        ? {
            ...copy,
            work: undefined,
            extra: { ...copy.extra, payment: '', proof: '' },
            id: fresh.id,
            name: copy.name + ' (copy)',
            archived: false,
            status: 'Draft',
            registration: 'Unknown',
            registrationId: '',
            result: '',
            files: [],
            log: [],
            created: '',
            updated: '',
            waiting: [],
            milestones: copy.milestones.map((m) => ({
              ...m,
              id: crypto.randomUUID(),
              files: [],
              done: false,
              task: '',
            })),
          }
        : fresh);
    const normalized = { ...fresh, ...e };
    return focus === 'add-wait' && !restored
      ? { ...normalized, waiting: [...e.waiting, newWait()] }
      : normalized;
  });
  const [error, report] = useState('');
  const [busy, uploading] = useState(false);
  const lock = useRef(false);
  const [dirty, mark] = useState(Boolean(restored) || focus === 'add-wait');
  const patch = (p: Partial<Participation>) => {
    mark(true);
    set((prev) => ({ ...prev, ...p }));
    report('');
  };
  const smart = !existing && !copy;
  const [input, replace] = useState<Input>(() => {
    try {
      return { ...initial, ...JSON.parse(localStorage.getItem(draftKey + '.input') || '{}') };
    } catch {
      return initial;
    }
  });
  const [processing, setProcessing] = useState(false);
  const [search, find] = useState('');
  const [duplicateEvent, offer] = useState<Participation>();
  const [leaving, leave] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const fileKey = draftKey + '.file';
  const [edited, touch] = useState<Set<string>>(
    () => new Set(restored?.extra?.edited?.split(',') || []),
  );
  const protectedKeys = useRef(edited);
  const [expanded, expand] = useState(!smart || Boolean(restored?.extra?.expanded));
  const updateInput = (p: Partial<Input>) => {
    mark(true);
    replace((old) => ({ ...old, ...p }));
    if (
      p.hash !== undefined &&
      p.hash !== input.hash &&
      data.sourceFile === input.hash &&
      input.hash
    ) {
      const extra = { ...data.extra };
      delete extra.vault;
      patch({ extra, source: '', sourceFile: '' });
    }
  };
  function resetDraft() {
    localStorage.removeItem(draftKey);
    localStorage.removeItem(draftKey + '.input');
    sessionStorage.removeItem(draftKey);
    void storeFile(fileKey).catch(() => {});
  }
  function confirmField(k: string) {
    edit(k, {});
  }
  function edit(k: string, p: Partial<Participation>) {
    protectedKeys.current = new Set([...protectedKeys.current, k]);
    touch(protectedKeys.current);
    const review = { ...data.review };
    delete review[k];
    patch({ ...p, review });
  }
  const reg = data.milestones.find((m) => m.kind === 'Registration');
  function apply(
    result: ReturnType<typeof extract>,
    source: string,
    sourceFile: string,
    vault: string,
  ) {
    mark(true);
    set((prev) => {
      const next = {
        ...prev,
        extra: { ...prev.extra },
        evidence: { ...prev.evidence },
        review: { ...prev.review },
        milestones: [...prev.milestones],
        source,
        sourceFile,
      };
      // Clear previous automatic suggestions only. User edits and linked tasks survive a retry.
      for (const k of Object.keys(prev.evidence)) {
        if (protectedKeys.current.has(k) || (k === 'start' && params.get('day'))) continue;
        delete next.evidence[k];
        delete next.review[k];
        if (dateKinds[k]) {
          next.milestones = next.milestones.filter(
            (m) => m.kind !== dateKinds[k] || m.task || m.done || m.files.length || m.title,
          );
        } else if (Object.hasOwn(prev, k)) Object.assign(next, { [k]: '' });
        else delete next.extra[k];
      }
      delete next.extra.vault;
      for (const [k, line] of Object.entries(result.evidence)) {
        if (protectedKeys.current.has(k) || (k === 'start' && params.get('day'))) continue;
        const v = result.values[k] || '';
        const kind = dateKinds[k];
        if (kind) {
          const index = next.milestones.findIndex((m) => m.kind === kind);
          if (index >= 0 && next.milestones[index].date && !prev.evidence[k]) continue;
          if (v) {
            const step = { ...(next.milestones[index] || newStep()), kind, date: v };
            if (index < 0) next.milestones.push(step);
            else next.milestones[index] = step;
          }
        } else if (Object.hasOwn(prev, k)) {
          if (v) Object.assign(next, { [k]: v });
        } else if (v) next.extra[k] = v;
        next.evidence[k] = line;
        if (result.review[k]) next.review[k] = result.review[k];
        else delete next.review[k];
      }
      if (vault) next.extra.vault = vault;
      return next;
    });
  }
  function close() {
    if (!dirty && !processing) {
      back();
      return;
    }
    leave(true);
    dialog.current?.showModal();
  }
  function dismiss() {
    dialog.current?.close();
    leave(false);
    offer(undefined);
  }
  const extra = (k: string, name = labels[k], type = 'text', options?: string[]) =>
    wrap(
      k,
      <Field
        name={name}
        value={data.extra[k] || ''}
        type={type}
        options={options}
        set={(v) => edit(k, { extra: { ...data.extra, [k]: v } })}
      />,
    );
  function wrap(k: string, node: React.ReactNode) {
    return (
      <div key={k} className={data.review[k] ? 'cap-uncertain' : ''}>
        {node}
        {data.review[k] && (
          <button onClick={() => confirmField(k)}>
            <TriangleAlert />
            Please confirm
          </button>
        )}
        {data.evidence[k] && (
          <details>
            <summary>Source</summary>
            <small>{data.review[k] || data.evidence[k]}</small>
          </details>
        )}
      </div>
    );
  }
  function deadline(value: string) {
    const m = reg || newStep();
    edit('deadline', {
      milestones: reg
        ? data.milestones.map((x) => (x === reg ? { ...x, date: value } : x))
        : [...data.milestones, { ...m, date: value }],
    });
  }
  useEffect(() => {
    if (!dirty || lock.current) return;
    try {
      localStorage.setItem(
        draftKey,
        JSON.stringify({
          ...data,
          extra: { ...data.extra, edited: [...edited].join(','), expanded: expanded ? '1' : '' },
        }),
      );
      localStorage.setItem(draftKey + '.input', JSON.stringify(input));
    } catch {
      report('Draft storage unavailable. Keep this page open.');
    }
  }, [data, dirty, draftKey, input, edited, expanded]);
  useEffect(() => {
    const scroller = document.querySelector('.route-transition');
    if (scroller) scroller.scrollTop = 0;
    const el = document.getElementById('ev-' + focus);
    if (el) {
      el.closest('details')?.setAttribute('open', '');
      el.scrollIntoView({ block: 'center' });
      el.focus({ preventScroll: true });
    }
  }, [focus]);
  const save = (separate = false) => {
    if (lock.current || busy || processing) return;
    const name = data.name.trim().replace(/\s+/g, ' ');
    if (!name) return report('Enter an event name.');
    if (safeZone(data.zone) !== data.zone) return report('Choose a valid time zone.');
    if (data.start && !Number.isFinite(instant(data.start + 'T00:00', data.zone)))
      return report('Start date is unavailable in this time zone.');
    if (data.end && data.start && data.end < data.start)
      return report('End date cannot be before the start date.');
    if (data.waiting.some((w) => !w.title.trim()))
      return report('Enter a title for each waiting item or remove the empty item.');
    if (data.milestones.some((m) => m.date && !Number.isFinite(instant(m.date, data.zone))))
      return report('A milestone falls in a clock change. Choose another time.');
    if (
      [
        data.registrationLink,
        data.submissionLink,
        data.extra.website,
        data.extra.qr,
        data.extra.map,
      ].some((v) => v && !sanitizeExternalUrl(v))
    )
      return report('Use a valid http or https link.');
    if (
      [data.extra.min, data.extra.max].some(
        (x) => x && (!Number.isInteger(Number(x)) || Number(x) < 1),
      )
    )
      return report('Team sizes must be positive whole numbers.');
    if (data.extra.min && data.extra.max && Number(data.extra.min) > Number(data.extra.max))
      return report('Check minimum and maximum team size.');
    if (
      data.start &&
      data.extra.time &&
      !Number.isFinite(instant(data.start + 'T' + data.extra.time, data.zone))
    )
      return report('Choose a valid local time.');
    if (data.extra.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.extra.email))
      return report('Check the contact email.');
    if (smart && !separate) {
      const found = ctx.events.find((e) =>
        duplicate(e, { ...data, sourceFile: data.sourceFile || (!data.source ? input.hash : '') }),
      );
      if (found) {
        offer(found);
        dialog.current?.showModal();
        return;
      }
    }
    lock.current = true;
    const work = data.work && structuredClone(data.work);
    if (work && existing?.members !== data.members) {
      const names = data.members
        .split('\n')
        .map((n) => n.trim())
        .filter(Boolean);
      const people = names.map(
        (name) => work.people.find((p) => p.name === name) || { id: crypto.randomUUID(), name },
      );
      if (
        work.people.some((p) => !names.includes(p.name)) &&
        !confirm('Remove omitted team members and their assignments?')
      ) {
        lock.current = false;
        return;
      }
      work.people = people;
      for (const r of work.rounds)
        for (const i of r.items)
          if (i.member && !people.some((p) => p.id === i.member)) i.member = '';
    }
    const extra = { ...data.extra };
    delete extra.edited;
    delete extra.expanded;
    if (smart && input.vault && (!data.source || input.hash === data.sourceFile))
      extra.vault = input.vault;
    const source =
      data.source ||
      (input.method === 1 ? sanitizeExternalUrl(input.url) : input.origin || input.filename) ||
      '';

    if (
      !ctx.save({
        ...data,
        work,
        name,
        extra,
        source,
        sourceFile: data.sourceFile || (!data.source ? input.hash : ''),
      })
    ) {
      lock.current = false;
      return report('Unable to save — Retry. Check available device storage.');
    }
    resetDraft();
    ctx.preferences({
      tab: existing ? ctx.prefs.tab : 'All events',
      ...(existing
        ? {}
        : {
            filters: {
              ...ctx.prefs.filters,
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
            },
            sort: 'Recently created',
          }),
    });
    back();
  };
  const field = (key: keyof Participation, name: string, options?: string[], type = 'text') =>
    wrap(
      key,
      <Field
        name={name}
        value={String(data[key] ?? '')}
        options={options}
        type={type}
        set={(v) => edit(key, { [key]: v })}
        required={['name', 'zone', 'registration', 'status'].includes(key)}
      />,
    );
  const files = (ids: string[], change: (v: string[]) => void, title: string, readonly = false) => (
    <div className="ev-files">
      {ids.map((id) => {
        const file = uploads.find((u) => u.id === id);
        return (
          <div key={id} className="ev-line">
            <button
              disabled={!file}
              onClick={async () => {
                if (!file) return;
                try {
                  const url = await getDownloadUrl(file.filePath);
                  const link = document.createElement('a');
                  link.href = url;
                  link.target = '_blank';
                  link.rel = 'noopener noreferrer';
                  link.click();
                } catch {
                  report('Unable to open this Vault file.');
                }
              }}
            >
              {file?.fileName || 'Vault file unavailable'}
            </button>
            {!readonly && (
              <button onClick={() => change(ids.filter((i) => i !== id))}>Unlink</button>
            )}
          </div>
        );
      })}
      {!readonly && (
        <div className="ev-fields">
          <label>
            Link Vault file
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) change([...ids, e.target.value]);
              }}
            >
              <option value="">Choose file</option>
              {uploads
                .filter((u) => !ids.includes(u.id))
                .map((u) => (
                  <option value={u.id} key={u.id}>
                    {u.fileName}
                  </option>
                ))}
            </select>
          </label>
          {ctx.guest ? (
            <small>Sign in to upload files to Vault.</small>
          ) : (
            <label>
              {title}
              <input
                type="file"
                disabled={busy}
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  uploading(true);
                  try {
                    const u = await uploadFile(f, '[Event:' + data.id + '] ' + title);
                    change([...ids, u.id]);
                  } catch {
                    report('Upload failed. Check your session and retry.');
                  } finally {
                    uploading(false);
                  }
                }}
              />
            </label>
          )}
        </div>
      )}
    </div>
  );
  const zones = Array.from(
    new Set([
      'UTC',
      safeZone(settings.timezone),
      data.zone,
      ...((
        Intl as typeof Intl & { supportedValuesOf?: (k: string) => string[] }
      ).supportedValuesOf?.('timeZone') || []),
    ]),
  );
  return (
    <>
      <div className="cap-heading">
        <button disabled={busy} onClick={close}>
          <ArrowLeft />
          My events
        </button>
        <h1>{existing ? 'Event details' : copy ? 'Duplicate event' : 'Add event'}</h1>
        {smart && <p>Check the details we found before saving.</p>}
      </div>
      {smart && (
        <div className="ev-line cap-tabs">
          {methods.map((m, i) => {
            const Icon = CaptureIcons[i];
            return (
              <button
                key={m}
                disabled={busy}
                aria-pressed={input.method === i}
                onClick={() => updateInput({ method: i })}
              >
                <Icon />
                {m}
              </button>
            );
          })}
        </div>
      )}
      <div className={'ev-editor ' + (smart && input.method !== 3 ? 'cap-grid' : '')}>
        {smart && (
          <Capture
            input={input}
            change={updateInput}
            apply={apply}
            fileKey={fileKey}
            busy={processing}
            setBusy={setProcessing}
          />
        )}
        <div className="cap-review">
          <fieldset disabled={busy}>
            <section className="ev-panel">
              <h2>Review details</h2>
              {data.source && (
                <p>
                  Source ·{' '}
                  {sanitizeExternalUrl(data.source) ? (
                    <a
                      href={sanitizeExternalUrl(data.source)!}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      {data.source}
                    </a>
                  ) : (
                    data.source
                  )}
                </p>
              )}
              {data.extra.vault &&
                files(
                  [data.extra.vault],
                  () => patch({ extra: { ...data.extra, vault: '' } }),
                  'Source',
                  true,
                )}
              <div className="cap-fields">
                {field('name', 'Event name *')}
                {field('status', smart ? 'Stage' : 'Participation status', [...stages, 'Custom'])}
                <div id="ev-dates" tabIndex={-1}>
                  {field('start', smart ? 'Event date' : 'Start date', undefined, 'date')}
                  {extra('time', 'Start time (optional)', 'time')}
                </div>
                {wrap(
                  'deadline',
                  <>
                    <Field
                      name="Registration deadline"
                      value={reg?.date.slice(0, 10) || ''}
                      set={(d) => deadline(d ? d + (reg?.date.slice(10) || '') : '')}
                      type="date"
                    />
                    <label>
                      Deadline time (optional)
                      <input
                        type="time"
                        disabled={!reg?.date}
                        value={reg?.date.slice(11) || ''}
                        onChange={(e) =>
                          deadline(
                            reg!.date.slice(0, 10) + (e.target.value ? 'T' + e.target.value : ''),
                          )
                        }
                      />
                    </label>
                  </>,
                )}
                {wrap(
                  'venue',
                  <label>
                    {smart ? 'Location' : 'Venue'}
                    <input
                      aria-label={smart ? 'Location' : 'Venue'}
                      list="ev-venues"
                      value={data.venue}
                      onChange={(e) => edit('venue', { venue: e.target.value })}
                    />
                    <datalist id="ev-venues">
                      {Array.from(new Set(ctx.events.map((x) => x.venue).filter(Boolean))).map(
                        (v) => (
                          <option key={v} value={v} />
                        ),
                      )}
                    </datalist>
                  </label>,
                )}
                <div>
                  <label>
                    {smart ? 'Link existing project (optional)' : 'Linked project'}
                    <select
                      value={data.project}
                      onChange={(e) => patch({ project: e.target.value })}
                    >
                      <option value="">No project</option>
                      {projects
                        .filter(
                          (p) =>
                            p.id === data.project ||
                            p.name.toLowerCase().includes(search.toLowerCase()),
                        )
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  {projects.length > 0 && (
                    <input
                      aria-label="Search projects"
                      type="search"
                      placeholder="Search projects"
                      value={search}
                      onChange={(e) => find(e.target.value)}
                    />
                  )}
                </div>
                {data.status === 'Custom' && field('customStatus', 'Custom status')}
              </div>
              {Object.keys(data.review).length > 0 && (
                <div className="cap-warnings">
                  <strong>
                    <TriangleAlert /> Please confirm
                  </strong>
                  {Object.entries(data.review).map(([k, v]) => (
                    <div key={k}>
                      <span>
                        {labels[k]} · {v}
                      </span>
                      <button onClick={() => confirmField(k)}>Confirm {labels[k]}</button>
                    </div>
                  ))}
                  <small>Check the original source. Unknown values can stay empty.</small>
                </div>
              )}
            </section>
            {smart && (
              <button aria-expanded={expanded} onClick={() => expand(!expanded)}>
                {expanded ? 'Hide details' : 'More details'}
                <ChevronDown />
              </button>
            )}
            <div className="cap-more" hidden={!expanded}>
              <details className="ev-panel">
                <summary>Event information</summary>
                <div className="ev-fields">
                  {field('type', 'Event type', types)}
                  {data.type === 'Other' && field('customType', 'Custom type')}
                  {field('organizer', 'Organizer')}
                  {field('college', 'College or institution')}
                  {extra('department')}
                  {field('domain', 'Domain')}
                  {field('description', 'Description', undefined, 'area')}
                  {extra('website', 'Website', 'url')}
                  {field('mode', 'Event mode', modes)}
                </div>
              </details>
              <details className="ev-panel" id="ev-registration" tabIndex={-1}>
                <summary>Registration</summary>
                <div className="ev-fields">
                  {field('registration', 'Registration status', registration)}
                  {field('registrationId', 'Registration ID')}
                  {field('registrationLink', 'Registration link', undefined, 'url')}
                  {extra('fee')}
                  {extra('payment', 'Payment status', 'text', [
                    'Pending',
                    'Paid',
                    'Waived',
                    'Refunded',
                  ])}
                </div>
                {files(
                  data.extra.proof ? [data.extra.proof] : [],
                  (ids) => patch({ extra: { ...data.extra, proof: ids.at(-1) || '' } }),
                  'Confirmation proof',
                )}
              </details>
              <details className="ev-panel">
                <summary>Team</summary>
                <div className="ev-fields">
                  {extra('teamType', 'Participation', 'text', ['Solo', 'Team'])}
                  {field('team', 'Team name')}
                  {extra('min', labels.min, 'number')}
                  {extra('max', labels.max, 'number')}
                  {extra('leader', 'Team leader')}
                  <label>
                    Reuse saved members
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value)
                          patch({
                            members: [data.members, e.target.value].filter(Boolean).join('\n'),
                          });
                      }}
                    >
                      <option value="">Choose members</option>
                      {Array.from(
                        new Set(ctx.events.flatMap((e) => e.members.split('\n')).filter(Boolean)),
                      ).map((m) => (
                        <option key={m}>{m}</option>
                      ))}
                    </select>
                  </label>
                  {field('members', 'Team members', undefined, 'area')}
                </div>
              </details>
              <Profile onTeam={(team, members) => patch({ team, members })} />
              <details className="ev-panel">
                <summary>Location and contacts</summary>
                <div className="ev-fields">
                  {['city', 'state', 'country', 'address'].map((k) => extra(k))}
                  {extra('map', 'Map link', 'url')}
                  {field('contact', 'Contact person')}
                  {extra('phone', 'Phone', 'tel')}
                  {extra('email', 'Email', 'email')}
                  {extra('report')}
                </div>
              </details>
              <details className="ev-panel">
                <summary>Submission requirements</summary>
                <div className="ev-fields">
                  {field('submissionLink', 'Submission link', undefined, 'url')}
                  {[
                    'filesNeeded',
                    'formats',
                    'size',
                    'slides',
                    'words',
                    'problem',
                    'requirements',
                    'ppt',
                  ].map((k) => extra(k, labels[k], 'area'))}
                </div>
              </details>
              <details className="ev-panel">
                <summary>Additional information</summary>
                <div className="ev-fields">
                  {['eligibility', 'prize', 'accommodation', 'food', 'travel'].map((k) =>
                    extra(k, labels[k], 'area'),
                  )}
                  {extra('qr', 'QR destination', 'url')}
                  {field('notes', 'Notes', undefined, 'area')}
                </div>
              </details>
              <section className="ev-panel">
                <h2>Important dates</h2>
                <div className="ev-fields">
                  <div id="ev-end" tabIndex={-1}>
                    {field('end', 'End date', undefined, 'date')}
                  </div>
                  {field('zone', 'Event time zone', zones)}
                </div>
              </section>
              <section className="ev-panel">
                <div className="ev-head">
                  <h2 id="ev-milestones">Milestones & submissions</h2>
                  <button onClick={() => patch({ milestones: [...data.milestones, newStep()] })}>
                    <Plus /> Add milestone
                  </button>
                </div>
                {data.milestones.map((m) => {
                  const change = (v: Partial<typeof m>) =>
                    edit(Object.keys(dateKinds).find((k) => dateKinds[k] === m.kind) || m.id, {
                      milestones: data.milestones.map((x) => (x.id === m.id ? { ...m, ...v } : x)),
                    });
                  return (
                    <div className="ev-block" id={'ev-' + m.id} key={m.id} tabIndex={-1}>
                      {m.id === focus && ['Team confirmation', 'Registration'].includes(m.kind) && (
                        <button
                          onClick={() => {
                            const panel = document.getElementById('ev-registration')!;
                            panel.setAttribute('open', '');
                            panel.scrollIntoView({ block: 'center' });
                            panel.focus();
                          }}
                        >
                          Review registration & team
                        </button>
                      )}
                      <div className="ev-fields">
                        <Field
                          name="Milestone type"
                          value={m.kind}
                          options={kinds}
                          required
                          set={(kind) => change({ kind })}
                        />
                        <Field
                          name="Milestone title"
                          value={m.title}
                          set={(title) => change({ title })}
                        />
                        <Field
                          name="Deadline"
                          type={m.date.length === 10 ? 'date' : 'datetime-local'}
                          value={m.date}
                          set={(date) => change({ date })}
                        />
                        <label>
                          Preparation task
                          <select value={m.task} onChange={(e) => change({ task: e.target.value })}>
                            <option value="">No task</option>
                            {tasks
                              .filter(
                                (t) =>
                                  !t.isDeleted &&
                                  !data.milestones.some((x) => x.id !== m.id && x.task === t.id),
                              )
                              .map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.title}
                                  {t.completedAt ? ' ✓' : ''}
                                </option>
                              ))}
                          </select>
                        </label>
                      </div>
                      <div className="ev-line">
                        <label>
                          <input
                            type="checkbox"
                            checked={m.required}
                            onChange={() => change({ required: !m.required })}
                          />{' '}
                          File required
                        </label>
                        <label>
                          <input
                            type="checkbox"
                            checked={m.done}
                            onChange={() => change({ done: !m.done })}
                          />{' '}
                          Completed
                        </label>
                        <button
                          onClick={() =>
                            edit(
                              Object.keys(dateKinds).find((k) => dateKinds[k] === m.kind) || m.id,
                              { milestones: data.milestones.filter((x) => x !== m) },
                            )
                          }
                        >
                          <Trash2 /> Remove milestone
                        </button>
                      </div>
                      {files(m.files, (v) => change({ files: v }), 'Upload ' + m.kind)}
                    </div>
                  );
                })}
              </section>
              <section className="ev-panel">
                <div className="ev-head">
                  <h2>Waiting for</h2>
                  <button onClick={() => patch({ waiting: [...data.waiting, newWait()] })}>
                    <Plus /> Add waiting item
                  </button>
                </div>
                {data.waiting.map((w, i) => {
                  const change = (v: Partial<typeof w>) =>
                    patch({
                      waiting: data.waiting.map((x) => (x.id === w.id ? { ...w, ...v } : x)),
                    });
                  return (
                    <div className="ev-block" id={'ev-' + w.id} key={w.id} tabIndex={-1}>
                      <div
                        id={i === data.waiting.length - 1 ? 'ev-add-wait' : undefined}
                        tabIndex={-1}
                        className="ev-fields"
                      >
                        <Field
                          name="Waiting item"
                          value={w.title}
                          set={(title) => change({ title })}
                        />
                        <Field
                          name="Responsible person or organization"
                          value={w.person}
                          set={(person) => change({ person })}
                        />
                        <Field
                          name="Follow-up date"
                          type="date"
                          value={w.date}
                          set={(date) => change({ date })}
                        />
                        <Field
                          name="Response status"
                          options={['Waiting', 'Received', 'Resolved']}
                          required
                          value={w.status}
                          set={(status) => change({ status })}
                        />
                      </div>
                      <button
                        onClick={() => patch({ waiting: data.waiting.filter((x) => x !== w) })}
                      >
                        <Trash2 /> Remove item
                      </button>
                    </div>
                  );
                })}
              </section>
              <details className="ev-panel">
                <summary>Results, files & certificates</summary>
                {field('result', 'Result', undefined, 'area')}
                {files(data.files, (v) => patch({ files: v }), 'Upload event file or certificate')}
              </details>
              {data.log.length > 0 && (
                <details className="ev-panel">
                  <summary>Participation & submission history</summary>
                  {data.log.map((l, i) => (
                    <div className="ev-block" key={i}>
                      <small>{new Date(l.at).toLocaleString()}</small>
                      <p>{l.text}</p>
                      {files(l.files, () => {}, '', true)}
                    </div>
                  ))}
                </details>
              )}
            </div>
          </fieldset>
          <div className="ev-line ev-save">
            {error ? (
              <span role="alert">{error}</span>
            ) : (
              <small>
                {busy
                  ? 'Uploading…'
                  : dirty
                    ? 'Unsaved changes · draft kept on this device'
                    : ctx.status}
              </small>
            )}

            <button disabled={busy} onClick={close}>
              Cancel
            </button>
            <button disabled={busy || processing} className="ev-primary" onClick={() => save()}>
              <Save />
              Save event
            </button>
          </div>
        </div>
      </div>
      <dialog className="ev-panel cap-dialog" ref={dialog} onCancel={dismiss}>
        {leaving ? (
          <>
            <h2>Keep your changes?</h2>
            <p>Drafts stay on this device. Vault uploads are kept separately.</p>
            <div className="ev-line">
              <button
                onClick={() => {
                  try {
                    localStorage.setItem(
                      draftKey,
                      JSON.stringify({
                        ...data,
                        extra: { ...data.extra, edited: [...edited].join(',') },
                      }),
                    );
                    localStorage.setItem(draftKey + '.input', JSON.stringify(input));
                    back();
                  } catch {
                    dismiss();
                    report('Unable to save draft. Check device storage.');
                  }
                }}
              >
                Save draft
              </button>
              <button
                onClick={() => {
                  resetDraft();
                  back();
                }}
              >
                Discard changes
              </button>
              <button onClick={dismiss}>Continue editing</button>
            </div>
          </>
        ) : (
          duplicateEvent && (
            <>
              <h2>This event may already be in your workspace.</h2>
              <p>
                {duplicateEvent.name} · {duplicateEvent.start}
              </p>
              <div className="ev-line">
                <button onClick={() => openEvent(duplicateEvent.id)}>Open existing event</button>
                <button
                  onClick={() => {
                    if (lock.current) return;
                    const old = ctx.events.find((e) => e.id === duplicateEvent.id);
                    if (!old || old.updated !== duplicateEvent.updated) {
                      dismiss();
                      report('This event changed. Review and try again.');
                      return;
                    }
                    lock.current = true;
                    const updated = {
                      ...old,
                      extra: { ...old.extra, ...data.extra },
                      evidence: { ...old.evidence, ...data.evidence },
                      review: { ...old.review, ...data.review },
                      milestones: [...old.milestones],
                      files: [...new Set([...old.files, ...data.files])],
                      waiting: [...old.waiting, ...data.waiting],
                    };
                    for (const key of Object.keys(labels).concat([
                      'members',
                      'project',
                      'registrationId',
                      'customType',
                      'customStatus',
                      'result',
                    ])) {
                      const value = data[key as keyof Participation];
                      if (typeof value === 'string' && value)
                        Object.assign(updated, { [key]: value });
                    }
                    delete updated.extra.edited;
                    delete updated.extra.expanded;
                    updated.name = data.name.trim().replace(/\s+/g, ' ');
                    if (edited.has('zone')) updated.zone = data.zone;
                    if (edited.has('status')) updated.status = data.status;
                    if (edited.has('registration')) updated.registration = data.registration;
                    if (data.source) {
                      updated.source = data.source;
                      updated.sourceFile = data.sourceFile;
                    }
                    for (const step of data.milestones) {
                      const i = updated.milestones.findIndex(
                        (m) => m.kind === step.kind && m.title === step.title,
                      );
                      if (i < 0) updated.milestones.push(step);
                      else {
                        const prior = updated.milestones[i];
                        updated.milestones[i] = {
                          ...prior,
                          date: step.date || prior.date,
                          task: step.task || prior.task,
                          required: step.required || prior.required,
                          done: step.done || prior.done,
                          files: [...new Set([...prior.files, ...step.files])],
                        };
                      }
                    }
                    dismiss();
                    if (ctx.save(updated)) {
                      resetDraft();
                      back();
                    } else {
                      lock.current = false;
                      report('Unable to update event.');
                    }
                  }}
                >
                  Update existing event
                </button>
                <button
                  onClick={() => {
                    dismiss();
                    save(true);
                  }}
                >
                  Save as separate event
                </button>
                <button onClick={dismiss}>Cancel</button>
              </div>
            </>
          )
        )}
      </dialog>
    </>
  );
}
