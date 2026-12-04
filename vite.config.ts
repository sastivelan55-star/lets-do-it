import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { handleHttpAiRequest } from './api/ai.ts'

function aiApiPlugin(): Plugin {
  return {
    name: 'ai-api-middleware',
    configureServer(server) {
      server.middlewares.use('/api/ai', async (req, res) => {
        if (req.method === 'GET') {
          const response = await handleHttpAiRequest('GET', req.headers, req.socket?.remoteAddress, undefined);
          for (const [k, v] of Object.entries(response.headers)) res.setHeader(k, v);
          res.statusCode = response.status;
          res.end(JSON.stringify(response.body));
          return;
        }
        if (req.method === 'POST') {
          let body = '';
          req.on('data', (chunk: Buffer) => { body += chunk.toString(); });
          req.on('end', async () => {
            try {
              const response = await handleHttpAiRequest('POST', req.headers, req.socket?.remoteAddress, body);
              for (const [k, v] of Object.entries(response.headers)) res.setHeader(k, v);
              res.statusCode = response.status;
              res.end(JSON.stringify(response.body));
            } catch (err: unknown) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              const msg = err instanceof Error ? err.message : String(err);
              res.end(JSON.stringify({ success: false, error: msg || 'Server error' }));
            }
          });
          return;
        }
        res.statusCode = 405;
        res.end();
      });
    },
  };
}

export default defineConfig({
  plugins: [
    tailwindcss(),
    react(),
    aiApiPlugin(),
  ],
})