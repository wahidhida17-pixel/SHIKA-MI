import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Database,
  Target,
  BookCheck,
  Home,
  CheckSquare,
  BarChart3,
  FileSpreadsheet,
  History,
  Settings,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import type { AuthUser, NavTab } from '../types';
import { PWAInstallButton } from './PWAInstallButton';
import { AppLogo } from './AppLogo';

interface LayoutProps {
  user: AuthUser;
  namaInstansi: string;
  logoUrl?: string;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

interface NavItem {
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: Array<'ADMIN' | 'GURU' | 'SISWA'>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['ADMIN', 'GURU', 'SISWA'] },
  { id: 'kelas-guru', label: 'Pengaturan Kelas & Siswa', icon: Users, roles: ['ADMIN'] },
  { id: 'setoran', label: 'Setoran Sekolah', icon: BookCheck, roles: ['ADMIN', 'GURU'] },
  { id: 'rumah', label: 'Hafalan Rumah & Murojaah', icon: Home, roles: ['SISWA', 'GURU', 'ADMIN'] },
  { id: 'evaluasi', label: 'Evaluasi Guru', icon: CheckSquare, roles: ['GURU', 'ADMIN'] },
  { id: 'target', label: 'Target Hafalan', icon: Target, roles: ['ADMIN', 'GURU', 'SISWA'] },
  { id: 'monitoring', label: 'Monitoring & Grafik', icon: BarChart3, roles: ['ADMIN', 'GURU', 'SISWA'] },
  { id: 'laporan', label: 'Laporan PDF & Excel', icon: FileSpreadsheet, roles: ['ADMIN', 'GURU', 'SISWA'] },
  { id: 'master', label: 'Data Guru, Siswa & Master', icon: Database, roles: ['ADMIN'] },
  { id: 'users', label: 'Manajemen Pengguna', icon: Users, roles: ['ADMIN'] },
  { id: 'logs', label: 'Log Aktivitas', icon: History, roles: ['ADMIN'] },
  { id: 'pengaturan', label: 'Pengaturan Aplikasi', icon: Settings, roles: ['ADMIN'] },
];

const ROLE_LABELS: Record<'ADMIN' | 'GURU' | 'SISWA', string> = {
  ADMIN: 'Administrator',
  GURU: 'Guru Tahfidz',
  SISWA: 'Siswa',
};

export const Layout: React.FC<LayoutProps> = ({
  user,
  namaInstansi,
  logoUrl,
  activeTab,
  onSelectTab,
  onLogout,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const visibleNavItems = NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  const currentNav = visibleNavItems.find((item) => item.id === activeTab) || visibleNavItems[0];

  const SidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="px-5 py-5 border-b border-slate-200 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <AppLogo
            logoUrl={logoUrl}
            alt="Logo SIMAH MI Syuriyah Pebatan"
            className="w-10 h-10 rounded-lg object-contain bg-white p-0.5 border border-slate-200 shrink-0"
            fallbackClassName="w-10 h-10 rounded-lg bg-emerald-800 text-amber-300 flex items-center justify-center shrink-0"
            iconClassName="w-5 h-5"
          />
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 truncate">SIKHA MI</p>
            <p className="text-xs text-slate-500 truncate">{namaInstansi}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          aria-label="Tutup menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Navigasi utama">
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const active = item.id === activeTab;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                setMobileMenuOpen(false);
              }}
              style={active ? { backgroundColor: 'var(--primary)' } : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left cursor-pointer ${
                active
                  ? 'text-white shadow-xs'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-amber-300' : 'text-slate-500'}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 space-y-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900 truncate">{user.nama_lengkap}</p>
          <p className="text-xs text-slate-500 truncate">{ROLE_LABELS[user.role]}</p>
          <p className="text-[11px] text-slate-400 truncate">{user.email}</p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Keluar Akun</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen no-print">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full">
            {SidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 h-14 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2.5 text-sm min-w-0">
              <AppLogo
                logoUrl={logoUrl}
                alt="Logo SIMAH MI Syuriyah Pebatan"
                className="lg:hidden w-8 h-8 rounded-lg object-contain bg-white p-0.5 border border-slate-200 shrink-0"
                fallbackClassName="lg:hidden w-8 h-8 rounded-lg bg-emerald-800 text-amber-300 flex items-center justify-center shrink-0"
                iconClassName="w-4 h-4"
              />
              <span style={{ color: 'var(--primary)' }} className="font-semibold whitespace-nowrap shrink-0 hidden sm:inline">
                SIKHA MI
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-semibold text-slate-900 truncate">
                {currentNav?.label || 'Dashboard'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton />
            <span className="hidden md:inline text-xs text-slate-500 whitespace-nowrap">
              {ROLE_LABELS[user.role]}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
