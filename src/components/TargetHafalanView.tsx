import React, { useEffect, useState } from 'react';
import { Plus, CheckCircle2, Trash2, X, BookOpen, Layers, Users, User } from 'lucide-react';
import { formatAppError } from '../lib/api';
import {
  createTargetHafalan,
  createTargetHafalanPerKelas,
  deleteTargetHafalan,
  ensureDefaultMasterCatalog,
  fetchKelasList,
  fetchMasterHafalanList,
  fetchSiswaList,
  fetchTargetHafalanList,
  formatMasterOptionLabel,
  formatRentangHafalan,
  getSatuanLabel,
  updateTargetHafalanStatus,
} from '../lib/firestoreService';
import type {
  AuthUser,
  HafalanCategory,
  KelasItem,
  MasterHafalanItem,
  SiswaItem,
  TargetHafalanItem,
} from '../types';
import { useHistoryOverlay } from '../hooks/useHistoryOverlay';

const TARGET_CATEGORIES: Array<{
  value: HafalanCategory;
  shortLabel: string;
  selectLabel: string;
}> = [
  {
    value: "Hafalan Al-Qur'an",
    shortLabel: "Surat Al-Qur'an",
    selectLabel: "Pilih Surat (Juz 30 / Al-Qur'an)",
  },
  {
    value: 'Fashohati / Jilid Dasar',
    shortLabel: 'Jilid Fashohati',
    selectLabel: 'Pilih Jilid (Fashohati / Dasar)',
  },
];

interface TargetHafalanViewProps {
  user: AuthUser;
}

