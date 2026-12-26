"use client";

import { Heart, Loader2, Maximize2, Music2, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { useMusic } from "@/context/MusicContext";

function formatShortMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0:00";
  const sec = Math.floor(ms / 1000);
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function MiniPlayer({ onExpand }: { onExpand: () => void }) {
  const {
    currentTrack,
    isPlaying,
    playbackStatus,
    positionMs,
    durationMs,
    favoriteIds,
    togglePlayPause,
    skipNext,
    skipPrevious,
    toggleFavorite,
  } = useMusic();

  if (!currentTrack) return null;

  const isLoading =
    playbackStatus === "EXTRACTING" ||
    playbackStatus === "PREPARING" ||
    playbackStatus === "BUFFERING" ||
    playbackStatus === "RESTORING";

  const progressPct = durationMs > 0 ? Math.min(100, Math.max(0, (positionMs / durationMs) * 100)) : 0;
  const liked = favoriteIds.has(currentTrack.songId);

  return (
    <div
      onClick={onExpand}
      className="mf-glass-high mf-mini-player-shadow fixed inset-x-3 bottom-[calc(5.15rem_+_var(--mf-safe-bottom))] z-30 cursor-pointer overflow-hidden rounded-2xl transition active:scale-[0.99] md:inset-x-auto md:right-6 md:bottom-5 md:left-[268px] md:rounded-3xl"
    >
      {/* Top hairline progress / loading bar */}
      <div className="h-[2.5px] w-full overflow-hidden bg-[var(--mf-border)]">
        {isLoading ? (
          <div className="h-full w-1/2 animate-pulse rounded-full bg-gradient-to-r from-[var(--mf-accent)] via-[var(--mf-tertiary)] to-[var(--mf-accent)]" />
        ) : (
          <div
            className="h-full rounded-full bg-gradient-to-r from-[var(--mf-accent)] to-[var(--mf-tertiary)] transition-[width] duration-200"
            style={{ width: `${progressPct}%` }}
          />
        )}
      </div>

      <div className="flex h-[58px] items-center justify-between gap-3 px-3 md:h-[66px] md:px-4">
        {/* Left: Artwork + Track Info */}
        <div className="flex min-w-0 flex-1 items-center gap-3 md:max-w-[36%]">
          <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-white/5 shadow-md">
            {currentTrack.artworkUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={currentTrack.artworkUrl}
                alt={currentTrack.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[var(--mf-accent)]">
                <Music2 className="h-5 w-5" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold text-[var(--mf-text)] md:text-[13px]">
              {currentTrack.title}
            </p>
            <p className="truncate text-[11px] text-[var(--mf-text-secondary)]">
              {isLoading
                ? playbackStatus === "EXTRACTING"
                  ? "Extracting anti-bot audio…"
                  : playbackStatus === "BUFFERING"
                    ? "Buffering…"
                    : "Preparing audio…"
                : playbackStatus === "ERROR"
                  ? "Playback error — skipping…"
                  : currentTrack.artist}
            </p>
          </div>
        </div>

        {/* Desktop Center: Full Transport + Time Pill */}
        <div
          className="hidden flex-1 flex-col items-center justify-center gap-1 md:flex"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void skipPrevious()}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--mf-text-secondary)] transition hover:bg-white/10 hover:text-[var(--mf-text)]"
              aria-label="Previous track"
            >
              <SkipBack className="h-4 w-4 fill-current" />
            </button>

            <button
              type="button"
              onClick={() => void togglePlayPause()}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--mf-accent)] text-white shadow-lg shadow-indigo-500/30 transition hover:scale-105 hover:brightness-110"
              aria-label={isPlaying ? "Pause" : "Play"}
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 translate-x-[1px] fill-current" />
              )}
            </button>

            <button
              type="button"
              onClick={() => void skipNext()}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--mf-text-secondary)] transition hover:bg-white/10 hover:text-[var(--mf-text)]"
              aria-label="Next track"
            >
              <SkipForward className="h-4 w-4 fill-current" />
            </button>
          </div>
        </div>

        {/* Right Actions: Mobile Transport OR Desktop Time + Like + Expand Stage */}
        <div className="flex shrink-0 items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          {durationMs > 0 && (
            <span className="mr-1 hidden text-[11px] font-semibold tabular-nums text-[var(--mf-text-tertiary)] lg:inline">
              {formatShortMs(positionMs)} / {formatShortMs(durationMs)}
            </span>
          )}

          <button
            type="button"
            onClick={() => void toggleFavorite(currentTrack)}
            className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--mf-text-secondary)] transition hover:bg-white/10"
            aria-label="Toggle favorite"
          >
            <Heart
              className={`h-4 w-4 ${liked ? "fill-[var(--mf-error)] text-[var(--mf-error)]" : ""}`}
            />
          </button>

          <button
            type="button"
            onClick={() => void togglePlayPause()}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--mf-accent)] text-white shadow-lg shadow-indigo-500/30 transition hover:brightness-110 md:hidden"
            aria-label={isPlaying ? "Pause" : "Play"}
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : isPlaying ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="h-4 w-4 translate-x-[1px] fill-current" />
            )}
          </button>

          <button
            type="button"
            onClick={() => void skipNext()}
            className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--mf-text-secondary)] transition hover:bg-white/10 md:hidden"
            aria-label="Next track"
          >
            <SkipForward className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onExpand}
            className="hidden items-center gap-1.5 rounded-full border border-[var(--mf-border)] bg-white/8 px-3 py-1.5 text-[11px] font-bold text-[var(--mf-text)] transition hover:bg-white/15 md:inline-flex"
            title="Open Full Studio Stage"
          >
            <Maximize2 className="h-3.5 w-3.5 text-[var(--mf-accent)]" />
            <span className="hidden lg:inline">Stage</span>
          </button>
        </div>
      </div>
    </div>
  );
}
