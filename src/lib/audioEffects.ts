import type { EqualizerPresetName } from "./types";

/** 5-band Equalizer presets matching MusicFlow EqualizerManager (dB gains). */
export const EQ_FREQUENCIES = [60, 230, 910, 3600, 14000] as const;

export const EQ_PRESETS: Record<
  EqualizerPresetName,
  { label: string; gains: [number, number, number, number, number] }
> = {
  NORMAL: { label: "Normal", gains: [0, 0, 0, 0, 0] },
  BASS_BOOST: { label: "Bass Boost", gains: [6, 4.5, 1, -0.5, 0] },
  VOCAL: { label: "Vocal Clarity", gains: [-2, 1.5, 5, 4, 1.5] },
  ROCK: { label: "Rock", gains: [4.5, 2, -1.5, 3, 4.5] },
  ELECTRONIC: { label: "Electronic", gains: [5.5, 2.5, 0, 3.5, 5] },
  TREBLE_BOOST: { label: "Treble Boost", gains: [-1, 0, 2, 5, 6.5] },
};

export interface WebAudioGraph {
  ctx: AudioContext;
  analyser: AnalyserNode;
  filters: BiquadFilterNode[];
  compressor: DynamicsCompressorNode;
  source: MediaElementAudioSourceNode;
  applyPreset: (preset: EqualizerPresetName) => void;
  applyVolumeNorm: (enabled: boolean) => void;
  resumeIfSuspended: () => Promise<void>;
  readBarsAndEnergy: (barCount?: number) => { bars: number[]; energy: number; isSilent: boolean };
}

export function createWebAudioGraph(audioEl: HTMLAudioElement): WebAudioGraph | null {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;

  const ctx = new Ctx();
  const source = ctx.createMediaElementSource(audioEl);

  const filters = EQ_FREQUENCIES.map((freq, idx) => {
    const f = ctx.createBiquadFilter();
    f.type = idx === 0 ? "lowshelf" : idx === EQ_FREQUENCIES.length - 1 ? "highshelf" : "peaking";
    f.frequency.value = freq;
    f.Q.value = 1.1;
    f.gain.value = 0;
    return f;
  });

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -50;
  compressor.knee.value = 40;
  compressor.ratio.value = 1; // 1 = bypass until volumeNormalization enabled
  compressor.attack.value = 0.005;
  compressor.release.value = 0.2;

  const analyser = ctx.createAnalyser();
  analyser.fftSize = 128;
  analyser.smoothingTimeConstant = 0.78;

  // Source -> Filter0..4 -> Compressor -> Analyser -> Destination
  let cursor: AudioNode = source;
  for (const flt of filters) {
    cursor.connect(flt);
    cursor = flt;
  }
  cursor.connect(compressor);
  compressor.connect(analyser);
  analyser.connect(ctx.destination);

  const freqBuf = new Uint8Array(analyser.frequencyBinCount);

  return {
    ctx,
    analyser,
    filters,
    compressor,
    source,
    applyPreset(preset: EqualizerPresetName) {
      const gains = EQ_PRESETS[preset]?.gains ?? EQ_PRESETS.NORMAL.gains;
      filters.forEach((f, i) => {
        f.gain.setTargetAtTime(gains[i], ctx.currentTime, 0.05);
      });
    },
    applyVolumeNorm(enabled: boolean) {
      compressor.threshold.setTargetAtTime(enabled ? -22 : -50, ctx.currentTime, 0.05);
      compressor.ratio.setTargetAtTime(enabled ? 6 : 1, ctx.currentTime, 0.05);
    },
    async resumeIfSuspended() {
      if (ctx.state === "suspended") {
        await ctx.resume().catch(() => {});
      }
    },
    readBarsAndEnergy(barCount = 24) {
      analyser.getByteFrequencyData(freqBuf);
      const bars: number[] = [];
      const usableBins = Math.min(freqBuf.length, 48);
      const step = Math.max(1, Math.floor(usableBins / barCount));
      let sum = 0;
      for (let i = 0; i < barCount; i += 1) {
        const idx = Math.min(freqBuf.length - 1, i * step);
        const val = freqBuf[idx] / 255;
        bars.push(val);
        sum += val;
      }
      const energy = bars.length > 0 ? sum / bars.length : 0;
      return { bars, energy, isSilent: energy < 0.018 };
    },
  };
}
