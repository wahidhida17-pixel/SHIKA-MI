import React, { useState } from 'react';
import { BookOpen, ShieldCheck, Sparkles, CheckCircle2, Mail, Lock, User, Eye, EyeOff } from 'lucide-react';
import { sbSignInWithPassword, sbSignUp } from '../lib/supabase';
import type { AuthStatus } from '../types';
import { PWAInstallButton } from './PWAInstallButton';
import { AppLogo } from './AppLogo';

interface AuthScreenProps {
  authStatus: AuthStatus;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ authStatus }) => {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [heroError, setHeroError] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Masukkan alamat email yang valid.');
      return;
    }
    if (password.length < 6) {
      setError('Kata sandi minimal 6 karakter.');
      return;
    }
    if (mode === 'signup' && fullName.trim().length < 2) {
      setError('Masukkan nama lengkap Anda.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        await sbSignInWithPassword(cleanEmail, password);
      } else {
        const res = await sbSignUp(cleanEmail, password, fullName.trim());
        if (res.needsEmailConfirmation) {
          setNotice(
            'Pendaftaran berhasil! Silakan cek kotak masuk email Anda untuk konfirmasi sebelum masuk (atau matikan opsi "Confirm email" di Supabase Auth).'
          );
          setMode('login');
          setPassword('');
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal melakukan autentikasi.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col lg:flex-row">
      {/* Left Architectural Brand & Showcase Panel */}
      <div className="lg:w-1/2 bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-950 text-white relative overflow-hidden flex flex-col justify-between p-8 sm:p-12 lg:p-16">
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
          <span className="text-amber-300 font-semibold">Supabase Cloud Database</span>
        </div>
      </div>

      {/* Right Authentication Panel */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-12 lg:p-16 bg-white dark:bg-slate-900">
        <div className="w-full max-w-md space-y-6">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800 mb-4">
              <ShieldCheck className="w-4 h-4 text-amber-600" />
              <span>Autentikasi Supabase Aman</span>
            </div>
            <h2 className="text-3xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
              {mode === 'login' ? 'Selamat Datang' : 'Daftar Akun Baru'}
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {mode === 'login'
                ? 'Masuk dengan email dan kata sandi untuk mengakses portal Administrator, Guru Tahfidz, atau Siswa.'
                : 'Buat akun baru menggunakan email yang telah didaftarkan oleh Administrator Madrasah.'}
            </p>
          </div>

          <div className="grid grid-cols-2 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setNotice('');
              }}
              className={`rounded-lg py-2 text-xs font-bold transition-all cursor-pointer ${
                mode === 'login'
                  ? 'bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError('');
                setNotice('');
              }}
              className={`rounded-lg py-2 text-xs font-bold transition-all cursor-pointer ${
                mode === 'signup'
                  ? 'bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              Daftar Akun
            </button>
          </div>

          {error && (
            <div
              className="rounded-xl border border-red-200 bg-red-50 dark:bg-red-950/40 px-4 py-3.5 text-xs text-red-700 dark:text-red-300 shadow-xs whitespace-pre-wrap break-all font-mono leading-relaxed max-h-56 overflow-y-auto"
              role="alert"
            >
              {error}
            </div>
          )}

          {notice && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3.5 text-sm text-emerald-800 dark:text-emerald-300 shadow-xs" role="status">
              {notice}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300" htmlFor="auth-name">
                  Nama Lengkap
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Contoh: Ustadz Muhammad Yusuf"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 pl-10 pr-4 py-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300" htmlFor="auth-email">
                Alamat Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@email.com"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 pl-10 pr-4 py-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300" htmlFor="auth-password">
                Kata Sandi
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 pl-10 pr-11 py-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 px-5 py-3.5 text-sm font-bold text-white shadow-sm hover:shadow-md transition-all cursor-pointer"
            >
              {loading
                ? mode === 'login'
                  ? 'Memeriksa Akun...'
                  : 'Mendaftarkan Akun...'
                : mode === 'login'
                ? 'Masuk ke Dashboard'
                : 'Daftar Sekarang'}
            </button>
          </form>

          <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-5 space-y-2 text-xs text-emerald-950 dark:text-emerald-200 leading-relaxed shadow-xs">
            <p className="font-extrabold text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              <span>Fitur Unggulan SIKHA MI:</span>
            </p>
            <p className="text-slate-700 dark:text-slate-300">
              Pencatatan setoran hafalan Al-Qur'an &amp; Fashohati, kontrol murojaah harian dengan rekaman suara, buku penghubung digital dengan cetak PDF/Word, serta sinkronisasi kelas yang akurat.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
