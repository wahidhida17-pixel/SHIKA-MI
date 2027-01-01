import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  FileAudio,
  FolderArchive,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import type { LaporanRumahItem } from '../types';
import {
  downloadClassAudioZip,
  formatBytes,
  groupAudioReportsByClass,
  hasLaporanAudio,
  sanitizeZipSegment,
  type AudioClassGroup,
  type AudioZipProgress,
} from '../lib/audioZipUtils';
import { formatAppError } from '../lib/api';

type PeriodFilter = 'ALL' | 'TODAY' | 'WEEK' | 'MONTH';
type JenisFilter = 'ALL' | 'Murojaah' | 'Hafalan Baru';

interface DownloadAudioKelasCardProps {
  laporans: LaporanRumahItem[];
  defaultExpanded?: boolean;
}

function getLocalIsoDate(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function filterByPeriod(item: LaporanRumahItem, period: PeriodFilter): boolean {
  if (period === 'ALL') return true;
  const tanggal = (item.tanggal || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) return false;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayIso = getLocalIsoDate(today);

  if (period === 'TODAY') return tanggal === todayIso;
  if (period === 'MONTH') return tanggal.slice(0, 7) === todayIso.slice(0, 7);

  // WEEK: last 7 days inclusive
  const sevenDaysAgo = new Date(today);
  sevenDaysAgo.setDate(today.getDate() - 6);
  const minIso = getLocalIsoDate(sevenDaysAgo);
  return tanggal >= minIso && tanggal <= todayIso;
}

export const DownloadAudioKelasCard: React.FC<DownloadAudioKelasCardProps> = ({
  laporans,
  defaultExpanded = true,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [period, setPeriod] = useState<PeriodFilter>('ALL');
  const [jenis, setJenis] = useState<JenisFilter>('ALL');
  const [selectedKelasKey, setSelectedKelasKey] = useState<string>('ALL');

  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [progress, setProgress] = useState<AudioZipProgress | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const allAudioReports = useMemo(() => laporans.filter(hasLaporanAudio), [laporans]);

  const filteredAudioReports = useMemo(
    () =>
      allAudioReports.filter(
        (item) =>
          filterByPeriod(item, period) &&
          (jenis === 'ALL' || item.jenis_kegiatan === jenis)
      ),
    [allAudioReports, period, jenis]
  );

  const classGroups = useMemo(
    () => groupAudioReportsByClass(filteredAudioReports),
    [filteredAudioReports]
  );

  const totalSizeKnown = useMemo(
    () => filteredAudioReports.reduce((acc, item) => acc + (Number(item.audio_size) || 0), 0),
    [filteredAudioReports]
  );

  const activeKelasKey = useMemo(() => {
    if (selectedKelasKey === 'ALL') return 'ALL';
    return classGroups.some((g) => g.key === selectedKelasKey) ? selectedKelasKey : 'ALL';
  }, [selectedKelasKey, classGroups]);

  const selectedGroup = useMemo(
    () =>
      activeKelasKey === 'ALL'
        ? null
        : classGroups.find((g) => g.key === activeKelasKey) || null,
    [activeKelasKey, classGroups]
  );

  const periodSlug =
    period === 'TODAY'
      ? 'Hari_Ini'
      : period === 'WEEK'
      ? '7_Hari'
      : period === 'MONTH'
      ? 'Bulan_Ini'
      : getLocalIsoDate();

  const handleDownload = async (targetKey: string, targetGroup?: AudioClassGroup) => {
    if (downloadingKey) return;
    setError('');
    setNotice('');

    const items = targetGroup ? targetGroup.items : filteredAudioReports;
    if (items.length === 0) {
      setError('Tidak ada rekaman suara yang cocok dengan filter yang dipilih.');
      return;
    }

    const labelPart = targetGroup
      ? sanitizeZipSegment(targetGroup.displayName, 24)
      : 'Semua_Kelas';
    const jenisPart = jenis === 'ALL' ? '' : `_${sanitizeZipSegment(jenis, 16)}`;
    const zipFileName = `Rekaman_${labelPart}${jenisPart}_${periodSlug}.zip`;

    setDownloadingKey(targetKey);
    setProgress({
      done: 0,
      total: items.length,
      succeeded: 0,
      failed: 0,
      currentLabel: 'Memulai pengunduhan...',
    });

    try {
      const result = await downloadClassAudioZip({
        laporans: items,
        zipFileName,
        groupIntoFolders: !targetGroup,
        onProgress: (p) => setProgress(p),
      });

      const sizeInfo = result.totalBytes > 0 ? ` (${formatBytes(result.totalBytes)})` : '';
      if (result.failedCount > 0) {
        setNotice(
          `Berhasil mengunduh ${result.downloadedCount}/${result.totalCount} rekaman${sizeInfo} ke ${result.fileName}. ${result.failedCount} file gagal diunduh (rincian ada di DAFTAR_GAGAL_UNDUH.txt di dalam ZIP).`
        );
      } else {
        setNotice(
          `Berhasil mengunduh ${result.downloadedCount} rekaman${sizeInfo} ke ${result.fileName}.`
        );
      }
    } catch (err) {
      setError(formatAppError(err, 'Gagal mengunduh arsip rekaman suara.'));
    } finally {
      setDownloadingKey(null);
      setProgress(null);
    }
  };

  if (allAudioReports.length === 0) {
    return null;
  }

  const isDownloading = Boolean(downloadingKey);
  const progressPct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.done / progress.total) * 100))
      : 0;

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden print:hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-slate-50/70 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
            <FolderArchive className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900">
              Download Rekaman Suara Per Kelas (ZIP)
            </h3>
            <p className="text-xs text-slate-600 truncate">
              {filteredAudioReports.length} rekaman tersedia dari {classGroups.length} kelas
              {totalSizeKnown > 0 ? ` · ±${formatBytes(totalSizeKnown)}` : ''}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 shrink-0">
          {expanded ? (
            <>
              Tutup <ChevronUp className="w-4 h-4" />
            </>
          ) : (
            <>
              Buka <ChevronDown className="w-4 h-4" />
            </>
          )}
        </span>
      </button>

      {expanded && (
        <div className="border-t border-slate-200 px-4 py-4 space-y-4 bg-slate-50/40">
          {/* Quick Filters */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Pilih Kelas
              </label>
              <select
                value={activeKelasKey}
                disabled={isDownloading}
                onChange={(e) => setSelectedKelasKey(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 disabled:opacity-60"
              >
                <option value="ALL">
                  Semua Kelas — folder per kelas ({filteredAudioReports.length} audio)
                </option>
                {classGroups.map((g) => (
                  <option key={g.key} value={g.key}>
                    {g.displayName} ({g.items.length} audio
                    {g.totalSizeBytes > 0 ? ` · ${formatBytes(g.totalSizeBytes)}` : ''})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Periode Tanggal
              </label>
              <select
                value={period}
                disabled={isDownloading}
                onChange={(e) => setPeriod(e.target.value as PeriodFilter)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 disabled:opacity-60"
              >
                <option value="ALL">Semua Tanggal ({allAudioReports.length} audio)</option>
                <option value="TODAY">Hari Ini</option>
                <option value="WEEK">7 Hari Terakhir</option>
                <option value="MONTH">Bulan Ini</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Jenis Kegiatan
              </label>
              <select
                value={jenis}
                disabled={isDownloading}
                onChange={(e) => setJenis(e.target.value as JenisFilter)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 disabled:opacity-60"
              >
                <option value="ALL">Semua (Murojaah &amp; Hafalan Baru)</option>
                <option value="Murojaah">Murojaah saja</option>
                <option value="Hafalan Baru">Hafalan Baru saja</option>
              </select>
            </div>
          </div>

          {/* Primary Action + Quick Per-Class Buttons */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <button
              type="button"
              disabled={isDownloading || filteredAudioReports.length === 0}
              onClick={() => handleDownload(activeKelasKey, selectedGroup || undefined)}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer shrink-0 shadow-xs"
            >
              {downloadingKey === activeKelasKey ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Mengunduh ZIP...
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  {selectedGroup
                    ? `Download ${selectedGroup.displayName} (${selectedGroup.items.length} audio)`
                    : `Download Semua Kelas (${filteredAudioReports.length} audio)`}
                </>
              )}
            </button>
            <p className="text-[11px] text-slate-500">
              File dinamai otomatis: <span className="font-mono">Kelas_NamaSiswa_Surat_Tanggal</span>
            </p>
          </div>

          {/* One-click per class buttons */}
          {classGroups.length > 0 ? (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-600">
                Unduh cepat per kelas:
              </p>
              <div className="flex flex-wrap gap-2">
                {classGroups.map((g) => {
                  const isThisLoading = downloadingKey === g.key;
                  return (
                    <button
                      key={g.key}
                      type="button"
                      disabled={isDownloading}
                      onClick={() => handleDownload(g.key, g)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:border-emerald-500 hover:bg-emerald-50/70 hover:text-emerald-900 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {isThisLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" />
                      ) : (
                        <FileAudio className="w-3.5 h-3.5 text-emerald-700" />
                      )}
                      <span>{g.displayName}</span>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        ({g.items.length})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500 italic">
              Tidak ada rekaman suara pada periode / jenis kegiatan yang dipilih.
            </p>
          )}

          {/* Live Progress Bar */}
          {progress && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-emerald-900">
                <span className="truncate">
                  {progress.done === 0
                    ? `Menyiapkan ${progress.total} rekaman...`
                    : progress.done < progress.total
                    ? `Mengunduh ${progress.done}/${progress.total} · ${progress.currentLabel}`
                    : progress.currentLabel}
                </span>
                <span className="font-mono tabular-nums shrink-0">{progressPct}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-emerald-100 overflow-hidden">
                <div
                  className="h-full bg-emerald-700 transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              {progress.failed > 0 && (
                <p className="text-[11px] text-amber-800">
                  {progress.failed} rekaman gagal diambil sejauh ini (tetap lanjut mengunduh yang lain).
                </p>
              )}
            </div>
          )}

          {/* Error / Notice Banners */}
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
          {notice && (
            <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
