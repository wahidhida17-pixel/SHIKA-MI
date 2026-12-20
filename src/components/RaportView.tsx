import React, { useEffect, useMemo, useState } from 'react';
import {
  FileDown,
  FileSpreadsheet,
  GraduationCap,
  Printer,
  Users,
  User,
  SlidersHorizontal,
  Trash2,
  ChevronLeft,
  ChevronRight,
  FileText,
} from 'lucide-react';
import ExcelJS from 'exceljs';
import { formatAppError } from '../lib/api';
import {
  fetchGuruList,
  fetchKelasList,
  fetchLaporanRumahList,
  fetchSetoranSekolahList,
  fetchSiswaList,
  fetchTargetHafalanList,
  formatRentangHafalan,
} from '../lib/firestoreService';
import {
  buildRaportStudentBundle,
  compressSignatureFile,
  exportRaportPdf,
  formatTanggalIndonesia,
  getKopLines,
  getLocalIsoToday,
  safeFilePart,
  type RaportStudentBundle,
} from '../lib/pdfUtils';
import { exportRaportWord } from '../lib/wordUtils';
import type {
  AuthUser,
  GuruItem,
  KelasItem,
  LaporanRumahItem,
  SetoranSekolahItem,
  SiswaItem,
  TargetHafalanItem,
} from '../types';

interface RaportViewProps {
  user: AuthUser;
  pengaturan: Record<string, string>;
}

type RaportScope = 'siswa' | 'kelas';
type KategoriFilter = 'semua' | "Hafalan Al-Qur'an" | 'Fashohati / Jilid Dasar';

