import {
  SUPABASE_ANON_KEY,
  SUPABASE_AUDIO_BUCKET,
  SUPABASE_TIMEOUT_MS,
  SUPABASE_URL,
  SupabaseHttpError,
  sbDelete,
  sbSelectOne,
  sbUpsert,
  supabaseFetchWithTimeout,
} from './supabase';

const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

export type UploadStage = 'SUPABASE' | 'SUPABASE_METADATA' | 'SUPABASE_LAPORAN';

export class AudioUploadStageError extends Error {
  stage: UploadStage;
  httpStatus?: number;
  constructor(stage: UploadStage, message: string, httpStatus?: number) {
    super(message);
    this.name = 'AudioUploadStageError';
    this.stage = stage;
    this.httpStatus = httpStatus;
  }
}

export interface UploadedAudioMetadata {
  audio_id: string;
  audio_url: string;
  mime_type: string;
  file_size: number;
  durasi_detik: number;
}

function getAudioExtensionFromMime(mimeType: string): string {
  const m = mimeType.toLowerCase();
  if (m.includes('wav')) return 'wav';
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('mp4') || m.includes('m4a')) return 'm4a';
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';
  return 'webm';
}

function sanitizeFileSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'laporan';
}

function getSupabaseObjectUrl(fileName: string): string {
  return `${SUPABASE_URL}/storage/v1/object/${SUPABASE_AUDIO_BUCKET}/${fileName}`;
}

export function getSupabasePublicAudioUrl(fileName: string): string {
  return `${SUPABASE_URL}/storage/v1/object/public/${SUPABASE_AUDIO_BUCKET}/${fileName}`;
}

export interface BrandingImageOptions {
  maxDimension?: number;
  maxChars?: number;
  preferOpaque?: boolean;
}

async function compressImageToDataUrl(
  file: File,
  options: BrandingImageOptions = {}
): Promise<string> {
  const maxDimStart = options.maxDimension ?? 420;
  const maxChars = options.maxChars ?? 150_000;
  const preferOpaque = Boolean(options.preferOpaque);

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Berkas gambar tidak dapat dibaca.'));
      el.src = objectUrl;
    });

    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) {
      throw new Error('Dimensi gambar tidak valid.');
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung pemrosesan gambar.');
    }

    const dimCandidates = [maxDimStart, Math.round(maxDimStart * 0.75), 260, 180];
    const qualityCandidates = [0.86, 0.72, 0.56];

    for (const maxDim of dimCandidates) {
      const scale = Math.min(1, maxDim / Math.max(natW, natH));
      const targetW = Math.max(1, Math.round(natW * scale));
      const targetH = Math.max(1, Math.round(natH * scale));
      canvas.width = targetW;
      canvas.height = targetH;

      ctx.clearRect(0, 0, targetW, targetH);
      if (preferOpaque) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);

      for (const q of qualityCandidates) {
        const mime = preferOpaque ? 'image/jpeg' : 'image/webp';
        let dataUrl = canvas.toDataURL(mime, q);
        if (!preferOpaque && !dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/png');
        }
        if (dataUrl.length <= maxChars) {
          return dataUrl;
        }
      }
    }

    const finalScale = Math.min(1, 160 / Math.max(natW, natH));
    canvas.width = Math.max(1, Math.round(natW * finalScale));
    canvas.height = Math.max(1, Math.round(natH * finalScale));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (preferOpaque) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.6);
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function uploadBrandingImage(
  file: File,
  options?: BrandingImageOptions
): Promise<{ url: string }> {
  const dataUrl = await compressImageToDataUrl(file, options);
  return { url: dataUrl };
}

