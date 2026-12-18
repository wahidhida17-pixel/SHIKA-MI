import { Router, type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';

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

interface FirebaseConfigFile {
  projectId: string;
  firestoreDatabaseId: string;
}

function loadFirebaseConfig(): FirebaseConfigFile {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = fs.readFileSync(cfgPath, 'utf8');
  return JSON.parse(raw) as FirebaseConfigFile;
}

const firebaseCfg = loadFirebaseConfig();

// Cache Google's Firebase ID token public x509 certificates
let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getGoogleCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Gagal mengambil sertifikat verifikasi Firebase Auth.');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const match = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = match ? Number(match[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = now + maxAgeSec * 1000;
  return cachedCerts;
}

function decodeBase64Url(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

interface VerifiedFirebaseToken {
  uid: string;
  email: string;
  email_verified: boolean;
  idToken: string;
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseToken> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Format token Firebase tidak valid.');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(decodeBase64Url(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(decodeBase64Url(payloadB64).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Header token tidak didukung.');
  }

  const certs = await getGoogleCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw new Error('Kunci verifikasi token tidak ditemukan.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  const isValidSig = verifier.verify(cert, decodeBase64Url(sigB64));
  if (!isValidSig) {
    throw new Error('Tanda tangan token Firebase tidak sah.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== firebaseCfg.projectId) {
    throw new Error('Audience token tidak cocok dengan proyek.');
  }
  if (payload.iss !== `https://securetoken.google.com/${firebaseCfg.projectId}`) {
    throw new Error('Issuer token tidak sah.');
  }
  if (!payload.sub || !payload.exp || payload.exp <= nowSec) {
    throw new Error('Token Firebase telah kedaluwarsa.');
  }
  if (!payload.email_verified || !payload.email) {
    throw new Error('Email Google harus terverifikasi.');
  }

  return {
    uid: payload.sub,
    email: payload.email.toLowerCase(),
    email_verified: Boolean(payload.email_verified),
    idToken,
  };
}

type FirestoreField =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null };

function parseFirestoreFields(fields?: Record<string, FirestoreField>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields) return out;
  for (const [k, v] of Object.entries(fields)) {
    if ('stringValue' in v) out[k] = v.stringValue;
    else if ('integerValue' in v) out[k] = Number(v.integerValue);
    else if ('doubleValue' in v) out[k] = Number(v.doubleValue);
    else if ('booleanValue' in v) out[k] = v.booleanValue;
    else if ('nullValue' in v) out[k] = null;
  }
  return out;
}

async function fetchFirestoreDocWithToken(
  docPath: string,
  idToken?: string
): Promise<{ status: number; data: Record<string, unknown> | null }> {
  const url = `https://firestore.googleapis.com/v1/projects/${firebaseCfg.projectId}/databases/${firebaseCfg.firestoreDatabaseId}/documents/${docPath}`;
  const headers: Record<string, string> = {};
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }
  const resp = await fetch(url, { headers });
  if (!resp.ok) {
    return { status: resp.status, data: null };
  }
  const json = (await resp.json()) as { fields?: Record<string, FirestoreField> };
  return { status: 200, data: parseFirestoreFields(json.fields) };
}

interface FirebaseAuthRequest extends Request {
  fbUser?: VerifiedFirebaseToken;
}

async function requireFirebaseAuth(
  req: FirebaseAuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Sesi Firebase tidak ditemukan. Silakan masuk kembali.' });
    return;
  }
  try {
    req.fbUser = await verifyFirebaseIdToken(token);
    next();
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Autentikasi Firebase tidak valid.',
    });
  }
}

export const mediaRouter = Router();

const ALLOWED_IMAGE_MIMES: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const baseMime = (file.mimetype || '').split(';')[0].trim().toLowerCase();
    if (ALLOWED_IMAGE_MIMES[baseMime]) {
      cb(null, true);
    } else {
      cb(new Error('Format gambar tidak didukung. Gunakan PNG, JPG, WEBP, atau GIF.'));
    }
  },
});

