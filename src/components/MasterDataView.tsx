import React, { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Search, X } from 'lucide-react';
import { formatAppError } from '../lib/api';
import {
  deleteGuru,
  deleteKelas,
  deleteMasterHafalan,
  deleteSiswa,
  ensureDefaultMasterCatalog,
  fetchGuruList,
  fetchKelasList,
  fetchMasterHafalanList,
  fetchSiswaList,
  getJuz30SurahRank,
  importBulkSiswa,
  isJilidKategori,
  saveGuru,
  saveKelas,
  saveMasterHafalan,
  saveSiswa,
} from '../lib/firestoreService';
import type {
  AuthUser,
  GuruItem,
  HafalanCategory,
  KelasItem,
  MasterHafalanItem,
  SiswaItem,
} from '../types';
import { useHistoryOverlay } from '../hooks/useHistoryOverlay';

type SubTab = 'siswa' | 'guru' | 'kelas' | 'hafalan';

const CATEGORIES: HafalanCategory[] = [
  "Hafalan Al-Qur'an",
  'Fashohati / Jilid Dasar',
];

interface MasterDataViewProps {
  user: AuthUser;
}

export const MasterDataView: React.FC<MasterDataViewProps> = ({ user }) => {
  const [subTab, setSubTab] = useState<SubTab>('siswa');
  const [siswas, setSiswas] = useState<SiswaItem[]>([]);
  const [gurus, setGurus] = useState<GuruItem[]>([]);
  const [kelases, setKelases] = useState<KelasItem[]>([]);
  const [masters, setMasters] = useState<MasterHafalanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | HafalanCategory>('ALL');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Modal states
  const [modalType, setModalType] = useState<SubTab | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showBulkModal, setShowBulkModal] = useState(false);

  useHistoryOverlay(subTab !== 'siswa', () => setSubTab('siswa'), 'master-subtab');
  useHistoryOverlay(Boolean(modalType), () => setModalType(null), 'master-universal-modal');
  useHistoryOverlay(showBulkModal, () => setShowBulkModal(false), 'master-bulk-modal');
  const [bulkText, setBulkText] = useState(
    'Nama Siswa, NISN, NIS, Kelas, L/P, Nama Wali, No HP Wali\nAhmad Zaki, 12345, 101, 1A, L, Budi Santoso, 08123456789\nAisyah Putri, 12346, 102, 1A, P, Siti Aminah, 08198765432'
  );

  // Siswa form
  const [sNisn, setSNisn] = useState('');
  const [sNis, setSNis] = useState('');
  const [sNama, setSNama] = useState('');
  const [sJk, setSJk] = useState<'L' | 'P'>('L');
  const [sKelasId, setSKelasId] = useState('');
  const [sGuruId, setSGuruId] = useState('');
  const [sWali, setSWali] = useState('');
  const [sHpWali, setSHpWali] = useState('');
  const [sCreateInvite, setSCreateInvite] = useState(false);
  const [sInviteEmail, setSInviteEmail] = useState('');

  // Guru form
  const [gNip, setGNip] = useState('');
  const [gNama, setGNama] = useState('');
  const [gHp, setGHp] = useState('');
  const [gEmail, setGEmail] = useState('');
  const [gSpes, setGSpes] = useState("Tahfidz Al-Qur'an");
  const [gKelasIds, setGKelasIds] = useState<string[]>([]);
  const [gCreateInvite, setGCreateInvite] = useState(false);
  const [gInviteEmail, setGInviteEmail] = useState('');

  // Kelas form
  const [kNama, setKNama] = useState('');
  const [kTingkat, setKTingkat] = useState('1');
  const [kWali, setKWali] = useState('');
  const [kTahun, setKTahun] = useState('2026/2027');

  // Master Hafalan form
  const [mKat, setMKat] = useState<HafalanCategory>("Hafalan Al-Qur'an");
  const [mJudul, setMJudul] = useState('');
  const [mAyat, setMAyat] = useState('1');
  const [mTingkat, setMTingkat] = useState('1-6');
  const [mKet, setMKet] = useState('');
  const [mUrutan, setMUrutan] = useState('1');

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      if (user.role === 'ADMIN') {
        await ensureDefaultMasterCatalog();
      }
      const [sData, gData, kData, mData] = await Promise.all([
        fetchSiswaList(user),
        fetchGuruList(user),
        fetchKelasList(user),
        fetchMasterHafalanList(),
      ]);

      const binaanMap = new Map<string, number>();
      const kelasCountMap = new Map<string, number>();
      sData.forEach((s) => {
        if (s.guru_tahfidz_id) {
          binaanMap.set(s.guru_tahfidz_id, (binaanMap.get(s.guru_tahfidz_id) ?? 0) + 1);
        }
        if (s.kelas_id) {
          kelasCountMap.set(s.kelas_id, (kelasCountMap.get(s.kelas_id) ?? 0) + 1);
        }
      });

      setSiswas(sData);
      setGurus(gData.map((g) => ({ ...g, jumlah_binaan: binaanMap.get(g.id) ?? 0 })));
      setKelases(kData.map((k) => ({ ...k, jumlah_siswa: kelasCountMap.get(k.id) ?? 0 })));
      setMasters(mData);
    } catch (err) {
      setError(formatAppError(err, 'Gagal memuat master data.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const openModal = (type: SubTab) => {
    setEditingId(null);
    setModalType(type);
    setError('');
    if (type === 'siswa') {
      setSNisn('');
      setSNis('');
      setSNama('');
      setSJk('L');
      setSKelasId(kelases[0]?.id || '');
      setSGuruId(gurus[0]?.id || '');
      setSWali('');
      setSHpWali('');
      setSCreateInvite(false);
      setSInviteEmail('');
    } else if (type === 'guru') {
      setGNip('');
      setGNama('');
      setGHp('');
      setGEmail('');
      setGSpes("Tahfidz Al-Qur'an");
      setGKelasIds([]);
      setGCreateInvite(false);
      setGInviteEmail('');
    } else if (type === 'kelas') {
      setKNama('');
      setKTingkat('1');
      setKWali('');
      setKTahun('2026/2027');
    } else if (type === 'hafalan') {
      setMKat("Hafalan Al-Qur'an");
      setMJudul('');
      setMAyat('1');
      setMTingkat('1-6');
      setMKet('');
      setMUrutan('1');
    }
  };

  const openEditSiswa = (s: SiswaItem) => {
    setEditingId(s.id);
    setModalType('siswa');
    setSNisn(s.nisn);
    setSNis(s.nis);
    setSNama(s.nama);
    setSJk(s.jenis_kelamin);
    setSKelasId(s.kelas_id || '');
    setSGuruId(s.guru_tahfidz_id || '');
    setSWali(s.nama_wali);
    setSHpWali(s.no_hp_wali);
    setSCreateInvite(false);
  };

  const openEditGuru = (g: GuruItem) => {
    setEditingId(g.id);
    setModalType('guru');
    setGNip(g.nip);
    setGNama(g.nama);
    setGHp(g.no_hp);
    setGEmail(g.email);
    setGSpes(g.spesialisasi);
    setGKelasIds(g.kelas_ids || []);
    setGCreateInvite(false);
  };

  const openEditKelas = (k: KelasItem) => {
    setEditingId(k.id);
    setModalType('kelas');
    setKNama(k.nama_kelas);
    setKTingkat(String(k.tingkat));
    setKWali(k.wali_kelas);
    setKTahun(k.tahun_pelajaran);
  };

  const openEditMaster = (m: MasterHafalanItem) => {
    setEditingId(m.id);
    setModalType('hafalan');
    setMKat(m.kategori);
    setMJudul(m.judul);
    setMAyat(String(m.jumlah_ayat));
    setMTingkat(m.tingkat_kelas);
    setMKet(m.keterangan);
    setMUrutan(String(m.urutan));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      if (modalType === 'siswa') {
        const kMatch = kelases.find((k) => k.id === sKelasId);
        const gMatch = gurus.find((g) => g.id === sGuruId);
        await saveSiswa(
          editingId,
          {
            nisn: sNisn,
            nis: sNis,
            nama: sNama,
            jenis_kelamin: sJk,
            kelas_id: sKelasId || null,
            nama_kelas: kMatch?.nama_kelas ?? null,
            tingkat: kMatch?.tingkat ?? null,
            guru_tahfidz_id: sGuruId || null,
            nama_guru_tahfidz: gMatch?.nama ?? null,
            nama_wali: sWali,
            no_hp_wali: sHpWali,
            aktif: true,
            createInvite: !editingId && sCreateInvite,
            inviteEmail: sInviteEmail,
          },
          user
        );
        setNotice(editingId ? 'Data siswa berhasil diperbarui.' : 'Siswa baru berhasil ditambahkan.');
      } else if (modalType === 'guru') {
        await saveGuru(
          editingId,
          {
            nip: gNip,
            nama: gNama,
            no_hp: gHp,
            email: gEmail,
            spesialisasi: gSpes,
            aktif: true,
            kelas_ids: gKelasIds,
            createInvite: !editingId && gCreateInvite,
            inviteEmail: gInviteEmail || gEmail,
          },
          user
        );
        setNotice(editingId ? 'Data guru berhasil diperbarui.' : 'Guru baru berhasil ditambahkan.');
      } else if (modalType === 'kelas') {
        await saveKelas(
          editingId,
          {
            nama_kelas: kNama,
            tingkat: Number(kTingkat),
            wali_kelas: kWali,
            tahun_pelajaran: kTahun,
          },
          user
        );
        setNotice(editingId ? 'Data kelas berhasil diperbarui.' : 'Kelas baru berhasil ditambahkan.');
      } else if (modalType === 'hafalan') {
        await saveMasterHafalan(
          editingId,
          {
            kategori: mKat,
            judul: mJudul,
            jumlah_ayat: Number(mAyat),
            tingkat_kelas: mTingkat,
            keterangan: mKet,
            urutan: Number(mUrutan),
            aktif: true,
          },
          user
        );
        setNotice(
          editingId ? 'Master hafalan berhasil diperbarui.' : 'Materi hafalan baru berhasil ditambahkan.'
        );
      }
      setModalType(null);
      await loadAll();
    } catch (err) {
      setError(formatAppError(err, 'Gagal menyimpan data.'));
    }
  };

  const handleDelete = async (type: SubTab, id: string, label: string) => {
    setError('');
    setNotice('');
    try {
      if (type === 'siswa') await deleteSiswa(id, user);
      else if (type === 'guru') await deleteGuru(id, user);
      else if (type === 'kelas') await deleteKelas(id, user);
      else await deleteMasterHafalan(id, user);
      setNotice(`${label} berhasil dihapus.`);
      await loadAll();
    } catch (err) {
      setError(formatAppError(err, 'Gagal menghapus data.'));
    }
  };

  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const lines = bulkText
        .split('\n')
        .filter((l) => l.trim().length > 0 && !l.toLowerCase().includes('nama siswa'));
      const list = lines.map((line) => {
        const parts = line.split(',').map((p) => p.trim());
        return {
          nama: parts[0] || '',
          nisn: parts[1] || '',
          nis: parts[2] || '',
          kelas_nama: parts[3] || '1A',
          jenis_kelamin: (parts[4]?.toUpperCase() === 'P' ? 'P' : 'L') as 'L' | 'P',
          nama_wali: parts[5] || '',
          no_hp_wali: parts[6] || '',
        };
      });

      const count = await importBulkSiswa(list, kelases, gurus, user);
      setNotice(`Berhasil mengimpor ${count} siswa secara massal ke Supabase.`);
      setShowBulkModal(false);
      await loadAll();
    } catch (err) {
      setError(formatAppError(err, 'Gagal melakukan import masal siswa.'));
    }
  };

  const handleDownloadTemplate = () => {
    const csvContent =
      'Nama Siswa,NISN,NIS,Kelas,L/P,Nama Wali,No HP Wali\nAhmad Zaki,1234567890,101,1A,L,Budi Santoso,08123456789\nAisyah Putri,1234567891,102,1A,P,Siti Aminah,08198765432';
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', 'template_import_siswa_sikhami.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const q = search.toLowerCase();

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Data Induk &amp; Master Hafalan</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Kelola data siswa, penugasan guru tahfidz, rombongan belajar kelas 1–6, dan katalog materi hafalan.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {subTab === 'siswa' && (
            <>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Unduh Template CSV
              </button>
              <button
                type="button"
                onClick={() => setShowBulkModal(true)}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-700 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Import Siswa Masal
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => openModal(subTab)}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {subTab === 'siswa' && 'Tambah Siswa'}
            {subTab === 'guru' && 'Tambah Guru'}
            {subTab === 'kelas' && 'Tambah Kelas'}
            {subTab === 'hafalan' && 'Tambah Materi'}
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {(
          [
            ['siswa', `Siswa (${siswas.length})`],
            ['guru', `Guru Tahfidz (${gurus.length})`],
            ['kelas', `Kelas (${kelases.length})`],
            ['hafalan', `Master Hafalan (${masters.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setSubTab(id);
              setSearch('');
            }}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              subTab === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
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

      {/* Search & Filter Row */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari data..."
            className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
          />
        </div>

        {subTab === 'hafalan' && (
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | HafalanCategory)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-700 focus:outline-none"
          >
            <option value="ALL">Semua Kategori</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Content Tables */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          {subTab === 'siswa' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">NIS / NISN</th>
                  <th className="py-3 px-4">Nama Siswa</th>
                  <th className="py-3 px-4">Kelas</th>
                  <th className="py-3 px-4">Guru Tahfidz Binaan</th>
                  <th className="py-3 px-4">Wali Murid</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Memuat data siswa...
                    </td>
                  </tr>
                ) : siswas.filter(
                    (s) =>
                      !q ||
                      s.nama.toLowerCase().includes(q) ||
                      (s.nama_kelas || '').toLowerCase().includes(q)
                  ).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Belum ada data siswa. Klik &quot;Tambah Siswa&quot; untuk menambahkan siswa baru.
                    </td>
                  </tr>
                ) : (
                  siswas
                    .filter(
                      (s) =>
                        !q ||
                        s.nama.toLowerCase().includes(q) ||
                        (s.nama_kelas || '').toLowerCase().includes(q)
                    )
                    .map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">
                          {s.nis || '-'} / {s.nisn || '-'}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900">
                          {s.nama} <span className="text-xs text-slate-400">({s.jenis_kelamin})</span>
                        </td>
                        <td className="py-3 px-4 text-slate-700">{s.nama_kelas || 'Belum diatur'}</td>
                        <td className="py-3 px-4 text-emerald-800 font-medium">
                          {s.nama_guru_tahfidz || (
                            <span className="text-amber-700 font-normal">Belum ditugaskan</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {s.nama_wali || '-'} {s.no_hp_wali ? `· ${s.no_hp_wali}` : ''}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex gap-1">
                            <button
                              type="button"
                              onClick={() => openEditSiswa(s)}
                              className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                              title="Ubah Siswa"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete('siswa', s.id, s.nama)}
                              className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                              title="Hapus Siswa"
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
          )}

          {subTab === 'guru' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">NIP</th>
                  <th className="py-3 px-4">Nama Guru</th>
                  <th className="py-3 px-4">Spesialisasi</th>
                  <th className="py-3 px-4">Kontak</th>
                  <th className="py-3 px-4 text-right">Siswa Binaan</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {gurus.filter((g) => !q || g.nama.toLowerCase().includes(q)).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Belum ada data guru.
                    </td>
                  </tr>
                ) : (
                  gurus
                    .filter((g) => !q || g.nama.toLowerCase().includes(q))
                    .map((g) => (
                      <tr key={g.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono text-xs text-slate-600">{g.nip || '-'}</td>
                        <td className="py-3 px-4 font-medium text-slate-900">{g.nama}</td>
                        <td className="py-3 px-4 text-slate-600">{g.spesialisasi}</td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {g.no_hp || '-'} {g.email ? `· ${g.email}` : ''}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                          {g.jumlah_binaan ?? 0}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex gap-1">
                            <button
                              type="button"
                              onClick={() => openEditGuru(g)}
                              className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete('guru', g.id, g.nama)}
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
          )}

          {subTab === 'kelas' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Kelas</th>
                  <th className="py-3 px-4">Tingkat</th>
                  <th className="py-3 px-4">Wali Kelas</th>
                  <th className="py-3 px-4">Tahun Pelajaran</th>
                  <th className="py-3 px-4 text-right">Jumlah Siswa</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {kelases
                  .filter(
                    (k) =>
                      !q ||
                      k.nama_kelas.toLowerCase().includes(q) ||
                      k.wali_kelas.toLowerCase().includes(q)
                  )
                  .map((k) => (
                    <tr key={k.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-slate-900">{k.nama_kelas}</td>
                      <td className="py-3 px-4 text-slate-700 tabular-nums">Kelas {k.tingkat}</td>
                      <td className="py-3 px-4 text-slate-700">{k.wali_kelas || '-'}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600">{k.tahun_pelajaran}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                        {k.jumlah_siswa ?? 0}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex gap-1">
                          <button
                            type="button"
                            onClick={() => openEditKelas(k)}
                            className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete('kelas', k.id, `Kelas ${k.nama_kelas}`)}
                            className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}

          {subTab === 'hafalan' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Kategori</th>
                  <th className="py-3 px-4">Judul Materi / Surah</th>
                  <th className="py-3 px-4 text-right">Ayat / Halaman</th>
                  <th className="py-3 px-4">Tingkat</th>
                  <th className="py-3 px-4">Keterangan</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {masters
                  .filter(
                    (m) =>
                      (categoryFilter === 'ALL' || m.kategori === categoryFilter) &&
                      (!q || m.judul.toLowerCase().includes(q) || m.kategori.toLowerCase().includes(q))
                  )
                  .map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 text-xs font-medium text-emerald-800">{m.kategori}</td>
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {m.kategori === "Hafalan Al-Qur'an" &&
                        getJuz30SurahRank(m.judul, m.keterangan)
                          ? `${getJuz30SurahRank(m.judul, m.keterangan)}. `
                          : ''}
                        {m.judul}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {m.jumlah_ayat} {isJilidKategori(m.kategori, m.judul) ? 'hal.' : 'ayat'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">Kelas {m.tingkat_kelas}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">{m.keterangan || '-'}</td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex gap-1">
                          <button
                            type="button"
                            onClick={() => openEditMaster(m)}
                            className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete('hafalan', m.id, m.judul)}
                            className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Universal Modal */}
      {modalType && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">
                {editingId ? 'Ubah' : 'Tambah'}{' '}
                {modalType === 'siswa'
                  ? 'Data Siswa'
                  : modalType === 'guru'
                  ? 'Data Guru Tahfidz'
                  : modalType === 'kelas'
                  ? 'Data Kelas'
                  : 'Materi Master Hafalan'}
              </h3>
              <button
                type="button"
                onClick={() => setModalType(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              {modalType === 'siswa' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">NIS</label>
                      <input
                        type="text"
                        value={sNis}
                        onChange={(e) => setSNis(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">NISN</label>
                      <input
                        type="text"
                        value={sNisn}
                        onChange={(e) => setSNisn(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1">Nama Siswa</label>
                      <input
                        type="text"
                        required
                        value={sNama}
                        onChange={(e) => setSNama(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Jenis Kelamin</label>
                      <select
                        value={sJk}
                        onChange={(e) => setSJk(e.target.value as 'L' | 'P')}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      >
                        <option value="L">Laki-laki</option>
                        <option value="P">Perempuan</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Kelas</label>
                      <select
                        value={sKelasId}
                        onChange={(e) => setSKelasId(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      >
                        <option value="">-- Pilih Kelas --</option>
                        {kelases.map((k) => (
                          <option key={k.id} value={k.id}>
                            Kelas {k.nama_kelas}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Guru Tahfidz Binaan
                      </label>
                      <select
                        value={sGuruId}
                        onChange={(e) => setSGuruId(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      >
                        <option value="">-- Pilih Guru --</option>
                        {gurus.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.nama}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Nama Wali Murid
                      </label>
                      <input
                        type="text"
                        value={sWali}
                        onChange={(e) => setSWali(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">No. HP Wali</label>
                      <input
                        type="text"
                        value={sHpWali}
                        onChange={(e) => setSHpWali(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  {!editingId && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2.5">
                      <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sCreateInvite}
                          onChange={(e) => setSCreateInvite(e.target.checked)}
                          className="rounded border-slate-300 text-emerald-700"
                        />
                        Sekaligus undang akun Google siswa / wali murid
                      </label>
                      {sCreateInvite && (
                        <input
                          type="email"
                          required
                          placeholder="Email Google siswa/wali (cth: ahmad@gmail.com)"
                          value={sInviteEmail}
                          onChange={(e) => setSInviteEmail(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                      )}
                    </div>
                  )}
                </>
              )}

              {modalType === 'guru' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">NIP / NUPTK</label>
                      <input
                        type="text"
                        value={gNip}
                        onChange={(e) => setGNip(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">No. HP</label>
                      <input
                        type="text"
                        value={gHp}
                        onChange={(e) => setGHp(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Nama Lengkap &amp; Gelar
                    </label>
                    <input
                      type="text"
                      required
                      value={gNama}
                      onChange={(e) => setGNama(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                      <input
                        type="email"
                        value={gEmail}
                        onChange={(e) => setGEmail(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Bidang / Spesialisasi
                      </label>
                      <input
                        type="text"
                        value={gSpes}
                        onChange={(e) => setGSpes(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Penugasan Kelas Binaan Guru
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-40 overflow-y-auto p-2 border border-slate-300 rounded-lg bg-slate-50">
                      {kelases.map((k) => {
                        const checked = gKelasIds.includes(k.id);
                        return (
                          <label
                            key={k.id}
                            className={`flex items-center gap-2 p-2 rounded border text-xs font-medium cursor-pointer transition-colors ${
                              checked ? 'bg-emerald-50 border-emerald-300 text-emerald-900' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setGKelasIds([...gKelasIds, k.id]);
                                } else {
                                  setGKelasIds(gKelasIds.filter((id) => id !== k.id));
                                }
                              }}
                              className="rounded border-slate-300 text-emerald-700"
                            />
                            <span>Kelas {k.nama_kelas}</span>
                          </label>
                        );
                      })}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Pilih kelas-kelas yang ditugaskan untuk dikelola oleh guru ini.
                    </p>
                  </div>

                  {!editingId && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2.5">
                      <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={gCreateInvite}
                          onChange={(e) => setGCreateInvite(e.target.checked)}
                          className="rounded border-slate-300 text-emerald-700"
                        />
                        Sekaligus buat undangan login Google untuk guru ini
                      </label>
                      {gCreateInvite && (
                        <input
                          type="email"
                          required
                          placeholder="Email Google guru (cth: yusuf@gmail.com)"
                          value={gInviteEmail || gEmail}
                          onChange={(e) => setGInviteEmail(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                      )}
                    </div>
                  )}
                </>
              )}

              {modalType === 'kelas' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Nama Kelas (cth: 1A)
                      </label>
                      <input
                        type="text"
                        required
                        value={kNama}
                        onChange={(e) => setKNama(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Tingkat (1–6)</label>
                      <select
                        value={kTingkat}
                        onChange={(e) => setKTingkat(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      >
                        {[1, 2, 3, 4, 5, 6].map((t) => (
                          <option key={t} value={t}>
                            Kelas {t}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Wali Kelas</label>
                    <input
                      type="text"
                      value={kWali}
                      onChange={(e) => setKWali(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Tahun Pelajaran
                    </label>
                    <input
                      type="text"
                      value={kTahun}
                      onChange={(e) => setKTahun(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </>
              )}

              {modalType === 'hafalan' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Kategori Hafalan
                    </label>
                    <select
                      value={mKat}
                      onChange={(e) => setMKat(e.target.value as HafalanCategory)}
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
                      {isJilidKategori(mKat) ? 'Nama Jilid / Materi' : 'Judul Surah / Materi'}
                    </label>
                    <input
                      type="text"
                      required
                      value={mJudul}
                      onChange={(e) => setMJudul(e.target.value)}
                      placeholder={isJilidKategori(mKat) ? 'mis. Fashohati Jilid 0 / Dasar' : 'mis. An-Naba'}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {isJilidKategori(mKat) ? 'Jumlah Halaman' : 'Jumlah Ayat'}
                      </label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={mAyat}
                        onChange={(e) => setMAyat(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Tingkat Kelas
                      </label>
                      <input
                        type="text"
                        value={mTingkat}
                        onChange={(e) => setMTingkat(e.target.value)}
                        placeholder="1-6"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Urutan</label>
                      <input
                        type="number"
                        min={1}
                        value={mUrutan}
                        onChange={(e) => setMUrutan(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Keterangan</label>
                    <input
                      type="text"
                      value={mKet}
                      onChange={(e) => setMKet(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalType(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                >
                  Simpan Data
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showBulkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">Import Siswa Masal (CSV Format)</h3>
              <button
                type="button"
                onClick={() => setShowBulkModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 mb-3">
              Masukkan data siswa per baris dengan format:{' '}
              <code className="bg-slate-100 px-1 py-0.5 rounded text-slate-800">
                Nama, NISN, NIS, Kelas, L/P, NamaWali, NoHpWali
              </code>
            </p>
            <form onSubmit={handleBulkImport} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Unggah File CSV / TXT
                </label>
                <input
                  type="file"
                  accept=".csv,.txt"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = (evt) => {
                      const text = evt.target?.result;
                      if (typeof text === 'string') {
                        setBulkText(text);
                      }
                    };
                    reader.readAsText(file);
                  }}
                  className="w-full text-xs text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-emerald-800 hover:file:bg-emerald-100 cursor-pointer border border-slate-200 rounded-lg p-1 bg-slate-50"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Atau Salin &amp; Tempel Teks CSV
                </label>
                <textarea
                  rows={6}
                  required
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 p-3 text-xs font-mono focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowBulkModal(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                >
                  Proses Import Masal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
