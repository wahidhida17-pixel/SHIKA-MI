import { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { registerSW } from 'virtual:pwa-register';
import { auth } from './firebase';
import { formatAppError } from './lib/api';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  fetchPengaturanMap,
  fetchPublicAuthStatus,
  subscribeMurojaahNotifications,
  syncUserProfileOnAuth,
} from './lib/firestoreService';
import type { AuthStatus, AuthUser, MurojaahNotificationItem, NavTab } from './types';
import { AuthScreen } from './components/AuthScreen';
import { Layout } from './components/Layout';
import { DashboardView } from './components/DashboardView';
import { UsersView } from './components/UsersView';
import { MasterDataView } from './components/MasterDataView';
import { TargetHafalanView } from './components/TargetHafalanView';
import { SetoranSekolahView } from './components/SetoranSekolahView';
import { HafalanRumahView } from './components/HafalanRumahView';
import { EvaluasiGuruView } from './components/EvaluasiGuruView';
import { MonitoringView } from './components/MonitoringView';
import { LaporanView } from './components/LaporanView';
import { KelasGuruView } from './components/KelasGuruView';
import { LogsView, PengaturanView } from './components/AdminExtrasView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { MurojaahSiswaPortal } from './components/MurojaahSiswaPortal';
import { Bell, LogOut, ShieldAlert, X } from 'lucide-react';

const THEME_MAP: Record<string, { primary: string; hover: string }> = {
  emerald: { primary: '#047857', hover: '#065f46' },
  blue: { primary: '#1d4ed8', hover: '#1e40af' },
  teal: { primary: '#0d9488', hover: '#0f766e' },
  indigo: { primary: '#7c3aed', hover: '#6d28d9' },
  amber: { primary: '#b45309', hover: '#92400e' },
};

