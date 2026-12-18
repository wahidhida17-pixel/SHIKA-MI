import React, { useEffect, useRef, useState } from 'react';
import Chart from 'chart.js/auto';
import { ArrowRight, BookCheck, CheckSquare, Target } from 'lucide-react';
import { formatAppError } from '../lib/api';
import {
  fetchMonitoringSummary,
  fetchSetoranSekolahList,
  formatRentangHafalan,
} from '../lib/firestoreService';
import type {
  AuthUser,
  MonitoringSummary,
  NavTab,
  SetoranSekolahItem,
} from '../types';
import { AppLogo } from './AppLogo';

interface DashboardViewProps {
  user: AuthUser;
  pengaturan: Record<string, string>;
  onNavigate: (tab: NavTab) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ user, pengaturan, onNavigate }) => {
  const [summary, setSummary] = useState<MonitoringSummary | null>(null);
  const [recentSekolah, setRecentSekolah] = useState<SetoranSekolahItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const chartCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartInstanceRef = useRef<Chart | null>(null);

  useEffect(() => {
    setLoading(true);
    setError('');
    Promise.all([
      fetchMonitoringSummary(user),
      fetchSetoranSekolahList(user),
    ])
      .then(([sum, sek]) => {
        setSummary(sum);
        setRecentSekolah(sek.slice(0, 5));
      })
      .catch((err) => setError(formatAppError(err, 'Gagal memuat ringkasan dasbor.')))
      .finally(() => setLoading(false));
  }, [user]);

  useEffect(() => {
    if (chartInstanceRef.current) {
      chartInstanceRef.current.destroy();
      chartInstanceRef.current = null;
    }
    if (!summary || !chartCanvasRef.current) return;

    const isDark = document.documentElement.classList.contains('dark');
    const gridColor = isDark ? '#334155' : '#e2e8f0';
    const textColor = isDark ? '#94a3b8' : '#64748b';

    const labels = summary.bulanan.length > 0 ? summary.bulanan.map((b) => b.bulan) : ['Belum Ada'];
    chartInstanceRef.current = new Chart(chartCanvasRef.current, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Setoran Sekolah',
            data: summary.bulanan.length > 0 ? summary.bulanan.map((b) => b.setoran_sekolah) : [0],
            borderColor: '#047857',
            backgroundColor: 'rgba(4, 120, 87, 0.12)',
            fill: true,
            tension: 0.3,
          },
          {
            label: 'Murojaah & Hafalan Rumah',
            data:
              summary.bulanan.length > 0
                ? summary.bulanan.map((b) => b.hafalan_baru + b.murojaah)
                : [0],
            borderColor: '#d97706',
            backgroundColor: 'rgba(217, 119, 6, 0.08)',
            fill: true,
            tension: 0.3,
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

    return () => {
      if (chartInstanceRef.current) {
        chartInstanceRef.current.destroy();
        chartInstanceRef.current = null;
      }
    };
  }, [summary]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-24 rounded-xl bg-white border border-slate-200 animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Welcome & Instansi Banner */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start sm:items-center gap-4">
          <AppLogo
            logoUrl={pengaturan.logo_url}
            alt="Logo SIMAH MI Syuriyah Pebatan"
            className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl object-contain bg-white p-1 border border-slate-200 shadow-xs shrink-0"
            fallbackClassName="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-emerald-800 text-amber-300 flex items-center justify-center shrink-0"
            iconClassName="w-7 h-7"
          />
          <div>
            <p className="text-xs font-semibold text-emerald-700">
              {pengaturan.nama_instansi || 'MI Syuriyah Pebatan'} · Semester{' '}
              {pengaturan.semester_aktif || 'Ganjil'} {pengaturan.tahun_pelajaran_aktif || '2026/2027'}
            </p>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1">
              Assalamu&apos;alaikum, {user.nama_lengkap}
            </h2>
            {pengaturan.catatan_pengumuman && (
              <p className="text-sm text-slate-600 mt-1.5 max-w-2xl">
                {pengaturan.catatan_pengumuman}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          {user.role === 'SISWA' && (
            <button
              type="button"
              onClick={() => onNavigate('target')}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer"
            >
              <Target className="w-4 h-4" />
              Lihat Target Hafalan
            </button>
          )}
          {user.role === 'GURU' && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('setoran')}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer"
              >
                <BookCheck className="w-4 h-4" />
                Input Setoran
              </button>
              <button
                type="button"
                onClick={() => onNavigate('evaluasi')}
                className="inline-flex items-center gap-2 rounded-lg border border-amber-600 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
              >
                <CheckSquare className="w-4 h-4" />
                Evaluasi ({summary?.kpis.belumDievaluasi ?? 0})
              </button>
            </>
          )}
          {user.role === 'ADMIN' && (
            <button
              type="button"
              onClick={() => onNavigate('master')}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer"
            >
              <Target className="w-4 h-4" />
              Kelola Data &amp; Master
            </button>
          )}
        </div>
      </div>


      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">
            {user.role === 'SISWA' ? 'Setoran Sekolah Saya' : 'Total Setoran Sekolah'}
          </p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {summary?.kpis.totalSetoranSekolah ?? 0}
          </p>
          <p className="text-xs text-emerald-700 mt-1 tabular-nums">
            Rata-rata nilai: {summary?.kpis.rataRataNilai || '-'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Hafalan &amp; Murojaah Rumah</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {(summary?.kpis.totalHafalanBaruRumah ?? 0) + (summary?.kpis.totalMurojaah ?? 0)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {summary?.kpis.totalHafalanBaruRumah ?? 0} baru · {summary?.kpis.totalMurojaah ?? 0} murojaah
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Pencapaian Target</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {summary?.kpis.targetTercapai ?? 0} / {summary?.kpis.totalTarget ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {user.role === 'SISWA' ? 'Target aktif Anda' : `${summary?.kpis.totalSiswa ?? 0} siswa aktif`}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Menunggu Evaluasi Guru</p>
          <p className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
            {summary?.kpis.belumDievaluasi ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-1">Laporan aktivitas rumah</p>
        </div>
      </div>

      {/* Chart + Recent Activity Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-900">Grafik Aktivitas Hafalan Bulanan</h3>
            <button
              type="button"
              onClick={() => onNavigate('monitoring')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
            >
              Lihat Detail <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-64 relative w-full">
            <canvas ref={chartCanvasRef} />
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-900">Setoran Sekolah Terbaru</h3>
            {user.role !== 'SISWA' && (
              <button
                type="button"
                onClick={() => onNavigate('setoran')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
              >
                Semua <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          {recentSekolah.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">Belum ada riwayat setoran sekolah.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentSekolah.map((s) => (
                <div key={s.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {s.judul_hafalan}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {user.role !== 'SISWA' ? `${s.nama_siswa} · ` : ''}
                      {s.tanggal} ·{' '}
                      {formatRentangHafalan(s.ayat_awal, s.ayat_akhir, s.kategori, s.judul_hafalan)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-sm font-bold text-emerald-700 tabular-nums">{s.nilai}</p>
                    <p className="text-xs text-slate-500">{s.predikat}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
