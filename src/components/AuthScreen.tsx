import React, { useState } from 'react';
import { BookOpen, ShieldCheck, Sparkles, CheckCircle2, QrCode } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import type { AuthStatus } from '../types';
import { PWAInstallButton } from './PWAInstallButton';
import { AppLogo } from './AppLogo';

interface AuthScreenProps {
  authStatus: AuthStatus;
  onOpenStudentPortal?: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ authStatus, onOpenStudentPortal }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [heroError, setHeroError] = useState(false);

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk dengan Google.';
      if (msg.includes('popup-closed-by-user')) {
        setError('Jendela login Google ditutup sebelum selesai. Silakan coba lagi.');
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col lg:flex-row">
      {/* Left Architectural Brand & Showcase Panel */}
      <div className="lg:w-1/2 bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-950 text-white relative overflow-hidden flex flex-col justify-between p-8 sm:p-12 lg:p-16">
        {/* Decorative background blur blobs */}
        <div className="absolute -top-32 -left-32 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <AppLogo
              logoUrl={authStatus.logoUrl}
              alt="Logo Aplikasi SIMAH MI Syuriyah Pebatan"
              className="w-14 h-14 rounded-2xl object-contain bg-white p-0.5 border border-amber-400/40 shadow-lg shrink-0"
              fallbackClassName="w-14 h-14 rounded-2xl bg-emerald-800/80 border border-amber-400/40 flex items-center justify-center shadow-lg shrink-0"
              iconClassName="w-6 h-6 text-amber-300"
            />
            <div>
              <p className="text-lg font-extrabold tracking-tight text-white flex items-center gap-2">
                <span>SIKHA MI</span>
                <span className="text-[10px] font-semibold bg-amber-400/20 text-amber-300 px-2 py-0.5 rounded-full border border-amber-400/35">
                  PRO
                </span>
              </p>
              <p className="text-xs text-emerald-200/90">{authStatus.namaInstansi}</p>
            </div>
          </div>
          <PWAInstallButton />
        </div>

        <div className="relative z-10 my-10 lg:my-6 space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/30 text-amber-300 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Sistem Informasi Kontrol Hafalan Madrasah</span>
          </div>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-white leading-tight [text-wrap:balance]">
            Platform Kontrol Tahfidz &amp; Murojaah Modern
          </h1>
          <p className="text-sm sm:text-base text-emerald-100/90 max-w-lg leading-relaxed">
            Kelola setoran hafalan sekolah, pantau murojaah harian di rumah, kirim rekap otomatis ke wali santri, dan evaluasi capaian dengan mudah &amp; transparan.
          </p>

          <div className="mt-6 rounded-2xl overflow-hidden border border-emerald-600/40 bg-emerald-950/60 shadow-2xl aspect-[16/10] max-w-lg relative group">
            {!heroError && (authStatus.loginImageUrl || '/assets/aistudio/WhatsApp_Image_2026-05-09_at_7.46.48_AM_bd971787.jpeg') ? (
              <img
                src={authStatus.loginImageUrl || '/assets/aistudio/WhatsApp_Image_2026-05-09_at_7.46.48_AM_bd971787.jpeg'}
                alt="Lingkungan Madrasah"
                referrerPolicy="no-referrer"
                onError={() => setHeroError(true)}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-emerald-800 to-emerald-950">
                <BookOpen className="w-10 h-10 text-amber-300 mb-2" />
                <p className="text-sm font-medium text-emerald-100">{authStatus.namaInstansi}</p>
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/80 via-slate-950/30 to-transparent p-4 flex items-center justify-between text-xs text-white">
              <span className="font-medium flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                Lingkungan Belajar &amp; Tahfidz Madrasah
              </span>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-3 text-xs text-emerald-200/80 pt-4 border-t border-emerald-800/60">
          <span className="font-medium">Tahun Pelajaran {authStatus.tahunPelajaran}</span>
          <span aria-hidden="true">·</span>
          <span>Semester {authStatus.semesterAktif}</span>
          <span aria-hidden="true">·</span>
          <span className="text-amber-300 font-semibold">Cloud Realtime Sync</span>
        </div>
      </div>

      {/* Right Google Authentication Panel */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-12 lg:p-16 bg-white dark:bg-slate-900">
        <div className="w-full max-w-md space-y-8">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800 mb-4">
              <ShieldCheck className="w-4 h-4 text-amber-600" />
              <span>Autentikasi Aman &amp; Terpusat</span>
            </div>
            <h2 className="text-3xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
              Selamat Datang
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Masuk menggunakan akun Google resmi madrasah Anda untuk mengakses portal Administrator, Guru Tahfidz, atau Siswa.
            </p>
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 dark:bg-red-950/40 px-4 py-3.5 text-sm text-red-700 dark:text-red-300 shadow-xs" role="alert">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="w-full flex items-center justify-center gap-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-5 py-4 text-sm font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700/80 hover:border-emerald-600 disabled:opacity-60 transition-all shadow-sm hover:shadow-md cursor-pointer"
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            <span>{loading ? 'Menghubungkan ke Google...' : 'Masuk dengan Akun Google'}</span>
          </button>

          {onOpenStudentPortal && (
            <button
              type="button"
              onClick={onOpenStudentPortal}
              className="w-full flex items-center justify-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-5 py-3.5 text-sm font-bold text-emerald-900 hover:bg-emerald-100 hover:border-emerald-400 transition-all cursor-pointer"
            >
              <QrCode className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>Portal Murojaah Siswa (Tanpa Login Email)</span>
            </button>
          )}

          <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-5 space-y-2 text-xs text-emerald-950 dark:text-emerald-200 leading-relaxed shadow-xs">
            <p className="font-extrabold text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              <span>Fitur Unggulan SIKHA MI:</span>
            </p>
            <p className="text-slate-700 dark:text-slate-300">
              Pencatatan setoran hafalan Al-Qur'an &amp; Fashohati, kontrol murojaah harian dengan rekaman suara, buku penghubung digital dengan cetak PDF, serta sinkronisasi kelas yang akurat.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