mediaRouter.post(
  '/upload-image',
  requireFirebaseAuth,
  uploadImage.single('image'),
  async (req: FirebaseAuthRequest, res) => {
    const fbUser = req.fbUser!;
    let isAdmin = fbUser.email === 'wahidhida17@gmail.com' && fbUser.email_verified;

    if (!isAdmin) {
      const userDoc = await fetchFirestoreDocWithToken(`users/${fbUser.uid}`, fbUser.idToken);
      isAdmin =
        userDoc.status === 200 &&
        userDoc.data?.aktif === true &&
        userDoc.data?.role === 'ADMIN';
    }

    if (!isAdmin) {
      res.status(403).json({ error: 'Hanya Administrator yang dapat mengunggah gambar pengaturan.' });
      return;
    }

    if (!req.file) {
      res.status(400).json({ error: 'Tidak ada file gambar yang diunggah.' });
      return;
    }

    const baseMime = (req.file.mimetype || '').split(';')[0].trim().toLowerCase();
    const ext = ALLOWED_IMAGE_MIMES[baseMime] || '.png';
    const fileName = `img_${Date.now()}_${crypto.randomUUID()}${ext}`;
    const targetPath = path.resolve(IMAGES_DIR, fileName);
    if (!targetPath.startsWith(IMAGES_DIR + path.sep)) {
      res.status(400).json({ error: 'Nama berkas tidak valid.' });
      return;
    }
    fs.writeFileSync(targetPath, req.file.buffer);
    res.json({ url: `/api/public/images/${fileName}` });
  }
);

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

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/aac',
  'audio/x-m4a',
  'audio/m4a',
  'video/webm',
]);

const uploadAudio = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

mediaRouter.post(
  '/audio/upload/:laporanId',
  async (req: FirebaseAuthRequest, _res, next) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (token) {
      try {
        req.fbUser = await verifyFirebaseIdToken(token);
      } catch {
        // ignore
      }
    }
    next();
  },
  uploadAudio.single('audio'),
  async (req: FirebaseAuthRequest, res) => {
    const fbUser = req.fbUser;
    const laporanId = String(req.params.laporanId ?? '');
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(laporanId)) {
      res.status(400).json({ error: 'ID laporan tidak valid.' });
      return;
    }

    const laporanRes = await fetchFirestoreDocWithToken(`laporan_rumah/${laporanId}`, fbUser?.idToken);
    if (laporanRes.status === 404 || !laporanRes.data) {
      res.status(404).json({ error: 'Laporan hafalan rumah tidak ditemukan.' });
      return;
    }

    if (fbUser) {
      const userRes = await fetchFirestoreDocWithToken(`users/${fbUser.uid}`, fbUser.idToken);
      const isAdmin =
        fbUser.email === 'wahidhida17@gmail.com' ||
        (userRes.status === 200 && userRes.data?.role === 'ADMIN' && userRes.data?.aktif === true);
      const isOwnerStudent =
        userRes.status === 200 &&
        userRes.data?.role === 'SISWA' &&
        userRes.data?.aktif === true &&
        userRes.data?.siswa_id === laporanRes.data.siswa_id;

      if (!isAdmin && !isOwnerStudent) {
        res.status(403).json({ error: 'Hanya siswa pemilik laporan atau Admin yang dapat mengunggah audio.' });
        return;
      }
    }

    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'File rekaman audio tidak ditemukan.' });
      return;
    }

    const baseMime = file.mimetype.split(';')[0].trim().toLowerCase();
    if (!ALLOWED_AUDIO_MIMES.has(baseMime)) {
      res.status(400).json({
        error: `Format audio tidak didukung (${baseMime}). Gunakan WebM, OGG, MP4/M4A, MP3, atau WAV.`,
      });
      return;
    }

    // Read max_audio_mb setting from Firestore
    let maxMb = 10;
    const cfgRes = await fetchFirestoreDocWithToken('pengaturan/app_config', fbUser?.idToken);
    if (cfgRes.status === 200 && cfgRes.data?.max_audio_mb) {
      maxMb = Math.min(Math.max(Number(cfgRes.data.max_audio_mb) || 10, 1), 25);
    }
    const maxBytes = maxMb * 1024 * 1024;
    if (file.size > maxBytes || file.size < 100) {
      res.status(400).json({
        error: `Ukuran audio harus antara 100 byte hingga ${maxMb} MB.`,
      });
      return;
    }

    const extMap: Record<string, string> = {
      'audio/webm': '.webm',
      'video/webm': '.webm',
      'audio/ogg': '.ogg',
      'audio/mp4': '.m4a',
      'audio/x-m4a': '.m4a',
      'audio/m4a': '.m4a',
      'audio/mpeg': '.mp3',
      'audio/mp3': '.mp3',
      'audio/wav': '.wav',
      'audio/wave': '.wav',
      'audio/x-wav': '.wav',
      'audio/aac': '.aac',
    };
    const ext = extMap[baseMime] || '.webm';
    const safeFileName = `aud_${crypto.randomUUID()}${ext}`;
    const targetPath = path.resolve(AUDIO_DIR, safeFileName);
    if (!targetPath.startsWith(AUDIO_DIR + path.sep)) {
      res.status(400).json({ error: 'Path penyimpanan tidak valid.' });
      return;
    }

    // Delete old file if re-recording
    const oldAudioId = typeof laporanRes.data.audio_id === 'string' ? laporanRes.data.audio_id : '';
    if (oldAudioId && /^[a-zA-Z0-9_.-]+$/.test(oldAudioId)) {
      const oldPath = path.resolve(AUDIO_DIR, oldAudioId);
      if (oldPath.startsWith(AUDIO_DIR + path.sep) && fs.existsSync(oldPath)) {
        fs.unlinkSync(oldPath);
      }
    }

    fs.writeFileSync(targetPath, file.buffer);
    const durasiDetik = Math.max(0, Number(req.body?.durasi_detik) || 0);

    res.status(201).json({
      audio_id: safeFileName,
      mime_type: baseMime,
      file_size: file.size,
      durasi_detik: durasiDetik,
    });
  }
);

