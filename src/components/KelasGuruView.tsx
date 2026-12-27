import React, { useEffect, useState, useRef } from 'react';
import QRCode from 'qrcode';
import { Copy, Check, Download, ExternalLink, ListChecks, QrCode, Users, UserPlus } from 'lucide-react';
import { formatAppError } from '../lib/api';
import {
  fetchKelasList,
  fetchMasterHafalanList,
  fetchSiswaList,
  saveSiswa,
} from '../lib/firestoreService';
import { MurojaahMateriConfigModal } from './MurojaahMateriConfigModal';
import {
  copyTextSafe,
  downloadQrPosterPng,
  getClassPortalSlug,
  getClassPortalUrl,
  getClassUniqueCode,
} from '../lib/qrUtils';
import type { AuthUser, KelasItem, MasterHafalanItem, SiswaItem } from '../types';
import { useHistoryOverlay } from '../hooks/useHistoryOverlay';

interface KelasGuruViewProps {
  user: AuthUser;
}

export const KelasGuruView: React.FC<KelasGuruViewProps> = ({ user }) => {
  const [kelases, setKelases] = useState<KelasItem[]>([]);
  const [siswas, setSiswas] = useState<SiswaItem[]>([]);
  const [masters, setMasters] = useState<MasterHafalanItem[]>([]);
  const [selectedKelasId, setSelectedKelasId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadingQrId, setDownloadingQrId] = useState<string | null>(null);
  const [showAddStudent, setShowAddStudent] = useState(false);
  const [showMateriModal, setShowMateriModal] = useState(false);
  useHistoryOverlay(showAddStudent, () => setShowAddStudent(false), 'kelas-add-student-modal');

  // New student form
  const [newNama, setNewNama] = useState('');
  const [newNis, setNewNis] = useState('');
  const [newNisn, setNewNisn] = useState('');
  const [newJk, setNewJk] = useState<'L' | 'P'>('L');
  const [newWali, setNewWali] = useState('');
  const [newNoHpWali, setNewNoHpWali] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const canvasRefs = useRef<Record<string, HTMLCanvasElement | null>>({});

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [kData, sData, mData] = await Promise.all([
        fetchKelasList(user),
        fetchSiswaList(user),
        fetchMasterHafalanList().catch(() => [] as MasterHafalanItem[]),
      ]);
      setKelases(kData);
      setSiswas(sData);
      setMasters(mData.filter((m) => m.aktif !== false));
      if (kData.length > 0 && !selectedKelasId) {
        setSelectedKelasId(kData[0].id);
      }
    } catch (err) {
      setError(formatAppError(err, 'Gagal memuat data kelas dan siswa.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [user]);

  const selectedKelasObj = kelases.find((k) => k.id === selectedKelasId);
  const filteredSiswas = siswas.filter((s) => {
    if (!selectedKelasId) return true;
    if (s.kelas_id === selectedKelasId) return true;
    if (selectedKelasObj && s.nama_kelas && selectedKelasObj.nama_kelas) {
      return s.nama_kelas.trim().toLowerCase() === selectedKelasObj.nama_kelas.trim().toLowerCase();
    }
    return false;
  });

  useEffect(() => {
    if (!selectedKelasObj) return;
    const canvas = canvasRefs.current[selectedKelasObj.id];
    if (canvas) {
      const url = getClassPortalUrl(selectedKelasObj);
      QRCode.toCanvas(canvas, url, {
        width: 150,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: { dark: '#064e3b', light: '#ffffff' },
      }).catch(() => {});
    }
  }, [kelases, selectedKelasId]);

  const handleCopyLink = async (kelas: KelasItem) => {
    const url = getClassPortalUrl(kelas);
    const ok = await copyTextSafe(url);
    if (ok) {
      setCopiedId(kelas.id);
      setTimeout(() => setCopiedId(null), 2500);
    }
  };

  const handleDownloadQr = async (kelas: KelasItem) => {
    setDownloadingQrId(kelas.id);
    try {
      await downloadQrPosterPng({
        url: getClassPortalUrl(kelas),
        kelasLabel: `Kelas ${kelas.nama_kelas}`,
        kodeUnik: getClassUniqueCode(kelas),
        fileName: `QR_Murojaah_${getClassPortalSlug(kelas)}.png`,
      });
    } catch {
      setError('Gagal mengunduh gambar QR Code.');
    } finally {
      setDownloadingQrId(null);
    }
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedKelasObj) return;
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      await saveSiswa(
        null,
        {
          nisn: newNisn,
          nis: newNis,
          nama: newNama,
          jenis_kelamin: newJk,
          kelas_id: selectedKelasObj.id,
          nama_kelas: selectedKelasObj.nama_kelas,
          tingkat: selectedKelasObj.tingkat,
          guru_tahfidz_id: user.role === 'GURU' ? user.guru_id : null,
          nama_guru_tahfidz: user.role === 'GURU' ? user.nama_lengkap : null,
          nama_wali: newWali || 'Wali Murid',
          no_hp_wali: newNoHpWali,
          aktif: true,
        },
        user
      );
      setNotice(`Siswa ${newNama} berhasil ditambahkan ke Kelas ${selectedKelasObj.nama_kelas}.`);
      setShowAddStudent(false);
      setNewNama('');
      setNewNis('');
      setNewNisn('');
      setNewWali('');
      setNewNoHpWali('');
      await loadData();
    } catch (err) {
      setError(formatAppError(err, 'Gagal menambahkan siswa.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Pengaturan Kelas &amp; Siswa Binaan</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Kelola daftar kelas, lihat siswa dalam bimbingan Anda, serta bagikan QR code atau link khusus kelas untuk pengiriman murojaah siswa.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddStudent(true)}
          disabled={!selectedKelasObj}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          Tambah Siswa ke Kelas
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

      {/* Class Selector Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {kelases.map((k) => {
          const active = k.id === selectedKelasId;
          const count = siswas.filter(
            (s) => s.kelas_id === k.id || s.nama_kelas?.trim().toLowerCase() === k.nama_kelas.trim().toLowerCase()
          ).length;
          return (
            <button
              key={k.id}
              type="button"
              onClick={() => setSelectedKelasId(k.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm ${
                active
                  ? 'bg-emerald-900 text-white ring-2 ring-emerald-700/30'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Users className={`w-3.5 h-3.5 ${active ? 'text-amber-300' : 'text-emerald-700'}`} />
              <span>Kelas {k.nama_kelas}</span>
              <span
                className={`ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                  active ? 'bg-emerald-800 text-amber-300' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {count} siswa
              </span>
            </button>
          );
        })}
      </div>

      {selectedKelasObj && (
        <div className="space-y-6">
          {/* QR & Link Card for Selected Class */}
          <div className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50/60 to-white p-5 shadow-sm">
            <div className="flex flex-col md:flex-row items-center gap-6">
              <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs flex flex-col items-center shrink-0">
                <canvas
                  ref={(el) => {
                    if (el) canvasRefs.current[selectedKelasObj.id] = el;
                  }}
                  className="rounded-lg"
                />
                <span className="text-[10px] font-bold text-emerald-900 mt-2">
                  QR Kelas {selectedKelasObj.nama_kelas}
                </span>
                <span className="text-[10px] font-mono font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-2 py-0.5 mt-1">
                  Kode: {getClassUniqueCode(selectedKelasObj)}
                </span>
              </div>
              <div className="w-full space-y-3">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-emerald-950 flex items-center gap-2">
                      <QrCode className="w-4 h-4 text-emerald-700" />
                      Link Unik Murojaah Kelas {selectedKelasObj.nama_kelas}
                    </h3>
                    <span className="text-[11px] font-mono font-bold text-emerald-800 bg-emerald-100/80 px-2.5 py-0.5 rounded-md">
                      {getClassUniqueCode(selectedKelasObj)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Bagikan QR code atau link unik ini khusus kepada wali murid / siswa Kelas {selectedKelasObj.nama_kelas}. Siswa cukup memilih nama mereka dari daftar dan mengirim laporan beserta rekaman suara tanpa login email.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={getClassPortalUrl(selectedKelasObj)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-800 select-all"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopyLink(selectedKelasObj)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer shrink-0"
                  >
                    {copiedId === selectedKelasObj.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedId === selectedKelasObj.id ? 'Tersalin!' : 'Salin Link'}
                  </button>
                </div>
                {/* Per-class assigned surah summary */}
                <div className="rounded-lg border border-emerald-200/80 bg-white/90 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
                      <ListChecks className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span>
                        {(selectedKelasObj.murojaah_master_ids?.length || 0) > 0
                          ? `Surat Setoran Ditentukan (${selectedKelasObj.murojaah_master_ids!.length} materi)`
                          : 'Surat Setoran: Semua Surat & Jilid'}
                      </span>
                    </div>
                    {(selectedKelasObj.murojaah_master_ids?.length || 0) > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {masters
                          .filter((m) => selectedKelasObj.murojaah_master_ids?.includes(m.id))
                          .slice(0, 6)
                          .map((m) => (
                            <span
                              key={m.id}
                              className="inline-flex rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-medium text-emerald-900"
                            >
                              {m.judul}
                            </span>
                          ))}
                        {(selectedKelasObj.murojaah_master_ids?.length || 0) > 6 && (
                          <span className="inline-flex rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                            +{selectedKelasObj.murojaah_master_ids!.length - 6} lainnya
                          </span>
                        )}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-500">
                        Pilih surat/jilid yang wajib disetorkan siswa sebelum link ini dibagikan.
                      </p>
                    )}
                    {selectedKelasObj.murojaah_catatan && (
                      <p className="text-[11px] text-slate-600 italic truncate">
                        Pesan guru: &ldquo;{selectedKelasObj.murojaah_catatan}&rdquo;
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowMateriModal(true)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 cursor-pointer shrink-0 shadow-xs"
                  >
                    <ListChecks className="w-3.5 h-3.5" />
                    Atur Surat Setoran
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={downloadingQrId === selectedKelasObj.id}
                    onClick={() => handleDownloadQr(selectedKelasObj)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-60 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {downloadingQrId === selectedKelasObj.id ? 'Menyiapkan QR...' : 'Unduh QR Code (PNG)'}
                  </button>
                  <a
                    href={getClassPortalUrl(selectedKelasObj)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                    Buka Portal Kelas di Tab Baru
                  </a>
                </div>
              </div>
            </div>
          </div>

          {/* Student List Table in Selected Class */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs">
            <div className="bg-slate-50 px-5 py-3 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Daftar Siswa Kelas {selectedKelasObj.nama_kelas}
                </h3>
                <p className="text-xs text-slate-500">
                  Wali Kelas: {selectedKelasObj.wali_kelas || '-'} · Total {filteredSiswas.length} siswa
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">No</th>
                    <th className="py-3 px-4">Nama Lengkap &amp; NIS</th>
                    <th className="py-3 px-4">L/P</th>
                    <th className="py-3 px-4">Wali Murid &amp; No HP</th>
                    <th className="py-3 px-4">Guru Tahfidz Pembimbing</th>
                    <th className="py-3 px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        Memuat daftar siswa...
                      </td>
                    </tr>
                  ) : filteredSiswas.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        Belum ada siswa terdaftar di Kelas {selectedKelasObj.nama_kelas}. Silakan tambahkan siswa.
                      </td>
                    </tr>
                  ) : (
                    filteredSiswas.map((s, idx) => (
                      <tr key={s.id} className="hover:bg-slate-50/70 align-middle">
                        <td className="py-3 px-4 font-mono text-xs text-slate-500">{idx + 1}</td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900">{s.nama}</p>
                          <p className="text-xs text-slate-500 font-mono">
                            {s.nis ? `NIS: ${s.nis}` : ''} {s.nisn ? `· NISN: ${s.nisn}` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold text-slate-700">
                          {s.jenis_kelamin}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <p className="font-medium text-slate-800">{s.nama_wali || '-'}</p>
                          <p className="text-slate-500 font-mono">{s.no_hp_wali || '-'}</p>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700">
                          {s.nama_guru_tahfidz || 'Belum ditentukan'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <span
                            className={`inline-flex px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                              s.aktif ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {s.aktif ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal Tambah Siswa */}
      {showAddStudent && selectedKelasObj && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">
                Tambah Siswa Baru — Kelas {selectedKelasObj.nama_kelas}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddStudent(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleAddStudent} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Lengkap Siswa <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newNama}
                  onChange={(e) => setNewNama(e.target.value)}
                  placeholder="mis. Ahmad Zaidan"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">NIS</label>
                  <input
                    type="text"
                    value={newNis}
                    onChange={(e) => setNewNis(e.target.value)}
                    placeholder="mis. 1234"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Jenis Kelamin</label>
                  <select
                    value={newJk}
                    onChange={(e) => setNewJk(e.target.value as 'L' | 'P')}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  >
                    <option value="L">Laki-laki (L)</option>
                    <option value="P">Perempuan (P)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nama Wali Murid</label>
                  <input
                    type="text"
                    value={newWali}
                    onChange={(e) => setNewWali(e.target.value)}
                    placeholder="mis. Bpk. Abdullah"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">No. HP Wali / WA</label>
                  <input
                    type="text"
                    value={newNoHpWali}
                    onChange={(e) => setNewNoHpWali(e.target.value)}
                    placeholder="mis. 08123456789"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddStudent(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Menyimpan...' : 'Simpan Siswa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showMateriModal && selectedKelasObj && (
        <MurojaahMateriConfigModal
          kelas={selectedKelasObj}
          user={user}
          masters={masters}
          onClose={() => setShowMateriModal(false)}
          onSaved={({
            kelasId,
            murojaah_master_ids,
            murojaah_catatan,
            izinkan_hafalan_baru,
            hafalan_baru_master_ids,
          }) => {
            setKelases((prev) =>
              prev.map((k) =>
                k.id === kelasId
                  ? {
                      ...k,
                      murojaah_master_ids,
                      murojaah_catatan,
                      izinkan_hafalan_baru,
                      hafalan_baru_master_ids,
                    }
                  : k
              )
            );
            setNotice(
              `Pengaturan Link Kelas ${selectedKelasObj.nama_kelas} disimpan (Murojaah: ${
                murojaah_master_ids.length > 0 ? `${murojaah_master_ids.length} materi` : 'semua'
              }, Hafalan Baru: ${izinkan_hafalan_baru ? 'Aktif' : 'Nonaktif'}).`
            );
          }}
        />
      )}
    </div>
  );
};
