import React, { useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, QrCode, Send, Sparkles, UserCheck } from 'lucide-react';
import { formatAppError } from '../lib/api';
import {
  createLaporanRumah,
  attachAudioToLaporanRumah,
  fetchKelasList,
  fetchMasterHafalanList,
  fetchSiswaList,
  formatMasterOptionLabel,
  getSatuanLabel,
} from '../lib/firestoreService';
import type { AuthStatus, AuthUser, HafalanCategory, KelasItem, MasterHafalanItem, SiswaItem } from '../types';
import { AudioRecorder } from './AudioRecorder';
import { uploadPrivateAudio } from '../lib/api';
import { AppLogo } from './AppLogo';

interface MurojaahSiswaPortalProps {
  authStatus: AuthStatus;
  initialKelasId?: string;
  isModal?: boolean;
  user?: AuthUser;
  onBackToLogin: () => void;
}

export const MurojaahSiswaPortal: React.FC<MurojaahSiswaPortalProps> = ({
  authStatus,
  initialKelasId,
  isModal,
  user,
  onBackToLogin,
}) => {
  const [kelases, setKelases] = useState<KelasItem[]>([]);
  const [siswas, setSiswas] = useState<SiswaItem[]>([]);
  const [masters, setMasters] = useState<MasterHafalanItem[]>([]);
  const [loadingInit, setLoadingInit] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [namaSiswaInput, setNamaSiswaInput] = useState('');
  const [kelasIdInput, setKelasIdInput] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<HafalanCategory>("Hafalan Al-Qur'an");
  const [masterId, setMasterId] = useState('');
  const [ayatAwal, setAyatAwal] = useState('1');
  const [ayatAkhir, setAyatAkhir] = useState('1');
  const [durasiMenit, setDurasiMenit] = useState('15');
  const [catatanSiswa, setCatatanSiswa] = useState('');
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioMime, setAudioMime] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [manualNameMode, setManualNameMode] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchKelasList(isModal ? user : undefined),
      fetchSiswaList({
        role: 'ADMIN',
        id: 'system',
        uid: 'system',
        email: 'system@sikhami.local',
        nama_lengkap: 'System',
        aktif: true,
        guru_id: null,
        siswa_id: null,
      }),
      fetchMasterHafalanList(),
    ])
      .then(([kData, sData, mData]) => {
        if (!cancelled) {
          const urlParams = new URLSearchParams(window.location.search);
          const qKelasId = initialKelasId || urlParams.get('kelas_id');
          let activeKelases = kData;
          if (qKelasId) {
            const matched = kData.filter((k) => k.id === qKelasId);
            if (matched.length > 0) activeKelases = matched;
          }
          setKelases(activeKelases);
          setSiswas(sData.filter((s) => s.aktif !== false));
          setMasters(mData);
          if (qKelasId && activeKelases.some((k) => k.id === qKelasId)) {
            setKelasIdInput(qKelasId);
          } else if (activeKelases.length > 0) {
            setKelasIdInput(activeKelases[0].id);
          }
          const first = mData.find((m) => m.kategori === selectedCategory) || mData[0];
          if (first) {
            setMasterId(first.id);
            setAyatAkhir(String(first.jumlah_ayat));
          }
        }
      })
      .catch((err) => {
        if (!cancelled) setError(formatAppError(err, 'Gagal memuat daftar kelas dan materi hafalan.'));
      })
      .finally(() => {
        if (!cancelled) setLoadingInit(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setNamaSiswaInput('');
  }, [kelasIdInput]);

  useEffect(() => {
    if (initialKelasId) {
      const matched = kelases.filter((k) => k.id === initialKelasId);
      if (matched.length > 0) {
        setKelases(matched);
      }
      setKelasIdInput(initialKelasId);
    }
  }, [initialKelasId]);

  const filteredMasters = masters.filter((m) => m.kategori === selectedCategory);
  const selectedKelasObj = kelases.find((k) => k.id === kelasIdInput);
  const filteredSiswas = siswas.filter(
    (s) => s.kelas_id === kelasIdInput || s.nama_kelas === selectedKelasObj?.nama_kelas
  );

  const handleCategoryChange = (cat: HafalanCategory) => {
    setSelectedCategory(cat);
    const first = masters.find((m) => m.kategori === cat);
    if (first) {
      setMasterId(first.id);
      setAyatAwal('1');
      setAyatAkhir(String(first.jumlah_ayat));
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

  const handleSubmitPortal = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    const cleanNama = namaSiswaInput.trim();
    if (!cleanNama) {
      setError('Nama lengkap siswa wajib diisi.');
      return;
    }
    if (!kelasIdInput || !selectedKelasObj) {
      setError('Kelas siswa wajib dipilih.');
      return;
    }
    const master = masters.find((m) => m.id === masterId);
    if (!master) {
      setError('Materi hafalan wajib dipilih.');
      return;
    }

    setSubmitting(true);
    try {
      let targetSiswa = siswas.find(
        (s) =>
          s.nama.toLowerCase() === cleanNama.toLowerCase() &&
          (s.kelas_id === kelasIdInput || s.nama_kelas === selectedKelasObj.nama_kelas)
      );

      if (!targetSiswa) {
        targetSiswa = {
          id: `siswa_qr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
          nisn: '',
          nis: '',
          nama: cleanNama,
          jenis_kelamin: 'L',
          kelas_id: selectedKelasObj.id,
          nama_kelas: selectedKelasObj.nama_kelas,
          tingkat: selectedKelasObj.tingkat,
          guru_tahfidz_id: null,
          nama_guru_tahfidz: null,
          nama_wali: 'Wali Murid',
          no_hp_wali: '',
          aktif: true,
        };
      }

      const now = new Date();
      const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
        now.getDate()
      ).padStart(2, '0')}`;
      const systemActor = {
        id: 'portal_siswa',
        uid: 'portal_siswa',
        email: 'portal@sikhami.local',
        nama_lengkap: cleanNama,
        role: 'SISWA' as const,
        aktif: true,
        guru_id: null,
        siswa_id: targetSiswa.id,
      };

      const laporanId = await createLaporanRumah(
        {
          siswa: targetSiswa,
          master,
          jenis_kegiatan: 'Murojaah',
          tanggal: todayStr,
          ayat_awal: Number(ayatAwal),
          ayat_akhir: Number(ayatAkhir),
          durasi_menit: Number(durasiMenit),
          catatan_siswa: catatanSiswa
            ? `[Murojaah Mandiri QR] ${catatanSiswa}`
            : '[Murojaah Mandiri QR Link]',
          status_aktivitas: 'Sudah dilaporkan',
        },
        systemActor
      );

      let audioWarning = '';
      if (audioBlob) {
        try {
          const audioMeta = await uploadPrivateAudio(
            laporanId,
            audioBlob,
            audioDuration,
            audioMime || 'audio/webm'
          );
          await attachAudioToLaporanRumah(laporanId, audioMeta);
        } catch (audioErr) {
          audioWarning = formatAppError(audioErr, 'Rekaman suara gagal dilampirkan.');
        }
      }

      setSuccessMsg(
        audioWarning
          ? `Laporan murojaah ${cleanNama} (Kelas ${selectedKelasObj.nama_kelas}) berhasil disimpan, namun rekaman suara belum tersimpan (${audioWarning}).`
          : `Alhamdulillah, laporan murojaah ${cleanNama} (Kelas ${selectedKelasObj.nama_kelas}) berhasil dikirim dan otomatis tersimpan ke akun guru & admin.`
      );
      setNamaSiswaInput('');
      setCatatanSiswa('');
      setAudioBlob(null);
      setAudioDuration(0);
      setAudioMime('');
    } catch (err) {
      setError(formatAppError(err, 'Gagal mengirim laporan murojaah. Silakan coba lagi.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={isModal ? 'w-full bg-slate-50' : 'min-h-screen bg-slate-50 py-8 px-4 sm:px-6 flex items-center justify-center'}>
      <div className={isModal ? 'w-full rounded-2xl border border-slate-200 bg-white shadow-lg overflow-hidden' : 'max-w-xl w-full rounded-2xl border border-slate-200 bg-white shadow-lg overflow-hidden'}>
        <div className="bg-emerald-900 text-white p-6 sm:p-8 relative overflow-hidden">
          <div className="absolute -right-6 -bottom-6 opacity-10">
            <QrCode className="w-48 h-48" />
          </div>
          <div className="relative z-10 flex items-center gap-3.5 mb-3">
            <AppLogo
              logoUrl={authStatus.logoUrl}
              alt="Logo SIMAH MI Syuriyah Pebatan"
              className="w-14 h-14 rounded-xl object-contain bg-white p-0.5 border border-amber-400/40 shrink-0 shadow-sm"
              fallbackClassName="w-14 h-14 rounded-xl bg-emerald-800 text-amber-300 flex items-center justify-center shrink-0"
              iconClassName="w-6 h-6"
            />
            <div>
              <p className="text-sm font-semibold tracking-wide text-amber-300 uppercase">
                Portal Murojaah Mandiri Siswa
              </p>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                {authStatus.namaInstansi}
              </h1>
            </div>
          </div>
          <p className="text-xs sm:text-sm text-emerald-100 leading-relaxed">
            Scan QR code atau buka link ini dari HP. Cukup masukkan nama dan kelas tanpa perlu membuat akun siswa, laporan langsung masuk ke sistem guru &amp; admin.
          </p>
        </div>

        <div className="p-6 sm:p-8">
          {loadingInit ? (
            <div className="py-12 text-center text-sm font-medium text-slate-600">
              Memuat formulir murojaah...
            </div>
          ) : successMsg ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-emerald-700 text-white flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h3 className="text-lg font-bold text-emerald-950">Laporan Berhasil Terkirim!</h3>
              <p className="text-sm text-emerald-900 leading-relaxed">{successMsg}</p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSuccessMsg('')}
                  className="rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer w-full sm:w-auto"
                >
                  Kirim Murojaah Lagi
                </button>
                <button
                  type="button"
                  onClick={onBackToLogin}
                  className="rounded-lg border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer w-full sm:w-auto"
                >
                  Kembali ke Portal Login Utama
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmitPortal} className="space-y-5">
              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {error}
                </div>
              )}

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-4">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
                  <UserCheck className="w-4 h-4 text-emerald-700" />
                  <span>Identitas Siswa (Tanpa Password / Akun)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-medium text-slate-700">
                        Nama Lengkap Siswa <span className="text-red-600">*</span>
                      </label>
                      {filteredSiswas.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setManualNameMode((v) => !v);
                            setNamaSiswaInput('');
                          }}
                          className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                        >
                          {manualNameMode ? 'Pilih dari daftar' : 'Ketik manual'}
                        </button>
                      )}
                    </div>
                    {filteredSiswas.length > 0 && !manualNameMode ? (
                      <select
                        required
                        value={namaSiswaInput}
                        onChange={(e) => setNamaSiswaInput(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                      >
                        <option value="">-- Pilih Nama Anda dari Daftar Kelas --</option>
                        {filteredSiswas.map((s) => (
                          <option key={s.id} value={s.nama}>
                            {s.nama} {s.nis ? `(NIS: ${s.nis})` : ''}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        required
                        value={namaSiswaInput}
                        onChange={(e) => setNamaSiswaInput(e.target.value)}
                        placeholder="mis. Muhammad Al Fatih"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                      />
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Kelas <span className="text-red-600">*</span>
                    </label>
                    <select
                      required
                      value={kelasIdInput}
                      onChange={(e) => setKelasIdInput(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                    >
                      {kelases.map((k) => (
                        <option key={k.id} value={k.id}>
                          Kelas {k.nama_kelas}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Jenis Materi Murojaah
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { val: "Hafalan Al-Qur'an", label: "Surat Al-Qur'an", icon: BookOpen },
                        { val: 'Fashohati / Jilid Dasar', label: 'Jilid Fashohati', icon: Sparkles },
                      ] as const
                    ).map((cat) => {
                      const active = selectedCategory === cat.val;
                      const Icon = cat.icon;
                      return (
                        <button
                          key={cat.val}
                          type="button"
                          onClick={() => handleCategoryChange(cat.val)}
                          className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <Icon className="w-4 h-4 text-emerald-700" />
                          {cat.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {selectedCategory === "Hafalan Al-Qur'an"
                      ? 'Pilih Surat (Juz 30)'
                      : 'Pilih Jilid / Materi'}
                  </label>
                  <select
                    required
                    value={masterId}
                    onChange={(e) => handleMasterChange(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  >
                    {filteredMasters.map((m) => (
                      <option key={m.id} value={m.id}>
                        {formatMasterOptionLabel(m)}
                      </option>
                    ))}
                  </select>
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
                    <label className="block text-xs font-medium text-slate-700 mb-1">Durasi (Mnt)</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={durasiMenit}
                      onChange={(e) => setDurasiMenit(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Catatan Murojaah / Pesan untuk Guru (Opsional)
                  </label>
                  <textarea
                    rows={2}
                    value={catatanSiswa}
                    onChange={(e) => setCatatanSiswa(e.target.value)}
                    placeholder="mis. Diulang bersama ayah ba'da Maghrib"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <AudioRecorder
                  onAudioReady={(blob, dur, mime) => {
                    setAudioBlob(blob);
                    setAudioDuration(dur);
                    setAudioMime(mime);
                  }}
                />
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={onBackToLogin}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  &larr; Kembali ke Login Guru / Admin
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-6 py-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer shadow-sm"
                >
                  <Send className="w-4 h-4" />
                  {submitting ? 'Mengirim Murojaah...' : 'Kirim Laporan Murojaah'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
