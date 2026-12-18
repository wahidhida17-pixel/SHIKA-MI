export type AudioEffectId = 'original' | 'jernih' | 'studio' | 'masjid' | 'aula';

export interface AudioEffectOption {
  id: AudioEffectId;
  label: string;
  description: string;
}

export const AUDIO_EFFECTS: AudioEffectOption[] = [
  {
    id: 'original',
    label: 'Asli',
    description: 'Suara asli mikrofon tanpa efek tambahan',
  },
  {
    id: 'jernih',
    label: 'Jernih',
    description: 'Redam dengung latar & pertegas kejelasan huruf',
  },
  {
    id: 'studio',
    label: 'Studio Tahfidz',
    description: 'Suara lebih hangat, seimbang, dan bertenaga',
  },
  {
    id: 'masjid',
    label: 'Gema Masjid',
    description: 'Akustik ruang masjid yang lembut dan syahdu',
  },
  {
    id: 'aula',
    label: 'Gema Aula',
    description: 'Pantulan gema luas dan mendalam',
  },
];

function createImpulseResponse(
  ctx: BaseAudioContext,
  durationSec: number,
  decay: number,
  dampingHz: number
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const impulse = ctx.createBuffer(1, length, sampleRate);
  const data = impulse.getChannelData(0);

  // Simple one-pole lowpass state for warm natural tail (not harsh white noise)
  const rc = 1 / (2 * Math.PI * dampingHz);
  const dt = 1 / sampleRate;
  const alpha = dt / (rc + dt);
  let lastOut = 0;

  for (let i = 0; i < length; i++) {
    const t = i / length;
    const envelope = Math.pow(1 - t, decay);
    const white = Math.random() * 2 - 1;
    lastOut = lastOut + alpha * (white - lastOut);
    // Short early reflection fade-in over first 12ms
    const fadeIn = Math.min(1, i / (sampleRate * 0.012));
    data[i] = lastOut * envelope * fadeIn;
  }
  return impulse;
}

function encodeWavFromMonoBuffer(buffer: AudioBuffer): Blob {
  const samples = buffer.getChannelData(0);
  const sampleRate = buffer.sampleRate;

  // Soft peak normalization to avoid clipping while keeping good loudness
  let maxAbs = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = Math.abs(samples[i]);
    if (v > maxAbs) maxAbs = v;
  }
  const scale = maxAbs > 0.96 ? 0.96 / maxAbs : 1;

  const dataByteLength = samples.length * 2;
  const arrayBuffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(arrayBuffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i] * scale));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export async function applyAudioEffect(
  rawBlob: Blob,
  effect: AudioEffectId
): Promise<{ blob: Blob; mimeType: string }> {
  if (effect === 'original') {
    return {
      blob: rawBlob,
      mimeType: rawBlob.type || 'audio/webm',
    };
  }

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Peramban tidak mendukung pemrosesan efek suara Web Audio.');
  }

  const decodeCtx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    const arrayBuf = await rawBlob.arrayBuffer();
    decoded = await decodeCtx.decodeAudioData(arrayBuf);
  } finally {
    await decodeCtx.close().catch(() => {});
  }

  const targetSampleRate = Math.min(decoded.sampleRate, 22050);
  const tailSeconds = effect === 'aula' ? 1.8 : effect === 'masjid' ? 1.2 : effect === 'studio' ? 0.35 : 0.1;
  const totalFrames = Math.max(1, Math.ceil((decoded.duration + tailSeconds) * targetSampleRate));

  const offline = new OfflineAudioContext(1, totalFrames, targetSampleRate);
  const source = offline.createBufferSource();
  source.buffer = decoded;

  const highpass = offline.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = 85;
  highpass.Q.value = 0.7;

  const compressor = offline.createDynamicsCompressor();
  compressor.threshold.value = -22;
  compressor.knee.value = 18;
  compressor.ratio.value = 3.5;
  compressor.attack.value = 0.005;
  compressor.release.value = 0.15;

  source.connect(highpass);

  if (effect === 'jernih') {
    const presence = offline.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 2800;
    presence.Q.value = 1.0;
    presence.gain.value = 4.5;

    const lowpass = offline.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 8200;

    highpass.connect(presence);
    presence.connect(lowpass);
    lowpass.connect(compressor);
    compressor.connect(offline.destination);
  } else if (effect === 'studio') {
    const warmth = offline.createBiquadFilter();
    warmth.type = 'lowshelf';
    warmth.frequency.value = 190;
    warmth.gain.value = 3.0;

    const clarity = offline.createBiquadFilter();
    clarity.type = 'peaking';
    clarity.frequency.value = 3100;
    clarity.Q.value = 1.1;
    clarity.gain.value = 2.8;

    const dryGain = offline.createGain();
    dryGain.gain.value = 0.92;

    const convolver = offline.createConvolver();
    convolver.buffer = createImpulseResponse(offline, 0.35, 3.2, 4200);
    const wetGain = offline.createGain();
    wetGain.gain.value = 0.12;

    highpass.connect(warmth);
    warmth.connect(clarity);
    clarity.connect(compressor);

    compressor.connect(dryGain);
    dryGain.connect(offline.destination);

    compressor.connect(convolver);
    convolver.connect(wetGain);
    wetGain.connect(offline.destination);
  } else if (effect === 'masjid') {
    const warmth = offline.createBiquadFilter();
    warmth.type = 'peaking';
    warmth.frequency.value = 220;
    warmth.Q.value = 0.9;
    warmth.gain.value = 2.2;

    const dryGain = offline.createGain();
    dryGain.gain.value = 0.82;

    const convolver = offline.createConvolver();
    convolver.buffer = createImpulseResponse(offline, 1.35, 2.6, 3200);
    const wetGain = offline.createGain();
    wetGain.gain.value = 0.32;

    highpass.connect(warmth);
    warmth.connect(compressor);

    compressor.connect(dryGain);
    dryGain.connect(offline.destination);

    compressor.connect(convolver);
    convolver.connect(wetGain);
    wetGain.connect(offline.destination);
  } else if (effect === 'aula') {
    const dryGain = offline.createGain();
    dryGain.gain.value = 0.75;

    const convolver = offline.createConvolver();
    convolver.buffer = createImpulseResponse(offline, 2.1, 2.1, 2800);
    const wetGain = offline.createGain();
    wetGain.gain.value = 0.42;

    highpass.connect(compressor);

    compressor.connect(dryGain);
    dryGain.connect(offline.destination);

    compressor.connect(convolver);
    convolver.connect(wetGain);
    wetGain.connect(offline.destination);
  }

  source.start(0);
  const rendered = await offline.startRendering();
  const wavBlob = encodeWavFromMonoBuffer(rendered);
  return { blob: wavBlob, mimeType: 'audio/wav' };
}
