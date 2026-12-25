"use client";

import { Heart, Loader2, Music2, Pause, Play, SkipForward } from "lucide-react";
import { useMusic } from "@/context/MusicContext";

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
      className="mf-glass-high fixed inset-x-3 bottom-[calc(5.5rem_+_var(--mf-safe-bottom))] z-30 cursor-pointer overflow-hidden rounded-2xl transition active:scale-[0.99] md:inset-x-auto md:right-6 md:bottom-5 md:left-[268px]"
      style={{
        boxShadow: isPlaying
          ? "inset 0 1px 0 rgba(255,255,255,0.22), 0 18px 46px rgba(0,0,0,0.65), 0 0 28px rgba(124,108,255,0.26)"
          : "inset 0 1px 0 rgba(255,255,255,0.16), 0 14px 36px rgba(0,0,0,0.55)",
      }}
    >
      {/* Top hairline progress / loading bar */}
      <div className="h-[2.5px] w-full overflow-hidden bg-white/10">
        {isLoading ? (
          <div className="h-full w-1/2 animate-pulse rounded-full bg-gradient-to-r from-[var(--mf-accent)] via-[var(--mf-tertiary)] to-[var(--mf-accent)]" />
        ) : (
          <div
            className="h-full rounded-full bg-gradient-to-r from-[var(--mf-accent)] to-[var(--mf-tertiary)] transition-[width] duration-200"
            style={{ width: `${progressPct}%` }}
          />
        )}
      </div>

      <div className="flex h-[58px] items-center justify-between gap-3 px-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-white/5">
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
            <p className="truncate text-xs font-bold text-[var(--mf-text)]">{currentTrack.title}</p>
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

        <div className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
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
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--mf-accent)] text-white shadow-lg shadow-indigo-500/30 transition hover:brightness-110"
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
            className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--mf-text-secondary)] transition hover:bg-white/10"
            aria-label="Next track"
          >
            <SkipForward className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
