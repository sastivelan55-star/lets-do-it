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
    },
  };
}

export default defineConfig({
  plugins: [
    tailwindcss(),
    react(),
    aiApiPlugin(),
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