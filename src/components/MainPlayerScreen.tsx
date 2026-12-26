"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Columns2,
  Download,
  Heart,
  ListMusic,
  ListPlus,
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
  Timer,
  Trash2,
} from "lucide-react";
import { useMusic } from "@/context/MusicContext";
import { extractArtworkColors, type DynamicArtworkTheme } from "@/lib/artworkColors";
import { cleanRichText } from "@/lib/textFormat";
import type { LyricsPayload } from "@/lib/types";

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

type DesktopPanelMode = "split" | "lyrics" | "queue";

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
    preferences,
    sleepRemainingSec,
    visualizerBars,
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
    setPodcastSpeed,
    isFeatureEnabled,
  } = useMusic();

  const [tab, setTab] = useState<"player" | "queue" | "lyrics">("player");
  const [desktopPanel, setDesktopPanel] = useState<DesktopPanelMode>("split");
  const lyricsEnabled = isFeatureEnabled("lyrics");
  const downloadsEnabled = isFeatureEnabled("downloads");
  const visibleTab = tab === "lyrics" && !lyricsEnabled ? "player" : tab;
  const visibleDesktopPanel: DesktopPanelMode = !lyricsEnabled
    ? "queue"
    : desktopPanel;

  const [artTheme, setArtTheme] = useState<DynamicArtworkTheme>({
    primaryAccent: "#7C6CFF",
    secondaryAccent: "#22D3EE",
    atmosphericBg: "rgb(20, 20, 36)",
  });
  const [lyricsState, setLyricsState] = useState<LyricsPayload | null>(null);
  const [draggingPct, setDraggingPct] = useState<number | null>(null);
  const [autoScrollPaused, setAutoScrollPaused] = useState(false);

  const mobileLyricsRef = useRef<HTMLDivElement | null>(null);
  const desktopLyricsRef = useRef<HTMLDivElement | null>(null);
  const mobileLineRefs = useRef<Map<number, HTMLButtonElement | null>>(new Map());
  const desktopLineRefs = useRef<Map<number, HTMLButtonElement | null>>(new Map());
  const manualPauseUntilRef = useRef<number>(0);
  const pauseResetTimerRef = useRef<number | null>(null);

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
    if (!open || !currentTrack || currentTrack.mediaKind === "podcast") return;
    let alive = true;
    const songId = currentTrack.songId;
    fetch(
      `/api/yt/lyrics?videoId=${encodeURIComponent(songId)}&title=${encodeURIComponent(currentTrack.title)}&artist=${encodeURIComponent(currentTrack.artist)}`,
    )
      .then((r) => r.json())
      .then((d: { lyrics?: LyricsPayload | null }) => {
        if (!alive) return;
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

  const scrollActiveLyric = useCallback((behavior: ScrollBehavior = "smooth") => {
    if (activeLrcIndex < 0) return;

    const scrollInside = (
      container: HTMLDivElement | null,
      lineMap: Map<number, HTMLButtonElement | null>,
    ) => {
      if (!container || container.clientHeight <= 0) return;
      const lineEl = lineMap.get(activeLrcIndex);
      if (!lineEl) return;
      const top =
        lineEl.offsetTop - container.clientHeight / 2 + lineEl.clientHeight / 2;
      container.scrollTo({
        top: Math.max(0, top),
        behavior,
      });
    };

    scrollInside(mobileLyricsRef.current, mobileLineRefs.current);
    scrollInside(desktopLyricsRef.current, desktopLineRefs.current);
  }, [activeLrcIndex]);

  const noteUserLyricScroll = useCallback(() => {
    manualPauseUntilRef.current = Date.now() + 4_000;
    setAutoScrollPaused(true);
    if (pauseResetTimerRef.current) window.clearTimeout(pauseResetTimerRef.current);
    pauseResetTimerRef.current = window.setTimeout(() => {
      manualPauseUntilRef.current = 0;
      setAutoScrollPaused(false);
    }, 4_050);
  }, []);

  // Auto-scroll synced lyrics whenever the active line advances (unless user just scrolled manually)
  useEffect(() => {
    if (!open || activeLrcIndex < 0) return;
    if (Date.now() < manualPauseUntilRef.current) return;
    scrollActiveLyric("smooth");
  }, [open, activeLrcIndex, visibleTab, visibleDesktopPanel, scrollActiveLyric]);

  // Reset manual scroll pause when track changes
  useEffect(() => {
    manualPauseUntilRef.current = 0;
    if (pauseResetTimerRef.current) {
      window.clearTimeout(pauseResetTimerRef.current);
      pauseResetTimerRef.current = null;
    }
    const id = window.requestAnimationFrame(() => {
      setAutoScrollPaused(false);
      mobileLyricsRef.current?.scrollTo({ top: 0 });
      desktopLyricsRef.current?.scrollTo({ top: 0 });
    });
    return () => window.cancelAnimationFrame(id);
  }, [currentTrack?.songId]);

  useEffect(() => {
    return () => {
      if (pauseResetTimerRef.current) window.clearTimeout(pauseResetTimerRef.current);
    };
  }, []);

  // Desktop keyboard shortcuts when player overlay is open
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) {
        return;
      }
      if (e.key === " " || e.code === "Space") {
        e.preventDefault();
        void togglePlayPause();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (e.shiftKey) void skipPrevious();
        else seekBy(-10_000);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (e.shiftKey) void skipNext();
        else seekBy(10_000);
      } else if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose, seekBy, skipNext, skipPrevious, togglePlayPause]);

  if (!open || !currentTrack) return null;

  const isPodcast = currentTrack.mediaKind === "podcast";
  const skipBackMs = isPodcast ? -15_000 : -10_000;
  const skipFwdMs = isPodcast ? 30_000 : 10_000;
  const skipBackLabel = isPodcast ? "15s" : "10s";
  const skipFwdLabel = isPodcast ? "30s" : "10s";
  const currentPodSpeed = preferences.podcastSpeed ?? 1;

  const isLiked = favoriteIds.has(currentTrack.songId);
  const isOffline = offlineTracks.some((o) => o.songId === currentTrack.songId);
  const dlJob = downloadJobs[currentTrack.songId];
  const progressPct =
    draggingPct !== null
      ? draggingPct
      : durationMs > 0
        ? Math.min(100, Math.max(0, (positionMs / durationMs) * 100))
        : 0;

  const upcomingTracks = queue
    .map((track, idx) => ({ track, idx }))
    .slice(Math.max(0, currentIndex + 1), Math.max(0, currentIndex + 1) + 4);

  const updateScrubFromElement = (
    el: HTMLDivElement,
    clientX: number,
    commit: boolean,
  ) => {
    if (durationMs <= 0) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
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

  const renderLyricsBody = (
    containerRef: React.RefObject<HTMLDivElement | null>,
    lineMapRef: React.MutableRefObject<Map<number, HTMLButtonElement | null>>,
    largeDesktop: boolean,
  ) => {
    if (isPodcast) {
      return (
        <div
          ref={containerRef}
          className="relative min-h-0 flex-1 space-y-4 overflow-y-auto py-2 pr-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.05] px-4 py-3">
            <div>
              <p className="text-[11px] font-bold tracking-wider text-cyan-300 uppercase">
                {currentTrack.showName || "Podcast Episode"}
              </p>
              {currentTrack.publishedAt && (
                <p className="text-xs text-white/60">Published {currentTrack.publishedAt}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => seekTo(0)}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-white/20"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Restart 0:00
            </button>
          </div>
          {currentTrack.description ? (
            <p
              className={`whitespace-pre-line leading-relaxed text-white/85 ${
                largeDesktop ? "text-sm xl:text-base" : "text-xs leading-6"
              }`}
            >
              {cleanRichText(currentTrack.description)}
            </p>
          ) : (
            <p className="py-8 text-center text-sm text-white/55">
              No episode notes provided by host.
            </p>
          )}
        </div>
      );
    }
    if (lyricsLoading) {
      return (
        <div className="flex flex-1 items-center justify-center py-12">
          <p className="text-sm text-white/60">Fetching lyrics…</p>
        </div>
      );
    }
    if (parsedLrc.length > 0) {
      return (
        <div
          ref={containerRef}
          onWheel={noteUserLyricScroll}
          onTouchStart={noteUserLyricScroll}
          className={`relative min-h-0 flex-1 overflow-y-auto pr-2 ${
            largeDesktop ? "space-y-3.5 py-6" : "space-y-3 py-4"
          }`}
        >
          {parsedLrc.map((line, i) => {
            const active = i === activeLrcIndex;
            const past = activeLrcIndex >= 0 && i < activeLrcIndex;
            return (
              <button
                key={`${line.timeMs}_${i}`}
                ref={(el) => {
                  lineMapRef.current.set(i, el);
                }}
                type="button"
                onClick={() => {
                  manualPauseUntilRef.current = 0;
                  setAutoScrollPaused(false);
                  seekTo(line.timeMs);
                }}
                className={`group flex w-full items-start gap-3 rounded-2xl px-3 py-2 text-left transition-all duration-300 ${
                  active
                    ? "bg-white/[0.10] text-white shadow-lg ring-1 ring-white/15"
                    : past
                      ? "text-white/35 hover:bg-white/[0.04] hover:text-white/75"
                      : "text-white/60 hover:bg-white/[0.05] hover:text-white/90"
                }`}
              >
                <span
                  className={`mt-1.5 h-4 w-1 shrink-0 rounded-full transition-all duration-300 ${
                    active ? "opacity-100 scale-y-110" : "opacity-0"
                  }`}
                  style={{
                    backgroundColor: artTheme.secondaryAccent,
                    boxShadow: active ? `0 0 12px ${artTheme.secondaryAccent}` : undefined,
                  }}
                />
                <span
                  className={`flex-1 leading-snug transition-all duration-300 ${
                    largeDesktop
                      ? active
                        ? "text-xl font-extrabold tracking-tight xl:text-2xl"
                        : "text-base font-semibold xl:text-lg"
                      : active
                        ? "text-lg font-extrabold tracking-tight"
                        : "text-[15px] font-medium"
                  }`}
                >
                  {line.text}
                </span>
                <span className="mt-1 shrink-0 text-[10px] font-medium tabular-nums text-white/30 opacity-0 transition group-hover:opacity-100">
                  {formatMs(line.timeMs)}
                </span>
              </button>
            );
          })}
        </div>
      );
    }
    if (lyrics?.plainText) {
      return (
        <div
          ref={containerRef}
          className="relative min-h-0 flex-1 overflow-y-auto pr-2"
        >
          <pre
            className={`whitespace-pre-wrap font-sans leading-8 text-white/85 ${
              largeDesktop ? "text-base xl:text-lg" : "text-sm leading-7"
            }`}
          >
            {lyrics.plainText}
          </pre>
        </div>
      );
    }
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 py-12 text-center">
        <Mic2 className="h-8 w-8 text-white/25" />
        <p className="text-sm text-white/55">No lyrics found for this track yet.</p>
      </div>
    );
  };

  return (
    <div
      className="mf-always-dark fixed inset-0 z-50 flex flex-col overflow-hidden text-white transition-colors duration-700"
      style={{
        backgroundColor: artTheme.atmosphericBg,
        backgroundImage: `radial-gradient(65vw 55vh at 18% 22%, ${artTheme.primaryAccent}48, transparent 70%), radial-gradient(60vw 55vh at 84% 78%, ${artTheme.secondaryAccent}2c, transparent 70%)`,
      }}
    >
      {/* Mobile Top Bar (< lg) */}
      <div className="mx-auto grid w-full max-w-4xl grid-cols-[40px_1fr_40px] items-center gap-2 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-2 lg:hidden">
        <button
          type="button"
          onClick={onClose}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20"
          aria-label="Minimize player"
        >
          <ChevronDown className="h-5 w-5" />
        </button>

        <div className="flex min-w-0 justify-center">
          <div className="inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full bg-black/45 p-1 backdrop-blur-md [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {[
              { id: "player" as const, label: "Now Playing" },
              ...(lyricsEnabled
                ? [{ id: "lyrics" as const, label: isPodcast ? "Notes" : "Lyrics" }]
                : []),
              { id: "queue" as const, label: `Queue (${queue.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`shrink-0 rounded-full px-2.5 py-1.5 text-[10.5px] font-bold whitespace-nowrap transition sm:px-3.5 sm:text-[11px] ${
                  visibleTab === t.id ? "bg-white text-black shadow-sm" : "text-white/75 hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenSleepTimer}
          aria-label="Sleep timer"
          className={`relative flex h-10 w-10 items-center justify-center rounded-full transition ${
            sleepRemainingSec !== null ? "bg-white/20 text-white" : "bg-white/10 text-white/80 hover:bg-white/20"
          }`}
        >
          <Timer className="h-4 w-4 shrink-0" />
          {sleepRemainingSec !== null && (
            <span className="absolute -top-1 -right-1 rounded-full bg-[var(--mf-accent)] px-1.5 py-0.5 text-[9px] leading-none font-extrabold text-white shadow">
              {Math.ceil(sleepRemainingSec / 60)}m
            </span>
          )}
        </button>
      </div>

      {/* Laptop / Desktop Studio Stage Header (lg+) */}
      <div className="mx-auto hidden w-full max-w-7xl items-center justify-between gap-4 px-8 pt-5 pb-3 lg:flex xl:px-12">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20"
            aria-label="Minimize player"
            title="Minimize (Esc)"
          >
            <ChevronDown className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-2 rounded-full border border-white/12 bg-black/30 px-3.5 py-1.5 backdrop-blur-md">
            <span
              className={`h-2 w-2 rounded-full ${isPlaying ? "animate-pulse" : "opacity-50"}`}
              style={{ backgroundColor: artTheme.secondaryAccent }}
            />
            <span className="text-[11px] font-extrabold tracking-widest text-white/80 uppercase">
              {statusText || (isPlaying ? "Now Playing · Studio Stage" : "Paused · Studio Stage")}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {lyricsEnabled && (
            <div className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/35 p-1 backdrop-blur-md">
              {[
                { id: "split" as const, label: "Stage Split", icon: Columns2 },
                { id: "lyrics" as const, label: isPodcast ? "Notes" : "Lyrics", icon: Mic2 },
                { id: "queue" as const, label: `Queue (${queue.length})`, icon: ListMusic },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setDesktopPanel(m.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                    visibleDesktopPanel === m.id
                      ? "bg-white text-black shadow-sm"
                      : "text-white/70 hover:text-white"
                  }`}
                >
                  <m.icon className="h-3.5 w-3.5" />
                  <span>{m.label}</span>
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={onOpenPlaylistModal}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-white/20"
            title="Add to or create playlist"
          >
            <ListPlus className="h-4 w-4" />
            <span>Playlist</span>
          </button>

          <button
            type="button"
            onClick={onOpenSleepTimer}
            aria-label="Sleep timer"
            className={`relative inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition ${
              sleepRemainingSec !== null
                ? "border-[var(--mf-accent)]/60 bg-[var(--mf-accent)]/25 text-white"
                : "border-white/15 bg-white/10 text-white/85 hover:bg-white/20"
            }`}
          >
            <Timer className="h-4 w-4 shrink-0" />
            <span>{sleepRemainingSec !== null ? `${Math.ceil(sleepRemainingSec / 60)}m` : "Timer"}</span>
          </button>
        </div>
      </div>

      {/* MOBILE BODY (< lg) */}
      <div
        className="mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col justify-between px-5 lg:hidden"
        style={{ paddingBottom: "calc(1.25rem + var(--mf-safe-bottom))" }}
      >
        {visibleTab === "player" && (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="flex min-h-full flex-col items-center justify-evenly gap-3 py-2">
              <div className="relative flex w-full max-w-[min(280px,38vh)] items-center justify-center sm:max-w-[min(340px,42vh)]">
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

              <div className="w-full max-w-md space-y-1.5">
                <div
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    updateScrubFromElement(e.currentTarget, e.clientX, false);
                  }}
                  onPointerMove={(e) => {
                    if (draggingPct !== null) updateScrubFromElement(e.currentTarget, e.clientX, false);
                  }}
                  onPointerUp={(e) => {
                    if (draggingPct !== null) updateScrubFromElement(e.currentTarget, e.clientX, true);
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
                <div className="flex items-center justify-between text-[11px] font-medium text-white/65">
                  <span className="w-12 tabular-nums">
                    {formatMs(
                      draggingPct !== null && durationMs > 0
                        ? (draggingPct / 100) * durationMs
                        : positionMs,
                    )}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => seekBy(skipBackMs)}
                      aria-label={`Rewind ${skipBackLabel}`}
                      className="inline-flex items-center gap-1 rounded-full bg-white/8 px-2.5 py-1 text-[10px] font-bold text-white/75 transition hover:bg-white/15 hover:text-white"
                      title={`Rewind ${skipBackLabel}`}
                    >
                      <RotateCcw className="h-3 w-3" /> {skipBackLabel}
                    </button>
                    {isPodcast && (
                      <button
                        type="button"
                        onClick={() => {
                          const speeds = [1, 1.25, 1.5, 1.75, 2];
                          const idx = speeds.findIndex((s) => Math.abs(s - currentPodSpeed) < 0.05);
                          const nextSpd = speeds[(idx + 1) % speeds.length];
                          setPodcastSpeed(nextSpd);
                        }}
                        className="rounded-full bg-[var(--mf-accent)]/30 px-2.5 py-1 text-[10px] font-extrabold text-white ring-1 ring-[var(--mf-accent)]/50"
                        title="Tap to cycle podcast playback speed"
                      >
                        {currentPodSpeed}x
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => seekBy(skipFwdMs)}
                      aria-label={`Forward ${skipFwdLabel}`}
                      className="inline-flex items-center gap-1 rounded-full bg-white/8 px-2.5 py-1 text-[10px] font-bold text-white/75 transition hover:bg-white/15 hover:text-white"
                      title={`Forward ${skipFwdLabel}`}
                    >
                      {skipFwdLabel} <RotateCw className="h-3 w-3" />
                    </button>
                  </div>
                  <span className="w-12 text-right tabular-nums">{formatMs(durationMs)}</span>
                </div>
              </div>

              <div className="flex w-full max-w-sm items-center justify-between gap-2 px-1">
                <button
                  type="button"
                  onClick={toggleShuffle}
                  aria-label={shuffle ? "Disable shuffle" : "Enable shuffle"}
                  className={`flex h-10 w-10 items-center justify-center rounded-full transition ${
                    shuffle ? "bg-white/20 text-[var(--mf-tertiary)]" : "text-white/65 hover:text-white"
                  }`}
                >
                  <Shuffle className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => void skipPrevious()}
                  aria-label="Previous track"
                  className="flex h-12 w-12 items-center justify-center rounded-full text-white transition hover:bg-white/10 active:scale-95"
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
                  className="flex h-12 w-12 items-center justify-center rounded-full text-white transition hover:bg-white/10 active:scale-95"
                >
                  <SkipForward className="h-6 w-6 fill-current" />
                </button>

                <button
                  type="button"
                  onClick={cycleRepeat}
                  aria-label={`Repeat mode: ${repeatMode.toLowerCase()}`}
                  title={`Repeat: ${repeatMode === "OFF" ? "Off" : repeatMode === "ALL" ? "All Queue" : "This Song"}`}
                  className={`relative flex h-10 w-10 items-center justify-center rounded-full transition ${
                    repeatMode !== "OFF"
                      ? "bg-white/20 text-[var(--mf-tertiary)] ring-1 ring-[var(--mf-tertiary)]/50"
                      : "text-white/65 hover:text-white"
                  }`}
                >
                  {repeatMode === "ONE" ? <Repeat1 className="h-4 w-4" /> : <Repeat className="h-4 w-4" />}
                  {repeatMode === "ALL" && (
                    <span className="absolute -bottom-0.5 rounded-full bg-[var(--mf-tertiary)] px-1 text-[8px] leading-tight font-black text-black">
                      ALL
                    </span>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {visibleTab === "lyrics" && (
          <div className="my-2 flex min-h-0 flex-1 flex-col rounded-3xl border border-white/10 bg-black/25 p-5 backdrop-blur-md">
            <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-white/75">
                <Mic2 className="h-4 w-4" />
                <span>
                  {isPodcast
                    ? "Episode Notes"
                    : lyrics?.source && lyrics.source !== "None"
                      ? lyrics.source
                      : "Lyrics"}
                </span>
              </div>
              {parsedLrc.length > 0 && autoScrollPaused ? (
                <button
                  type="button"
                  onClick={() => {
                    manualPauseUntilRef.current = 0;
                    setAutoScrollPaused(false);
                    scrollActiveLyric("smooth");
                  }}
                  className="rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-bold text-white"
                >
                  Sync to lyric
                </button>
              ) : (
                <span className="max-w-[50%] truncate text-[11px] text-white/50">{currentTrack.title}</span>
              )}
            </div>
            {renderLyricsBody(mobileLyricsRef, mobileLineRefs, false)}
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
      </div>

      {/* LAPTOP / DESKTOP CREATIVE STUDIO STAGE (lg+) */}
      <div className="mx-auto hidden min-h-0 w-full max-w-7xl flex-1 grid-cols-12 items-stretch gap-8 px-8 pb-5 lg:grid xl:gap-12 xl:px-12 xl:pb-8">
        {/* Left Stage: Artwork Halo + Spectrum + Metadata + Transport */}
        <div className="col-span-5 flex min-h-0 flex-col items-center justify-center gap-3.5 overflow-y-auto py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden xl:gap-5">
          {/* Dynamic Vinyl/Aura Artwork Showcase */}
          <div className="relative flex w-full max-w-[min(310px,33vh)] items-center justify-center xl:max-w-[min(380px,40vh)]">
            <div
              className="pointer-events-none absolute -inset-8 rounded-[48px] blur-3xl transition-all duration-700"
              style={{
                background: `radial-gradient(circle, ${artTheme.primaryAccent}99, ${artTheme.secondaryAccent}33 55%, transparent 75%)`,
                opacity: isPlaying ? 0.8 : 0.35,
                transform: isPlaying ? "scale(1.04)" : "scale(0.95)",
              }}
            />
            <div className="relative aspect-square w-full overflow-hidden rounded-[28px] border border-white/18 bg-white/5 shadow-[0_32px_80px_-16px_rgba(0,0,0,0.85)]">
              {currentTrack.artworkUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={currentTrack.artworkUrl}
                  alt={currentTrack.title}
                  className={`h-full w-full object-cover transition-transform duration-700 ${
                    isPlaying ? "scale-100" : "scale-[0.96]"
                  }`}
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  <Music2 className="h-24 w-24 text-white/45" />
                </div>
              )}
              <div className="pointer-events-none absolute inset-0 rounded-[28px] ring-1 ring-inset ring-white/15" />
            </div>
          </div>

          {/* Reactive Spectrum Bars */}
          <div className="flex h-9 w-full max-w-md items-end justify-center gap-1.5 px-2">
            {visualizerBars.map((v, i) => (
              <div
                key={i}
                className="w-1.5 flex-1 max-w-[8px] rounded-full transition-[height] duration-75"
                style={{
                  height: `${Math.max(4, Math.round((isPlaying ? v : 0.08) * 34))}px`,
                  background: `linear-gradient(to top, ${artTheme.primaryAccent}, ${artTheme.secondaryAccent})`,
                  opacity: isPlaying ? 0.92 : 0.35,
                }}
              />
            ))}
          </div>

          {/* Title, Artist & Action Row */}
          <div className="flex w-full max-w-md items-center justify-between gap-4">
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-2xl font-black tracking-tight xl:text-[26px]">
                {currentTrack.title}
              </h2>
              <p className="mt-0.5 truncate text-sm font-medium text-white/70">
                {currentTrack.artist}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => void toggleFavorite(currentTrack)}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/12 bg-white/10 transition hover:bg-white/20"
                aria-label="Favorite"
                title={isLiked ? "Remove from Favorites" : "Add to Favorites"}
              >
                <Heart
                  className={`h-5 w-5 ${isLiked ? "fill-rose-500 text-rose-500" : ""}`}
                />
              </button>
              <button
                type="button"
                onClick={onOpenPlaylistModal}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/12 bg-white/10 transition hover:bg-white/20"
                aria-label="Add to playlist"
                title="Add to / Create Playlist"
              >
                <ListPlus className="h-5 w-5" />
              </button>
              {downloadsEnabled && (
                <button
                  type="button"
                  disabled={isOffline || dlJob?.status === "DOWNLOADING"}
                  onClick={() => void downloadTrackOffline(currentTrack)}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-white/12 bg-white/10 transition hover:bg-white/20 disabled:opacity-60"
                  aria-label="Download offline"
                  title={isOffline ? "Saved offline" : "Download offline"}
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

          {/* Desktop Interactive Scrubber */}
          <div className="w-full max-w-md space-y-2">
            <div
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                updateScrubFromElement(e.currentTarget, e.clientX, false);
              }}
              onPointerMove={(e) => {
                if (draggingPct !== null) updateScrubFromElement(e.currentTarget, e.clientX, false);
              }}
              onPointerUp={(e) => {
                if (draggingPct !== null) updateScrubFromElement(e.currentTarget, e.clientX, true);
              }}
              className="group relative flex h-6 cursor-pointer items-center"
            >
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/20 transition-all group-hover:h-2">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${progressPct}%`,
                    background: `linear-gradient(90deg, ${artTheme.primaryAccent}, ${artTheme.secondaryAccent})`,
                  }}
                />
              </div>
              <div
                className="absolute h-4 w-4 -translate-x-1/2 rounded-full bg-white shadow-lg transition-transform group-hover:scale-110"
                style={{ left: `${progressPct}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-xs font-medium text-white/65">
              <span className="w-12 tabular-nums">
                {formatMs(
                  draggingPct !== null && durationMs > 0
                    ? (draggingPct / 100) * durationMs
                    : positionMs,
                )}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => seekBy(skipBackMs)}
                  className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold text-white/80 transition hover:bg-white/20 hover:text-white"
                  title={`Rewind ${skipBackLabel} (Left Arrow)`}
                >
                  <RotateCcw className="h-3 w-3" /> {skipBackLabel}
                </button>
                {isPodcast && (
                  <div className="inline-flex items-center gap-1 rounded-full bg-black/40 p-0.5 ring-1 ring-white/15">
                    {[1, 1.25, 1.5, 2].map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => setPodcastSpeed(spd)}
                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold transition ${
                          Math.abs(currentPodSpeed - spd) < 0.05
                            ? "bg-white text-black"
                            : "text-white/70 hover:text-white"
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => seekBy(skipFwdMs)}
                  className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold text-white/80 transition hover:bg-white/20 hover:text-white"
                  title={`Forward ${skipFwdLabel} (Right Arrow)`}
                >
                  {skipFwdLabel} <RotateCw className="h-3 w-3" />
                </button>
              </div>
              <span className="w-12 text-right tabular-nums">{formatMs(durationMs)}</span>
            </div>
          </div>

          {/* Desktop Pro Transport Deck */}
          <div className="flex w-full max-w-sm items-center justify-between gap-3">
            <button
              type="button"
              onClick={toggleShuffle}
              aria-label={shuffle ? "Disable shuffle" : "Enable shuffle"}
              className={`flex h-10 w-10 items-center justify-center rounded-full transition ${
                shuffle ? "bg-white/20 text-[var(--mf-tertiary)]" : "text-white/65 hover:bg-white/10 hover:text-white"
              }`}
            >
              <Shuffle className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => void skipPrevious()}
              aria-label="Previous track"
              title="Previous (Shift+Left)"
              className="flex h-12 w-12 items-center justify-center rounded-full text-white transition hover:bg-white/10 active:scale-95"
            >
              <SkipBack className="h-6 w-6 fill-current" />
            </button>

            <button
              type="button"
              onClick={() => void togglePlayPause()}
              aria-label={isPlaying ? "Pause" : "Play"}
              title="Play/Pause (Space)"
              className="flex h-[68px] w-[68px] items-center justify-center rounded-full text-black shadow-2xl transition hover:scale-105 active:scale-95"
              style={{
                backgroundColor: "#ffffff",
                boxShadow: `0 12px 40px -8px ${artTheme.primaryAccent}aa`,
              }}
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
              title="Next (Shift+Right)"
              className="flex h-12 w-12 items-center justify-center rounded-full text-white transition hover:bg-white/10 active:scale-95"
            >
              <SkipForward className="h-6 w-6 fill-current" />
            </button>

            <button
              type="button"
              onClick={cycleRepeat}
              aria-label={`Repeat mode: ${repeatMode.toLowerCase()}`}
              title={`Repeat: ${repeatMode === "OFF" ? "Off" : repeatMode === "ALL" ? "All Queue" : "This Song"}`}
              className={`relative flex h-10 w-10 items-center justify-center rounded-full transition ${
                repeatMode !== "OFF"
                  ? "bg-white/20 text-[var(--mf-tertiary)] ring-1 ring-[var(--mf-tertiary)]/50"
                  : "text-white/65 hover:bg-white/10 hover:text-white"
              }`}
            >
              {repeatMode === "ONE" ? <Repeat1 className="h-4 w-4" /> : <Repeat className="h-4 w-4" />}
              {repeatMode === "ALL" && (
                <span className="absolute -bottom-0.5 rounded-full bg-[var(--mf-tertiary)] px-1 text-[8px] leading-tight font-black text-black">
                  ALL
                </span>
              )}
            </button>
          </div>

          <p className="text-[10.5px] font-medium tracking-wide text-white/35">
            Space Play/Pause · ←/→ Seek 10s · Shift+←/→ Skip · Esc Minimize
          </p>
        </div>

        {/* Right Stage: Frosted Lyrics + Live Queue Studio Panel */}
        <div className="col-span-7 flex min-h-0 flex-col py-2">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[30px] border border-white/12 bg-black/30 shadow-2xl backdrop-blur-2xl">
            {visibleDesktopPanel === "queue" ? (
              <div className="flex min-h-0 flex-1 flex-col p-6">
                <div className="mb-4 flex shrink-0 items-center justify-between">
                  <div>
                    <p className="text-xs font-extrabold tracking-widest text-white/55 uppercase">
                      Up Next Queue
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-white">
                      {queue.length} track{queue.length === 1 ? "" : "s"} lined up
                    </p>
                  </div>
                  {lyricsEnabled && (
                    <button
                      type="button"
                      onClick={() => setDesktopPanel("split")}
                      className="rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-bold text-white/80 transition hover:bg-white/20 hover:text-white"
                    >
                      Back to Stage
                    </button>
                  )}
                </div>

                <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                  {queue.map((item, idx) => {
                    const active = idx === currentIndex;
                    return (
                      <div
                        key={`${item.songId}_${idx}`}
                        className={`flex items-center justify-between gap-3 rounded-2xl p-3 transition ${
                          active
                            ? "bg-white/15 ring-1 ring-white/30"
                            : "bg-white/[0.04] hover:bg-white/[0.09]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => void jumpToQueueIndex(idx)}
                          className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
                        >
                          <span className="w-5 text-center text-xs font-bold tabular-nums text-white/40">
                            {idx + 1}
                          </span>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={item.artworkUrl || "/icons/icon-192.png"}
                            alt={item.title}
                            className="h-11 w-11 shrink-0 rounded-xl object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold">{item.title}</p>
                            <p className="truncate text-xs text-white/65">{item.artist}</p>
                          </div>
                          {active && (
                            <span
                              className="rounded-full px-2.5 py-0.5 text-[10px] font-black text-black"
                              style={{ backgroundColor: artTheme.secondaryAccent }}
                            >
                              PLAYING
                            </span>
                          )}
                        </button>
                        {!active && (
                          <button
                            type="button"
                            onClick={() => removeFromQueue(idx)}
                            aria-label={`Remove ${item.title} from queue`}
                            className="rounded-xl p-2 text-white/45 hover:bg-white/10 hover:text-rose-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <>
                {/* Top/Main Synced Lyrics Pane */}
                <div className="flex min-h-0 flex-1 flex-col px-7 pt-6 pb-4">
                  <div className="mb-3 flex shrink-0 items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-white/75">
                      <Mic2 className="h-4 w-4" style={{ color: artTheme.secondaryAccent }} />
                      <span>
                        {isPodcast
                          ? "Episode Notes & Overview"
                          : lyrics?.source && lyrics.source !== "None"
                            ? lyrics.source
                            : "Synced Lyrics"}
                      </span>
                      {!isPodcast && parsedLrc.length > 0 && (
                        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-white/65">
                          Live Auto-Scroll · Click line to seek
                        </span>
                      )}
                    </div>
                    {parsedLrc.length > 0 && autoScrollPaused && (
                      <button
                        type="button"
                        onClick={() => {
                          manualPauseUntilRef.current = 0;
                          setAutoScrollPaused(false);
                          scrollActiveLyric("smooth");
                        }}
                        className="rounded-full bg-white px-3 py-1 text-[11px] font-extrabold text-black shadow transition hover:brightness-95"
                      >
                        Resume Sync
                      </button>
                    )}
                  </div>

                  {renderLyricsBody(desktopLyricsRef, desktopLineRefs, true)}
                </div>

                {/* Bottom Interactive "Coming Up Next" Dock in Split Mode */}
                {visibleDesktopPanel === "split" && (
                  <div className="shrink-0 border-t border-white/10 bg-white/[0.03] px-7 py-4">
                    <div className="mb-2.5 flex items-center justify-between">
                      <span className="text-[11px] font-extrabold tracking-widest text-white/55 uppercase">
                        Coming Up Next
                      </span>
                      <button
                        type="button"
                        onClick={() => setDesktopPanel("queue")}
                        className="text-xs font-bold text-white/75 transition hover:text-white"
                      >
                        Full Queue ({queue.length}) →
                      </button>
                    </div>

                    {upcomingTracks.length > 0 ? (
                      <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-2">
                        {upcomingTracks.slice(0, 4).map(({ track, idx }) => (
                          <button
                            key={`${track.songId}_${idx}`}
                            type="button"
                            onClick={() => void jumpToQueueIndex(idx)}
                            className="flex min-w-0 items-center gap-3 rounded-2xl border border-white/8 bg-white/[0.05] p-2.5 text-left transition hover:border-white/20 hover:bg-white/[0.11]"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={track.artworkUrl || "/icons/icon-192.png"}
                              alt={track.title}
                              className="h-10 w-10 shrink-0 rounded-xl object-cover"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-bold text-white">
                                {track.title}
                              </p>
                              <p className="truncate text-[11px] text-white/60">
                                {track.artist}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-white/50">
                        End of queue — tap Next or enable Repeat to keep playing.
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
