import { auth } from '../firebase';

async function getBearerHeaders(): Promise<Headers> {
  const headers = new Headers();
  const token = await auth.currentUser?.getIdToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  return headers;
}

export async function uploadBrandingImage(file: File): Promise<{ url: string }> {
  const headers = await getBearerHeaders();
  const fd = new FormData();
  fd.append('image', file);

  const response = await fetch('/api/upload-image', {
    method: 'POST',
    headers,
    body: fd,
  });

  const payload = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!response.ok || !payload.url) {
    throw new Error(payload.error || `Gagal mengunggah gambar (${response.status}).`);
  }
  return { url: payload.url };
}

export async function uploadPrivateAudio(
  laporanId: string,
  audioBlob: Blob,
  durasiDetik: number,
  audioMime: string
): Promise<{ audio_id: string; mime_type: string; file_size: number; durasi_detik: number }> {
  const headers = await getBearerHeaders();
  const fd = new FormData();
  const ext = audioMime.includes('wav')
    ? 'wav'
    : audioMime.includes('ogg')
    ? 'ogg'
    : audioMime.includes('mp4')
    ? 'm4a'
    : 'webm';
  fd.append('audio', audioBlob, `rekaman_hafalan.${ext}`);
  fd.append('durasi_detik', String(durasiDetik));

  const response = await fetch(`/api/audio/upload/${encodeURIComponent(laporanId)}`, {
    method: 'POST',
    headers,
    body: fd,
  });

  const payload = (await response.json().catch(() => ({}))) as {
    audio_id?: string;
    mime_type?: string;
    file_size?: number;
    durasi_detik?: number;
    error?: string;
  };
  if (!response.ok || !payload.audio_id) {
    throw new Error(payload.error || 'Gagal mengunggah rekaman suara.');
  }
  return {
    audio_id: payload.audio_id,
    mime_type: payload.mime_type || audioMime || 'audio/webm',
    file_size: payload.file_size || audioBlob.size,
    durasi_detik: payload.durasi_detik ?? durasiDetik,
  };
}

export async function fetchPrivateAudioBlobUrl(audioId: string, laporanId: string): Promise<string> {
  const headers = await getBearerHeaders();
  const response = await fetch(
    `/api/audio/${encodeURIComponent(audioId)}?laporanId=${encodeURIComponent(laporanId)}`,
    { headers }
  );
  if (!response.ok) {
    let message = 'Gagal memuat rekaman suara.';
    try {
      const errData = (await response.json()) as { error?: string };
      if (errData.error) message = errData.error;
    } catch {
      // ignore non-json error body
    }
    throw new Error(message);
  }
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

export async function deletePrivateAudioFile(audioId: string, laporanId: string): Promise<void> {
  const headers = await getBearerHeaders();
  await fetch(
    `/api/audio/${encodeURIComponent(audioId)}?laporanId=${encodeURIComponent(laporanId)}`,
    { method: 'DELETE', headers }
  ).catch(() => {});
}

export function formatAppError(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  try {
    const parsed = JSON.parse(err.message) as {
      error?: string;
      operationType?: string;
      path?: string | null;
    };
    if (parsed && typeof parsed.error === 'string') {
      if (parsed.error.toLowerCase().includes('offline')) {
        return 'Koneksi ke server Firestore terputus atau masih menunggu jaringan. Pastikan internet aktif lalu muat ulang halaman.';
      }
      if (parsed.error.toLowerCase().includes('permission') || parsed.error.includes('Missing or insufficient')) {
        return `Akses Firestore ditolak (${parsed.operationType || 'operasi'} pada ${parsed.path || 'dokumen'}). Pastikan akun Anda aktif dan memiliki izin yang sesuai.`;
      }
      return parsed.error;
    }
  } catch {
    // Plain error message
  }
  return err.message || fallback;
}

