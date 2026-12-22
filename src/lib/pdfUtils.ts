import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { computePredikat, formatRentangHafalan } from './firestoreService';
import type {
  GuruItem,
  KelasItem,
  LaporanRumahItem,
  SetoranSekolahItem,
  SiswaItem,
  TargetHafalanItem,
} from '../types';

export interface LoadedImageAsset {
  dataUrl: string;
  width: number;
  height: number;
}

export async function loadImageAsset(src: string): Promise<LoadedImageAsset | null> {
  if (!src) return null;
  if (src.startsWith('data:image/')) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(null);
          return;
        }
        resolve({ dataUrl: src, width: w, height: h });
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(null);
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        resolve({ dataUrl: canvas.toDataURL('image/png'), width: w, height: h });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function fitInBox(
  imgW: number,
  imgH: number,
  maxW: number,
  maxH: number
): { w: number; h: number } {
  const ratio = Math.min(maxW / imgW, maxH / imgH);
  return { w: imgW * ratio, h: imgH * ratio };
}

export async function compressSignatureFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca berkas gambar tanda tangan.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tanda tangan tidak valid.'));
      img.onload = () => {
        const maxW = 360;
        const maxH = 150;
        const ratio = Math.min(maxW / img.width, maxH / img.height, 1);
        const w = Math.max(1, Math.round(img.width * ratio));
        const h = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Gagal memproses gambar tanda tangan.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function getLocalIsoToday(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatTanggalIndonesia(isoDate?: string): string {
  if (!isoDate) {
    return new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return parsed.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function getKopLines(pengaturan: Record<string, string>): string[] {
  const raw =
    pengaturan.kop_dokumen ||
    `YAYASAN PENDIDIKAN ISLAM SYURIYAH\n${pengaturan.nama_instansi || 'MI Syuriyah Pebatan'}`;
  const lines = raw
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (
    pengaturan.alamat_instansi &&
    !lines.some((l) =>
      l.toLowerCase().includes(pengaturan.alamat_instansi.toLowerCase().slice(0, 12))
    )
  ) {
    lines.push(pengaturan.alamat_instansi);
  }
  return lines;
}

export function safeFilePart(name: string): string {
  return name
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48) || 'Dokumen';
}

export function drawKopSuratPdf(
  doc: jsPDF,
  pengaturan: Record<string, string>,
  logoKiri: LoadedImageAsset | null,
  logoKanan: LoadedImageAsset | null,
  marginX = 14,
  kopTopY = 10
): number {
  const pageW = doc.internal.pageSize.getWidth();
  const contentW = pageW - marginX * 2;
  const centerX = pageW / 2;
  const logoBoxSize = 20;
  const kopLines = getKopLines(pengaturan);

  if (logoKiri) {
    const fit = fitInBox(logoKiri.width, logoKiri.height, logoBoxSize, logoBoxSize);
    doc.addImage(
      logoKiri.dataUrl,
      'PNG',
      marginX + (logoBoxSize - fit.w) / 2,
      kopTopY + (logoBoxSize - fit.h) / 2,
      fit.w,
      fit.h
    );
  }

  if (logoKanan) {
    const fit = fitInBox(logoKanan.width, logoKanan.height, logoBoxSize, logoBoxSize);
    doc.addImage(
      logoKanan.dataUrl,
      'PNG',
      pageW - marginX - logoBoxSize + (logoBoxSize - fit.w) / 2,
      kopTopY + (logoBoxSize - fit.h) / 2,
      fit.w,
      fit.h
    );
  }

  const hasLogos = Boolean(logoKiri || logoKanan);
  const textMaxW = hasLogos ? contentW - (logoBoxSize + 6) * 2 : contentW;
  let textY = kopTopY + 5;

  kopLines.forEach((line, idx) => {
    const isLast = idx === kopLines.length - 1 && kopLines.length > 1;
    const isTopSub = idx === 0 && kopLines.length > 2;
    if (isLast) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(51, 65, 85);
    } else if (isTopSub) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(6, 78, 59);
    }
    const wrapped = doc.splitTextToSize(isLast ? line : line.toUpperCase(), textMaxW) as string[];
    wrapped.forEach((wLine) => {
      doc.text(wLine, centerX, textY, { align: 'center' });
      textY += isLast ? 3.8 : 4.8;
    });
  });

  const ruleY = Math.max(kopTopY + logoBoxSize + 2, textY + 0.5);
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.9);
  doc.line(marginX, ruleY, pageW - marginX, ruleY);
  doc.setLineWidth(0.3);
  doc.line(marginX, ruleY + 1.2, pageW - marginX, ruleY + 1.2);
  return ruleY;
}

export function getLastAutoTableY(doc: jsPDF, fallback: number): number {
  return (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? fallback;
}

function addPageFooters(doc: jsPDF, footerLeft: string) {
  const totalPages = doc.getNumberOfPages();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(footerLeft, 14, pageH - 6.5);
    doc.text(`Halaman ${i} dari ${totalPages}`, pageW - 14, pageH - 6.5, { align: 'right' });
  }
}

