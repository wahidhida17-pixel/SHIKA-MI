import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Search, X, MessageCircle } from 'lucide-react';
import { formatAppError } from '../lib/api';
import {
  createSetoranSekolah,
  deleteSetoranSekolah,
  fetchGuruList,
  fetchKelasList,
  fetchMasterHafalanList,
  fetchSetoranSekolahList,
  fetchSiswaList,
  formatMasterOptionLabel,
  formatRentangHafalan,
  getSatuanLabel,
} from '../lib/firestoreService';
import type {
  AuthUser,
  GuruItem,
  HafalanCategory,
  KelasItem,
  MasterHafalanItem,
  SetoranSekolahItem,
  SiswaItem,
} from '../types';
import { useHistoryOverlay } from '../hooks/useHistoryOverlay';

interface SetoranSekolahViewProps {
  user: AuthUser;
}

const CATEGORIES: HafalanCategory[] = [
  "Hafalan Al-Qur'an",
  'Fashohati / Jilid Dasar',
];

export const SetoranSekolahView: React.FC<SetoranSekolahViewProps> = ({ user }) => {
  const [setorans, setSetorans] = useState<SetoranSekolahItem[]>([]);
  const [siswas, setSiswas] = useState<SiswaItem[]>([]);
  const [kelases, setKelases] = useState<KelasItem[]>([]);
  const [gurus, setGurus] = useState<GuruItem[]>([]);
  const [masters, setMasters] = useState<MasterHafalanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showForm, setShowForm] = useState(false);
  useHistoryOverlay(showForm, () => setShowForm(false), 'setoran-form-modal');

  const [selectedKelasId, setSelectedKelasId] = useState('');
  const [siswaId, setSiswaId] = useState('');
  const [guruId, setGuruId] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<HafalanCategory>("Hafalan Al-Qur'an");
  const [masterId, setMasterId] = useState('');
  const [tanggal, setTanggal] = useState(() => new Date().toISOString().slice(0, 10));
  const [ayatAwal, setAyatAwal] = useState('1');
  const [ayatAkhir, setAyatAkhir] = useState('1');
  const [nilai, setNilai] = useState('90');
  const [catatan, setCatatan] = useState('');

  const canInput = user.role === 'ADMIN' || user.role === 'GURU';

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [stData, sData, mData, gData, kData] = await Promise.all([
        fetchSetoranSekolahList(user),
        fetchSiswaList(user),
        fetchMasterHafalanList(),
        fetchGuruList(user),
        fetchKelasList(user),
      ]);
      setSetorans(stData);
      setSiswas(sData);
      setMasters(mData);
      setGurus(gData);
      setKelases(kData);

      if (kData.length > 0 && !selectedKelasId) {
        setSelectedKelasId(kData[0].id);
      }
      const initialSiswas = kData.length > 0 ? sData.filter((s) => s.kelas_id === kData[0].id) : sData;
      if (initialSiswas.length > 0 && !siswaId) {
        setSiswaId(initialSiswas[0].id);
        if (!guruId) {
          setGuruId(initialSiswas[0].guru_tahfidz_id || gData[0]?.id || user.guru_id || '');
        }
      } else if (sData.length > 0 && !siswaId) {
        setSiswaId(sData[0].id);
        if (!guruId) {
          setGuruId(sData[0].guru_tahfidz_id || gData[0]?.id || user.guru_id || '');
        }
      } else if (gData.length > 0 && !guruId) {
        setGuruId(user.guru_id || gData[0].id);
      }

      const firstInCat = mData.find((m) => m.kategori === selectedCategory) || mData[0];
      if (firstInCat && !masterId) {
        setMasterId(firstInCat.id);
        setAyatAkhir(String(firstInCat.jumlah_ayat));
      }
    } catch (err) {
      setError(formatAppError(err, 'Gagal memuat riwayat setoran.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const filteredMasters = masters.filter((m) => m.kategori === selectedCategory);

  const handleCategoryChange = (cat: HafalanCategory) => {
    setSelectedCategory(cat);
    const first = masters.find((m) => m.kategori === cat);
    if (first) {
      setMasterId(first.id);
      setAyatAwal('1');
      setAyatAkhir(String(first.jumlah_ayat));
    } else {
      setMasterId('');
    }
  };

  const handleMasterChange = (idStr: string) => {
    setMasterId(idStr);
    const m = masters.find((x) => x.id === idStr);
    if (m) {
      setAyatAwal('1');
      setAyatAkhir(String(m.jumlah_ayat));
    }
  };

  const filteredSiswas = siswas.filter((s) => !selectedKelasId || s.kelas_id === selectedKelasId);

  const handleKelasChange = (nextKelasId: string) => {
    setSelectedKelasId(nextKelasId);
    const matching = siswas.filter((s) => !nextKelasId || s.kelas_id === nextKelasId);
    if (matching.length > 0) {
      setSiswaId(matching[0].id);
      if (matching[0].guru_tahfidz_id && user.role === 'ADMIN') {
        setGuruId(matching[0].guru_tahfidz_id);
      }
    } else {
      setSiswaId('');
    }
  };

  const handleSiswaChange = (nextSiswaId: string) => {
    setSiswaId(nextSiswaId);
    const s = siswas.find((x) => x.id === nextSiswaId);
    if (s?.guru_tahfidz_id && user.role === 'ADMIN') {
      setGuruId(s.guru_tahfidz_id);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const siswa = siswas.find((s) => s.id === siswaId);
      const master = masters.find((m) => m.id === masterId);
      const resolvedGuruId =
        user.role === 'GURU' ? user.guru_id || '' : guruId || siswa?.guru_tahfidz_id || gurus[0]?.id || '';
      const resolvedGuruNama =
        gurus.find((g) => g.id === resolvedGuruId)?.nama || user.nama_lengkap;

      if (!siswa || !master) {
        throw new Error('Siswa dan materi hafalan wajib dipilih.');
      }
      if (!resolvedGuruId) {
        throw new Error('Data Guru Tahfidz wajib tersedia sebelum mencatat setoran.');
      }

      const res = await createSetoranSekolah(
        {
          siswa,
          master,
          guruId: resolvedGuruId,
          guruNama: resolvedGuruNama,
          tanggal,
          ayat_awal: Number(ayatAwal),
          ayat_akhir: Number(ayatAkhir),
          nilai: Number(nilai),
          catatan,
        },
        user
      );
      setNotice(`Setoran sekolah tersimpan dengan predikat ${res.predikat}.`);
      setShowForm(false);
      setCatatan('');
      await loadData();
    } catch (err) {
      setError(formatAppError(err, 'Gagal menyimpan setoran.'));
    }
  };

  const handleDelete = async (id: string) => {
    setError('');
    try {
      await deleteSetoranSekolah(id, user);
      await loadData();
    } catch (err) {
      setError(formatAppError(err, 'Gagal menghapus setoran.'));
    }
  };

  const handleWhatsAppShare = (r: SetoranSekolahItem) => {
    const siswaObj = siswas.find((s) => s.id === r.siswa_id);
    const noHp = siswaObj?.no_hp_wali || '';
    const cleanPhone = noHp.replace(/\D/g, '').replace(/^0/, '62');
    const msg = `Assalamu'alaikum Ayah/Bunda ${siswaObj?.nama_wali || 'Wali Murid'}, berikut laporan setoran hafalan ananda *${r.nama_siswa}* (Kelas ${r.nama_kelas || '-'}):\n\n📚 Materi: *${r.judul_hafalan}* (${formatRentangHafalan(r.ayat_awal, r.ayat_akhir, r.kategori, r.judul_hafalan)})\n📅 Tanggal: ${r.tanggal}\n⭐ Nilai: *${r.nilai}* (${r.predikat})\n💬 Catatan Guru: ${r.catatan || '-'}\n\nJazakumullah khairan katsiran atas bimbingannya di rumah. - SIKHA MI`;
    const url = cleanPhone ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank');
  };

  const q = search.toLowerCase();
  const visibleRows = setorans.filter(
    (r) =>
      !q ||
      (r.nama_siswa || '').toLowerCase().includes(q) ||
      (r.judul_hafalan || '').toLowerCase().includes(q) ||
      (r.kategori || '').toLowerCase().includes(q)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Kontrol Setoran Hafalan Sekolah</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            {user.role === 'SISWA'
              ? 'Riwayat setoran hafalan langsung bersama guru tahfidz di madrasah.'
              : 'Catat setoran hafalan siswa di madrasah lengkap dengan nilai, predikat, dan catatan pembimbing.'}
          </p>
        </div>
        {canInput && (
          <button
            type="button"
            onClick={() => setShowForm(true)}
            disabled={siswas.length === 0}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Input Setoran Sekolah
          </button>
        )}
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

      <div className="relative max-w-sm">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari siswa atau materi hafalan..."
          className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
        />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Tanggal</th>
                {user.role !== 'SISWA' && <th className="py-3 px-4">Siswa</th>}
                <th className="py-3 px-4">Materi Hafalan</th>
                <th className="py-3 px-4">Ayat / Halaman</th>
                <th className="py-3 px-4 text-right">Nilai</th>
                <th className="py-3 px-4">Predikat &amp; Catatan</th>
                {canInput && <th className="py-3 px-4 text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Memuat riwayat setoran...
                  </td>
                </tr>
              ) : visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Belum ada catatan setoran hafalan sekolah.
                  </td>
                </tr>
              ) : (
                visibleRows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                      {r.tanggal}
                    </td>
                    {user.role !== 'SISWA' && (
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{r.nama_siswa}</p>
                        <p className="text-xs text-slate-500">Kelas {r.nama_kelas || '-'}</p>
                      </td>
                    )}
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{r.judul_hafalan}</p>
                      <p className="text-xs text-slate-500">
                        {r.kategori} · {r.nama_guru}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                      {formatRentangHafalan(r.ayat_awal, r.ayat_akhir, r.kategori, r.judul_hafalan)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {r.nilai}
                    </td>
                    <td className="py-3 px-4">
                      <p
                        className={`text-xs font-semibold ${
                          r.nilai >= 85
                            ? 'text-emerald-700'
                            : r.nilai >= 70
                            ? 'text-amber-700'
                            : 'text-red-600'
                        }`}
                      >
                        {r.predikat}
                      </p>
                      {r.catatan && <p className="text-xs text-slate-600 mt-0.5">{r.catatan}</p>}
                    </td>
                    {canInput && (
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1 justify-end">
                          <button
                            type="button"
                            onClick={() => handleWhatsAppShare(r)}
                            title="Kirim Rekap ke WhatsApp Wali"
                            className="p-2 rounded-lg text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(r.id)}
                            title="Hapus Setoran"
                            className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 my-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">Input Setoran Hafalan Sekolah</h3>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Pilih Kelas</label>
                  <select
                    value={selectedKelasId}
                    onChange={(e) => handleKelasChange(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="">-- Semua Kelas --</option>
                    {kelases.map((k) => (
                      <option key={k.id} value={k.id}>
                        Kelas {k.nama_kelas}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Siswa</label>
                  <select
                    required
                    value={siswaId}
                    onChange={(e) => handleSiswaChange(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {filteredSiswas.length === 0 ? (
                      <option value="">Tidak ada siswa di kelas ini</option>
                    ) : (
                      filteredSiswas.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.nama} ({s.nama_kelas || '-'})
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tanggal Setoran
                  </label>
                  <input
                    type="date"
                    required
                    value={tanggal}
                    onChange={(e) => setTanggal(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                {user.role === 'ADMIN' && gurus.length > 0 && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Guru Tahfidz Penerima Setoran
                    </label>
                    <select
                      required
                      value={guruId}
                      onChange={(e) => setGuruId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      {gurus.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.nama}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Kategori Hafalan
                  </label>
                  <select
                    value={selectedCategory}
                    onChange={(e) => handleCategoryChange(e.target.value as HafalanCategory)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Surah / Materi
                  </label>
                  <select
                    required
                    value={masterId}
                    onChange={(e) => handleMasterChange(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {filteredMasters.map((m) => (
                      <option key={m.id} value={m.id}>
                        {formatMasterOptionLabel(m)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {getSatuanLabel(selectedCategory)} Awal
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={ayatAwal}
                    onChange={(e) => setAyatAwal(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {getSatuanLabel(selectedCategory)} Akhir
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={ayatAkhir}
                    onChange={(e) => setAyatAkhir(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nilai (0–100)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    required
                    value={nilai}
                    onChange={(e) => setNilai(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Catatan Guru</label>
                <textarea
                  rows={2}
                  value={catatan}
                  onChange={(e) => setCatatan(e.target.value)}
                  placeholder="Catatan tajwid, kelancaran, atau makhraj..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                >
                  Simpan Setoran
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
