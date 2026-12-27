import React, { useEffect, useRef, useState } from 'react';
import Chart from 'chart.js/auto';
import { FileDown, FileText, Printer, X } from 'lucide-react';
import { formatAppError } from '../lib/api';
import {
  computePredikat,
  fetchLaporanRumahList,
  fetchMonitoringSummary,
  fetchSetoranSekolahList,
  fetchSiswaList,
  fetchTargetHafalanList,
  formatRentangHafalan,
} from '../lib/firestoreService';
import {
  exportBukuPenghubungPdf,
  formatTanggalIndonesia,
  getKopLines,
} from '../lib/pdfUtils';
import { exportBukuPenghubungWord } from '../lib/wordUtils';
import type {
  AuthUser,
  LaporanRumahItem,
  MonitoringSummary,
  SetoranSekolahItem,
  TargetHafalanItem,
} from '../types';
import { useHistoryOverlay } from '../hooks/useHistoryOverlay';

interface MonitoringViewProps {
  user: AuthUser;
  pengaturan: Record<string, string>;
}

export const MonitoringView: React.FC<MonitoringViewProps> = ({ user, pengaturan }) => {
  const [summary, setSummary] = useState<MonitoringSummary | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [passbookStudent, setPassbookStudent] = useState<MonitoringSummary['perSiswa'][0] | null>(null);
  useHistoryOverlay(Boolean(passbookStudent), () => setPassbookStudent(null), 'passbook-modal');
  const [passbookNis, setPassbookNis] = useState('');
  const [passbookSetoran, setPassbookSetoran] = useState<SetoranSekolahItem[]>([]);
  const [passbookRumah, setPassbookRumah] = useState<LaporanRumahItem[]>([]);
  const [passbookTarget, setPassbookTarget] = useState<TargetHafalanItem[]>([]);
  const [passbookLoading, setPassbookLoading] = useState(false);
  const [downloadingPassbook, setDownloadingPassbook] = useState(false);
  const [downloadingPassbookWord, setDownloadingPassbookWord] = useState(false);
  const [passbookError, setPassbookError] = useState('');

  const monthlyCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const classCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const studentCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const evalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const juzFashCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const chartsRef = useRef<Chart[]>([]);

  useEffect(() => {
    setLoading(true);
    setError('');
    fetchMonitoringSummary(user)
      .then((data) => setSummary(data))
      .catch((err) => setError(formatAppError(err, 'Gagal memuat data monitoring.')))
      .finally(() => setLoading(false));
  }, [user]);

  useEffect(() => {
    chartsRef.current.forEach((c) => c.destroy());
    chartsRef.current = [];
    if (!summary) return;

    const isDark = document.documentElement.classList.contains('dark');
    const gridColor = isDark ? '#334155' : '#e2e8f0';
    const textColor = isDark ? '#94a3b8' : '#64748b';

    // 1. Monthly Trend Chart
    if (monthlyCanvasRef.current) {
      const labels = summary.bulanan.length > 0 ? summary.bulanan.map((b) => b.bulan) : ['Belum Ada Data'];
      const c1 = new Chart(monthlyCanvasRef.current, {
        type: 'bar',
        data: {
          labels,
          datasets: [
            {
              label: 'Setoran Sekolah',
              data: summary.bulanan.length > 0 ? summary.bulanan.map((b) => b.setoran_sekolah) : [0],
              backgroundColor: '#047857',
              borderRadius: 4,
            },
            {
              label: 'Hafalan Baru Rumah',
              data: summary.bulanan.length > 0 ? summary.bulanan.map((b) => b.hafalan_baru) : [0],
              backgroundColor: '#10b981',
              borderRadius: 4,
            },
            {
              label: 'Murojaah Rumah',
              data: summary.bulanan.length > 0 ? summary.bulanan.map((b) => b.murojaah) : [0],
              backgroundColor: '#d97706',
              borderRadius: 4,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: 'bottom', labels: { color: textColor } } },
          scales: {
            x: { grid: { color: gridColor }, ticks: { color: textColor } },
            y: { beginAtZero: true, grid: { color: gridColor }, ticks: { color: textColor, precision: 0 } },
          },
        },
      });
      chartsRef.current.push(c1);
    }

    // 2. Class Comparison Chart
    if (classCanvasRef.current) {
      const cls = summary.perKelas;
      const c2 = new Chart(classCanvasRef.current, {
        type: 'bar',
        data: {
          labels: cls.length > 0 ? cls.map((c) => `Kelas ${c.nama_kelas}`) : ['Belum Ada'],
          datasets: [
            {
              label: 'Setoran Sekolah',
              data: cls.length > 0 ? cls.map((c) => c.setoran_sekolah) : [0],
              backgroundColor: '#047857',
              borderRadius: 4,
            },
            {
              label: 'Murojaah',
              data: cls.length > 0 ? cls.map((c) => c.murojaah) : [0],
              backgroundColor: '#d97706',
              borderRadius: 4,
            },
            {
              label: 'Target Tercapai',
              data: cls.length > 0 ? cls.map((c) => c.target_tercapai) : [0],
              backgroundColor: '#0f766e',
              borderRadius: 4,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: 'bottom', labels: { color: textColor } } },
          scales: {
            x: { grid: { color: gridColor }, ticks: { color: textColor } },
            y: { beginAtZero: true, grid: { color: gridColor }, ticks: { color: textColor, precision: 0 } },
          },
        },
      });
      chartsRef.current.push(c2);
    }

    // 3. Per Student Progress Chart
    if (studentCanvasRef.current) {
      const students =
        selectedStudentId === 'ALL'
          ? summary.perSiswa.slice(0, 10)
          : summary.perSiswa.filter((s) => s.id === selectedStudentId);

      const c3 = new Chart(studentCanvasRef.current, {
        type: 'bar',
        data: {
          labels: students.length > 0 ? students.map((s) => s.nama) : ['Belum Ada'],
          datasets: [
            {
              label: 'Setoran Sekolah',
              data: students.length > 0 ? students.map((s) => s.jumlah_setoran_sekolah) : [0],
              backgroundColor: '#047857',
              borderRadius: 4,
            },
            {
              label: 'Hafalan Baru',
              data: students.length > 0 ? students.map((s) => s.jumlah_hafalan_baru) : [0],
              backgroundColor: '#34d399',
              borderRadius: 4,
            },
            {
              label: 'Murojaah',
              data: students.length > 0 ? students.map((s) => s.jumlah_murojaah) : [0],
              backgroundColor: '#d97706',
              borderRadius: 4,
            },
          ],
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: 'bottom', labels: { color: textColor } } },
          scales: {
            x: { beginAtZero: true, grid: { color: gridColor }, ticks: { color: textColor, precision: 0 } },
            y: { grid: { color: gridColor }, ticks: { color: textColor } },
          },
        },
      });
      chartsRef.current.push(c3);
    }

    // 4. Evaluasi Recap Doughnut
    if (evalCanvasRef.current) {
      const mapEval = new Map(summary.rekapEvaluasi.map((r) => [r.status_evaluasi, r.jumlah]));
      const c4 = new Chart(evalCanvasRef.current, {
        type: 'doughnut',
        data: {
          labels: ['Sudah dievaluasi', 'Belum dievaluasi', 'Perlu pengulangan'],
          datasets: [
            {
              data: [
                mapEval.get('Sudah dievaluasi') ?? 0,
                mapEval.get('Belum dievaluasi') ?? 0,
                mapEval.get('Perlu pengulangan') ?? 0,
              ],
              backgroundColor: ['#047857', '#d97706', '#dc2626'],
              borderWidth: 0,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: 'bottom', labels: { color: textColor } } },
        },
      });
      chartsRef.current.push(c4);
    }

    // 5. Juz 30 & Fashohati Completion Percentage per Class
    if (juzFashCanvasRef.current) {
      const cls = summary.perKelas;
      const c5 = new Chart(juzFashCanvasRef.current, {
        type: 'bar',
        data: {
          labels: cls.length > 0 ? cls.map((c) => `Kelas ${c.nama_kelas}`) : ['Belum Ada'],
          datasets: [
            {
              label: 'Ketuntasan Juz 30 (%)',
              data: cls.length > 0 ? cls.map((c) => c.juz30_persen) : [0],
              backgroundColor: '#047857',
              borderRadius: 4,
            },
            {
              label: 'Ketuntasan Fashohati (%)',
              data: cls.length > 0 ? cls.map((c) => c.fashohati_persen) : [0],
              backgroundColor: '#0284c7',
              borderRadius: 4,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: 'bottom', labels: { color: textColor } } },
          scales: {
            x: { grid: { color: gridColor }, ticks: { color: textColor } },
            y: { beginAtZero: true, max: 100, grid: { color: gridColor }, ticks: { color: textColor, callback: (value) => `${value}%` } },
          },
        },
      });
      chartsRef.current.push(c5);
    }

    return () => {
      chartsRef.current.forEach((c) => c.destroy());
      chartsRef.current = [];
    };
  }, [summary, selectedStudentId]);

  const openPassbook = async (s: MonitoringSummary['perSiswa'][0]) => {
    setPassbookLoading(true);
    setPassbookError('');
    setPassbookStudent(s);
    setPassbookNis('');
    try {
      const [allSiswa, allSetoran, allRumah, allTarget] = await Promise.all([
        fetchSiswaList(user),
        fetchSetoranSekolahList(user),
        fetchLaporanRumahList(user),
        fetchTargetHafalanList(user),
      ]);
      const found = allSiswa.find((item) => item.id === s.id);
      setPassbookNis(found?.nis || '');
      setPassbookSetoran(allSetoran.filter((st) => st.siswa_id === s.id));
      setPassbookRumah(allRumah.filter((r) => r.siswa_id === s.id));
      setPassbookTarget(allTarget.filter((t) => t.siswa_id === s.id));
    } catch (err) {
      setPassbookSetoran([]);
      setPassbookRumah([]);
      setPassbookTarget([]);
      setPassbookError(formatAppError(err, 'Gagal memuat rincian Buku Penghubung.'));
    } finally {
      setPassbookLoading(false);
    }
  };

  const handleDownloadPassbookPdf = async () => {
    if (!passbookStudent) return;
    setDownloadingPassbook(true);
    setPassbookError('');
    try {
      await exportBukuPenghubungPdf({
        pengaturan,
        student: {
          ...passbookStudent,
          nis: passbookNis,
        },
        targets: passbookTarget,
        setorans: passbookSetoran,
        rumahs: passbookRumah,
      });
    } catch (err) {
      setPassbookError(formatAppError(err, 'Gagal membuat file PDF Buku Penghubung.'));
    } finally {
      setDownloadingPassbook(false);
    }
  };

  const handleDownloadPassbookWord = async () => {
    if (!passbookStudent) return;
    setDownloadingPassbookWord(true);
    setPassbookError('');
    try {
      await exportBukuPenghubungWord({
        pengaturan,
        student: {
          ...passbookStudent,
          nis: passbookNis,
        },
        targets: passbookTarget,
        setorans: passbookSetoran,
        rumahs: passbookRumah,
      });
    } catch (err) {
      setPassbookError(formatAppError(err, 'Gagal membuat file Word Buku Penghubung.'));
    } finally {
      setDownloadingPassbookWord(false);
    }
  };

  const kopLines = getKopLines(pengaturan);

  if (loading) {
    return <p className="text-sm text-slate-500">Memuat grafik perkembangan...</p>;
  }
  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        {error}
      </div>
    );
  }
  if (!summary) return null;

  return (
    <div className="space-y-6">
      <div className={passbookStudent ? 'space-y-6 no-print' : 'space-y-6'}>
      <div>
        <h2 className="text-xl font-bold text-slate-900">
          Monitoring &amp; Grafik Perkembangan Hafalan
        </h2>
        <p className="text-sm text-slate-600 mt-0.5">
          Pemantauan target vs realisasi, jumlah hafalan baru, murojaah, serta rekap evaluasi guru.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Hafalan Baru Rumah</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {summary.kpis.totalHafalanBaruRumah}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Aktivitas Murojaah</p>
          <p className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
            {summary.kpis.totalMurojaah}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Realisasi Target</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {summary.kpis.targetTercapai} / {summary.kpis.totalTarget}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Belum Dievaluasi Guru</p>
          <p className="text-2xl font-bold text-red-600 mt-1 tabular-nums">
            {summary.kpis.belumDievaluasi}
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 bg-white p-5 min-w-0 overflow-hidden">
          <h3 className="text-sm font-bold text-slate-900 mb-3">
            Tren Bulanan Setoran, Hafalan Baru &amp; Murojaah
          </h3>
          <div className="h-64 relative w-full">
            <canvas ref={monthlyCanvasRef} />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 min-w-0 overflow-hidden">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Perkembangan Per Kelas</h3>
          <div className="h-64 relative w-full">
            <canvas ref={classCanvasRef} />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-bold text-slate-900">Perkembangan Per Siswa</h3>
            {user.role !== 'SISWA' && summary.perSiswa.length > 0 && (
              <select
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-700"
              >
                <option value="ALL">10 Siswa Teratas</option>
                {summary.perSiswa.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nama}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="h-64 relative w-full">
            <canvas ref={studentCanvasRef} />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 min-w-0 overflow-hidden">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Rekap Status Evaluasi Guru</h3>
          <div className="h-64 relative w-full">
            <canvas ref={evalCanvasRef} />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 min-w-0 overflow-hidden lg:col-span-2">
          <h3 className="text-sm font-bold text-slate-900 mb-1">
            Analitik Perbandingan Ketuntasan Juz 30 &amp; Fashohati Antar Kelas (%)
          </h3>
          <p className="text-xs text-slate-500 mb-3">Persentase target hafalan yang tercapai per kategori di setiap kelas</p>
          <div className="h-72 relative w-full">
            <canvas ref={juzFashCanvasRef} />
          </div>
        </div>
      </div>

      {/* Detailed Student Recap Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Rekap Capaian &amp; Buku Penghubung Siswa</h3>
          <span className="text-xs text-slate-500">Klik &quot;Buku Penghubung&quot; untuk mencetak laporan rapor individu</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Siswa</th>
                <th className="py-3 px-4">Kelas</th>
                <th className="py-3 px-4 text-right">Setoran Sekolah</th>
                <th className="py-3 px-4 text-right">Rata Nilai</th>
                <th className="py-3 px-4 text-right">Hafalan Baru</th>
                <th className="py-3 px-4 text-right">Murojaah</th>
                <th className="py-3 px-4 text-right">Target Tercapai</th>
                <th className="py-3 px-4 text-center">Buku Penghubung</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {summary.perSiswa.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    Belum ada data siswa.
                  </td>
                </tr>
              ) : (
                summary.perSiswa.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-medium text-slate-900">{s.nama}</td>
                    <td className="py-3 px-4 text-slate-600">{s.nama_kelas || '-'}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {s.jumlah_setoran_sekolah}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      {s.rata_nilai_sekolah || '-'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {s.jumlah_hafalan_baru}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {s.jumlah_murojaah}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {s.target_tercapai} / {s.total_target}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => openPassbook(s)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer shadow-xs"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Buku Penghubung
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      </div>

      {/* Passbook / Buku Penghubung Modal */}
      {passbookStudent && (
        <div className="print-modal-root fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <div className="print-modal-card w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white shadow-2xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 no-print">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-800 text-amber-300 flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Buku Penghubung Tahfidz Digital</h3>
                  <p className="text-xs text-slate-500">Rekap Resmi Capaian Hafalan Al-Qur&apos;an &amp; Fashohati</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={passbookLoading || downloadingPassbookWord}
                  onClick={handleDownloadPassbookWord}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-700 bg-white px-3 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-60 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  {downloadingPassbookWord ? 'Menyiapkan Word...' : 'Unduh Word'}
                </button>
                <button
                  type="button"
                  disabled={passbookLoading || downloadingPassbook}
                  onClick={handleDownloadPassbookPdf}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  {downloadingPassbook ? 'Menyiapkan PDF...' : 'Unduh PDF'}
                </button>
                <button
                  type="button"
                  disabled={passbookLoading}
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-60 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Cetak
                </button>
                <button
                  type="button"
                  onClick={() => setPassbookStudent(null)}
                  aria-label="Tutup Buku Penghubung"
                  className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {passbookError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 no-print">
                {passbookError}
              </div>
            )}

            {/* Passbook Printable Content */}
            <div className="print-sheet space-y-5 text-slate-800">
              {/* Official Kop Surat */}
              <div className="break-inside-avoid flex items-center justify-between gap-4 border-b-4 border-double border-slate-900 pb-3.5">
                <div className="w-16 h-16 flex items-center justify-center shrink-0">
                  {pengaturan.kop_logo_kiri_url ? (
                    <img
                      src={pengaturan.kop_logo_kiri_url}
                      alt="Logo Kiri Madrasah"
                      className="max-w-full max-h-full object-contain"
                    />
                  ) : null}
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
                            ? 'text-[11px] text-slate-700 leading-snug'
                            : isTopSub
                            ? 'text-xs font-bold uppercase tracking-wide text-slate-800 leading-snug'
                            : 'text-sm sm:text-base font-extrabold uppercase tracking-wide text-emerald-950 leading-snug'
                        }
                      >
                        {line}
                      </p>
                    );
                  })}
                </div>
                <div className="w-16 h-16 flex items-center justify-center shrink-0">
                  {pengaturan.kop_logo_kanan_url ? (
                    <img
                      src={pengaturan.kop_logo_kanan_url}
                      alt="Logo Kanan Madrasah"
                      className="max-w-full max-h-full object-contain"
                    />
                  ) : null}
                </div>
              </div>

              <div className="break-inside-avoid text-center space-y-0.5">
                <h1 className="text-sm font-extrabold uppercase tracking-wide text-slate-900">
                  BUKU PENGHUBUNG &amp; KARTU KONTROL TAHFIDZ AL-QUR&apos;AN SISWA
                </h1>
                <p className="text-[11px] text-slate-600">
                  Tahun Pelajaran {pengaturan.tahun_pelajaran_aktif || '2026/2027'} · Semester{' '}
                  {pengaturan.semester_aktif || 'Ganjil'}
                </p>
              </div>

              <div className="break-inside-avoid grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                <div className="space-y-1">
                  <p>
                    <span className="font-semibold text-slate-600">Nama Siswa:</span>{' '}
                    <span className="font-bold text-slate-900">
                      {passbookStudent.nama}
                      {passbookNis ? ` (${passbookNis})` : ''}
                    </span>
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Kelas / Tingkat:</span>{' '}
                    {passbookStudent.nama_kelas ? `Kelas ${passbookStudent.nama_kelas}` : '-'}
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Rata-rata Nilai:</span>{' '}
                    <span className="font-bold text-emerald-700">
                      {passbookStudent.rata_nilai_sekolah
                        ? `${passbookStudent.rata_nilai_sekolah} (${computePredikat(passbookStudent.rata_nilai_sekolah)})`
                        : '-'}
                    </span>
                  </p>
                </div>
                <div className="space-y-1">
                  <p>
                    <span className="font-semibold text-slate-600">Guru Tahfidz Pembimbing:</span>{' '}
                    {passbookStudent.nama_guru || '-'}
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Setoran Sekolah:</span>{' '}
                    {passbookStudent.jumlah_setoran_sekolah} kali
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Murojaah &amp; Rumah:</span>{' '}
                    {passbookStudent.jumlah_murojaah + passbookStudent.jumlah_hafalan_baru} kali
                    (Target {passbookStudent.target_tercapai}/{passbookStudent.total_target})
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  1. Target Hafalan Semester Aktif ({passbookTarget.length})
                </h4>
                {passbookLoading ? (
                  <p className="text-xs text-slate-500 py-3 text-center">Memuat target hafalan...</p>
                ) : passbookTarget.length === 0 ? (
                  <p className="text-xs text-slate-500 italic">Belum ada target yang ditetapkan.</p>
                ) : (
                  <div className="print-table-wrap rounded-lg border border-slate-200 overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-blue-50 font-semibold text-slate-700 border-b border-slate-200">
                        <tr>
                          <th className="py-2 px-3">Materi / Surah</th>
                          <th className="py-2 px-3">Kategori</th>
                          <th className="py-2 px-3">Rentang</th>
                          <th className="py-2 px-3">Semester</th>
                          <th className="py-2 px-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {passbookTarget.map((t) => (
                          <tr key={t.id}>
                            <td className="py-2 px-3 font-medium text-slate-900">{t.judul_hafalan}</td>
                            <td className="py-2 px-3 text-slate-600">{t.kategori}</td>
                            <td className="py-2 px-3 font-mono whitespace-nowrap">
                              {formatRentangHafalan(t.ayat_awal, t.ayat_akhir, t.kategori, t.judul_hafalan)}
                            </td>
                            <td className="py-2 px-3">{t.semester} {t.tahun_pelajaran}</td>
                            <td
                              className={`py-2 px-3 font-semibold ${
                                t.status === 'Tercapai' ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {t.status}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  2. Riwayat Setoran Hafalan di Madrasah ({passbookSetoran.length})
                </h4>
                {passbookLoading ? (
                  <p className="text-xs text-slate-500 py-3 text-center">Memuat riwayat setoran...</p>
                ) : passbookSetoran.length === 0 ? (
                  <p className="text-xs text-slate-500 italic">Belum ada riwayat setoran.</p>
                ) : (
                  <div className="print-table-wrap rounded-lg border border-slate-200 overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-emerald-50 font-semibold text-slate-700 border-b border-slate-200">
                        <tr>
                          <th className="py-2 px-3">Tanggal</th>
                          <th className="py-2 px-3">Materi</th>
                          <th className="py-2 px-3">Ayat / Hal</th>
                          <th className="py-2 px-3 text-right">Nilai</th>
                          <th className="py-2 px-3">Predikat &amp; Catatan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {passbookSetoran.map((st) => (
                          <tr key={st.id}>
                            <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">{st.tanggal}</td>
                            <td className="py-2 px-3 font-medium text-slate-900">{st.judul_hafalan}</td>
                            <td className="py-2 px-3 font-mono whitespace-nowrap">
                              {formatRentangHafalan(st.ayat_awal, st.ayat_akhir, st.kategori, st.judul_hafalan)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">{st.nilai}</td>
                            <td className="py-2 px-3">
                              <span className="font-semibold text-emerald-700">{st.predikat}</span>
                              {st.catatan ? <p className="text-[11px] text-slate-600 mt-0.5">{st.catatan}</p> : null}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  3. Riwayat Murojaah &amp; Hafalan di Rumah ({passbookRumah.length})
                </h4>
                {passbookLoading ? (
                  <p className="text-xs text-slate-500 py-3 text-center">Memuat riwayat murojaah...</p>
                ) : passbookRumah.length === 0 ? (
                  <p className="text-xs text-slate-500 italic">Belum ada riwayat murojaah / hafalan rumah.</p>
                ) : (
                  <div className="print-table-wrap rounded-lg border border-slate-200 overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-amber-50 font-semibold text-slate-700 border-b border-slate-200">
                        <tr>
                          <th className="py-2 px-3">Tanggal</th>
                          <th className="py-2 px-3">Jenis</th>
                          <th className="py-2 px-3">Materi</th>
                          <th className="py-2 px-3 text-right">Durasi</th>
                          <th className="py-2 px-3">Evaluasi Guru</th>
                          <th className="py-2 px-3 text-right">Nilai</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {passbookRumah.map((r) => (
                          <tr key={r.id}>
                            <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">{r.tanggal}</td>
                            <td className="py-2 px-3 font-medium text-emerald-800">{r.jenis_kegiatan}</td>
                            <td className="py-2 px-3">
                              {r.judul_hafalan} (
                              {formatRentangHafalan(r.ayat_awal, r.ayat_akhir, r.kategori, r.judul_hafalan)})
                            </td>
                            <td className="py-2 px-3 text-right font-mono whitespace-nowrap">{r.durasi_menit} mnt</td>
                            <td className="py-2 px-3">
                              <span className="font-medium">{r.status_evaluasi}</span>
                              {r.catatan_guru ? (
                                <p className="text-[11px] text-slate-600 mt-0.5">{r.catatan_guru}</p>
                              ) : null}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">{r.nilai_evaluasi ?? '-'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="break-inside-avoid grid grid-cols-2 pt-6 text-xs text-center">
                <div>
                  <p className="text-slate-600">Mengetahui,</p>
                  <p className="font-bold text-slate-900 mt-0.5">Orang Tua / Wali Murid</p>
                  <div className="h-16" />
                  <p className="font-semibold text-slate-800 border-b border-slate-400 inline-block min-w-[160px] pb-0.5">
                    ( ........................................ )
                  </p>
                </div>
                <div>
                  <p className="text-slate-600">
                    {pengaturan.kota_surat || 'Brebes'}, {formatTanggalIndonesia()}
                  </p>
                  <p className="font-bold text-slate-900 mt-0.5">Guru Tahfidz Pembimbing</p>
                  <div className="h-16" />
                  <p className="font-semibold text-slate-800 border-b border-slate-400 inline-block min-w-[160px] pb-0.5">
                    {passbookStudent.nama_guru || 'Ustadz / Ustadzah'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
