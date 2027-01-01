import React, { useEffect, useState } from 'react';
import { Trash2, Check, ClipboardList, MessageCircle, UserX, RefreshCw } from 'lucide-react';
import { deletePrivateAudioFile, formatAppError } from '../lib/api';
import {
  clearAudioFromLaporanRumah,
  deleteLaporanRumah,
  fetchLaporanRumahList,
  fetchTargetHafalanList,
  formatRentangHafalan,
  syncLaporanRumahWithSiswa,
  updateLaporanStatusAktivitas,
} from '../lib/firestoreService';
import type {
  AuthUser,
  LaporanRumahItem,
  TargetHafalanItem,
} from '../types';
import { PrivateAudioPlayer } from './AudioRecorder';
import { StudentPortalLinkCard } from './StudentPortalLinkCard';
import { MurojaahSiswaConfigCard } from './MurojaahSiswaConfigCard';
import { LaporanWaliWaCard } from './LaporanWaliWaCard';
import { LaporanBelumKirimCard } from './LaporanBelumKirimCard';
import { DownloadAudioKelasCard } from './DownloadAudioKelasCard';
import { useHistoryOverlay } from '../hooks/useHistoryOverlay';

interface HafalanRumahViewProps {
  user: AuthUser;
  pengaturan?: Record<string, string>;
}

type RumahSubTab = 'riwayat' | 'wa' | 'belum';

