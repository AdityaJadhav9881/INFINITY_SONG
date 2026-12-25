"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  ChevronRight,
  Clock,
  CloudDownload,
  CloudOff,
  Flame,
  Heart,
  Megaphone,
  MoreVertical,
  Music2,
  Orbit,
  Play,
  RefreshCw,
  Search,
  Smartphone,
  Sparkles,
  User,
  X,
} from "lucide-react";
import { useMusic } from "@/context/MusicContext";
import type { NavTab, SearchResultItem, Track } from "@/lib/types";

const MIX_CARDS = [
  {
    id: "daily",
    title: "Daily Mix",
    subtitle: "Made for your taste",
    gradient: "from-indigo-500 via-violet-500 to-purple-600",
    query: "",
  },
  {
    id: "focus",
    title: "Focus Mix",
    subtitle: "Deep concentration",
    gradient: "from-sky-500 via-cyan-500 to-teal-500",
    query: "lofi focus study chill beats",
  },
  {
    id: "workout",
    title: "Workout Mix",
    subtitle: "High energy hype",
    gradient: "from-rose-500 via-orange-500 to-amber-500",
    query: "high energy workout hype hits",
  },
  {
    id: "chill",
    title: "Chill Evening",
    subtitle: "Relax & unwind",
    gradient: "from-purple-500 via-fuchsia-500 to-pink-500",
    query: "acoustic chill evening vibes",
  },
  {
    id: "night",
    title: "Night Drive",
    subtitle: "Late night synth",
    gradient: "from-slate-800 via-indigo-900 to-violet-900",
    query: "late night drive synthwave vibes",
  },
];

function getGreeting(): string {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return "Good Morning";
  if (h >= 12 && h < 17) return "Good Afternoon";
  if (h >= 17 && h < 21) return "Good Evening";
  return "Good Night";
}

function formatDurationMs(ms: number): string {
  if (ms <= 0) return "0m";
  const mins = Math.floor(ms / 60_000);
  const hrs = Math.floor(mins / 60);
  if (hrs > 0) return `${hrs}h ${mins % 60}m`;
  if (mins > 0) return `${mins}m`;
  return `${Math.floor(ms / 1000)}s`;
}

