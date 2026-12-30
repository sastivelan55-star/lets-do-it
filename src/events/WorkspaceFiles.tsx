import { createContext, useContext, useState, useRef, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { useEvents } from './EventsContext';
import { validUrl, current, uid, type Work, type Version } from './work';
import {
  download,
  inspect,
  persist,
  loadVersion,
  presentation,
  pdfDocument,
  offlineTime,
  removeLocal,
  kitZip,
} from './storage';
import type { Participation } from './model';
export type Update = (mutate: (w: Work, event: Participation) => void) => boolean;
export const Board = createContext<{
  e: Participation;
  w: Work;
  update: Update;
  tell: (msg: string) => void;
}>(null!);
export function useBoard() {
  return useContext(Board);
}
const error = (e: unknown) => (e instanceof Error ? e.message : 'Operation failed. Try again.');
function useFiles() {
  const { uploads, getDownloadUrl } = useApp();
  const ctx = useEvents()!;
  const { e } = useBoard();
  const owner = ctx.key + '.' + e.id + '.';
  const path = (v: Version) => uploads.find((u) => u.id === v.vault)?.filePath;
  return {
    owner,
    fetchFile: (v: Version, refresh = false) =>
      loadVersion(owner, v, getDownloadUrl, path(v), refresh),
  };
}
function useObject(blob?: Blob) {
  const [url, set] = useState('');
  useEffect(() => {
    if (!blob) {
      set('');
      return;
    }
    const next = URL.createObjectURL(blob);
    set(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}
function Viewer({ v, blob, close }: { v: Version; blob: Blob; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const [page, jump] = useState(1),
    [scale, zoom] = useState(1),
    [msg, note] = useState(''),
    [thumb, set] = useState<Blob>();
  const url = useObject(blob),
    thumbnail = useObject(thumb);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => {
      if (d.open) d.close();
    };
  }, []);
  useEffect(() => {
    let stopped = false;
    async function draw() {
      if (v.ext === 'pdf') {
        const { pdf, task } = await pdfDocument(blob);
        try {
          const p = await pdf.getPage(page);
          if (stopped) return;
          const box = p.getViewport({ scale: 1 }),
            viewport = p.getViewport({
              scale: Math.min(3, 2200 / Math.max(box.width, box.height)),
            });
          const temp = document.createElement('canvas');
          temp.width = viewport.width;
          temp.height = viewport.height;
          await p.render({ canvas: temp, viewport }).promise;
          const c = canvas.current;
          if (c && !stopped) {
            c.width = temp.width;
            c.height = temp.height;
            c.getContext('2d')?.drawImage(temp, 0, 0);
          }
        } finally {
          await task.destroy();
        }
      } else if (v.ext === 'pptx') {
        set((await presentation(blob)).thumbnail);
        note('Embedded preview only. Attach a PDF for full slides.');
      } else if (v.ext === 'txt') note(await blob.slice(0, 80000).text());
      else if (!['mp4', 'webm', 'mov', 'jpeg', 'jpg', 'png', 'webp'].includes(v.ext))
        note('Preview unavailable. Download the original or attach a PDF.');
    }
    draw().catch(() => note('Preview unavailable. Download the original.'));
    return () => {
      stopped = true;
    };
  }, [page, blob, v.ext]);
  const move = (n: number) => jump((p) => Math.max(1, Math.min(v.pages || 1, p + n)));
  return (
    <dialog
      className="ws-view"
      ref={ref}
      onCancel={close}
      onKeyDown={(ev) => {
        if (ev.key === 'ArrowLeft') move(-1);
        if (ev.key === 'ArrowRight') move(1);
      }}
    >
      <strong>{v.name}</strong>
      <div className="ev-line">
        {v.pages && (
          <>
            <button disabled={page === 1} onClick={() => move(-1)}>
              Previous
            </button>
            {page} / {v.pages}
            <button disabled={page === v.pages} onClick={() => move(1)}>
              Next
            </button>
          </>
        )}
        <button aria-label="Zoom out" onClick={() => zoom(Math.max(0.5, scale - 0.25))}>
          −
        </button>
        <button aria-label="Zoom in" onClick={() => zoom(Math.min(4, scale + 0.25))}>
          +
        </button>
        {document.fullscreenEnabled && (
          <button
            onClick={() => {
              const action = document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement.requestFullscreen();
              void action.catch(() => note('Fullscreen unavailable.'));
            }}
          >
            Fullscreen
          </button>
        )}
        <button onClick={() => download(blob, v.name)}>Download</button>
        <button onClick={close}>Close</button>
      </div>
      <div className="ws-display">
        <div style={{ width: scale * 100 + '%' }}>
          {v.ext === 'pdf' ? (
            <canvas ref={canvas} />
          ) : ['mp4', 'webm', 'mov'].includes(v.ext) ? (
            <video controls src={url} />
          ) : thumbnail || ['png', 'jpg', 'jpeg', 'webp'].includes(v.ext) ? (
            <img src={thumbnail || url} alt={v.name} />
          ) : null}
        </div>
      </div>
      <p style={{ whiteSpace: 'pre-wrap' }}>{msg}</p>
    </dialog>
  );
}
export function View({ v, label = 'View' }: { v: Version; label?: string }) {
  const { fetchFile } = useFiles();
  const { tell } = useBoard();
  const [blob, set] = useState<Blob>(),
    [busy, wait] = useState(false);
  async function open(save: boolean) {
    wait(true);
    try {
      const b = await fetchFile(v);
      if (save) download(b, v.name);
      else set(b);
    } catch (e) {
      tell(error(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button disabled={busy} onClick={() => open(false)}>
        {label}
      </button>
      <button disabled={busy} onClick={() => open(true)}>
        Download
      </button>
      {blob && <Viewer blob={blob} v={v} close={() => set(undefined)} />}
    </>
  );
}
function Thumbnail({ v }: { v: Version }) {
  const { fetchFile } = useFiles();
  const [b, set] = useState<Blob>();
  const url = useObject(b);
  useEffect(() => {
    let active = true;
    fetchFile(v)
      .then(presentation)
      .then((p) => {
        if (active) set(p.thumbnail);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [v.id]);
  const [show, open] = useState<Blob>();
  const { tell } = useBoard();
  return (
    <>
      {url ? (
        <button
          className="ws-thumb"
          onClick={() =>
            fetchFile(v)
              .then(open)
              .catch((e) => tell(error(e)))
          }
        >
          <img src={url} alt="Embedded presentation thumbnail" />
        </button>
      ) : (
        <small>No embedded preview available.</small>
      )}
      {show && <Viewer v={v} blob={show} close={() => open(undefined)} />}
    </>
  );
}
export function Slot({ id, title, deck = false }: { id: string; title: string; deck?: boolean }) {
  const { w, e, update, tell } = useBoard();
  const ctx = useEvents()!;
  const { uploads, uploadFile, getDownloadUrl } = useApp();
  const { owner } = useFiles();
  const a = w.files[id],
    v = current(a);
  const [msg, note] = useState(''),
    [busy, wait] = useState(false),
    [progress, track] = useState<number>();
  const [memo, edit] = useState(''),
    [retry, retryWith] = useState<File>();
  const controller = useRef<AbortController | null>(null),
    picker = useRef<HTMLInputElement>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function add(file?: File, vault = '') {
    if (controller.current) return;
    const ac = new AbortController(),
      signal = ac.signal;
    controller.current = ac;
    wait(true);
    note('Checking file…');
    track(undefined);
    retryWith(undefined);
    try {
      if (vault) {
        const u = uploads.find((x) => x.id === vault);
        if (!u) throw Error('Vault file unavailable.');
        const res = await fetch(await getDownloadUrl(u.filePath), { signal, cache: 'no-store' });
        if (!res.ok) throw Error('Could not read file from Vault.');
        file = new File([await res.blob()], u.fileName, { type: u.mimeType });
      }
      if (!file) throw Error('Choose a file.');
      const meta = await inspect(file);
      signal.throwIfAborted();
      if (a?.versions.some((x) => x.hash === meta.hash))
        throw Error('Identical version exists. Use Version history.');
      if (id.startsWith('pdf-') && meta.ext !== 'pdf') throw Error('Choose a PDF preview.');
      const key = uid();
      if (ctx.guest) await persist(owner + key, file);
      else if (!vault) {
        vault =
          Object.values(w.files)
            .flatMap((f) => f.versions)
            .find((x) => x.hash === meta.hash && uploads.some((u) => u.id === x.vault))?.vault ||
          '';
        if (!vault) {
          note('Uploading…');
          vault = (await uploadFile(file, '[Event:' + e.id + '] ' + title, track, signal)).id;
        }
      }
      signal.throwIfAborted();
      const version: Version = {
        ...meta,
        id: key,
        at: new Date().toISOString(),
        name: file.name,
        by: ctx.guest ? 'Guest' : ctx.key.split('.').at(-1)!,
        note: memo,
        size: file.size,
        vault,
      };
      if (
        !update((next) => {
          const slot = (next.files[id] ??= { name: title, current: key, versions: [] });
          slot.current = key;
          slot.final = undefined;
          slot.versions.push(version);
          for (const r of next.rounds) {
            const i = r.items.find((x) => x.id === id);
            if (i) {
              i.status = 'Attached';
              i.received = true;
            }
          }
        })
      )
        throw Error(
          'Event changed or storage full. Reopen before retrying. Uploaded Vault files are retained.',
        );
      edit('');
      note('Version saved.');
    } catch (err) {
      note(signal.aborted ? 'Upload cancelled.' : error(err));
      if (!vault && file) retryWith(file);
    } finally {
      controller.current = null;
      wait(false);
      track(undefined);
    }
  }
  const change = (key: 'current' | 'final' | 'name' | 'folder', value: string) =>
    update((next) => {
      next.files[id][key] = value;
      if (key === 'current') next.files[id].final = undefined;
      if (key === 'final' && value) next.files[id].current = value;
    });
  return (
    <div
      id={'file-' + id}
      className="ws-file"
      onDragOver={(ev) => ev.preventDefault()}
      onDrop={(ev) => {
        ev.preventDefault();
        void add(ev.dataTransfer.files?.[0]);
      }}
    >
      <h3>{a?.name || title}</h3>
      <small>Drop a file or choose one · 50 MB maximum</small>
      {v && a && (
        <>
          {deck && v.ext === 'pptx' && <Thumbnail key={v.id} v={v} />}
          <p>
            {v.name} · v{a.versions.indexOf(v) + 1} {v.slides && ' · ' + v.slides + ' slides'}{' '}
            {v.pages && ' · ' + v.pages + ' pages'} · {new Date(v.at).toLocaleString()}
          </p>
          <div className="ev-line">
            <View key={v.id} v={v} />
            <button onClick={() => change('final', a.final === v.id ? '' : v.id)}>
              {a.final === v.id ? 'Unmark final' : 'Mark final'}
            </button>
          </div>
          <details>
            <summary>Version history ({a.versions.length})</summary>
            {a.versions.map((x, index) => (
              <div key={x.id} className="ev-block">
                <strong>
                  v{index + 1} · {x.name}
                </strong>
                <p>
                  {x.size.toLocaleString()} bytes · {new Date(x.at).toLocaleString()} · {x.by}{' '}
                  {x.slides && ' · ' + x.slides + ' slides'} {x.pages && ' · ' + x.pages + ' pages'}
                </p>
                <small>
                  {x.note} {a.current === x.id ? ' · Current' : ''}
                  {a.final === x.id ? ' · Final' : ''}
                  {w.rounds.some((r) => r.history.some((h) => h.versions[id]?.id === x.id))
                    ? ' · Submitted'
                    : ''}
                </small>
                <div className="ev-line">
                  <View v={x} />
                  {x.id !== v.id && (
                    <button onClick={() => change('current', x.id)}>Restore v{index + 1}</button>
                  )}
                  <button onClick={() => change('final', x.id)}>Use for submission</button>
                </div>
              </div>
            ))}
          </details>
          <details>
            <summary>Manage file</summary>
            <div className="ev-line">
              <button
                onClick={() => {
                  const value = prompt('Event file label', a.name)?.trim();
                  if (value) change('name', value);
                }}
              >
                Rename
              </button>
              <button
                onClick={() => {
                  const value = prompt('Move to event folder', a.folder || 'General')?.trim();
                  if (value) change('folder', value);
                }}
              >
                Move
              </button>
              <button
                onClick={() =>
                  !navigator.clipboard
                    ? prompt(
                        'Copy private link',
                        location.origin + '/events/' + e.id + '/event-kit?file=' + id,
                      )
                    : navigator.clipboard
                        .writeText(location.origin + '/events/' + e.id + '/event-kit?file=' + id)
                        .then(() => tell('Private event link copied.'))
                        .catch(() => tell('Clipboard unavailable.'))
                }
              >
                Copy file link
              </button>
              <button
                onClick={() => {
                  if (confirm('Remove from event? Submitted copies and Vault files stay.'))
                    update((next) => {
                      delete next.files[id];
                      next.selected = next.selected.filter((x) => x !== id);
                      for (const r of next.rounds)
                        for (const item of r.items)
                          if (item.id === id) {
                            item.status = 'Missing';
                            item.received = false;
                          }
                    });
                }}
              >
                Remove from event
              </button>
            </div>
          </details>
        </>
      )}
      <input
        type="file"
        aria-label={'Upload ' + title}
        ref={picker}
        hidden
        onChange={(ev) => {
          const file = ev.target.files?.[0];
          if (file) void add(file);
          ev.target.value = '';
        }}
      />
      <div className="ev-line">
        <button disabled={busy} onClick={() => picker.current?.click()}>
          {v
            ? 'Upload new version'
            : title === 'Submission proof'
              ? 'Attach receipt'
              : 'Add ' + title}
        </button>
        {busy && <button onClick={() => controller.current?.abort()}>Cancel upload</button>}
        {retry && <button onClick={() => add(retry)}>Retry</button>}
      </div>
      <details>
        <summary>Vault & version notes</summary>
        <label>
          Version notes
          <input value={memo} onChange={(ev) => edit(ev.target.value)} />
        </label>
        {!ctx.guest ? (
          <label>
            Choose from Vault
            <select value="" disabled={busy} onChange={(ev) => add(undefined, ev.target.value)}>
              <option value="">Select file</option>
              {uploads.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fileName}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <small>Guest files stay on this device.</small>
        )}
      </details>
      <small role="status">
        {msg} {progress !== undefined && progress + '%'}
      </small>
    </div>
  );
}
export function Library() {
  const { w, e, update, tell } = useBoard();
  const { owner, fetchFile } = useFiles();
  const [cached, set] = useState<Record<string, number>>({}),
    [busy, wait] = useState(false);
  const list = Object.entries(w.files).sort(([, a], [, b]) =>
    (a.folder || '').localeCompare(b.folder || ''),
  );
  const selected = list.filter(([id]) => w.selected.includes(id));
  const dialog = useRef<HTMLDialogElement>(null);
  const refresh = async () => {
    const found: Record<string, number> = {};
    for (const [, a] of list)
      for (const v of a.versions) {
        const hit = await offlineTime(owner + v.id);
        if (hit) found[v.id] = hit;
      }
    set(found);
  };
  useEffect(() => {
    void refresh().catch(() => tell('Device storage unavailable.'));
  }, [w.files]);
  async function save(zip: boolean) {
    wait(true);
    try {
      const files = [];
      for (const [, a] of selected) {
        const v = current(a)!;
        const file = await fetchFile(v, !zip);
        if (zip) files.push({ name: v.name, file });
        else if (v.vault) await persist(owner + v.id, file);
      }
      if (zip)
        download(
          await kitZip(
            files,
            [e.name, e.venue, e.registrationId, e.contact, e.extra?.report, w.info.script].join(
              '\n',
            ),
          ),
          'Event-kit.zip',
        );
      await refresh();
      tell(zip ? 'ZIP prepared.' : 'Available offline.');
    } catch (err) {
      tell(error(err));
    } finally {
      wait(false);
    }
  }
  return (
    <section className="ev-panel">
      <h2>Documents</h2>
      <p>
        Choose files · {Math.ceil(selected.reduce((s, [, a]) => s + current(a)!.size, 0) / 1024)}{' '}
        KB. External links need internet.
      </p>
      {list.map(([id, a]) => (
        <div key={id}>
          <label>
            <input
              type="checkbox"
              checked={w.selected.includes(id)}
              onChange={() =>
                update((next) => {
                  next.selected = next.selected.includes(id)
                    ? next.selected.filter((x) => x !== id)
                    : [...next.selected, id];
                })
              }
            />{' '}
            {a.folder || 'General'} · {a.name}
          </label>
          <small>
            {cached[a.current]
              ? 'Available offline · ' + new Date(cached[a.current]).toLocaleString()
              : a.versions.some((v) => cached[v.id])
                ? 'Offline version outdated'
                : 'Not downloaded'}
          </small>
          {cached[a.current] && current(a)?.vault && (
            <button
              onClick={async () => {
                try {
                  await removeLocal(owner + a.current);
                  await refresh();
                  tell('Offline copy removed. Vault file retained.');
                } catch {
                  tell('Could not remove offline copy.');
                }
              }}
            >
              Remove offline copy
            </button>
          )}
          <Slot id={id} title={a.name} />
        </div>
      ))}
      <div className="ev-line">
        <button disabled={busy || !selected.length} onClick={() => save(false)}>
          {selected.length &&
          selected.every(
            ([, a]) => a.versions.find((v) => v.id === a.current)?.vault && cached[a.current],
          )
            ? 'Refresh offline files'
            : 'Make available offline'}
        </button>
        <button disabled={busy || !selected.length} onClick={() => save(true)}>
          Download Event Kit as ZIP
        </button>
        <button onClick={() => dialog.current?.showModal()}>Open presentation mode</button>
      </div>
      <dialog ref={dialog} className="ws-view">
        <h2>{e.name}</h2>
        <button onClick={() => dialog.current?.close()}>Close presentation</button>
        {(selected.length ? selected : list).map(([id, a]) => (
          <div key={id}>
            <h3>{a.name}</h3>
            <View v={a.versions.find((v) => v.id === a.final) || current(a)!} />
          </div>
        ))}
        <p>{w.info.script}</p>
        {[w.info.demo, w.info.prototype].map(
          (url, index) =>
            validUrl(url || '') && (
              <a key={index} href={validUrl(url)} target="_blank" rel="noreferrer">
                {index ? 'Prototype' : 'Demo'} ↗
              </a>
            ),
        )}
        {document.fullscreenEnabled && (
          <button
            onClick={() => {
              void (
                document.fullscreenElement
                  ? document.exitFullscreen()
                  : document.documentElement.requestFullscreen()
              ).catch(() => tell('Fullscreen unavailable.'));
            }}
          >
            Fullscreen
          </button>
        )}
      </dialog>
    </section>
  );
}
