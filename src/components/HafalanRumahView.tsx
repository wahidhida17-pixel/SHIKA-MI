import React, { useEffect, useState } from 'react';
import { Trash2, Check } from 'lucide-react';
import { deletePrivateAudioFile, formatAppError } from '../lib/api';
import {
  clearAudioFromLaporanRumah,
  deleteLaporanRumah,
  fetchLaporanRumahList,
  fetchTargetHafalanList,
  formatRentangHafalan,
  updateLaporanStatusAktivitas,
} from '../lib/firestoreService';
import type {
  AuthUser,
  HafalanCategory,
  LaporanRumahItem,
  TargetHafalanItem,
} from '../types';
import { PrivateAudioPlayer } from './AudioRecorder';
import { StudentPortalLinkCard } from './StudentPortalLinkCard';
import { MurojaahSiswaConfigCard } from './MurojaahSiswaConfigCard';

interface HafalanRumahViewProps {
  user: AuthUser;
}

export const HafalanRumahView: React.FC<HafalanRumahViewProps> = ({ user }) => {
  const [laporans, setLaporans] = useState<LaporanRumahItem[]>([]);
  const [targets, setTargets] = useState<TargetHafalanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterJenis, setFilterJenis] = useState<'ALL' | 'Hafalan Baru' | 'Murojaah'>('ALL');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Kontrol Hafalan Rumah &amp; Murojaah</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Pantau laporan kegiatan hafalan baru atau murojaah siswa dari rumah beserta rekaman suara privat.
          </p>
        </div>
      </div>

      {(user.role === 'ADMIN' || user.role === 'GURU') && <StudentPortalLinkCard user={user} />}

      <MurojaahSiswaConfigCard user={user} />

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
    </div>
  );
};