export async function uploadPrivateAudio(
  laporanId: string,
  audioBlob: Blob,
  durasiDetik: number,
  audioMime: string,
  onProgress?: (statusText: string) => void
): Promise<UploadedAudioMetadata> {
  if (audioBlob.size > MAX_AUDIO_BYTES) {
    throw new Error('Ukuran rekaman suara melebihi batas 25 MB. Silakan rekam lebih singkat.');
  }
  if (audioBlob.size < 100) {
    throw new Error('Data rekaman suara kosong atau terlalu pendek.');
  }

  const rawMime = (audioMime || audioBlob.type || 'audio/webm').split(';')[0].trim().toLowerCase();
  const safeMime = rawMime || 'audio/webm';
  const ext = getAudioExtensionFromMime(safeMime);
  const safeDurasi = Math.max(0, Math.round(Number(durasiDetik) || 0));
  const uniqueSuffix = Math.random().toString(36).slice(2, 8);
  const fileName = `${sanitizeFileSegment(laporanId)}_${Date.now()}_${uniqueSuffix}.${ext}`;
  const uploadUrl = getSupabaseObjectUrl(fileName);
  const publicUrl = getSupabasePublicAudioUrl(fileName);

  onProgress?.('Mengunggah rekaman ke Supabase Storage...');
  console.log('[Upload Supabase Storage] Mulai upload:', {
    uploadUrl,
    contentType: safeMime,
    sizeBytes: audioBlob.size,
    timeoutMs: SUPABASE_TIMEOUT_MS,
  });

  try {
    const response = await supabaseFetchWithTimeout(
      uploadUrl,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          apikey: SUPABASE_ANON_KEY,
          'Content-Type': safeMime,
        },
        body: audioBlob,
      },
      {
        timeoutMs: SUPABASE_TIMEOUT_MS,
        label: `upload audio ke bucket ${SUPABASE_AUDIO_BUCKET}`,
        operation: 'STORAGE_UPLOAD',
      }
    );

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      let detail = errText;
      try {
        const parsed = JSON.parse(errText) as {
          message?: string;
          error?: string;
          statusCode?: string | number;
        };
        detail = parsed.message || parsed.error || errText;
      } catch {
        // plain text error body
      }
      console.log('[Upload Supabase Storage] HTTP error:', {
        status: response.status,
        statusText: response.statusText,
        detail,
        uploadUrl,
      });
      throw new AudioUploadStageError(
        'SUPABASE',
        `Gagal Upload Supabase Storage (HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''})${detail ? `: ${detail}` : ''}`,
        response.status
      );
    }

    console.log('[Upload Supabase Storage] Berhasil:', { publicUrl, status: response.status });
  } catch (err) {
    if (err instanceof AudioUploadStageError) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    throw new AudioUploadStageError('SUPABASE', `Gagal Upload Supabase Storage: ${msg}`);
  }

  onProgress?.('Menyimpan metadata rekaman ke tabel Supabase...');
  console.log('[Simpan Supabase audio_rekaman] Mulai:', { laporanId, fileName, publicUrl });
  try {
    await sbUpsert('audio_rekaman', {
      id: laporanId,
      laporan_id: laporanId,
      file_name: fileName,
      bucket: SUPABASE_AUDIO_BUCKET,
      audio_url: publicUrl,
      mime_type: safeMime,
      file_size: audioBlob.size,
      durasi_detik: safeDurasi,
      storage_provider: 'supabase',
      created_at: new Date().toISOString(),
    });
    console.log('[Simpan Supabase audio_rekaman] Berhasil:', { laporanId });
  } catch (dbErr) {
    const rawMsg = dbErr instanceof Error ? dbErr.message : String(dbErr);
    const httpStatus = dbErr instanceof SupabaseHttpError ? dbErr.status : undefined;
    console.log('[Simpan Supabase audio_rekaman] Gagal:', dbErr);
    throw new AudioUploadStageError(
      'SUPABASE_METADATA',
      `Gagal Simpan Database Supabase (audio_rekaman): ${rawMsg}. (File audio sudah berhasil masuk ke Supabase Storage.)`,
      httpStatus
    );
  }

  return {
    audio_id: fileName,
    audio_url: publicUrl,
    mime_type: safeMime,
    file_size: audioBlob.size,
    durasi_detik: safeDurasi,
  };
}

export async function resolveAudioUrl(
  audioId: string | null | undefined,
  laporanId: string,
  directAudioUrl?: string | null
): Promise<string> {
  if (directAudioUrl && /^https?:\/\//i.test(directAudioUrl)) {
    return directAudioUrl;
  }

  try {
    const row = await sbSelectOne<{ audio_url?: string | null; file_name?: string | null }>(
      'audio_rekaman',
      `select=audio_url,file_name&laporan_id=eq.${encodeURIComponent(laporanId)}`
    );
    if (row) {
      if (typeof row.audio_url === 'string' && /^https?:\/\//i.test(row.audio_url)) {
        return row.audio_url;
      }
      if (typeof row.file_name === 'string' && row.file_name.trim()) {
        return getSupabasePublicAudioUrl(row.file_name.trim());
      }
    }
  } catch {
    // fall through to audioId reconstruction
  }

  if (audioId && !audioId.startsWith('fs_audio_') && !audioId.startsWith('aud_')) {
    return getSupabasePublicAudioUrl(audioId);
  }

  throw new Error(
    'URL rekaman suara tidak ditemukan. Kemungkinan rekaman berasal dari format penyimpanan lama.'
  );
}

export async function fetchPrivateAudioBlobUrl(
  audioId: string,
  laporanId: string,
  directAudioUrl?: string | null
): Promise<string> {
  return resolveAudioUrl(audioId, laporanId, directAudioUrl);
}

export async function deletePrivateAudioFile(
  audioId: string,
  laporanId: string
): Promise<void> {
  let fileName = '';
  try {
    const row = await sbSelectOne<{ file_name?: string | null }>(
      'audio_rekaman',
      `select=file_name&laporan_id=eq.${encodeURIComponent(laporanId)}`
    );
    if (row && typeof row.file_name === 'string' && row.file_name.trim()) {
      fileName = row.file_name.trim();
    }
  } catch {
    // ignore metadata read errors
  }

  if (!fileName && audioId && !audioId.startsWith('fs_audio_') && !audioId.startsWith('aud_')) {
    fileName = audioId;
  }

  if (fileName && /^[a-zA-Z0-9_.-]+$/.test(fileName)) {
    await supabaseFetchWithTimeout(
      getSupabaseObjectUrl(fileName),
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          apikey: SUPABASE_ANON_KEY,
        },
      },
      { timeoutMs: SUPABASE_TIMEOUT_MS, label: 'hapus audio Supabase Storage' }
    ).catch(() => {});
  }

  await sbDelete('audio_rekaman', `laporan_id=eq.${encodeURIComponent(laporanId)}`).catch(() => {});
}

export function formatAppError(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  if (err instanceof SupabaseHttpError) {
    return err.message;
  }
  const msg = err.message || fallback;
  if (msg.toLowerCase().includes('failed to fetch')) {
    return 'Tidak dapat terhubung ke server Supabase. Periksa koneksi internet dan pastikan VITE_SUPABASE_URL benar.';
  }
  return msg;
}
