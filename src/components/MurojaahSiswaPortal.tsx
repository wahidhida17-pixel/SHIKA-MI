import React, { useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, QrCode, RotateCcw, Send, Sparkles, UserCheck } from 'lucide-react';
import { formatAppError } from '../lib/api';
import {
  createLaporanRumah,
  attachAudioToLaporanRumah,
  fetchKelasList,
  fetchMasterHafalanList,
  fetchSiswaByKelasForPortal,
  formatMasterOptionLabel,
  getSatuanLabel,
} from '../lib/firestoreService';
import type { AuthStatus, AuthUser, HafalanCategory, KelasItem, MasterHafalanItem, SiswaItem } from '../types';
import { AudioRecorder } from './AudioRecorder';
import { AudioUploadStageError, uploadPrivateAudio } from '../lib/api';
import { AppLogo } from './AppLogo';
import { getClassUniqueCode, resolveKelasFromQuery } from '../lib/qrUtils';

const PORTAL_CACHE_TTL_MS = 5 * 60 * 1000;
const PORTAL_KELAS_CACHE_TTL_MS = 60 * 1000;

function readPortalCache<T>(key: string, ttlMs = PORTAL_CACHE_TTL_MS): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { ts?: number; data?: T };
    if (parsed && typeof parsed.ts === 'number' && Date.now() - parsed.ts < ttlMs && parsed.data) {
      return parsed.data;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writePortalCache<T>(key: string, data: T): void {
  try {
    localStorage.setItem(key, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    // ignore quota errors
  }
}

interface PendingAudioRetry {
  laporanId: string;
  namaSiswa: string;
  namaKelas: string;
  audioBlob: Blob;
  audioDuration: number;
  audioMime: string;
  warning: string;
}

interface MurojaahSiswaPortalProps {
  authStatus: AuthStatus;
  initialKelasId?: string;
  isModal?: boolean;
  user?: AuthUser;
}

export const MurojaahSiswaPortal: React.FC<MurojaahSiswaPortalProps> = ({
  authStatus,
  initialKelasId,
  isModal,
  user,
}) => {
  const [kelases, setKelases] = useState<KelasItem[]>([]);
  const [siswas, setSiswas] = useState<SiswaItem[]>([]);
  const [masters, setMasters] = useState<MasterHafalanItem[]>([]);
  const [loadingInit, setLoadingInit] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [namaSiswaInput, setNamaSiswaInput] = useState('');
  const [kelasIdInput, setKelasIdInput] = useState('');
  const [jenisKegiatan, setJenisKegiatan] = useState<'Murojaah' | 'Hafalan Baru'>('Murojaah');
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
  const [submitStatus, setSubmitStatus] = useState('');
  const [pendingAudioRetry, setPendingAudioRetry] = useState<PendingAudioRetry | null>(null);

  const [manualNameMode, setManualNameMode] = useState(false);

  const loadKelasSiswaCached = async (kelasId: string): Promise<SiswaItem[]> => {
    const cacheKey = `sikha_portal_siswa_${kelasId}`;
    if (!isModal) {
      const cached = readPortalCache<SiswaItem[]>(cacheKey, PORTAL_KELAS_CACHE_TTL_MS);
      if (cached && cached.length > 0) return cached;
    }
    const fresh = await fetchSiswaByKelasForPortal(kelasId);
    writePortalCache(cacheKey, fresh);
    return fresh;
  };

  useEffect(() => {
    let cancelled = false;
    const loadInit = async () => {
      try {
        const cachedKelas = isModal
          ? null
          : readPortalCache<KelasItem[]>('sikha_portal_kelas', PORTAL_KELAS_CACHE_TTL_MS);
        const cachedMasters = isModal
          ? null
          : readPortalCache<MasterHafalanItem[]>('sikha_portal_masters');

        const [kData, mData] = await Promise.all([
          cachedKelas ? Promise.resolve(cachedKelas) : fetchKelasList(isModal ? user : undefined),
          cachedMasters ? Promise.resolve(cachedMasters) : fetchMasterHafalanList(),
        ]);

        if (!cachedKelas && !isModal) writePortalCache('sikha_portal_kelas', kData);
        if (!cachedMasters) writePortalCache('sikha_portal_masters', mData);

        if (cancelled) return;

        const urlParams = new URLSearchParams(window.location.search);
        const qKelas = urlParams.get('kelas');
        const qKelasId = initialKelasId || urlParams.get('kelas_id');
        const matchedKelas = resolveKelasFromQuery(kData, qKelas, qKelasId);
        const activeKelases = matchedKelas ? [matchedKelas] : kData;
        setKelases(activeKelases);
        setMasters(mData);

        const defaultKelas = matchedKelas || activeKelases[0];
        if (defaultKelas) {
          setKelasIdInput(defaultKelas.id);
          const sData = await loadKelasSiswaCached(defaultKelas.id);
          if (!cancelled) setSiswas(sData);
        }

        const first = mData.find((m) => m.kategori === selectedCategory) || mData[0];
        if (first) {
          setMasterId(first.id);
          setAyatAkhir(String(first.jumlah_ayat));
        }
      } catch (err) {
        if (!cancelled) setError(formatAppError(err, 'Gagal memuat daftar kelas dan materi hafalan.'));
      } finally {
        if (!cancelled) setLoadingInit(false);
      }
    };
    void loadInit();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setNamaSiswaInput('');
    if (!kelasIdInput || loadingInit) return;
    let cancelled = false;
    loadKelasSiswaCached(kelasIdInput)
      .then((rows) => {
        if (!cancelled) setSiswas(rows);
      })
      .catch(() => {
        // fallback to manual name input if class fetch fails transiently
      });
    return () => {
      cancelled = true;
    };
  }, [kelasIdInput]);

  useEffect(() => {
    if (initialKelasId) {
      const matched = resolveKelasFromQuery(kelases, initialKelasId, initialKelasId);
      if (matched) {
        setKelases([matched]);
        setKelasIdInput(matched.id);
      }
    }
  }, [initialKelasId]);

  const selectedKelasObj = kelases.find((k) => k.id === kelasIdInput);
  const filteredSiswas = siswas.filter(
    (s) => s.kelas_id === kelasIdInput || s.nama_kelas === selectedKelasObj?.nama_kelas
  );
  const selectedSiswaObj = namaSiswaInput.trim()
    ? filteredSiswas.find(
        (s) => s.nama.trim().toLowerCase() === namaSiswaInput.trim().toLowerCase()
      )
    : undefined;
  const allowHafalanBaru =
    selectedSiswaObj &&
    typeof selectedSiswaObj.izinkan_hafalan_baru === 'boolean'
      ? selectedSiswaObj.izinkan_hafalan_baru
      : Boolean(selectedKelasObj?.izinkan_hafalan_baru);

  // If Hafalan Baru gets disabled when changing class/student, force back to Murojaah
  useEffect(() => {
    if (!allowHafalanBaru && jenisKegiatan === 'Hafalan Baru') {
      setJenisKegiatan('Murojaah');
    }
  }, [allowHafalanBaru, jenisKegiatan]);

  const studentAssignedIds =
    jenisKegiatan === 'Hafalan Baru'
      ? selectedSiswaObj?.hafalan_baru_master_ids || []
      : selectedSiswaObj?.murojaah_master_ids || [];
  const classAssignedIds =
    jenisKegiatan === 'Hafalan Baru'
      ? selectedKelasObj?.hafalan_baru_master_ids || []
      : selectedKelasObj?.murojaah_master_ids || [];
  const isUsingStudentConfig = studentAssignedIds.length > 0;
  const assignedMasterIds = isUsingStudentConfig ? studentAssignedIds : classAssignedIds;
  const activeCatatan =
    selectedSiswaObj?.murojaah_catatan || selectedKelasObj?.murojaah_catatan || '';

  const availableMasters =
    assignedMasterIds.length > 0
      ? masters.filter((m) => assignedMasterIds.includes(m.id))
      : masters;
  const effectiveMasters = availableMasters.length > 0 ? availableMasters : masters;
  const hasQuranCategory = effectiveMasters.some((m) => m.kategori === "Hafalan Al-Qur'an");
  const hasFashohatiCategory = effectiveMasters.some((m) => m.kategori === 'Fashohati / Jilid Dasar');
  const filteredMasters = effectiveMasters.filter((m) => m.kategori === selectedCategory);

  // Keep selected category and masterId synchronized with the active student/class surahs & mode
  useEffect(() => {
    if (effectiveMasters.length === 0) return;
    const activeInCat = effectiveMasters.filter((m) => m.kategori === selectedCategory);
    if (activeInCat.length === 0) {
      const fallback = effectiveMasters[0];
      setSelectedCategory(fallback.kategori);
      setMasterId(fallback.id);
      setAyatAwal('1');
      setAyatAkhir(String(fallback.jumlah_ayat));
      return;
    }
    if (!activeInCat.some((m) => m.id === masterId)) {
      const first = activeInCat[0];
      setMasterId(first.id);
      setAyatAwal('1');
      setAyatAkhir(String(first.jumlah_ayat));
    }
  }, [
    kelasIdInput,
    selectedSiswaObj?.id,
    jenisKegiatan,
    effectiveMasters.length,
    assignedMasterIds.join(','),
    selectedCategory,
  ]);

  const handleCategoryChange = (cat: HafalanCategory) => {
    setSelectedCategory(cat);
    const first = effectiveMasters.find((m) => m.kategori === cat);
    if (first) {
      setMasterId(first.id);
      setAyatAwal('1');
      setAyatAkhir(String(first.jumlah_ayat));
    }
  };

  const handleMasterChange = (idStr: string) => {
    setMasterId(idStr);
    const m = effectiveMasters.find((x) => x.id === idStr);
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
    const master = effectiveMasters.find((m) => m.id === masterId);
    if (!master) {
      setError('Materi hafalan wajib dipilih.');
      return;
    }

    setSubmitting(true);
    setPendingAudioRetry(null);
    setSubmitStatus(
      jenisKegiatan === 'Hafalan Baru'
        ? 'Menyimpan laporan hafalan baru...'
        : 'Menyimpan laporan murojaah...'
    );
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

      console.log('[Murojaah] Tahap 1: Simpan laporan ke Supabase laporan_rumah...');
      let laporanId: string;
      try {
        laporanId = await createLaporanRumah(
          {
            siswa: targetSiswa,
            master,
            jenis_kegiatan: jenisKegiatan,
            tanggal: todayStr,
            ayat_awal: Number(ayatAwal),
            ayat_akhir: Number(ayatAkhir),
            durasi_menit: Number(durasiMenit),
            catatan_siswa: catatanSiswa
              ? `[${jenisKegiatan} Mandiri QR] ${catatanSiswa}`
              : `[${jenisKegiatan} Mandiri QR Link]`,
            status_aktivitas: 'Sudah dilaporkan',
          },
          systemActor
        );
        console.log('[Murojaah] Tahap 1 berhasil, laporanId =', laporanId);
      } catch (dbLaporanErr) {
        console.log('[Murojaah] Tahap 1 GAGAL (Supabase laporan_rumah):', dbLaporanErr);
        const detail = formatAppError(
          dbLaporanErr,
          'Tidak dapat menyimpan laporan ke database Supabase.'
        );
        setError(`Gagal Simpan Database Supabase (laporan_rumah): ${detail}`);
        return;
      }

      if (audioBlob) {
        try {
          console.log('[Murojaah] Tahap 2: Upload audio ke Supabase Storage...');
          setSubmitStatus('Mengunggah rekaman ke Supabase...');
          const audioMeta = await uploadPrivateAudio(
            laporanId,
            audioBlob,
            audioDuration,
            audioMime || 'audio/webm',
            (statusText) => setSubmitStatus(statusText)
          );
          console.log('[Murojaah] Tahap 3: Tautkan audio_url ke Supabase laporan_rumah...');
          setSubmitStatus('Menautkan rekaman ke laporan Supabase...');
          try {
            await attachAudioToLaporanRumah(laporanId, audioMeta);
            console.log('[Murojaah] Tahap 3 berhasil!');
          } catch (attachErr) {
            console.log('[Murojaah] Tahap 3 GAGAL (Supabase tautan audio):', attachErr);
            throw new AudioUploadStageError(
              'SUPABASE_LAPORAN',
              `Gagal Simpan Database Supabase (tautkan audio_url ke laporan): ${formatAppError(
                attachErr,
                'Gagal memperbarui baris laporan.'
              )}`
            );
          }
        } catch (audioErr) {
          console.log('[Murojaah] Proses audio GAGAL:', audioErr);
          let warning: string;
          if (audioErr instanceof AudioUploadStageError) {
            warning = audioErr.message;
          } else {
            warning = `Gagal Upload Supabase: ${formatAppError(
              audioErr,
              'Rekaman suara gagal dikirim.'
            )}`;
          }
          // Preserve recording so student can retry without losing audio or creating duplicate reports
          setPendingAudioRetry({
            laporanId,
            namaSiswa: cleanNama,
            namaKelas: selectedKelasObj.nama_kelas,
            audioBlob,
            audioDuration,
            audioMime: audioMime || 'audio/webm',
            warning,
          });
          setNamaSiswaInput('');
          setCatatanSiswa('');
          setAudioBlob(null);
          setAudioDuration(0);
          setAudioMime('');
          return;
        }
      }

      setSuccessMsg(
        `Alhamdulillah, laporan ${jenisKegiatan === 'Hafalan Baru' ? 'hafalan baru' : 'murojaah'} ${cleanNama} (Kelas ${selectedKelasObj.nama_kelas}) berhasil dikirim dan otomatis tersimpan ke akun guru & admin.`
      );
      setNamaSiswaInput('');
      setCatatanSiswa('');
      setAudioBlob(null);
      setAudioDuration(0);
      setAudioMime('');
    } catch (err) {
      console.log('[Murojaah] Error tak terduga:', err);
      setError(`Gagal mengirim laporan: ${formatAppError(err, 'Silakan coba lagi.')}`);
    } finally {
      setSubmitting(false);
      setSubmitStatus('');
    }
  };

  const handleRetryAudioUpload = async () => {
    if (!pendingAudioRetry || submitting) return;
    setSubmitting(true);
    setError('');
    setSubmitStatus('Mengirim ulang rekaman ke Supabase...');
    try {
      console.log('[Murojaah Retry] Mulai upload ulang:', pendingAudioRetry.laporanId);
      const audioMeta = await uploadPrivateAudio(
        pendingAudioRetry.laporanId,
        pendingAudioRetry.audioBlob,
        pendingAudioRetry.audioDuration,
        pendingAudioRetry.audioMime,
        (statusText) => setSubmitStatus(statusText)
      );
      setSubmitStatus('Menautkan rekaman ke laporan Supabase...');
      try {
        await attachAudioToLaporanRumah(pendingAudioRetry.laporanId, audioMeta);
      } catch (attachErr) {
        console.log('[Murojaah Retry] Gagal tautkan Supabase:', attachErr);
        throw new AudioUploadStageError(
          'SUPABASE_LAPORAN',
          `Gagal Simpan Database Supabase (tautkan audio_url ke laporan): ${formatAppError(
            attachErr,
            'Gagal memperbarui baris laporan.'
          )}`
        );
      }
      const { namaSiswa, namaKelas } = pendingAudioRetry;
      setPendingAudioRetry(null);
      setSuccessMsg(
        `Alhamdulillah, laporan & rekaman suara ${namaSiswa} (Kelas ${namaKelas}) berhasil dikirim lengkap ke akun guru & admin.`
      );
    } catch (audioErr) {
      console.log('[Murojaah Retry] GAGAL:', audioErr);
      const nextWarning =
        audioErr instanceof AudioUploadStageError
          ? audioErr.message
          : `Gagal Upload Supabase: ${formatAppError(
              audioErr,
              'Rekaman masih gagal terkirim. Pastikan sinyal stabil lalu coba lagi.'
            )}`;
      setPendingAudioRetry((prev) => (prev ? { ...prev, warning: nextWarning } : null));
    } finally {
      setSubmitting(false);
      setSubmitStatus('');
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
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold tracking-wide text-amber-300 uppercase">
                  Portal Murojaah Mandiri Siswa
                  {selectedKelasObj ? ` — Kelas ${selectedKelasObj.nama_kelas}` : ''}
                </p>
                {selectedKelasObj && (
                  <span className="inline-flex items-center rounded-md bg-emerald-800/90 border border-amber-300/40 px-2 py-0.5 font-mono text-[11px] font-bold tracking-wider text-amber-200">
                    Kode Kelas: {getClassUniqueCode(selectedKelasObj)}
                  </span>
                )}
              </div>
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
          ) : pendingAudioRetry ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-amber-500 text-white flex items-center justify-center mx-auto">
                <RotateCcw className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-amber-950">Laporan Tersimpan, Rekaman Menunggu Dikirim</h3>
                <p className="text-sm text-amber-900 leading-relaxed">
                  Laporan murojaah <strong>{pendingAudioRetry.namaSiswa}</strong> (Kelas{' '}
                  <strong>{pendingAudioRetry.namaKelas}</strong>) sudah masuk ke sistem, namun rekaman suara belum terkirim karena koneksi sedang padat.
                </p>
                <p className="text-xs text-amber-800/90">{pendingAudioRetry.warning}</p>
              </div>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleRetryAudioUpload}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer w-full sm:w-auto"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {submitting ? submitStatus || 'Mengirim Ulang...' : 'Kirim Ulang Rekaman Sekarang'}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setSuccessMsg(
                      `Laporan murojaah ${pendingAudioRetry.namaSiswa} (Kelas ${pendingAudioRetry.namaKelas}) sudah tersimpan tanpa rekaman suara.`
                    );
                    setPendingAudioRetry(null);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer w-full sm:w-auto"
                >
                  Lewati &amp; Selesai
                </button>
              </div>
            </div>
          ) : successMsg ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-emerald-700 text-white flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h3 className="text-lg font-bold text-emerald-950">Laporan Berhasil Terkirim!</h3>
              <p className="text-sm text-emerald-900 leading-relaxed">{successMsg}</p>
              <div className="flex items-center justify-center pt-2">
                <button
                  type="button"
                  onClick={() => setSuccessMsg('')}
                  className="rounded-lg bg-emerald-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer w-full sm:w-auto"
                >
                  Kirim Murojaah Lagi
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
                {allowHafalanBaru && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Jenis Setoran dari Rumah
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { val: 'Murojaah', label: 'Murojaah (Mengulang)' },
                          { val: 'Hafalan Baru', label: 'Hafalan Baru dari Rumah' },
                        ] as const
                      ).map((opt) => {
                        const active = jenisKegiatan === opt.val;
                        return (
                          <button
                            key={opt.val}
                            type="button"
                            onClick={() => setJenisKegiatan(opt.val)}
                            className={`rounded-lg border px-3 py-2.5 text-xs font-bold transition-colors cursor-pointer ${
                              active
                                ? opt.val === 'Hafalan Baru'
                                  ? 'border-amber-600 bg-amber-50 text-amber-950'
                                  : 'border-emerald-700 bg-emerald-50 text-emerald-900'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {(assignedMasterIds.length > 0 || activeCatatan) && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-amber-950">
                        {isUsingStudentConfig && selectedSiswaObj
                          ? `Tugas ${jenisKegiatan} Khusus — ${selectedSiswaObj.nama}`
                          : `Materi ${jenisKegiatan} Kelas ${selectedKelasObj?.nama_kelas}`}
                      </span>
                      {assignedMasterIds.length > 0 && (
                        <span className="rounded-md bg-amber-200/70 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                          {effectiveMasters.length} surat / jilid dipilih guru
                        </span>
                      )}
                    </div>
                    {activeCatatan && (
                      <p className="text-xs text-amber-900 leading-relaxed">
                        {activeCatatan}
                      </p>
                    )}
                  </div>
                )}

                {hasQuranCategory && hasFashohatiCategory && (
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
                )}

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

              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 leading-relaxed break-words">
                  {error}
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-3 border-t border-slate-200">
                <div className="text-xs text-emerald-800 font-medium min-h-[1rem]">
                  {submitting && submitStatus ? submitStatus : ''}
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-6 py-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer shadow-sm"
                >
                  <Send className="w-4 h-4" />
                  {submitting
                    ? submitStatus || 'Mengirim Laporan...'
                    : jenisKegiatan === 'Hafalan Baru'
                    ? 'Kirim Laporan Hafalan Baru'
                    : 'Kirim Laporan Murojaah'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
