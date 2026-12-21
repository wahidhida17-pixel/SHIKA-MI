import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, Volume2, RotateCcw, Sliders, Download, Trash2 } from 'lucide-react';
import { fetchPrivateAudioBlobUrl } from '../lib/api';
import { AUDIO_EFFECTS, applyAudioEffect, type AudioEffectId } from '../lib/audioEffects';

interface AudioRecorderProps {
  onAudioReady: (blob: Blob | null, durationSeconds: number, mimeType: string) => void;
}

function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

export const AudioRecorder: React.FC<AudioRecorderProps> = ({ onAudioReady }) => {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [rawBlob, setRawBlob] = useState<Blob | null>(null);
  const [selectedEffect, setSelectedEffect] = useState<AudioEffectId>('original');
  const [processingEffect, setProcessingEffect] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [audioSizeBytes, setAudioSizeBytes] = useState(0);
  const [error, setError] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const secondsRef = useRef(0);
  const effectReqIdRef = useRef(0);

  const cleanupMedia = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cleanupMedia();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const processAndPublishEffect = async (sourceBlob: Blob, effectId: AudioEffectId, durationSec: number) => {
    const reqId = ++effectReqIdRef.current;
    setProcessingEffect(true);
    setError('');
    try {
      const processed = await applyAudioEffect(sourceBlob, effectId);
      if (reqId !== effectReqIdRef.current) return;
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(processed.blob);
      });
      setAudioSizeBytes(processed.blob.size);
      onAudioReady(processed.blob, durationSec, processed.mimeType);
    } catch (err) {
      if (reqId !== effectReqIdRef.current) return;
      setError(err instanceof Error ? err.message : 'Gagal menerapkan efek suara.');
      // Fallback to raw recording if Web Audio decode fails on an unusual codec
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(sourceBlob);
      });
      setAudioSizeBytes(sourceBlob.size);
      onAudioReady(sourceBlob, durationSec, sourceBlob.type || 'audio/webm');
    } finally {
      if (reqId === effectReqIdRef.current) {
        setProcessingEffect(false);
      }
    }
  };

  const handleSelectEffect = (effectId: AudioEffectId) => {
    setSelectedEffect(effectId);
    if (rawBlob) {
      void processAndPublishEffect(rawBlob, effectId, secondsRef.current);
    }
  };

  const startRecording = async () => {
    setError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError('Peramban tidak mendukung perekaman suara mikrofon.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = pickSupportedMimeType();
      let recorder: MediaRecorder;
      try {
        recorder = mimeType
          ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 })
          : new MediaRecorder(stream, { audioBitsPerSecond: 32_000 });
      } catch {
        recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      }
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];
      secondsRef.current = 0;
      setSeconds(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        setRawBlob(blob);
        cleanupMedia();
        void processAndPublishEffect(blob, selectedEffect, secondsRef.current);
      };

      recorder.start();
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        secondsRef.current += 1;
        setSeconds(secondsRef.current);
      }, 1000);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Izin mikrofon diperlukan: ${err.message}`
          : 'Gagal mengakses mikrofon.'
      );
      cleanupMedia();
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  const discardRecording = () => {
    effectReqIdRef.current += 1;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setRawBlob(null);
    setProcessingEffect(false);
    setAudioSizeBytes(0);
    setSeconds(0);
    secondsRef.current = 0;
    onAudioReady(null, 0, '');
  };

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const activeEffectInfo = AUDIO_EFFECTS.find((e) => e.id === selectedEffect);

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-800">
          Rekaman Suara Hafalan (Opsional, Privat)
        </span>
        <span className="font-mono text-xs tabular-nums text-slate-600">
          {formatDuration(seconds)}
        </span>
      </div>

      {/* Pilihan Effect Suara */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
            <Sliders className="w-3.5 h-3.5 text-emerald-700" />
            Pilihan Efek Suara
          </span>
          {activeEffectInfo && (
            <span className="text-[11px] text-slate-500 text-right">
              {activeEffectInfo.description}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Pilihan efek suara">
          {AUDIO_EFFECTS.map((ef) => {
            const active = selectedEffect === ef.id;
            return (
              <button
                key={ef.id}
                type="button"
                disabled={recording || processingEffect}
                onClick={() => handleSelectEffect(ef.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                  active
                    ? 'bg-emerald-700 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {ef.label}
              </button>
            );
          })}
        </div>
      </div>

      {error && <p className="text-xs text-red-600">{error}</p>}

      {!rawBlob ? (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          {!recording ? (
            <button
              type="button"
              onClick={startRecording}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Mic className="w-4 h-4" />
              Mulai Rekam Suara
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-red-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Berhenti Merekam
            </button>
          )}
          <span className="text-xs text-slate-500">
            {recording
              ? 'Sedang merekam suara bacaan...'
              : 'Rekam bacaan, lalu dengarkan dan pilih efek suara sebelum mengirim.'}
          </span>
        </div>
      ) : (
        <div className="space-y-2.5">
          {processingEffect ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              Menerapkan efek suara {activeEffectInfo?.label}...
            </div>
          ) : (
            previewUrl && <audio key={previewUrl} controls src={previewUrl} className="w-full h-10" />
          )}

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <button
              type="button"
              onClick={discardRecording}
              disabled={processingEffect}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Hapus & Rekam Ulang
            </button>
            <span className="text-[11px] text-slate-500">
              Efek: <strong className="text-slate-700">{activeEffectInfo?.label}</strong>
              {audioSizeBytes > 0 && (
                <>
                  {' '}• Ukuran:{' '}
                  <strong
                    className={
                      audioSizeBytes > 25 * 1024 * 1024
                        ? 'text-red-600'
                        : audioSizeBytes > 10 * 1024 * 1024
                        ? 'text-amber-700'
                        : 'text-slate-700'
                    }
                  >
                    {(audioSizeBytes / (1024 * 1024)).toFixed(2)} MB
                  </strong>
                </>
              )}
            </span>
          </div>
          {audioSizeBytes > 25 * 1024 * 1024 && (
            <p className="text-[11px] text-red-600 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
              Ukuran rekaman melebihi 25 MB. Pilih efek <strong>Asli</strong> agar ukuran file jauh lebih kecil dan cepat terkirim.
            </p>
          )}
        </div>
      )}
    </div>
  );
};

function getAudioExtension(mimeType?: string | null): string {
  const m = (mimeType || '').toLowerCase();
  if (m.includes('wav')) return '.wav';
  if (m.includes('ogg')) return '.ogg';
  if (m.includes('mp4') || m.includes('m4a')) return '.m4a';
  if (m.includes('mpeg') || m.includes('mp3')) return '.mp3';
  return '.webm';
}

function sanitizeFileSlug(raw?: string): string {
  const clean = (raw || 'Rekaman_Murojaah')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return clean || 'Rekaman_Murojaah';
}

export interface PrivateAudioPlayerProps {
  audioId: string;
  laporanId: string;
  audioUrl?: string | null;
  audioMime?: string | null;
  downloadFileName?: string;
  onDeleteAudio?: () => Promise<void>;
}

export const PrivateAudioPlayer: React.FC<PrivateAudioPlayerProps> = ({
  audioId,
  laporanId,
  audioUrl,
  audioMime,
  downloadFileName,
  onDeleteAudio,
}) => {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(
    audioUrl && /^https?:\/\//i.test(audioUrl) ? audioUrl : null
  );
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (audioUrl && /^https?:\/\//i.test(audioUrl)) {
      setResolvedUrl(audioUrl);
    }
  }, [audioUrl]);

  useEffect(() => {
    return () => {
      if (resolvedUrl && resolvedUrl.startsWith('blob:')) {
        URL.revokeObjectURL(resolvedUrl);
      }
    };
  }, [resolvedUrl]);

  const handleLoadAudio = async () => {
    setLoading(true);
    setError('');
    try {
      const url = await fetchPrivateAudioBlobUrl(audioId, laporanId, audioUrl);
      setResolvedUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat audio.');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadAudio = async () => {
    setDownloading(true);
    setError('');
    let tempUrl: string | null = null;
    try {
      const sourceUrl = resolvedUrl || (await fetchPrivateAudioBlobUrl(audioId, laporanId, audioUrl));
      const ext = getAudioExtension(audioMime);
      const targetFileName = `${sanitizeFileSlug(downloadFileName)}${ext}`;

      if (sourceUrl.startsWith('http://') || sourceUrl.startsWith('https://')) {
        try {
          const resp = await fetch(sourceUrl);
          if (!resp.ok) throw new Error('Gagal mengunduh file audio.');
          const blob = await resp.blob();
          tempUrl = URL.createObjectURL(blob);
        } catch {
          // Direct link fallback if cross-origin blob fetch is blocked
          const directLink = document.createElement('a');
          directLink.href = sourceUrl;
          directLink.download = targetFileName;
          directLink.target = '_blank';
          directLink.rel = 'noopener noreferrer';
          document.body.appendChild(directLink);
          directLink.click();
          document.body.removeChild(directLink);
          return;
        }
      }

      const a = document.createElement('a');
      a.href = tempUrl || sourceUrl;
      a.download = targetFileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengunduh audio.');
    } finally {
      if (tempUrl) {
        setTimeout(() => URL.revokeObjectURL(tempUrl!), 1500);
      }
      setDownloading(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!onDeleteAudio) return;
    setDeleting(true);
    setError('');
    try {
      await onDeleteAudio();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus rekaman.');
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {!resolvedUrl ? (
          <button
            type="button"
            onClick={handleLoadAudio}
            disabled={loading || deleting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700/30 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60 cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" />
            {loading ? 'Memuat...' : 'Putar'}
          </button>
        ) : (
          <audio controls preload="none" src={resolvedUrl} className="h-9 max-w-[220px]" />
        )}

        <button
          type="button"
          onClick={handleDownloadAudio}
          disabled={downloading || deleting}
          title="Unduh rekaman suara"
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:border-emerald-300 disabled:opacity-60 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-emerald-700" />
          <span>{downloading ? '...' : 'Unduh'}</span>
        </button>

        {onDeleteAudio && !confirmDelete && (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            disabled={deleting}
            title="Hapus rekaman suara"
            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-60 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}

        {onDeleteAudio && confirmDelete && (
          <div className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1">
            <button
              type="button"
              onClick={handleConfirmDelete}
              disabled={deleting}
              className="text-[11px] font-bold text-red-700 hover:underline cursor-pointer disabled:opacity-60"
            >
              {deleting ? 'Menghapus...' : 'Hapus Audio?'}
            </button>
            <span className="text-slate-300">|</span>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              disabled={deleting}
              className="text-[11px] font-medium text-slate-600 hover:underline cursor-pointer"
            >
              Batal
            </button>
          </div>
        )}
      </div>

      {error && <p className="text-[11px] text-red-600">{error}</p>}
    </div>
  );
};
