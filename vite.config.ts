import {mkdirSync,copyFileSync} from 'node:fs'
function prepareReader(){
 const dir='public/orbit-ocr'
 mkdirSync(dir,{recursive:true})
 for(const src of ['tesseract.js/dist/worker.min.js','tesseract.js-core/tesseract-core-lstm.wasm.js','pdfjs-dist/build/pdf.worker.min.mjs',...['eng','tam'].map(lang=>'@tesseract.js-data/'+lang+'/4.0.0_best_int/'+lang+'.traineddata.gz')]){
 copyFileSync('node_modules/'+src,dir+'/'+src.split('/').pop())
 }
}
import eventImport from './api/event-import.ts'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { handleHttpAiRequest } from './api/ai.ts'
import { handleHttpNewsRequest } from './api/news.ts'
import { handleHttpHealthRequest } from './api/health.ts'
import { handleHttpLinkPreviewRequest } from './api/link-preview.ts'

const SERVER_ENV_KEYS = [
  'GEMINI_API_KEY',
  'OPENAI_API_KEY',
  'SUPABASE_URL',
  'VITE_SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'VITE_SUPABASE_ANON_KEY',
] as const;

function hydrateServerProcessEnv(mode: string, rootDir: string): void {
  const loaded = loadEnv(mode, rootDir, '');
  const envTarget = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
  if (!envTarget) return;
  for (const key of SERVER_ENV_KEYS) {
    if (!envTarget[key] && loaded[key]) {
      envTarget[key] = loaded[key];
    }
  }
}

function attachAiMiddleware(
  middlewares: { use: (path: string, handler: (req: any, res: any) => Promise<void> | void) => void }
): void {
  middlewares.use('/api/event-import',eventImport)
  middlewares.use('/api/ai', async (req, res) => {
    if (req.method === 'OPTIONS' || req.method === 'GET') {
      const response = await handleHttpAiRequest(req.method, req.headers, req.socket?.remoteAddress, undefined);
      for (const [k, v] of Object.entries(response.headers)) res.setHeader(k, v);
      res.statusCode = response.status;
      if (response.status === 204) {
        res.end();
        return;
      }
      res.end(JSON.stringify(response.body));
      return;
    }
    if (req.method === 'POST') {
      let body = '';
      let abortedForSize = false;
      req.on('data', (chunk: Buffer) => {
        if (abortedForSize) return;
        body += chunk.toString();
        if (body.length > 100_000) {
          abortedForSize = true;
          res.statusCode = 413;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              success: false,
              error: 'Payload too large: request body exceeds maximum 100,000 characters.',
            })
          );
          req.destroy?.();
        }
      });
      req.on('end', async () => {
        if (abortedForSize) return;
        try {
          const response = await handleHttpAiRequest('POST', req.headers, req.socket?.remoteAddress, body);
          for (const [k, v] of Object.entries(response.headers)) res.setHeader(k, v);
          res.statusCode = response.status;
          res.end(JSON.stringify(response.body));
        } catch {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ success: false, error: 'Internal server error.' }));
        }
      });
      return;
    }
    res.statusCode = 405;
    res.end();
  });

  middlewares.use('/api/news', async (req, res) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      const query = Object.fromEntries(reqUrl.searchParams.entries());
      if (process.env.NEWS_LOCAL_WORKER === '1' && req.method === 'GET' && query.stream === '1') {
        const page = await fetch('http://127.0.0.1:8787/api/news' + reqUrl.search, {
          signal: AbortSignal.timeout(5000), redirect: 'error',
        });
        res.writeHead(page.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(await page.text());
        return;
      }
      const response = await handleHttpNewsRequest(
        req.method,
        query,
        req.headers,
        req.socket?.remoteAddress
      );
      for (const [k, v] of Object.entries(response.headers)) res.setHeader(k, v);
      res.statusCode = response.status;
      if (response.body === null) {
        res.end();
        return;
      }
      res.end(JSON.stringify(response.body));
    } catch {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Unable to fetch news feeds at this time.' }));
    }
  });

  middlewares.use('/api/link-preview', async (req, res) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      const query = Object.fromEntries(reqUrl.searchParams.entries());
      const response = await handleHttpLinkPreviewRequest(
        req.method,
        query,
        req.headers,
        req.socket?.remoteAddress
      );
      for (const [k, v] of Object.entries(response.headers)) res.setHeader(k, v);
      res.statusCode = response.status;
      if (response.body === null) {
        res.end();
        return;
      }
      res.end(JSON.stringify(response.body));
    } catch {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: false, fallback: true, error: 'Unable to fetch link preview.' }));
    }
  });

  middlewares.use('/api/health', async (req, res) => {
    try {
      const response = await handleHttpHealthRequest(req.method, req.headers);
      for (const [k, v] of Object.entries(response.headers)) res.setHeader(k, v);
      res.statusCode = response.status;
      if (response.body === null) {
        res.end();
        return;
      }
      res.end(JSON.stringify(response.body));
    } catch {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ status: 'error', error: 'Health check unavailable.' }));
    }
  });
}

function aiApiPlugin(): Plugin {
  return {
    name: 'ai-api-middleware',
    configureServer(server) {
      hydrateServerProcessEnv(server.config.mode, server.config.root || process.cwd());
      attachAiMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      hydrateServerProcessEnv(server.config.mode, server.config.root || process.cwd());
      attachAiMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  // Only public configuration belongs in a browser bundle.
  envPrefix: ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'VITE_VAPID_PUBLIC_KEY', 'VITE_NEWS_API_URL'],
  plugins: [
    tailwindcss(),
    react(),
    aiApiPlugin(),
    {name:'orbit-reader',configResolved:prepareReader},
  ],
  build: {
    rolldownOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react-dom') || id.includes('node_modules/react/') || id.includes('node_modules/scheduler')) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/@supabase')) {
            return 'vendor-supabase';
          }
          if (id.includes('node_modules/date-fns')) {
            return 'vendor-date-fns';
          }
        },
      },
    },
  },
})