export default function App() {
  const initialSearchParams = new URLSearchParams(window.location.search);
  const [isStudentPortal, setIsStudentPortal] = useState(
    () => initialSearchParams.get('portal') === 'siswa'
  );
  const [portalKelasId, setPortalKelasId] = useState(
    () => initialSearchParams.get('kelas_id') || ''
  );
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [pengaturan, setPengaturan] = useState<Record<string, string>>({});
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [bootError, setBootError] = useState('');
  const [notifications, setNotifications] = useState<MurojaahNotificationItem[]>([]);
  const [readNotifIds, setReadNotifIds] = useState<Set<string>>(() => new Set());
  const [liveToast, setLiveToast] = useState<MurojaahNotificationItem | null>(null);

  useEffect(() => {
    if (import.meta.env.PROD) {
      registerSW({ immediate: true });
    } else if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then(async (regs) => {
          if (regs.length > 0) {
            await Promise.all(regs.map((r) => r.unregister()));
            if (typeof caches !== 'undefined') {
              const keys = await caches.keys();
              await Promise.all(keys.map((k) => caches.delete(k)));
            }
          }
        })
        .catch(() => {});
    }

    let cancelled = false;
    fetchPublicAuthStatus()
      .then((status) => {
        if (!cancelled) setAuthStatus(status);
      })
      .catch((err) => {
        if (!cancelled) {
          setBootError(formatAppError(err, 'Gagal terhubung ke Firebase Firestore.'));
        }
      });

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        if (!cancelled) {
          setUser(null);
          setPengaturan({});
          setAuthReady(true);
        }
        return;
      }

      try {
        let synced: AuthUser;
        try {
          synced = await syncUserProfileOnAuth(fbUser);
        } catch (firstErr) {
          const msg = firstErr instanceof Error ? firstErr.message.toLowerCase() : '';
          if (msg.includes('offline') || msg.includes('unavailable')) {
            await new Promise((r) => setTimeout(r, 1200));
            synced = await syncUserProfileOnAuth(fbUser);
          } else {
            throw firstErr;
          }
        }
        const cfg = await fetchPengaturanMap().catch(() => ({} as Record<string, string>));
        if (!cancelled) {
          setUser(synced);
          setPengaturan(cfg);
          setAuthStatus({
            namaInstansi: cfg.nama_instansi || 'MI Syuriyah Pebatan',
            tahunPelajaran: cfg.tahun_pelajaran_aktif || '2026/2027',
            semesterAktif: cfg.semester_aktif || 'Ganjil',
            logoUrl: cfg.logo_url || '',
            loginImageUrl: cfg.login_image_url || '',
          });
          setActiveTab('dashboard');
          setBootError('');
        }
      } catch (err) {
        if (!cancelled) {
          setBootError(formatAppError(err, 'Gagal memuat profil pengguna dari Firestore.'));
        }
      } finally {
        if (!cancelled) {
          setAuthReady(true);
        }
      }
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!user || !user.aktif || (user.role !== 'ADMIN' && user.role !== 'GURU')) {
      setNotifications([]);
      setReadNotifIds(new Set());
      setLiveToast(null);
      return;
    }

    const storageKey = `sikha_read_notifs_${user.uid}`;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          setReadNotifIds(new Set(parsed.map(String)));
        }
      }
    } catch {
      // ignore localStorage errors
    }

    const unsubNotif = subscribeMurojaahNotifications(user, (items, newArrivals) => {
      setNotifications(items);
      if (newArrivals.length > 0) {
        setLiveToast(newArrivals[0]);
      }
    });

    return () => {
      unsubNotif();
    };
  }, [user?.uid, user?.aktif, user?.role]);

  useEffect(() => {
    if (!liveToast) return;
    const timer = window.setTimeout(() => setLiveToast(null), 8500);
    return () => window.clearTimeout(timer);
  }, [liveToast]);

  const markNotificationsRead = (ids: string[]) => {
    if (!user || ids.length === 0) return;
    setReadNotifIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      try {
        localStorage.setItem(
          `sikha_read_notifs_${user.uid}`,
          JSON.stringify(Array.from(next).slice(-200))
        );
      } catch {
        // ignore localStorage quota errors
      }
      return next;
    });
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } finally {
      setUser(null);
      setActiveTab('dashboard');
      fetchPublicAuthStatus()
        .then(setAuthStatus)
        .catch(() => {});
    }
  };

  if (bootError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md w-full rounded-xl border border-red-200 bg-white p-6 text-center space-y-3">
          <h1 className="text-lg font-bold text-slate-900">Koneksi Firebase Bermasalah</h1>
          <p className="text-sm text-red-700">{bootError}</p>
          <div className="flex items-center justify-center gap-2 pt-2">
            {auth.currentUser && (
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Keluar Akun
              </button>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer"
            >
              Muat Ulang
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!authStatus || (!isStudentPortal && !authReady)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <p className="text-sm font-medium text-slate-600">Memuat SIKHA MI...</p>
      </div>
    );
  }

  if (isStudentPortal) {
    return (
      <>
        <MurojaahSiswaPortal
          authStatus={authStatus}
          initialKelasId={portalKelasId || undefined}
          onBackToLogin={() => {
            window.history.replaceState({}, '', window.location.pathname);
            setPortalKelasId('');
            setIsStudentPortal(false);
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (!user) {
    return (
      <>
        <AuthScreen
          authStatus={authStatus}
          onOpenStudentPortal={() => {
            window.history.replaceState({}, '', `${window.location.pathname}?portal=siswa`);
            setPortalKelasId('');
            setIsStudentPortal(true);
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (!user.aktif) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md w-full rounded-xl border border-amber-200 bg-white p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900">Menunggu Aktivasi Administrator</h1>
              <p className="text-xs text-slate-500">{user.email}</p>
            </div>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Akun Google Anda telah tercatat di sistem, tetapi belum diaktifkan atau belum ditautkan ke profil Guru Tahfidz / Siswa oleh Administrator Madrasah ({BOOTSTRAPPED_ADMIN_EMAIL}).
          </p>
          <p className="text-xs text-slate-500 leading-relaxed">
            Silakan hubungi Operator/Administrator Madrasah untuk mengaktifkan akun melalui menu <strong>Manajemen Pengguna</strong>, lalu muat ulang halaman ini.
          </p>
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cek Status Lagi
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar
            </button>
          </div>
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  const activeTheme = THEME_MAP[pengaturan.theme_preset || 'emerald'] || THEME_MAP.emerald;

  return (
    <div
      style={
        {
          '--primary': activeTheme.primary,
          '--primary-hover': activeTheme.hover,
        } as React.CSSProperties
      }
      className="min-h-screen bg-slate-50 text-slate-900"
    >
      <Layout
        user={user}
        namaInstansi={pengaturan.nama_instansi || authStatus.namaInstansi}
        logoUrl={pengaturan.logo_url || authStatus.logoUrl}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onLogout={handleLogout}
        notifications={notifications}
        readNotificationIds={readNotifIds}
        onMarkAllNotificationsRead={() =>
          markNotificationsRead(notifications.map((n) => n.id))
        }
        onSelectNotification={(item) => {
          markNotificationsRead([item.id]);
          setActiveTab('evaluasi');
        }}
      >
        {activeTab === 'dashboard' && (
          <DashboardView user={user} pengaturan={pengaturan} onNavigate={setActiveTab} />
        )}
        {activeTab === 'kelas-guru' && user.role === 'ADMIN' && (
          <KelasGuruView user={user} />
        )}
        {activeTab === 'users' && user.role === 'ADMIN' && <UsersView actor={user} />}
        {activeTab === 'master' && user.role === 'ADMIN' && <MasterDataView user={user} />}
        {activeTab === 'target' && <TargetHafalanView user={user} />}
        {activeTab === 'setoran' && (user.role === 'ADMIN' || user.role === 'GURU') && (
          <SetoranSekolahView user={user} />
        )}
        {activeTab === 'rumah' && (user.role === 'SISWA' || user.role === 'GURU' || user.role === 'ADMIN') && (
          <HafalanRumahView user={user} />
        )}
        {activeTab === 'evaluasi' && (user.role === 'GURU' || user.role === 'ADMIN') && (
          <EvaluasiGuruView user={user} />
        )}
        {activeTab === 'monitoring' && <MonitoringView user={user} />}
        {activeTab === 'laporan' && <LaporanView user={user} pengaturan={pengaturan} />}
        {activeTab === 'logs' && user.role === 'ADMIN' && <LogsView />}
        {activeTab === 'pengaturan' && user.role === 'ADMIN' && (
          <PengaturanView
            user={user}
            onUpdatePengaturan={(newSet) => {
              setPengaturan((prev) => ({ ...prev, ...newSet }));
              setAuthStatus((prev) =>
                prev
                  ? {
                      ...prev,
                      namaInstansi: newSet.nama_instansi || prev.namaInstansi,
                      tahunPelajaran: newSet.tahun_pelajaran_aktif || prev.tahunPelajaran,
                      semesterAktif: newSet.semester_aktif || prev.semesterAktif,
                      logoUrl: newSet.logo_url ?? prev.logoUrl,
                      loginImageUrl: newSet.login_image_url ?? prev.loginImageUrl,
                    }
                  : prev
              );
            }}
          />
        )}
      </Layout>

      {liveToast && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm w-[calc(100vw-2rem)] rounded-xl border border-emerald-200 bg-white p-4 shadow-xl flex items-start gap-3 no-print">
          <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <Bell className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-emerald-950">
              Kiriman {liveToast.jenis_kegiatan} Baru
            </p>
            <p className="text-xs text-slate-700 mt-0.5">
              <strong>{liveToast.nama_siswa}</strong> (Kelas {liveToast.nama_kelas}) mengirim{' '}
              {liveToast.judul_hafalan}
              {liveToast.has_audio ? ' + rekaman suara' : ''}.
            </p>
            <div className="flex items-center gap-2 mt-2">
              <button
                type="button"
                onClick={() => {
                  markNotificationsRead([liveToast.id]);
                  setLiveToast(null);
                  setActiveTab('evaluasi');
                }}
                className="rounded-lg bg-emerald-700 px-3 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800 cursor-pointer"
              >
                Periksa Sekarang
              </button>
              <button
                type="button"
                onClick={() => {
                  markNotificationsRead([liveToast.id]);
                  setLiveToast(null);
                }}
                className="text-[11px] font-medium text-slate-500 hover:text-slate-700 cursor-pointer"
              >
                Tandai dibaca
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLiveToast(null)}
            aria-label="Tutup notifikasi"
            className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