export interface BukuPenghubungPdfOptions {
  pengaturan: Record<string, string>;
  student: {
    nama: string;
    nis?: string;
    nama_kelas?: string | null;
    nama_guru?: string | null;
    jumlah_setoran_sekolah: number;
    rata_nilai_sekolah: number;
    jumlah_hafalan_baru: number;
    jumlah_murojaah: number;
    target_tercapai: number;
    total_target: number;
  };
  targets: TargetHafalanItem[];
  setorans: SetoranSekolahItem[];
  rumahs: LaporanRumahItem[];
  tanggalCetak?: string;
}

export async function exportBukuPenghubungPdf(options: BukuPenghubungPdfOptions): Promise<void> {
  const { pengaturan, student, targets, setorans, rumahs, tanggalCetak } = options;
  const [logoKiri, logoKanan] = await Promise.all([
    loadImageAsset(pengaturan.kop_logo_kiri_url || ''),
    loadImageAsset(pengaturan.kop_logo_kanan_url || ''),
  ]);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentW = pageW - marginX * 2;
  const centerX = pageW / 2;

  const ruleY = drawKopSuratPdf(doc, pengaturan, logoKiri, logoKanan, marginX, 10);

  let curY = ruleY + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text("BUKU PENGHUBUNG & KARTU KONTROL TAHFIDZ AL-QUR'AN SISWA", centerX, curY, {
    align: 'center',
  });
  curY += 4.8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Tahun Pelajaran ${pengaturan.tahun_pelajaran_aktif || '2026/2027'}  |  Semester ${
      pengaturan.semester_aktif || 'Ganjil'
    }`,
    centerX,
    curY,
    { align: 'center' }
  );

  // Student identity box
  curY += 6;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, curY, contentW, 20, 2, 2, 'FD');

  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  const colRight = marginX + contentW * 0.52;
  doc.setFont('helvetica', 'bold');
  doc.text('Nama Siswa', marginX + 4, curY + 6);
  doc.text('Kelas / Tingkat', marginX + 4, curY + 11.5);
  doc.text('Rata-rata Nilai', marginX + 4, curY + 17);
  doc.text('Guru Pembimbing', colRight, curY + 6);
  doc.text('Setoran Sekolah', colRight, curY + 11.5);
  doc.text('Murojaah & Rumah', colRight, curY + 17);

  doc.setFont('helvetica', 'normal');
  doc.text(`: ${student.nama}${student.nis ? ` (${student.nis})` : ''}`, marginX + 30, curY + 6);
  doc.text(`: ${student.nama_kelas ? `Kelas ${student.nama_kelas}` : '-'}`, marginX + 30, curY + 11.5);
  doc.text(
    `: ${student.rata_nilai_sekolah ? `${student.rata_nilai_sekolah} (${computePredikat(student.rata_nilai_sekolah)})` : '-'}`,
    marginX + 30,
    curY + 17
  );
  doc.text(`: ${student.nama_guru || '-'}`, colRight + 29, curY + 6);
  doc.text(`: ${student.jumlah_setoran_sekolah} kali`, colRight + 29, curY + 11.5);
  doc.text(
    `: ${student.jumlah_murojaah + student.jumlah_hafalan_baru} kali (Target ${student.target_tercapai}/${student.total_target})`,
    colRight + 29,
    curY + 17
  );

  curY += 27;

  // 1. Target Hafalan
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(15, 23, 42);
  doc.text(`1. Target Hafalan Semester Aktif (${targets.length})`, marginX, curY);

  autoTable(doc, {
    startY: curY + 2.5,
    margin: { left: marginX, right: marginX, bottom: 14 },
    head: [['No', 'Materi / Surah', 'Kategori', 'Rentang', 'Periode', 'Status']],
    body:
      targets.length > 0
        ? targets.map((t, i) => [
            String(i + 1),
            t.judul_hafalan || '-',
            t.kategori || '-',
            formatRentangHafalan(t.ayat_awal, t.ayat_akhir, t.kategori, t.judul_hafalan),
            `${t.semester} ${t.tahun_pelajaran}`,
            t.status,
          ])
        : [['-', 'Belum ada target hafalan yang ditetapkan.', '', '', '', '']],
    styles: { fontSize: 7.8, cellPadding: 2, lineColor: [203, 213, 225], lineWidth: 0.15 },
    headStyles: { fillColor: [30, 64, 175], textColor: 255, fontStyle: 'bold' },
    columnStyles: { 0: { halign: 'center', cellWidth: 9 } },
  });

  curY = getLastAutoTableY(doc, curY) + 7;

  // 2. Riwayat Setoran Sekolah
  if (curY > pageH - 40) {
    doc.addPage();
    curY = 16;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(15, 23, 42);
  doc.text(`2. Riwayat Setoran Hafalan di Madrasah (${setorans.length})`, marginX, curY);

  autoTable(doc, {
    startY: curY + 2.5,
    margin: { left: marginX, right: marginX, bottom: 14 },
    head: [['No', 'Tanggal', 'Materi / Surah', 'Ayat / Hal.', 'Nilai', 'Predikat & Catatan']],
    body:
      setorans.length > 0
        ? setorans.map((st, i) => [
            String(i + 1),
            st.tanggal,
            st.judul_hafalan || '-',
            formatRentangHafalan(st.ayat_awal, st.ayat_akhir, st.kategori, st.judul_hafalan),
            String(st.nilai),
            st.catatan ? `${st.predikat} — ${st.catatan}` : st.predikat,
          ])
        : [['-', '-', 'Belum ada riwayat setoran sekolah.', '', '', '']],
    styles: { fontSize: 7.8, cellPadding: 2, lineColor: [203, 213, 225], lineWidth: 0.15 },
    headStyles: { fillColor: [4, 120, 87], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      4: { halign: 'right', cellWidth: 12 },
    },
  });

  curY = getLastAutoTableY(doc, curY) + 7;

  // 3. Riwayat Murojaah & Hafalan Rumah
  if (curY > pageH - 40) {
    doc.addPage();
    curY = 16;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(15, 23, 42);
  doc.text(`3. Riwayat Murojaah & Hafalan di Rumah (${rumahs.length})`, marginX, curY);

  autoTable(doc, {
    startY: curY + 2.5,
    margin: { left: marginX, right: marginX, bottom: 14 },
    head: [['No', 'Tanggal', 'Jenis', 'Materi', 'Durasi', 'Evaluasi Guru', 'Nilai']],
    body:
      rumahs.length > 0
        ? rumahs.map((r, i) => [
            String(i + 1),
            r.tanggal,
            r.jenis_kegiatan,
            `${r.judul_hafalan || '-'} (${formatRentangHafalan(
              r.ayat_awal,
              r.ayat_akhir,
              r.kategori,
              r.judul_hafalan
            )})`,
            `${r.durasi_menit} mnt`,
            r.catatan_guru ? `${r.status_evaluasi} — ${r.catatan_guru}` : r.status_evaluasi,
            r.nilai_evaluasi !== null ? String(r.nilai_evaluasi) : '-',
          ])
        : [['-', '-', 'Belum ada riwayat hafalan rumah / murojaah.', '', '', '', '']],
    styles: { fontSize: 7.5, cellPadding: 2, lineColor: [203, 213, 225], lineWidth: 0.15 },
    headStyles: { fillColor: [180, 83, 9], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      6: { halign: 'right', cellWidth: 12 },
    },
  });

  curY = getLastAutoTableY(doc, curY) + 12;

  // Signature block
  if (curY + 38 > pageH - 12) {
    doc.addPage();
    curY = 20;
  }
  const leftX = marginX + contentW * 0.24;
  const rightX = marginX + contentW * 0.76;
  const kota = pengaturan.kota_surat || 'Brebes';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text('Mengetahui,', leftX, curY, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.text('Orang Tua / Wali Murid', leftX, curY + 4.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.text(`${kota}, ${formatTanggalIndonesia(tanggalCetak)}`, rightX, curY, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.text('Guru Tahfidz Pembimbing', rightX, curY + 4.5, { align: 'center' });

  const nameY = curY + 26;
  const waliLabel = '( ........................................ )';
  const guruLabel = student.nama_guru || 'Ustadz / Ustadzah';
  doc.text(waliLabel, leftX, nameY, { align: 'center' });
  doc.text(guruLabel, rightX, nameY, { align: 'center' });
  doc.setLineWidth(0.25);
  const guruW = Math.max(doc.getTextWidth(guruLabel), 34);
  doc.line(rightX - guruW / 2, nameY + 1, rightX + guruW / 2, nameY + 1);

  addPageFooters(doc, `Buku Penghubung Tahfidz — ${student.nama}`);
  doc.save(`Buku_Penghubung_${safeFilePart(student.nama)}.pdf`);
}

export interface RaportMateriRow {
  judul: string;
  kategori: string;
  rentangTerakhir: string;
  jumlahSetoran: number;
  rataNilai: number;
  nilaiTerbaik: number;
  predikat: string;
  catatanTerakhir: string;
}

export interface RaportStudentBundle {
  siswa: SiswaItem;
  kelas?: KelasItem;
  guru?: GuruItem;
  setorans: SetoranSekolahItem[];
  rumahs: LaporanRumahItem[];
  targets: TargetHafalanItem[];
  materiRows: RaportMateriRow[];
  rataNilaiSekolah: number | null;
  predikatAkhir: string;
  totalDurasiRumah: number;
  targetTercapai: number;
  totalTarget: number;
  persenTarget: number;
  catatanOtomatis: string;
}

export function buildRaportStudentBundle(params: {
  siswa: SiswaItem;
  kelas?: KelasItem;
  guru?: GuruItem;
  setorans: SetoranSekolahItem[];
  rumahs: LaporanRumahItem[];
  targets: TargetHafalanItem[];
}): RaportStudentBundle {
  const { siswa, kelas, guru, setorans, rumahs, targets } = params;

  // Group setoran sekolah by master_hafalan_id / judul
  const grouped = new Map<
    string,
    {
      judul: string;
      kategori: string;
      items: SetoranSekolahItem[];
    }
  >();

  setorans.forEach((st) => {
    const key = st.master_hafalan_id || st.judul_hafalan || 'unknown';
    const existing = grouped.get(key);
    if (existing) {
      existing.items.push(st);
    } else {
      grouped.set(key, {
        judul: st.judul_hafalan || '-',
        kategori: st.kategori || "Hafalan Al-Qur'an",
        items: [st],
      });
    }
  });

  const materiRows: RaportMateriRow[] = Array.from(grouped.values()).map((g) => {
    const sorted = [...g.items].sort((a, b) => a.tanggal.localeCompare(b.tanggal));
    const latest = sorted[sorted.length - 1];
    const totalNilai = g.items.reduce((acc, r) => acc + (Number(r.nilai) || 0), 0);
    const avg = Math.round((totalNilai / g.items.length) * 10) / 10;
    const best = Math.max(...g.items.map((r) => Number(r.nilai) || 0));
    const minAwal = Math.min(...g.items.map((r) => Number(r.ayat_awal) || 1));
    const maxAkhir = Math.max(...g.items.map((r) => Number(r.ayat_akhir) || 1));
    return {
      judul: g.judul,
      kategori: g.kategori,
      rentangTerakhir: formatRentangHafalan(minAwal, maxAkhir, g.kategori, g.judul),
      jumlahSetoran: g.items.length,
      rataNilai: avg,
      nilaiTerbaik: best,
      predikat: computePredikat(avg),
      catatanTerakhir: latest?.catatan || '',
    };
  });

  const rataNilaiSekolah =
    setorans.length > 0
      ? Math.round(
          (setorans.reduce((acc, r) => acc + (Number(r.nilai) || 0), 0) / setorans.length) * 10
        ) / 10
      : null;

  const predikatAkhir = rataNilaiSekolah !== null ? computePredikat(rataNilaiSekolah) : 'Belum Dinilai';
  const totalDurasiRumah = rumahs.reduce((acc, r) => acc + (Number(r.durasi_menit) || 0), 0);
  const totalTarget = targets.length;
  const targetTercapai = targets.filter((t) => t.status === 'Tercapai').length;
  const persenTarget = totalTarget > 0 ? Math.round((targetTercapai / totalTarget) * 100) : 0;

  // Build concise, encouraging narrative automatically from real data
  let catatanOtomatis = '';
  if (setorans.length === 0 && rumahs.length === 0) {
    catatanOtomatis = `Ananda ${siswa.nama} belum memiliki riwayat setoran maupun murojaah pada periode ini. Diharapkan dapat segera memulai setoran secara bertahap dengan pendampingan guru dan orang tua.`;
  } else {
    const scoreSentence =
      rataNilaiSekolah !== null
        ? `Ananda ${siswa.nama} telah melaksanakan ${setorans.length} kali setoran hafalan di madrasah dengan rata-rata nilai ${rataNilaiSekolah} (${predikatAkhir}).`
        : `Ananda ${siswa.nama} telah aktif melaporkan ${rumahs.length} kegiatan murojaah/hafalan rumah.`;

    const targetSentence =
      totalTarget > 0
        ? ` Capaian target semester mencapai ${targetTercapai} dari ${totalTarget} target (${persenTarget}%).`
        : '';

    const murojaahSentence =
      rumahs.length > 0
        ? ` Kegiatan murojaah dan hafalan di rumah tercatat ${rumahs.length} kali (${totalDurasiRumah} menit).`
        : ' Orang tua diharapkan terus mendampingi murojaah harian di rumah agar hafalan semakin kuat.';

    const closing =
      rataNilaiSekolah !== null && rataNilaiSekolah >= 90
        ? ' Pertahankan prestasi yang sangat baik dan tingkatkan murajaah agar hafalan mutqin.'
        : rataNilaiSekolah !== null && rataNilaiSekolah >= 80
        ? ' Capaian sudah baik, tetap istiqomah menjaga kelancaran makhraj dan tajwid.'
        : ' Terus semangat berlatih, tingkatkan ketekunan mengulang bacaan bersama guru dan wali murid.';

    catatanOtomatis = `${scoreSentence}${targetSentence}${murojaahSentence}${closing}`;
  }

  return {
    siswa,
    kelas,
    guru,
    setorans,
    rumahs,
    targets,
    materiRows,
    rataNilaiSekolah,
    predikatAkhir,
    totalDurasiRumah,
    targetTercapai,
    totalTarget,
    persenTarget,
    catatanOtomatis,
  };
}

export interface ExportRaportPdfOptions {
  bundles: RaportStudentBundle[];
  pengaturan: Record<string, string>;
  semesterLabel: string;
  tahunPelajaranLabel: string;
  tanggalRaport: string;
  includeTarget: boolean;
  includeMurojaah: boolean;
  customGuruNama?: string;
  customGuruNip?: string;
  ttdGuruDataUrl?: string;
  customCatatan?: string;
  fileName: string;
}

export async function exportRaportPdf(options: ExportRaportPdfOptions): Promise<void> {
  const {
    bundles,
    pengaturan,
    semesterLabel,
    tahunPelajaranLabel,
    tanggalRaport,
    includeTarget,
    includeMurojaah,
    customGuruNama,
    customGuruNip,
    ttdGuruDataUrl,
    customCatatan,
    fileName,
  } = options;

  if (bundles.length === 0) return;

  const [logoKiri, logoKanan, ttdKepala, ttdGuru] = await Promise.all([
    loadImageAsset(pengaturan.kop_logo_kiri_url || ''),
    loadImageAsset(pengaturan.kop_logo_kanan_url || ''),
    loadImageAsset(pengaturan.ttd_kepala_url || ''),
    loadImageAsset(ttdGuruDataUrl || ''),
  ]);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentW = pageW - marginX * 2;
  const centerX = pageW / 2;
  const kota = pengaturan.kota_surat || 'Brebes';
  const kepalaNama = pengaturan.kepala_madrasah || '........................................';
  const kepalaNip = pengaturan.nip_kepala_madrasah || '';

  bundles.forEach((bundle, bundleIdx) => {
    if (bundleIdx > 0) {
      doc.addPage();
    }

    const ruleY = drawKopSuratPdf(doc, pengaturan, logoKiri, logoKanan, marginX, 9);

    let curY = ruleY + 7.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(6, 78, 59);
    doc.text("LAPORAN HASIL BELAJAR (RAPORT) TAHFIDZ AL-QUR'AN", centerX, curY, {
      align: 'center',
    });

    curY += 4.6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Semester ${semesterLabel}  ·  Tahun Pelajaran ${tahunPelajaranLabel}`,
      centerX,
      curY,
      { align: 'center' }
    );

    // Identity Box
    curY += 5.5;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.roundedRect(marginX, curY, contentW, 20, 2, 2, 'FD');

    const colRight = marginX + contentW * 0.52;
    const guruNama =
      customGuruNama?.trim() ||
      bundle.guru?.nama ||
      bundle.siswa.nama_guru_tahfidz ||
      '........................................';
    const guruNip = customGuruNip?.trim() || bundle.guru?.nip || '';
    const kelasNama = bundle.kelas?.nama_kelas || bundle.siswa.nama_kelas || '-';
    const waliKelas = bundle.kelas?.wali_kelas || '-';

    doc.setFontSize(8.3);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.text('Nama Peserta Didik', marginX + 4, curY + 5.8);
    doc.text('NIS / NISN', marginX + 4, curY + 11.2);
    doc.text('Kelas', marginX + 4, curY + 16.6);

    doc.text('Guru Tahfidz', colRight, curY + 5.8);
    doc.text('Wali Kelas', colRight, curY + 11.2);
    doc.text('Predikat Akhir', colRight, curY + 16.6);

    doc.setFont('helvetica', 'normal');
    doc.text(`: ${bundle.siswa.nama}`, marginX + 35, curY + 5.8);
    doc.text(`: ${bundle.siswa.nis || '-'} / ${bundle.siswa.nisn || '-'}`, marginX + 35, curY + 11.2);
    doc.text(`: Kelas ${kelasNama}`, marginX + 35, curY + 16.6);

    doc.text(`: ${guruNama === '........................................' ? '-' : guruNama}`, colRight + 24, curY + 5.8);
    doc.text(`: ${waliKelas}`, colRight + 24, curY + 11.2);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(4, 120, 87);
    doc.text(`: ${bundle.predikatAkhir}`, colRight + 24, curY + 16.6);

    // KPI Summary Strip (4 boxes)
    curY += 24;
    const gap = 3;
    const boxW = (contentW - gap * 3) / 4;
    const boxH = 15;
    const kpiItems = [
      {
        label: 'SETORAN SEKOLAH',
        value: `${bundle.setorans.length} kali`,
        color: [6, 78, 59] as [number, number, number],
      },
      {
        label: 'RATA-RATA NILAI',
        value: bundle.rataNilaiSekolah !== null ? String(bundle.rataNilaiSekolah) : '-',
        color: [4, 120, 87] as [number, number, number],
      },
      {
        label: 'MUROJAAH / RUMAH',
        value: `${bundle.rumahs.length}x (${bundle.totalDurasiRumah} mnt)`,
        color: [180, 83, 9] as [number, number, number],
      },
      {
        label: 'TARGET TERCAPAI',
        value: `${bundle.targetTercapai}/${bundle.totalTarget} (${bundle.persenTarget}%)`,
        color: [30, 64, 175] as [number, number, number],
      },
    ];

    kpiItems.forEach((item, idx) => {
      const bx = marginX + idx * (boxW + gap);
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(bx, curY, boxW, boxH, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(item.label, bx + boxW / 2, curY + 5, { align: 'center' });
      doc.setFontSize(10);
      doc.setTextColor(item.color[0], item.color[1], item.color[2]);
      doc.text(item.value, bx + boxW / 2, curY + 11.2, { align: 'center' });
    });

    curY += boxH + 7;
    let sectionIdx = 0;
    const sectionLetters = ['A', 'B', 'C', 'D'];

    // A. Rekap Nilai Per Materi
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `${sectionLetters[sectionIdx++]}. Rekapitulasi Capaian & Nilai Hafalan (${bundle.materiRows.length} materi)`,
      marginX,
      curY
    );

    autoTable(doc, {
      startY: curY + 2.2,
      margin: { left: marginX, right: marginX, bottom: 14 },
      head: [['No', 'Materi / Surah', 'Kategori', 'Cakupan', 'Setor', 'Rata-rata', 'Terbaik', 'Predikat']],
      body:
        bundle.materiRows.length > 0
          ? bundle.materiRows.map((m, i) => [
              String(i + 1),
              m.judul,
              m.kategori,
              m.rentangTerakhir,
              String(m.jumlahSetoran),
              String(m.rataNilai),
              String(m.nilaiTerbaik),
              m.predikat,
            ])
          : [['-', 'Belum ada setoran sekolah pada periode ini.', '', '', '', '', '', '']],
      styles: { fontSize: 7.5, cellPadding: 1.9, lineColor: [203, 213, 225], lineWidth: 0.15 },
      headStyles: { fillColor: [4, 120, 87], textColor: 255, fontStyle: 'bold' },
      columnStyles: {
        0: { halign: 'center', cellWidth: 8 },
        4: { halign: 'center', cellWidth: 11 },
        5: { halign: 'right', cellWidth: 15 },
        6: { halign: 'right', cellWidth: 14 },
      },
    });

    curY = getLastAutoTableY(doc, curY) + 6;

    // B. Target Hafalan Semester
    if (includeTarget) {
      if (curY > pageH - 42) {
        doc.addPage();
        curY = 16;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      doc.text(
        `${sectionLetters[sectionIdx++]}. Progres Target Hafalan Semester (${bundle.targets.length})`,
        marginX,
        curY
      );

      autoTable(doc, {
        startY: curY + 2.2,
        margin: { left: marginX, right: marginX, bottom: 14 },
        head: [['No', 'Materi / Surah', 'Kategori', 'Rentang Target', 'Periode', 'Status']],
        body:
          bundle.targets.length > 0
            ? bundle.targets.map((t, i) => [
                String(i + 1),
                t.judul_hafalan || '-',
                t.kategori || '-',
                formatRentangHafalan(t.ayat_awal, t.ayat_akhir, t.kategori, t.judul_hafalan),
                `${t.semester} ${t.tahun_pelajaran}`,
                t.status,
              ])
            : [['-', 'Belum ada target hafalan pada periode ini.', '', '', '', '']],
        styles: { fontSize: 7.5, cellPadding: 1.8, lineColor: [203, 213, 225], lineWidth: 0.15 },
        headStyles: { fillColor: [30, 64, 175], textColor: 255, fontStyle: 'bold' },
        columnStyles: { 0: { halign: 'center', cellWidth: 8 } },
      });

      curY = getLastAutoTableY(doc, curY) + 6;
    }

    // C. Murojaah & Hafalan Rumah (limit to keep raport tidy)
    if (includeMurojaah) {
      if (curY > pageH - 42) {
        doc.addPage();
        curY = 16;
      }
      const displayRumah = bundle.rumahs.slice(0, 12);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      doc.text(
        `${sectionLetters[sectionIdx++]}. Riwayat Murojaah & Hafalan Rumah (${bundle.rumahs.length}${
          bundle.rumahs.length > 12 ? ', ditampilkan 12 terbaru' : ''
        })`,
        marginX,
        curY
      );

      autoTable(doc, {
        startY: curY + 2.2,
        margin: { left: marginX, right: marginX, bottom: 14 },
        head: [['No', 'Tanggal', 'Jenis', 'Materi', 'Durasi', 'Evaluasi Guru', 'Nilai']],
        body:
          displayRumah.length > 0
            ? displayRumah.map((r, i) => [
                String(i + 1),
                r.tanggal,
                r.jenis_kegiatan,
                `${r.judul_hafalan || '-'} (${formatRentangHafalan(
                  r.ayat_awal,
                  r.ayat_akhir,
                  r.kategori,
                  r.judul_hafalan
                )})`,
                `${r.durasi_menit} mnt`,
                r.status_evaluasi,
                r.nilai_evaluasi !== null ? String(r.nilai_evaluasi) : '-',
              ])
            : [['-', '-', 'Belum ada laporan murojaah / hafalan rumah.', '', '', '', '']],
        styles: { fontSize: 7.3, cellPadding: 1.7, lineColor: [203, 213, 225], lineWidth: 0.15 },
        headStyles: { fillColor: [180, 83, 9], textColor: 255, fontStyle: 'bold' },
        columnStyles: {
          0: { halign: 'center', cellWidth: 8 },
          6: { halign: 'right', cellWidth: 11 },
        },
      });

      curY = getLastAutoTableY(doc, curY) + 6;
    }

    // D. Catatan & Deskripsi Perkembangan
    const noteText = customCatatan?.trim() || bundle.catatanOtomatis;
    const noteLines = doc.splitTextToSize(noteText, contentW - 8) as string[];
    const noteBoxH = Math.max(16, noteLines.length * 4 + 8);
    if (curY + noteBoxH + 56 > pageH - 12) {
      doc.addPage();
      curY = 16;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(`${sectionLetters[sectionIdx++]}. Catatan & Deskripsi Perkembangan`, marginX, curY);
    curY += 2.2;

    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(167, 243, 208);
    doc.roundedRect(marginX, curY, contentW, noteBoxH, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(6, 78, 59);
    doc.text(noteLines, marginX + 4, curY + 5.5);

    curY += noteBoxH + 8;

    // 3-way Official Signatures: Orang Tua (left), Guru Tahfidz (right), Kepala Madrasah (center below)
    const leftSigX = marginX + contentW * 0.24;
    const rightSigX = marginX + contentW * 0.76;
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'normal');
    doc.text('Mengetahui,', leftSigX, curY, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.text('Orang Tua / Wali Murid', leftSigX, curY + 4.2, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.text(`${kota}, ${formatTanggalIndonesia(tanggalRaport)}`, rightSigX, curY, {
      align: 'center',
    });
    doc.setFont('helvetica', 'bold');
    doc.text('Guru Tahfidz Pembimbing', rightSigX, curY + 4.2, { align: 'center' });

    if (ttdGuru) {
      const fit = fitInBox(ttdGuru.width, ttdGuru.height, 34, 13);
      doc.addImage(
        ttdGuru.dataUrl,
        'PNG',
        rightSigX - fit.w / 2,
        curY + 6 + (13 - fit.h) / 2,
        fit.w,
        fit.h
      );
    }

    const row1NameY = curY + 23;
    doc.text('( ........................................ )', leftSigX, row1NameY, { align: 'center' });
    doc.text(guruNama, rightSigX, row1NameY, { align: 'center' });
    const guruNameW = Math.max(doc.getTextWidth(guruNama), 34);
    doc.setLineWidth(0.25);
    doc.line(rightSigX - guruNameW / 2, row1NameY + 0.9, rightSigX + guruNameW / 2, row1NameY + 0.9);
    if (guruNip) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text(`NIP. ${guruNip}`, rightSigX, row1NameY + 4.4, { align: 'center' });
    }

    // Kepala Madrasah centered below
    const row2Y = row1NameY + 10;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Mengetahui,', centerX, row2Y, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.text('Kepala Madrasah', centerX, row2Y + 4.2, { align: 'center' });

    if (ttdKepala) {
      const fit = fitInBox(ttdKepala.width, ttdKepala.height, 34, 13);
      doc.addImage(
        ttdKepala.dataUrl,
        'PNG',
        centerX - fit.w / 2,
        row2Y + 6 + (13 - fit.h) / 2,
        fit.w,
        fit.h
      );
    }

    const row2NameY = row2Y + 22;
    doc.text(kepalaNama, centerX, row2NameY, { align: 'center' });
    const kepalaNameW = Math.max(doc.getTextWidth(kepalaNama), 38);
    doc.line(centerX - kepalaNameW / 2, row2NameY + 0.9, centerX + kepalaNameW / 2, row2NameY + 0.9);
    if (kepalaNip) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text(`NIP. ${kepalaNip}`, centerX, row2NameY + 4.4, { align: 'center' });
    }
  });

  addPageFooters(
    doc,
    `Raport Tahfidz ${pengaturan.nama_instansi || 'MI Syuriyah Pebatan'} — Semester ${semesterLabel} ${tahunPelajaranLabel}`
  );
  doc.save(fileName);
}

