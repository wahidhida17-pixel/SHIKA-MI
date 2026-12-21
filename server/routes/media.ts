import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const AUDIO_DIR = path.resolve(DATA_DIR, 'audio_private');
export const IMAGES_DIR = path.resolve(DATA_DIR, 'public_images');

export function ensureMediaDirs(): void {
  for (const dir of [DATA_DIR, AUDIO_DIR, IMAGES_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

export const mediaRouter = Router();

mediaRouter.get('/public/images/:filename', (req, res) => {
  const filename = String(req.params.filename ?? '');
  if (!/^[a-zA-Z0-9_.-]+$/.test(filename)) {
    res.status(400).json({ error: 'Nama berkas gambar tidak valid.' });
    return;
  }
  const filePath = path.resolve(IMAGES_DIR, filename);
  if (!filePath.startsWith(IMAGES_DIR + path.sep) || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Gambar tidak ditemukan.' });
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(filePath);
});

mediaRouter.all('/audio*', (_req, res) => {
  res.status(410).json({
    error: 'Endpoint audio lokal sudah dinonaktifkan. Aplikasi menggunakan Supabase Storage REST API secara langsung.',
  });
});

mediaRouter.post('/upload-image', (_req, res) => {
  res.status(410).json({
    error: 'Gambar pengaturan diproses langsung di browser dan disimpan di tabel pengaturan Supabase.',
  });
});