export default function HomeScreen({
  onNavigate,
  onOpenPlaylist,
  onOpenContextMenu,
  onLaunchSearchQuery,
}: {
  onNavigate: (tab: NavTab, libraryPresetFilter?: "FAVORITES" | "DOWNLOADS") => void;
  onOpenPlaylist: (playlistId: string) => void;
  onOpenContextMenu: (item: Track | SearchResultItem) => void;
  onLaunchSearchQuery: (query: string) => void;
}) {
  const {
    tracks,
    favoriteIds,
    playlists,
    events,
    offlineTracks,
    preferences,
    notifications,
    clearNotifications,
    currentTrack,
    isPlaying,
    isOnline,
    canInstallPwa,
    installPwa,
    playTrack,
    playQueue,
    webControl,
    isFeatureEnabled,
  } = useMusic();

  const [trending, setTrending] = useState<SearchResultItem[]>([]);
  const [trendingLoading, setTrendingLoading] = useState(true);
  const [trendingError, setTrendingError] = useState<string | null>(null);
  const [showNotifs, setShowNotifs] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [greeting, setGreeting] = useState("Welcome back");

  useEffect(() => {
    void Promise.resolve().then(() => setGreeting(getGreeting()));
  }, []);

  const loadTrending = async () => {
    setTrendingLoading(true);
    setTrendingError(null);
    try {
      const langs = preferences.searchLanguages.join(",");
      const r = await fetch(`/api/yt/trending?langs=${encodeURIComponent(langs)}`);
      const d = (await r.json()) as { ok?: boolean; results?: SearchResultItem[]; error?: string };
      if (!r.ok || !d.results) throw new Error(d.error || "Could not load trending.");
      setTrending(d.results);
    } catch (e) {
      setTrendingError(e instanceof Error ? e.message : "Failed to load trending.");
    } finally {
      setTrendingLoading(false);
    }
  };

  const langsKey = preferences.searchLanguages.join(",");
  useEffect(() => {
    let alive = true;
    fetch(`/api/yt/trending?langs=${encodeURIComponent(langsKey)}`)
      .then(async (r) => {
        const d = (await r.json()) as { ok?: boolean; results?: SearchResultItem[]; error?: string };
        if (!r.ok || !d.results) throw new Error(d.error || "Could not load trending.");
        return d.results;
      })
      .then((res) => {
        if (alive) {
          setTrending(res);
          setTrendingError(null);
          setTrendingLoading(false);
        }
      })
      .catch((e) => {
        if (alive) {
          setTrendingError(e instanceof Error ? e.message : "Failed to load trending.");
          setTrendingLoading(false);
        }
      });
    return () => {
      alive = false;
    };
  }, [langsKey]);

  const recentlyPlayed = useMemo(
    () => [...tracks].filter((t) => t.lastPlayedAt > 0).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt),
    [tracks],
  );

  const favoriteTracks = useMemo(
    () => tracks.filter((t) => favoriteIds.has(t.songId)),
    [favoriteIds, tracks],
  );

  const trackById = useMemo(() => new Map(tracks.map((t) => [t.songId, t])), [tracks]);

  const profileStats = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayTs = startOfToday.getTime();
    const starts = events.filter((e) => e.eventType === "START");
    const todayStarts = starts.filter((e) => e.timestamp >= todayTs);
    const totalMs = tracks.reduce((s, t) => s + t.playCount * Math.max(120_000, t.lastPlayedDurationMs), 0);
    const todayMs = todayStarts.reduce((s, e) => s + Math.max(120_000, e.durationMs), 0);
    return {
      totalPlayed: starts.length || tracks.reduce((s, t) => s + t.playCount, 0),
      totalTime: formatDurationMs(totalMs),
      todayPlayed: todayStarts.length,
      todayTime: formatDurationMs(todayMs),
      distinctTracks: tracks.length,
    };
  }, [events, tracks]);

  const handleMixClick = async (mix: (typeof MIX_CARDS)[number]) => {
    if (!mix.query) {
      const seed = favoriteTracks[0] ?? recentlyPlayed[0];
      if (seed) {
        await playTrack(seed, { autoFillUpNext: true });
        return;
      }
      if (trending[0]) {
        await playTrack(trending[0], { autoFillUpNext: true });
        return;
      }
      onLaunchSearchQuery("top hits India");
      return;
    }
    try {
      const r = await fetch(`/api/yt/search?q=${encodeURIComponent(mix.query)}&filter=SONGS`);
      const d = (await r.json()) as { results?: SearchResultItem[] };
      if (d.results && d.results.length > 0) {
        await playQueue(d.results.slice(0, 12), 0);
        return;
      }
    } catch {
      // Fallback
    }
    onLaunchSearchQuery(mix.query);
  };

  return (
    <div className="space-y-7 pb-44">
      {/* Hero Header */}
      <header className="flex flex-wrap items-start justify-between gap-3 pt-2">
        <div className="min-w-[10rem] grow">
          <p className="text-[11px] font-bold tracking-widest text-[var(--mf-accent)] uppercase">
            Infinity Stream · Music that feels
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">
            {greeting}
            {preferences.userName ? `, ${preferences.userName}` : ""}
          </h1>
          <p className="mt-0.5 text-xs text-[var(--mf-text-secondary)]">
            Continue where you left off.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {canInstallPwa && (
            <button
              type="button"
              onClick={() => void installPwa()}
              className="mf-glass hidden items-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold text-[var(--mf-accent)] sm:inline-flex md:hidden"
            >
              <Smartphone className="h-3.5 w-3.5" /> Install
            </button>
          )}
          {isFeatureEnabled("timemachine") && (
            <button
              type="button"
              onClick={() => onNavigate("timemachine")}
              className="mf-glass flex h-10 w-10 items-center justify-center rounded-full text-[var(--mf-text-secondary)] transition hover:text-[var(--mf-text)] md:hidden"
              title="Time Machine"
            >
              <Clock className="h-4 w-4" />
            </button>
          )}
          {isFeatureEnabled("music_galaxy") && (
            <button
              type="button"
              onClick={() => onNavigate("galaxy")}
              className="mf-glass flex h-10 w-10 items-center justify-center rounded-full text-[var(--mf-text-secondary)] transition hover:text-[var(--mf-text)] md:hidden"
              title="Music Galaxy"
            >
              <Orbit className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowNotifs(true)}
            className="mf-glass relative flex h-10 w-10 items-center justify-center rounded-full text-[var(--mf-text-secondary)] transition hover:text-[var(--mf-text)]"
            title="Notifications"
            aria-label="Notifications"
          >
            <Bell className="h-4 w-4" />
            {notifications.length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[var(--mf-error)] text-[9px] font-bold text-white">
                {Math.min(9, notifications.length)}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowProfile(true)}
            className="mf-glass flex h-10 w-10 items-center justify-center rounded-full text-[var(--mf-accent)] transition hover:scale-105"
            title="Profile & Listening Stats"
          >
            <User className="h-4 w-4" />
          </button>
        </div>
      </header>

      {!isOnline && (
        <div className="mf-glass flex items-center gap-3 rounded-2xl border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-400">
          <CloudOff className="h-4 w-4 shrink-0" />
          <span>You&apos;re offline. Your downloaded music still plays smoothly.</span>
        </div>
      )}

      {webControl.announcement.trim().length > 0 && (
        <div
          className={`mf-glass flex items-center gap-3 rounded-2xl px-4 py-3 text-xs font-semibold ${
            webControl.announcementLevel === "critical"
              ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
              : webControl.announcementLevel === "warning"
                ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                : "border-cyan-500/35 bg-cyan-500/10 text-cyan-200"
          }`}
        >
          {webControl.announcementLevel === "critical" ||
          webControl.announcementLevel === "warning" ? (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          ) : (
            <Megaphone className="h-4 w-4 shrink-0" />
          )}
          <span className="leading-relaxed">{webControl.announcement}</span>
        </div>
      )}

      {/* Quick Actions Grid */}
      <section
        className={`grid grid-cols-2 gap-3 ${
          isFeatureEnabled("downloads") ? "lg:grid-cols-4" : "lg:grid-cols-3"
        }`}
      >
        {[
          {
            title: "Search",
            subtitle: "Find songs instantly",
            icon: Search,
            accent: "text-[var(--mf-accent)] bg-[var(--mf-accent)]/15",
            onClick: () => onNavigate("search"),
          },
          {
            title: "Favorites",
            subtitle: `${favoriteTracks.length} liked songs`,
            icon: Heart,
            accent: "text-rose-400 bg-rose-500/15",
            onClick: () => onNavigate("library", "FAVORITES"),
          },
          {
            title: "Library",
            subtitle: `${tracks.length} songs · ${playlists.length} playlists`,
            icon: Music2,
            accent: "text-[var(--mf-accent)] bg-[var(--mf-accent)]/15",
            onClick: () => onNavigate("library"),
          },
          ...(isFeatureEnabled("downloads")
            ? [
                {
                  title: "Downloads",
                  subtitle: `${offlineTracks.length} offline tracks`,
                  icon: CloudDownload,
                  accent: "text-cyan-400 bg-cyan-500/15",
                  onClick: () => onNavigate("downloads"),
                },
              ]
            : []),
        ].map((card) => (
          <button
            key={card.title}
            type="button"
            onClick={card.onClick}
            className="mf-glass mf-glass-hover flex items-center gap-3 rounded-2xl p-3.5 text-left active:scale-[0.98]"
          >
            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${card.accent}`}>
              <card.icon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold">{card.title}</p>
              <p className="truncate text-[11px] text-[var(--mf-text-tertiary)]">{card.subtitle}</p>
            </div>
          </button>
        ))}
      </section>

      {/* Continue Listening */}
      {recentlyPlayed.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold tracking-tight">Continue Listening</h2>
            <button
              type="button"
              onClick={() => onNavigate("library")}
              className="inline-flex items-center gap-0.5 text-xs font-bold text-[var(--mf-accent)]"
            >
              See All <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
            {recentlyPlayed.slice(0, 4).map((track) => {
              const active = currentTrack?.songId === track.songId;
              const pct =
                track.lastPlayedDurationMs > 0
                  ? Math.min(100, (track.lastPlayedPositionMs / track.lastPlayedDurationMs) * 100)
                  : 0;
              return (
                <div
                  key={track.songId}
                  role="button"
                  tabIndex={0}
                  onClick={() => void playTrack(track)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      void playTrack(track);
                    }
                  }}
                  className={`mf-glass flex cursor-pointer items-center gap-3 rounded-2xl p-3 transition hover:bg-white/10 ${
                    active ? "ring-1 ring-[var(--mf-accent)]/50" : ""
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={track.artworkUrl || "/icons/icon-192.png"}
                    alt={track.title}
                    className="h-12 w-12 shrink-0 rounded-xl object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold">{track.title}</p>
                    <p className="truncate text-[11px] text-[var(--mf-text-secondary)]">{track.artist}</p>
                    <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-[var(--mf-accent)]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      aria-label={`More options for ${track.title}`}
                      onClick={() => onOpenContextMenu(track)}
                      className="rounded-full p-1.5 text-[var(--mf-text-secondary)] hover:bg-white/10"
                    >
                      <MoreVertical className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Play ${track.title}`}
                      onClick={() => void playTrack(track)}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-[var(--mf-accent)]"
                    >
                      {active && isPlaying ? (
                        <Sparkles className="h-4 w-4 animate-pulse" />
                      ) : (
                        <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Mixes For You */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold tracking-tight">Mixes For You</h2>
          <span className="text-[11px] font-semibold text-[var(--mf-text-tertiary)]">
            Instant Radio
          </span>
        </div>
        <div className="flex gap-3 overflow-x-auto pb-2 md:grid md:grid-cols-5 md:overflow-visible md:pb-0">
          {MIX_CARDS.map((mix) => (
            <button
              key={mix.id}
              type="button"
              onClick={() => void handleMixClick(mix)}
              className={`group relative flex h-44 w-40 shrink-0 flex-col justify-between overflow-hidden rounded-3xl border border-white/20 bg-gradient-to-br ${mix.gradient} p-4 text-left text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_16px_32px_-12px_rgba(0,0,0,0.65)] transition duration-200 hover:-translate-y-1 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_20px_40px_-10px_rgba(124,108,255,0.45)] active:scale-[0.98] md:w-auto`}
            >
              <div className="pointer-events-none absolute -top-10 -right-10 h-28 w-28 rounded-full bg-white/18 blur-xl transition group-hover:scale-125" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/45 via-black/15 to-transparent" />
              <div className="relative flex items-center justify-between">
                <div className="flex h-9 w-9 items-center justify-center rounded-2xl border border-white/25 bg-white/15 backdrop-blur-md">
                  <Music2 className="h-4 w-4" />
                </div>
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20 opacity-0 backdrop-blur-md transition group-hover:opacity-100">
                  <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current" />
                </div>
              </div>
              <div className="relative">
                <p className="text-sm font-extrabold tracking-tight drop-shadow-xs">{mix.title}</p>
                <p className="mt-0.5 text-[11px] font-medium text-white/80">{mix.subtitle}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Recently Played Carousel */}
      {recentlyPlayed.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold tracking-tight">Recently Played</h2>
            <button
              type="button"
              onClick={() => onNavigate("timemachine")}
              className="inline-flex items-center gap-0.5 text-xs font-bold text-[var(--mf-accent)]"
            >
              Time Machine <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {recentlyPlayed.slice(0, 10).map((track) => (
              <div
                key={track.songId}
                role="button"
                tabIndex={0}
                onClick={() => void playTrack(track)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    void playTrack(track);
                  }
                }}
                className="mf-glass w-32 shrink-0 cursor-pointer rounded-2xl p-2 transition hover:bg-white/10"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={track.artworkUrl || "/icons/icon-192.png"}
                  alt={track.title}
                  className="aspect-square w-full rounded-xl object-cover"
                />
                <p className="mt-2 truncate text-xs font-bold">{track.title}</p>
                <p className="truncate text-[10px] text-[var(--mf-text-tertiary)]">{track.artist}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Per-Playlist Carousels */}
      {playlists.map((pl) => {
        const plTracks = pl.trackIds.map((id) => trackById.get(id)).filter((t): t is Track => Boolean(t));
        if (plTracks.length === 0) return null;
        return (
          <section key={pl.id} className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold tracking-tight">{pl.name}</h2>
              <button
                type="button"
                onClick={() => onOpenPlaylist(pl.id)}
                className="inline-flex items-center gap-0.5 text-xs font-bold text-[var(--mf-accent)]"
              >
                See All <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex gap-3 overflow-x-auto pb-2">
              {plTracks.slice(0, 10).map((track, idx) => (
                <div
                  key={track.songId}
                  role="button"
                  tabIndex={0}
                  onClick={() => void playQueue(plTracks, idx)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      void playQueue(plTracks, idx);
                    }
                  }}
                  className="mf-glass w-32 shrink-0 cursor-pointer rounded-2xl p-2 transition hover:bg-white/10"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={track.artworkUrl || "/icons/icon-192.png"}
                    alt={track.title}
                    className="aspect-square w-full rounded-xl object-cover"
                  />
                  <p className="mt-2 truncate text-xs font-bold">{track.title}</p>
                  <p className="truncate text-[10px] text-[var(--mf-text-tertiary)]">{track.artist}</p>
                </div>
              ))}
            </div>
          </section>
        );
      })}

      {/* Trending Today */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flame className="h-5 w-5 text-amber-400" />
            <h2 className="text-lg font-extrabold tracking-tight">Trending Today</h2>
          </div>
          <button
            type="button"
            onClick={() => void loadTrending()}
            className="inline-flex items-center gap-1 text-xs font-bold text-[var(--mf-accent)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${trendingLoading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {trendingLoading ? (
          <div className="space-y-2">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="mf-glass h-14 animate-pulse rounded-2xl" />
            ))}
          </div>
        ) : trendingError ? (
          <div className="mf-glass rounded-2xl p-5 text-center">
            <p className="text-xs text-[var(--mf-text-secondary)]">{trendingError}</p>
            <button
              type="button"
              onClick={() => void loadTrending()}
              className="mt-2 text-xs font-bold text-[var(--mf-accent)]"
            >
              Tap to retry
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
            {trending.slice(0, 10).map((item, idx) => {
              const active = currentTrack?.songId === item.videoId;
              return (
                <div
                  key={item.videoId}
                  role="button"
                  tabIndex={0}
                  onClick={() => void playTrack(item)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      void playTrack(item);
                    }
                  }}
                  className={`group mf-glass mf-glass-hover flex cursor-pointer items-center gap-3 rounded-2xl p-2.5 ${
                    active ? "ring-1 ring-[var(--mf-accent)]/60" : ""
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold ${
                      idx < 3
                        ? "bg-[var(--mf-accent)]/20 text-[var(--mf-accent)] ring-1 ring-[var(--mf-accent)]/35"
                        : "bg-white/5 text-[var(--mf-text-tertiary)]"
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-white/10">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.thumbnailUrl || "/icons/icon-192.png"}
                      alt={item.title}
                      className="h-full w-full object-cover transition duration-200 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition group-hover:opacity-100">
                      <Play className="h-4 w-4 translate-x-[1px] fill-current text-white" />
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold">{item.title}</p>
                    <p className="truncate text-[11px] text-[var(--mf-text-secondary)]">{item.artist}</p>
                  </div>
                  <button
                    type="button"
                    aria-label={`More options for ${item.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenContextMenu(item);
                    }}
                    className="rounded-full p-1.5 text-[var(--mf-text-secondary)] hover:bg-white/10"
                  >
                    <MoreVertical className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Notifications Modal */}
      {showNotifs && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={() => setShowNotifs(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-[var(--mf-border)] bg-[var(--mf-dialog)] p-5 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-extrabold">Notifications</h3>
              <div className="flex items-center gap-2">
                {notifications.length > 0 && (
                  <button
                    type="button"
                    onClick={clearNotifications}
                    className="text-xs font-bold text-[var(--mf-accent)]"
                  >
                    Clear All
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Close notifications"
                  onClick={() => setShowNotifs(false)}
                  className="rounded-full p-1 hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            {notifications.length === 0 ? (
              <p className="py-8 text-center text-xs text-[var(--mf-text-tertiary)]">
                No new notifications
              </p>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-2xl border border-[var(--mf-border)] bg-white/5 p-3"
                  >
                    <p className="text-xs font-bold">{n.title}</p>
                    <p className="mt-0.5 text-[11px] text-[var(--mf-text-secondary)]">{n.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Profile Stats Modal */}
      {showProfile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={() => setShowProfile(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-[var(--mf-border)] bg-[var(--mf-dialog)] p-6 text-center shadow-2xl"
          >
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-[var(--mf-accent)] to-[var(--mf-tertiary)] text-white shadow-lg">
              <User className="h-8 w-8" />
            </div>
            <h3 className="mt-3 text-lg font-extrabold">{preferences.userName || "Listener"}</h3>
            <p className="text-[11px] text-[var(--mf-text-tertiary)]">
              Across {profileStats.distinctTracks} distinct tracks
            </p>

            <div className="mt-5 space-y-3 text-left">
              <p className="text-[10px] font-bold tracking-widest text-[var(--mf-text-tertiary)] uppercase">
                Listening All-Time
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl border border-[var(--mf-border)] bg-white/5 p-3 text-center">
                  <p className="text-xl font-extrabold text-[var(--mf-accent)]">
                    {profileStats.totalPlayed}
                  </p>
                  <p className="text-[11px] text-[var(--mf-text-secondary)]">Songs played</p>
                </div>
                <div className="rounded-2xl border border-[var(--mf-border)] bg-white/5 p-3 text-center">
                  <p className="text-xl font-extrabold text-amber-400">{profileStats.totalTime}</p>
                  <p className="text-[11px] text-[var(--mf-text-secondary)]">Time listened</p>
                </div>
              </div>

              <p className="pt-1 text-[10px] font-bold tracking-widest text-[var(--mf-text-tertiary)] uppercase">
                Today
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl border border-[var(--mf-border)] bg-white/5 p-3 text-center">
                  <p className="text-xl font-extrabold text-[var(--mf-accent)]">
                    {profileStats.todayPlayed}
                  </p>
                  <p className="text-[11px] text-[var(--mf-text-secondary)]">Songs played</p>
                </div>
                <div className="rounded-2xl border border-[var(--mf-border)] bg-white/5 p-3 text-center">
                  <p className="text-xl font-extrabold text-cyan-400">{profileStats.todayTime}</p>
                  <p className="text-[11px] text-[var(--mf-text-secondary)]">Time listened</p>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowProfile(false)}
              className="mt-5 w-full rounded-2xl border border-[var(--mf-border)] py-2.5 text-xs font-bold text-[var(--mf-text-secondary)] hover:bg-white/5"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