export interface BelumKirimRow {
  nama: string;
  nis: string;
  nama_kelas: string;
  nama_guru_tahfidz: string;
  nama_wali: string;
  no_hp_wali: string;
  catatan?: string;
}

export interface BelumKirimExportOptions {
  pengaturan: Record<string, string>;
  judulPeriode: string;
  rentangLabel: string;
  filterKelasLabel: string;
  filterAktivitasLabel: string;
  totalSiswa: number;
  sudahKirim: number;
  belumKirim: number;
  rows: BelumKirimRow[];
  namaPenandatangan?: string;
  fileName?: string;
}

export async function exportBelumKirimPdf(options: BelumKirimExportOptions): Promise<void> {
  const {
    pengaturan,
    judulPeriode,
    rentangLabel,
    filterKelasLabel,
    filterAktivitasLabel,
    totalSiswa,
    sudahKirim,
    belumKirim,
    rows,
    namaPenandatangan,
  } = options;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentW = pageW - marginX * 2;
  const centerX = pageW / 2;

  const [logoKiri, logoKanan, ttdKepala] = await Promise.all([
    loadImageAsset(pengaturan.kop_logo_kiri_url || pengaturan.logo_url || ''),
    loadImageAsset(pengaturan.kop_logo_kanan_url || ''),
    loadImageAsset(pengaturan.ttd_kepala_url || ''),
  ]);

  let y = drawKopSuratPdf(doc, pengaturan, logoKiri, logoKanan, marginX, 10) + 6;

  // Document Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(6, 78, 59);
  doc.text('LAPORAN SISWA BELUM MENGIRIMKAN HAFALAN RUMAH / MUROJAAH', centerX, y, { align: 'center' });
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`${judulPeriode} · ${rentangLabel}`, centerX, y, { align: 'center' });
  y += 4.5;
  doc.setFontSize(8.5);
  doc.text(`Kelas: ${filterKelasLabel}  |  Jenis Kegiatan: ${filterAktivitasLabel}`, centerX, y, {
    align: 'center',
  });
  y += 6;

  // KPI Strip
  const boxGap = 3;
  const boxW = (contentW - boxGap * 3) / 4;
  const persen = totalSiswa > 0 ? Math.round((sudahKirim / totalSiswa) * 100) : 0;
  const kpis = [
    { label: 'TOTAL SISWA', val: String(totalSiswa), color: [15, 23, 42] as [number, number, number], bg: [248, 250, 252] as [number, number, number] },
    { label: 'SUDAH MENGIRIM', val: String(sudahKirim), color: [6, 95, 70] as [number, number, number], bg: [236, 253, 245] as [number, number, number] },
    { label: 'BELUM MENGIRIM', val: String(belumKirim), color: [185, 28, 28] as [number, number, number], bg: [254, 242, 242] as [number, number, number] },
    { label: 'PARTISIPASI', val: `${persen}%`, color: [146, 64, 14] as [number, number, number], bg: [255, 251, 235] as [number, number, number] },
  ];

  kpis.forEach((k, idx) => {
    const bx = marginX + idx * (boxW + boxGap);
    doc.setFillColor(k.bg[0], k.bg[1], k.bg[2]);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.roundedRect(bx, y, boxW, 13, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(k.label, bx + boxW / 2, y + 4.3, { align: 'center' });
    doc.setFontSize(11);
    doc.setTextColor(k.color[0], k.color[1], k.color[2]);
    doc.text(k.val, bx + boxW / 2, y + 10.2, { align: 'center' });
  });
  y += 17;

  // Table
  const tableBody =
    rows.length === 0
      ? [['-', 'Alhamdulillah, seluruh siswa telah mengirimkan laporan pada periode ini.', '-', '-', '-', '-', '']]
      : rows.map((r, i) => [
          String(i + 1),
          r.nama,
          r.nis || '-',
          r.nama_kelas || '-',
          r.nama_guru_tahfidz || '-',
          r.nama_wali ? `${r.nama_wali}${r.no_hp_wali ? `\n(${r.no_hp_wali})` : ''}` : r.no_hp_wali || '-',
          r.catatan || 'Belum mengirim',
        ]);

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['No', 'Nama Siswa', 'NIS', 'Kelas', 'Guru Tahfidz', 'Wali Murid / HP', 'Keterangan']],
    body: tableBody,
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 2.3,
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
      valign: 'middle',
    },
    headStyles: {
      fillColor: [6, 78, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
      fontSize: 8,
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center' },
      1: { cellWidth: 38, fontStyle: 'bold' },
      2: { cellWidth: 18, halign: 'center' },
      3: { cellWidth: 16, halign: 'center' },
      4: { cellWidth: 31 },
      5: { cellWidth: 40 },
      6: { cellWidth: 'auto', textColor: [185, 28, 28] },
    },
  });

  y = getLastAutoTableY(doc, y + 20) + 10;

  if (y + 34 > pageH - 14) {
    doc.addPage();
    y = 20;
  }

  // Signature block
  const kota = pengaturan.kota_surat || 'Brebes';
  const kepalaNama = pengaturan.kepala_madrasah || 'H. Ahmad Fauzi, S.Pd.I';
  const kepalaNip = pengaturan.nip_kepala_madrasah || '';
  const leftSigX = marginX + contentW * 0.24;
  const rightSigX = marginX + contentW * 0.76;

  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'normal');
  doc.text('Mengetahui,', leftSigX, y, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.text('Kepala Madrasah', leftSigX, y + 4.2, { align: 'center' });

  if (ttdKepala) {
    const fit = fitInBox(ttdKepala.width, ttdKepala.height, 34, 13);
    doc.addImage(ttdKepala.dataUrl, 'PNG', leftSigX - fit.w / 2, y + 6 + (13 - fit.h) / 2, fit.w, fit.h);
  }

  doc.setFont('helvetica', 'normal');
  doc.text(`${kota}, ${formatTanggalIndonesia(getLocalIsoToday())}`, rightSigX, y, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.text('Guru Tahfidz / Admin', rightSigX, y + 4.2, { align: 'center' });

  const nameY = y + 23;
  doc.text(kepalaNama, leftSigX, nameY, { align: 'center' });
  const kW = Math.max(doc.getTextWidth(kepalaNama), 36);
  doc.setLineWidth(0.25);
  doc.line(leftSigX - kW / 2, nameY + 0.8, leftSigX + kW / 2, nameY + 0.8);
  if (kepalaNip) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`NIP. ${kepalaNip}`, leftSigX, nameY + 4.2, { align: 'center' });
  }

  const signer = namaPenandatangan || '( .................................... )';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(signer, rightSigX, nameY, { align: 'center' });
  if (namaPenandatangan) {
    const sW = Math.max(doc.getTextWidth(signer), 36);
    doc.line(rightSigX - sW / 2, nameY + 0.8, rightSigX + sW / 2, nameY + 0.8);
  }

  addPageFooters(
    doc,
    `SIKHA MI ${pengaturan.nama_instansi || 'MI Syuriyah Pebatan'} — Laporan Belum Mengirim (${rentangLabel})`
  );

  const safeName =
    options.fileName ||
    `Laporan_Belum_Kirim_${safeFilePart(judulPeriode)}_${safeFilePart(filterKelasLabel)}_${safeFilePart(rentangLabel)}.pdf`;
  doc.save(safeName);
}

