import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { ensureMediaDirs, mediaRouter } from './server/routes/media.ts';

async function startServer() {
  ensureMediaDirs();

  const app = express();
  const httpServer = http.createServer(app);
  const PORT = Number(process.env.PORT || 3000);

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));
  app.use(express.urlencoded({ limit: '15mb', extended: true }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, app: 'SIKHA MI', db: 'firestore' });
  });

  app.use('/api', mediaRouter);

  app.use(
    (
      err: Error & { code?: string; status?: number; type?: string },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      console.error('Server error:', err.message);
      if (err.code === 'LIMIT_FILE_SIZE' || err.type === 'entity.too.large') {
        res.status(413).json({
          error: 'Ukuran berkas terlalu besar. Maksimal ukuran gambar adalah 15 MB dan audio 25 MB.',
        });
        return;
      }
      res
        .status(err.status || 400)
        .json({ error: err.message || 'Terjadi kesalahan pada permintaan server.' });
    }
  );

  const distDir = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProd) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`SIKHA MI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SIKHA MI server:', err);
  process.exit(1);
});
