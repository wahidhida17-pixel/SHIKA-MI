import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, ListChecks, Search, SlidersHorizontal, User } from 'lucide-react';
import { formatAppError } from '../lib/api';
import {
  fetchKelasList,
  fetchMasterHafalanList,
  fetchSiswaList,
} from '../lib/firestoreService';
import type { AuthUser, KelasItem, MasterHafalanItem, SiswaItem } from '../types';
import { MurojaahSiswaConfigModal } from './MurojaahSiswaConfigModal';

interface MurojaahSiswaConfigCardProps {
  user: AuthUser;
  refreshKey?: number;
  onConfigChanged?: () => void;
}

type StatusFilter = 'ALL' | 'CUSTOM' | 'DEFAULT';

export const MurojaahSiswaConfigCard: React.FC<MurojaahSiswaConfigCardProps> = ({
  user,
  refreshKey = 0,
  onConfigChanged,
}) => {
  const [expanded, setExpanded] = useState(true);
  const [siswas, setSiswas] = useState<SiswaItem[]>([]);
  const [kelases, setKelases] = useState<KelasItem[]>([]);
  const [masters, setMasters] = useState<MasterHafalanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [selectedKelasId, setSelectedKelasId] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [search, setSearch] = useState('');
  const [editingSiswa, setEditingSiswa] = useState<SiswaItem | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    Promise.all([
      fetchSiswaList(user),
      fetchKelasList(user),
      fetchMasterHafalanList(),
    ])
      .then(([sRows, kRows, mRows]) => {
        if (cancelled) return;
        setSiswas(sRows.filter((s) => s.aktif !== false));
        setKelases(kRows);
        setMasters(mRows.filter((m) => m.aktif !== false));
      })
      .catch((err) => {
        if (!cancelled) {
          setError(formatAppError(err, 'Gagal memuat daftar siswa untuk pengaturan murojaah.'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user.uid, user.role, user.guru_id, user.siswa_id, refreshKey]);

  const masterTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    masters.forEach((m) => map.set(m.id, m.judul));
    return map;
  }, [masters]);

  const kelasMap = useMemo(() => {
    const map = new Map<string, KelasItem>();
    kelases.forEach((k) => map.set(k.id, k));
    return map;
  }, [kelases]);

  const filteredSiswas = useMemo(() => {
    const q = search.trim().toLowerCase();
    return siswas.filter((s) => {
      if (selectedKelasId !== 'ALL' && s.kelas_id !== selectedKelasId) return false;
      const customCount = s.murojaah_master_ids?.length || 0;
      if (statusFilter === 'CUSTOM' && customCount === 0) return false;
      if (statusFilter === 'DEFAULT' && customCount > 0) return false;
      if (!q) return true;
      return (
        s.nama.toLowerCase().includes(q) ||
        (s.nis || '').toLowerCase().includes(q) ||
        (s.nama_kelas || '').toLowerCase().includes(q)
      );
    });
  }, [siswas, selectedKelasId, statusFilter, search]);

  const customTotal = useMemo(
    () => siswas.filter((s) => (s.murojaah_master_ids?.length || 0) > 0).length,
    [siswas]
  );

  // Read-only view for logged-in SISWA account
  if (user.role === 'SISWA') {
    const mySiswa = siswas.find((s) => s.id === user.siswa_id) || siswas[0];
    const myKelas = mySiswa?.kelas_id ? kelasMap.get(mySiswa.kelas_id) : undefined;
    const myIds = mySiswa?.murojaah_master_ids || [];
    const effectiveIds = myIds.length > 0 ? myIds : myKelas?.murojaah_master_ids || [];
    const effectiveNote =
      myIds.length > 0
        ? mySiswa?.murojaah_catatan || myKelas?.murojaah_catatan || ''
        : myKelas?.murojaah_catatan || mySiswa?.murojaah_catatan || '';

    if (loading || (effectiveIds.length === 0 && !effectiveNote)) return null;

    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <ListChecks className="w-4 h-4 text-amber-800" />
          <p className="text-sm font-bold text-amber-950">
            {myIds.length > 0
              ? 'Daftar Surat Murojaah Khusus Anda'
              : `Daftar Surat Murojaah Kelas ${mySiswa?.nama_kelas || ''}`}
          </p>
          {effectiveIds.length > 0 && (
            <span className="rounded-md bg-amber-200/80 px-2 py-0.5 text-[11px] font-bold text-amber-950">
              {effectiveIds.length} materi
            </span>
          )}
        </div>
        {effectiveNote && (
          <p className="text-xs text-amber-900 leading-relaxed">{effectiveNote}</p>
        )}
        {effectiveIds.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {effectiveIds.map((id) => (
              <span
                key={id}
                className="rounded-md border border-amber-300/70 bg-white px-2.5 py-0.5 text-xs font-medium text-amber-950"
              >
                {masterTitleMap.get(id) || id}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full px-5 py-4 flex items-center justify-between gap-4 hover:bg-slate-50/80 transition-colors cursor-pointer text-left"
      >
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0">
            <SlidersHorizontal className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Pengaturan Surat Murojaah per Siswa
              </h3>
              <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                {customTotal} siswa diatur khusus
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Tentukan surat atau jilid yang wajib dimurojaah masing-masing siswa. Pengaturan khusus siswa akan memprioritaskan pengaturan kelas pada Link Murojaah QR.
            </p>
          </div>
        </div>
        <div className="shrink-0 text-slate-400">
          {expanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
        </div>
      </button>

      {expanded && (
        <div className="border-t border-slate-100 p-4 sm:p-5 space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              {error}
            </div>
          )}
          {notice && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
              {notice}
            </div>
          )}

          {/* Filters */}
          <div className="flex flex-col md:flex-row md:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama siswa atau NIS..."
                className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-2 text-xs focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <select
              value={selectedKelasId}
              onChange={(e) => setSelectedKelasId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
            >
              <option value="ALL">Semua Kelas ({kelases.length})</option>
              {kelases.map((k) => (
                <option key={k.id} value={k.id}>
                  Kelas {k.nama_kelas}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start md:self-auto">
              {(
                [
                  { id: 'ALL', label: 'Semua' },
                  { id: 'CUSTOM', label: 'Khusus Siswa' },
                  { id: 'DEFAULT', label: 'Ikuti Kelas' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Student List */}
          {loading ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Memuat daftar siswa...
            </div>
          ) : filteredSiswas.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
              Tidak ada siswa yang sesuai filter.
            </div>
          ) : (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                {filteredSiswas.map((s) => {
                  const customIds = s.murojaah_master_ids || [];
                  const kObj = s.kelas_id ? kelasMap.get(s.kelas_id) : undefined;
                  const classIds = kObj?.murojaah_master_ids || [];
                  const previewTitles = customIds
                    .slice(0, 3)
                    .map((id) => masterTitleMap.get(id) || id);
                  const remain = Math.max(0, customIds.length - previewTitles.length);

                  return (
                    <div
                      key={s.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-slate-50/70"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="text-sm font-semibold text-slate-900 truncate">
                            {s.nama}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                            Kls {s.nama_kelas || '-'}
                          </span>
                          {s.nis && (
                            <span className="text-[11px] font-mono text-slate-400">
                              NIS {s.nis}
                            </span>
                          )}
                          {(s.izinkan_hafalan_baru !== null && s.izinkan_hafalan_baru !== undefined) && (
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold border ${
                                s.izinkan_hafalan_baru
                                  ? 'bg-amber-50 text-amber-900 border-amber-300'
                                  : 'bg-slate-100 text-slate-600 border-slate-200'
                              }`}
                            >
                              {s.izinkan_hafalan_baru ? 'Hafalan Baru: Diizinkan' : 'Hafalan Baru: Off'}
                            </span>
                          )}
                        </div>

                        {customIds.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-1.5 pl-5">
                            <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                              Khusus: {customIds.length} materi
                            </span>
                            {previewTitles.map((title) => (
                              <span
                                key={title}
                                className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-700"
                              >
                                {title}
                              </span>
                            ))}
                            {remain > 0 && (
                              <span className="text-[10px] font-medium text-slate-500">
                                +{remain} lainnya
                              </span>
                            )}
                          </div>
                        ) : (
                          <p className="text-[11px] text-slate-500 pl-5">
                            {classIds.length > 0
                              ? `Mengikuti pengaturan Kelas ${s.nama_kelas || '-'} (${classIds.length} materi)`
                              : 'Belum dibatasi — semua surat & jilid tersedia'}
                          </p>
                        )}
                        {s.murojaah_catatan && (
                          <p className="text-[11px] text-amber-800 pl-5 italic truncate">
                            Catatan: {s.murojaah_catatan}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setEditingSiswa(s)}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                          customIds.length > 0
                            ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                            : 'border border-emerald-700 bg-white text-emerald-800 hover:bg-emerald-50'
                        }`}
                      >
                        <ListChecks className="w-3.5 h-3.5" />
                        Atur Surat
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {editingSiswa && (
        <MurojaahSiswaConfigModal
          siswa={editingSiswa}
          kelasObj={editingSiswa.kelas_id ? kelasMap.get(editingSiswa.kelas_id) : undefined}
          user={user}
          masters={masters}
          onClose={() => setEditingSiswa(null)}
          onSaved={(updated) => {
            setSiswas((prev) =>
              prev.map((row) =>
                row.id === updated.siswaId
                  ? {
                      ...row,
                      murojaah_master_ids: updated.murojaah_master_ids,
                      murojaah_catatan: updated.murojaah_catatan,
                      izinkan_hafalan_baru: updated.izinkan_hafalan_baru,
                      hafalan_baru_master_ids: updated.hafalan_baru_master_ids,
                    }
                  : row
              )
            );
            const baruText =
              updated.izinkan_hafalan_baru === null
                ? 'Hafalan Baru ikut kelas'
                : updated.izinkan_hafalan_baru
                ? 'Hafalan Baru aktif'
                : 'Hafalan Baru off';
            setNotice(
              `Pengaturan ${editingSiswa.nama} disimpan (Murojaah: ${
                updated.murojaah_master_ids.length > 0
                  ? `${updated.murojaah_master_ids.length} materi`
                  : 'ikut kelas'
              }, ${baruText}).`
            );
            onConfigChanged?.();
          }}
        />
      )}
    </div>
  );
};
