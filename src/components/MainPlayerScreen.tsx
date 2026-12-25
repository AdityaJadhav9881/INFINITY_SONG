"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Download,
  Heart,
  ListMusic,
  Mic2,
  Music2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Timer,
  Trash2,
} from "lucide-react";
import { useMusic } from "@/context/MusicContext";
import { extractArtworkColors, type DynamicArtworkTheme } from "@/lib/artworkColors";
import { EQ_PRESETS } from "@/lib/audioEffects";
import type { EqualizerPresetName, LyricsPayload } from "@/lib/types";

function formatMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0:00";
  const sec = Math.floor(ms / 1000);
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

interface ParsedLrcLine {
  timeMs: number;
  text: string;
}

function parseSyncedLrc(lrc: string): ParsedLrcLine[] {
  const lines: ParsedLrcLine[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const m = /^\[(\d{2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/.exec(raw.trim());
    if (!m) continue;
    const min = Number(m[1]);
    const sec = Number(m[2]);
    const frac = m[3] ? Number(m[3].padEnd(3, "0")) : 0;
    const text = m[4].trim();
    if (text) lines.push({ timeMs: (min * 60 + sec) * 1000 + frac, text });
  }
  return lines.sort((a, b) => a.timeMs - b.timeMs);
}

export default function MainPlayerScreen({
  open,
  onClose,
  onOpenPlaylistModal,
  onOpenSleepTimer,
}: {
  open: boolean;
  onClose: () => void;
  onOpenPlaylistModal: () => void;
  onOpenSleepTimer: () => void;
}) {
  const {
    currentTrack,
    queue,
    currentIndex,
    isPlaying,
    playbackStatus,
    playbackError,
    positionMs,
    durationMs,
    shuffle,
    repeatMode,
    favoriteIds,
    offlineTracks,
    downloadJobs,
    sleepRemainingSec,
    visualizerBars,
    preferences,
    updatePreferences,
    togglePlayPause,
    skipNext,
    skipPrevious,
    seekTo,
    seekBy,
    jumpToQueueIndex,
    removeFromQueue,
    toggleShuffle,
    cycleRepeat,
    toggleFavorite,
    downloadTrackOffline,
    isFeatureEnabled,
  } = useMusic();

  const [tab, setTab] = useState<"player" | "queue" | "lyrics" | "eq">("player");
  const lyricsEnabled = isFeatureEnabled("lyrics");
  const eqEnabled = isFeatureEnabled("equalizer");
  const downloadsEnabled = isFeatureEnabled("downloads");
  const visibleTab =
    (tab === "lyrics" && !lyricsEnabled) || (tab === "eq" && !eqEnabled) ? "player" : tab;
  const [artTheme, setArtTheme] = useState<DynamicArtworkTheme>({
    primaryAccent: "#7C6CFF",
    secondaryAccent: "#22D3EE",
    atmosphericBg: "rgb(20, 20, 36)",
  });
  const [lyricsState, setLyricsState] = useState<LyricsPayload | null>(null);
  const [draggingPct, setDraggingPct] = useState<number | null>(null);
  const scrubberRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!currentTrack?.artworkUrl) return;
    let alive = true;
    void extractArtworkColors(currentTrack.artworkUrl).then((theme) => {
      if (alive) setArtTheme(theme);
    });
    return () => {
      alive = false;
    };
  }, [currentTrack?.artworkUrl]);

  useEffect(() => {
    if (!open || !currentTrack) return;
    let alive = true;
    const songId = currentTrack.songId;
    fetch(
      `/api/yt/lyrics?videoId=${encodeURIComponent(songId)}&title=${encodeURIComponent(currentTrack.title)}&artist=${encodeURIComponent(currentTrack.artist)}`,
    )
      .then((r) => r.json())
      .then((d: { lyrics?: LyricsPayload | null }) => {
        if (!alive) return;
        // Always settle to a payload keyed by this songId — otherwise a failed
        // request leaves `lyricsLoading` true forever ("Fetching lyrics…").
        setLyricsState(
          d.lyrics
            ? { ...d.lyrics, songId }
            : { songId, plainText: null, syncedLrc: null, source: "None" },
        );
      })
      .catch(() => {
        if (!alive) return;
        setLyricsState({ songId, plainText: null, syncedLrc: null, source: "None" });
      });
    return () => {
      alive = false;
    };
  }, [currentTrack, open]);

  const lyrics =
    currentTrack && lyricsState?.songId === currentTrack.songId ? lyricsState : null;
  const lyricsLoading = Boolean(open && currentTrack && !lyrics);

  const parsedLrc = useMemo(
    () => (lyrics?.syncedLrc ? parseSyncedLrc(lyrics.syncedLrc) : []),
    [lyrics],
  );

  const activeLrcIndex = useMemo(() => {
    if (parsedLrc.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < parsedLrc.length; i += 1) {
      if (parsedLrc[i].timeMs <= positionMs + 250) idx = i;
      else break;
    }
    return idx;
  }, [parsedLrc, positionMs]);

  if (!open || !currentTrack) return null;

  const isLiked = favoriteIds.has(currentTrack.songId);
  const isOffline = offlineTracks.some((o) => o.songId === currentTrack.songId);
  const dlJob = downloadJobs[currentTrack.songId];
  const progressPct =
    draggingPct !== null
      ? draggingPct
      : durationMs > 0
        ? Math.min(100, Math.max(0, (positionMs / durationMs) * 100))
        : 0;

  const updateScrubFromClientX = (clientX: number, commit: boolean) => {
    const el = scrubberRef.current;
    if (!el || durationMs <= 0) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    setDraggingPct(ratio * 100);
    if (commit) {
      seekTo(ratio * durationMs);
      setDraggingPct(null);
    }
  };

  const statusText =
    playbackStatus === "EXTRACTING"
      ? "Extracting anti-bot audio…"
      : playbackStatus === "PREPARING"
        ? "Preparing…"
        : playbackStatus === "BUFFERING"
          ? "Buffering…"
          : playbackStatus === "PAUSED"
            ? "Paused"
            : playbackStatus === "ERROR"
              ? playbackError || "Playback error"
              : playbackStatus === "FILLING_QUEUE"
                ? "Loading similar tracks…"
                : "";

  return (
    <div
      className="mf-always-dark fixed inset-0 z-50 flex flex-col overflow-hidden text-white transition-colors duration-700"
      style={{
        // Split into two properties on purpose: a single `background` shorthand is
        // an all-or-nothing declaration, so one malformed gradient layer would
        // discard the colour too and leave the overlay see-through.
        backgroundColor: artTheme.atmosphericBg,
        backgroundImage: `radial-gradient(90vw 55vh at 50% 10%, ${artTheme.primaryAccent}44, transparent 70%), radial-gradient(75vw 50vh at 80% 90%, ${artTheme.secondaryAccent}24, transparent 70%)`,
      }}
    >
      {/* Top Bar */}
      <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-2 px-4 pt-4 pb-2">
        <button
          type="button"
          onClick={onClose}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20"
          aria-label="Minimize player"
        >
          <ChevronDown className="h-5 w-5" />
        </button>

        {/* Pill Tabs — horizontally scrollable so the strip never overflows
            narrow (<=390px) phone viewports. */}
        <div className="flex min-w-0 flex-1 items-center justify-center gap-1 overflow-x-auto rounded-full bg-black/35 p-1 backdrop-blur-md [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {[
            { id: "player" as const, label: "Now Playing" },
            ...(lyricsEnabled ? [{ id: "lyrics" as const, label: "Lyrics" }] : []),
            { id: "queue" as const, label: `Queue (${queue.length})` },
            ...(eqEnabled ? [{ id: "eq" as const, label: "EQ" }] : []),
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold whitespace-nowrap transition ${
                visibleTab === t.id ? "bg-white text-black" : "text-white/70 hover:text-white"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onOpenSleepTimer}
          aria-label="Sleep timer"
          className={`flex h-10 shrink-0 items-center gap-1 rounded-full px-3 text-xs font-bold transition ${
            sleepRemainingSec !== null ? "bg-white/20 text-white" : "bg-white/10 text-white/80 hover:bg-white/20"
          }`}
        >
          <Timer className="h-4 w-4" />
          {sleepRemainingSec !== null && (
            <span>{Math.ceil(sleepRemainingSec / 60)}m</span>
          )}
        </button>
      </div>

      {/* Main Content Body */}
      <div className="mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col justify-between px-5 pb-6">
        {visibleTab === "player" && (
          // Outer box scrolls; the inner box is `min-h-full` so `justify-evenly`
          // still centres a short stack, while a tall one grows normally instead
          // of pushing its top out of reach (a plain `justify-evenly` + overflow
          // container makes the artwork unscrollable-to).
          <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="flex min-h-full flex-col items-center justify-evenly gap-3 py-2">
            {/* Artwork + Breathing Halo */}
            <div className="relative flex w-full max-w-[min(300px,44vh)] items-center justify-center sm:max-w-[min(340px,44vh)]">
              <div
                className="absolute -inset-6 rounded-[40px] blur-3xl transition-opacity duration-500"
                style={{
                  background: `radial-gradient(circle, ${artTheme.primaryAccent}88, transparent 70%)`,
                  opacity: isPlaying ? 0.75 : 0.35,
                }}
              />
              <div className="relative aspect-square w-full overflow-hidden rounded-3xl border border-white/15 bg-white/5 shadow-2xl">
                {currentTrack.artworkUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={currentTrack.artworkUrl}
                    alt={currentTrack.title}
                    className={`h-full w-full object-cover transition-transform duration-500 ${
                      isPlaying ? "scale-100" : "scale-[0.96]"
                    }`}
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <Music2 className="h-20 w-20 text-white/50" />
                  </div>
                )}
              </div>
            </div>

            {/* Live Web Audio Visualizer Bars */}
            <div className="flex h-8 w-full max-w-sm items-end justify-center gap-1 px-4">
              {visualizerBars.map((v, i) => (
                <div
                  key={i}
                  className="w-1.5 rounded-full transition-[height] duration-75"
                  style={{
                    height: `${Math.max(4, Math.round((isPlaying ? v : 0.08) * 30))}px`,
                    background: `linear-gradient(to top, ${artTheme.primaryAccent}, ${artTheme.secondaryAccent})`,
                    opacity: isPlaying ? 0.9 : 0.35,
                  }}
                />
              ))}
            </div>

            {/* 3-Dot Smart Playback Status Indicator */}
            <div className="flex h-5 items-center justify-center gap-2">
              {playbackStatus !== "IDLE" && (
                <div className="flex items-center gap-1.5">
                  {[0, 150, 300].map((delay) => (
                    <span
                      key={delay}
                      style={{
                        animationDelay: `${delay}ms`,
                        backgroundColor:
                          playbackStatus === "ERROR" ? "#ef4444" : artTheme.primaryAccent,
                      }}
                      className={`h-1.5 w-1.5 rounded-full ${
                        isPlaying || playbackStatus === "EXTRACTING" || playbackStatus === "BUFFERING"
                          ? "animate-bounce"
                          : "opacity-40"
                      }`}
                    />
                  ))}
                  {statusText && (
                    <span className="ml-1.5 text-[11px] font-medium text-white/75">
                      {statusText}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Title, Artist, Like & Playlist Action */}
            <div className="flex w-full max-w-md items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-xl font-extrabold tracking-tight">
                  {currentTrack.title}
                </h2>
                <p className="truncate text-sm text-white/70">{currentTrack.artist}</p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void toggleFavorite(currentTrack)}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20"
                  aria-label="Favorite"
                >
                  <Heart
                    className={`h-5 w-5 ${isLiked ? "fill-rose-500 text-rose-500" : ""}`}
                  />
                </button>
                <button
                  type="button"
                  onClick={onOpenPlaylistModal}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20"
                  aria-label="Add to playlist"
                >
                  <ListMusic className="h-5 w-5" />
                </button>
                {downloadsEnabled && (
                  <button
                    type="button"
                    disabled={isOffline || dlJob?.status === "DOWNLOADING"}
                    onClick={() => void downloadTrackOffline(currentTrack)}
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20 disabled:opacity-60"
                    aria-label="Download offline"
                  >
                    {isOffline ? (
                      <Check className="h-5 w-5 text-emerald-400" />
                    ) : (
                      <Download className="h-5 w-5" />
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Interactive Progress Scrubber */}
            <div className="w-full max-w-md space-y-1.5">
              <div
                ref={scrubberRef}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  updateScrubFromClientX(e.clientX, false);
                }}
                onPointerMove={(e) => {
                  if (draggingPct !== null) updateScrubFromClientX(e.clientX, false);
                }}
                onPointerUp={(e) => {
                  if (draggingPct !== null) updateScrubFromClientX(e.clientX, true);
                }}
                className="relative flex h-6 cursor-pointer items-center"
              >
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/20">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${progressPct}%`,
                      background: `linear-gradient(90deg, ${artTheme.primaryAccent}, ${artTheme.secondaryAccent})`,
                    }}
                  />
                </div>
                <div
                  className="absolute h-4 w-4 -translate-x-1/2 rounded-full bg-white shadow-lg"
                  style={{ left: `${progressPct}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] font-medium text-white/65">
                <span>
                  {formatMs(
                    draggingPct !== null && durationMs > 0
                      ? (draggingPct / 100) * durationMs
                      : positionMs,
                  )}
                </span>
                <span>{formatMs(durationMs)}</span>
              </div>
            </div>

            {/* Transport Controls */}
            <div className="flex w-full max-w-md items-center justify-between">
              <button
                type="button"
                onClick={toggleShuffle}
                aria-label={shuffle ? "Disable shuffle" : "Enable shuffle"}
                className={`flex h-10 w-10 items-center justify-center rounded-full transition ${
                  shuffle ? "bg-white/20 text-[var(--mf-tertiary)]" : "text-white/60 hover:text-white"
                }`}
              >
                <Shuffle className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => seekBy(-10_000)}
                aria-label="Rewind 10 seconds"
                className="flex h-10 w-10 items-center justify-center rounded-full text-white/75 hover:bg-white/10"
                title="Rewind 10s"
              >
                <RotateCcw className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => void skipPrevious()}
                aria-label="Previous track"
                className="flex h-12 w-12 items-center justify-center rounded-full text-white hover:bg-white/10"
              >
                <SkipBack className="h-6 w-6 fill-current" />
              </button>

              <button
                type="button"
                onClick={() => void togglePlayPause()}
                aria-label={isPlaying ? "Pause" : "Play"}
                className="flex h-16 w-16 items-center justify-center rounded-full text-black shadow-2xl transition active:scale-95"
                style={{ backgroundColor: "#ffffff" }}
              >
                {isPlaying ? (
                  <Pause className="h-7 w-7 fill-current" />
                ) : (
                  <Play className="h-7 w-7 translate-x-[2px] fill-current" />
                )}
              </button>

              <button
                type="button"
                onClick={() => void skipNext()}
                aria-label="Next track"
                className="flex h-12 w-12 items-center justify-center rounded-full text-white hover:bg-white/10"
              >
                <SkipForward className="h-6 w-6 fill-current" />
              </button>

              <button
                type="button"
                onClick={() => seekBy(10_000)}
                aria-label="Forward 10 seconds"
                className="flex h-10 w-10 items-center justify-center rounded-full text-white/75 hover:bg-white/10"
                title="Forward 10s"
              >
                <RotateCw className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={cycleRepeat}
                aria-label={`Repeat mode: ${repeatMode.toLowerCase()}`}
                className={`flex h-10 w-10 items-center justify-center rounded-full transition ${
                  repeatMode !== "OFF" ? "bg-white/20 text-[var(--mf-tertiary)]" : "text-white/60 hover:text-white"
                }`}
              >
                {repeatMode === "ONE" ? <Repeat1 className="h-4 w-4" /> : <Repeat className="h-4 w-4" />}
              </button>
            </div>
          </div>
          </div>
        )}

        {visibleTab === "lyrics" && (
          <div className="my-2 flex-1 overflow-y-auto rounded-3xl border border-white/10 bg-black/25 p-5 backdrop-blur-md">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-white/70">
                <Mic2 className="h-4 w-4" />
                <span>{lyrics?.source && lyrics.source !== "None" ? lyrics.source : "Lyrics"}</span>
              </div>
              <span className="text-[11px] text-white/50">{currentTrack.title}</span>
            </div>

            {lyricsLoading ? (
              <p className="py-12 text-center text-sm text-white/60">Fetching lyrics…</p>
            ) : parsedLrc.length > 0 ? (
              <div className="space-y-3 py-2">
                {parsedLrc.map((line, i) => {
                  const active = i === activeLrcIndex;
                  return (
                    <button
                      key={`${line.timeMs}_${i}`}
                      type="button"
                      onClick={() => seekTo(line.timeMs)}
                      className={`block w-full text-left text-base leading-snug transition ${
                        active
                          ? "scale-[1.02] font-extrabold text-white"
                          : "font-medium text-white/45 hover:text-white/80"
                      }`}
                    >
                      {line.text}
                    </button>
                  );
                })}
              </div>
            ) : lyrics?.plainText ? (
              <pre className="whitespace-pre-wrap font-sans text-sm leading-7 text-white/85">
                {lyrics.plainText}
              </pre>
            ) : (
              <p className="py-12 text-center text-sm text-white/55">
                No lyrics found for this track yet.
              </p>
            )}
          </div>
        )}

        {visibleTab === "queue" && (
          <div className="my-2 flex-1 overflow-y-auto rounded-3xl border border-white/10 bg-black/25 p-4 backdrop-blur-md">
            <p className="mb-3 text-xs font-bold tracking-wider text-white/60 uppercase">
              Up Next Queue ({queue.length})
            </p>
            <div className="space-y-2">
              {queue.map((item, idx) => {
                const active = idx === currentIndex;
                return (
                  <div
                    key={`${item.songId}_${idx}`}
                    className={`flex items-center justify-between gap-3 rounded-2xl p-2.5 transition ${
                      active ? "bg-white/15 ring-1 ring-white/30" : "bg-white/5 hover:bg-white/10"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void jumpToQueueIndex(idx)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.artworkUrl || "/icons/icon-192.png"}
                        alt={item.title}
                        className="h-10 w-10 shrink-0 rounded-xl object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold">{item.title}</p>
                        <p className="truncate text-[11px] text-white/65">{item.artist}</p>
                      </div>
                    </button>
                    {!active && (
                      <button
                        type="button"
                        onClick={() => removeFromQueue(idx)}
                        aria-label={`Remove ${item.title} from queue`}
                        className="rounded-lg p-1.5 text-white/50 hover:bg-white/10 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {visibleTab === "eq" && (
          <div className="my-2 flex-1 space-y-4 overflow-y-auto rounded-3xl border border-white/10 bg-black/25 p-5 backdrop-blur-md">
            <div className="flex items-center gap-2 text-xs font-bold text-white/75">
              <Sliders className="h-4 w-4" />
              <span>5-Band Web Audio Equalizer & Effects</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {(Object.keys(EQ_PRESETS) as EqualizerPresetName[]).map((key) => {
                const preset = EQ_PRESETS[key];
                const selected = preferences.equalizerPreset === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => void updatePreferences({ equalizerPreset: key })}
                    className={`rounded-2xl border px-3 py-3 text-left transition ${
                      selected
                        ? "border-white bg-white/20 font-bold"
                        : "border-white/10 bg-white/5 text-white/75 hover:bg-white/10"
                    }`}
                  >
                    <p className="text-xs font-bold">{preset.label}</p>
                    <p className="mt-0.5 text-[10px] text-white/60">
                      {preset.gains.map((g) => (g >= 0 ? `+${g}` : g)).join(" / ")} dB
                    </p>
                  </button>
                );
              })}
            </div>
            <div className="space-y-2 pt-2">
              <button
                type="button"
                onClick={() => void updatePreferences({ skipSilence: !preferences.skipSilence })}
                className="flex w-full items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-xs font-bold"
              >
                <span>Skip Silence</span>
                <span className={preferences.skipSilence ? "text-emerald-400" : "text-white/50"}>
                  {preferences.skipSilence ? "ON" : "OFF"}
                </span>
              </button>
              <button
                type="button"
                onClick={() =>
                  void updatePreferences({ volumeNormalization: !preferences.volumeNormalization })
                }
                className="flex w-full items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-xs font-bold"
              >
                <span>Volume Normalization (Compressor)</span>
                <span
                  className={preferences.volumeNormalization ? "text-emerald-400" : "text-white/50"}
                >
                  {preferences.volumeNormalization ? "ON" : "OFF"}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
