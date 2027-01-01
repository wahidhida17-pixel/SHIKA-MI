import React, { useEffect, useState } from 'react';
import { CheckSquare, Trash2, X } from 'lucide-react';
import { deletePrivateAudioFile, formatAppError } from '../lib/api';
import {
  clearAudioFromLaporanRumah,
  deleteLaporanRumah,
  fetchLaporanRumahList,
  formatRentangHafalan,
  saveEvaluasiGuru,
} from '../lib/firestoreService';
import type { AuthUser, LaporanRumahItem, StatusEvaluasi } from '../types';
import { PrivateAudioPlayer } from './AudioRecorder';
import { DownloadAudioKelasCard } from './DownloadAudioKelasCard';
import { useHistoryOverlay } from '../hooks/useHistoryOverlay';

interface EvaluasiGuruViewProps {
  user: AuthUser;
}

export const EvaluasiGuruView: React.FC<EvaluasiGuruViewProps> = ({ user }) => {
  const [items, setItems] = useState<LaporanRumahItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<'ALL' | StatusEvaluasi>('Belum dievaluasi');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [selectedItem, setSelectedItem] = useState<LaporanRumahItem | null>(null);
  useHistoryOverlay(Boolean(selectedItem), () => setSelectedItem(null), 'evaluasi-detail-modal');
  const [statusEvaluasi, setStatusEvaluasi] = useState<StatusEvaluasi>('Sudah dievaluasi');
  const [nilaiEvaluasi, setNilaiEvaluasi] = useState('90');
  const [catatanGuru, setCatatanGuru] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchLaporanRumahList(user);
      setItems(data);
    } catch (err) {
      setError(formatAppError(err, 'Gagal memuat antrean evaluasi.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const openEvalModal = (item: LaporanRumahItem) => {
    setSelectedItem(item);
    setStatusEvaluasi(
      item.status_evaluasi === 'Belum dievaluasi' ? 'Sudah dievaluasi' : item.status_evaluasi
    );
    setNilaiEvaluasi(item.nilai_evaluasi !== null ? String(item.nilai_evaluasi) : '88');
    setCatatanGuru(item.catatan_guru || '');
  };

  const handleSaveEval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem) return;
    setError('');
    setNotice('');
    try {
      await saveEvaluasiGuru(
        selectedItem,
        {
          status_evaluasi: statusEvaluasi,
          nilai_evaluasi: nilaiEvaluasi === '' ? null : Number(nilaiEvaluasi),
          catatan_guru: catatanGuru,
        },
        user
      );
      setNotice(`Evaluasi untuk ${selectedItem.nama_siswa} berhasil disimpan.`);
      setSelectedItem(null);
      await loadData();
    } catch (err) {
      setError(formatAppError(err, 'Gagal menyimpan evaluasi.'));
    }
  };

  const handleDelete = async (item: LaporanRumahItem) => {
    setError('');
    setNotice('');
    try {
      if (item.audio_id) {
        await deletePrivateAudioFile(item.audio_id, item.id);
      }
      await deleteLaporanRumah(item.id);
      setNotice('Laporan berhasil dihapus.');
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
    setItems((prev) =>
      prev.map((row) =>
        row.id === item.id
          ? { ...row, audio_id: null, audio_url: null, audio_mime: null, audio_size: null, audio_durasi: null }
          : row
      )
    );
    setSelectedItem((prev) =>
      prev && prev.id === item.id
        ? { ...prev, audio_id: null, audio_url: null, audio_mime: null, audio_size: null, audio_durasi: null }
        : prev
    );
    setNotice(`Rekaman suara ${item.nama_siswa || 'siswa'} berhasil dihapus.`);
  };

  const filtered = items.filter(
    (i) => filterStatus === 'ALL' || i.status_evaluasi === filterStatus
  );

  const pendingCount = items.filter((i) => i.status_evaluasi === 'Belum dievaluasi').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Evaluasi Hafalan Rumah &amp; Audio Siswa</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Dengarkan rekaman suara siswa binaan Anda, berikan penilaian, dan tentukan status validasi hafalan.
          </p>
        </div>
        <div className="text-xs font-medium text-amber-800">
          Menunggu Evaluasi: <span className="font-mono font-bold tabular-nums">{pendingCount}</span> laporan
        </div>
      </div>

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

      <DownloadAudioKelasCard laporans={items} />

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {(['Belum dievaluasi', 'Perlu pengulangan', 'Sudah dievaluasi', 'ALL'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setFilterStatus(st)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              filterStatus === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {st === 'ALL' ? 'Semua' : st}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Tanggal &amp; Siswa</th>
                <th className="py-3 px-4">Materi &amp; Aktivitas</th>
                <th className="py-3 px-4">Rekaman Suara</th>
                <th className="py-3 px-4">Status Siswa</th>
                <th className="py-3 px-4">Evaluasi Guru</th>
                <th className="py-3 px-4 text-right">Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Memuat laporan siswa...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Tidak ada laporan pada filter ini.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70 align-top">
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{item.nama_siswa}</p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        Kelas {item.nama_kelas || '-'} · {item.tanggal}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">
                        {item.judul_hafalan}{' '}
                        <span className="text-xs font-normal text-emerald-700">({item.jenis_kegiatan})</span>
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {formatRentangHafalan(
                          item.ayat_awal,
                          item.ayat_akhir,
                          item.kategori,
                          item.judul_hafalan
                        )}{' '}
                        · {item.durasi_menit} menit
                      </p>
                      {item.catatan_siswa && (
                        <p className="text-xs text-slate-600 mt-1">{item.catatan_siswa}</p>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {item.audio_id ? (
                        <PrivateAudioPlayer
                          audioId={item.audio_id}
                          laporanId={item.id}
                          audioUrl={item.audio_url}
                          audioMime={item.audio_mime}
                          downloadFileName={`Rekaman_${item.nama_siswa || 'Siswa'}_${item.judul_hafalan || 'Hafalan'}_${item.tanggal}`}
                          onDeleteAudio={() => handleDeleteAudioOnly(item)}
                        />
                      ) : (
                        <span className="text-xs text-slate-400">Tidak ada audio</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">{item.status_aktivitas}</td>
                    <td className="py-3 px-4 text-xs">
                      <p
                        className={`font-semibold ${
                          item.status_evaluasi === 'Sudah dievaluasi'
                            ? 'text-emerald-700'
                            : item.status_evaluasi === 'Perlu pengulangan'
                            ? 'text-red-600'
                            : 'text-amber-700'
                        }`}
                      >
                        {item.status_evaluasi}
                        {item.nilai_evaluasi !== null ? ` · Nilai ${item.nilai_evaluasi}` : ''}
                      </p>
                      {item.catatan_guru && <p className="text-slate-600 mt-0.5">{item.catatan_guru}</p>}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5 justify-end">
                        <button
                          type="button"
                          onClick={() => openEvalModal(item)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
                        >
                          <CheckSquare className="w-3.5 h-3.5" />
                          Evaluasi
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          title="Hapus Laporan"
                          className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-bold text-slate-900">Evaluasi Hafalan Siswa</h3>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 mb-4 text-xs space-y-1">
              <p className="font-semibold text-slate-900">
                {selectedItem.nama_siswa} (Kelas {selectedItem.nama_kelas})
              </p>
              <p className="text-slate-600">
                {selectedItem.judul_hafalan} ·{' '}
                {formatRentangHafalan(
                  selectedItem.ayat_awal,
                  selectedItem.ayat_akhir,
                  selectedItem.kategori,
                  selectedItem.judul_hafalan
                )}{' '}
                ({selectedItem.jenis_kegiatan})
              </p>
              {selectedItem.audio_id && (
                <div className="pt-2">
                  <PrivateAudioPlayer
                    audioId={selectedItem.audio_id}
                    laporanId={selectedItem.id}
                    audioUrl={selectedItem.audio_url}
                    audioMime={selectedItem.audio_mime}
                    downloadFileName={`Rekaman_${selectedItem.nama_siswa || 'Siswa'}_${selectedItem.judul_hafalan || 'Hafalan'}_${selectedItem.tanggal}`}
                    onDeleteAudio={() => handleDeleteAudioOnly(selectedItem)}
                  />
                </div>
              )}
            </div>

            <form onSubmit={handleSaveEval} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Status Evaluasi Guru
                </label>
                <select
                  value={statusEvaluasi}
                  onChange={(e) => setStatusEvaluasi(e.target.value as StatusEvaluasi)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="Sudah dievaluasi">Sudah dievaluasi (Tervalidasi)</option>
                  <option value="Perlu pengulangan">Perlu pengulangan</option>
                  <option value="Belum dievaluasi">Belum dievaluasi</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nilai Evaluasi (0–100, Opsional)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={nilaiEvaluasi}
                  onChange={(e) => setNilaiEvaluasi(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Catatan &amp; Masukan Guru
                </label>
                <textarea
                  rows={3}
                  value={catatanGuru}
                  onChange={(e) => setCatatanGuru(e.target.value)}
                  placeholder="Tuliskan koreksi tajwid, panjang pendek, atau apresiasi untuk siswa..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                >
                  Simpan Evaluasi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
