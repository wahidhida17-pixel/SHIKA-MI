import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Check, ListChecks, Save, Search, Sparkles, X } from 'lucide-react';
import { formatAppError } from '../lib/api';
import {
  fetchMasterHafalanList,
  formatMasterOptionLabel,
  saveKelasMurojaahConfig,
} from '../lib/firestoreService';
import type { AuthUser, HafalanCategory, KelasItem, MasterHafalanItem } from '../types';
import { useHistoryOverlay } from '../hooks/useHistoryOverlay';

interface MurojaahMateriConfigModalProps {
  kelas: KelasItem;
  user: AuthUser;
  masters?: MasterHafalanItem[];
  onClose: () => void;
  onSaved: (updated: {
    kelasId: string;
    murojaah_master_ids: string[];
    murojaah_catatan: string;
    izinkan_hafalan_baru: boolean;
    hafalan_baru_master_ids: string[];
  }) => void;
}

type FilterTab = 'ALL' | HafalanCategory;
type ConfigSection = 'murojaah' | 'hafalan_baru';

export const MurojaahMateriConfigModal: React.FC<MurojaahMateriConfigModalProps> = ({
  kelas,
  user,
  masters: externalMasters,
  onClose,
  onSaved,
}) => {
  const [masters, setMasters] = useState<MasterHafalanItem[]>(externalMasters || []);
  useHistoryOverlay(true, onClose, 'murojaah-materi-config-modal');
  const [loading, setLoading] = useState(!externalMasters || externalMasters.length === 0);
  const [configSection, setConfigSection] = useState<ConfigSection>('murojaah');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(kelas.murojaah_master_ids || [])
  );
  const [allowHafalanBaru, setAllowHafalanBaru] = useState<boolean>(
    Boolean(kelas.izinkan_hafalan_baru)
  );
  const [selectedBaruIds, setSelectedBaruIds] = useState<Set<string>>(
    () => new Set(kelas.hafalan_baru_master_ids || [])
  );
  const [catatan, setCatatan] = useState(kelas.murojaah_catatan || '');
  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<FilterTab>('ALL');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setSelectedIds(new Set(kelas.murojaah_master_ids || []));
    setAllowHafalanBaru(Boolean(kelas.izinkan_hafalan_baru));
    setSelectedBaruIds(new Set(kelas.hafalan_baru_master_ids || []));
    setCatatan(kelas.murojaah_catatan || '');
  }, [
    kelas.id,
    kelas.murojaah_master_ids,
    kelas.murojaah_catatan,
    kelas.izinkan_hafalan_baru,
    kelas.hafalan_baru_master_ids,
  ]);

  useEffect(() => {
    if (externalMasters && externalMasters.length > 0) {
      setMasters(externalMasters);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetchMasterHafalanList()
      .then((rows) => {
        if (!cancelled) setMasters(rows.filter((m) => m.aktif !== false));
      })
      .catch((err) => {
        if (!cancelled) setError(formatAppError(err, 'Gagal memuat daftar surat & jilid.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [externalMasters]);

  const filteredMasters = useMemo(() => {
    const q = search.trim().toLowerCase();
    return masters.filter((m) => {
      if (filterTab !== 'ALL' && m.kategori !== filterTab) return false;
      if (!q) return true;
      return (
        m.judul.toLowerCase().includes(q) ||
        m.keterangan.toLowerCase().includes(q) ||
        formatMasterOptionLabel(m).toLowerCase().includes(q)
      );
    });
  }, [masters, filterTab, search]);

  const activeSet = configSection === 'murojaah' ? selectedIds : selectedBaruIds;
  const setActiveSet = configSection === 'murojaah' ? setSelectedIds : setSelectedBaruIds;

  const toggleItem = (id: string) => {
    setActiveSet((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    setActiveSet((prev) => {
      const next = new Set(prev);
      filteredMasters.forEach((m) => next.add(m.id));
      return next;
    });
  };

  const handleSelectByGrade = () => {
    const gradeStr = String(kelas.tingkat);
    const matching = masters.filter((m) => {
      const t = (m.tingkat_kelas || '').trim();
      return t === gradeStr || t.split(/[,\s-]+/).includes(gradeStr);
    });
    if (matching.length === 0) return;
    setActiveSet(new Set(matching.map((m) => m.id)));
  };

  const handleClearAll = () => {
    setActiveSet(new Set());
  };

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      const orderedIds = masters
        .filter((m) => selectedIds.has(m.id))
        .map((m) => m.id);
      const orderedBaruIds = masters
        .filter((m) => selectedBaruIds.has(m.id))
        .map((m) => m.id);
      const result = await saveKelasMurojaahConfig(
        kelas.id,
        kelas.nama_kelas,
        {
          masterIds: orderedIds,
          catatan,
          izinkanHafalanBaru: allowHafalanBaru,
          hafalanBaruMasterIds: orderedBaruIds,
        },
        user
      );
      onSaved({
        kelasId: kelas.id,
        murojaah_master_ids: result.murojaah_master_ids,
        murojaah_catatan: result.murojaah_catatan,
        izinkan_hafalan_baru: result.izinkan_hafalan_baru,
        hafalan_baru_master_ids: result.hafalan_baru_master_ids,
      });
      onClose();
    } catch (err) {
      setError(formatAppError(err, 'Gagal menyimpan pengaturan surat murojaah.'));
    } finally {
      setSaving(false);
    }
  };

  const selectedList = useMemo(
    () => masters.filter((m) => activeSet.has(m.id)),
    [masters, activeSet]
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="bg-emerald-900 text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-800 text-amber-300 flex items-center justify-center shrink-0">
              <ListChecks className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold truncate">
                Atur Pilihan Surat Murojaah — Kelas {kelas.nama_kelas}
              </h3>
              <p className="text-[11px] text-emerald-200 truncate">
                Tentukan surat / jilid apa saja yang muncul saat siswa membuka link murojaah kelas ini.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-emerald-800/80 text-white flex items-center justify-center hover:bg-emerald-700 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 whitespace-pre-wrap">
              {error}
            </div>
          )}

          {/* Section Switcher: Murojaah vs Hafalan Baru dari Rumah */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => setConfigSection('murojaah')}
              className={`rounded-lg px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                configSection === 'murojaah'
                  ? 'bg-emerald-800 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Surat Murojaah ({selectedIds.size > 0 ? selectedIds.size : 'Semua'})
            </button>
            <button
              type="button"
              onClick={() => setConfigSection('hafalan_baru')}
              className={`rounded-lg px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                configSection === 'hafalan_baru'
                  ? 'bg-emerald-800 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Hafalan Baru ({allowHafalanBaru ? (selectedBaruIds.size > 0 ? selectedBaruIds.size : 'Aktif') : 'Off'})
            </button>
          </div>

          {/* Toggle Hafalan Baru dari Rumah */}
          <label className="flex items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-3 cursor-pointer">
            <div className="min-w-0">
              <p className="text-xs font-bold text-amber-950">
                Izinkan Laporan Hafalan Baru dari Rumah pada Link Kelas Ini
              </p>
              <p className="text-[11px] text-amber-900/90 mt-0.5 leading-relaxed">
                Jika diaktifkan, siswa dapat memilih jenis laporan <strong>Murojaah</strong> atau <strong>Hafalan Baru</strong> saat membuka link/QR kelas ini.
              </p>
            </div>
            <input
              type="checkbox"
              checked={allowHafalanBaru}
              onChange={(e) => setAllowHafalanBaru(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-emerald-700 shrink-0 cursor-pointer"
            />
          </label>

          {/* Info box */}
          {configSection === 'murojaah' ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900 leading-relaxed">
              {selectedIds.size === 0 ? (
                <span>
                  Saat ini <strong>surat Murojaah tidak dibatasi</strong> — semua surat Juz 30 &amp; Jilid Fashohati akan muncul di link siswa. Centang surat tertentu di bawah jika ingin membatasi tugas murojaah.
                </span>
              ) : (
                <span>
                  <strong>{selectedIds.size} materi Murojaah dipilih</strong> untuk link Kelas {kelas.nama_kelas}. Perubahan otomatis berlaku pada QR &amp; link kelas tanpa perlu membagikan ulang tautan baru.
                </span>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900 leading-relaxed">
              {!allowHafalanBaru ? (
                <span>
                  Laporan <strong>Hafalan Baru dari Rumah</strong> sedang <strong>nonaktif</strong> untuk Kelas {kelas.nama_kelas}. Centang kotak di atas untuk mengaktifkannya di link siswa.
                </span>
              ) : selectedBaruIds.size === 0 ? (
                <span>
                  Laporan <strong>Hafalan Baru aktif</strong> tanpa pembatasan surat — siswa dapat memilih semua surat Juz 30 &amp; Jilid Fashohati. Centang surat tertentu di bawah jika ingin membatasi.
                </span>
              ) : (
                <span>
                  <strong>{selectedBaruIds.size} materi Hafalan Baru dipilih</strong> untuk link Kelas {kelas.nama_kelas}.
                </span>
              )}
            </div>
          )}

          {/* Search & Filter Tabs */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama surat atau jilid..."
                className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-1.5 text-xs focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  { id: 'ALL', label: 'Semua' },
                  { id: "Hafalan Al-Qur'an", label: 'Juz 30' },
                  { id: 'Fashohati / Jilid Dasar', label: 'Fashohati' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                    filterTab === tab.id
                      ? 'bg-emerald-800 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Quick Selection Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSelectByGrade}
              className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
            >
              Pilih Materi Tingkat Kelas {kelas.tingkat}
            </button>
            <button
              type="button"
              onClick={handleSelectAllFiltered}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Pilih Semua yang Tampil
            </button>
            <button
              type="button"
              onClick={handleClearAll}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Reset (Tampilkan Semua)
            </button>
          </div>

          {/* Checklist Grid */}
          {loading ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Memuat daftar surat dan jilid...
            </div>
          ) : filteredMasters.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
              Tidak ada materi yang sesuai pencarian.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1">
              {filteredMasters.map((m) => {
                const checked = activeSet.has(m.id);
                const isQuran = m.kategori === "Hafalan Al-Qur'an";
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggleItem(m.id)}
                    className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition-all cursor-pointer ${
                      checked
                        ? 'border-emerald-600 bg-emerald-50 ring-1 ring-emerald-500/20'
                        : 'border-slate-200 bg-white hover:border-emerald-300 hover:bg-slate-50'
                    }`}
                  >
                    <div
                      className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                        checked
                          ? 'bg-emerald-700 border-emerald-700 text-white'
                          : 'bg-white border-slate-300'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3 stroke-[3]" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {isQuran ? (
                          <BookOpen className="w-3 h-3 text-emerald-700 shrink-0" />
                        ) : (
                          <Sparkles className="w-3 h-3 text-amber-600 shrink-0" />
                        )}
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {formatMasterOptionLabel(m)}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        {isQuran ? 'Surat Juz 30' : 'Fashohati / Jilid'}
                        {m.tingkat_kelas ? ` · Tingkat Kls ${m.tingkat_kelas}` : ''}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Selected preview chips */}
          {selectedList.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-700">
                Ringkasan Surat {configSection === 'murojaah' ? 'Murojaah' : 'Hafalan Baru'} ({selectedList.length}):
              </p>
              <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
                {selectedList.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggleItem(m.id)}
                    title="Klik untuk menghapus dari pilihan"
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-100/80 border border-emerald-200 px-2 py-0.5 text-[11px] font-medium text-emerald-900 hover:bg-red-50 hover:border-red-200 hover:text-red-700 cursor-pointer"
                  >
                    <span>{m.judul}</span>
                    <X className="w-3 h-3" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Optional teacher note */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Instruksi / Pesan Singkat untuk Siswa (Opsional)
            </label>
            <textarea
              rows={2}
              maxLength={300}
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="mis. Murojaah 3x bersama orang tua dan kirim rekaman suara sebelum pukul 20.00."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-emerald-700 focus:outline-none"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 shrink-0">
          <span className="text-xs font-medium text-slate-600">
            Murojaah: {selectedIds.size > 0 ? `${selectedIds.size} materi` : 'Semua'} · Hafalan Baru:{' '}
            {allowHafalanBaru
              ? selectedBaruIds.size > 0
                ? `${selectedBaruIds.size} materi`
                : 'Aktif (Semua)'
              : 'Nonaktif'}
          </span>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-60"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer disabled:opacity-60 shadow-sm"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan Link'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
