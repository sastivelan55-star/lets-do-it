import { useRef, useState, useEffect, type ReactNode } from 'react';
import {
  ArrowLeft,
  Trophy,
  ExternalLink,
  MoreHorizontal,
  CheckCircle2,
  AlertTriangle,
  Circle,
  Clock,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useEvents, go, openEvent } from './EventsContext';
import { Board, Slot, View, Library, useBoard, type Update } from './WorkspaceFiles';
import {
  uid,
  workspace,
  suggestion,
  current,
  readiness,
  round,
  item,
  kinds,
  states,
  issues,
  snapshot,
  closure,
  validUrl,
  urlKind,
  confirmKind,
  type Round,
  type Item,
  type Fields,
} from './work';
import { chronological, schedule, stages, stage, actions, type Participation } from './model';
import './workspace.css';
const tabs = ['Overview', 'Submissions', 'Team', 'Event kit', 'Outcome'];
const slug = (tab: string) => tab.toLowerCase().replace(' ', '-');
function panel(title: string, children: ReactNode, open = false) {
  return (
    <details className="ev-panel" open={open}>
      <summary>{title}</summary>
      {children}
    </details>
  );
}
function Link({ url, title }: { url?: string; title: string }) {
  const href = validUrl(url || '');
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {title} ↗
    </a>
  ) : null;
}
function Copy({ data }: { data: Fields }) {
  const { tell } = useBoard();
  return (
    <div className="ev-line">
      {Object.entries(data)
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <button
            key={k}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(v);
                tell(k + ' copied.');
              } catch {
                prompt('Copy manually', v);
              }
            }}
          >
            Copy {k}
          </button>
        ))}
    </div>
  );
}
function Form({
  labels,
  values = {},
  submit,
  children,
  save = 'Save changes',
}: {
  labels: Fields;
  values?: object;
  submit: (v: Fields) => void;
  children?: ReactNode;
  save?: string;
}) {
  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        const values = Object.fromEntries(new FormData(ev.currentTarget)) as Fields;
        if (
          Object.values(labels).some(
            (label, i) =>
              label.endsWith('|url') &&
              values[Object.keys(labels)[i]] &&
              !validUrl(values[Object.keys(labels)[i]]),
          )
        ) {
          const input = ev.currentTarget.querySelector<HTMLInputElement>('input[type=url]');
          if (input) {
            input.setCustomValidity('Use a public HTTP or HTTPS URL without credentials.');
            input.reportValidity();
            input.oninput = () => input.setCustomValidity('');
          }
          return;
        }
        submit(values);
      }}
    >
      <div className="ev-fields">
        {Object.entries(labels).map(([key, label]) => {
          const [text, type = 'text'] = label.split('|');
          const props = {
            name: key,
            defaultValue: (values as Fields)[key] || '',
            required: text.endsWith('*'),
          };
          return (
            <label key={key}>
              {text}
              {type === 'area' ? (
                <textarea rows={3} {...props} />
              ) : (
                <input
                  {...props}
                  type={type}
                  min={type === 'number' ? 0 : undefined}
                  step={type === 'number' ? 'any' : undefined}
                  pattern={type === 'url' ? 'https?://.*' : undefined}
                />
              )}
            </label>
          );
        })}
        {children}
      </div>
      <button className="ev-primary">{save}</button>
    </form>
  );
}
function Info({ labels }: { labels: Fields }) {
  const { w, update } = useBoard();
  return (
    <Form labels={labels} values={w.info} submit={(v) => update((n) => Object.assign(n.info, v))} />
  );
}
function overviewFields(e: Participation) {
  return {
    Organizer: e.organizer,
    Institution: e.college,
    Type: e.customType || e.type,
    Domain: e.domain,
    Description: e.description,
    'Event date': [e.start, e.extra?.time, e.end].filter(Boolean).join(' '),
    Venue: e.venue,
    Mode: e.mode,
    'Registration ID': e.registrationId,
    Contact: [e.contact, e.extra?.email, e.extra?.phone].filter(Boolean).join(' · '),
  };
}
function Details({ data }: { data: Fields }) {
  return (
    <dl>
      {Object.entries(data)
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
    </dl>
  );
}
function Overview() {
  const { e, w, update } = useBoard();
  const { projects, notes } = useApp();
  const project = projects.find((p) => p.id === e.project);
  const now = useEvents()!.now,
    timeline = schedule(e, now).sort(chronological);
  const next = actions(timeline)[0],
    deadline = timeline.find((x) => x.priority !== 10 && Number.isFinite(x.at) && x.at >= now);
  const info = w.info;
  return (
    <>
      <section className="ev-panel">
        <h2>Current participation</h2>
        <Details
          data={{
            Stage: stage(e),
            Registration: e.registration,
            'Next deadline': deadline ? new Date(deadline.at).toLocaleString() : 'None scheduled',
            'Pending requirements': String(
              w.rounds
                .filter((r) => !r.archived && !r.history.length)
                .flatMap((r) => readiness(w, r)).length,
            ),
          }}
        />
        {next && <button onClick={() => openEvent(e.id, next.target)}>{next.title} →</button>}
      </section>
      {panel(
        'Event information',
        <>
          <Details data={overviewFields(e)} />
          <div className="ev-line">
            <Link url={e.registrationLink} title="Registration" />
            <Link url={e.extra?.website} title="Official website" />
          </div>
        </>,
      )}
      {panel(
        'Important milestones',
        <>
          <button onClick={() => go('/events/' + e.id + '/edit?focus=milestones')}>
            Add or edit milestones
          </button>
          {timeline.map((x) => {
            const m = e.milestones.find((m) => m.id === x.target);
            const related = m && w.rounds.flatMap((r) => r.items).find((i) => i.milestone === m.id);
            return (
              <div key={x.key} className="ev-block">
                <div className="ev-line">
                  <button onClick={() => openEvent(e.id, x.target)}>{x.title}</button>
                  <small>
                    {Number.isFinite(x.at) ? new Date(x.at).toLocaleString() : 'No deadline'} ·{' '}
                    {m && /announcement|Organizer/.test(m.kind) ? 'Announcement' : 'Action'}
                  </small>
                  {related && (
                    <button onClick={() => openEvent(e.id, 'item-' + related.id)}>
                      Open submission
                    </button>
                  )}
                  {m && (
                    <>
                      <button
                        onClick={() =>
                          update((_, d) => {
                            d.milestones.find((y) => y.id === m.id)!.done = !m.done;
                          })
                        }
                      >
                        {m.done ? 'Reopen' : 'Mark complete'}
                      </button>
                      <button onClick={() => openEvent(e.id, 'add-wait')}>Set follow-up</button>
                    </>
                  )}
                </div>
                {m && (
                  <details>
                    <summary>Proof</summary>
                    <Slot id={'proof-' + m.id} title="Milestone proof" />
                  </details>
                )}
              </div>
            );
          })}
        </>,
        true,
      )}
      {panel(
        'Problem statement',
        <>
          <Details
            data={{
              Domain: e.domain,
              Problem: e.extra?.problem,
              Guidelines: e.extra?.requirements,
            }}
          />
          <Info
            labels={{
              problemTitle: 'Title',
              problemId: 'Statement ID',
              constraints: 'Constraints|area',
              guidelines: 'Submission guidelines|area',
            }}
          />
          <Slot id="problem" title="Official document" />
        </>,
      )}
      {panel(
        'Linked project',
        <>
          {project && (
            <>
              <p>{project.description}</p>
              <button onClick={() => go('/#section=projects&project=' + project.id)}>
                Open project <ExternalLink />
              </button>
            </>
          )}
          <label>
            Linked project
            <select
              value={e.project}
              onChange={(ev) =>
                update((_, d) => {
                  d.project = ev.target.value;
                })
              }
            >
              <option value="">No project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </>,
      )}
      {panel(
        'Event notes',
        <>
          <p>{e.notes}</p>
          <Info
            labels={{
              personal: 'Personal notes|area',
              instructions: 'Organizer instructions|area',
              questions: 'Questions|area',
              important: 'Important information|area',
              abstract: 'Event abstract|area',
              solution: 'Proposed solution|area',
              customDescription: 'Submission description|area',
            }}
          />
          <label>
            Linked note
            <select
              value={info.note || ''}
              onChange={(ev) =>
                update((n) => {
                  n.info.note = ev.target.value;
                })
              }
            >
              <option value="">No note</option>
              {notes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title}
                </option>
              ))}
            </select>
          </label>
          <p>{notes.find((n) => n.id === info.note)?.content}</p>
          <button onClick={() => go('/#section=notes')}>Open Notes</button>
          <label>
            <input
              type="checkbox"
              checked={info.noAI === 'yes'}
              onChange={(ev) =>
                update((n) => {
                  n.info.noAI = ev.target.checked ? 'yes' : '';
                })
              }
            />
            Organizer prohibits AI assistance
          </label>
        </>,
      )}
      {panel(
        'Quick copy',
        <Copy
          data={{
            Event: e.name,
            Project: project?.name || '',
            Team: e.team,
            'Registration ID': e.registrationId,
            Abstract: info.abstract,
            Problem: e.extra?.problem,
            Description: info.customDescription || project?.description || '',
            Solution: info.solution,
            Technologies: project?.technologies?.join(', ') || '',
            Members: e.members,
            GitHub: project?.repoUrl || '',
            Demo: info.demo,
            Submission: e.submissionLink,
          }}
        />,
      )}
    </>
  );
}
const requirementLabels = {
  name: 'Requirement name *',
  description: 'Description|area',
  format: 'Allowed extensions',
  mb: 'Maximum MB|number',
  pages: 'Page limit|number',
  slides: 'Slide limit|number',
  words: 'Word limit|number',
  date: 'Deadline|datetime-local',
  url: 'URL|url',
  text: 'Submission text|area',
  notes: 'Notes|area',
};
function Requirement({
  i,
  r,
  index,
  select,
}: {
  i: Item;
  r: Round;
  index: number;
  select: () => void;
}) {
  const { w, update } = useBoard();
  const problems = issues(w, r, i);
  const file = current(w.files[i.id]);
  const change = (f: (items: Item[], x: Item) => void) =>
    update((n) => {
      const list = n.rounds.find((x) => x.id === r.id)!.items;
      f(list, list[index]);
    });
  const move = (to: number) =>
    change((list) => {
      list.splice(to, 0, ...list.splice(index, 1));
    });
  const inactive = !i.required && i.status === 'Not applicable';
  const Icon = inactive
    ? Circle
    : problems.length
      ? AlertTriangle
      : ['Ready', 'Confirmed', 'Submitted'].includes(i.status)
        ? CheckCircle2
        : Clock;
  return (
    <div className="ws-row">
      <button className="ev-row" onClick={select}>
        <Icon
          color={
            inactive ? 'gray' : problems.length ? '#e09b31' : Icon === Clock ? '#469beb' : '#12b981'
          }
        />
        <span className="ev-copy">
          <strong>{i.name}</strong>
          <small>
            {i.required ? 'Required' : 'Optional'} · {i.status}{' '}
            {i.date && '· ' + i.date.replace('T', ' ')}{' '}
            {w.people.find((p) => p.id === i.member)?.name} · {file?.name || i.url || i.kind}
          </small>
          {problems.map((p) => (
            <small key={p}>{p}</small>
          ))}
        </span>
      </button>
      <details>
        <summary>Edit requirement</summary>
        <Form
          labels={
            i.date.length === 10
              ? { ...requirementLabels, date: 'Deadline|date' }
              : requirementLabels
          }
          values={i}
          save="Save requirement"
          submit={(v) =>
            change((_, x) => {
              const { required, member, ...rest } = v;
              Object.assign(x, rest, {
                required: !!required,
                member,
                received: member === x.member && x.received,
              });
            })
          }
        >
          <label>
            Assigned member
            <select name="member" defaultValue={i.member}>
              <option value="">Unassigned</option>
              {w.people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select name="status" defaultValue={i.status}>
              {states.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            <input name="required" type="checkbox" defaultChecked={i.required} />
            Required
          </label>
        </Form>
        <div className="ev-line">
          <button disabled={!index} onClick={() => move(index - 1)}>
            Move up
          </button>
          <button disabled={index === r.items.length - 1} onClick={() => move(index + 1)}>
            Move down
          </button>
          <button
            onClick={() => {
              if (confirm('Remove requirement? Files stay in Event kit.'))
                change((list) => list.splice(index, 1));
            }}
          >
            Remove requirement
          </button>
        </div>
      </details>
      {i.url && (
        <>
          <Link url={i.url} title="Open link" />
          <small> Sharing permissions · Not verified</small>
        </>
      )}
      {i.member && !i.received && (
        <button
          onClick={() =>
            change((_, x) => {
              x.received = true;
              if (x.status === 'Missing') x.status = 'Needs review';
            })
          }
        >
          Mark received
        </button>
      )}
      {confirmKind(i.kind) && (
        <button
          onClick={() =>
            change((_, x) => {
              x.status = 'Confirmed';
              x.received = true;
            })
          }
        >
          Confirm registration
        </button>
      )}
    </div>
  );
}
function Submissions() {
  const { w, e, update } = useBoard();
  const q = new URLSearchParams(location.search);
  const r =
    w.rounds.find((x) => x.id === q.get('round') || x.items.some((i) => i.id === q.get('item'))) ||
    w.rounds.find((x) => !x.archived) ||
    w.rounds[0];
  const i =
    r?.items.find((x) => x.id === q.get('item')) ||
    r?.items.find((x) => x.kind === 'Pitch deck') ||
    r?.items[0];
  const select = (id: string, it = '') =>
    go('/events/' + e.id + '/submissions?round=' + id + (it ? '&item=' + it : ''));
  const add = (newRound: Round) => {
    if (update((n) => n.rounds.push(newRound))) select(newRound.id);
  };
  const change = (fn: (x: Round) => void) =>
    update((n) => fn(n.rounds.find((x) => x.id === r.id)!));
  const auto = suggestion(e);
  const problems = r ? readiness(w, r) : [];
  const portal = r?.portal || e.submissionLink;
  return (
    <>
      <div className="ev-line">
        {w.rounds.length > 1 && (
          <select aria-label="Round" value={r.id} onChange={(ev) => select(ev.target.value)}>
            {w.rounds.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
                {x.archived ? ' · Archived' : ''}
              </option>
            ))}
          </select>
        )}
        <button
          onClick={() => {
            const name = prompt('Round name', 'Round ' + (w.rounds.length + 1))?.trim();
            if (name) add(round(name));
          }}
        >
          Add round
        </button>
        {r && (
          <button
            onClick={() => {
              const copy = round(r.name + ' copy');
              copy.items = r.items.map((x) => ({
                ...item(x.kind, x.name),
                format: x.format,
                slides: x.slides,
                pages: x.pages,
                words: x.words,
                mb: x.mb,
                required: x.required,
                description: x.description,
              }));
              add(copy);
            }}
          >
            Duplicate requirements
          </button>
        )}
      </div>
      {!r && (
        <section className="ev-panel">
          <h2>Prepare a submission</h2>
          <p>Add a round for each separate deadline.</p>
          {auto.items.length > 0 && (
            <>
              <p>{auto.items.map((x) => x.name).join(' · ')}</p>
              <button onClick={() => add(auto)}>Use suggested checklist</button>
            </>
          )}
        </section>
      )}
      {r && (
        <div key={r.id} className="ws-grid">
          <div className="ws-stack">
            <section className="ev-panel">
              <h2>{r.name} submission</h2>
              <p>{r.date ? r.date.replace('T', ' ') + ' · ' + e.zone : 'Deadline unknown'}</p>
              <details>
                <summary>Round settings</summary>
                <Form
                  labels={{
                    name: 'Round name *',
                    date: 'Submission deadline|datetime-local',
                    portal: 'Submission portal|url',
                    instructions: 'Instructions|area',
                  }}
                  values={r}
                  save="Save round"
                  submit={(v) =>
                    change((x) =>
                      Object.assign(x, v, {
                        needsDate: !!v.needsDate,
                        needsInstructions: !!v.needsInstructions,
                      }),
                    )
                  }
                >
                  <label>
                    <input type="checkbox" name="needsDate" defaultChecked={r.needsDate} />
                    Require deadline
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      name="needsInstructions"
                      defaultChecked={r.needsInstructions}
                    />
                    Require instructions
                  </label>
                </Form>
                <button
                  onClick={() =>
                    change((x) => {
                      x.archived = !x.archived;
                    })
                  }
                >
                  {r.archived ? 'Restore round' : 'Archive round'}
                </button>
              </details>
              {r.instructions && <p>{r.instructions}</p>}
              <p className="ws-summary">
                {problems.length
                  ? problems[0] +
                    (problems.length > 1 ? ' + ' + (problems.length - 1) + ' more' : '')
                  : 'Required checks passed · organizer review pending'}
              </p>
              {r.items.map((x, index) => (
                <Requirement
                  key={x.id}
                  r={r}
                  i={x}
                  index={index}
                  select={() => {
                    select(r.id, x.id);
                  }}
                />
              ))}
              <form
                className="ev-line"
                onSubmit={(ev) => {
                  ev.preventDefault();
                  const x = item(String(new FormData(ev.currentTarget).get('kind')));
                  if (change((t) => t.items.push(x))) select(r.id, x.id);
                }}
              >
                <select aria-label="Requirement type" name="kind">
                  {kinds.map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
                <button>Add requirement</button>
              </form>
            </section>
            {validUrl(portal) ? (
              <Link url={portal} title="Open submission portal" />
            ) : (
              <Form
                labels={{ portal: 'Submission link *|url' }}
                save="Add submission link"
                submit={(v) =>
                  change((x) => {
                    x.portal = v.portal;
                  })
                }
              />
            )}
          </div>
          <div className="ws-stack" id="requirement-panel">
            {i && (
              <section key={i.id} className="ev-panel">
                <h2>{i.name}</h2>
                <p>{i.description}</p>
                {urlKind(i.kind) || confirmKind(i.kind) || i.kind === 'Custom text' ? (
                  <Form
                    labels={
                      urlKind(i.kind)
                        ? { url: 'URL *|url' }
                        : confirmKind(i.kind)
                          ? { notes: 'Confirmation details' }
                          : { text: 'Text *|area' }
                    }
                    values={i}
                    save={confirmKind(i.kind) ? 'Confirm' : 'Save details'}
                    submit={(v) =>
                      change((x) =>
                        Object.assign(
                          x.items.find((y) => y.id === i.id)!,
                          v,
                          {
                            status: confirmKind(i.kind) ? 'Confirmed' : 'Attached',
                            received: true,
                          },
                        ),
                      )
                    }
                  />
                ) : (
                  <>
                    {i.kind === 'Abstract' && (
                      <Form
                        labels={{ text: 'Abstract text|area' }}
                        values={i}
                        save="Save abstract"
                        submit={(v) =>
                          change((x) =>
                            Object.assign(
                              x.items.find((y) => y.id === i.id)!,
                              {
                                text: v.text,
                                status: v.text.trim() ? 'Attached' : 'Missing',
                                received: !!v.text.trim(),
                              },
                            ),
                          )
                        }
                      />
                    )}
                    <Slot
                      id={i.id}
                      title={
                        i.kind === 'Demo video' ? 'video' : i.kind === 'Pitch deck' ? 'PPT' : i.name
                      }
                      deck={i.kind === 'Pitch deck'}
                    />
                    {i.kind === 'Pitch deck' && (
                      <>
                        <p>
                          Full PowerPoint rendering unavailable. Attach a matching PDF to browse
                          slides.
                        </p>
                        <Slot
                          id={'pdf-' + i.id + '-' + (w.files[i.id]?.current || 'draft')}
                          title="PDF preview"
                        />
                      </>
                    )}
                  </>
                )}
              </section>
            )}
            <section className="ev-panel">
              <h2>Submission proof</h2>
              <p>After submitting, save your confirmation here.</p>
              <Slot id={r.id} title="Submission proof" />
              <Form
                labels={{
                  ack: 'Acknowledgement number',
                  id: 'Submission ID',
                  url: 'Confirmation link|url',
                  time: 'Submission timestamp|datetime-local',
                  notes: 'Notes|area',
                }}
                values={r.proof}
                save="Save confirmation"
                submit={(v) =>
                  change((x) => {
                    x.proof = v;
                  })
                }
              />
              <button
                className="ev-primary"
                onClick={() => {
                  if (
                    confirm(
                      'Record the saved details and final or current file versions as manually submitted? ' +
                        (problems.length ? 'Some checks remain unresolved.' : ''),
                    )
                  )
                    change((x) => {
                      x.history.unshift(snapshot(e, w, r));
                      for (const entry of x.items)
                        if (
                          !issues(
                            w,
                            r,
                            r.items.find((y) => y.id === entry.id)!,
                          ).length &&
                          !confirmKind(entry.kind) &&
                          entry.status !== 'Not applicable'
                        )
                          entry.status = 'Submitted';
                    });
                }}
              >
                Mark manually submitted
              </button>
              {r.history.map((h) => (
                <details key={h.at}>
                  <summary>Submitted · {new Date(h.at).toLocaleString()}</summary>
                  <p>
                    {h.event} · {h.round}
                  </p>
                  <Details data={h.proof} />
                  <Link url={h.portal} title="Submitted portal" />
                  {h.items.map((x) => (
                    <p key={x.id}>
                      {x.name} · {x.text} {x.url}
                    </p>
                  ))}
                  {Object.values(h.versions).map((v) => (
                    <div key={v.id}>
                      <strong>
                        {v.name} · {v.at}
                      </strong>
                      <View v={v} />
                    </div>
                  ))}
                </details>
              ))}
            </section>
          </div>
        </div>
      )}
    </>
  );
}
const memberLabels = {
  name: 'Name *',
  college: 'College',
  department: 'Department',
  year: 'Academic year',
  email: 'Email|email',
  phone: 'Phone|tel',
  skills: 'Technical skills',
  role: 'Role',
  github: 'GitHub|url',
  linkedin: 'LinkedIn|url',
  job: 'Responsibilities',
  contributions: 'Contributions|area',
};
function Team() {
  const { w, e, update } = useBoard();
  const ctx = useEvents()!;
  const others = ctx.events.filter((x) => x.id !== e.id).flatMap((x) => workspace(x).people);
  const add = (v: Fields) =>
    update((n, d) => {
      n.people.push({ ...v, name: v.name, id: uid(), confirmed: '' });
      d.members = n.people.map((x) => x.name).join('\n');
    });
  return (
    <>
      <section className="ev-panel">
        <h2>
          {e.team || 'Team'} · {w.people.length} members
        </h2>
        <p>
          {e.extra?.eligibility} {e.extra?.min && 'Minimum ' + e.extra.min}{' '}
          {e.extra?.max && 'Maximum ' + e.extra.max} · {w.people.filter((x) => !x.confirmed).length}{' '}
          pending confirmations
        </p>
        <Form
          labels={{ team: 'Team name' }}
          values={e}
          save="Save team"
          submit={(v) =>
            update((_, d) => {
              d.team = v.team;
              d.extra = { ...d.extra, leader: v.leader, teamType: v.mode };
            })
          }
        >
          <label>
            Participation
            <select name="mode" defaultValue={e.extra?.teamType || 'Team'}>
              <option>Team</option>
              <option>Solo</option>
            </select>
          </label>
          <label>
            Team leader
            <select name="leader" defaultValue={e.extra?.leader}>
              <option value="">Choose leader</option>
              {w.people.map((x) => (
                <option key={x.id}>{x.name}</option>
              ))}
            </select>
          </label>
        </Form>
        {others.length > 0 && (
          <label>
            Saved members
            <select
              value=""
              onChange={(ev) => {
                const x = others[Number(ev.target.value)];
                if (x && !w.people.some((p) => p.name === x.name))
                  add({ ...x, job: '', contributions: '' });
              }}
            >
              <option value="" disabled>
                Choose member
              </option>
              {others.map((x, i) => (
                <option key={i} value={i}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {panel(
          'Add member',
          <Form key={w.people.length} labels={memberLabels} save="Save member" submit={add} />,
        )}
      </section>
      {w.people.map((p, index) => (
        <section key={p.id} className="ev-panel">
          <h2>
            {p.name} {p.confirmed ? '· Confirmed' : '· Pending'}
          </h2>
          <p>
            {p.role} {p.job} {p.contributions}
          </p>
          {w.rounds.map((r) =>
            r.items
              .filter((i) => i.member === p.id)
              .map((i) => (
                <button key={i.id} onClick={() => openEvent(e.id, 'item-' + i.id)}>
                  {i.name} · {i.received ? 'Received' : 'Waiting'}
                </button>
              )),
          )}
          {panel(
            'Edit member',
            <Form
              labels={memberLabels}
              values={p}
              submit={(v) =>
                update((n, d) => {
                  Object.assign(n.people[index], v);
                  d.members = n.people.map((x) => x.name).join('\n');
                  if (d.extra?.leader === p.name) d.extra.leader = v.name;
                })
              }
            />,
          )}
          <Copy
            data={{
              'registration details': Object.keys(memberLabels)
                .map((k) => p[k])
                .filter(Boolean)
                .join('\n'),
            }}
          />
          <div className="ev-line">
            <button
              onClick={() =>
                update((n) => {
                  n.people[index].confirmed = p.confirmed ? '' : 'yes';
                })
              }
            >
              {p.confirmed ? 'Reopen confirmation' : 'Confirm member'}
            </button>
            <button
              onClick={() => {
                if (confirm('Remove member and unassign their requirements?'))
                  update((n, d) => {
                    n.people.splice(index, 1);
                    d.members = n.people.map((x) => x.name).join('\n');
                    if (d.extra?.leader === p.name) d.extra.leader = '';
                    for (const r of n.rounds)
                      for (const i of r.items) if (i.member === p.id) i.member = '';
                  });
              }}
            >
              Remove member
            </button>
          </div>
        </section>
      ))}
    </>
  );
}
function Kit() {
  const { e, w, update } = useBoard();
  const { projects } = useApp();
  const project = projects.find((x) => x.id === e.project);
  return (
    <>
      <section className="ev-panel">
        <h2>Event day</h2>
        <Details
          data={{
            Venue: e.venue,
            Report: e.extra?.report,
            Registration: e.registrationId,
            Contacts: [e.contact, e.extra?.phone, e.extra?.email].filter(Boolean).join(' · '),
            Team: w.people
              .map((p) => [p.name, p.phone, p.email].filter(Boolean).join(' · '))
              .join(', '),
            Travel: e.extra?.travel,
          }}
        />
        <div className="ev-line">
          <Link url={e.extra?.map} title="Map" />
          <Link url={project?.repoUrl} title="GitHub" />
          <Link url={w.info.demo} title="Demo" />
          <Link url={w.info.prototype} title="Prototype" />
        </div>
        {panel(
          'Presentation and travel notes',
          <Info
            labels={{
              demo: 'Demo link|url',
              prototype: 'Prototype link|url',
              script: 'Presentation script|area',
              jury: 'Jury notes|area',
              schedule: 'Official schedule|area',
            }}
          />,
        )}
        {panel(
          'Add kit document',
          <>
            {[
              'Entry pass',
              'QR code',
              'Schedule',
              'Final PPT',
              'Backup PDF',
              'Demo video',
              'Abstract',
              'Other document',
            ].map((k) => (
              <Slot key={k} id={'kit-' + k.replaceAll(' ', '-')} title={k} />
            ))}
          </>,
        )}
      </section>
      <Library />
      <section className="ev-panel">
        <h2>Packing checklist</h2>
        {w.pack.map((p, index) => (
          <div key={index} className="ev-line">
            <label>
              <input
                type="checkbox"
                checked={p.done}
                onChange={() =>
                  update((n) => {
                    n.pack[index].done = !p.done;
                  })
                }
              />
              {p.name}
            </label>
            <button
              onClick={() => {
                const v = prompt('Item', p.name)?.trim();
                if (v)
                  update((n) => {
                    n.pack[index].name = v;
                  });
              }}
            >
              Rename
            </button>
            <button
              onClick={() =>
                update((n) => {
                  n.pack.splice(index, 1);
                })
              }
            >
              Remove
            </button>
          </div>
        ))}
        <button
          onClick={() => {
            const name = prompt('Packing item')?.trim();
            if (name) update((n) => n.pack.push({ name, done: false }));
          }}
        >
          Add item
        </button>
      </section>
    </>
  );
}
function Outcome() {
  const { e, w, update } = useBoard();
  const o = w.info;
  const costs = {
    fee: 'Registration',
    travel: 'Travel',
    stay: 'Accommodation',
    food: 'Food',
    hardware: 'Hardware',
    other: 'Other',
    refund: 'Reimbursement',
    received: 'Prize received',
  };
  const net = Object.keys(costs).reduce(
    (sum, k) => sum + Number(o[k] || 0) * (['refund', 'received'].includes(k) ? -1 : 1),
    0,
  );
  return (
    <>
      <section className="ev-panel">
        <h2>Outcome</h2>
        <Form
          labels={{
            rank: 'Rank',
            prizeAmount: 'Prize amount|number',
            award: 'Award',
            date: 'Result date|date',
            feedback: 'Judge feedback|area',
            contributions: 'Team contributions|area',
            lessons: 'Lessons learned|area',
            improvements: 'Improvements|area',
            follow: 'Follow-up notes|area',
          }}
          values={o}
          save="Save outcome"
          submit={(v) =>
            update((n, d) => {
              d.result = v.outcome;
              Object.assign(n.info, v);
            })
          }
        >
          <label>
            Result
            <select name="outcome" defaultValue={e.result}>
              <option value="">Not recorded</option>
              {Array.from(
                new Set(
                  [
                    'Attended',
                    'Participated',
                    'Shortlisted',
                    'Finalist',
                    'Runner-up',
                    'Winner',
                    'Not selected',
                    'Withdrawn',
                    'Other',
                    e.result,
                  ].filter(Boolean),
                ),
              ).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </Form>
        <Slot id="certificate" title="Certificate" />
        <Slot id="participation" title="Participation proof" />
      </section>
      {panel(
        'Expenses',
        <>
          <strong>
            Net cost ·{' '}
            {new Intl.NumberFormat(undefined, {
              style: 'currency',
              currency: o.currency || 'INR',
            }).format(net)}
          </strong>
          <Form
            labels={Object.fromEntries(Object.entries(costs).map(([k, v]) => [k, v + '|number']))}
            values={o}
            submit={(v) => update((n) => Object.assign(n.info, v))}
          >
            <label>
              Currency
              <select name="currency" defaultValue={o.currency || 'INR'}>
                {['INR', 'USD', 'EUR', 'GBP', 'JPY', 'SGD', 'AED'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          </Form>
        </>,
      )}
      <section className="ev-panel">
        <h2>Event closure</h2>
        {closure.map((x) => (
          <label key={x}>
            <input
              type="checkbox"
              checked={w.closed.includes(x)}
              onChange={() =>
                update((n) => {
                  n.closed = n.closed.includes(x)
                    ? n.closed.filter((v) => v !== x)
                    : [...n.closed, x];
                })
              }
            />
            {x}
          </label>
        ))}
        <button
          onClick={() =>
            update((_, d) => {
              d.archived = !d.archived;
            })
          }
        >
          {e.archived ? 'Restore event' : 'Archive event'}
        </button>
      </section>
    </>
  );
}
export default function Workspace({
  e,
  back,
  exportFile,
}: {
  e: Participation;
  back: () => void;
  exportFile: () => void;
}) {
  const ctx = useEvents()!,
    { projects } = useApp();
  const w = workspace(e);
  const project = projects.find((x) => x.id === e.project);
  const lastTab = ctx.key + '.last.' + e.id;
  const tab = Math.max(
    0,
    tabs.findIndex(
      (t) => slug(t) === (location.pathname.split('/')[3] || sessionStorage.getItem(lastTab)),
    ),
  );
  const url = '/events/' + e.id;
  const [msg, tell] = useState('');
  useEffect(() => {
    if (!msg) return;
    const timeout = setTimeout(() => tell(''), 5000);
    return () => clearTimeout(timeout);
  }, [msg]);
  const menu = useRef<HTMLDetailsElement>(null);
  const update: Update = (mutate) => {
    const draft = structuredClone(e);
    draft.work = structuredClone(w);
    draft.extra ??= {};
    mutate(draft.work, draft);
    if (!ctx.save(draft)) {
      tell('Save failed. Check storage or reopen the latest event.');
      return false;
    }
    tell('');
    return true;
  };
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const id = q.get('file');
    if (id || q.has('item'))
      requestAnimationFrame(() =>
        document
          .getElementById(id ? 'file-' + id : 'requirement-panel')
          ?.scrollIntoView({ block: 'center' }),
      );
    else document.querySelector('.route-transition')?.scrollTo(0, 0);
  }, []);
  return (
    <Board.Provider value={{ e, w, update, tell }}>
      <div className="ws">
        <button onClick={back}>
          <ArrowLeft />
          My events
        </button>
        <div className="ev-head">
          <div className="ev-line">
            <Trophy />
            <h1>{e.name}</h1>
            <span className="ev-tag">
              {e.archived ? 'Archived · ' : ''}
              {stage(e)}
            </span>
          </div>
          <details ref={menu} className="ws-actions">
            <summary aria-label="Event actions">
              <MoreHorizontal />
            </summary>
            <div
              className="ev-panel ws-stack"
              onClick={(ev) => {
                if ((ev.target as Element).closest('button')) menu.current!.open = false;
              }}
            >
              <button onClick={() => go(url + '/edit')}>Edit event</button>
              <label>
                Change status
                <select
                  value={e.status}
                  onChange={(ev) =>
                    update((_, d) => {
                      d.status = ev.target.value;
                    })
                  }
                >
                  {[...stages, 'Custom'].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(location.href);
                    tell('Link copied.');
                  } catch {
                    prompt('Copy manually', location.href);
                  }
                }}
              >
                Copy event link
              </button>
              <button onClick={() => go('/events/new?copy=' + e.id)}>Duplicate event</button>
              <button
                onClick={() =>
                  update((_, d) => {
                    d.archived = !d.archived;
                  })
                }
              >
                {e.archived ? 'Restore event' : 'Archive event'}
              </button>
              <button onClick={exportFile}>Export event</button>
              <button
                onClick={() => {
                  if (
                    confirm('Delete event and history? Vault files and projects stay.') &&
                    ctx.remove(e.id)
                  )
                    back();
                }}
              >
                Delete event
              </button>
            </div>
          </details>
        </div>
        <div className="ev-line">
          {e.team && <strong>Team {e.team}</strong>}
          {project && (
            <button onClick={() => go('/#section=projects&project=' + project.id)}>
              {project.name}
              <ExternalLink />
            </button>
          )}
          <small>{ctx.status}</small>
        </div>
        <nav
          aria-label="Event sections"
          className="cap-tabs ev-line"
          onKeyDown={(ev) => {
            if (['ArrowLeft', 'ArrowRight'].includes(ev.key)) {
              ev.preventDefault();
              const buttons = ev.currentTarget.querySelectorAll('button');
              buttons[
                (Array.from(buttons).indexOf(ev.target as HTMLButtonElement) +
                  (ev.key === 'ArrowLeft' ? 4 : 1)) %
                  5
              ].focus();
            }
          }}
        >
          {tabs.map((t, index) => (
            <button
              key={t}
              aria-pressed={tab === index}
              onClick={() => {
                sessionStorage.setItem(lastTab, slug(t));
                go(url + '/' + slug(t));
              }}
            >
              {t}
            </button>
          ))}
        </nav>
        {(msg || ctx.message) && (
          <div role="status" className="ws-feedback">
            {msg || ctx.message}
            <button
              aria-label="Dismiss"
              onClick={() => {
                tell('');
                ctx.dismiss();
              }}
            >
              ×
            </button>
          </div>
        )}
        <div className="ws-stack">
          {[<Overview />, <Submissions />, <Team />, <Kit />, <Outcome />][tab]}
        </div>
      </div>
    </Board.Provider>
  );
}
