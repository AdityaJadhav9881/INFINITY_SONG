import type { EqualizerPresetName } from "./types";

/** 5-band Equalizer frequencies matching MusicFlow EqualizerManager (Hz). */
export const EQ_FREQUENCIES = [60, 230, 910, 3600, 14000] as const;
export const EQ_BAND_LABELS = ["60 Hz", "230 Hz", "910 Hz", "3.6 kHz", "14 kHz"] as const;

export type EqGainsTuple = [number, number, number, number, number];

export const EQ_PRESETS: Record<
  EqualizerPresetName,
  { label: string; gains: EqGainsTuple }
> = {
  NORMAL: { label: "Normal (Flat)", gains: [0, 0, 0, 0, 0] },
  BASS_BOOST: { label: "Bass Boost", gains: [6, 4, 0.5, 0, 0.5] },
  DEEP_BASS: { label: "Ultra Deep Bass", gains: [8, 5.5, -1, 1, 1.5] },
  VOCAL: { label: "Vocal Clarity", gains: [-1.5, 1, 4.5, 4, 2] },
  ROCK: { label: "Rock & Live", gains: [4.5, 2, -1, 3, 4.5] },
  ELECTRONIC: { label: "EDM & Club", gains: [6, 3, 0, 3.5, 5] },
  TREBLE_BOOST: { label: "Sparkle & Treble", gains: [-1, 0, 1.5, 4.5, 6] },
  CUSTOM: { label: "Custom", gains: [0, 0, 0, 0, 0] },
};

export function clampBandGain(db: number): number {
  if (!Number.isFinite(db)) return 0;
  return Math.max(-8, Math.min(8, Math.round(db * 2) / 2));
}

export function resolveEqGains(
  preset: EqualizerPresetName,
  customGains?: EqGainsTuple,
): EqGainsTuple {
  const src =
    preset === "CUSTOM" && Array.isArray(customGains) && customGains.length === 5
      ? customGains
      : EQ_PRESETS[preset]?.gains ?? EQ_PRESETS.NORMAL.gains;
  return [
    clampBandGain(src[0]),
    clampBandGain(src[1]),
    clampBandGain(src[2]),
    clampBandGain(src[3]),
    clampBandGain(src[4]),
  ];
}

export function computePreampHeadroomDb(gains: EqGainsTuple): number {
  const maxBoost = Math.max(0, ...gains);
  return maxBoost > 0 ? -(maxBoost + 1.0) : 0;
}

export interface WebAudioGraph {
  ctx: AudioContext;
  preampGain: GainNode;
  filters: BiquadFilterNode[];
  compressor: DynamicsCompressorNode;
  source: MediaElementAudioSourceNode;
  applyEq: (preset: EqualizerPresetName, customGains?: EqGainsTuple) => void;
  applyVolumeNorm: (enabled: boolean) => void;
  resumeIfSuspended: () => Promise<void>;
  destroy: () => void;
}

/**
 * Distortion-free 5-Band Web Audio Equalizer:
 *  - Uses `latencyHint: "playback"` so Android/desktop OS allocates a large ring
 *    buffer that prevents crackling/underruns when switching apps.
 *  - Applies automatic negative preamp headroom (`-(maxBoost + 1 dB)`) BEFORE the
 *    filter bank so positive Bass Boost gains never digitally clip at 0 dBFS.
 *  - Ends with a transparent peak safety limiter (`-1 dBFS`) instead of harsh pumping.
 */
export function createWebAudioGraph(audioEl: HTMLAudioElement): WebAudioGraph | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;

  const ctx = new Ctx({ latencyHint: "playback" });
  const source = ctx.createMediaElementSource(audioEl);

  const preampGain = ctx.createGain();
  preampGain.gain.value = 1;

  const filters = EQ_FREQUENCIES.map((freq, idx) => {
    const f = ctx.createBiquadFilter();
    f.type = idx === 0 ? "lowshelf" : idx === EQ_FREQUENCIES.length - 1 ? "highshelf" : "peaking";
    f.frequency.value = freq;
    f.Q.value = idx === 0 || idx === EQ_FREQUENCIES.length - 1 ? 0.7 : 1.05;
    f.gain.value = 0;
    return f;
  });

  // Protective transparent safety limiter by default (no squashing compression)
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -1.0;
  compressor.knee.value = 6;
  compressor.ratio.value = 16;
  compressor.attack.value = 0.002;
  compressor.release.value = 0.12;

  // Source -> Preamp Headroom -> Filter0..4 -> Safety Limiter -> Destination
  source.connect(preampGain);
  let cursor: AudioNode = preampGain;
  for (const flt of filters) {
    cursor.connect(flt);
    cursor = flt;
  }
  cursor.connect(compressor);
  compressor.connect(ctx.destination);

  const onVisOrState = () => {
    if (ctx.state === "suspended" && !audioEl.paused) {
      void ctx.resume().catch(() => {});
    }
  };
  document.addEventListener("visibilitychange", onVisOrState);
  ctx.addEventListener?.("statechange", onVisOrState);

  return {
    ctx,
    preampGain,
    filters,
    compressor,
    source,
    applyEq(preset: EqualizerPresetName, customGains?: EqGainsTuple) {
      const gains = resolveEqGains(preset, customGains);
      const preampDb = computePreampHeadroomDb(gains);
      const linearPreamp = Math.pow(10, preampDb / 20);
      preampGain.gain.setTargetAtTime(linearPreamp, ctx.currentTime, 0.04);
      filters.forEach((f, i) => {
        f.gain.setTargetAtTime(gains[i], ctx.currentTime, 0.04);
      });
    },
    applyVolumeNorm(enabled: boolean) {
      // Subtle studio broadcast leveling when ON vs transparent peak safety limiter when OFF
      compressor.threshold.setTargetAtTime(enabled ? -13 : -1.0, ctx.currentTime, 0.05);
      compressor.knee.setTargetAtTime(enabled ? 18 : 6, ctx.currentTime, 0.05);
      compressor.ratio.setTargetAtTime(enabled ? 2.2 : 16, ctx.currentTime, 0.05);
      compressor.release.setTargetAtTime(enabled ? 0.25 : 0.12, ctx.currentTime, 0.05);
    },
    async resumeIfSuspended() {
      if (ctx.state === "suspended") {
        await ctx.resume().catch(() => {});
      }
    },
    destroy() {
      document.removeEventListener("visibilitychange", onVisOrState);
      ctx.removeEventListener?.("statechange", onVisOrState);
      void ctx.close().catch(() => {});
    },
  };
}
