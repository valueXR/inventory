
import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { createServer as createHttpServer } from 'node:http';
import { createDatabase } from './server/db.ts';
import { createApiRouter } from './server/routes.ts';

async function startServer() {
  const app = express();
  const httpServer = createHttpServer(app);

  const port = Number(process.env.PORT || 3000);
  const db = createDatabase();

  app.use(express.json({ limit: '2mb' }));
  app.use('/api', createApiRouter(db));

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');

    const vite = await createViteServer({
      configFile: './vite.config.ts',
      server: {
        middlewareMode: true,
        hmr: {
          server: httpServer,
        },
      },
      appType: 'spa',
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');

    app.use(express.static(distDir));

    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`LedgerStock server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start LedgerStock server:', err);
  process.exit(1);
});
