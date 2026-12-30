import type { IncomingMessage, ServerResponse } from 'node:http';
import { get } from 'node:https';
import { lookup } from 'node:dns/promises';
import ip from 'ipaddr.js';
import { Parser } from 'htmlparser2';
import { fileTypeFromBuffer } from 'file-type';

const limit = 3 * 1024 * 1024;
export function publicHost(host: string) {
  return ip.parse(host).range() === 'unicast' && !host.includes(':');
}
export function destination(input: string) {
  const url = new URL(input);
  if (
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    !url.hostname.includes('.') ||
    ip.isValid(url.hostname) ||
    url.hostname.endsWith('.local') ||
    url.hostname.endsWith('.internal')
  )
    throw Error();
  return url;
}
export async function documentType(bytes: Buffer) {
  if (!bytes.length || bytes.length > limit) throw Error();
  const mime = (await fileTypeFromBuffer(bytes.subarray(0, 8192)))?.mime;
  if (!mime || !['image/png', 'image/webp', 'image/jpeg', 'application/pdf'].includes(mime))
    throw Error();
  if (mime === 'application/pdf' && !bytes.subarray(-2048).includes('%%EOF')) throw Error();
  return mime;
}
export function pageText(html: string, url: URL) {
  let skip = 0,
    output = '';
  const events: string[] = [];
  let schema: string | null = null;
  function structured(obj: unknown, depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 6 || events.length >= 60) return;
    if (Array.isArray(obj)) {
      for (const item of obj) structured(item, depth + 1);
      return;
    }
    const row = obj as Record<string, unknown>;
    if (String(row['@type']).endsWith('Event') && typeof row.name === 'string') {
      const details: string[] = [];
      const add = (k: string, v: unknown) => {
        if (typeof v === 'string' && v.trim())
          details.push(k + ': ' + v.replace(/\s+/g, ' ').slice(0, 900));
      };
      const get = (o: unknown, k: string) =>
        o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined;
      add('Event', row.name);
      add(
        'Event date',
        typeof row.startDate === 'string' ? row.startDate.replace('T', ' ') : undefined,
      );
      add('End date', row.endDate);
      add('Venue', get(row.location, 'name') || row.location);
      const address = get(row.location, 'address');
      add('City', get(address, 'addressLocality'));
      add('State', get(address, 'addressRegion'));
      add('Country', get(address, 'addressCountry'));
      add('Organizer', get(row.organizer, 'name'));
      add('Website', row.url);
      add('Description', row.description);
      events.push(details.join('\n'));
    }
    for (const key of ['@graph', 'itemListElement', 'mainEntity', 'item', 'subEvent'])
      structured(row[key], depth + 1);
  }
  const ignored = ['script', 'style', 'noscript', 'svg', 'template', 'iframe', 'nav', 'footer'];
  const parser = new Parser({
    onopentag(tag, a) {
      if (!skip && tag === 'script' && a.type === 'application/ld+json') schema = '';
      if (ignored.includes(tag)) skip++;
      if (skip) return;
      if (['br', 'p', 'h1', 'h2', 'li', 'div', 'tr', 'title'].includes(tag)) output += '\n';
      if (tag === 'a' && a.href) {
        try {
          const u = new URL(a.href, url);
          if (u.protocol === 'https:') output += ' ' + u.href + ' ';
        } catch {
          /* malformed anchor */
        }
      }
    },
    onclosetag(t) {
      if (t === 'script' && schema !== null) {
        try {
          structured(JSON.parse(schema));
        } catch {
          /* Fall back to visible text. */
        }
        schema = null;
      }
      if (ignored.includes(t) && skip) skip--;
      if (['p', 'li', 'h1', 'h2', 'div', 'title'].includes(t)) output += '\n';
    },
    ontext(v) {
      if (schema !== null) schema += v;
      else if (!skip) output += v;
    },
  });
  parser.end(html);
  if (events.length) return [...new Set(events)].join('\n---\n').slice(0, 30000);
  return output
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n/g, '\n')
    .trim()
    .slice(0, 30000);
}
async function download(url: URL, signal: AbortSignal, depth = 0): Promise<Buffer> {
  if (depth > 3) throw Error();
  const addresses = await lookup(url.hostname, { all: true, family: 4 });
  if (!addresses.length || !addresses.every((a) => publicHost(a.address))) throw Error();
  // Pin the checked address. Keep hostname for SNI and certificate validation.
  const res = await new Promise<IncomingMessage>((resolve, reject) => {
    get(
      url,
      {
        signal,
        agent: false,
        family: 4,
        lookup: (_h, _o, cb) => cb(null, addresses[0].address, 4),
        headers: {
          'User-Agent': 'OrbitEventReader/1.0',
          Accept: 'text/html, application/pdf, text/plain',
        },
      },
      resolve,
    ).on('error', reject);
  });
  const status = res.statusCode;
  if (status && [301, 302, 303, 307, 308].includes(status) && res.headers.location) {
    res.destroy();
    return download(destination(new URL(res.headers.location, url).href), signal, depth + 1);
  }
  const type = res.headers['content-type']?.split(';')[0];
  if (status !== 200 || !type || !['text/html', 'text/plain', 'application/pdf'].includes(type)) {
    res.destroy();
    throw Error();
  }
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of res) {
    length += chunk.length;
    if (length > limit) throw Error();
    chunks.push(chunk);
  }
  const buf = Buffer.concat(chunks);
  if (type === 'application/pdf') {
    if ((await documentType(buf)) !== type) throw Error();
    return buf;
  }
  return Buffer.from(
    JSON.stringify({
      text: type === 'text/html' ? pageText(buf.toString(), url) : buf.toString().slice(0, 30000),
    }),
  );
}
const rates = new Map<string, number[]>();
export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  const fail = (n: number) => {
    res.statusCode = n;
    res.end('{}');
  };
  if (
    req.method !== 'POST' ||
    req.headers['x-orbit-import'] !== '1' ||
    (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')
  )
    return fail(403);
  const key = String(req.headers['x-vercel-forwarded-for'] || req.socket.remoteAddress);
  const recent = (rates.get(key) || []).filter((t) => Date.now() - t < 60000);
  if (recent.length >= 12) return fail(429);
  if (rates.size > 5000) rates.clear();
  rates.set(key, [...recent, Date.now()]);
  try {
    const binary = req.headers['content-type'] === 'application/octet-stream';
    let body = req.body;
    if (body === undefined) {
      const chunks = [];
      let n = 0;
      for await (const c of req) {
        n += c.length;
        if (n > (binary ? limit : 4096)) return fail(413);
        chunks.push(c);
      }
      body = Buffer.concat(chunks);
    }
    if (binary && Buffer.isBuffer(body)) {
      res.end(JSON.stringify({ mime: await documentType(body) }));
      return;
    }
    const input =
      Buffer.isBuffer(body) || typeof body === 'string' ? JSON.parse(body.toString()) : body;
    if (typeof input?.url !== 'string' || input.url.length > 2048) throw Error();
    const result = await download(destination(input.url), AbortSignal.timeout(9000));
    if (result.subarray(0, 4).toString() === '%PDF')
      res.setHeader('Content-Type', 'application/pdf');
    res.end(result);
  } catch {
    fail(422);
  }
}