export const HafalanRumahView: React.FC<HafalanRumahViewProps> = ({ user, pengaturan = {} }) => {
  const [subTab, setSubTab] = useState<RumahSubTab>('riwayat');
  const [laporans, setLaporans] = useState<LaporanRumahItem[]>([]);
  const [targets, setTargets] = useState<TargetHafalanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncVersion, setSyncVersion] = useState(0);
  const [filterJenis, setFilterJenis] = useState<'ALL' | 'Hafalan Baru' | 'Murojaah'>('ALL');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useHistoryOverlay(subTab !== 'riwayat', () => setSubTab('riwayat'), 'rumah-subtab');

  const handleSyncData = async () => {
    setSyncing(true);
    setError('');
    setNotice('');
    try {
      const res = await syncLaporanRumahWithSiswa(user);
      await loadData();
      setSyncVersion((v) => v + 1);
      const linkedInfo =
        res.linkedCount > 0
          ? `, ${res.linkedCount} laporan QR berhasil ditautkan ke data siswa resmi`
          : '';
      const latestInfo = res.latestTanggal ? ` (laporan terbaru: ${res.latestTanggal})` : '';
      const failInfo = res.failedCount > 0 ? ` · ${res.failedCount} gagal diperbarui` : '';
      setNotice(
        `Sinkronisasi selesai: ${res.totalSiswa} siswa, ${res.totalKelas} kelas, ${res.totalLaporan} laporan${linkedInfo}${latestInfo}${failInfo}.`
      );
    } catch (err) {
      setError(formatAppError(err, 'Gagal menyinkronkan data.'));
    } finally {
      setSyncing(false);
    }
  };

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [lrData, tData] = await Promise.all([
        fetchLaporanRumahList(user),
        fetchTargetHafalanList(user),
      ]);
      setLaporans(lrData);
      setTargets(tData);
    } catch (err) {
      setError(formatAppError(err, 'Gagal memuat laporan hafalan rumah.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleMarkDoneByStudent = async (item: LaporanRumahItem) => {
    setError('');
    try {
      await updateLaporanStatusAktivitas(item.id, 'Selesai menurut siswa');
      setNotice('Status aktivitas ditandai selesai menurut siswa (menunggu evaluasi guru).');
      await loadData();
    } catch (err) {
      setError(formatAppError(err, 'Gagal memperbarui status aktivitas.'));
    }
  };

  const handleDelete = async (item: LaporanRumahItem) => {
    setError('');
    try {
      if (item.audio_id) {
        await deletePrivateAudioFile(item.audio_id, item.id);
      }
      await deleteLaporanRumah(item.id);
      await loadData();
    } catch (err) {
      setError(formatAppError(err, 'Gagal menghapus laporan.'));
    }
  };

  const handleDeleteAudioOnly = async (item: LaporanRumahItem) => {
    if (!item.audio_id) return;
    setError('');
    setNotice('');
    await deletePrivateAudioFile(item.audio_id, item.id);
    await clearAudioFromLaporanRumah(item.id);
    setLaporans((prev) =>
      prev.map((row) =>
        row.id === item.id
          ? { ...row, audio_id: null, audio_url: null, audio_mime: null, audio_size: null, audio_durasi: null }
          : row
      )
    );
    setNotice(`Rekaman suara ${item.nama_siswa || 'siswa'} berhasil dihapus.`);
  };

  const visibleLaporans = laporans.filter(
    (l) => filterJenis === 'ALL' || l.jenis_kegiatan === filterJenis
  );

  const isStaff = user.role === 'ADMIN' || user.role === 'GURU';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 print:hidden">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Kontrol Hafalan Rumah &amp; Murojaah</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Pantau laporan kegiatan hafalan baru atau murojaah siswa dari rumah, kirim laporan WA wali murid, serta cetak rekap siswa yang belum mengirim.
          </p>
        </div>
        {isStaff && (
          <button
            type="button"
            disabled={syncing}
            onClick={handleSyncData}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-700 bg-white px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-60 cursor-pointer shrink-0 shadow-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Menyinkronkan...' : 'Sinkronkan Data'}
          </button>
        )}
      </div>

      {isStaff && (
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-xl w-fit border border-slate-200 print:hidden">
          {(
            [
              { id: 'riwayat', label: 'Riwayat & Pengaturan Link', icon: ClipboardList },
              { id: 'wa', label: 'Kirim Laporan WA Wali', icon: MessageCircle },
              { id: 'belum', label: 'Belum Mengirim (PDF / Word)', icon: UserX },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-emerald-800 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      )}

      {isStaff && error && (subTab === 'wa' || subTab === 'belum') && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 print:hidden">
          {error}
        </div>
      )}
      {isStaff && notice && (subTab === 'wa' || subTab === 'belum') && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 print:hidden">
          {notice}
        </div>
      )}

      {isStaff && subTab === 'wa' ? (
        <LaporanWaliWaCard
          user={user}
          laporans={laporans}
          pengaturan={pengaturan}
          refreshKey={syncVersion}
        />
      ) : isStaff && subTab === 'belum' ? (
        <LaporanBelumKirimCard
          user={user}
          laporans={laporans}
          pengaturan={pengaturan}
          refreshKey={syncVersion}
        />
      ) : (
        <>
          {isStaff && (
            <StudentPortalLinkCard
              user={user}
              refreshKey={syncVersion}
              onConfigChanged={() => setSyncVersion((v) => v + 1)}
            />
          )}

          <MurojaahSiswaConfigCard
            user={user}
            refreshKey={syncVersion}
            onConfigChanged={() => setSyncVersion((v) => v + 1)}
          />

      {/* Active Tasks Summary */}
      {targets.filter((t) => t.status === 'Berjalan').length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-700 mb-2">
            Tugas Target Hafalan Aktif ({targets.filter((t) => t.status === 'Berjalan').length})
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {targets
              .filter((t) => t.status === 'Berjalan')
              .slice(0, 3)
              .map((t) => (
                <div key={t.id} className="rounded-lg bg-slate-50 border border-slate-200/80 p-3">
                  <p className="text-sm font-semibold text-slate-900">{t.judul_hafalan}</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {t.kategori} ·{' '}
                    {formatRentangHafalan(t.ayat_awal, t.ayat_akhir, t.kategori, t.judul_hafalan)}
                    {t.batas_waktu ? ` · Batas ${t.batas_waktu}` : ''}
                  </p>
                </div>
              ))}
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      {isStaff && <DownloadAudioKelasCard laporans={laporans} />}

      {/* Segmented Activity Filter */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {(['ALL', 'Hafalan Baru', 'Murojaah'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilterJenis(f)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              filterJenis === f ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {f === 'ALL' ? 'Semua Aktivitas' : f}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Tanggal &amp; Jenis</th>
                {user.role === 'ADMIN' && <th className="py-3 px-4">Siswa</th>}
                <th className="py-3 px-4">Materi &amp; Durasi</th>
                <th className="py-3 px-4">Rekaman Suara</th>
                <th className="py-3 px-4">Status Aktivitas</th>
                <th className="py-3 px-4">Status Evaluasi Guru</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Memuat riwayat hafalan rumah...
                  </td>
                </tr>
              ) : visibleLaporans.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Belum ada catatan hafalan rumah atau murojaah.
                  </td>
                </tr>
              ) : (
                visibleLaporans.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70 align-top">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-mono text-xs tabular-nums text-slate-700">{l.tanggal}</p>
                      <p className="text-xs font-semibold text-emerald-800 mt-0.5">{l.jenis_kegiatan}</p>
                    </td>
                    {user.role === 'ADMIN' && (
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{l.nama_siswa}</p>
                        <p className="text-xs text-slate-500">Kelas {l.nama_kelas || '-'}</p>
                      </td>
                    )}
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{l.judul_hafalan}</p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {l.kategori} ·{' '}
                        {formatRentangHafalan(l.ayat_awal, l.ayat_akhir, l.kategori, l.judul_hafalan)}{' '}
                        · {l.durasi_menit} menit
                      </p>
                      {l.catatan_siswa && (
                        <p className="text-xs text-slate-600 mt-1">Catatan siswa: {l.catatan_siswa}</p>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {l.audio_id ? (
                        <PrivateAudioPlayer
                          audioId={l.audio_id}
                          laporanId={l.id}
                          audioUrl={l.audio_url}
                          audioMime={l.audio_mime}
                          downloadFileName={`Rekaman_${l.nama_siswa || 'Siswa'}_${l.judul_hafalan || 'Hafalan'}_${l.tanggal}`}
                          onDeleteAudio={
                            user.role !== 'SISWA' || l.status_evaluasi !== 'Sudah dievaluasi'
                              ? () => handleDeleteAudioOnly(l)
                              : undefined
                          }
                        />
                      ) : (
                        <span className="text-xs text-slate-400">Tanpa rekaman</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span className="font-medium text-slate-800">{l.status_aktivitas}</span>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <p
                        className={`font-semibold ${
                          l.status_evaluasi === 'Sudah dievaluasi'
                            ? 'text-emerald-700'
                            : l.status_evaluasi === 'Perlu pengulangan'
                            ? 'text-red-600'
                            : 'text-amber-700'
                        }`}
                      >
                        {l.status_evaluasi}
                        {l.nilai_evaluasi !== null ? ` (${l.nilai_evaluasi})` : ''}
                      </p>
                      {l.catatan_guru && (
                        <p className="text-slate-600 mt-0.5">Guru: {l.catatan_guru}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {l.status_aktivitas !== 'Selesai menurut siswa' &&
                          l.status_evaluasi !== 'Sudah dievaluasi' && (
                            <button
                              type="button"
                              onClick={() => handleMarkDoneByStudent(l)}
                              title="Tandai Selesai Menurut Siswa"
                              className="p-2 rounded-lg text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                          )}
                        {l.status_evaluasi !== 'Sudah dievaluasi' && (
                          <button
                            type="button"
                            onClick={() => handleDelete(l)}
                            title="Hapus Laporan"
                            className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}
    </div>
  );
};
