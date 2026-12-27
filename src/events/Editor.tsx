import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Plus, Trash2, ExternalLink, Save } from 'lucide-react';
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
import { go, useEvents } from './EventsContext';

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
  const props = { value, required, onChange: (e: { target: { value: string } }) => set(e.target.value) };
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
      return JSON.parse(sessionStorage.getItem(draftKey) || 'null');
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
    return focus === 'add-wait' && !restored ? { ...e, waiting: [...e.waiting, newWait()] } : e;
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
  useEffect(() => {
    if (!dirty || lock.current) return;
    try {
      sessionStorage.setItem(draftKey, JSON.stringify(data));
    } catch {
      report('Draft storage unavailable. Keep this page open.');
    }
  }, [data, dirty, draftKey]);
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
  const save = () => {
    if (lock.current || busy) return;
    const name = data.name.trim();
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
    if ([data.registrationLink, data.submissionLink].some((v) => v && !sanitizeExternalUrl(v)))
      return report('Use a valid http or https link.');
    lock.current = true;
    if (!ctx.save({ ...data, name })) {
      lock.current = false;
      return report('Unable to save — Retry. Check available device storage.');
    }
    sessionStorage.removeItem(draftKey);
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
  const field = (key: keyof Participation, name: string, options?: string[], type = 'text') => (
    <Field
      name={name}
      value={String(data[key])}
      options={options}
      type={type}
      set={(v) => patch({ [key]: v })}
      required={['name', 'type', 'zone', 'registration', 'status'].includes(key)}
    />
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
            {!readonly && <button onClick={() => change(ids.filter((i) => i !== id))}>Unlink</button>}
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
      ...((Intl as typeof Intl & { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.(
        'timeZone',
      ) || []),
    ]),
  );
  return (
    <>
      <div className="ev-head">
        <button onClick={() => go('/events')}>
          <ArrowLeft /> My events
        </button>
        <h1>{existing ? 'Event details' : copy ? 'Duplicate event' : 'Add event'}</h1>
      </div>
      <div className="ev-editor">
        <fieldset disabled={busy}>
          <div className="ev-panel ev-fields">
            {field('name', 'Event name *')}
            {field('type', 'Event type', types)}
            {data.type === 'Other' && field('customType', 'Custom type')}
            {field('status', 'Participation status', [...stages, 'Custom'])}
            {data.status === 'Custom' && field('customStatus', 'Custom status')}
            <label>
              Linked project
              <select value={data.project} onChange={(e) => patch({ project: e.target.value })}>
                <option value="">No project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <div id="ev-dates" tabIndex={-1}>
              {field('start', 'Start date', undefined, 'date')}
            </div>
            <div id="ev-end" tabIndex={-1}>
              {field('end', 'End date', undefined, 'date')}
            </div>
            {field('zone', 'Event time zone', zones)}
          </div>
          <details className="ev-panel">
            <summary>Organizer, venue & notes</summary>
            <div className="ev-fields">
              {field('organizer', 'Organizer')}
              {field('college', 'College or institution')}
              {field('domain', 'Domain')}
              {field('mode', 'Event mode', modes)}
              {field('venue', 'Venue')}
              {field('contact', 'Event contact')}
              {field('description', 'Description', undefined, 'area')}
              {field('notes', 'Notes', undefined, 'area')}
            </div>
          </details>
          <details className="ev-panel" id="ev-registration" tabIndex={-1}>
            <summary>Registration & team</summary>
            <div className="ev-fields">
              {field('registration', 'Registration status', registration)}
              {field('registrationId', 'Registration ID')}
              {field('registrationLink', 'Registration link', undefined, 'url')}
              {field('submissionLink', 'Submission link', undefined, 'url')}
              {field('team', 'Team name')}
              {field('members', 'Team members', undefined, 'area')}
            </div>
          </details>
          <section className="ev-panel">
            <div className="ev-head">
              <h2>Milestones & submissions</h2>
              <button onClick={() => patch({ milestones: [...data.milestones, newStep()] })}>
                <Plus /> Add milestone
              </button>
            </div>
            {data.milestones.map((m) => {
              const change = (v: Partial<typeof m>) =>
                patch({ milestones: data.milestones.map((x) => (x.id === m.id ? { ...m, ...v } : x)) });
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
                    <Field name="Milestone title" value={m.title} set={(title) => change({ title })} />
                    <Field
                      name="Deadline"
                      type="datetime-local"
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
                      onClick={() => patch({ milestones: data.milestones.filter((x) => x !== m) })}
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
                patch({ waiting: data.waiting.map((x) => (x.id === w.id ? { ...w, ...v } : x)) });
              return (
                <div className="ev-block" id={'ev-' + w.id} key={w.id} tabIndex={-1}>
                  <div
                    id={i === data.waiting.length - 1 ? 'ev-add-wait' : undefined}
                    tabIndex={-1}
                    className="ev-fields"
                  >
                    <Field name="Waiting item" value={w.title} set={(title) => change({ title })} />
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
                  <button onClick={() => patch({ waiting: data.waiting.filter((x) => x !== w) })}>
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
        </fieldset>
        <div className="ev-line ev-save">
          {error ? (
            <span role="alert">{error}</span>
          ) : (
            <small>
              {busy ? 'Uploading…' : dirty ? 'Unsaved changes · draft kept in this tab' : ctx.status}
            </small>
          )}
          <button
            disabled={busy}
            onClick={() => {
              if (!dirty || confirm('Discard unsaved changes? Vault uploads will remain.')) {
                sessionStorage.removeItem(draftKey);
                back();
              }
            }}
          >
            Cancel
          </button>
          <button className="ev-primary" disabled={busy} onClick={save}>
            <Save /> Save event
          </button>
        </div>
      </div>
    </>
  );
}
