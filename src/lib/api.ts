import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../firebase';

const MAX_FIRESTORE_CHUNK_CHARS = 450_000;
const MAX_FIRESTORE_AUDIO_BYTES = 5 * 1024 * 1024;

async function getBearerHeaders(): Promise<Headers> {
  const headers = new Headers();
  const token = await auth.currentUser?.getIdToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  return headers;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca data rekaman suara.'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binStr = atob(base64);
  const len = binStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'audio/webm' });
}

async function saveAudioToFirestoreFallback(
  laporanId: string,
  audioBlob: Blob,
  durasiDetik: number,
  audioMime: string
): Promise<{ audio_id: string; mime_type: string; file_size: number; durasi_detik: number }> {
  if (audioBlob.size > MAX_FIRESTORE_AUDIO_BYTES) {
    throw new Error(
      'Ukuran rekaman suara melebihi batas 5 MB. Silakan rekam lebih singkat atau pilih efek "Asli".'
    );
  }
  const safeMime = (audioMime || audioBlob.type || 'audio/webm').split(';')[0].trim();
  const b64 = await blobToBase64(audioBlob);
  const safeDurasi = Math.max(0, Math.round(Number(durasiDetik) || 0));

  if (b64.length <= MAX_FIRESTORE_CHUNK_CHARS) {
    await setDoc(doc(db, 'audio_rekaman', laporanId), {
      laporan_id: laporanId,
      mime_type: safeMime,
      file_size: audioBlob.size,
      durasi_detik: safeDurasi,
      chunk_count: 0,
      data_b64: b64,
      createdAt: serverTimestamp(),
    });
  } else {
    const chunks: string[] = [];
    for (let i = 0; i < b64.length; i += MAX_FIRESTORE_CHUNK_CHARS) {
      chunks.push(b64.slice(i, i + MAX_FIRESTORE_CHUNK_CHARS));
    }
    const batch = writeBatch(db);
    batch.set(doc(db, 'audio_rekaman', laporanId), {
      laporan_id: laporanId,
      mime_type: safeMime,
      file_size: audioBlob.size,
      durasi_detik: safeDurasi,
      chunk_count: chunks.length,
      data_b64: '',
      createdAt: serverTimestamp(),
    });
    chunks.forEach((chunkData, idx) => {
      batch.set(doc(db, 'audio_rekaman', laporanId, 'chunks', `chunk_${idx}`), {
        index: idx,
        data_b64: chunkData,
      });
    });
    await batch.commit();
  }

  return {
    audio_id: `fs_audio_${laporanId}`,
    mime_type: safeMime,
    file_size: audioBlob.size,
    durasi_detik: safeDurasi,
  };
}

async function loadAudioFromFirestoreFallback(laporanId: string): Promise<string> {
  const snap = await getDoc(doc(db, 'audio_rekaman', laporanId));
  if (!snap.exists()) {
    throw new Error('Berkas rekaman suara tidak ditemukan.');
  }
  const d = snap.data();
  const mime = typeof d.mime_type === 'string' ? d.mime_type : 'audio/webm';
  const chunkCount = Number(d.chunk_count || 0);
  let b64 = typeof d.data_b64 === 'string' ? d.data_b64 : '';

  if (chunkCount > 0) {
    const parts: string[] = [];
    for (let i = 0; i < chunkCount; i++) {
      const cSnap = await getDoc(doc(db, 'audio_rekaman', laporanId, 'chunks', `chunk_${i}`));
      if (!cSnap.exists()) {
        throw new Error('Potongan rekaman suara tidak lengkap.');
      }
      parts.push(String(cSnap.data().data_b64 || ''));
    }
    b64 = parts.join('');
  }

  if (!b64) {
    throw new Error('Data rekaman suara kosong.');
  }
  const blob = base64ToBlob(b64, mime);
  return URL.createObjectURL(blob);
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

  try {
    const response = await fetch(`/api/audio/upload/${encodeURIComponent(laporanId)}`, {
      method: 'POST',
      headers,
      body: fd,
    });

    const contentType = response.headers.get('content-type') || '';
    if (response.ok && contentType.includes('application/json')) {
      const payload = (await response.json().catch(() => ({}))) as {
        audio_id?: string;
        mime_type?: string;
        file_size?: number;
        durasi_detik?: number;
      };
      if (payload.audio_id) {
        return {
          audio_id: payload.audio_id,
          mime_type: payload.mime_type || audioMime || 'audio/webm',
          file_size: payload.file_size || audioBlob.size,
          durasi_detik: payload.durasi_detik ?? durasiDetik,
        };
      }
    }

    // If endpoint returns 404/405/non-JSON (e.g., Vercel static deployment) or explicit client validation didn't block it, fall back to Firestore storage
    if (response.status === 400 && contentType.includes('application/json')) {
      const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
      if (errPayload.error) {
        throw new Error(errPayload.error);
      }
    }
  } catch (err) {
    // Only rethrow explicit server validation errors; network/404 errors fall back to Firestore
    if (err instanceof Error && err.message.startsWith('Ukuran audio')) {
      throw err;
    }
  }

  return saveAudioToFirestoreFallback(laporanId, audioBlob, durasiDetik, audioMime);
}

export async function fetchPrivateAudioBlobUrl(audioId: string, laporanId: string): Promise<string> {
  if (audioId.startsWith('fs_audio_')) {
    return loadAudioFromFirestoreFallback(laporanId);
  }

  const headers = await getBearerHeaders();
  const response = await fetch(
    `/api/audio/${encodeURIComponent(audioId)}?laporanId=${encodeURIComponent(laporanId)}`,
    { headers }
  );
  if (!response.ok) {
    // Try Firestore fallback just in case
    try {
      return await loadAudioFromFirestoreFallback(laporanId);
    } catch {
      let message = 'Gagal memuat rekaman suara.';
      try {
        const errData = (await response.json()) as { error?: string };
        if (errData.error) message = errData.error;
      } catch {
        // ignore non-json error body
      }
      throw new Error(message);
    }
  }
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

export async function deletePrivateAudioFile(audioId: string, laporanId: string): Promise<void> {
  if (audioId.startsWith('fs_audio_')) {
    try {
      const snap = await getDoc(doc(db, 'audio_rekaman', laporanId));
      if (snap.exists()) {
        const chunkCount = Number(snap.data().chunk_count || 0);
        const batch = writeBatch(db);
        for (let i = 0; i < chunkCount; i++) {
          batch.delete(doc(db, 'audio_rekaman', laporanId, 'chunks', `chunk_${i}`));
        }
        batch.delete(doc(db, 'audio_rekaman', laporanId));
        await batch.commit();
      }
    } catch {
      await deleteDoc(doc(db, 'audio_rekaman', laporanId)).catch(() => {});
    }
    return;
  }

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
