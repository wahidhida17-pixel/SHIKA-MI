import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  MessageCircle,
  Search,
  Users,
  User,
  Calendar,
} from 'lucide-react';
import { formatAppError } from '../lib/api';
import {
  fetchKelasList,
  fetchSiswaList,
  formatRentangHafalan,
} from '../lib/firestoreService';
import { formatTanggalIndonesia, getLocalIsoToday } from '../lib/pdfUtils';
import { copyTextSafe } from '../lib/qrUtils';
import type { AuthUser, KelasItem, LaporanRumahItem, SiswaItem } from '../types';

interface LaporanWaliWaCardProps {
  user: AuthUser;
  laporans: LaporanRumahItem[];
  pengaturan?: Record<string, string>;
  refreshKey?: number;
}

type PeriodMode = 'harian' | 'mingguan' | 'bulanan' | 'custom' | 'semua';
type SendMode = 'siswa' | 'kelas';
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
  const day = d.getDay(); // 0=Sun .. 6=Sat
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

interface GroupedStudentReport {
  key: string;
  siswa: SiswaItem | null;
  nama: string;
  namaKelas: string;
  namaWali: string;
  noHpWali: string;
  waPhone: string;
  entries: LaporanRumahItem[];
  totalMenit: number;
}

export const LaporanWaliWaCard: React.FC<LaporanWaliWaCardProps> = ({
  user,
  laporans,
  pengaturan = {},
  refreshKey = 0,
}) => {
  const today = getLocalIsoToday();
  const [siswas, setSiswas] = useState<SiswaItem[]>([]);
  const [kelases, setKelases] = useState<KelasItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [sendMode, setSendMode] = useState<SendMode>('siswa');
  const [periodMode, setPeriodMode] = useState<PeriodMode>('harian');
  const [tanggal, setTanggal] = useState(today);
  const [bulan, setBulan] = useState(today.slice(0, 7));
  const [customStart, setCustomStart] = useState(today);
  const [customEnd, setCustomEnd] = useState(today);
  const [selectedKelasId, setSelectedKelasId] = useState<string>('ALL');
  const [filterJenis, setFilterJenis] = useState<ActivityFilter>('ALL');
  const [search, setSearch] = useState('');
  const [includeBelumInClass, setIncludeBelumInClass] = useState(true);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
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
      setCustomStart(latestReportDate);
      setCustomEnd(latestReportDate);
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
        if (!cancelled) setError(formatAppError(err, 'Gagal memuat data siswa dan kelas.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user.uid, user.role, user.guru_id, refreshKey]);

  const dateRange = useMemo(() => {
    if (periodMode === 'semua') {
      return { start: '0000-01-01', end: '9999-12-31', label: 'Semua Tanggal Tersimpan' };
    }
    if (periodMode === 'harian') {
      return { start: tanggal, end: tanggal, label: formatTanggalIndonesia(tanggal) };
    }
    if (periodMode === 'mingguan') {
      const b = getWeekBounds(tanggal);
      return {
        start: b.start,
        end: b.end,
        label: `${formatTanggalIndonesia(b.start)} – ${formatTanggalIndonesia(b.end)}`,
      };
    }
    if (periodMode === 'bulanan') {
      const b = getMonthBounds(bulan);
      return { start: b.start, end: b.end, label: formatBulanLabel(bulan) };
    }
    const start = customStart <= customEnd ? customStart : customEnd;
    const end = customStart <= customEnd ? customEnd : customStart;
    return {
      start,
      end,
      label:
        start === end
          ? formatTanggalIndonesia(start)
          : `${formatTanggalIndonesia(start)} – ${formatTanggalIndonesia(end)}`,
    };
  }, [periodMode, tanggal, bulan, customStart, customEnd]);

  const siswaById = useMemo(() => {
    const map = new Map<string, SiswaItem>();
    siswas.forEach((s) => map.set(s.id, s));
    return map;
  }, [siswas]);

  const siswaByNameKelas = useMemo(() => {
    const map = new Map<string, SiswaItem>();
    siswas.forEach((s) => {
      map.set(`${normalizeName(s.nama)}|${normalizeKelas(s.nama_kelas)}`, s);
    });
    return map;
  }, [siswas]);

  const selectedKelasObj = useMemo(
    () => kelases.find((k) => k.id === selectedKelasId) || null,
    [kelases, selectedKelasId]
  );

  const instansi = pengaturan.nama_instansi || 'MI Syuriyah Pebatan';

  const matchedReports = useMemo(() => {
    return laporans.filter((l) => {
      if (l.tanggal < dateRange.start || l.tanggal > dateRange.end) return false;
      if (filterJenis !== 'ALL' && l.jenis_kegiatan !== filterJenis) return false;
      if (selectedKelasObj) {
        const matchedSiswa =
          siswaById.get(l.siswa_id) ||
          siswaByNameKelas.get(`${normalizeName(l.nama_siswa)}|${normalizeKelas(l.nama_kelas)}`);
        const byKelasId = matchedSiswa?.kelas_id === selectedKelasObj.id;
        const byKelasName =
          normalizeKelas(l.nama_kelas) === normalizeKelas(selectedKelasObj.nama_kelas);
        if (!byKelasId && !byKelasName) return false;
      }
      return true;
    });
  }, [laporans, dateRange, filterJenis, selectedKelasObj, siswaById, siswaByNameKelas]);

  const groupedStudents = useMemo<GroupedStudentReport[]>(() => {
    const map = new Map<string, GroupedStudentReport>();
    matchedReports.forEach((l) => {
      const matchedSiswa =
        siswaById.get(l.siswa_id) ||
        siswaByNameKelas.get(`${normalizeName(l.nama_siswa)}|${normalizeKelas(l.nama_kelas)}`) ||
        null;
      const key =
        matchedSiswa?.id ||
        `${normalizeName(l.nama_siswa)}|${normalizeKelas(l.nama_kelas)}|${l.siswa_id}`;
      const existing = map.get(key);
      if (existing) {
        existing.entries.push(l);
        existing.totalMenit += Number(l.durasi_menit || 0);
      } else {
        const hp = matchedSiswa?.no_hp_wali || '';
        map.set(key, {
          key,
          siswa: matchedSiswa,
          nama: matchedSiswa?.nama || l.nama_siswa || 'Siswa',
          namaKelas: matchedSiswa?.nama_kelas || l.nama_kelas || '-',
          namaWali: matchedSiswa?.nama_wali || 'Wali Murid',
          noHpWali: hp,
          waPhone: formatWaPhone(hp),
          entries: [l],
          totalMenit: Number(l.durasi_menit || 0),
        });
      }
    });

    const q = search.trim().toLowerCase();
    return Array.from(map.values())
      .filter((g) => {
        if (!q) return true;
        return (
          g.nama.toLowerCase().includes(q) ||
          g.namaKelas.toLowerCase().includes(q) ||
          g.namaWali.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.namaKelas.localeCompare(b.namaKelas) || a.nama.localeCompare(b.nama));
  }, [matchedReports, siswaById, siswaByNameKelas, search]);

  const buildStudentMessage = (g: GroupedStudentReport): string => {
    const kegiatanLabel =
      filterJenis === 'ALL' ? 'Murojaah / Hafalan Rumah' : filterJenis;
    const lines = g.entries.map((e, i) => {
      const rentang = formatRentangHafalan(e.ayat_awal, e.ayat_akhir, e.kategori, e.judul_hafalan);
      const evalPart =
        e.status_evaluasi === 'Sudah dievaluasi' && e.nilai_evaluasi !== null
          ? ` (Nilai: ${e.nilai_evaluasi})`
          : e.status_evaluasi === 'Perlu pengulangan'
          ? ' (Perlu pengulangan)'
          : '';
      return `${i + 1}. [${e.jenis_kegiatan}] ${e.judul_hafalan || '-'} (${rentang}) · ${e.durasi_menit} mnt — ${e.tanggal}${evalPart}`;
    });

    const notes = g.entries
      .filter((e) => e.catatan_guru && e.catatan_guru.trim())
      .map((e) => `- ${e.judul_hafalan}: ${e.catatan_guru.trim()}`);

    const parts = [
      `Assalamu'alaikum Wr. Wb.`,
      `Yth. Bapak/Ibu ${g.namaWali || 'Wali Murid'}`,
      ``,
      `Alhamdulillah, kami informasikan bahwa ananda *${g.nama}* (Kelas ${g.namaKelas}) telah melaksanakan laporan *${kegiatanLabel}* pada periode *${dateRange.label}*:`,
      ``,
      ...lines,
      ``,
      `Total durasi belajar: *${g.totalMenit} menit*`,
    ];
    if (notes.length > 0) {
      parts.push('', 'Catatan Guru:', ...notes);
    }
    parts.push(
      '',
      `Terima kasih atas pendampingan dan dukungan Bapak/Ibu di rumah. Semoga ananda senantiasa diberi kemudahan dan keberkahan dalam menghafal Al-Qur'an.`,
      `Wassalamu'alaikum Wr. Wb.`,
      `— *${instansi}*`
    );
    return parts.join('\n');
  };

  const classRecaps = useMemo(() => {
    const targetKelases = selectedKelasObj ? [selectedKelasObj] : kelases;
    return targetKelases.map((k) => {
      const kNorm = normalizeKelas(k.nama_kelas);
      const studentsInClass = siswas.filter(
        (s) => s.kelas_id === k.id || normalizeKelas(s.nama_kelas) === kNorm
      );
      const submittedInClass = groupedStudents.filter(
        (g) => g.siswa?.kelas_id === k.id || normalizeKelas(g.namaKelas) === kNorm
      );
      const submittedIds = new Set(
        submittedInClass.map((g) => g.siswa?.id).filter((id): id is string => Boolean(id))
      );
      const submittedNames = new Set(submittedInClass.map((g) => normalizeName(g.nama)));
      const notSubmitted = studentsInClass.filter(
        (s) => !submittedIds.has(s.id) && !submittedNames.has(normalizeName(s.nama))
      );

      const kegiatanLabel =
        filterJenis === 'ALL' ? 'Murojaah / Hafalan Rumah' : filterJenis;

      const lines: string[] = [
        `Assalamu'alaikum Wr. Wb.`,
        `*LAPORAN ${kegiatanLabel.toUpperCase()} — KELAS ${k.nama_kelas}*`,
        `Periode: *${dateRange.label}*`,
        `Total Siswa: ${studentsInClass.length} | Sudah Mengirim: *${submittedInClass.length}* | Belum Mengirim: *${notSubmitted.length}*`,
        ``,
      ];

      if (submittedInClass.length > 0) {
        lines.push(`*Alhamdulillah, Siswa yang Sudah Mengirim (${submittedInClass.length}):*`);
        submittedInClass.forEach((g, idx) => {
          const ringkasan = g.entries
            .map((e) => `${e.judul_hafalan || '-'} (${e.jenis_kegiatan})`)
            .join(', ');
          lines.push(`${idx + 1}. ${g.nama} — ${ringkasan}`);
        });
      } else {
        lines.push(`Belum ada siswa Kelas ${k.nama_kelas} yang mengirimkan laporan pada periode ini.`);
      }

      if (includeBelumInClass && notSubmitted.length > 0) {
        lines.push(``);
        lines.push(`*Mohon Mengingatkan Ananda yang Belum Mengirim (${notSubmitted.length}):*`);
        notSubmitted.forEach((s, idx) => {
          lines.push(`${idx + 1}. ${s.nama}`);
        });
      }

      lines.push(
        ``,
        `Terima kasih atas kerja sama Bapak/Ibu Wali Murid. Semoga Allah mudahkan langkah ananda dalam menjaga hafalan.`,
        `Wassalamu'alaikum Wr. Wb.`,
        `— *${instansi}*`
      );

      return {
        kelas: k,
        totalSiswa: studentsInClass.length,
        sudahCount: submittedInClass.length,
        belumCount: notSubmitted.length,
        message: lines.join('\n'),
      };
    });
  }, [kelases, selectedKelasObj, siswas, groupedStudents, filterJenis, dateRange.label, includeBelumInClass, instansi]);

  const handleCopy = async (key: string, text: string) => {
    const ok = await copyTextSafe(text);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2200);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50/70 to-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Kirim Laporan Wali Murid via WhatsApp
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Buat dan kirim laporan siswa yang <strong>sudah</strong> murojaah atau hafalan baru dari rumah langsung ke WA wali murid (per siswa) atau grup kelas.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setSendMode('siswa')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                sendMode === 'siswa'
                  ? 'bg-white text-emerald-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              Per Siswa
            </button>
            <button
              type="button"
              onClick={() => setSendMode('kelas')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                sendMode === 'kelas'
                  ? 'bg-white text-emerald-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Per Kelas
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Periode Laporan
            </label>
            <select
              value={periodMode}
              onChange={(e) => setPeriodMode(e.target.value as PeriodMode)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
            >
              <option value="harian">Harian</option>
              <option value="mingguan">Mingguan (Senin–Minggu)</option>
              <option value="bulanan">Bulanan</option>
              <option value="custom">Rentang Tanggal</option>
              <option value="semua">Semua Data Tersimpan</option>
            </select>
          </div>

          {periodMode === 'semua' ? (
            <div className="flex flex-col justify-end">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-[11px] font-medium text-emerald-900">
                Menampilkan seluruh riwayat laporan ({laporans.length} data)
              </div>
            </div>
          ) : periodMode === 'bulanan' ? (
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
          ) : periodMode === 'custom' ? (
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Dari</label>
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Sampai</label>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs"
                />
              </div>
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

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 font-medium text-emerald-900">
              <Calendar className="w-3.5 h-3.5" />
              <span>Periode aktif: {dateRange.label}</span>
            </div>
            {latestReportDate && (
              <button
                type="button"
                onClick={() => {
                  setPeriodMode('harian');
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
                setPeriodMode('harian');
                setTanggal(today);
                setBulan(today.slice(0, 7));
              }}
              className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Hari Ini
            </button>
          </div>
          {sendMode === 'kelas' ? (
            <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={includeBelumInClass}
                onChange={(e) => setIncludeBelumInClass(e.target.checked)}
                className="accent-emerald-700"
              />
              Sertakan daftar siswa yang belum mengirim di pesan kelas
            </label>
          ) : (
            <span className="font-semibold text-slate-700">
              {groupedStudents.length} siswa sudah mengirim ({matchedReports.length} laporan)
            </span>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Memuat data siswa dan laporan...
        </div>
      ) : sendMode === 'siswa' ? (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="p-3 border-b border-slate-100 flex items-center gap-2">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama siswa atau wali murid..."
                className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-1.5 text-xs focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          {groupedStudents.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              Belum ada siswa yang mengirimkan laporan pada periode <strong>{dateRange.label}</strong>.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {groupedStudents.map((g) => {
                const msg = buildStudentMessage(g);
                const waUrl = g.waPhone
                  ? `https://wa.me/${g.waPhone}?text=${encodeURIComponent(msg)}`
                  : `https://wa.me/?text=${encodeURIComponent(msg)}`;
                const isExpanded = expandedKey === g.key;
                const isCopied = copiedKey === g.key;
                return (
                  <div key={g.key} className="p-4 space-y-3 hover:bg-slate-50/50">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">{g.nama}</span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                            Kls {g.namaKelas}
                          </span>
                          <span className="rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                            {g.entries.length} laporan · {g.totalMenit} mnt
                          </span>
                        </div>
                        <p className="text-xs text-slate-600">
                          Wali: <strong>{g.namaWali}</strong>{' '}
                          {g.noHpWali ? (
                            <span className="font-mono text-emerald-800">({g.noHpWali})</span>
                          ) : (
                            <span className="text-amber-700 font-medium">(No. HP belum diisi)</span>
                          )}
                        </p>
                        <p className="text-xs text-slate-500">
                          {g.entries
                            .map((e) => `${e.judul_hafalan || '-'} (${e.jenis_kegiatan})`)
                            .join(' · ')}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setExpandedKey(isExpanded ? null : g.key)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          {isExpanded ? 'Tutup Pesan' : 'Lihat Pesan'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(g.key, msg)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                          {isCopied ? 'Tersalin' : 'Salin'}
                        </button>
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 shadow-xs"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          {g.waPhone ? 'Kirim WA Wali' : 'Buka WA'}
                        </a>
                      </div>
                    </div>

                    {isExpanded && (
                      <pre className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed">
                        {msg}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {classRecaps.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              Belum ada data kelas tersedia.
            </div>
          ) : (
            classRecaps.map((recap) => {
              const key = `kelas_${recap.kelas.id}`;
              const isCopied = copiedKey === key;
              const waUrl = `https://wa.me/?text=${encodeURIComponent(recap.message)}`;
              return (
                <div
                  key={recap.kelas.id}
                  className="rounded-xl border border-slate-200 bg-white overflow-hidden"
                >
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">
                        Kelas {recap.kelas.nama_kelas}
                      </h4>
                      <p className="text-xs text-slate-600">
                        Total {recap.totalSiswa} siswa ·{' '}
                        <span className="text-emerald-700 font-semibold">
                          {recap.sudahCount} sudah mengirim
                        </span>{' '}
                        ·{' '}
                        <span className="text-red-600 font-semibold">
                          {recap.belumCount} belum mengirim
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopy(key, recap.message)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        {isCopied ? (
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {isCopied ? 'Tersalin!' : 'Salin Pesan'}
                      </button>
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 shadow-xs"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Kirim ke Grup WA Kelas
                      </a>
                    </div>
                  </div>
                  <div className="p-4">
                    <pre className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed max-h-72 overflow-y-auto">
                      {recap.message}
                    </pre>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
