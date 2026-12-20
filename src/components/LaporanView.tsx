import React, { useEffect, useMemo, useState } from 'react';
import {
  FileDown,
  FileSpreadsheet,
  Printer,
  RotateCcw,
  Eye,
  EyeOff,
  PenTool,
  Trash2,
  Calendar,
  FileText,
} from 'lucide-react';
import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatAppError } from '../lib/api';
import { exportLaporanWord } from '../lib/wordUtils';
import {
  fetchGuruList,
  fetchKelasList,
  fetchLaporanRumahList,
  fetchSetoranSekolahList,
  fetchSiswaList,
  fetchTargetHafalanList,
  formatRentangHafalan,
} from '../lib/firestoreService';
import type {
  AuthUser,
  GuruItem,
  KelasItem,
  LaporanRumahItem,
  SetoranSekolahItem,
  SiswaItem,
  TargetHafalanItem,
} from '../types';

interface LaporanViewProps {
  user: AuthUser;
  pengaturan: Record<string, string>;
}

type PeriodeMode = 'semua' | 'harian' | 'mingguan' | 'bulanan';
type JenisLaporanMode = 'keduanya' | 'setoran' | 'murojaah';

interface LoadedImageAsset {
  dataUrl: string;
  width: number;
  height: number;
}

async function loadImageAsset(src: string): Promise<LoadedImageAsset | null> {
  if (!src) return null;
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

function fitInBox(
  imgW: number,
  imgH: number,
  maxW: number,
  maxH: number
): { w: number; h: number } {
  const ratio = Math.min(maxW / imgW, maxH / imgH);
  return { w: imgW * ratio, h: imgH * ratio };
}

async function compressSignatureFile(file: File): Promise<string> {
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

function getLocalIsoToday(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatTanggalIndonesia(isoDate: string): string {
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

function formatTanggalDenganHariIndonesia(isoDate: string): string {
  if (!isoDate) return 'Semua Tanggal';
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function formatBulanIndonesia(ym: string): string {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return 'Semua Bulan';
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
}

function getWeekRangeFromDate(isoDate: string): { start: string; end: string; label: string } {
  const base = isoDate ? new Date(`${isoDate}T00:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) {
    const today = getLocalIsoToday();
    return { start: today, end: today, label: formatTanggalIndonesia(today) };
  }
  const day = base.getDay(); // 0 = Minggu, 1 = Senin, ..., 6 = Sabtu
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(base);
  monday.setDate(base.getDate() + diffToMonday);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const toIso = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${dd}`;
  };
  const start = toIso(monday);
  const end = toIso(sunday);
  return {
    start,
    end,
    label: `${formatTanggalIndonesia(start)} – ${formatTanggalIndonesia(end)}`,
  };
}

export const LaporanView: React.FC<LaporanViewProps> = ({ user, pengaturan }) => {
  const [siswas, setSiswas] = useState<SiswaItem[]>([]);
  const [kelases, setKelases] = useState<KelasItem[]>([]);
  const [gurus, setGurus] = useState<GuruItem[]>([]);
  const [allSekolah, setAllSekolah] = useState<SetoranSekolahItem[]>([]);
  const [allRumah, setAllRumah] = useState<LaporanRumahItem[]>([]);
  const [allTarget, setAllTarget] = useState<TargetHafalanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);
  const [error, setError] = useState('');

  const todayIso = useMemo(() => getLocalIsoToday(), []);

  // Filters
  const [siswaId, setSiswaId] = useState('');
  const [kelasId, setKelasId] = useState('');
  const [guruId, setGuruId] = useState('');
  const [periodeMode, setPeriodeMode] = useState<PeriodeMode>('semua');
  const [tanggalHari, setTanggalHari] = useState(todayIso);
  const [tanggalMinggu, setTanggalMinggu] = useState(todayIso);
  const [bulan, setBulan] = useState(() => todayIso.slice(0, 7));
  const [semester, setSemester] = useState('');
  const [tahunPelajaran, setTahunPelajaran] = useState('');

  // Report Content & Print/Signature Options
  const [jenisLaporan, setJenisLaporan] = useState<JenisLaporanMode>('keduanya');
  const [includeHafalanBaruRumah, setIncludeHafalanBaruRumah] = useState(true);
  const [showPrintConfig, setShowPrintConfig] = useState(true);
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [includeTarget, setIncludeTarget] = useState(true);
  const [tanggalSurat, setTanggalSurat] = useState(todayIso);
  const [customGuruNama, setCustomGuruNama] = useState('');
  const [customGuruNip, setCustomGuruNip] = useState('');
  const [ttdGuruDataUrl, setTtdGuruDataUrl] = useState('');

  const ttdStorageKey = useMemo(
    () => `sikha_ttd_guru_${user.guru_id || user.uid}`,
    [user.guru_id, user.uid]
  );

  useEffect(() => {
    try {
      const saved = localStorage.getItem(ttdStorageKey);
      if (saved) setTtdGuruDataUrl(saved);
    } catch {
      // ignore storage errors
    }
  }, [ttdStorageKey]);

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [sData, kData, gData, sekData, rumData, tgtData] = await Promise.all([
        fetchSiswaList(user),
        fetchKelasList(user),
        user.role === 'ADMIN' || user.role === 'GURU' ? fetchGuruList(user) : Promise.resolve([]),
        fetchSetoranSekolahList(user),
        fetchLaporanRumahList(user),
        fetchTargetHafalanList(user),
      ]);
      setSiswas(sData);
      setKelases(kData);
      setGurus(gData);
      setAllSekolah(sekData);
      setAllRumah(rumData);
      setAllTarget(tgtData);
    } catch (err) {
      setError(formatAppError(err, 'Gagal memuat data laporan.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [user]);

  const weekRange = useMemo(() => getWeekRangeFromDate(tanggalMinggu), [tanggalMinggu]);

  const periodeLabel = useMemo(() => {
    if (periodeMode === 'harian') {
      return `Harian (${formatTanggalDenganHariIndonesia(tanggalHari)})`;
    }
    if (periodeMode === 'mingguan') {
      return `Mingguan (${weekRange.label})`;
    }
    if (periodeMode === 'bulanan') {
      return `Bulanan (${formatBulanIndonesia(bulan)})`;
    }
    return 'Semua Periode';
  }, [periodeMode, tanggalHari, weekRange.label, bulan]);

  const report = useMemo(() => {
    const siswaMap = new Map(siswas.map((s) => [s.id, s]));

    const matchSiswa = (sId: string) => {
      if (siswaId && sId !== siswaId) return false;
      const sObj = siswaMap.get(sId);
      if (kelasId && sObj?.kelas_id !== kelasId) return false;
      if (guruId && sObj?.guru_tahfidz_id !== guruId) return false;
      return true;
    };

    const matchTanggal = (tgl: string) => {
      if (periodeMode === 'harian') {
        return tanggalHari ? tgl === tanggalHari : true;
      }
      if (periodeMode === 'mingguan') {
        return tgl >= weekRange.start && tgl <= weekRange.end;
      }
      if (periodeMode === 'bulanan') {
        return bulan ? tgl.startsWith(bulan) : true;
      }
      return true;
    };

    const filteredSekolah =
      jenisLaporan === 'murojaah'
        ? []
        : allSekolah.filter((r) => matchSiswa(r.siswa_id) && matchTanggal(r.tanggal));

    const filteredRumah =
      jenisLaporan === 'setoran'
        ? []
        : allRumah.filter((r) => {
            if (!matchSiswa(r.siswa_id)) return false;
            if (!matchTanggal(r.tanggal)) return false;
            if (jenisLaporan === 'murojaah' && !includeHafalanBaruRumah) {
              return r.jenis_kegiatan === 'Murojaah';
            }
            return true;
          });

    const filteredTarget = allTarget.filter((t) => {
      if (!matchSiswa(t.siswa_id)) return false;
      if (semester && t.semester !== semester) return false;
      if (
        tahunPelajaran &&
        !t.tahun_pelajaran.toLowerCase().includes(tahunPelajaran.toLowerCase())
      ) {
        return false;
      }
      return true;
    });

    return {
      sekolah: filteredSekolah,
      rumah: filteredRumah,
      target: filteredTarget,
    };
  }, [
    siswas,
    allSekolah,
    allRumah,
    allTarget,
    siswaId,
    kelasId,
    guruId,
    periodeMode,
    tanggalHari,
    weekRange,
    bulan,
    semester,
    tahunPelajaran,
    jenisLaporan,
    includeHafalanBaruRumah,
  ]);

  const handleResetFilters = () => {
    setSiswaId('');
    setKelasId('');
    setGuruId('');
    setPeriodeMode('semua');
    setTanggalHari(todayIso);
    setTanggalMinggu(todayIso);
    setBulan(todayIso.slice(0, 7));
    setSemester('');
    setTahunPelajaran('');
  };

  const showSekolahTable = jenisLaporan !== 'murojaah';
  const showRumahTable = jenisLaporan !== 'setoran';

  const documentTitle = useMemo(() => {
    if (jenisLaporan === 'setoran') return 'LAPORAN SETORAN HAFALAN SISWA';
    if (jenisLaporan === 'murojaah') {
      return includeHafalanBaruRumah
        ? 'LAPORAN MUROJAAH & HAFALAN RUMAH SISWA'
        : 'LAPORAN MUROJAAH HAFALAN SISWA';
    }
    return 'LAPORAN SETORAN HAFALAN & MUROJAAH SISWA';
  }, [jenisLaporan, includeHafalanBaruRumah]);

  const rumahTableHeading = useMemo(() => {
    if (jenisLaporan === 'murojaah' && !includeHafalanBaruRumah) {
      return 'Laporan Murojaah Hafalan Siswa';
    }
    return 'Laporan Hafalan Rumah & Murojaah';
  }, [jenisLaporan, includeHafalanBaruRumah]);

  const selectedSiswa = useMemo(
    () => (siswaId ? siswas.find((s) => s.id === siswaId) : siswas.length === 1 ? siswas[0] : undefined),
    [siswaId, siswas]
  );

  const selectedKelas = useMemo(
    () => (kelasId ? kelases.find((k) => k.id === kelasId) : undefined),
    [kelasId, kelases]
  );

  // Resolve Guru Pengampu Tahfidz automatically from filter / student / logged-in user
  const resolvedGuru = useMemo(() => {
    const byId = (id?: string | null) => (id ? gurus.find((g) => g.id === id) : undefined);

    let autoNama = '';
    let autoNip = '';

    if (guruId) {
      const g = byId(guruId);
      if (g) {
        autoNama = g.nama;
        autoNip = g.nip || '';
      }
    } else if (selectedSiswa?.guru_tahfidz_id || selectedSiswa?.nama_guru_tahfidz) {
      const g = byId(selectedSiswa.guru_tahfidz_id);
      autoNama = g?.nama || selectedSiswa.nama_guru_tahfidz || '';
      autoNip = g?.nip || '';
    } else if (user.role === 'GURU') {
      const g = byId(user.guru_id);
      autoNama = g?.nama || user.nama_lengkap;
      autoNip = g?.nip || '';
    } else if (report.sekolah.length > 0) {
      const uniqueNames = Array.from(
        new Set(
          report.sekolah
            .map((r) => r.nama_guru)
            .filter((name): name is string => typeof name === 'string' && name.trim().length > 0)
        )
      );
      if (uniqueNames.length === 1) {
        autoNama = uniqueNames[0];
        const g = gurus.find((item) => item.nama === autoNama);
        autoNip = g?.nip || '';
      }
    }

    return {
      nama: customGuruNama.trim() || autoNama,
      nip: customGuruNip.trim() || autoNip,
      autoNama,
      autoNip,
    };
  }, [guruId, selectedSiswa, user, gurus, report.sekolah, customGuruNama, customGuruNip]);

  const kopLines = useMemo(() => {
    const raw =
      pengaturan.kop_dokumen || `${pengaturan.nama_instansi || 'MI Syuriyah Pebatan'}`;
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
  }, [pengaturan.kop_dokumen, pengaturan.nama_instansi, pengaturan.alamat_instansi]);

  const rataNilaiSekolah = useMemo(() => {
    if (report.sekolah.length === 0) return null;
    const total = report.sekolah.reduce((acc, r) => acc + (Number(r.nilai) || 0), 0);
    return (total / report.sekolah.length).toFixed(1);
  }, [report.sekolah]);

  const totalDurasiRumah = useMemo(
    () => report.rumah.reduce((acc, r) => acc + (Number(r.durasi_menit) || 0), 0),
    [report.rumah]
  );

  const summaryDataText = useMemo(() => {
    const parts: string[] = [];
    if (showSekolahTable) {
      parts.push(
        `${report.sekolah.length} Setoran Sekolah${
          rataNilaiSekolah ? ` (Rata-rata ${rataNilaiSekolah})` : ''
        }`
      );
    }
    if (showRumahTable) {
      const label =
        jenisLaporan === 'murojaah' && !includeHafalanBaruRumah ? 'Murojaah' : 'Laporan Rumah';
      parts.push(
        `${report.rumah.length} ${label}${totalDurasiRumah > 0 ? ` (${totalDurasiRumah} mnt)` : ''}`
      );
    }
    return parts.join(' · ') || '-';
  }, [
    showSekolahTable,
    showRumahTable,
    report.sekolah.length,
    report.rumah.length,
    rataNilaiSekolah,
    totalDurasiRumah,
    jenisLaporan,
    includeHafalanBaruRumah,
  ]);

  const formattedTanggalSurat = useMemo(
    () => formatTanggalIndonesia(tanggalSurat),
    [tanggalSurat]
  );

  const handleUploadTtdGuru = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('Ukuran gambar tanda tangan maksimal 5 MB.');
      input.value = '';
      return;
    }
    try {
      setError('');
      const dataUrl = await compressSignatureFile(file);
      setTtdGuruDataUrl(dataUrl);
      try {
        localStorage.setItem(ttdStorageKey, dataUrl);
      } catch {
        // ignore quota errors
      }
    } catch (err) {
      setError(formatAppError(err, 'Gagal memproses gambar tanda tangan.'));
    } finally {
      input.value = '';
    }
  };

  const handleClearTtdGuru = () => {
    setTtdGuruDataUrl('');
    try {
      localStorage.removeItem(ttdStorageKey);
    } catch {
      // ignore
    }
  };

  const fileSlug = useMemo(() => {
    const jenisPart =
      jenisLaporan === 'setoran'
        ? 'Setoran'
        : jenisLaporan === 'murojaah'
        ? 'Murojaah'
        : 'Setoran_Murojaah';
    const periodePart =
      periodeMode === 'harian'
        ? `Harian_${tanggalHari}`
        : periodeMode === 'mingguan'
        ? `Mingguan_${weekRange.start}`
        : periodeMode === 'bulanan'
        ? `Bulanan_${bulan}`
        : todayIso;
    return `${jenisPart}_${periodePart}`;
  }, [jenisLaporan, periodeMode, tanggalHari, weekRange.start, bulan, todayIso]);

  const exportExcel = async () => {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'SIKHA MI — MI Syuriyah Pebatan';

    if (showSekolahTable) {
      const s1 = wb.addWorksheet('Setoran Sekolah');
      s1.columns = [
        { header: 'Tanggal', key: 'tanggal', width: 14 },
        { header: 'Nama Siswa', key: 'nama_siswa', width: 26 },
        { header: 'Kelas', key: 'nama_kelas', width: 10 },
        { header: 'Guru Tahfidz', key: 'nama_guru', width: 26 },
        { header: 'Kategori', key: 'kategori', width: 20 },
        { header: 'Materi Hafalan', key: 'judul_hafalan', width: 26 },
        { header: 'Ayat / Halaman', key: 'ayat', width: 16 },
        { header: 'Nilai', key: 'nilai', width: 10 },
        { header: 'Predikat', key: 'predikat', width: 16 },
        { header: 'Catatan', key: 'catatan', width: 32 },
      ];
      report.sekolah.forEach((r) =>
        s1.addRow({
          ...r,
          nama_siswa: r.nama_siswa || '-',
          nama_kelas: r.nama_kelas || '-',
          nama_guru: r.nama_guru || '-',
          kategori: r.kategori || '-',
          judul_hafalan: r.judul_hafalan || '-',
          ayat: formatRentangHafalan(r.ayat_awal, r.ayat_akhir, r.kategori, r.judul_hafalan),
        })
      );
    }

    if (showRumahTable) {
      const s2 = wb.addWorksheet(
        jenisLaporan === 'murojaah' && !includeHafalanBaruRumah
          ? 'Murojaah Siswa'
          : 'Hafalan Rumah & Murojaah'
      );
      s2.columns = [
        { header: 'Tanggal', key: 'tanggal', width: 14 },
        { header: 'Jenis', key: 'jenis_kegiatan', width: 16 },
        { header: 'Nama Siswa', key: 'nama_siswa', width: 26 },
        { header: 'Kelas', key: 'nama_kelas', width: 10 },
        { header: 'Kategori', key: 'kategori', width: 20 },
        { header: 'Materi Hafalan', key: 'judul_hafalan', width: 26 },
        { header: 'Ayat / Halaman', key: 'ayat', width: 16 },
        { header: 'Durasi (Menit)', key: 'durasi_menit', width: 14 },
        { header: 'Status Siswa', key: 'status_aktivitas', width: 22 },
        { header: 'Evaluasi Guru', key: 'status_evaluasi', width: 20 },
        { header: 'Nilai Evaluasi', key: 'nilai_evaluasi', width: 14 },
        { header: 'Catatan Guru', key: 'catatan_guru', width: 32 },
      ];
      report.rumah.forEach((r) =>
        s2.addRow({
          ...r,
          nama_siswa: r.nama_siswa || '-',
          nama_kelas: r.nama_kelas || '-',
          kategori: r.kategori || '-',
          judul_hafalan: r.judul_hafalan || '-',
          ayat: formatRentangHafalan(r.ayat_awal, r.ayat_akhir, r.kategori, r.judul_hafalan),
          nilai_evaluasi: r.nilai_evaluasi ?? '-',
        })
      );
    }

    if (includeTarget) {
      const s3 = wb.addWorksheet('Target Hafalan');
      s3.columns = [
        { header: 'Nama Siswa', key: 'nama_siswa', width: 26 },
        { header: 'Kelas', key: 'nama_kelas', width: 10 },
        { header: 'Kategori', key: 'kategori', width: 20 },
        { header: 'Materi', key: 'judul_hafalan', width: 26 },
        { header: 'Ayat / Halaman', key: 'ayat', width: 16 },
        { header: 'Semester', key: 'semester', width: 12 },
        { header: 'Tahun Pelajaran', key: 'tahun_pelajaran', width: 16 },
        { header: 'Batas Waktu', key: 'batas_waktu', width: 14 },
        { header: 'Status', key: 'status', width: 14 },
      ];
      report.target.forEach((t) =>
        s3.addRow({
          ...t,
          nama_siswa: t.nama_siswa || '-',
          nama_kelas: t.nama_kelas || '-',
          kategori: t.kategori || '-',
          judul_hafalan: t.judul_hafalan || '-',
          ayat: formatRentangHafalan(t.ayat_awal, t.ayat_akhir, t.kategori, t.judul_hafalan),
        })
      );
    }

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Laporan_SIKHA_MI_${fileSlug}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportWord = async () => {
    setExportingWord(true);
    setError('');
    try {
      const subtitleText = `Tahun Pelajaran: ${
        tahunPelajaran || pengaturan.tahun_pelajaran_aktif || 'Semua'
      }  |  Semester: ${semester || pengaturan.semester_aktif || 'Semua'}  |  Periode: ${periodeLabel}`;
      await exportLaporanWord({
        pengaturan,
        orientation,
        documentTitle,
        subtitleText,
        siswaLabel: selectedSiswa
          ? `${selectedSiswa.nama} (${selectedSiswa.nis || '-'})`
          : 'Semua Siswa',
        kelasLabel: selectedKelas
          ? `Kelas ${selectedKelas.nama_kelas}`
          : selectedSiswa?.nama_kelas
          ? `Kelas ${selectedSiswa.nama_kelas}`
          : 'Semua Kelas',
        guruLabel: resolvedGuru.nama || 'Semua Guru Tahfidz',
        summaryDataText,
        showSekolahTable,
        showRumahTable,
        rumahTableHeading,
        includeTarget,
        sekolahRows: report.sekolah,
        rumahRows: report.rumah,
        targetRows: report.target,
        tanggalSurat,
        guruNama: resolvedGuru.nama || '',
        guruNip: resolvedGuru.nip || '',
        ttdGuruDataUrl: ttdGuruDataUrl || '',
        fileName: `Laporan_SIKHA_MI_${fileSlug}.docx`,
      });
    } catch (err) {
      setError(formatAppError(err, 'Gagal membuat dokumen Word (.docx).'));
    } finally {
      setExportingWord(false);
    }
  };

  const exportPDF = async () => {
    setExportingPdf(true);
    setError('');
    try {
      const [logoKiri, logoKanan, ttdKepala, ttdGuru] = await Promise.all([
        loadImageAsset(pengaturan.kop_logo_kiri_url || ''),
        loadImageAsset(pengaturan.kop_logo_kanan_url || ''),
        loadImageAsset(pengaturan.ttd_kepala_url || ''),
        loadImageAsset(ttdGuruDataUrl || ''),
      ]);

      const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const marginX = 14;
      const contentW = pageW - marginX * 2;
      const centerX = pageW / 2;

      // 1. KOP SURAT (Logo Kiri - Teks Tengah - Logo Kanan)
      const kopTopY = 10;
      const logoBoxSize = 20;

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
          doc.setFontSize(8.5);
          doc.setTextColor(51, 65, 85);
        } else if (isTopSub) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(10);
          doc.setTextColor(15, 23, 42);
        } else {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(12.5);
          doc.setTextColor(6, 78, 59);
        }
        const wrapped = doc.splitTextToSize(isLast ? line : line.toUpperCase(), textMaxW) as string[];
        wrapped.forEach((wLine) => {
          doc.text(wLine, centerX, textY, { align: 'center' });
          textY += isLast ? 4 : 5;
        });
      });

      const ruleY = Math.max(kopTopY + logoBoxSize + 2, textY + 1);
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.9);
      doc.line(marginX, ruleY, pageW - marginX, ruleY);
      doc.setLineWidth(0.3);
      doc.line(marginX, ruleY + 1.2, pageW - marginX, ruleY + 1.2);

      // 2. JUDUL DOKUMEN & IDENTITAS FILTER
      let curY = ruleY + 8;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text(documentTitle, centerX, curY, { align: 'center' });

      curY += 5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      const subtitleText = `Tahun Pelajaran: ${
        tahunPelajaran || pengaturan.tahun_pelajaran_aktif || 'Semua'
      }  |  Semester: ${semester || pengaturan.semester_aktif || 'Semua'}  |  Periode: ${periodeLabel}`;
      doc.text(subtitleText, centerX, curY, { align: 'center' });

      curY += 6;
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      const colRightX = marginX + contentW * 0.52;
      doc.text(
        `Siswa : ${selectedSiswa ? `${selectedSiswa.nama} (${selectedSiswa.nis || '-'})` : 'Semua Siswa'}`,
        marginX,
        curY
      );
      doc.text(
        `Guru Pengampu : ${resolvedGuru.nama || 'Semua Guru Tahfidz'}`,
        colRightX,
        curY
      );
      curY += 4.5;
      doc.text(
        `Kelas : ${
          selectedKelas
            ? `Kelas ${selectedKelas.nama_kelas}`
            : selectedSiswa?.nama_kelas
            ? `Kelas ${selectedSiswa.nama_kelas}`
            : 'Semua Kelas'
        }`,
        marginX,
        curY
      );
      doc.text(`Ringkasan : ${summaryDataText}`, colRightX, curY);

      curY += 7;
      let sectionNo = 1;

      // 3. TABEL SETORAN SEKOLAH
      if (showSekolahTable) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(15, 23, 42);
        doc.text(
          `${sectionNo++}. Riwayat Setoran Hafalan Sekolah (${report.sekolah.length})`,
          marginX,
          curY
        );

        autoTable(doc, {
          startY: curY + 2.5,
          margin: { left: marginX, right: marginX },
          head: [['No', 'Tanggal', 'Siswa', 'Kelas', 'Materi', 'Ayat / Hal.', 'Nilai', 'Predikat', 'Guru']],
          body:
            report.sekolah.length > 0
              ? report.sekolah.map((r, i) => [
                  String(i + 1),
                  r.tanggal,
                  r.nama_siswa || '-',
                  r.nama_kelas || '-',
                  r.judul_hafalan || '-',
                  formatRentangHafalan(r.ayat_awal, r.ayat_akhir, r.kategori, r.judul_hafalan),
                  String(r.nilai),
                  r.predikat,
                  r.nama_guru || '-',
                ])
              : [['-', '-', 'Tidak ada data setoran sekolah pada filter terpilih.', '', '', '', '', '', '']],
          styles: { fontSize: 7.5, cellPadding: 2, lineColor: [203, 213, 225], lineWidth: 0.15 },
          headStyles: { fillColor: [4, 120, 87], textColor: 255, fontStyle: 'bold' },
          columnStyles: {
            0: { halign: 'center', cellWidth: 9 },
            6: { halign: 'right', cellWidth: 12 },
          },
        });

        curY =
          ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? curY) + 8;
      }

      // 4. TABEL HAFALAN RUMAH & MUROJAAH
      if (showRumahTable) {
        if (curY > pageH - 40) {
          doc.addPage();
          curY = 16;
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(15, 23, 42);
        doc.text(`${sectionNo++}. ${rumahTableHeading} (${report.rumah.length})`, marginX, curY);

        autoTable(doc, {
          startY: curY + 2.5,
          margin: { left: marginX, right: marginX },
          head: [['No', 'Tanggal', 'Jenis', 'Siswa', 'Materi', 'Durasi', 'Status Siswa', 'Evaluasi Guru', 'Nilai']],
          body:
            report.rumah.length > 0
              ? report.rumah.map((r, i) => [
                  String(i + 1),
                  r.tanggal,
                  r.jenis_kegiatan,
                  r.nama_siswa || '-',
                  `${r.judul_hafalan || '-'} (${formatRentangHafalan(
                    r.ayat_awal,
                    r.ayat_akhir,
                    r.kategori,
                    r.judul_hafalan
                  )})`,
                  `${r.durasi_menit} mnt`,
                  r.status_aktivitas,
                  r.status_evaluasi,
                  r.nilai_evaluasi !== null ? String(r.nilai_evaluasi) : '-',
                ])
              : [['-', '-', 'Tidak ada data pada filter terpilih.', '', '', '', '', '', '']],
          styles: { fontSize: 7.5, cellPadding: 2, lineColor: [203, 213, 225], lineWidth: 0.15 },
          headStyles: { fillColor: [180, 83, 9], textColor: 255, fontStyle: 'bold' },
          columnStyles: {
            0: { halign: 'center', cellWidth: 9 },
            8: { halign: 'right', cellWidth: 12 },
          },
        });

        curY =
          ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? curY) + 8;
      }

      // 5. TABEL TARGET HAFALAN (OPSIONAL)
      if (includeTarget) {
        if (curY > pageH - 40) {
          doc.addPage();
          curY = 16;
        }
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(15, 23, 42);
        doc.text(`${sectionNo++}. Target Hafalan Semester (${report.target.length})`, marginX, curY);

        autoTable(doc, {
          startY: curY + 2.5,
          margin: { left: marginX, right: marginX },
          head: [['No', 'Siswa', 'Kelas', 'Kategori', 'Materi', 'Ayat / Hal.', 'Periode', 'Status']],
          body:
            report.target.length > 0
              ? report.target.map((t, i) => [
                  String(i + 1),
                  t.nama_siswa || '-',
                  t.nama_kelas || '-',
                  t.kategori || '-',
                  t.judul_hafalan || '-',
                  formatRentangHafalan(t.ayat_awal, t.ayat_akhir, t.kategori, t.judul_hafalan),
                  `${t.semester} ${t.tahun_pelajaran}`,
                  t.status,
                ])
              : [['-', 'Tidak ada target hafalan pada filter terpilih.', '', '', '', '', '', '']],
          styles: { fontSize: 7.5, cellPadding: 2, lineColor: [203, 213, 225], lineWidth: 0.15 },
          headStyles: { fillColor: [30, 64, 175], textColor: 255, fontStyle: 'bold' },
          columnStyles: {
            0: { halign: 'center', cellWidth: 9 },
          },
        });

        curY =
          ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ??
            curY) + 10;
      } else {
        curY += 2;
      }

      // 6. BLOK TANDA TANGAN RESMI (KEPALA MADRASAH & GURU PENGAMPU)
      const sigBlockH = 44;
      if (curY + sigBlockH > pageH - 10) {
        doc.addPage();
        curY = 18;
      }

      const leftSigCenter = marginX + contentW * 0.24;
      const rightSigCenter = marginX + contentW * 0.76;
      const kota = pengaturan.kota_surat || 'Brebes';

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);

      doc.text('Mengetahui,', leftSigCenter, curY, { align: 'center' });
      doc.text('Kepala Madrasah,', leftSigCenter, curY + 4.5, { align: 'center' });

      doc.text(`${kota}, ${formattedTanggalSurat}`, rightSigCenter, curY, { align: 'center' });
      doc.text('Guru Pengampu Tahfidz,', rightSigCenter, curY + 4.5, { align: 'center' });

      const sigImgTopY = curY + 7;
      if (ttdKepala) {
        const fit = fitInBox(ttdKepala.width, ttdKepala.height, 38, 16);
        doc.addImage(
          ttdKepala.dataUrl,
          'PNG',
          leftSigCenter - fit.w / 2,
          sigImgTopY + (16 - fit.h) / 2,
          fit.w,
          fit.h
        );
      }
      if (ttdGuru) {
        const fit = fitInBox(ttdGuru.width, ttdGuru.height, 38, 16);
        doc.addImage(
          ttdGuru.dataUrl,
          'PNG',
          rightSigCenter - fit.w / 2,
          sigImgTopY + (16 - fit.h) / 2,
          fit.w,
          fit.h
        );
      }

      const nameY = curY + 27;
      const kepalaNama = pengaturan.kepala_madrasah || '........................................';
      const guruNama = resolvedGuru.nama || '........................................';

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text(kepalaNama, leftSigCenter, nameY, { align: 'center' });
      doc.text(guruNama, rightSigCenter, nameY, { align: 'center' });

      const leftNameW = Math.max(doc.getTextWidth(kepalaNama), 34);
      const rightNameW = Math.max(doc.getTextWidth(guruNama), 34);
      doc.setLineWidth(0.25);
      doc.line(leftSigCenter - leftNameW / 2, nameY + 1, leftSigCenter + leftNameW / 2, nameY + 1);
      doc.line(rightSigCenter - rightNameW / 2, nameY + 1, rightSigCenter + rightNameW / 2, nameY + 1);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      if (pengaturan.nip_kepala_madrasah) {
        doc.text(`NIP. ${pengaturan.nip_kepala_madrasah}`, leftSigCenter, nameY + 5, {
          align: 'center',
        });
      }
      if (resolvedGuru.nip) {
        doc.text(`NIP. ${resolvedGuru.nip}`, rightSigCenter, nameY + 5, { align: 'center' });
      }

      doc.save(`Laporan_SIKHA_MI_${fileSlug}.pdf`);
    } catch (err) {
      setError(formatAppError(err, 'Gagal membuat dokumen PDF.'));
    } finally {
      setExportingPdf(false);
    }
  };

  let visibleTableNo = 1;

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 no-print">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Laporan &amp; Cetak Dokumen Resmi</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Cetak laporan harian, mingguan, atau bulanan untuk Setoran, Murojaah, atau keduanya lengkap dengan kop surat dan tanda tangan resmi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowPrintConfig((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {showPrintConfig ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            {showPrintConfig ? 'Sembunyikan Opsi Cetak' : 'Opsi Kop & Tanda Tangan'}
          </button>
          <button
            type="button"
            onClick={exportExcel}
            className="inline-flex items-center gap-2 rounded-lg border border-emerald-700 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Ekspor Excel (.xlsx)
          </button>
          <button
            type="button"
            disabled={exportingWord}
            onClick={exportWord}
            className="inline-flex items-center gap-2 rounded-lg border border-blue-700 bg-white px-3.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-60 cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            {exportingWord ? 'Menyiapkan Word...' : 'Unduh Word (.docx)'}
          </button>
          <button
            type="button"
            disabled={exportingPdf}
            onClick={exportPDF}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            {exportingPdf ? 'Menyiapkan PDF...' : 'Unduh PDF Resmi'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Cetak Dokumen
          </button>
        </div>
      </div>

      {/* Filters & Period + Report Type Controls */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4 no-print">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pb-3 border-b border-slate-100">
          {/* Pilihan Jenis Laporan: Setoran / Murojaah / Keduanya */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              Pilihan Isi Laporan
            </label>
            <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-slate-100 p-1">
              {(
                [
                  ['keduanya', 'Setoran & Murojaah'],
                  ['setoran', 'Setoran Saja'],
                  ['murojaah', 'Murojaah Saja'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setJenisLaporan(val)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    jenisLaporan === val
                      ? 'bg-emerald-700 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {jenisLaporan === 'murojaah' && (
              <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeHafalanBaruRumah}
                  onChange={(e) => setIncludeHafalanBaruRumah(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span>Sertakan juga kegiatan &ldquo;Hafalan Baru&rdquo; di rumah</span>
              </label>
            )}
          </div>

          {/* Pilihan Periode: Semua / Per Hari / Per Minggu / Per Bulan */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Calendar className="w-3.5 h-3.5 text-emerald-700" />
              <span>Periode Laporan Cetak</span>
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1 flex-1">
                {(
                  [
                    ['semua', 'Semua'],
                    ['harian', 'Per Hari'],
                    ['mingguan', 'Per Minggu'],
                    ['bulanan', 'Per Bulan'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setPeriodeMode(mode)}
                    className={`rounded-md px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      periodeMode === mode
                        ? 'bg-emerald-700 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {periodeMode === 'harian' && (
                <input
                  type="date"
                  value={tanggalHari}
                  onChange={(e) => setTanggalHari(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-800"
                />
              )}

              {periodeMode === 'mingguan' && (
                <input
                  type="date"
                  value={tanggalMinggu}
                  onChange={(e) => setTanggalMinggu(e.target.value)}
                  title="Pilih salah satu tanggal dalam minggu yang ingin dicetak"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-800"
                />
              )}

              {periodeMode === 'bulanan' && (
                <input
                  type="month"
                  value={bulan}
                  onChange={(e) => setBulan(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-800"
                />
              )}
            </div>
            {periodeMode === 'mingguan' && (
              <p className="text-[11px] text-emerald-800 font-medium">
                Rentang Pekan (Senin–Minggu): {weekRange.label}
              </p>
            )}
          </div>
        </div>

        {/* Filter Siswa / Kelas / Guru / Semester / TP */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          {user.role !== 'SISWA' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Per Siswa</label>
              <select
                value={siswaId}
                onChange={(e) => setSiswaId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              >
                <option value="">Semua Siswa</option>
                {siswas.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nama}
                  </option>
                ))}
              </select>
            </div>
          )}
          {user.role !== 'SISWA' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Per Kelas</label>
              <select
                value={kelasId}
                onChange={(e) => setKelasId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              >
                <option value="">Semua Kelas</option>
                {kelases.map((k) => (
                  <option key={k.id} value={k.id}>
                    Kelas {k.nama_kelas}
                  </option>
                ))}
              </select>
            </div>
          )}
          {user.role === 'ADMIN' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Per Guru Tahfidz
              </label>
              <select
                value={guruId}
                onChange={(e) => setGuruId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              >
                <option value="">Semua Guru</option>
                {gurus.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nama}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Semester Target</label>
            <select
              value={semester}
              onChange={(e) => setSemester(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
            >
              <option value="">Semua Semester</option>
              <option value="Ganjil">Ganjil</option>
              <option value="Genap">Genap</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Tahun Pelajaran
            </label>
            <input
              type="text"
              placeholder="2026/2027"
              value={tahunPelajaran}
              onChange={(e) => setTahunPelajaran(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
            />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={handleResetFilters}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Filter
            </button>
          </div>
        </div>
      </div>

      {/* Print & Signature Config Panel */}
      {showPrintConfig && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4 no-print">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-2.5">
            <div className="flex items-center gap-2">
              <PenTool className="w-4 h-4 text-emerald-700" />
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                Pengaturan Dokumen Cetak &amp; Penandatanganan
              </h3>
            </div>
            {user.role === 'ADMIN' &&
              (!pengaturan.kop_logo_kiri_url || !pengaturan.kop_logo_kanan_url) && (
                <p className="text-[11px] text-amber-700">
                  Logo kop kiri/kanan dapat diunggah di menu <strong>Pengaturan Aplikasi</strong>.
                </p>
              )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Orientasi PDF
              </label>
              <select
                value={orientation}
                onChange={(e) =>
                  setOrientation(e.target.value === 'landscape' ? 'landscape' : 'portrait')
                }
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              >
                <option value="portrait">Portrait (Berdiri — A4)</option>
                <option value="landscape">Landscape (Mendatar — A4)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Tanggal Pengesahan
              </label>
              <input
                type="date"
                value={tanggalSurat}
                onChange={(e) => setTanggalSurat(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Nama Guru Pengampu (Kanan)
              </label>
              <input
                type="text"
                value={customGuruNama}
                onChange={(e) => setCustomGuruNama(e.target.value)}
                placeholder={resolvedGuru.autoNama || 'Otomatis / ketik nama guru'}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                NIP / NIY Guru (Opsional)
              </label>
              <input
                type="text"
                value={customGuruNip}
                onChange={(e) => setCustomGuruNip(e.target.value)}
                placeholder={resolvedGuru.autoNip || 'Opsional'}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                TTD Digital Guru (Opsional)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleUploadTtdGuru}
                  className="w-full text-[11px] text-slate-600 file:mr-2 file:py-1.5 file:px-2.5 file:rounded-lg file:border-0 file:text-[11px] file:font-semibold file:bg-emerald-50 file:text-emerald-800 hover:file:bg-emerald-100 cursor-pointer"
                />
                {ttdGuruDataUrl && (
                  <button
                    type="button"
                    onClick={handleClearTtdGuru}
                    title="Hapus tanda tangan guru"
                    className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeTarget}
                onChange={(e) => setIncludeTarget(e.target.checked)}
                className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
              />
              <span>Sertakan tabel Target Hafalan Semester dalam dokumen cetak &amp; PDF</span>
            </label>
            <p className="text-[11px] text-slate-500">
              Kepala Madrasah: <strong>{pengaturan.kepala_madrasah || '-'}</strong>
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 no-print">
          {error}
        </div>
      )}

      {/* Printable Official A4 Document Sheet */}
      <div
        className={`print-sheet rounded-xl border border-slate-200 bg-white shadow-sm mx-auto p-6 sm:p-8 space-y-6 ${
          orientation === 'landscape' ? 'max-w-[1120px]' : 'max-w-[860px]'
        }`}
      >
        {/* KOP SURAT RESMI (LOGO KIRI - TEKS TENGAH - LOGO KANAN) */}
        <div className="break-inside-avoid flex items-center justify-between gap-4 border-b-4 border-double border-slate-900 pb-3.5">
          <div className="w-16 h-16 sm:w-20 sm:h-20 flex items-center justify-center shrink-0">
            {pengaturan.kop_logo_kiri_url ? (
              <img
                src={pengaturan.kop_logo_kiri_url}
                alt="Logo Kiri Madrasah"
                className="max-w-full max-h-full object-contain"
              />
            ) : (
              <div className="no-print w-16 h-16 rounded-lg border border-dashed border-slate-200 flex items-center justify-center text-[10px] text-slate-400 text-center px-1">
                Logo Kiri
              </div>
            )}
          </div>

          <div className="flex-1 text-center space-y-0.5 min-w-0">
            {kopLines.map((line, i) => {
              const isLast = i === kopLines.length - 1 && kopLines.length > 1;
              const isTopSub = i === 0 && kopLines.length > 2;
              return (
                <p
                  key={i}
                  className={
                    isLast
                      ? 'text-[11px] sm:text-xs text-slate-700 leading-snug'
                      : isTopSub
                      ? 'text-xs sm:text-sm font-bold uppercase tracking-wide text-slate-800 leading-snug'
                      : 'text-sm sm:text-base font-extrabold uppercase tracking-wide text-emerald-950 leading-snug'
                  }
                >
                  {line}
                </p>
              );
            })}
          </div>

          <div className="w-16 h-16 sm:w-20 sm:h-20 flex items-center justify-center shrink-0">
            {pengaturan.kop_logo_kanan_url ? (
              <img
                src={pengaturan.kop_logo_kanan_url}
                alt="Logo Kanan Madrasah"
                className="max-w-full max-h-full object-contain"
              />
            ) : (
              <div className="no-print w-16 h-16 rounded-lg border border-dashed border-slate-200 flex items-center justify-center text-[10px] text-slate-400 text-center px-1">
                Logo Kanan
              </div>
            )}
          </div>
        </div>

        {/* JUDUL DOKUMEN & RINGKASAN FILTER */}
        <div className="break-inside-avoid space-y-3">
          <div className="text-center space-y-1">
            <h1 className="text-sm sm:text-base font-bold uppercase tracking-wide text-slate-900">
              {documentTitle}
            </h1>
            <p className="text-xs text-slate-600">
              Tahun Pelajaran {tahunPelajaran || pengaturan.tahun_pelajaran_aktif || '2026/2027'} ·
              Semester {semester || pengaturan.semester_aktif || 'Semua'} · Periode {periodeLabel}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1 rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs">
            <div className="flex justify-between sm:justify-start gap-2">
              <span className="text-slate-500 min-w-[104px]">Nama Siswa</span>
              <span className="font-semibold text-slate-900">
                : {selectedSiswa ? `${selectedSiswa.nama} (${selectedSiswa.nis || '-'})` : 'Semua Siswa'}
              </span>
            </div>
            <div className="flex justify-between sm:justify-start gap-2">
              <span className="text-slate-500 min-w-[104px]">Guru Pengampu</span>
              <span className="font-semibold text-slate-900">
                : {resolvedGuru.nama || 'Semua Guru Tahfidz'}
              </span>
            </div>
            <div className="flex justify-between sm:justify-start gap-2">
              <span className="text-slate-500 min-w-[104px]">Kelas</span>
              <span className="font-semibold text-slate-900">
                :{' '}
                {selectedKelas
                  ? `Kelas ${selectedKelas.nama_kelas}`
                  : selectedSiswa?.nama_kelas
                  ? `Kelas ${selectedSiswa.nama_kelas}`
                  : 'Semua Kelas'}
              </span>
            </div>
            <div className="flex justify-between sm:justify-start gap-2">
              <span className="text-slate-500 min-w-[104px]">Ringkasan Data</span>
              <span className="font-semibold text-slate-900">: {summaryDataText}</span>
            </div>
          </div>
        </div>

        {/* TABLE: SETORAN SEKOLAH */}
        {showSekolahTable && (
          <div className="space-y-2">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900">
              {visibleTableNo++}. Laporan Setoran Hafalan Sekolah ({report.sekolah.length})
            </h3>
            <div className="overflow-x-auto rounded-lg border border-slate-300">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-300 bg-emerald-50/90 text-[11px] font-bold text-slate-800">
                    <th className="py-2 px-2.5 text-center w-9 border-r border-slate-200">No</th>
                    <th className="py-2 px-3 border-r border-slate-200">Tanggal</th>
                    <th className="py-2 px-3 border-r border-slate-200">Siswa</th>
                    <th className="py-2 px-2.5 border-r border-slate-200">Kelas</th>
                    <th className="py-2 px-3 border-r border-slate-200">Materi Hafalan</th>
                    <th className="py-2 px-2.5 border-r border-slate-200">Ayat / Hal.</th>
                    <th className="py-2 px-2.5 text-right border-r border-slate-200">Nilai</th>
                    <th className="py-2 px-3 border-r border-slate-200">Predikat</th>
                    <th className="py-2 px-3">Guru Tahfidz</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-[11px]">
                  {loading ? (
                    <tr>
                      <td colSpan={9} className="py-6 text-center text-slate-500">
                        Memuat data laporan...
                      </td>
                    </tr>
                  ) : report.sekolah.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-5 text-center text-slate-500">
                        Tidak ada data setoran sekolah pada periode dan filter terpilih.
                      </td>
                    </tr>
                  ) : (
                    report.sekolah.map((r, idx) => (
                      <tr key={r.id} className="hover:bg-slate-50/70">
                        <td className="py-2 px-2.5 text-center tabular-nums border-r border-slate-100">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap border-r border-slate-100">
                          {r.tanggal}
                        </td>
                        <td className="py-2 px-3 font-medium text-slate-900 border-r border-slate-100">
                          {r.nama_siswa}
                        </td>
                        <td className="py-2 px-2.5 border-r border-slate-100">
                          {r.nama_kelas || '-'}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-100">{r.judul_hafalan}</td>
                        <td className="py-2 px-2.5 font-mono tabular-nums whitespace-nowrap border-r border-slate-100">
                          {formatRentangHafalan(
                            r.ayat_awal,
                            r.ayat_akhir,
                            r.kategori,
                            r.judul_hafalan
                          )}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono font-semibold tabular-nums border-r border-slate-100">
                          {r.nilai}
                        </td>
                        <td className="py-2 px-3 text-emerald-800 font-medium border-r border-slate-100">
                          {r.predikat}
                        </td>
                        <td className="py-2 px-3 text-slate-700">{r.nama_guru}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TABLE: HAFALAN RUMAH & MUROJAAH */}
        {showRumahTable && (
          <div className="space-y-2">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900">
              {visibleTableNo++}. {rumahTableHeading} ({report.rumah.length})
            </h3>
            <div className="overflow-x-auto rounded-lg border border-slate-300">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-300 bg-amber-50/90 text-[11px] font-bold text-slate-800">
                    <th className="py-2 px-2.5 text-center w-9 border-r border-slate-200">No</th>
                    <th className="py-2 px-3 border-r border-slate-200">Tanggal</th>
                    <th className="py-2 px-2.5 border-r border-slate-200">Jenis</th>
                    <th className="py-2 px-3 border-r border-slate-200">Siswa</th>
                    <th className="py-2 px-3 border-r border-slate-200">Materi</th>
                    <th className="py-2 px-2.5 text-right border-r border-slate-200">Durasi</th>
                    <th className="py-2 px-3 border-r border-slate-200">Status Siswa</th>
                    <th className="py-2 px-3 border-r border-slate-200">Evaluasi Guru</th>
                    <th className="py-2 px-2.5 text-right">Nilai</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-[11px]">
                  {loading ? (
                    <tr>
                      <td colSpan={9} className="py-6 text-center text-slate-500">
                        Memuat data laporan...
                      </td>
                    </tr>
                  ) : report.rumah.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-5 text-center text-slate-500">
                        Tidak ada data murojaah / laporan rumah pada periode dan filter terpilih.
                      </td>
                    </tr>
                  ) : (
                    report.rumah.map((r, idx) => (
                      <tr key={r.id} className="hover:bg-slate-50/70">
                        <td className="py-2 px-2.5 text-center tabular-nums border-r border-slate-100">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap border-r border-slate-100">
                          {r.tanggal}
                        </td>
                        <td className="py-2 px-2.5 font-medium text-emerald-800 border-r border-slate-100">
                          {r.jenis_kegiatan}
                        </td>
                        <td className="py-2 px-3 font-medium text-slate-900 border-r border-slate-100">
                          {r.nama_siswa}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-100">
                          {r.judul_hafalan} (
                          {formatRentangHafalan(
                            r.ayat_awal,
                            r.ayat_akhir,
                            r.kategori,
                            r.judul_hafalan
                          )}
                          )
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono tabular-nums whitespace-nowrap border-r border-slate-100">
                          {r.durasi_menit} mnt
                        </td>
                        <td className="py-2 px-3 border-r border-slate-100">
                          {r.status_aktivitas}
                        </td>
                        <td className="py-2 px-3 font-medium border-r border-slate-100">
                          {r.status_evaluasi}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                          {r.nilai_evaluasi ?? '-'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TABLE: TARGET HAFALAN (OPSIONAL) */}
        {includeTarget && (
          <div className="space-y-2">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900">
              {visibleTableNo++}. Target Hafalan Semester ({report.target.length})
            </h3>
            <div className="overflow-x-auto rounded-lg border border-slate-300">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-300 bg-slate-100 text-[11px] font-bold text-slate-800">
                    <th className="py-2 px-2.5 text-center w-9 border-r border-slate-200">No</th>
                    <th className="py-2 px-3 border-r border-slate-200">Siswa</th>
                    <th className="py-2 px-2.5 border-r border-slate-200">Kelas</th>
                    <th className="py-2 px-3 border-r border-slate-200">Kategori</th>
                    <th className="py-2 px-3 border-r border-slate-200">Materi</th>
                    <th className="py-2 px-2.5 border-r border-slate-200">Ayat / Hal.</th>
                    <th className="py-2 px-3 border-r border-slate-200">Periode</th>
                    <th className="py-2 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-[11px]">
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-slate-500">
                        Memuat data target...
                      </td>
                    </tr>
                  ) : report.target.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-5 text-center text-slate-500">
                        Tidak ada target hafalan pada filter terpilih.
                      </td>
                    </tr>
                  ) : (
                    report.target.map((t, idx) => (
                      <tr key={t.id} className="hover:bg-slate-50/70">
                        <td className="py-2 px-2.5 text-center tabular-nums border-r border-slate-100">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3 font-medium text-slate-900 border-r border-slate-100">
                          {t.nama_siswa || '-'}
                        </td>
                        <td className="py-2 px-2.5 border-r border-slate-100">
                          {t.nama_kelas || '-'}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-100">{t.kategori || '-'}</td>
                        <td className="py-2 px-3 border-r border-slate-100">
                          {t.judul_hafalan || '-'}
                        </td>
                        <td className="py-2 px-2.5 font-mono tabular-nums whitespace-nowrap border-r border-slate-100">
                          {formatRentangHafalan(
                            t.ayat_awal,
                            t.ayat_akhir,
                            t.kategori,
                            t.judul_hafalan
                          )}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-100">
                          {t.semester} {t.tahun_pelajaran}
                        </td>
                        <td className="py-2 px-3 font-semibold text-slate-800">{t.status}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* BLOK TANDA TANGAN KEPALA MADRASAH & GURU PENGAMPU */}
        <div className="break-inside-avoid pt-6 grid grid-cols-2 gap-8 text-xs text-slate-900">
          {/* Kiri: Kepala Madrasah */}
          <div className="flex flex-col items-center text-center">
            <p className="leading-snug">Mengetahui,</p>
            <p className="font-medium leading-snug">Kepala Madrasah,</p>
            <div className="h-20 w-44 flex items-center justify-center my-1">
              {pengaturan.ttd_kepala_url && (
                <img
                  src={pengaturan.ttd_kepala_url}
                  alt="Tanda Tangan Kepala Madrasah"
                  className="max-h-16 max-w-full object-contain"
                />
              )}
            </div>
            <p className="font-bold underline underline-offset-4 decoration-slate-800 min-w-[180px]">
              {pengaturan.kepala_madrasah || '........................................'}
            </p>
            {pengaturan.nip_kepala_madrasah && (
              <p className="text-[11px] text-slate-600 mt-0.5">
                NIP. {pengaturan.nip_kepala_madrasah}
              </p>
            )}
          </div>

          {/* Kanan: Guru Pengampu */}
          <div className="flex flex-col items-center text-center">
            <p className="leading-snug">
              {pengaturan.kota_surat || 'Brebes'}, {formattedTanggalSurat}
            </p>
            <p className="font-medium leading-snug">Guru Pengampu Tahfidz,</p>
            <div className="h-20 w-44 flex items-center justify-center my-1">
              {ttdGuruDataUrl && (
                <img
                  src={ttdGuruDataUrl}
                  alt="Tanda Tangan Guru Pengampu"
                  className="max-h-16 max-w-full object-contain"
                />
              )}
            </div>
            <p className="font-bold underline underline-offset-4 decoration-slate-800 min-w-[180px]">
              {resolvedGuru.nama || '........................................'}
            </p>
            {resolvedGuru.nip && (
              <p className="text-[11px] text-slate-600 mt-0.5">NIP. {resolvedGuru.nip}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
