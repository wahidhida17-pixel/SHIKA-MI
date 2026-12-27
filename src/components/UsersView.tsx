import React, { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Search, X, MailPlus } from 'lucide-react';
import { formatAppError } from '../lib/api';
import {
  createUserInvite,
  deleteUserAccount,
  deleteUserInvite,
  fetchGuruList,
  fetchSiswaList,
  fetchUsersAndInvites,
  updateUserAccount,
} from '../lib/firestoreService';
import type {
  AuthUser,
  GuruItem,
  SiswaItem,
  UserAccount,
  UserInviteItem,
  UserRole,
} from '../types';
import { useHistoryOverlay } from '../hooks/useHistoryOverlay';

interface UsersViewProps {
  actor: AuthUser;
}

export const UsersView: React.FC<UsersViewProps> = ({ actor }) => {
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [invites, setInvites] = useState<UserInviteItem[]>([]);
  const [gurus, setGurus] = useState<GuruItem[]>([]);
  const [siswas, setSiswas] = useState<SiswaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Create Invite / Edit User modal
  const [showForm, setShowForm] = useState(false);
  useHistoryOverlay(showForm, () => setShowForm(false), 'users-form-modal');
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [email, setEmail] = useState('');
  const [namaLengkap, setNamaLengkap] = useState('');
  const [role, setRole] = useState<UserRole>('GURU');
  const [guruId, setGuruId] = useState<string>('');
  const [siswaId, setSiswaId] = useState<string>('');
  const [aktif, setAktif] = useState(true);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [{ users: uData, invites: iData }, gData, sData] = await Promise.all([
        fetchUsersAndInvites(),
        fetchGuruList(actor),
        fetchSiswaList(actor),
      ]);
      setUsers(uData);
      setInvites(iData);
      setGurus(gData);
      setSiswas(sData);
    } catch (err) {
      setError(formatAppError(err, 'Gagal memuat data pengguna.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const openCreateInvite = () => {
    setEditingUser(null);
    setEmail('');
    setNamaLengkap('');
    setRole('GURU');
    setGuruId('');
    setSiswaId('');
    setAktif(true);
    setShowForm(true);
  };

  const openEdit = (u: UserAccount) => {
    setEditingUser(u);
    setEmail(u.email);
    setNamaLengkap(u.nama_lengkap);
    setRole(u.role);
    setGuruId(u.guru_id || '');
    setSiswaId(u.siswa_id || '');
    setAktif(Boolean(u.aktif));
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      if (editingUser) {
        await updateUserAccount(
          editingUser.id,
          {
            nama_lengkap: namaLengkap,
            role,
            aktif,
            guru_id: role === 'GURU' && guruId ? guruId : null,
            siswa_id: role === 'SISWA' && siswaId ? siswaId : null,
          },
          actor
        );
        setNotice(`Akun ${editingUser.email} berhasil diperbarui.`);
      } else {
        await createUserInvite(
          {
            email,
            nama_lengkap: namaLengkap,
            role,
            aktif,
            guru_id: role === 'GURU' && guruId ? guruId : null,
            siswa_id: role === 'SISWA' && siswaId ? siswaId : null,
          },
          actor
        );
        setNotice(`Undangan akses Google untuk ${email.toLowerCase()} berhasil dibuat.`);
      }
      setShowForm(false);
      await loadData();
    } catch (err) {
      setError(formatAppError(err, 'Gagal menyimpan pengguna.'));
    }
  };

  const handleDeleteUser = async (u: UserAccount) => {
    setError('');
    setNotice('');
    try {
      await deleteUserAccount(u.id, actor);
      setNotice(`Akun ${u.email} telah dihapus.`);
      await loadData();
    } catch (err) {
      setError(formatAppError(err, 'Gagal menghapus akun.'));
    }
  };

  const handleDeleteInvite = async (inv: UserInviteItem) => {
    setError('');
    setNotice('');
    try {
      await deleteUserInvite(inv.id, actor);
      setNotice(`Undangan ${inv.email} telah dihapus.`);
      await loadData();
    } catch (err) {
      setError(formatAppError(err, 'Gagal menghapus undangan.'));
    }
  };

  const q = search.toLowerCase();
  const filteredUsers = users.filter((u) => {
    const matchesRole = roleFilter === 'ALL' || u.role === roleFilter;
    const matchesQuery =
      !q ||
      u.email.toLowerCase().includes(q) ||
      u.nama_lengkap.toLowerCase().includes(q) ||
      (u.nama_kelas || '').toLowerCase().includes(q);
    return matchesRole && matchesQuery;
  });

  const filteredInvites = invites.filter((inv) => {
    const matchesRole = roleFilter === 'ALL' || inv.role === roleFilter;
    const matchesQuery =
      !q ||
      inv.email.toLowerCase().includes(q) ||
      inv.nama_lengkap.toLowerCase().includes(q) ||
      (inv.nama_kelas || '').toLowerCase().includes(q);
    return matchesRole && matchesQuery;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Manajemen Akun &amp; Undangan Google</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Daftarkan alamat email Google Guru Tahfidz dan Siswa, lalu tautkan ke profil data induk masing-masing.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateInvite}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Undang Email Pengguna
        </button>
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

      {/* Search & Role Filter */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari email atau nama..."
            className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          {(['ALL', 'ADMIN', 'GURU', 'SISWA'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRoleFilter(r)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                roleFilter === r
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {r === 'ALL' ? 'Semua Peran' : r}
            </button>
          ))}
        </div>
      </div>

      {/* Pending Invites */}
      {filteredInvites.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-white overflow-hidden">
          <div className="px-4 py-3 bg-amber-50 border-b border-amber-200 flex items-center gap-2">
            <MailPlus className="w-4 h-4 text-amber-700" />
            <h3 className="text-xs font-bold text-amber-900">
              Undangan Email Menunggu Login Pertama ({filteredInvites.length})
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Email Google</th>
                  <th className="py-2.5 px-4">Nama Lengkap</th>
                  <th className="py-2.5 px-4">Peran</th>
                  <th className="py-2.5 px-4">Tautan Profil</th>
                  <th className="py-2.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredInvites.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-900">{inv.email}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{inv.nama_lengkap}</td>
                    <td className="py-2.5 px-4 text-slate-700">{inv.role}</td>
                    <td className="py-2.5 px-4 text-slate-600 text-xs">
                      {inv.role === 'GURU' && (inv.nama_guru ? `Guru: ${inv.nama_guru}` : 'Belum ditautkan')}
                      {inv.role === 'SISWA' &&
                        (inv.nama_siswa
                          ? `Siswa: ${inv.nama_siswa}${inv.nama_kelas ? ` (${inv.nama_kelas})` : ''}`
                          : 'Belum ditautkan')}
                      {inv.role === 'ADMIN' && 'Akses Penuh Madrasah'}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteInvite(inv)}
                        title="Batalkan Undangan"
                        className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Registered Users Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200">
          <h3 className="text-xs font-bold text-slate-700">
            Akun Pengguna Terdaftar ({filteredUsers.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Email Google</th>
                <th className="py-3 px-4">Nama Lengkap</th>
                <th className="py-3 px-4">Peran</th>
                <th className="py-3 px-4">Tautan Profil</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Memuat daftar pengguna...
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Tidak ada akun pengguna yang sesuai pencarian.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs font-medium text-slate-900">
                      {u.email}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">{u.nama_lengkap}</td>
                    <td className="py-3 px-4 text-slate-700">{u.role}</td>
                    <td className="py-3 px-4 text-slate-600 text-xs">
                      {u.role === 'GURU' && (u.nama_guru ? `Guru: ${u.nama_guru}` : 'Belum ditautkan')}
                      {u.role === 'SISWA' &&
                        (u.nama_siswa
                          ? `Siswa: ${u.nama_siswa}${u.nama_kelas ? ` (${u.nama_kelas})` : ''}`
                          : 'Belum ditautkan')}
                      {u.role === 'ADMIN' && 'Akses Penuh Madrasah'}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-xs font-medium ${
                          u.aktif ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {u.aktif ? 'Aktif' : 'Menunggu Aktivasi'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(u)}
                          title="Ubah Peran & Tautan"
                          className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        {u.id !== actor.uid && (
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u)}
                            title="Hapus Pengguna"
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

      {/* Create Invite / Edit User Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">
                {editingUser ? `Ubah Akun ${editingUser.email}` : 'Undang Email Pengguna Google'}
              </h3>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {!editingUser && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Email Google</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Contoh: guru.yusuf@gmail.com"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  value={namaLengkap}
                  onChange={(e) => setNamaLengkap(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Peran</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                >
                  <option value="ADMIN">ADMIN</option>
                  <option value="GURU">GURU</option>
                  <option value="SISWA">SISWA</option>
                </select>
              </div>

              {role === 'GURU' && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Tautkan ke Data Guru
                  </label>
                  <select
                    value={guruId}
                    onChange={(e) => setGuruId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  >
                    <option value="">-- Pilih Data Guru --</option>
                    {gurus.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.nama}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {role === 'SISWA' && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Tautkan ke Data Siswa
                  </label>
                  <select
                    value={siswaId}
                    onChange={(e) => setSiswaId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  >
                    <option value="">-- Pilih Data Siswa --</option>
                    {siswas.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nama} {s.nama_kelas ? `(${s.nama_kelas})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={aktif}
                  onChange={(e) => setAktif(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-700"
                />
                Akun aktif dan diizinkan masuk
              </label>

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
                  {editingUser ? 'Simpan Perubahan' : 'Kirim Undangan Akses'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
