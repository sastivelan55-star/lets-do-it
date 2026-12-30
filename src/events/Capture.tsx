import { useEffect, useRef, useState } from 'react';
import {
  ImageUp,
  Link2,
  ClipboardPaste,
  PenLine,
  ZoomIn,
  ZoomOut,
  Maximize2,
  RotateCw,
  Camera,
  Upload,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useEvents } from './EventsContext';
import { extract, splitEvents } from './extract';
import { storeFile, getFile, sheets, recognize, fingerprint, limit, type Sheet } from './documents';
export const methods = ['Poster or PDF', 'Paste link', 'Paste text', 'Enter manually'];
export const CaptureIcons = [ImageUp, Link2, ClipboardPaste, PenLine];
export const initial = {
  method: 0,
  url: '',
  text: '',
  read: '',
  filename: '',
  hash: '',
  vault: '',
  rotation: 0,
  origin: '',
  cacheKey: '',
};
export type Input = typeof initial;
export function Capture({
  input: s,
  change,
  apply,
  fileKey,
  busy,
  setBusy,
}: {
  input: Input;
  change: (v: Partial<Input>) => void;
  apply: (v: ReturnType<typeof extract>, source: string, hash: string, vault: string) => void;
  fileKey: string;
  busy: boolean;
  setBusy: (b: boolean) => void;
}) {
  const { uploads, getDownloadUrl, uploadFile } = useApp();
  const ctx = useEvents()!;
  const [pages, show] = useState<Sheet[]>([]);
  const [page, jump] = useState(0),
    [zoom, scale] = useState(1);
  const [error, warn] = useState(''),
    [stage, status] = useState('');
  const [choices, choose] = useState<string[]>([]);
  const [url, preview] = useState('');
  const dialog = useRef<HTMLDialogElement>(null),
    picker = useRef<HTMLInputElement>(null),
    camera = useRef<HTMLInputElement>(null);
  const job = useRef<AbortController | null>(null);
  const source = useRef({ label: '', hash: '', vault: '', ocr: false });
  const isLink = s.method === 1,
    isFile = s.method === 0;
  const image = pages[page]?.image;
  useEffect(() => {
    if (!image) {
      preview('');
      return;
    }
    const u = URL.createObjectURL(image);
    preview(u);
    return () => URL.revokeObjectURL(u);
  }, [image]);
  function cancel() {
    job.current?.abort();
    job.current = null;
    setBusy(false);
    status('');
    choose([]);
  }
  async function run(fn: (signal: AbortSignal) => Promise<void>) {
    cancel();
    warn('');
    const controller = new AbortController();
    job.current = controller;
    setBusy(true);
    const timeout = setTimeout(() => {
      if (job.current === controller) {
        cancel();
        warn('Processing timed out. Retry or enter manually.');
      }
    }, 90000);
    try {
      await fn(controller.signal);
    } catch (e) {
      if (!controller.signal.aborted) {
        status('');
        warn(
          e instanceof Error &&
            /^(Choose|Unsupported|Split|Use |Unable|No |Cannot|Public|Already|Select)/.test(
              e.message,
            )
            ? e.message
            : 'Unable to read this source. Check the file or connection and retry, or enter manually.',
        );
      }
    } finally {
      clearTimeout(timeout);
      if (job.current === controller) {
        job.current = null;
        setBusy(false);
      }
    }
  }
  async function load(file: File, signal: AbortSignal, vault = '', origin = '', restoring = false) {
    status('Reading document…');
    const { hash, mime } = await fingerprint(file);
    signal.throwIfAborted();
    if (hash === s.hash && pages.length && !restoring) {
      status('Already loaded');
      return pages;
    }
    const list = await sheets(file, mime, signal);
    signal.throwIfAborted();
    if (!restoring) {
      await storeFile(fileKey, file);
      signal.throwIfAborted();
      change({ hash, filename: file.name, vault, rotation: 0, origin, cacheKey: '', read: '' });
    }
    jump(0);
    scale(1);
    show(list);
    status('');
    return list;
  }
  useEffect(() => {
    cancel();
    warn('');
  }, [s.method]);
  useEffect(() => {
    if (s.hash && !pages.length)
      void run(async (signal) => {
        const file = await getFile(fileKey);
        if (!file || (await fingerprint(file)).hash !== s.hash)
          throw Error('Select the original file again to restore the preview.');
        await load(file, signal, '', '', true);
      });
    return () => job.current?.abort();
  }, [fileKey]);
  function review(part: string) {
    const src = source.current;
    const result = extract(part, src.ocr);
    if (!Object.keys(result.evidence).length) {
      warn('No event details found. Edit the text or continue manually.');
      status('');
      return;
    }
    apply(result, src.label, src.hash, src.vault);
    choose([]);
    status('Ready for review.');
  }
  function parse(text: string, label: string, hash = '', vault = '', ocr = false) {
    status('Checking important dates…');
    source.current = { label, hash, vault, ocr };
    const parts = splitEvents(text);
    if (parts.length > 1) {
      choose(parts);
      status('Select one event to review.');
      return;
    }
    review(text);
  }
  async function process(signal: AbortSignal) {
    if (s.method === 2) {
      parse(s.text, 'Pasted text');
      return;
    }
    let list = pages,
      hash = s.hash,
      label = s.origin || s.filename,
      vault = s.vault,
      angle = s.rotation;
    if (isLink) {
      let link: URL;
      try {
        link = new URL(s.url);
        if (link.protocol !== 'https:' || link.username || link.password || link.port)
          throw Error();
      } catch {
        throw Error('Use a public HTTPS link.');
      }
      status('Reading document…');
      const res = await fetch('/api/event-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Orbit-Import': '1' },
        body: JSON.stringify({ url: link.href }),
        signal,
      });
      if (!res.ok)
        throw Error(
          res.status === 429
            ? 'Public import limit reached. Try again in a minute.'
            : 'Public page unavailable. Paste the announcement or enter manually.',
        );
      label = link.href;
      if (!res.headers.get('content-type')?.includes('application/pdf')) {
        const { text } = await res.json();
        signal.throwIfAborted();
        change({ read: text, cacheKey: '' });
        parse(text, label, '', '', true);
        return;
      }
      const file = new File([await res.blob()], link.hostname + '.pdf', {
        type: 'application/pdf',
      });
      list = await load(file, signal, '', label);
      hash = (await fingerprint(file)).hash;
      vault = '';
      angle = 0;
    }
    if (!list.length) throw Error('Select a poster or PDF first.');
    const key = hash + ':' + angle;
    const text =
      s.cacheKey === key
        ? s.read
        : await recognize(list, angle, signal, (v) => {
            if (!signal.aborted) status(v);
          });
    signal.throwIfAborted();
    if (!text.trim())
      throw Error('No readable text. Rotate or replace the file, or enter manually.');
    status('Finding event details…');
    change({ read: text, cacheKey: key });
    parse(
      text,
      label,
      hash,
      vault,
      list.some((x) => x.text.length < 12),
    );
  }
  const select = (f?: File) => {
    if (f) void run((signal) => load(f, signal).then(() => {}));
  };
  const controls = (
    <div className="ev-line">
      <button aria-label="Zoom out" disabled={zoom <= 0.5} onClick={() => scale(zoom - 0.25)}>
        <ZoomOut />
      </button>
      <button aria-label="Zoom in" disabled={zoom >= 4} onClick={() => scale(zoom + 0.25)}>
        <ZoomIn />
      </button>
      <button
        aria-label="Rotate"
        disabled={busy}
        onClick={() => change({ rotation: (s.rotation + 90) % 360 })}
      >
        <RotateCw />
      </button>
      {pages.length > 1 && (
        <>
          <button disabled={!page} onClick={() => jump(page - 1)}>
            Previous
          </button>
          <small>
            {page + 1} / {pages.length}
          </small>
          <button disabled={page >= pages.length - 1} onClick={() => jump(page + 1)}>
            Next
          </button>
        </>
      )}
    </div>
  );
  const [ratio, setRatio] = useState(1);
  const turned = s.rotation % 180 !== 0;
  const viewer = (
    <div className="cap-preview">
      {url && (
        <div
          style={{
            width: zoom * 100 + '%',
            aspectRatio: String(turned ? 1 / ratio : ratio),
            position: 'relative',
            margin: 'auto',
          }}
        >
          <img
            src={url}
            alt={s.filename}
            onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
            style={{
              width: (turned ? ratio : 1) * 100 + '%',
              position: 'absolute',
              left: '50%',
              top: '50%',
              transform: 'translate(-50%, -50%) rotate(' + s.rotation + 'deg)',
            }}
          />
        </div>
      )}
    </div>
  );
  const key = isLink ? 'url' : 'text';
  let domain = '';
  if (isLink) {
    try {
      const u = new URL(s.url);
      if (u.protocol === 'https:' && !u.username && !u.password && !u.port) domain = u.hostname;
    } catch {
      /* Incomplete input */
    }
  }
  const edit = (value: string) => {
    cancel();
    warn('');
    change({ [key]: value.slice(0, isLink ? 2048 : 30000) });
  };
  return (
    <aside
      className="ev-panel cap-source"
      hidden={s.method === 3}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (isFile && !busy) select(e.dataTransfer.files[0]);
      }}
    >
      <h2>
        {isFile
          ? s.filename
            ? 'Uploaded poster'
            : 'Poster or PDF'
          : isLink
            ? 'Registration or event link'
            : 'Original message'}
      </h2>
      {isFile && (
        <>
          <input
            hidden
            ref={picker}
            aria-label="Choose poster"
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={(e) => {
              select(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <input
            hidden
            ref={camera}
            aria-label="Camera file"
            type="file"
            capture="environment"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              select(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          {!s.filename && (
            <button className="cap-drop" disabled={busy} onClick={() => picker.current?.click()}>
              <ImageUp /> Choose a file or drop it here
            </button>
          )}
          <small>JPG, PNG, WebP or PDF · 3 MB · up to 12 pages. Read on this device.</small>
          <div className="ev-line">
            {s.filename && (
              <>
                <button disabled={busy} onClick={() => picker.current?.click()}>
                  Replace
                </button>
                <button
                  disabled={busy}
                  onClick={() => {
                    cancel();
                    warn('');
                    change({
                      hash: '',
                      filename: '',
                      read: '',
                      cacheKey: '',
                      origin: '',
                      vault: '',
                      rotation: 0,
                    });
                    show([]);
                    void storeFile(fileKey).catch(() => warn('Cannot remove cached file.'));
                  }}
                >
                  <Trash2 />
                  Remove
                </button>
              </>
            )}
            <button disabled={busy} onClick={() => camera.current?.click()}>
              <Camera />
              Camera
            </button>
          </div>
          {uploads.length > 0 && (
            <label>
              From Vault
              <select
                disabled={busy}
                value=""
                onChange={(e) => {
                  const item = uploads.find((x) => x.id === e.target.value);
                  if (item)
                    void run(async (signal) => {
                      const res = await fetch(await getDownloadUrl(item.filePath), { signal });
                      if (!res.ok || Number(res.headers.get('Content-Length')) > limit)
                        throw Error(
                          'Unable to read this Vault file. Check its size and permissions.',
                        );
                      await load(new File([await res.blob()], item.fileName), signal, item.id);
                    });
                }}
              >
                <option value="">Select a document</option>
                {uploads
                  .filter((u) => /\.(?:pdf|jpe?g|png|webp)$/i.test(u.fileName))
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fileName}
                    </option>
                  ))}
              </select>
            </label>
          )}
        </>
      )}
      {!isFile && (
        <>
          <label>
            {isLink ? 'Public HTTPS address' : 'Paste an announcement'}
            {isLink ? (
              <input
                type="url"
                value={s.url}
                placeholder="https://"
                onChange={(e) => edit(e.target.value)}
              />
            ) : (
              <textarea
                rows={10}
                value={s.text}
                placeholder="WhatsApp, email or group message…"
                onChange={(e) => edit(e.target.value)}
              />
            )}
          </label>
          <div className="ev-line">
            <button
              onClick={() =>
                navigator.clipboard?.readText
                  ? navigator.clipboard
                      .readText()
                      .then(edit)
                      .catch(() => warn('Use the paste shortcut in the field.'))
                  : warn('Use the paste shortcut in the field.')
              }
            >
              <ClipboardPaste />
              Paste
            </button>
            <button onClick={() => edit('')}>Clear</button>
          </div>
          {domain && (
            <a target="_blank" rel="noopener noreferrer" href={s.url}>
              {domain} ↗
            </a>
          )}
        </>
      )}
      {(isFile || (isLink && s.origin === s.url)) && s.filename && (
        <>
          <strong>{s.filename}</strong>
          {viewer}
          <div className="ev-line">
            {controls}
            <button aria-label="Full screen" onClick={() => dialog.current?.showModal()}>
              <Maximize2 />
            </button>
          </div>
          <dialog className="cap-full" ref={dialog}>
            <button onClick={() => dialog.current?.close()}>Close preview</button>
            {controls}
            {viewer}
          </dialog>
          {!ctx.guest && !s.vault && (
            <button
              disabled={busy}
              onClick={() =>
                run(async (signal) => {
                  const f = await getFile(fileKey);
                  if (!f || (await fingerprint(f)).hash !== s.hash)
                    throw Error('Select the original file again.');
                  const linked = ctx.events.find((x) => x.sourceFile === s.hash && x.extra?.vault)
                    ?.extra.vault;
                  if (linked && uploads.some((x) => x.id === linked)) {
                    change({ vault: linked });
                    return;
                  }
                  status('Validating document…');
                  const check = await fetch('/api/event-import', {
                    method: 'POST',
                    signal,
                    headers: { 'Content-Type': 'application/octet-stream', 'X-Orbit-Import': '1' },
                    body: f,
                  });
                  if (!check.ok || (await check.json()).mime !== (await fingerprint(f)).mime)
                    throw Error('Cannot validate this document.');
                  status('Saving to Vault…');
                  const u = await uploadFile(f, 'Event source');
                  change({ vault: u.id });
                  status('Saved to Vault.');
                })
              }
            >
              <Upload />
              Save source to Vault
            </button>
          )}
          {s.vault && <small>Vault file linked</small>}
        </>
      )}
      {busy && stage !== 'Saving to Vault…' ? (
        <button onClick={cancel}>Cancel import</button>
      ) : (
        <button disabled={busy} className="ev-primary" onClick={() => run(process)}>
          {error ? 'Retry' : isLink ? 'Import event' : 'Extract details'}
        </button>
      )}
      <div role="status">{stage}</div>
      {error && (
        <>
          <p role="alert">{error}</p>
          <button onClick={() => change({ method: 3 })}>Continue manually</button>
        </>
      )}
      {choices.map((part, i) => (
        <button key={i} onClick={() => review(part)}>
          {part.trim().slice(0, 90)}
        </button>
      ))}
      {s.read && s.method !== 2 && (
        <details>
          <summary>Extracted text</summary>
          <p style={{ whiteSpace: 'pre-wrap' }}>{s.read}</p>
        </details>
      )}
    </aside>
  );
}
