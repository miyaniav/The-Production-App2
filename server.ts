import dotenv from 'dotenv';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';

// Load local backend secrets while keeping platform-provided environment values authoritative.
dotenv.config({ path: ['.env.local', '.env'] });

const { app } = await import('./backend/app.ts');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const portArgIndex = process.argv.indexOf('--port');
  const portArg = portArgIndex !== -1 ? Number(process.argv[portArgIndex + 1]) : null;
  // AI Studio requires port 3000. Port 8080 is reserved for the Nginx reverse proxy.
  const PORT =
    portArg ||
    (process.env.PORT && process.env.PORT !== '8080' ? Number(process.env.PORT) : 3000);

  const server = http.createServer(app);

  // Explicitly serve self-hosted jgraph/drawio webapp before Vite/SPA wildcard fallbacks
  const drawioDir = path.resolve(
    __dirname,
    process.env.NODE_ENV === 'production' ? 'dist/drawio' : 'public/drawio'
  );
  app.use('/drawio', express.static(drawioDir));

  // In development, hook Vite middleware lazily
  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ...(hmrDisabled ? { hmr: false, ws: false } : { ws: { server } }),
      },
      plugins: [
        {
          name: 'aistudio-safe-hmr-client',
          enforce: 'post',
          transform(code, id) {
            if (!id.includes('vite/dist/client/client.mjs')) return null;
            if (hmrDisabled) {
              return code.replace('transport.connect(createHMRHandler(handleMessage));', 'void 0;');
            }
            return code.replace(
              'transport.connect(createHMRHandler(handleMessage));',
              'Promise.resolve(transport.connect(createHMRHandler(handleMessage))).catch(() => {});'
            );
          },
        },
      ],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // In production, serve built dist files
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down HTTP server cleanly...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Error starting server:', err);
  process.exit(1);
});