export const RaportView: React.FC<RaportViewProps> = ({ user, pengaturan }) => {
  const [siswas, setSiswas] = useState<SiswaItem[]>([]);
  const [kelases, setKelases] = useState<KelasItem[]>([]);
  const [gurus, setGurus] = useState<GuruItem[]>([]);
  const [setorans, setSetorans] = useState<SetoranSekolahItem[]>([]);
  const [rumahs, setRumahs] = useState<LaporanRumahItem[]>([]);
  const [targets, setTargets] = useState<TargetHafalanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);
  const [error, setError] = useState('');

  const todayIso = useMemo(() => getLocalIsoToday(), []);
  const isSiswa = user.role === 'SISWA';

  const [scope, setScope] = useState<RaportScope>('siswa');
  const [selectedKelasId, setSelectedKelasId] = useState('');
  const [selectedSiswaId, setSelectedSiswaId] = useState('');
  const [previewIdx, setPreviewIdx] = useState(0);

  const [semester, setSemester] = useState<string>(pengaturan.semester_aktif || 'Ganjil');
  const [tahunPelajaran, setTahunPelajaran] = useState<string>(
    pengaturan.tahun_pelajaran_aktif || '2026/2027'
  );
  const [kategoriFilter, setKategoriFilter] = useState<KategoriFilter>('semua');
  const [tanggalRaport, setTanggalRaport] = useState(todayIso);
  const [includeTarget, setIncludeTarget] = useState(true);
  const [includeMurojaah, setIncludeMurojaah] = useState(true);
  const [showOptions, setShowOptions] = useState(true);
  const [customGuruNama, setCustomGuruNama] = useState('');
  const [customGuruNip, setCustomGuruNip] = useState('');
  const [customCatatan, setCustomCatatan] = useState('');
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

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    Promise.all([
      fetchSiswaList(user),
      fetchKelasList(user),
      user.role === 'ADMIN' || user.role === 'GURU' ? fetchGuruList(user) : Promise.resolve([]),
      fetchSetoranSekolahList(user),
      fetchLaporanRumahList(user),
      fetchTargetHafalanList(user),
    ])
      .then(([sData, kData, gData, sekData, rumData, tgtData]) => {
        if (cancelled) return;
        const activeSiswas = sData.filter((s) => s.aktif !== false);
        setSiswas(activeSiswas);
        setKelases(kData);
        setGurus(gData);
        setSetorans(sekData);
        setRumahs(rumData);
        setTargets(tgtData);
        if (activeSiswas.length > 0) {
          setSelectedSiswaId((prev) =>
            prev && activeSiswas.some((s) => s.id === prev) ? prev : activeSiswas[0].id
          );
        }
        if (kData.length > 0) {
          setSelectedKelasId((prev) => (prev && kData.some((k) => k.id === prev) ? prev : ''));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(formatAppError(err, 'Gagal memuat data raport siswa.'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const filteredSiswasForDropdown = useMemo(() => {
    if (!selectedKelasId) return siswas;
    return siswas.filter((s) => s.kelas_id === selectedKelasId);
  }, [siswas, selectedKelasId]);

  useEffect(() => {
    if (scope !== 'siswa' || isSiswa) return;
    if (filteredSiswasForDropdown.length === 0) {
      setSelectedSiswaId('');
      return;
    }
    if (!filteredSiswasForDropdown.some((s) => s.id === selectedSiswaId)) {
      setSelectedSiswaId(filteredSiswasForDropdown[0].id);
    }
  }, [filteredSiswasForDropdown, scope, isSiswa, selectedSiswaId]);

  useEffect(() => {
    setPreviewIdx(0);
  }, [scope, selectedKelasId, selectedSiswaId]);

  const targetStudents = useMemo(() => {
    if (isSiswa) return siswas.slice(0, 1);
    if (scope === 'siswa') {
      const found = siswas.find((s) => s.id === selectedSiswaId);
      return found ? [found] : [];
    }
    // Per kelas
    if (!selectedKelasId) return [];
    return siswas.filter((s) => s.kelas_id === selectedKelasId);
  }, [isSiswa, scope, siswas, selectedSiswaId, selectedKelasId]);

  const bundles: RaportStudentBundle[] = useMemo(() => {
    const kelasMap = new Map(kelases.map((k) => [k.id, k]));
    const guruMap = new Map(gurus.map((g) => [g.id, g]));

    return targetStudents.map((siswa) => {
      const stuSetoran = setorans.filter((r) => {
        if (r.siswa_id !== siswa.id) return false;
        if (kategoriFilter !== 'semua' && r.kategori !== kategoriFilter) return false;
        return true;
      });
      const stuRumah = rumahs.filter((r) => {
        if (r.siswa_id !== siswa.id) return false;
        if (kategoriFilter !== 'semua' && r.kategori !== kategoriFilter) return false;
        return true;
      });
      const stuTarget = targets.filter((t) => {
        if (t.siswa_id !== siswa.id) return false;
        if (semester && semester !== 'Semua' && t.semester !== semester) return false;
        if (
          tahunPelajaran &&
          !t.tahun_pelajaran.toLowerCase().includes(tahunPelajaran.toLowerCase())
        ) {
          return false;
        }
        if (kategoriFilter !== 'semua' && t.kategori !== kategoriFilter) return false;
        return true;
      });

      return buildRaportStudentBundle({
        siswa,
        kelas: siswa.kelas_id ? kelasMap.get(siswa.kelas_id) : undefined,
        guru: siswa.guru_tahfidz_id ? guruMap.get(siswa.guru_tahfidz_id) : undefined,
        setorans: stuSetoran,
        rumahs: stuRumah,
        targets: stuTarget,
      });
    });
  }, [targetStudents, kelases, gurus, setorans, rumahs, targets, semester, tahunPelajaran, kategoriFilter]);

  const kopLines = useMemo(() => getKopLines(pengaturan), [pengaturan]);
  const selectedKelasObj = useMemo(
    () => kelases.find((k) => k.id === selectedKelasId),
    [kelases, selectedKelasId]
  );

  const safePreviewIdx = Math.min(previewIdx, Math.max(0, bundles.length - 1));
  const formattedTanggal = useMemo(() => formatTanggalIndonesia(tanggalRaport), [tanggalRaport]);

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

  const handleDownloadPdf = async (subset?: RaportStudentBundle[]) => {
    const list = subset && subset.length > 0 ? subset : bundles;
    if (list.length === 0) return;
    setExportingPdf(true);
    setError('');
    try {
      const labelTarget =
        list.length === 1
          ? `Siswa_${safeFilePart(list[0].siswa.nama)}`
          : `Kelas_${safeFilePart(selectedKelasObj?.nama_kelas || 'Semua')}`;
      const semPart = safeFilePart(semester || 'Semua');
      const tpPart = safeFilePart((tahunPelajaran || '2026-2027').replace('/', '-'));

      await exportRaportPdf({
        bundles: list,
        pengaturan,
        semesterLabel: semester || 'Semua',
        tahunPelajaranLabel: tahunPelajaran || pengaturan.tahun_pelajaran_aktif || '2026/2027',
        tanggalRaport,
        includeTarget,
        includeMurojaah,
        customGuruNama,
        customGuruNip,
        ttdGuruDataUrl,
        customCatatan: scope === 'siswa' || list.length === 1 ? customCatatan : '',
        fileName: `Raport_Tahfidz_${labelTarget}_${semPart}_${tpPart}.pdf`,
      });
    } catch (err) {
      setError(formatAppError(err, 'Gagal membuat berkas PDF raport.'));
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDownloadWord = async (subset?: RaportStudentBundle[]) => {
    const list = subset && subset.length > 0 ? subset : bundles;
    if (list.length === 0) return;
    setExportingWord(true);
    setError('');
    try {
      const labelTarget =
        list.length === 1
          ? `Siswa_${safeFilePart(list[0].siswa.nama)}`
          : `Kelas_${safeFilePart(selectedKelasObj?.nama_kelas || 'Semua')}`;
      const semPart = safeFilePart(semester || 'Semua');
      const tpPart = safeFilePart((tahunPelajaran || '2026-2027').replace('/', '-'));

      await exportRaportWord({
        bundles: list,
        pengaturan,
        semesterLabel: semester || 'Semua',
        tahunPelajaranLabel: tahunPelajaran || pengaturan.tahun_pelajaran_aktif || '2026/2027',
        tanggalRaport,
        includeTarget,
        includeMurojaah,
        customGuruNama,
        customGuruNip,
        ttdGuruDataUrl,
        customCatatan: scope === 'siswa' || list.length === 1 ? customCatatan : '',
        fileName: `Raport_Tahfidz_${labelTarget}_${semPart}_${tpPart}.docx`,
      });
    } catch (err) {
      setError(formatAppError(err, 'Gagal membuat berkas Word raport.'));
    } finally {
      setExportingWord(false);
    }
  };

  const handleExportExcel = async () => {
    if (bundles.length === 0) return;
    const wb = new ExcelJS.Workbook();
    wb.creator = 'SIKHA MI — MI Syuriyah Pebatan';
    const sheet = wb.addWorksheet('Rekap Raport Tahfidz');
    sheet.columns = [
      { header: 'No', key: 'no', width: 6 },
      { header: 'NIS', key: 'nis', width: 14 },
      { header: 'NISN', key: 'nisn', width: 14 },
      { header: 'Nama Siswa', key: 'nama', width: 28 },
      { header: 'Kelas', key: 'kelas', width: 12 },
      { header: 'Guru Tahfidz', key: 'guru', width: 24 },
      { header: 'Setoran Sekolah', key: 'setoran', width: 16 },
      { header: 'Rata-rata Nilai', key: 'rata', width: 15 },
      { header: 'Predikat Akhir', key: 'predikat', width: 18 },
      { header: 'Murojaah & Rumah', key: 'rumah', width: 17 },
      { header: 'Total Durasi (mnt)', key: 'durasi', width: 18 },
      { header: 'Target Tercapai', key: 'target', width: 16 },
      { header: 'Persentase Target (%)', key: 'persen', width: 20 },
    ];
    bundles.forEach((b, idx) => {
      sheet.addRow({
        no: idx + 1,
        nis: b.siswa.nis || '-',
        nisn: b.siswa.nisn || '-',
        nama: b.siswa.nama,
        kelas: b.kelas?.nama_kelas || b.siswa.nama_kelas || '-',
        guru: customGuruNama.trim() || b.guru?.nama || b.siswa.nama_guru_tahfidz || '-',
        setoran: b.setorans.length,
        rata: b.rataNilaiSekolah ?? '-',
        predikat: b.predikatAkhir,
        rumah: b.rumahs.length,
        durasi: b.totalDurasiRumah,
        target: `${b.targetTercapai} / ${b.totalTarget}`,
        persen: b.persenTarget,
      });
    });

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const labelTarget =
      bundles.length === 1
        ? safeFilePart(bundles[0].siswa.nama)
        : `Kelas_${safeFilePart(selectedKelasObj?.nama_kelas || 'Semua')}`;
    a.download = `Rekap_Raport_${labelTarget}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderRaportSheet = (bundle: RaportStudentBundle, index: number) => {
    const guruNama =
      customGuruNama.trim() ||
      bundle.guru?.nama ||
      bundle.siswa.nama_guru_tahfidz ||
      '........................................';
    const guruNip = customGuruNip.trim() || bundle.guru?.nip || '';
    const kelasNama = bundle.kelas?.nama_kelas || bundle.siswa.nama_kelas || '-';
    const waliKelas = bundle.kelas?.wali_kelas || '-';
    const noteText =
      (scope === 'siswa' || bundles.length === 1) && customCatatan.trim()
        ? customCatatan.trim()
        : bundle.catatanOtomatis;

    let secIndex = 0;
    const secLetters = ['A', 'B', 'C', 'D'];
    const isHiddenOnScreen = scope === 'kelas' && bundles.length > 1 && index !== safePreviewIdx;

    return (
      <div
        key={bundle.siswa.id}
        className={`print-sheet print-page-break rounded-xl border border-slate-200 bg-white shadow-sm mx-auto max-w-[860px] p-6 sm:p-8 space-y-5 ${
          isHiddenOnScreen ? 'hidden print:block' : 'block'
        }`}
      >
        {/* KOP SURAT RESMI */}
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

        {/* JUDUL RAPORT */}
        <div className="break-inside-avoid text-center space-y-1">
          <h1 className="text-sm sm:text-base font-extrabold uppercase tracking-wide text-emerald-950">
            LAPORAN HASIL BELAJAR (RAPORT) TAHFIDZ AL-QUR&apos;AN
          </h1>
          <p className="text-xs text-slate-600">
            Semester {semester || 'Semua'} · Tahun Pelajaran{' '}
            {tahunPelajaran || pengaturan.tahun_pelajaran_aktif || '2026/2027'}
          </p>
        </div>

        {/* IDENTITAS SISWA */}
        <div className="break-inside-avoid grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1.5 rounded-lg border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs">
          <div className="flex gap-2">
            <span className="text-slate-500 min-w-[112px]">Nama Peserta Didik</span>
            <span className="font-bold text-slate-900">: {bundle.siswa.nama}</span>
          </div>
          <div className="flex gap-2">
            <span className="text-slate-500 min-w-[112px]">Guru Tahfidz</span>
            <span className="font-semibold text-slate-900">
              : {guruNama === '........................................' ? '-' : guruNama}
            </span>
          </div>
          <div className="flex gap-2">
            <span className="text-slate-500 min-w-[112px]">NIS / NISN</span>
            <span className="font-mono text-slate-900">
              : {bundle.siswa.nis || '-'} / {bundle.siswa.nisn || '-'}
            </span>
          </div>
          <div className="flex gap-2">
            <span className="text-slate-500 min-w-[112px]">Wali Kelas</span>
            <span className="font-semibold text-slate-900">: {waliKelas}</span>
          </div>
          <div className="flex gap-2">
            <span className="text-slate-500 min-w-[112px]">Kelas</span>
            <span className="font-semibold text-slate-900">: Kelas {kelasNama}</span>
          </div>
          <div className="flex gap-2">
            <span className="text-slate-500 min-w-[112px]">Predikat Akhir</span>
            <span className="font-bold text-emerald-700">: {bundle.predikatAkhir}</span>
          </div>
        </div>

        {/* KPI RINGKASAN */}
        <div className="break-inside-avoid grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-lg border border-slate-200 bg-white p-3 text-center">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
              Setoran Sekolah
            </p>
            <p className="text-lg font-extrabold text-emerald-900 mt-0.5 tabular-nums">
              {bundle.setorans.length} kali
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-3 text-center">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
              Rata-Rata Nilai
            </p>
            <p className="text-lg font-extrabold text-emerald-700 mt-0.5 tabular-nums">
              {bundle.rataNilaiSekolah ?? '-'}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-3 text-center">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
              Murojaah / Rumah
            </p>
            <p className="text-lg font-extrabold text-amber-700 mt-0.5 tabular-nums">
              {bundle.rumahs.length}x
              <span className="text-[11px] font-medium text-slate-500 ml-1">
                ({bundle.totalDurasiRumah} mnt)
              </span>
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-3 text-center">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
              Target Tercapai
            </p>
            <p className="text-lg font-extrabold text-blue-800 mt-0.5 tabular-nums">
              {bundle.targetTercapai}/{bundle.totalTarget}
              <span className="text-[11px] font-medium text-slate-500 ml-1">
                ({bundle.persenTarget}%)
              </span>
            </p>
          </div>
        </div>

        {/* A. REKAP CAPAIAN & NILAI PER MATERI */}
        <div className="space-y-2">
          <h3 className="text-xs sm:text-sm font-bold text-slate-900">
            {secLetters[secIndex++]}. Rekapitulasi Capaian &amp; Nilai Hafalan ({bundle.materiRows.length} materi)
          </h3>
          <div className="print-table-wrap overflow-x-auto rounded-lg border border-slate-300">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-300 bg-emerald-50 text-[11px] font-bold text-slate-800">
                  <th className="py-2 px-2 text-center w-9 border-r border-slate-200">No</th>
                  <th className="py-2 px-3 border-r border-slate-200">Materi / Surah</th>
                  <th className="py-2 px-2.5 border-r border-slate-200">Kategori</th>
                  <th className="py-2 px-2.5 border-r border-slate-200">Cakupan</th>
                  <th className="py-2 px-2 text-center border-r border-slate-200">Setor</th>
                  <th className="py-2 px-2.5 text-right border-r border-slate-200">Rata-rata</th>
                  <th className="py-2 px-2.5 text-right border-r border-slate-200">Terbaik</th>
                  <th className="py-2 px-2.5">Predikat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-[11px]">
                {bundle.materiRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-4 text-center text-slate-500 italic">
                      Belum ada setoran sekolah pada periode ini.
                    </td>
                  </tr>
                ) : (
                  bundle.materiRows.map((m, idx) => (
                    <tr key={`${m.judul}-${idx}`}>
                      <td className="py-2 px-2 text-center tabular-nums border-r border-slate-100">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-3 font-medium text-slate-900 border-r border-slate-100">
                        {m.judul}
                      </td>
                      <td className="py-2 px-2.5 text-slate-600 border-r border-slate-100">
                        {m.kategori}
                      </td>
                      <td className="py-2 px-2.5 font-mono whitespace-nowrap border-r border-slate-100">
                        {m.rentangTerakhir}
                      </td>
                      <td className="py-2 px-2 text-center tabular-nums border-r border-slate-100">
                        {m.jumlahSetoran}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono font-semibold tabular-nums border-r border-slate-100">
                        {m.rataNilai}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums border-r border-slate-100">
                        {m.nilaiTerbaik}
                      </td>
                      <td className="py-2 px-2.5 font-semibold text-emerald-800">{m.predikat}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* B. TARGET HAFALAN SEMESTER */}
        {includeTarget && (
          <div className="space-y-2">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900">
              {secLetters[secIndex++]}. Progres Target Hafalan Semester ({bundle.targets.length})
            </h3>
            <div className="print-table-wrap overflow-x-auto rounded-lg border border-slate-300">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-300 bg-blue-50 text-[11px] font-bold text-slate-800">
                    <th className="py-2 px-2 text-center w-9 border-r border-slate-200">No</th>
                    <th className="py-2 px-3 border-r border-slate-200">Materi / Surah</th>
                    <th className="py-2 px-2.5 border-r border-slate-200">Kategori</th>
                    <th className="py-2 px-2.5 border-r border-slate-200">Rentang Target</th>
                    <th className="py-2 px-2.5 border-r border-slate-200">Periode</th>
                    <th className="py-2 px-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-[11px]">
                  {bundle.targets.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-4 text-center text-slate-500 italic">
                        Belum ada target hafalan pada periode ini.
                      </td>
                    </tr>
                  ) : (
                    bundle.targets.map((t, idx) => (
                      <tr key={t.id}>
                        <td className="py-2 px-2 text-center tabular-nums border-r border-slate-100">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3 font-medium text-slate-900 border-r border-slate-100">
                          {t.judul_hafalan || '-'}
                        </td>
                        <td className="py-2 px-2.5 text-slate-600 border-r border-slate-100">
                          {t.kategori || '-'}
                        </td>
                        <td className="py-2 px-2.5 font-mono whitespace-nowrap border-r border-slate-100">
                          {formatRentangHafalan(
                            t.ayat_awal,
                            t.ayat_akhir,
                            t.kategori,
                            t.judul_hafalan
                          )}
                        </td>
                        <td className="py-2 px-2.5 border-r border-slate-100">
                          {t.semester} {t.tahun_pelajaran}
                        </td>
                        <td
                          className={`py-2 px-2.5 font-semibold ${
                            t.status === 'Tercapai' ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {t.status}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* C. RIWAYAT MUROJAAH & RUMAH */}
        {includeMurojaah && (
          <div className="space-y-2">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900">
              {secLetters[secIndex++]}. Riwayat Murojaah &amp; Hafalan Rumah ({bundle.rumahs.length}
              {bundle.rumahs.length > 12 ? ', ditampilkan 12 terbaru' : ''})
            </h3>
            <div className="print-table-wrap overflow-x-auto rounded-lg border border-slate-300">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-300 bg-amber-50 text-[11px] font-bold text-slate-800">
                    <th className="py-2 px-2 text-center w-9 border-r border-slate-200">No</th>
                    <th className="py-2 px-2.5 border-r border-slate-200">Tanggal</th>
                    <th className="py-2 px-2.5 border-r border-slate-200">Jenis</th>
                    <th className="py-2 px-3 border-r border-slate-200">Materi</th>
                    <th className="py-2 px-2 text-right border-r border-slate-200">Durasi</th>
                    <th className="py-2 px-2.5 border-r border-slate-200">Evaluasi Guru</th>
                    <th className="py-2 px-2 text-right">Nilai</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-[11px]">
                  {bundle.rumahs.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-4 text-center text-slate-500 italic">
                        Belum ada laporan murojaah / hafalan rumah.
                      </td>
                    </tr>
                  ) : (
                    bundle.rumahs.slice(0, 12).map((r, idx) => (
                      <tr key={r.id}>
                        <td className="py-2 px-2 text-center tabular-nums border-r border-slate-100">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-2.5 font-mono whitespace-nowrap border-r border-slate-100">
                          {r.tanggal}
                        </td>
                        <td className="py-2 px-2.5 font-medium text-emerald-800 border-r border-slate-100">
                          {r.jenis_kegiatan}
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
                        <td className="py-2 px-2 text-right font-mono whitespace-nowrap border-r border-slate-100">
                          {r.durasi_menit} mnt
                        </td>
                        <td className="py-2 px-2.5 border-r border-slate-100">
                          {r.status_evaluasi}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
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

        {/* D. CATATAN & DESKRIPSI PERKEMBANGAN */}
        <div className="break-inside-avoid space-y-1.5">
          <h3 className="text-xs sm:text-sm font-bold text-slate-900">
            {secLetters[secIndex++]}. Catatan &amp; Deskripsi Perkembangan
          </h3>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs leading-relaxed text-emerald-950">
            {noteText}
          </div>
        </div>

        {/* BLOK TANDA TANGAN 3 PIHAK */}
        <div className="break-inside-avoid pt-4 space-y-6 text-xs text-slate-900">
          <div className="grid grid-cols-2 gap-8 text-center">
            <div className="flex flex-col items-center">
              <p className="leading-snug">Mengetahui,</p>
              <p className="font-bold leading-snug">Orang Tua / Wali Murid</p>
              <div className="h-16 w-40" />
              <p className="font-semibold border-b border-slate-400 inline-block min-w-[170px] pb-0.5">
                ( ........................................ )
              </p>
            </div>
            <div className="flex flex-col items-center">
              <p className="leading-snug">
                {pengaturan.kota_surat || 'Brebes'}, {formattedTanggal}
              </p>
              <p className="font-bold leading-snug">Guru Tahfidz Pembimbing</p>
              <div className="h-16 w-40 flex items-center justify-center my-0.5">
                {ttdGuruDataUrl && (
                  <img
                    src={ttdGuruDataUrl}
                    alt="Tanda Tangan Guru Tahfidz"
                    className="max-h-14 max-w-full object-contain"
                  />
                )}
              </div>
              <p className="font-bold underline underline-offset-4 decoration-slate-800 min-w-[170px]">
                {guruNama}
              </p>
              {guruNip && <p className="text-[11px] text-slate-600 mt-0.5">NIP. {guruNip}</p>}
            </div>
          </div>

          <div className="flex flex-col items-center text-center">
            <p className="leading-snug">Mengetahui,</p>
            <p className="font-bold leading-snug">Kepala Madrasah</p>
            <div className="h-16 w-40 flex items-center justify-center my-0.5">
              {pengaturan.ttd_kepala_url && (
                <img
                  src={pengaturan.ttd_kepala_url}
                  alt="Tanda Tangan Kepala Madrasah"
                  className="max-h-14 max-w-full object-contain"
                />
              )}
            </div>
            <p className="font-bold underline underline-offset-4 decoration-slate-800 min-w-[190px]">
              {pengaturan.kepala_madrasah || '........................................'}
            </p>
            {pengaturan.nip_kepala_madrasah && (
              <p className="text-[11px] text-slate-600 mt-0.5">
                NIP. {pengaturan.nip_kepala_madrasah}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 no-print">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-emerald-700" />
            <span>Raport Tahfidz Siswa &amp; Kelas</span>
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Cetak atau unduh raport resmi per siswa maupun massal satu kelas (1 halaman A4 per siswa).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowOptions((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4" />
            {showOptions ? 'Sembunyikan Opsi' : 'Opsi Raport'}
          </button>
          <button
            type="button"
            disabled={bundles.length === 0}
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Rekap Excel
          </button>
          <button
            type="button"
            disabled={exportingWord || bundles.length === 0}
            onClick={() => handleDownloadWord()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-700 bg-white px-3.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50 cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            {exportingWord
              ? 'Menyiapkan Word...'
              : scope === 'kelas' && bundles.length > 1
              ? `Unduh Word (${bundles.length} Siswa)`
              : 'Unduh Word'}
          </button>
          <button
            type="button"
            disabled={exportingPdf || bundles.length === 0}
            onClick={() => handleDownloadPdf()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            {exportingPdf
              ? 'Menyiapkan PDF...'
              : scope === 'kelas' && bundles.length > 1
              ? `Unduh PDF (${bundles.length} Siswa)`
              : 'Unduh Raport PDF'}
          </button>
          <button
            type="button"
            disabled={bundles.length === 0}
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            {scope === 'kelas' && bundles.length > 1 ? `Cetak Semua (${bundles.length})` : 'Cetak'}
          </button>
        </div>
      </div>

      {/* Filter & Options Panel */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4 no-print">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
          {!isSiswa && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mode Cetak Raport
              </label>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setScope('siswa')}
                  className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-semibold cursor-pointer ${
                    scope === 'siswa'
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  Per Siswa
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScope('kelas');
                    if (!selectedKelasId && kelases.length > 0) {
                      setSelectedKelasId(kelases[0].id);
                    }
                  }}
                  className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-semibold cursor-pointer ${
                    scope === 'kelas'
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  Per Kelas
                </button>
              </div>
            </div>
          )}

          {!isSiswa && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {scope === 'kelas' ? 'Pilih Kelas *' : 'Filter Kelas'}
              </label>
              <select
                value={selectedKelasId}
                onChange={(e) => setSelectedKelasId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              >
                {scope === 'siswa' && <option value="">Semua Kelas</option>}
                {kelases.length === 0 && <option value="">Belum ada kelas</option>}
                {kelases.map((k) => (
                  <option key={k.id} value={k.id}>
                    Kelas {k.nama_kelas}
                  </option>
                ))}
              </select>
            </div>
          )}

          {!isSiswa && scope === 'siswa' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Pilih Siswa *
              </label>
              <select
                value={selectedSiswaId}
                onChange={(e) => setSelectedSiswaId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              >
                {filteredSiswasForDropdown.length === 0 ? (
                  <option value="">Tidak ada siswa</option>
                ) : (
                  filteredSiswasForDropdown.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nama} {s.nama_kelas ? `(Kls ${s.nama_kelas})` : ''}
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Semester</label>
            <select
              value={semester}
              onChange={(e) => setSemester(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
            >
              <option value="Ganjil">Ganjil</option>
              <option value="Genap">Genap</option>
              <option value="Semua">Semua Semester</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tahun Pelajaran
            </label>
            <input
              type="text"
              value={tahunPelajaran}
              onChange={(e) => setTahunPelajaran(e.target.value)}
              placeholder="2026/2027"
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
            />
          </div>
        </div>

        {showOptions && (
          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Kategori Materi
                </label>
                <select
                  value={kategoriFilter}
                  onChange={(e) => setKategoriFilter(e.target.value as KategoriFilter)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                >
                  <option value="semua">Semua (Al-Qur&apos;an &amp; Fashohati)</option>
                  <option value="Hafalan Al-Qur'an">Hafalan Al-Qur&apos;an Saja</option>
                  <option value="Fashohati / Jilid Dasar">Fashohati / Jilid Dasar Saja</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Tanggal Raport
                </label>
                <input
                  type="date"
                  value={tanggalRaport}
                  onChange={(e) => setTanggalRaport(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Nama Guru Tahfidz (Opsional)
                </label>
                <input
                  type="text"
                  value={customGuruNama}
                  onChange={(e) => setCustomGuruNama(e.target.value)}
                  placeholder="Otomatis dari data siswa"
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
                  placeholder="Otomatis dari data guru"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  TTD Digital Guru (Opsional)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleUploadTtdGuru}
                    className="w-full text-[11px] text-slate-600 file:mr-2 file:py-1.5 file:px-2 file:rounded-lg file:border-0 file:text-[11px] file:font-semibold file:bg-emerald-50 file:text-emerald-800 hover:file:bg-emerald-100 cursor-pointer"
                  />
                  {ttdGuruDataUrl && (
                    <button
                      type="button"
                      onClick={handleClearTtdGuru}
                      title="Hapus tanda tangan"
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {scope === 'siswa' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Catatan Khusus Guru (Opsional — kosongkan untuk narasi otomatis)
                </label>
                <textarea
                  rows={2}
                  value={customCatatan}
                  onChange={(e) => setCustomCatatan(e.target.value)}
                  placeholder="Kosongkan agar sistem menyusun deskripsi perkembangan secara otomatis berdasarkan data nilai & murojaah siswa."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-5 text-xs text-slate-700">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeTarget}
                  onChange={(e) => setIncludeTarget(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-700"
                />
                <span>Sertakan tabel Target Hafalan</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeMurojaah}
                  onChange={(e) => setIncludeMurojaah(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-700"
                />
                <span>Sertakan riwayat Murojaah &amp; Hafalan Rumah</span>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Batch Class Preview Navigator */}
      {scope === 'kelas' && bundles.length > 1 && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 no-print">
          <div className="text-xs text-emerald-950">
            <p className="font-bold">
              Pratinjau Raport Kelas {selectedKelasObj?.nama_kelas || ''} ({bundles.length} siswa)
            </p>
            <p className="text-emerald-800 mt-0.5">
              Saat menekan <strong>Unduh PDF</strong> atau <strong>Cetak Semua</strong>, seluruh {bundles.length} raport siswa dicetak otomatis 1 halaman per siswa.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPreviewIdx((i) => Math.max(0, i - 1))}
              disabled={safePreviewIdx === 0}
              className="p-1.5 rounded-lg border border-emerald-300 bg-white text-emerald-800 disabled:opacity-40 cursor-pointer"
              aria-label="Siswa sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-semibold text-emerald-900 tabular-nums min-w-[76px] text-center">
              {safePreviewIdx + 1} / {bundles.length}
            </span>
            <button
              type="button"
              onClick={() => setPreviewIdx((i) => Math.min(bundles.length - 1, i + 1))}
              disabled={safePreviewIdx >= bundles.length - 1}
              className="p-1.5 rounded-lg border border-emerald-300 bg-white text-emerald-800 disabled:opacity-40 cursor-pointer"
              aria-label="Siswa berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={exportingWord}
              onClick={() => handleDownloadWord([bundles[safePreviewIdx]])}
              className="inline-flex items-center gap-1 rounded-lg border border-blue-700 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              Word
            </button>
            <button
              type="button"
              disabled={exportingPdf}
              onClick={() => handleDownloadPdf([bundles[safePreviewIdx]])}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-700 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              PDF
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 no-print">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">Memuat data raport siswa...</p>
      ) : bundles.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 no-print">
          {scope === 'kelas'
            ? 'Pilih kelas yang memiliki siswa aktif untuk menampilkan raport.'
            : 'Belum ada data siswa yang dipilih.'}
        </div>
      ) : (
        <div className="space-y-6">
          {bundles.map((bundle, idx) => renderRaportSheet(bundle, idx))}
        </div>
      )}
    </div>
  );
};
