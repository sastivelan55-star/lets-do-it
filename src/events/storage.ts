import { openDB } from 'idb';
import type { Version } from './work';
import { validateUploadFile } from '../services/uploadService';
const db = () =>
  openDB('orbit-kit', 1, {
    upgrade(d) {
      d.createObjectStore('blobs');
    },
  });
export async function persist(key: string, file: Blob) {
  const d = await db();
  const secret = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    secret,
    await file.arrayBuffer(),
  );
  const at = Date.now();
  await d.put('blobs', { secret, iv, data, type: file.type, at }, key);
  return at;
}
export async function local(key: string) {
  const v = await (await db()).get('blobs', key);
  if (!v) return;
  return new Blob([await crypto.subtle.decrypt({ name: 'AES-GCM', iv: v.iv }, v.secret, v.data)], {
    type: v.type,
  });
}
export async function offlineTime(key: string) {
  return (await (await db()).get('blobs', key))?.at;
}
export async function removeLocal(key: string) {
  await (await db()).delete('blobs', key);
}
export async function loadVersion(
  owner: string,
  v: Version,
  get: (path: string) => Promise<string>,
  path?: string,
  refresh = false,
  signal?: AbortSignal,
) {
  const cached = !refresh || !v.vault ? await local(owner + v.id) : undefined;
  if (cached) return cached;
  if (!v.vault || !path) throw Error('File unavailable. Check your Vault or the original device.');
  const response = await fetch(await get(path), { signal, cache: 'no-store' });
  if (!response.ok) throw Error('Download failed. Check your connection and retry.');
  const blob = await response.blob();
  if ((await digest(blob)) !== v.hash)
    throw Error('This file changed in Vault. Add a new version.');
  return blob;
}
export async function digest(file: Blob) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())),
    (x) => x.toString(16).padStart(2, '0'),
  ).join('');
}
export async function pdfDocument(file: Blob) {
  const pdf = await import('pdfjs-dist');
  pdf.GlobalWorkerOptions.workerSrc = '/orbit-ocr/pdf.worker.min.mjs';
  const task = pdf.getDocument({ data: await file.arrayBuffer(), maxImageSize: 20000000 });
  return { pdf: await task.promise, task };
}
export async function presentation(file: Blob) {
  const z = await import('@zip.js/zip.js');
  const reader = new z.ZipReader(new z.BlobReader(file), {
    useWebWorkers: false,
    useCompressionStream: true,
  });
  try {
    const entries = await reader.getEntries();
    const get = async (path: string) => {
      const entry = entries.find((x) => x.filename === path);
      if (!entry || entry.directory || entry.uncompressedSize > 3000000) return;
      return entry.getData(new z.BlobWriter());
    };
    const xml = await (await get('ppt/presentation.xml'))?.text();
    if (!xml) throw Error('Missing presentation data.');
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const slides = doc.getElementsByTagNameNS('*', 'sldId').length;
    if (
      !slides ||
      doc.querySelector('parsererror') ||
      slides > entries.filter((x) => /^ppt\/slides\/slide\d+\.xml$/.test(x.filename)).length
    )
      throw Error('Cannot verify slide count.');
    const thumbnail =
      (await get('docProps/thumbnail.jpeg')) || (await get('docProps/thumbnail.png'));
    return { slides, thumbnail };
  } finally {
    await reader.close();
  }
}
export async function inspect(file: File) {
  const check = validateUploadFile(file);
  const ext = file.name.split('.').pop()!.toLowerCase();
  if (
    !check.valid ||
    ![
      'ppt',
      'pptx',
      'pdf',
      'doc',
      'docx',
      'txt',
      'jpg',
      'jpeg',
      'png',
      'webp',
      'mp4',
      'mov',
      'webm',
      'zip',
      'eml',
      'md',
      'csv',
      'xlsx',
    ].includes(ext)
  )
    throw Error(check.error || 'Unsupported document type.');
  const head = String.fromCharCode(...new Uint8Array(await file.slice(0, 16).arrayBuffer()));
  const expected: Record<string, boolean> = {
    pdf: head.startsWith('%PDF-'),
    ppt: head.startsWith('\xd0\xcf\x11\xe0'),
    doc: head.startsWith('\xd0\xcf\x11\xe0'),
    mp4: head.includes('ftyp'),
    mov: head.includes('ftyp') || head.includes('moov'),
    webm: head.startsWith('\x1a\x45\xdf\xa3'),
    zip: head.startsWith('PK'),
    docx: head.startsWith('PK'),
    xlsx: head.startsWith('PK'),
  };
  if (expected[ext] === false) throw Error('File contents do not match its format.');
  const meta: Pick<Version, 'ext' | 'pages' | 'words' | 'slides'> = { ext };
  if (ext === 'pptx') meta.slides = (await presentation(file)).slides;
  if (ext === 'pdf') {
    const { pdf, task } = await pdfDocument(file);
    try {
      meta.pages = pdf.numPages;
    } finally {
      await task.destroy();
    }
  }
  if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) (await createImageBitmap(file)).close();
  if (ext === 'txt' || ext === 'md') meta.words = (await file.text()).match(/\S+/g)?.length || 0;
  return { ...meta, hash: await digest(file) };
}
export function download(file: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export async function kitZip(files: { file: Blob; name: string }[], info: string) {
  const z = await import('@zip.js/zip.js');
  const zip = new z.ZipWriter(new z.BlobWriter('application/zip'), {
    level: 0,
    useWebWorkers: false,
  });
  await zip.add('Event.txt', new z.TextReader(info));
  for (const [index, f] of files.entries())
    await zip.add(index + 1 + '-' + f.name.replace(/[\\/:*?"<>|]/g, '_'), new z.BlobReader(f.file));
  return zip.close();
}
