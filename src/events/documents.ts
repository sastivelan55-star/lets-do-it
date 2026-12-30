import { openDB } from 'idb';
const storage = () =>
  openDB('orbit-capture', 1, {
    upgrade(db) {
      db.createObjectStore('files');
    },
  });
export async function storeFile(key: string, file?: File) {
  const db = await storage();
  if (file) await db.put('files', file, key);
  else await db.delete('files', key);
}
export async function getFile(key: string): Promise<File | undefined> {
  return (await storage()).get('files', key);
}
export const limit = 3 * 1024 * 1024;
export async function fingerprint(file: File) {
  if (!file.size || file.size > limit) throw Error('Choose a non-empty file up to 3 MB.');
  const data = await file.arrayBuffer();
  const head = new Uint8Array(data, 0, Math.min(12, file.size));
  const sig = String.fromCharCode(...head);
  const mime = sig.startsWith('%PDF-')
    ? 'application/pdf'
    : sig.startsWith('\x89PNG\r\n\x1a\n')
      ? 'image/png'
      : sig.startsWith('\xff\xd8\xff')
        ? 'image/jpeg'
        : sig.startsWith('RIFF') && sig.endsWith('WEBP')
          ? 'image/webp'
          : '';
  if (!mime || (file.type && file.type !== mime))
    throw Error('Unsupported or damaged file. Choose a JPEG, PNG, WebP or PDF.');
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('');
  return { hash, mime };
}
export type Sheet = { image: Blob; text: string };
export async function sheets(file: File, mime: string, signal: AbortSignal) {
  const canvas = document.createElement('canvas');

  const pages: Sheet[] = [];
  if (mime === 'application/pdf') {
    const pdf = await import('pdfjs-dist');
    pdf.GlobalWorkerOptions.workerSrc = '/orbit-ocr/pdf.worker.min.mjs';
    const job = pdf.getDocument({
      data: await file.arrayBuffer(),
      maxImageSize: 20000000,
      stopAtErrors: true,
    });
    const stop = () => void job.destroy();
    signal.addEventListener('abort', stop);
    try {
      const doc = await job.promise;
      if (doc.numPages > 12) throw Error('Split this PDF into documents of up to 12 pages.');
      for (let i = 1; i <= doc.numPages; i++) {
        signal.throwIfAborted();
        const page = await doc.getPage(i);
        const box = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({
          scale: Math.min(3, 1800 / Math.max(box.width, box.height)),
        });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvas, viewport }).promise;
        const content = await page.getTextContent();
        const text = content.items
          .map((x) => ('str' in x ? x.str + (x.hasEOL ? '\n' : ' ') : ''))
          .join('')
          .trim();
        const image = await new Promise<Blob>((ok, fail) =>
          canvas.toBlob((b) => (b ? ok(b) : fail()), 'image/jpeg', 0.94),
        );
        pages.push({ image, text });
        page.cleanup();
      }
    } finally {
      signal.removeEventListener('abort', stop);
      await job.destroy();
    }
  } else {
    const bitmap = await createImageBitmap(file);
    bitmap.close();
    pages.push({ image: file, text: '' });
  }
  return pages;
}
export async function recognize(
  pages: Sheet[],
  rotation: number,
  signal: AbortSignal,
  status: (s: string) => void,
) {
  const reader = new Worker(new URL('./qr.worker.ts', import.meta.url), { type: 'module' });
  function qrCode(image: ImageData) {
    return new Promise<string>((resolve, reject) => {
      signal.throwIfAborted();
      reader.onmessage = (e) => resolve(e.data);
      reader.onerror = () => reject(Error('Unable to read image.'));
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      reader.postMessage(image, [image.data.buffer]);
    });
  }
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  let worker: import('tesseract.js').Worker | undefined;
  const stop = () => {
    reader.terminate();
    void worker?.terminate();
    worker = undefined;
  };
  signal.addEventListener('abort', stop);
  const lines = [];
  try {
    for (const [i, page] of pages.entries()) {
      signal.throwIfAborted();
      status('Reading document… ' + (i + 1) + ' / ' + pages.length);
      const bitmap = await createImageBitmap(page.image);
      const scale = Math.min(1, 1900 / Math.max(bitmap.width, bitmap.height));
      const w = bitmap.width * scale,
        h = bitmap.height * scale;
      canvas.width = rotation % 180 ? h : w;
      canvas.height = rotation % 180 ? w : h;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.drawImage(bitmap, -w / 2, -h / 2, w, h);
      bitmap.close();
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const qr = await qrCode(pixels);
      let text = page.text;
      if (text.length < 12) {
        const { createWorker, PSM } = await import('tesseract.js');
        if (!worker) {
          worker = await createWorker(['eng', 'tam'], 1, {
            workerPath: '/orbit-ocr/worker.min.js',
            workerBlobURL: false,
            corePath: '/orbit-ocr/tesseract-core-lstm.wasm.js',
            langPath: '/orbit-ocr',
            errorHandler: () => {},
          });
          signal.throwIfAborted();
          await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
        }
        text = (await worker.recognize(canvas)).data.text;
      }
      lines.push(text);
      if (qr && /^https?:\/\/\S+$/i.test(qr)) lines.push('QR destination: ' + qr);
    }
    return lines.join('\n').slice(0, 30000);
  } finally {
    signal.removeEventListener('abort', stop);
    stop();
  }
}
