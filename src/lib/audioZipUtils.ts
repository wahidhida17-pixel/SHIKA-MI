import JSZip from 'jszip';
import type { LaporanRumahItem } from '../types';
import { resolveAudioUrl } from './api';

const AUDIO_DOWNLOAD_TIMEOUT_MS = 20_000;
const DOWNLOAD_CONCURRENCY = 3;

export interface AudioClassGroup {
  key: string;
  label: string; // e.g. "1A" or "Tanpa Kelas"
  displayName: string; // e.g. "Kelas 1A" or "Tanpa Kelas"
  items: LaporanRumahItem[];
  totalSizeBytes: number;
  knownSizeCount: number;
  totalDurationSec: number;
}

export interface AudioZipProgress {
  done: number;
  total: number;
  succeeded: number;
  failed: number;
  currentLabel: string;
}

export interface AudioZipFailedItem {
  namaSiswa: string;
  kelas: string;
  judul: string;
  tanggal: string;
  reason: string;
}

export interface AudioZipResult {
  fileName: string;
  totalCount: number;
  downloadedCount: number;
  failedCount: number;
  failedItems: AudioZipFailedItem[];
  totalBytes: number;
}

export function hasLaporanAudio(item: LaporanRumahItem): boolean {
  return Boolean(
    (typeof item.audio_id === 'string' && item.audio_id.trim()) ||
      (typeof item.audio_url === 'string' && item.audio_url.trim())
  );
}

export function normalizeKelasGroupKey(val?: string | null): string {
  const cleaned = (val || '')
    .trim()
    .toLowerCase()
    .replace(/^kelas\s*/i, '')
    .replace(/[^a-z0-9]/g, '');
  return cleaned || '__tanpa_kelas__';
}

export function cleanKelasLabel(val?: string | null): string {
  const trimmed = (val || '').trim().replace(/^kelas\s+/i, '').trim();
  return trimmed || 'Tanpa Kelas';
}

export function formatKelasDisplayName(label: string): string {
  if (!label || label === 'Tanpa Kelas') return 'Tanpa Kelas';
  return /^kelas\s+/i.test(label) ? label : `Kelas ${label}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb < 10 ? 2 : 1)} MB`;
}

export function sanitizeZipSegment(raw?: string | null, maxLen = 40): string {
  const normalized = (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return normalized.slice(0, maxLen) || 'data';
}

function getExtFromMime(mime?: string | null): string | null {
  if (!mime) return null;
  const m = mime.toLowerCase();
  if (m.includes('wav')) return 'wav';
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) return 'm4a';
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';
  if (m.includes('webm')) return 'webm';
  return null;
}

function getExtFromUrl(url?: string | null): string | null {
  if (!url) return null;
  const withoutQuery = url.split('?')[0].split('#')[0];
  const match = withoutQuery.match(/\.(webm|m4a|mp4|mp3|ogg|wav|aac)$/i);
  if (!match) return null;
  const ext = match[1].toLowerCase();
  if (ext === 'mp4' || ext === 'aac') return 'm4a';
  return ext;
}

export function resolveAudioFileExtension(
  audioMime?: string | null,
  url?: string | null,
  blobType?: string | null
): string {
  return (
    getExtFromMime(audioMime) ||
    getExtFromUrl(url) ||
    getExtFromMime(blobType) ||
    'webm'
  );
}

export function groupAudioReportsByClass(laporans: LaporanRumahItem[]): AudioClassGroup[] {
  const map = new Map<string, AudioClassGroup>();

  for (const item of laporans) {
    if (!hasLaporanAudio(item)) continue;
    const key = normalizeKelasGroupKey(item.nama_kelas);
    const label = cleanKelasLabel(item.nama_kelas);
    const existing = map.get(key);
    const size = Number(item.audio_size) || 0;
    const dur = Number(item.audio_durasi) || 0;

    if (existing) {
      existing.items.push(item);
      if (size > 0) {
        existing.totalSizeBytes += size;
        existing.knownSizeCount += 1;
      }
      if (dur > 0) existing.totalDurationSec += dur;
    } else {
      map.set(key, {
        key,
        label,
        displayName: formatKelasDisplayName(label),
        items: [item],
        totalSizeBytes: size > 0 ? size : 0,
        knownSizeCount: size > 0 ? 1 : 0,
        totalDurationSec: dur > 0 ? dur : 0,
      });
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (a.key === '__tanpa_kelas__') return 1;
    if (b.key === '__tanpa_kelas__') return -1;
    return a.label.localeCompare(b.label, 'id', { numeric: true, sensitivity: 'base' });
  });
}

function buildUniqueEntryPath(
  folder: string | null,
  baseName: string,
  ext: string,
  usedPaths: Set<string>
): string {
  const prefix = folder ? `${folder}/` : '';
  let candidate = `${prefix}${baseName}.${ext}`;
  let counter = 2;
  while (usedPaths.has(candidate.toLowerCase())) {
    candidate = `${prefix}${baseName}_${counter}.${ext}`;
    counter += 1;
  }
  usedPaths.add(candidate.toLowerCase());
  return candidate;
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 5000);
}

