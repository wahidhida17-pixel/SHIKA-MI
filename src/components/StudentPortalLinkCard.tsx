import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Download, ExternalLink, QrCode, Check, Eye, X, Filter } from 'lucide-react';
import { MurojaahSiswaPortal } from './MurojaahSiswaPortal';
import { fetchKelasList, fetchPublicAuthStatus } from '../lib/firestoreService';
import {
  copyTextSafe,
  downloadQrPosterPng,
  getClassPortalSlug,
  getClassPortalUrl,
  getClassUniqueCode,
} from '../lib/qrUtils';
import type { AuthStatus, AuthUser, KelasItem } from '../types';

interface StudentPortalLinkCardProps {
  user?: AuthUser;
}

export const StudentPortalLinkCard: React.FC<StudentPortalLinkCardProps> = ({ user }) => {
  const [copied, setCopied] = useState(false);
  const [downloadingQr, setDownloadingQr] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [kelases, setKelases] = useState<KelasItem[]>([]);
  const [selectedKelasId, setSelectedKelasId] = useState<string>('');
  const [authStatus, setAuthStatus] = useState<AuthStatus>({
    namaInstansi: 'MI Syuriyah Pebatan',
    tahunPelajaran: '2026/2027',
    semesterAktif: 'Ganjil',
    logoUrl: '',
    loginImageUrl: '',
  });
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    Promise.all([fetchPublicAuthStatus(), fetchKelasList(user)])
      .then(([st, kList]) => {
        if (st) setAuthStatus(st);
        setKelases(kList);
        if (kList.length > 0 && !selectedKelasId) {
          setSelectedKelasId(kList[0].id);
        }
      })
      .catch(() => {});
  }, [user]);

  const selectedKelasObj = kelases.find((k) => k.id === selectedKelasId) || null;
  const portalUrl = getClassPortalUrl(selectedKelasObj);
  const kodeUnik = selectedKelasObj ? getClassUniqueCode(selectedKelasObj) : '';

  useEffect(() => {
    if (canvasRef.current) {
      QRCode.toCanvas(canvasRef.current, portalUrl, {
        width: 180,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: {
          dark: '#064e3b',
          light: '#ffffff',
        },
      }).catch(() => {});
    }
  }, [portalUrl]);

  const handleCopy = async () => {
    const ok = await copyTextSafe(portalUrl);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleDownloadQr = async () => {
    setDownloadingQr(true);
    try {
      const kelasLabel = selectedKelasObj
        ? `Kelas ${selectedKelasObj.nama_kelas}`
        : 'Semua Kelas';
      const slug = selectedKelasObj ? getClassPortalSlug(selectedKelasObj) : 'semua-kelas';
      await downloadQrPosterPng({
        url: portalUrl,
        kelasLabel,
        kodeUnik: kodeUnik || undefined,
        namaInstansi: authStatus.namaInstansi,
        fileName: `QR_Murojaah_${slug}.png`,
      });
    } catch {
      // ignore canvas errors
    } finally {
      setDownloadingQr(false);
    }
  };

  return (
    <>
      <div className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50/60 to-white p-5 space-y-4 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-800 text-amber-300 flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-emerald-950">
                QR Code &amp; Link Murojaah Unik Per Kelas
              </h3>
              <p className="text-xs text-slate-600">
                Setiap kelas memiliki kode &amp; link unik tersendiri. Siswa cukup memindai QR kelasnya lalu memilih nama masing-masing.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-emerald-700 shrink-0" />
            <select
              value={selectedKelasId}
              onChange={(e) => setSelectedKelasId(e.target.value)}
              className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-950 focus:outline-none focus:border-emerald-700"
            >
              {(!user || user.role === 'ADMIN') && <option value="">Semua Kelas (Umum)</option>}
              {kelases.map((k) => (
                <option key={k.id} value={k.id}>
                  Kelas {k.nama_kelas} ({getClassUniqueCode(k)})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-5 pt-2">
          <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-sm shrink-0 flex flex-col items-center">
            <canvas ref={canvasRef} className="rounded-lg" />
            <span className="text-[10px] font-bold text-emerald-900 mt-2">
              {selectedKelasObj ? `QR Kelas ${selectedKelasObj.nama_kelas}` : 'QR Semua Kelas'}
            </span>
            {kodeUnik && (
              <span className="text-[10px] font-mono font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-2 py-0.5 mt-1">
                Kode: {kodeUnik}
              </span>
            )}
          </div>

          <div className="w-full space-y-3">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  Link Unik {selectedKelasObj ? `Kelas ${selectedKelasObj.nama_kelas}` : 'Semua Kelas'}
                </label>
                {kodeUnik && (
                  <span className="text-[11px] font-mono font-bold text-emerald-800">
                    Kode Kelas: {kodeUnik}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={portalUrl}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-800 select-all"
                />
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Tersalin!' : 'Salin Link'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={downloadingQr}
                onClick={handleDownloadQr}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-60 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {downloadingQr ? 'Menyiapkan QR...' : 'Unduh QR Code (PNG)'}
              </button>
              <button
                type="button"
                onClick={() => setShowPreviewModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 cursor-pointer shadow-sm"
              >
                <Eye className="w-3.5 h-3.5 text-amber-300" />
                Uji Coba / Preview Tampilan Siswa
              </button>
              <a
                href={portalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                Buka di Tab Baru
              </a>
            </div>
          </div>
        </div>
      </div>

      {showPreviewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-2xl bg-white rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="bg-emerald-900 text-white px-6 py-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-800 flex items-center justify-center text-amber-300">
                  <Eye className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold">
                    Preview Portal Murojaah {selectedKelasObj ? `Kelas ${selectedKelasObj.nama_kelas}` : 'Siswa'}
                  </h3>
                  <p className="text-[11px] text-emerald-200">
                    Mode Simulasi bagi Guru &amp; Admin
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPreviewModal(false)}
                className="w-8 h-8 rounded-lg bg-emerald-800/80 text-white flex items-center justify-center hover:bg-emerald-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-6 overflow-y-auto bg-slate-50 flex-1">
              <MurojaahSiswaPortal
                authStatus={authStatus}
                initialKelasId={selectedKelasId}
                isModal={true}
                user={user}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
};
