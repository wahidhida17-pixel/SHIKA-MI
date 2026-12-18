import React, { useEffect, useState } from 'react';
import { RefreshCw, Save, Database, Trash2, FileText } from 'lucide-react';
import { formatAppError, uploadBrandingImage } from '../lib/api';
import {
  fetchLogs,
  fetchPengaturanMap,
  savePengaturanMap,
  seedSampleSchoolData,
} from '../lib/firestoreService';
import type { AuthUser, LogAktivitasItem } from '../types';
import { AppLogo } from './AppLogo';

export const LogsView: React.FC = () => {
  const [logs, setLogs] = useState<LogAktivitasItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadLogs = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchLogs(150);
      setLogs(data);
    } catch (err) {
      setError(formatAppError(err, 'Gagal memuat log aktivitas.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLogs();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Log Aktivitas Keamanan</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Catatan audit akses pengguna, perubahan data induk, setoran, dan evaluasi guru di Firestore.
          </p>
        </div>
        <button
          type="button"
          onClick={loadLogs}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer self-start"
        >
          <RefreshCw className="w-4 h-4" />
          Muat Ulang
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Waktu</th>
                <th className="py-3 px-4">Pengguna</th>
                <th className="py-3 px-4">Aksi</th>
                <th className="py-3 px-4">Entitas</th>
                <th className="py-3 px-4">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    Memuat log...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    Belum ada catatan aktivitas.
                  </td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {l.created_at || '-'}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      {l.username} <span className="text-slate-400">({l.role})</span>
                    </td>
                    <td className="py-2.5 px-4 font-mono font-semibold text-emerald-800">{l.aksi}</td>
                    <td className="py-2.5 px-4 text-slate-600">
                      {l.entitas}
                      {l.entitas_id ? ` #${l.entitas_id}` : ''}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">{l.detail || '-'}</td>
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

interface PengaturanViewProps {
  user: AuthUser;
  onUpdatePengaturan?: (settings: Record<string, string>) => void;
}

type ImageUploadField =
  | 'logo_url'
  | 'login_image_url'
  | 'kop_logo_kiri_url'
  | 'kop_logo_kanan_url'
  | 'ttd_kepala_url';

export const PengaturanView: React.FC<PengaturanViewProps> = ({ user, onUpdatePengaturan }) => {
  const [settings, setSettings] = useState<Record<string, string>>({
    nama_instansi: 'MI Syuriyah Pebatan',
    alamat_instansi: '',
    kepala_madrasah: '',
    nip_kepala_madrasah: '',
    kota_surat: 'Brebes',
    tahun_pelajaran_aktif: '2026/2027',
    semester_aktif: 'Ganjil',
    max_audio_mb: '10',
    catatan_pengumuman: '',
    logo_url: '',
    login_image_url: '',
    kop_logo_kiri_url: '',
    kop_logo_kanan_url: '',
    ttd_kepala_url: '',
    kop_dokumen: '',
    theme_preset: 'emerald',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    fetchPengaturanMap()
      .then((data) => setSettings((prev) => ({ ...prev, ...data })))
      .catch((err) => setError(formatAppError(err, 'Gagal memuat pengaturan.')))
      .finally(() => setLoading(false));
  }, []);

  const handleImageUpload = async (
    field: ImageUploadField,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      setError('Ukuran gambar terlalu besar. Maksimal 15 MB.');
      input.value = '';
      return;
    }
    try {
      setSaving(true);
      setError('');
      const isHero = field === 'login_image_url';
      const res = await uploadBrandingImage(file, {
        maxDimension: isHero ? 960 : 420,
        maxChars: 150_000,
        preferOpaque: isHero,
      });
      setSettings((prev) => ({ ...prev, [field]: res.url }));
      setNotice('Gambar berhasil diproses. Klik "Simpan Pengaturan" untuk menyimpan ke database.');
    } catch (err) {
      setError(formatAppError(err, 'Gagal memproses gambar.'));
    } finally {
      setSaving(false);
      input.value = '';
    }
  };

  const handleClearImage = (field: ImageUploadField) => {
    setSettings((prev) => ({ ...prev, [field]: '' }));
    setNotice('Gambar dihapus dari pratinjau. Klik "Simpan Pengaturan" untuk menyimpan perubahan.');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice('');
    setError('');
    try {
      await savePengaturanMap(settings, user);
      setNotice('Pengaturan aplikasi dan kop surat resmi berhasil disimpan ke Firestore.');
      if (onUpdatePengaturan) {
        onUpdatePengaturan(settings);
      }
    } catch (err) {
      setError(formatAppError(err, 'Gagal menyimpan pengaturan.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSeedSample = async () => {
    setError('');
    setNotice('');
    setSeeding(true);
    try {
      const res = await seedSampleSchoolData(user);
      setNotice(
        `Berhasil memuat ${res.guruCount} guru tahfidz dan ${res.siswaCount} siswa contoh ke Firestore.`
      );
    } catch (err) {
      setError(formatAppError(err, 'Gagal memuat data contoh.'));
    } finally {
      setSeeding(false);
    }
  };

  if (loading) {
    return <p className="text-sm text-slate-500">Memuat pengaturan...</p>;
  }

  const kopPreviewLines = (
    settings.kop_dokumen || `${settings.nama_instansi || 'MI Syuriyah Pebatan'}`
  )
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Pengaturan Aplikasi</h2>
        <p className="text-sm text-slate-600 mt-0.5">
          Konfigurasi identitas madrasah, logo aplikasi, gambar halaman login, kop surat resmi dengan logo kanan &amp; kiri, serta tanda tangan kepala madrasah.
        </p>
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

      <form onSubmit={handleSave} className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
        <div className="space-y-4">
          <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
            Identitas Madrasah &amp; Pimpinan
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama Instansi / Madrasah
              </label>
              <input
                type="text"
                required
                value={settings.nama_instansi}
                onChange={(e) => setSettings({ ...settings, nama_instansi: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Kota / Tempat Tanggal Surat
              </label>
              <input
                type="text"
                placeholder="Contoh: Brebes"
                value={settings.kota_surat}
                onChange={(e) => setSettings({ ...settings, kota_surat: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama Kepala Madrasah
              </label>
              <input
                type="text"
                value={settings.kepala_madrasah}
                onChange={(e) => setSettings({ ...settings, kepala_madrasah: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                NIP / NIY Kepala Madrasah (Opsional)
              </label>
              <input
                type="text"
                placeholder="Contoh: 19750612 200501 1 002"
                value={settings.nip_kepala_madrasah}
                onChange={(e) => setSettings({ ...settings, nip_kepala_madrasah: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Alamat Madrasah</label>
            <input
              type="text"
              value={settings.alamat_instansi}
              onChange={(e) => setSettings({ ...settings, alamat_instansi: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Tema &amp; Warna Aksen Utama Aplikasi
            </label>
            <select
              value={settings.theme_preset || 'emerald'}
              onChange={(e) => setSettings({ ...settings, theme_preset: e.target.value })}
              className="w-full sm:w-72 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="emerald">Hijau Madrasah (Default)</option>
              <option value="blue">Biru Samudera</option>
              <option value="teal">Teal Islami</option>
              <option value="indigo">Ungu Elegan</option>
              <option value="amber">Amber Nusantara</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tahun Pelajaran Aktif
              </label>
              <input
                type="text"
                value={settings.tahun_pelajaran_aktif}
                onChange={(e) => setSettings({ ...settings, tahun_pelajaran_aktif: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Semester Aktif</label>
              <select
                value={settings.semester_aktif}
                onChange={(e) => setSettings({ ...settings, semester_aktif: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="Ganjil">Ganjil</option>
                <option value="Genap">Genap</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Maks. Ukuran Audio (MB)
              </label>
              <input
                type="number"
                min={1}
                max={25}
                value={settings.max_audio_mb}
                onChange={(e) => setSettings({ ...settings, max_audio_mb: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
            Branding Aplikasi
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Unggah Logo Aplikasi / Sidebar
              </label>
              <div className="flex items-center gap-3">
                <AppLogo
                  logoUrl={settings.logo_url}
                  alt="Logo Preview"
                  className="w-11 h-11 rounded-lg object-contain bg-white p-0.5 border border-slate-200 shrink-0"
                  fallbackClassName="w-11 h-11 rounded-lg bg-emerald-800 text-amber-300 flex items-center justify-center shrink-0"
                  iconClassName="w-5 h-5"
                />
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleImageUpload('logo_url', e)}
                  className="w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-emerald-800 hover:file:bg-emerald-100 cursor-pointer"
                />
                {settings.logo_url && (
                  <button
                    type="button"
                    onClick={() => handleClearImage('logo_url')}
                    title="Hapus logo aplikasi"
                    className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Unggah Gambar Halaman Login
              </label>
              <div className="flex items-center gap-3">
                {settings.login_image_url && (
                  <img
                    src={settings.login_image_url}
                    alt="Login Preview"
                    className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                  />
                )}
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleImageUpload('login_image_url', e)}
                  className="w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-emerald-800 hover:file:bg-emerald-100 cursor-pointer"
                />
                {settings.login_image_url && (
                  <button
                    type="button"
                    onClick={() => handleClearImage('login_image_url')}
                    title="Hapus gambar login"
                    className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
            <FileText className="w-4 h-4 text-emerald-700" />
            <h3 className="text-sm font-bold text-slate-900">
              Kop Surat Cetak Resmi (Logo Kiri, Tengah &amp; Logo Kanan) &amp; Tanda Tangan Kepala
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
              <label className="block text-xs font-semibold text-slate-800">
                Unggah Logo Kop Kiri (mis. Kemenag / Yayasan)
              </label>
              <div className="flex items-center gap-3">
                {settings.kop_logo_kiri_url ? (
                  <img
                    src={settings.kop_logo_kiri_url}
                    alt="Logo Kop Kiri"
                    className="w-12 h-12 rounded-lg object-contain bg-white border border-slate-200 p-1 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center text-[10px] text-slate-400 shrink-0 text-center px-1">
                    Logo Kiri
                  </div>
                )}
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleImageUpload('kop_logo_kiri_url', e)}
                  className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-emerald-800 hover:file:bg-emerald-100 cursor-pointer"
                />
                {settings.kop_logo_kiri_url && (
                  <button
                    type="button"
                    onClick={() => handleClearImage('kop_logo_kiri_url')}
                    title="Hapus logo kop kiri"
                    className="p-2 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-red-600 hover:border-red-200 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
              <label className="block text-xs font-semibold text-slate-800">
                Unggah Logo Kop Kanan (mis. Logo Madrasah / Tahfidz)
              </label>
              <div className="flex items-center gap-3">
                {settings.kop_logo_kanan_url ? (
                  <img
                    src={settings.kop_logo_kanan_url}
                    alt="Logo Kop Kanan"
                    className="w-12 h-12 rounded-lg object-contain bg-white border border-slate-200 p-1 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center text-[10px] text-slate-400 shrink-0 text-center px-1">
                    Logo Kanan
                  </div>
                )}
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleImageUpload('kop_logo_kanan_url', e)}
                  className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-emerald-800 hover:file:bg-emerald-100 cursor-pointer"
                />
                {settings.kop_logo_kanan_url && (
                  <button
                    type="button"
                    onClick={() => handleClearImage('kop_logo_kanan_url')}
                    title="Hapus logo kop kanan"
                    className="p-2 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-red-600 hover:border-red-200 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Teks Kop Dokumen (Setiap baris akan tampil rata tengah di antara logo kiri &amp; kanan)
            </label>
            <textarea
              rows={3}
              value={settings.kop_dokumen}
              onChange={(e) => setSettings({ ...settings, kop_dokumen: e.target.value })}
              placeholder={'YAYASAN PENDIDIKAN ISLAM SYURIYAH\nMADRASAH IBTIDAIYAH SYURIYAH PEBATAN\nJl. KH. Syuriyah Pebatan, Wanasari, Brebes - Jawa Tengah'}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
            <label className="block text-xs font-semibold text-slate-800">
              Unggah Tanda Tangan / Stempel Kepala Madrasah (Opsional — PNG transparan disarankan)
            </label>
            <div className="flex items-center gap-3">
              {settings.ttd_kepala_url ? (
                <img
                  src={settings.ttd_kepala_url}
                  alt="Tanda Tangan Kepala Madrasah"
                  className="h-12 max-w-[140px] rounded-lg object-contain bg-white border border-slate-200 p-1 shrink-0"
                />
              ) : (
                <div className="h-12 px-3 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center text-[11px] text-slate-400 shrink-0">
                  Ruang TTD Basah
                </div>
              )}
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handleImageUpload('ttd_kepala_url', e)}
                className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-emerald-800 hover:file:bg-emerald-100 cursor-pointer"
              />
              {settings.ttd_kepala_url && (
                <button
                  type="button"
                  onClick={() => handleClearImage('ttd_kepala_url')}
                  title="Hapus tanda tangan kepala"
                  className="p-2 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-red-600 hover:border-red-200 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              Jika tidak diunggah, dokumen cetak tetap menyediakan ruang tanda tangan basah di atas nama Kepala Madrasah.
            </p>
          </div>

          {/* Live Kop Surat Preview */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-700">Pratinjau Kop Surat Resmi</p>
            <div className="rounded-lg border border-slate-300 bg-white p-4">
              <div className="flex items-center justify-between gap-4 border-b-4 border-double border-slate-900 pb-3">
                <div className="w-16 h-16 flex items-center justify-center shrink-0">
                  {settings.kop_logo_kiri_url ? (
                    <img
                      src={settings.kop_logo_kiri_url}
                      alt="Pratinjau Kop Kiri"
                      className="max-w-full max-h-full object-contain"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded border border-dashed border-slate-300 flex items-center justify-center text-[10px] text-slate-400">
                      Kiri
                    </div>
                  )}
                </div>
                <div className="flex-1 text-center space-y-0.5">
                  {kopPreviewLines.map((line, i) => (
                    <p
                      key={i}
                      className={
                        i === kopPreviewLines.length - 1 && kopPreviewLines.length > 1
                          ? 'text-[11px] text-slate-700'
                          : i === 0 && kopPreviewLines.length > 2
                          ? 'text-xs font-semibold uppercase tracking-wide text-slate-800'
                          : 'text-sm font-bold uppercase tracking-wide text-slate-900'
                      }
                    >
                      {line}
                    </p>
                  ))}
                  {settings.alamat_instansi &&
                    !kopPreviewLines.some((l) =>
                      l.toLowerCase().includes(settings.alamat_instansi.toLowerCase().slice(0, 12))
                    ) && <p className="text-[11px] text-slate-600">{settings.alamat_instansi}</p>}
                </div>
                <div className="w-16 h-16 flex items-center justify-center shrink-0">
                  {settings.kop_logo_kanan_url ? (
                    <img
                      src={settings.kop_logo_kanan_url}
                      alt="Pratinjau Kop Kanan"
                      className="max-w-full max-h-full object-contain"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded border border-dashed border-slate-300 flex items-center justify-center text-[10px] text-slate-400">
                      Kanan
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Pengumuman Dasbor</label>
          <textarea
            rows={3}
            value={settings.catatan_pengumuman}
            onChange={(e) => setSettings({ ...settings, catatan_pengumuman: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
          </button>
        </div>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Database className="w-4 h-4 text-emerald-700" />
          <span>Muat Data Contoh Guru &amp; Siswa (Jika Belum Ada Data)</span>
        </div>
        <p className="text-xs text-slate-600">
          Menambahkan 2 guru tahfidz dan 4 siswa contoh kelas 1–6 beserta target, setoran sekolah, dan laporan rumah awal di Firestore. Untuk login guru/siswa, undang email Google mereka di menu Manajemen Pengguna.
        </p>
        <div>
          <button
            type="button"
            disabled={seeding}
            onClick={handleSeedSample}
            className="rounded-lg border border-emerald-700 px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-60 cursor-pointer"
          >
            {seeding ? 'Memuat Data Contoh...' : 'Muat Data Contoh'}
          </button>
        </div>
      </div>
    </div>
  );
};
