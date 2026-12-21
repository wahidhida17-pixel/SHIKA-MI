import QRCode from 'qrcode';
import type { KelasItem } from '../types';

function normalizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^kelas[\s_-]*/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20) || 'kelas';
}

/** Deterministic 4-character base36 hash derived from the class Firestore ID */
function shortStableHash(input: string): string {
  let hash = 5381;
  for (let i = 0; i < input.length; i++) {
    hash = ((hash << 5) + hash + input.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36).slice(-4).padStart(4, '0').toLowerCase();
}

/** Unique URL-safe slug per class, e.g. "4a-3f9c" */
export function getClassPortalSlug(kelas: KelasItem): string {
  const base = normalizeSlug(kelas.nama_kelas || String(kelas.tingkat || 'kls'));
  const code = shortStableHash(kelas.id);
  return `${base}-${code}`;
}

/** Human-readable unique class code badge, e.g. "4A-3F9C" */
export function getClassUniqueCode(kelas: KelasItem): string {
  return getClassPortalSlug(kelas).toUpperCase();
}

/** Builds the unique murojaah portal URL for a given class (or general portal if none) */
export function getClassPortalUrl(kelas?: KelasItem | null): string {
  const base = `${window.location.origin}${window.location.pathname}?portal=siswa`;
  if (!kelas) return base;
  return `${base}&kelas=${encodeURIComponent(getClassPortalSlug(kelas))}`;
}

/**
 * Resolves a class from URL query parameters.
 * Supports:
 * - New unique class slug/code (?kelas=4a-3f9c or ?kelas=4A-3F9C)
 * - Friendly class name (?kelas=4a or ?kelas=4A)
 * - Legacy Firestore doc ID (?kelas_id=kelas_xxxx)
 */
export function resolveKelasFromQuery(
  kelases: KelasItem[],
  queryKelas?: string | null,
  queryKelasId?: string | null
): KelasItem | undefined {
  const rawKelas = (queryKelas || '').trim();
  const rawId = (queryKelasId || '').trim();

  if (rawKelas) {
    const lower = rawKelas.toLowerCase();
    const bySlug = kelases.find((k) => getClassPortalSlug(k) === lower);
    if (bySlug) return bySlug;

    const byId = kelases.find((k) => k.id === rawKelas);
    if (byId) return byId;

    const normalizedInput = normalizeSlug(rawKelas);
    const byName = kelases.find(
      (k) => normalizeSlug(k.nama_kelas) === normalizedInput
    );
    if (byName) return byName;
  }

  if (rawId) {
    const byId = kelases.find((k) => k.id === rawId);
    if (byId) return byId;

    const lower = rawId.toLowerCase();
    const bySlug = kelases.find((k) => getClassPortalSlug(k) === lower);
    if (bySlug) return bySlug;
  }

  return undefined;
}

export async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export interface DownloadQrPosterOptions {
  url: string;
  kelasLabel: string;
  kodeUnik?: string;
  namaInstansi?: string;
  fileName: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Generates and downloads a print-ready high-resolution PNG poster containing
 * the class-unique QR Code, class title, unique code badge, and scan instruction.
 */
export async function downloadQrPosterPng(options: DownloadQrPosterOptions): Promise<void> {
  const {
    url,
    kelasLabel,
    kodeUnik,
    namaInstansi = 'MI Syuriyah Pebatan',
    fileName,
  } = options;

  const width = 900;
  const height = 1140;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung pembuatan gambar QR.');
  }

  // Outer white background
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, width, height);

  // Card frame
  const pad = 42;
  const cardX = pad;
  const cardY = pad;
  const cardW = width - pad * 2;
  const cardH = height - pad * 2;

  ctx.fillStyle = '#ffffff';
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 34);
  ctx.fill();
  ctx.strokeStyle = '#a7f3d0';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Header emerald banner (clipped top corners)
  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, 210, 34);
  ctx.clip();
  ctx.fillStyle = '#064e3b';
  ctx.fillRect(cardX, cardY, cardW, 210);
  // Subtle bottom straight edge for banner
  ctx.fillRect(cardX, cardY + 140, cardW, 70);
  ctx.restore();

  // Header text
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fcd34d';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('PORTAL MUROJAAH MANDIRI SISWA', width / 2, cardY + 62);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText(kelasLabel.toUpperCase(), width / 2, cardY + 122);

  ctx.fillStyle = '#d1fae5';
  ctx.font = '600 24px sans-serif';
  ctx.fillText(`SIKHA MI — ${namaInstansi}`, width / 2, cardY + 172);

  // QR code rendered to temporary canvas for sharp scaling
  const qrSize = 540;
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, url, {
    width: qrSize,
    margin: 3,
    errorCorrectionLevel: 'H',
    color: {
      dark: '#064e3b',
      light: '#ffffff',
    },
  });

  const qrBoxSize = qrSize + 40;
  const qrBoxX = (width - qrBoxSize) / 2;
  const qrBoxY = cardY + 250;

  ctx.fillStyle = '#ffffff';
  drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 26);
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.drawImage(qrCanvas, qrBoxX + 20, qrBoxY + 20, qrSize, qrSize);

  // Unique class code pill (if available)
  let nextY = qrBoxY + qrBoxSize + 52;
  if (kodeUnik) {
    const pillText = `KODE UNIK: ${kodeUnik}`;
    ctx.font = 'bold 28px monospace';
    const textW = ctx.measureText(pillText).width;
    const pillW = Math.min(cardW - 80, textW + 64);
    const pillH = 58;
    const pillX = (width - pillW) / 2;
    ctx.fillStyle = '#ecfdf5';
    drawRoundedRect(ctx, pillX, nextY - 40, pillW, pillH, 16);
    ctx.fill();
    ctx.strokeStyle = '#059669';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#064e3b';
    ctx.fillText(pillText, width / 2, nextY);
    nextY += 58;
  } else {
    nextY += 10;
  }

  // Instructions
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('Pindai QR Code dengan kamera HP', width / 2, nextY);
  ctx.fillStyle = '#475569';
  ctx.font = '21px sans-serif';
  ctx.fillText(
    'Pilih nama siswa lalu kirim laporan murojaah & rekaman suara',
    width / 2,
    nextY + 34
  );
  ctx.fillText('langsung tanpa perlu login email.', width / 2, nextY + 64);

  // URL footer (truncated neatly if too long)
  ctx.fillStyle = '#64748b';
  ctx.font = '18px monospace';
  const displayUrl = url.length > 58 ? `${url.slice(0, 55)}...` : url;
  ctx.fillText(displayUrl, width / 2, cardY + cardH - 36);

  // Trigger PNG download
  const dataUrl = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = fileName;
  a.click();
}