async function fetchAudioBlobWithTimeout(url: string): Promise<Blob> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), AUDIO_DOWNLOAD_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''}`);
    }
    const blob = await res.blob();
    if (blob.size === 0) {
      throw new Error('File rekaman kosong (0 byte).');
    }
    return blob;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Waktu unduh habis (timeout 20 detik).');
    }
    throw err;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export interface DownloadClassAudioZipOptions {
  laporans: LaporanRumahItem[];
  zipFileName: string;
  groupIntoFolders?: boolean;
  onProgress?: (progress: AudioZipProgress) => void;
}

export async function downloadClassAudioZip({
  laporans,
  zipFileName,
  groupIntoFolders = false,
  onProgress,
}: DownloadClassAudioZipOptions): Promise<AudioZipResult> {
  const targets = laporans.filter(hasLaporanAudio);
  if (targets.length === 0) {
    throw new Error('Tidak ada rekaman suara untuk diunduh pada filter ini.');
  }

  const zip = new JSZip();
  const usedPaths = new Set<string>();
  const failedItems: AudioZipFailedItem[] = [];
  let done = 0;
  let succeeded = 0;
  let totalBytes = 0;

  // Pre-sort cleanly by class, student name, then date
  const sorted = [...targets].sort((a, b) => {
    const kCmp = cleanKelasLabel(a.nama_kelas).localeCompare(
      cleanKelasLabel(b.nama_kelas),
      'id',
      { numeric: true, sensitivity: 'base' }
    );
    if (kCmp !== 0) return kCmp;
    const sCmp = (a.nama_siswa || '').localeCompare(b.nama_siswa || '', 'id', {
      sensitivity: 'base',
    });
    if (sCmp !== 0) return sCmp;
    return (b.tanggal || '').localeCompare(a.tanggal || '');
  });

  onProgress?.({
    done: 0,
    total: sorted.length,
    succeeded: 0,
    failed: 0,
    currentLabel: 'Menyiapkan daftar rekaman...',
  });

  let nextIndex = 0;

  const worker = async (): Promise<void> => {
    while (nextIndex < sorted.length) {
      const currentIdx = nextIndex;
      nextIndex += 1;
      const item = sorted[currentIdx];
      const kelasLabel = cleanKelasLabel(item.nama_kelas);
      const kelasDisplay = formatKelasDisplayName(kelasLabel);
      const namaSiswa = item.nama_siswa || 'Siswa';
      const label = `${namaSiswa} (${kelasDisplay})`;

      try {
        const url = await resolveAudioUrl(item.audio_id, item.id, item.audio_url);
        const blob = await fetchAudioBlobWithTimeout(url);
        const ext = resolveAudioFileExtension(item.audio_mime, url, blob.type);
        const folder = groupIntoFolders ? sanitizeZipSegment(kelasDisplay, 32) : null;
        const baseName = [
          sanitizeZipSegment(kelasLabel, 14),
          sanitizeZipSegment(namaSiswa, 36),
          sanitizeZipSegment(item.judul_hafalan || 'Hafalan', 28),
          sanitizeZipSegment(item.jenis_kegiatan || 'Murojaah', 16),
          sanitizeZipSegment(item.tanggal || 'tanggal', 16),
        ].join('_');

        const entryPath = buildUniqueEntryPath(folder, baseName, ext, usedPaths);
        zip.file(entryPath, blob);
        succeeded += 1;
        totalBytes += blob.size;
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        failedItems.push({
          namaSiswa,
          kelas: kelasDisplay,
          judul: item.judul_hafalan || '-',
          tanggal: item.tanggal || '-',
          reason,
        });
      } finally {
        done += 1;
        onProgress?.({
          done,
          total: sorted.length,
          succeeded,
          failed: failedItems.length,
          currentLabel: label,
        });
      }
    }
  };

  const workerCount = Math.min(DOWNLOAD_CONCURRENCY, sorted.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  if (succeeded === 0) {
    const sampleError = failedItems[0]?.reason || 'Tidak dapat mengunduh file audio.';
    throw new Error(
      `Gagal mengunduh semua rekaman (${failedItems.length} file). Contoh error: ${sampleError}`
    );
  }

  if (failedItems.length > 0) {
    const lines = [
      'DAFTAR REKAMAN SUARA YANG GAGAL DIUNDUH',
      `Tanggal unduh: ${new Date().toLocaleString('id-ID')}`,
      `Berhasil: ${succeeded} / ${sorted.length} file`,
      `Gagal: ${failedItems.length} file`,
      '',
      ...failedItems.map(
        (f, i) =>
          `${i + 1}. ${f.namaSiswa} (${f.kelas}) | ${f.judul} | ${f.tanggal} -> ${f.reason}`
      ),
    ];
    zip.file('DAFTAR_GAGAL_UNDUH.txt', lines.join('\n'));
  }

  onProgress?.({
    done: sorted.length,
    total: sorted.length,
    succeeded,
    failed: failedItems.length,
    currentLabel: 'Mengemas file ZIP...',
  });

  const safeZipName = zipFileName.toLowerCase().endsWith('.zip')
    ? zipFileName
    : `${zipFileName}.zip`;

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'STORE',
  });

  triggerBlobDownload(zipBlob, safeZipName);

  return {
    fileName: safeZipName,
    totalCount: sorted.length,
    downloadedCount: succeeded,
    failedCount: failedItems.length,
    failedItems,
    totalBytes,
  };
}