export const TargetHafalanView: React.FC<TargetHafalanViewProps> = ({ user }) => {
  const [targets, setTargets] = useState<TargetHafalanItem[]>([]);
  const [siswas, setSiswas] = useState<SiswaItem[]>([]);
  const [kelases, setKelases] = useState<KelasItem[]>([]);
  const [masters, setMasters] = useState<MasterHafalanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showForm, setShowForm] = useState(false);
  useHistoryOverlay(showForm, () => setShowForm(false), 'target-form-modal');
  const [listFilter, setListFilter] = useState<'ALL' | HafalanCategory>('ALL');
  const [kelasFilter, setKelasFilter] = useState<string>('ALL');

  const [targetMode, setTargetMode] = useState<'kelas' | 'siswa'>('kelas');
  const [kelasId, setKelasId] = useState('');
  const [siswaId, setSiswaId] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<HafalanCategory>("Hafalan Al-Qur'an");
  const [masterId, setMasterId] = useState('');
  const [ayatAwal, setAyatAwal] = useState('1');
  const [ayatAkhir, setAyatAkhir] = useState('1');
  const [semester, setSemester] = useState<'Ganjil' | 'Genap'>('Ganjil');
  const [tahunPelajaran, setTahunPelajaran] = useState('2026/2027');
  const [batasWaktu, setBatasWaktu] = useState('2026-12-30');
  const [catatan, setCatatan] = useState('');

  const canManage = user.role === 'ADMIN' || user.role === 'GURU';

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      if (user.role === 'ADMIN') {
        await ensureDefaultMasterCatalog();
      }
      const [tData, sData, kData, mData] = await Promise.all([
        fetchTargetHafalanList(user),
        fetchSiswaList(user),
        fetchKelasList(user),
        fetchMasterHafalanList(),
      ]);
      setTargets(tData);
      setSiswas(sData);
      setKelases(kData);
      setMasters(mData);
      if (sData.length > 0 && !siswaId) setSiswaId(sData[0].id);
      if (kData.length > 0 && !kelasId) {
        const firstNonEmpty =
          kData.find((k) => sData.some((s) => s.aktif !== false && s.kelas_id === k.id)) || kData[0];
        setKelasId(firstNonEmpty.id);
      }
      if (mData.length > 0 && !masterId) {
        const firstInCat = mData.find((x) => x.kategori === selectedCategory) || mData[0];
        setSelectedCategory(firstInCat.kategori);
        setMasterId(firstInCat.id);
        setAyatAwal('1');
        setAyatAkhir(String(firstInCat.jumlah_ayat));
      }
    } catch (err) {
      setError(formatAppError(err, 'Gagal memuat target hafalan.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const filteredMasters = masters.filter((m) => m.kategori === selectedCategory);
  const classStudents = siswas.filter((s) => s.aktif !== false && s.kelas_id === kelasId);
  const selectedKelasObj = kelases.find((k) => k.id === kelasId);

  const handleCategoryChange = (cat: HafalanCategory) => {
    setSelectedCategory(cat);
    const first = masters.find((m) => m.kategori === cat);
    if (first) {
      setMasterId(first.id);
      setAyatAwal('1');
      setAyatAkhir(String(first.jumlah_ayat));
    } else {
      setMasterId('');
      setAyatAwal('1');
      setAyatAkhir('1');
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

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      const master =
        filteredMasters.find((m) => m.id === masterId) || masters.find((m) => m.id === masterId);
      if (!master) {
        throw new Error('Materi hafalan / jilid wajib dipilih.');
      }

      if (targetMode === 'kelas') {
        if (!selectedKelasObj) {
          throw new Error('Kelas wajib dipilih.');
        }
        if (classStudents.length === 0) {
          throw new Error(
            `Tidak ada siswa aktif pada Kelas ${selectedKelasObj.nama_kelas} yang dapat ditetapkan target.`
          );
        }
        const totalCreated = await createTargetHafalanPerKelas(
          {
            kelas: selectedKelasObj,
            siswas: classStudents,
            master,
            ayat_awal: Number(ayatAwal),
            ayat_akhir: Number(ayatAkhir),
            semester,
            tahun_pelajaran: tahunPelajaran,
            batas_waktu: batasWaktu,
            catatan,
          },
          user
        );
        setNotice(
          `Target ${master.judul} berhasil ditetapkan untuk ${totalCreated} siswa di Kelas ${selectedKelasObj.nama_kelas}.`
        );
      } else {
        const siswa = siswas.find((s) => s.id === siswaId);
        if (!siswa) {
          throw new Error('Siswa wajib dipilih.');
        }
        await createTargetHafalan(
          {
            siswa,
            master,
            ayat_awal: Number(ayatAwal),
            ayat_akhir: Number(ayatAkhir),
            semester,
            tahun_pelajaran: tahunPelajaran,
            batas_waktu: batasWaktu,
            catatan,
          },
          user
        );
        setNotice(`Target ${master.judul} berhasil ditetapkan untuk ${siswa.nama}.`);
      }

      setShowForm(false);
      setCatatan('');
      await loadData();
    } catch (err) {
      setError(formatAppError(err, 'Gagal menyimpan target.'));
    } finally {
      setSubmitting(false);
    }
  };

  const toggleStatus = async (t: TargetHafalanItem) => {
    setError('');
    try {
      const nextStatus = t.status === 'Tercapai' ? 'Berjalan' : 'Tercapai';
      await updateTargetHafalanStatus(t, nextStatus);
      await loadData();
    } catch (err) {
      setError(formatAppError(err, 'Gagal mengubah status target.'));
    }
  };

  const handleDelete = async (id: string) => {
    setError('');
    try {
      await deleteTargetHafalan(id);
      await loadData();
    } catch (err) {
      setError(formatAppError(err, 'Gagal menghapus target.'));
    }
  };

  const visibleTargets = targets.filter((t) => {
    const matchCategory = listFilter === 'ALL' || t.kategori === listFilter;
    const matchKelas = kelasFilter === 'ALL' || (t.nama_kelas || '') === kelasFilter;
    return matchCategory && matchKelas;
  });
  const achievedCount = visibleTargets.filter((t) => t.status === 'Tercapai').length;
  const selectedMaster =
    filteredMasters.find((m) => m.id === masterId) || masters.find((m) => m.id === masterId);
  const satuanLabel = getSatuanLabel(selectedCategory, selectedMaster?.judul);
  const activeCatMeta =
    TARGET_CATEGORIES.find((c) => c.value === selectedCategory) || TARGET_CATEGORIES[0];

  const availableClassNames = Array.from(
    new Set([
      ...kelases.map((k) => k.nama_kelas),
      ...targets.map((t) => t.nama_kelas || '').filter(Boolean),
    ])
  ).sort((a, b) => a.localeCompare(b));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Target Hafalan Siswa</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            {user.role === 'SISWA'
              ? 'Daftar target hafalan yang ditetapkan oleh guru tahfidz dan madrasah untuk Anda.'
              : "Tetapkan target surat Al-Qur'an maupun jilid per kelas atau per siswa serta pantau capaian per semester."}
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setShowForm(true)}
            disabled={siswas.length === 0}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Tetapkan Target
          </button>
        )}
      </div>

      {/* Category & Class Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          {(
            [
              { key: 'ALL', label: 'Semua Target' },
              { key: "Hafalan Al-Qur'an", label: "Surat Al-Qur'an" },
              { key: 'Fashohati / Jilid Dasar', label: 'Jilid Fashohati' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setListFilter(tab.key)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                listFilter === tab.key
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {user.role !== 'SISWA' && availableClassNames.length > 0 && (
          <div className="flex items-center gap-2">
            <label htmlFor="target-kelas-filter" className="text-xs font-medium text-slate-600">
              Filter Kelas:
            </label>
            <select
              id="target-kelas-filter"
              value={kelasFilter}
              onChange={(e) => setKelasFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800"
            >
              <option value="ALL">Semua Kelas</option>
              {availableClassNames.map((namaKelas) => (
                <option key={namaKelas} value={namaKelas}>
                  Kelas {namaKelas}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Target</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{visibleTargets.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Target Tercapai</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{achievedCount}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Sedang Berjalan</p>
          <p className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
            {visibleTargets.length - achievedCount}
          </p>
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

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                {user.role !== 'SISWA' && <th className="py-3 px-4">Siswa</th>}
                <th className="py-3 px-4">Materi &amp; Kategori</th>
                <th className="py-3 px-4">Ayat / Halaman</th>
                <th className="py-3 px-4">Periode &amp; Batas</th>
                <th className="py-3 px-4">Status</th>
                {canManage && <th className="py-3 px-4 text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Memuat target hafalan...
                  </td>
                </tr>
              ) : visibleTargets.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Belum ada target hafalan pada filter ini.
                  </td>
                </tr>
              ) : (
                visibleTargets.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    {user.role !== 'SISWA' && (
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{t.nama_siswa}</p>
                        <p className="text-xs text-slate-500">Kelas {t.nama_kelas || '-'}</p>
                      </td>
                    )}
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{t.judul_hafalan}</p>
                      <p className="text-xs text-slate-500">{t.kategori}</p>
                      {t.catatan && <p className="text-xs text-slate-500 mt-0.5">{t.catatan}</p>}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-700">
                      {formatRentangHafalan(t.ayat_awal, t.ayat_akhir, t.kategori, t.judul_hafalan)}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 tabular-nums">
                      <p>
                        {t.semester} {t.tahun_pelajaran}
                      </p>
                      {t.batas_waktu && <p className="text-slate-500">Batas: {t.batas_waktu}</p>}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-xs font-semibold ${
                          t.status === 'Tercapai' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {t.status}
                      </span>
                    </td>
                    {canManage && (
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => toggleStatus(t)}
                            title={t.status === 'Tercapai' ? 'Tandai Berjalan' : 'Tandai Tercapai'}
                            className="p-2 rounded-lg text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(t.id)}
                            title="Hapus Target"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">Tetapkan Target Hafalan Baru</h3>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4">
              {/* Sasaran Penetapan Target: Per Kelas vs Per Siswa */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Sasaran Target
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTargetMode('kelas')}
                    className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                      targetMode === 'kelas'
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Users className="w-4 h-4" />
                    Per Kelas
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetMode('siswa')}
                    className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                      targetMode === 'siswa'
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <User className="w-4 h-4" />
                    Per Siswa
                  </button>
                </div>
              </div>

              {targetMode === 'kelas' ? (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Pilih Kelas
                  </label>
                  <select
                    required
                    value={kelasId}
                    onChange={(e) => setKelasId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {kelases.length === 0 ? (
                      <option value="">Belum ada data kelas</option>
                    ) : (
                      kelases.map((k) => {
                        const count = siswas.filter(
                          (s) => s.aktif !== false && s.kelas_id === k.id
                        ).length;
                        return (
                          <option key={k.id} value={k.id}>
                            Kelas {k.nama_kelas} ({count} siswa)
                          </option>
                        );
                      })
                    )}
                  </select>
                  {selectedKelasObj && (
                    <p
                      className={`text-xs mt-1.5 ${
                        classStudents.length > 0 ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {classStudents.length > 0
                        ? `Target akan ditetapkan sekaligus untuk ${classStudents.length} siswa aktif di Kelas ${selectedKelasObj.nama_kelas}.`
                        : `Belum ada siswa aktif yang terdaftar di Kelas ${selectedKelasObj.nama_kelas}.`}
                    </p>
                  )}
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Pilih Siswa
                  </label>
                  <select
                    required
                    value={siswaId}
                    onChange={(e) => setSiswaId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {siswas.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nama} ({s.nama_kelas || 'Tanpa Kelas'})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Pemisahan pilihan jenis target: Surat Al-Qur'an vs Jilid Fashohati */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Jenis Target Hafalan
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {TARGET_CATEGORIES.map((cat) => {
                    const active = selectedCategory === cat.value;
                    const Icon = cat.value === "Hafalan Al-Qur'an" ? BookOpen : Layers;
                    return (
                      <button
                        key={cat.value}
                        type="button"
                        onClick={() => handleCategoryChange(cat.value)}
                        className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        {cat.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {activeCatMeta.selectLabel}
                </label>
                <select
                  required
                  value={masterId}
                  onChange={(e) => handleMasterChange(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {filteredMasters.length === 0 ? (
                    <option value="">Belum ada materi pada kategori ini</option>
                  ) : (
                    filteredMasters.map((m) => (
                      <option key={m.id} value={m.id}>
                        {formatMasterOptionLabel(m)}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {satuanLabel} Awal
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
                    {satuanLabel} Akhir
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
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Semester</label>
                  <select
                    value={semester}
                    onChange={(e) => setSemester(e.target.value as 'Ganjil' | 'Genap')}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="Ganjil">Ganjil</option>
                    <option value="Genap">Genap</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tahun Pelajaran
                  </label>
                  <input
                    type="text"
                    required
                    value={tahunPelajaran}
                    onChange={(e) => setTahunPelajaran(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Batas Waktu</label>
                  <input
                    type="date"
                    value={batasWaktu}
                    onChange={(e) => setBatasWaktu(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Catatan Pembimbing
                </label>
                <input
                  type="text"
                  value={catatan}
                  onChange={(e) => setCatatan(e.target.value)}
                  placeholder="Arahan tajwid atau jadwal setoran"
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
                  disabled={submitting || (targetMode === 'kelas' && classStudents.length === 0)}
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                >
                  {submitting
                    ? 'Menyimpan...'
                    : targetMode === 'kelas'
                    ? `Simpan Target Kelas (${classStudents.length} Siswa)`
                    : 'Simpan Target'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