mediaRouter.get('/audio/:audioId', requireFirebaseAuth, async (req: FirebaseAuthRequest, res) => {
  const fbUser = req.fbUser!;
  const audioId = String(req.params.audioId ?? '');
  const laporanId = String(req.query.laporanId ?? '');

  if (!/^[a-zA-Z0-9_.-]{4,160}$/.test(audioId) || !/^[a-zA-Z0-9_-]{1,128}$/.test(laporanId)) {
    res.status(400).json({ error: 'Parameter audio atau laporan tidak valid.' });
    return;
  }

  // Firestore rules enforce access to laporan_rumah/{laporanId} (Admin, assigned Guru, or owner Siswa)
  const laporanRes = await fetchFirestoreDocWithToken(`laporan_rumah/${laporanId}`, fbUser.idToken);
  if (laporanRes.status !== 200 || !laporanRes.data) {
    res.status(403).json({ error: 'Anda tidak memiliki izin mendengarkan rekaman ini.' });
    return;
  }
  if (laporanRes.data.audio_id !== audioId) {
    res.status(404).json({ error: 'Rekaman audio tidak cocok dengan laporan.' });
    return;
  }

  const filePath = path.resolve(AUDIO_DIR, audioId);
  if (!filePath.startsWith(AUDIO_DIR + path.sep) || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Berkas audio tidak ditemukan di server.' });
    return;
  }

  const mime = typeof laporanRes.data.audio_mime === 'string' ? laporanRes.data.audio_mime : 'audio/webm';
  res.setHeader('Content-Type', mime);
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(filePath);
});

mediaRouter.delete('/audio/:audioId', requireFirebaseAuth, async (req: FirebaseAuthRequest, res) => {
  const fbUser = req.fbUser!;
  const audioId = String(req.params.audioId ?? '');
  const laporanId = String(req.query.laporanId ?? '');

  if (!/^[a-zA-Z0-9_.-]{4,160}$/.test(audioId) || !/^[a-zA-Z0-9_-]{1,128}$/.test(laporanId)) {
    res.status(400).json({ error: 'Parameter tidak valid.' });
    return;
  }

  const laporanRes = await fetchFirestoreDocWithToken(`laporan_rumah/${laporanId}`, fbUser.idToken);
  if (laporanRes.status !== 200 || !laporanRes.data || laporanRes.data.audio_id !== audioId) {
    res.status(403).json({ error: 'Akses ditolak.' });
    return;
  }

  const userRes = await fetchFirestoreDocWithToken(`users/${fbUser.uid}`, fbUser.idToken);
  const isAdmin =
    fbUser.email === 'wahidhida17@gmail.com' ||
    (userRes.status === 200 && userRes.data?.role === 'ADMIN' && userRes.data?.aktif === true);
  const isOwnerStudent =
    userRes.status === 200 &&
    userRes.data?.role === 'SISWA' &&
    userRes.data?.aktif === true &&
    userRes.data?.siswa_id === laporanRes.data.siswa_id;

  if (!isAdmin && !isOwnerStudent) {
    res.status(403).json({ error: 'Guru tidak dapat menghapus rekaman siswa.' });
    return;
  }

  const filePath = path.resolve(AUDIO_DIR, audioId);
  if (filePath.startsWith(AUDIO_DIR + path.sep) && fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
  res.json({ ok: true });
});
