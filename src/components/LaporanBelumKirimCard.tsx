import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  FileDown,
  FileText,
  MessageCircle,
  Printer,
  UserX,
  Calendar,
} from 'lucide-react';
import { formatAppError } from '../lib/api';
import { fetchKelasList, fetchSiswaList } from '../lib/firestoreService';
import {
  exportBelumKirimPdf,
  formatTanggalIndonesia,
  getLocalIsoToday,
  type BelumKirimRow,
} from '../lib/pdfUtils';
import { exportBelumKirimWord } from '../lib/wordUtils';
import { copyTextSafe } from '../lib/qrUtils';
import type { AuthUser, KelasItem, LaporanRumahItem, SiswaItem } from '../types';

interface LaporanBelumKirimCardProps {
  user: AuthUser;
  laporans: LaporanRumahItem[];
  pengaturan?: Record<string, string>;
  refreshKey?: number;
}

type PeriodMode = 'harian' | 'mingguan' | 'bulanan';
type ActivityFilter = 'ALL' | 'Murojaah' | 'Hafalan Baru';

function normalizeName(value?: string | null): string {
  return (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizeKelas(value?: string | null): string {
  return (value || '')
    .trim()
    .toLowerCase()
    .replace(/^kelas\s*/i, '')
    .replace(/[^a-z0-9]/g, '');
}

function formatWaPhone(raw?: string | null): string {
  const digits = (raw || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

function getWeekBounds(isoDate: string): { start: string; end: string } {
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return { start: isoDate, end: isoDate };
  const day = d.getDay();
  const diffToMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(d);
  mon.setDate(d.getDate() + diffToMon);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  const toIso = (dt: Date) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
      dt.getDate()
    ).padStart(2, '0')}`;
  return { start: toIso(mon), end: toIso(sun) };
}

function getMonthBounds(ym: string): { start: string; end: string } {
  const [yStr, mStr] = ym.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) {
    const t = getLocalIsoToday();
    return { start: t, end: t };
  }
  const lastDay = new Date(y, m, 0).getDate();
  const mm = String(m).padStart(2, '0');
  return { start: `${y}-${mm}-01`, end: `${y}-${mm}-${String(lastDay).padStart(2, '0')}` };
}

function formatBulanLabel(ym: string): string {
  const [yStr, mStr] = ym.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1, 1);
  if (Number.isNaN(d.getTime())) return ym;
  return d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
}

export const LaporanBelumKirimCard: React.FC<LaporanBelumKirimCardProps> = ({
  user,
  laporans,
  pengaturan = {},
  refreshKey = 0,
}) => {
  const today = getLocalIsoToday();
  const [siswas, setSiswas] = useState<SiswaItem[]>([]);
  const [kelases, setKelases] = useState<KelasItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);
  const [copiedWa, setCopiedWa] = useState(false);
  const [error, setError] = useState('');

  const [periodMode, setPeriodMode] = useState<PeriodMode>('harian');
  const [tanggal, setTanggal] = useState(today);
  const [bulan, setBulan] = useState(today.slice(0, 7));
  const [selectedKelasId, setSelectedKelasId] = useState<string>('ALL');
  const [filterJenis, setFilterJenis] = useState<ActivityFilter>('ALL');
  const [autoSyncedDate, setAutoSyncedDate] = useState(false);

  const latestReportDate = useMemo<string | null>(() => {
    let latest: string | null = null;
    for (const l of laporans) {
      if (l.tanggal && (!latest || l.tanggal > latest)) latest = l.tanggal;
    }
    return latest;
  }, [laporans]);

  useEffect(() => {
    if (autoSyncedDate || laporans.length === 0) return;
    const hasToday = laporans.some((l) => l.tanggal === today);
    if (!hasToday && latestReportDate) {
      setTanggal(latestReportDate);
      setBulan(latestReportDate.slice(0, 7));
      setAutoSyncedDate(true);
    } else if (hasToday) {
      setAutoSyncedDate(true);
    }
  }, [laporans, today, latestReportDate, autoSyncedDate]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    Promise.all([fetchSiswaList(user), fetchKelasList(user)])
      .then(([sRows, kRows]) => {
        if (cancelled) return;
        setSiswas(sRows.filter((s) => s.aktif !== false));
        setKelases(kRows);
        if (kRows.length === 1) {
          setSelectedKelasId(kRows[0].id);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(formatAppError(err, 'Gagal memuat data siswa.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user.uid, user.role, user.guru_id, refreshKey]);

  const dateInfo = useMemo(() => {
    if (periodMode === 'harian') {
      return {
        judulPeriode: 'Rekap Harian',
        start: tanggal,
        end: tanggal,
        label: formatTanggalIndonesia(tanggal),
      };
    }
    if (periodMode === 'mingguan') {
      const b = getWeekBounds(tanggal);
      return {
        judulPeriode: 'Rekap Mingguan (Senin–Minggu)',
        start: b.start,
        end: b.end,
        label: `${formatTanggalIndonesia(b.start)} – ${formatTanggalIndonesia(b.end)}`,
      };
    }
    const b = getMonthBounds(bulan);
    return {
      judulPeriode: 'Rekap Bulanan',
      start: b.start,
      end: b.end,
      label: formatBulanLabel(bulan),
    };
  }, [periodMode, tanggal, bulan]);

  const selectedKelasObj = useMemo(
    () => kelases.find((k) => k.id === selectedKelasId) || null,
    [kelases, selectedKelasId]
  );

  const filterKelasLabel = selectedKelasObj
    ? `Kelas ${selectedKelasObj.nama_kelas}`
    : 'Semua Kelas';
  const filterAktivitasLabel =
    filterJenis === 'ALL' ? 'Murojaah & Hafalan Baru' : filterJenis;

  const analysis = useMemo(() => {
    const scopeSiswas = selectedKelasObj
      ? siswas.filter(
          (s) =>
            s.kelas_id === selectedKelasObj.id ||
            normalizeKelas(s.nama_kelas) === normalizeKelas(selectedKelasObj.nama_kelas)
        )
      : siswas;

    const periodLaporans = laporans.filter((l) => {
      if (l.tanggal < dateInfo.start || l.tanggal > dateInfo.end) return false;
      if (filterJenis !== 'ALL' && l.jenis_kegiatan !== filterJenis) return false;
      return true;
    });

    const submittedIds = new Set<string>();
    const submittedNameKelas = new Set<string>();
    periodLaporans.forEach((l) => {
      if (l.siswa_id && !l.siswa_id.startsWith('siswa_qr_')) {
        submittedIds.add(l.siswa_id);
      }
      submittedNameKelas.add(`${normalizeName(l.nama_siswa)}|${normalizeKelas(l.nama_kelas)}`);
    });

    const belumList: SiswaItem[] = [];
    let sudahCount = 0;

    scopeSiswas.forEach((s) => {
      const key = `${normalizeName(s.nama)}|${normalizeKelas(s.nama_kelas)}`;
      if (submittedIds.has(s.id) || submittedNameKelas.has(key)) {
        sudahCount += 1;
      } else {
        belumList.push(s);
      }
    });

    belumList.sort(
      (a, b) =>
        (a.nama_kelas || '').localeCompare(b.nama_kelas || '') || a.nama.localeCompare(b.nama)
    );

    const totalSiswa = scopeSiswas.length;
    const persen = totalSiswa > 0 ? Math.round((sudahCount / totalSiswa) * 100) : 0;

    return {
      totalSiswa,
      sudahCount,
      belumList,
      belumCount: belumList.length,
      persen,
    };
  }, [siswas, laporans, selectedKelasObj, dateInfo.start, dateInfo.end, filterJenis]);

  const exportRows: BelumKirimRow[] = useMemo(
    () =>
      analysis.belumList.map((s) => ({
        nama: s.nama,
        nis: s.nis || '',
        nama_kelas: s.nama_kelas || '-',
        nama_guru_tahfidz: s.nama_guru_tahfidz || '-',
        nama_wali: s.nama_wali || '',
        no_hp_wali: s.no_hp_wali || '',
        catatan:
          periodMode === 'harian'
            ? 'Belum kirim hari ini'
            : periodMode === 'mingguan'
            ? 'Belum kirim minggu ini'
            : 'Belum kirim bulan ini',
      })),
    [analysis.belumList, periodMode]
  );

  const handleExportPdf = async () => {
    setExportingPdf(true);
    setError('');
    try {
      await exportBelumKirimPdf({
        pengaturan,
        judulPeriode: dateInfo.judulPeriode,
        rentangLabel: dateInfo.label,
        filterKelasLabel,
        filterAktivitasLabel,
        totalSiswa: analysis.totalSiswa,
        sudahKirim: analysis.sudahCount,
        belumKirim: analysis.belumCount,
        rows: exportRows,
        namaPenandatangan: user.nama_lengkap,
      });
    } catch (err) {
      setError(formatAppError(err, 'Gagal membuat dokumen PDF.'));
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportWord = async () => {
    setExportingWord(true);
    setError('');
    try {
      await exportBelumKirimWord({
        pengaturan,
        judulPeriode: dateInfo.judulPeriode,
        rentangLabel: dateInfo.label,
        filterKelasLabel,
        filterAktivitasLabel,
        totalSiswa: analysis.totalSiswa,
        sudahKirim: analysis.sudahCount,
        belumKirim: analysis.belumCount,
        rows: exportRows,
        namaPenandatangan: user.nama_lengkap,
      });
    } catch (err) {
      setError(formatAppError(err, 'Gagal membuat dokumen Word (.docx).'));
    } finally {
      setExportingWord(false);
    }
  };

  const handleCopyWaRecap = async () => {
    const instansi = pengaturan.nama_instansi || 'MI Syuriyah Pebatan';
    const lines = [
      `Assalamu'alaikum Wr. Wb.`,
      `*REKAP SISWA BELUM MENGIRIM ${filterAktivitasLabel.toUpperCase()}*`,
      `${dateInfo.judulPeriode}: *${dateInfo.label}*`,
      `Kelas: *${filterKelasLabel}*`,
      `Total: ${analysis.totalSiswa} | Sudah: ${analysis.sudahCount} | Belum: *${analysis.belumCount}* (${analysis.persen}%)`,
      ``,
    ];
    if (analysis.belumList.length === 0) {
      lines.push(`Alhamdulillah, seluruh siswa sudah mengirimkan laporan pada periode ini.`);
    } else {
      lines.push(`*Daftar Siswa Belum Mengirim:*`);
      analysis.belumList.forEach((s, i) => {
        lines.push(`${i + 1}. ${s.nama} (Kls ${s.nama_kelas || '-'})`);
      });
      lines.push(
        ``,
        `Mohon bantuannya Bapak/Ibu Wali Murid untuk mendampingi dan mengingatkan ananda mengirimkan setoran melalui link murojaah kelas.`
      );
    }
    lines.push(``, `Wassalamu'alaikum Wr. Wb.`, `— *${instansi}*`);
    const ok = await copyTextSafe(lines.join('\n'));
    if (ok) {
      setCopiedWa(true);
      setTimeout(() => setCopiedWa(false), 2200);
    }
  };

  const buildReminderWaUrl = (s: SiswaItem) => {
    const instansi = pengaturan.nama_instansi || 'MI Syuriyah Pebatan';
    const msg = [
      `Assalamu'alaikum Wr. Wb.`,
      `Yth. Bapak/Ibu ${s.nama_wali || 'Wali Murid'}`,
      ``,
      `Mengingatkan dengan penuh hormat, berdasarkan rekap *${dateInfo.judulPeriode}* (${dateInfo.label}), ananda *${s.nama}* (Kelas ${s.nama_kelas || '-'}) tercatat *belum mengirimkan* laporan *${filterAktivitasLabel}*.`,
      ``,
      `Mohon kiranya dapat mendampingi ananda untuk menyetorkan murojaah/hafalan melalui link resmi kelas. Terima kasih atas kerja sama Bapak/Ibu.`,
      `Wassalamu'alaikum Wr. Wb.`,
      `— *${instansi}*`,
    ].join('\n');
    const phone = formatWaPhone(s.no_hp_wali);
    return phone
      ? `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
  };

  return (
    <div className="space-y-4">
      {/* Controls Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-50 text-red-700 border border-red-200 flex items-center justify-center shrink-0">
              <UserX className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Laporan Siswa Belum Mengirim Hafalan Rumah / Murojaah
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Cek daftar siswa yang belum mengirim per hari, minggu, atau bulan lalu cetak langsung atau unduh sebagai dokumen PDF / Word (.docx).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyWaRecap}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {copiedWa ? (
                <Check className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedWa ? 'Tersalin!' : 'Salin Rekap WA'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak
            </button>
            <button
              type="button"
              disabled={exportingWord || loading}
              onClick={handleExportWord}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer shadow-xs"
            >
              <FileText className="w-3.5 h-3.5" />
              {exportingWord ? 'Menyiapkan...' : 'Unduh Word (.docx)'}
            </button>
            <button
              type="button"
              disabled={exportingPdf || loading}
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer shadow-xs"
            >
              <FileDown className="w-3.5 h-3.5" />
              {exportingPdf ? 'Menyiapkan...' : 'Unduh PDF'}
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Periode Rekap
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'harian', label: 'Harian' },
                  { id: 'mingguan', label: 'Mingguan' },
                  { id: 'bulanan', label: 'Bulanan' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPeriodMode(p.id)}
                  className={`py-1.5 text-[11px] font-bold rounded-md cursor-pointer transition-colors ${
                    periodMode === p.id
                      ? 'bg-white text-emerald-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {periodMode === 'bulanan' ? (
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Pilih Bulan
              </label>
              <input
                type="month"
                value={bulan}
                onChange={(e) => setBulan(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
          ) : (
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                {periodMode === 'mingguan' ? 'Pilih Tanggal (dalam minggu)' : 'Pilih Tanggal'}
              </label>
              <input
                type="date"
                value={tanggal}
                onChange={(e) => setTanggal(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Kelas</label>
            <select
              value={selectedKelasId}
              onChange={(e) => setSelectedKelasId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
            >
              <option value="ALL">Semua Kelas ({kelases.length})</option>
              {kelases.map((k) => (
                <option key={k.id} value={k.id}>
                  Kelas {k.nama_kelas}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Jenis Kegiatan
            </label>
            <select
              value={filterJenis}
              onChange={(e) => setFilterJenis(e.target.value as ActivityFilter)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
            >
              <option value="ALL">Semua (Murojaah &amp; Hafalan Baru)</option>
              <option value="Murojaah">Murojaah Saja</option>
              <option value="Hafalan Baru">Hafalan Baru Saja</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex items-center gap-1.5 font-semibold text-emerald-900">
            <Calendar className="w-3.5 h-3.5" />
            <span>
              {dateInfo.judulPeriode}: {dateInfo.label} · {filterKelasLabel} · {filterAktivitasLabel}
            </span>
          </div>
          {latestReportDate && (
            <button
              type="button"
              onClick={() => {
                setTanggal(latestReportDate);
                setBulan(latestReportDate.slice(0, 7));
              }}
              className="rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
            >
              Tanggal Laporan Terbaru ({latestReportDate})
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setTanggal(today);
              setBulan(today.slice(0, 7));
            }}
            className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            Hari Ini
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 print:hidden">
          {error}
        </div>
      )}

      {/* Printable Header (visible on print) */}
      <div className="hidden print:block text-center border-b-2 border-slate-900 pb-3 mb-4">
        <h2 className="text-lg font-bold uppercase text-emerald-950">
          {pengaturan.nama_instansi || 'MI Syuriyah Pebatan'}
        </h2>
        {pengaturan.alamat_instansi && (
          <p className="text-xs text-slate-600">{pengaturan.alamat_instansi}</p>
        )}
        <h3 className="text-sm font-bold mt-3 text-slate-900">
          LAPORAN SISWA BELUM MENGIRIMKAN HAFALAN RUMAH / MUROJAAH
        </h3>
        <p className="text-xs text-slate-700">
          {dateInfo.judulPeriode}: {dateInfo.label} | {filterKelasLabel} | {filterAktivitasLabel}
        </p>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Total Siswa
          </p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {analysis.totalSiswa}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
            Sudah Mengirim
          </p>
          <p className="text-2xl font-bold text-emerald-900 mt-1 tabular-nums">
            {analysis.sudahCount}
          </p>
        </div>
        <div className="rounded-xl border border-red-200 bg-red-50/60 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-red-700">
            Belum Mengirim
          </p>
          <p className="text-2xl font-bold text-red-800 mt-1 tabular-nums">
            {analysis.belumCount}
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-800">
            Partisipasi
          </p>
          <p className="text-2xl font-bold text-amber-900 mt-1 tabular-nums">
            {analysis.persen}%
          </p>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4 w-12 text-center">No</th>
                <th className="py-3 px-4">Nama Siswa</th>
                <th className="py-3 px-4">Kelas</th>
                <th className="py-3 px-4">Guru Tahfidz</th>
                <th className="py-3 px-4">Wali Murid &amp; No. HP</th>
                <th className="py-3 px-4 text-right print:hidden">Pengingat WA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                    Memuat data siswa...
                  </td>
                </tr>
              ) : analysis.belumList.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm font-medium text-emerald-800">
                    Alhamdulillah, seluruh siswa telah mengirimkan laporan pada periode {dateInfo.label}.
                  </td>
                </tr>
              ) : (
                analysis.belumList.map((s, idx) => {
                  const phone = formatWaPhone(s.no_hp_wali);
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 text-center text-xs text-slate-500 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{s.nama}</p>
                        {s.nis && <p className="text-[11px] font-mono text-slate-400">NIS {s.nis}</p>}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold text-slate-700 whitespace-nowrap">
                        Kelas {s.nama_kelas || '-'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {s.nama_guru_tahfidz || '-'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        <p className="font-medium">{s.nama_wali || '-'}</p>
                        {s.no_hp_wali ? (
                          <p className="font-mono text-[11px] text-slate-500">{s.no_hp_wali}</p>
                        ) : (
                          <p className="text-[11px] text-amber-700">No. HP belum diisi</p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap print:hidden">
                        <a
                          href={buildReminderWaUrl(s)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-600 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          {phone ? 'Ingatkan WA' : 'Buka WA'}
                        </a>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
