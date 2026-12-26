import { runnerImport } from 'vite';
import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';

const {
  module: { readPage, runNews },
} = await runnerImport(resolve('server/news/engine.ts'), { configFile: false, envDir: false });
const db = new PGlite(process.env.NEWS_DATA_DIR || '.news-db');
if (!(await db.query("select to_regclass('news_private.control') as name")).rows[0].name) {
  await db.transaction(async (tx) => {
    await tx.exec('create role anon; create role authenticated; create role service_role;');
    await tx.exec(await readFile('supabase/migrations/20261225000000_news_engine.sql', 'utf8'));
  });
}
const token = (await db.query('select credential from news_private.control')).rows[0].credential;
async function rpc(name, params) {
  const fields = Object.keys(params).map((key, i) => key + ' => $' + (i + 1));
  const values = Object.values(params).map((v) => (typeof v === 'object' ? JSON.stringify(v) : v));
  return (await db.query('select public.' + name + '(' + fields.join(',') + ') result', values)).rows[0]
    .result;
}
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method !== 'GET' || url.pathname !== '/api/news') return res.writeHead(404).end();
  try {
    const page = await readPage(
      rpc,
      url.searchParams.get('since') || '0',
      url.searchParams.get('cursor') || '',
    );
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ...page, scheduled: true }));
  } catch {
    res.writeHead(400).end();
  }
});
let runs = 0;
async function tick() {
  try {
    const result = await runNews(rpc, token);
    console.log(
      new Date().toISOString(),
      result.status,
      result.changed,
      result.health?.map((h) => [h.provider, h.http, h.status, h.count]),
    );
  } catch {
    console.error('News sync failed');
  }
  if (++runs >= Number(process.env.NEWS_MAX_RUNS || Infinity)) {
    clearInterval(timer);
    server.close();
    await db.close();
  }
}
const timer = setInterval(tick, 300000);
server.listen(8787, '127.0.0.1', () => void tick());
