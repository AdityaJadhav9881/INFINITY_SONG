"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  ChevronRight,
  Clock,
  CloudDownload,
  CloudOff,
  Compass,
  Flame,
  Headphones,
  Heart,
  Megaphone,
  Moon,
  MoreVertical,
  Music2,
  Orbit,
  Pause,
  Play,
  Podcast,
  Radio,
  RefreshCw,
  Search,
  Smartphone,
  Sparkles,
  User,
  X,
} from "lucide-react";
import { useMusic } from "@/context/MusicContext";
import type { NavTab, PodcastShow, SearchResultItem, Track } from "@/lib/types";

const MIX_CARDS = [
  {
    id: "daily",
    title: "Daily Mix",
    subtitle: "Made for your Indian taste",
    glow: "rgba(124, 108, 255, 0.48)",
    iconBg: "from-violet-500/40 via-indigo-500/30 to-purple-500/20",
    accent: "#c4b5fd",
    badge: "Personal",
    icon: Sparkles,
    query: "",
    fallbackQuery: "Bollywood latest trending Hindi hits",
  },
  {
    id: "focus",
    title: "Focus Mix",
    subtitle: "Hindi lo-fi & acoustic",
    glow: "rgba(34, 211, 238, 0.42)",
    iconBg: "from-cyan-500/40 via-sky-500/30 to-teal-500/20",
    accent: "#67e8f9",
    badge: "Flow",
    icon: Headphones,
    query: "Hindi lofi chill Bollywood instrumental acoustic",
    fallbackQuery: "Hindi lofi chill Bollywood instrumental",
  },
  {
    id: "workout",
    title: "Workout Mix",
    subtitle: "Punjabi & Bollywood pump",
    glow: "rgba(249, 115, 22, 0.46)",
    iconBg: "from-orange-500/40 via-rose-500/30 to-amber-500/20",
    accent: "#fdba74",
    badge: "Energy",
    icon: Flame,
    query: "Punjabi workout gym Bollywood energetic hits",
    fallbackQuery: "Punjabi Bollywood workout gym hits",
  },
  {
    id: "chill",
    title: "Chill Evening",
    subtitle: "Indian indie & soulful Hindi",
    glow: "rgba(217, 70, 239, 0.42)",
    iconBg: "from-fuchsia-500/40 via-purple-500/30 to-pink-500/20",
    accent: "#f0abfc",
    badge: "Mellow",
    icon: Moon,
    query: "Indian indie acoustic Hindi soulful songs",
    fallbackQuery: "Indian indie soulful Hindi",
  },
  {
    id: "night",
    title: "Night Drive",
    subtitle: "Late night Hindi romantic",
    glow: "rgba(99, 102, 241, 0.48)",
    iconBg: "from-indigo-500/40 via-blue-500/30 to-violet-500/20",
    accent: "#a5b4fc",
    badge: "Nocturne",
    icon: Compass,
    query: "Hindi late night drive Bollywood romantic slowed",
    fallbackQuery: "Hindi late night drive Bollywood",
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
  onOpenPodcastShow,
}: {
  onNavigate: (tab: NavTab, libraryPresetFilter?: "FAVORITES" | "DOWNLOADS") => void;
  onOpenPlaylist: (playlistId: string) => void;
  onOpenContextMenu: (item: Track | SearchResultItem) => void;
  onLaunchSearchQuery: (query: string) => void;
  onOpenPodcastShow?: (show: PodcastShow) => void;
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
    togglePlayPause,
    toggleFavorite,
    webControl,
    isFeatureEnabled,
  } = useMusic();

  const [trending, setTrending] = useState<SearchResultItem[]>([]);
  const [trendingLoading, setTrendingLoading] = useState(true);
  const [trendingError, setTrendingError] = useState<string | null>(null);
  const [topPodcasts, setTopPodcasts] = useState<PodcastShow[]>([]);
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

  useEffect(() => {
    let alive = true;
    fetch("/api/podcasts/discover?country=in")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { shows?: PodcastShow[] } | null) => {
        if (alive && Array.isArray(d?.shows)) setTopPodcasts(d.shows.slice(0, 10));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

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
    const indianRegional = preferences.searchLanguages.find((l) =>
      ["Hindi", "Marathi", "Punjabi", "Tamil", "Telugu"].includes(l),
    );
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
      onLaunchSearchQuery(indianRegional ? `top ${indianRegional} Bollywood hits` : mix.fallbackQuery);
      return;
    }
    const themedQuery =
      indianRegional && indianRegional !== "Hindi" && mix.id === "workout"
        ? `${indianRegional} workout gym Bollywood hits`
        : mix.query;
    try {
      const r = await fetch(`/api/yt/search?q=${encodeURIComponent(themedQuery)}&filter=SONGS`);
      const d = (await r.json()) as { results?: SearchResultItem[] };
      if (d.results && d.results.length > 0) {
        await playQueue(d.results.slice(0, 12), 0);
        return;
      }
    } catch {
      // Fallback
    }
    onLaunchSearchQuery(mix.fallbackQuery);
  };

  const spotlightItem: Track | SearchResultItem | null =
    currentTrack ?? recentlyPlayed.at(0) ?? trending.at(0) ?? null;
  const spotlightId = spotlightItem
    ? "songId" in spotlightItem
      ? spotlightItem.songId
      : spotlightItem.videoId
    : null;
  const spotlightArt = spotlightItem
    ? ("artworkUrl" in spotlightItem ? spotlightItem.artworkUrl : spotlightItem.thumbnailUrl) ||
      "/icons/icon-512.png"
    : "/icons/icon-512.png";
  const spotlightIsCurrent = Boolean(spotlightId && currentTrack?.songId === spotlightId);
  const spotlightLiked = Boolean(spotlightId && favoriteIds.has(spotlightId));
  const spotlightLabel = spotlightIsCurrent
    ? isPlaying
      ? "Now Streaming"
      : "Paused on Stage"
    : recentlyPlayed[0]
      ? "Jump Back In"
      : "Trending Spotlight";

  const mixArtThumbs = useMemo(() => {
    const pool = [
      ...recentlyPlayed.map((t) => t.artworkUrl).filter(Boolean),
      ...trending.map((t) => t.thumbnailUrl).filter(Boolean),
    ] as string[];
    return Array.from(new Set(pool));
  }, [recentlyPlayed, trending]);

  return (
    <div className="space-y-7 pb-44 md:pb-28">
      {/* Top Greeting & Desktop Quick-Search Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <div className="min-w-[10rem]">
          <p className="text-[11px] font-bold tracking-widest text-[var(--mf-accent)] uppercase">
            Infinity Stream · Music that feels
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">
            {greeting}
            {preferences.userName ? `, ${preferences.userName}` : ""}
          </h1>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          {/* Desktop Quick Search Trigger Pill */}
          <button
            type="button"
            onClick={() => onNavigate("search")}
            className="mf-glass hidden w-60 items-center justify-between gap-2 rounded-full px-4 py-2.5 text-left text-xs text-[var(--mf-text-secondary)] transition hover:border-[var(--mf-accent)]/45 hover:text-[var(--mf-text)] lg:flex xl:w-72"
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Search className="h-3.5 w-3.5 shrink-0 text-[var(--mf-accent)]" />
              <span className="truncate">Search songs, artists…</span>
            </span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" />
          </button>

          {canInstallPwa && (
            <button
              type="button"
              onClick={() => void installPwa()}
              className="mf-glass hidden items-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold text-[var(--mf-accent)] sm:inline-flex md:hidden"
            >
              <Smartphone className="h-3.5 w-3.5" /> Install
            </button>
          )}
          {isFeatureEnabled("podcasts") && (
            <button
              type="button"
              onClick={() => onNavigate("podcasts")}
              className="mf-glass flex h-10 w-10 items-center justify-center rounded-full text-[var(--mf-tertiary)] transition hover:text-[var(--mf-text)] md:hidden"
              title="Podcasts"
              aria-label="Open Podcasts"
            >
              <Podcast className="h-4 w-4" />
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
            className="mf-glass flex h-10 items-center gap-2 rounded-full px-2.5 text-[var(--mf-accent)] transition hover:scale-[1.03] md:px-3.5"
            title="Profile & Listening Stats"
          >
            <User className="h-4 w-4 shrink-0" />
            <span className="hidden text-xs font-bold text-[var(--mf-text)] md:inline">
              {profileStats.todayPlayed > 0 ? `${profileStats.todayPlayed} today` : "Stats"}
            </span>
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

      {/* Bento Hero: Live Spotlight Stage + Quick 2x2 Action Deck */}
      <section className="grid grid-cols-1 gap-3.5 lg:grid-cols-12 lg:gap-4">
        {/* Featured Spotlight Card */}
        <div className="mf-always-dark relative overflow-hidden rounded-3xl border border-white/15 bg-[#0e0f18] p-5 text-white shadow-[0_24px_60px_-15px_rgba(0,0,0,0.65)] lg:col-span-7 xl:col-span-8">
          {/* Blurred Album Art Backdrop Bleed */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={spotlightArt}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover opacity-40 blur-3xl saturate-150"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#090a12]/90 via-[#090a12]/72 to-[#090a12]/48"
          />

          <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-4 sm:gap-5">
              <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-white/20 bg-white/5 shadow-2xl sm:h-28 sm:w-28">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={spotlightArt}
                  alt={spotlightItem?.title || "Infinity Stream"}
                  className="h-full w-full object-cover"
                />
                {spotlightIsCurrent && isPlaying && (
                  <div className="absolute right-2 bottom-2 flex h-6 items-end gap-0.5 rounded-full bg-black/65 px-2 py-1 backdrop-blur-md">
                    {[10, 16, 12].map((h, i) => (
                      <span
                        key={i}
                        className="w-0.5 animate-pulse rounded-full bg-emerald-400"
                        style={{ height: `${h}px`, animationDelay: `${i * 140}ms` }}
                      />
                    ))}
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[10px] font-extrabold tracking-widest text-cyan-300 uppercase backdrop-blur-md">
                  <Sparkles className="h-3 w-3" />
                  {spotlightLabel}
                </span>
                <h2 className="mt-2 truncate text-xl font-black tracking-tight sm:text-2xl">
                  {spotlightItem ? spotlightItem.title : "Ready to Stream"}
                </h2>
                <p className="mt-0.5 truncate text-xs font-medium text-white/75 sm:text-sm">
                  {spotlightItem
                    ? spotlightItem.artist
                    : "Search any song or pick a mix below"}
                </p>

                <div className="mt-3.5 flex flex-wrap items-center gap-2">
                  {spotlightItem ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          if (spotlightIsCurrent) void togglePlayPause();
                          else void playTrack(spotlightItem, { autoFillUpNext: true });
                        }}
                        className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-extrabold text-black shadow-xl transition hover:scale-[1.03] active:scale-95"
                      >
                        {spotlightIsCurrent && isPlaying ? (
                          <>
                            <Pause className="h-3.5 w-3.5 fill-current" /> Pause
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current" />
                            {spotlightIsCurrent ? "Resume" : "Play Now"}
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => void playTrack(spotlightItem, { autoFillUpNext: true })}
                        className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-bold text-white backdrop-blur-md transition hover:bg-white/20"
                      >
                        <Radio className="h-3.5 w-3.5 text-cyan-300" />
                        Infinite Radio
                      </button>

                      <button
                        type="button"
                        onClick={() => void toggleFavorite(spotlightItem)}
                        aria-label="Toggle favorite"
                        className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/10 transition hover:bg-white/20"
                      >
                        <Heart
                          className={`h-4 w-4 ${spotlightLiked ? "fill-rose-500 text-rose-500" : "text-white"}`}
                        />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigate("search")}
                      className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-extrabold text-black shadow-xl transition hover:scale-[1.03]"
                    >
                      <Search className="h-3.5 w-3.5" /> Explore Music
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Bento: 2x2 Quick Shortcuts */}
        <div className="grid grid-cols-2 gap-2.5 lg:col-span-5 xl:col-span-4">
          {[
            {
              title: "Search",
              subtitle: "Find songs",
              icon: Search,
              accent: "text-[var(--mf-accent)] bg-[var(--mf-accent)]/15 border-[var(--mf-accent)]/25",
              onClick: () => onNavigate("search"),
            },
            {
              title: "Favorites",
              subtitle: `${favoriteTracks.length} liked`,
              icon: Heart,
              accent: "text-rose-400 bg-rose-500/15 border-rose-500/25",
              onClick: () => onNavigate("library", "FAVORITES"),
            },
            {
              title: "Library",
              subtitle: `${tracks.length} songs · ${playlists.length} lists`,
              icon: Music2,
              accent: "text-violet-400 bg-violet-500/15 border-violet-500/25",
              onClick: () => onNavigate("library"),
            },
            ...(isFeatureEnabled("downloads")
              ? [
                  {
                    title: "Downloads",
                    subtitle: `${offlineTracks.length} offline`,
                    icon: CloudDownload,
                    accent: "text-cyan-400 bg-cyan-500/15 border-cyan-500/25",
                    onClick: () => onNavigate("downloads"),
                  },
                ]
              : [
                  {
                    title: "Time Machine",
                    subtitle: `${profileStats.totalPlayed} plays`,
                    icon: Clock,
                    accent: "text-amber-400 bg-amber-500/15 border-amber-500/25",
                    onClick: () => onNavigate("timemachine"),
                  },
                ]),
          ].map((card) => (
            <button
              key={card.title}
              type="button"
              onClick={card.onClick}
              className="group mf-glass mf-glass-hover flex items-center gap-3 rounded-2xl p-3.5 text-left active:scale-[0.98]"
            >
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition group-hover:scale-105 ${card.accent}`}
              >
                <card.icon className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-extrabold">{card.title}</p>
                <p className="truncate text-[11px] text-[var(--mf-text-tertiary)]">
                  {card.subtitle}
                </p>
              </div>
            </button>
          ))}
        </div>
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
                  className={`group mf-glass mf-glass-hover flex cursor-pointer items-center gap-3.5 rounded-2xl p-3 ${
                    active ? "ring-1 ring-[var(--mf-accent)]/55" : ""
                  }`}
                >
                  <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-white/10">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={track.artworkUrl || "/icons/icon-192.png"}
                      alt={track.title}
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition group-hover:opacity-100">
                      <Play className="h-4 w-4 translate-x-[1px] fill-current text-white" />
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold">{track.title}</p>
                    <p className="truncate text-[11px] text-[var(--mf-text-secondary)]">{track.artist}</p>
                    <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[var(--mf-accent)] to-[var(--mf-tertiary)]"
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
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-[var(--mf-accent)] transition group-hover:bg-[var(--mf-accent)] group-hover:text-white"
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

      {/* Atmospheric Mixes For You */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold tracking-tight">Mixes For You</h2>
          <span className="text-[11px] font-semibold text-[var(--mf-text-tertiary)]">
            Curated Instant Radio
          </span>
        </div>
        <div className="flex gap-3 overflow-x-auto pb-2 md:grid md:grid-cols-5 md:overflow-visible md:pb-0">
          {MIX_CARDS.map((mix, i) => {
            const thumb = mixArtThumbs[i];
            const MixIcon = mix.icon;
            return (
              <button
                key={mix.id}
                type="button"
                onClick={() => void handleMixClick(mix)}
                className="mf-always-dark group relative flex h-44 w-40 shrink-0 flex-col justify-between overflow-hidden rounded-3xl border border-white/15 bg-[#0f1019] p-4 text-left text-white shadow-[0_20px_40px_-14px_rgba(0,0,0,0.75)] transition duration-200 hover:-translate-y-1 hover:border-white/30 active:scale-[0.98] md:w-auto lg:h-48"
                style={{
                  backgroundImage: `radial-gradient(circle at 16% 18%, ${mix.glow}, transparent 66%), radial-gradient(circle at 92% 96%, ${mix.glow}, transparent 58%)`,
                }}
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-8 -bottom-8 h-32 w-32 rounded-full border border-white/[0.06] transition duration-300 group-hover:scale-110"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/80 via-black/35 to-transparent"
                />

                <div className="relative flex items-start justify-between gap-2">
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-2xl border border-white/25 bg-gradient-to-br ${mix.iconBg} backdrop-blur-md transition duration-200 group-hover:scale-105`}
                    style={{
                      color: mix.accent,
                      boxShadow: `0 8px 24px -4px ${mix.glow}, inset 0 1px 0 rgba(255,255,255,0.35)`,
                    }}
                  >
                    <MixIcon className="h-5 w-5" />
                  </div>

                  {thumb && (
                    <div className="relative h-12 w-12 shrink-0 rotate-6 overflow-hidden rounded-2xl border border-white/25 bg-white/5 shadow-xl transition duration-300 group-hover:rotate-0 group-hover:scale-105">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={thumb}
                        alt=""
                        aria-hidden="true"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  )}
                </div>

                <div className="relative flex items-end justify-between gap-2">
                  <div className="min-w-0">
                    <span
                      className="inline-block rounded-full border border-white/10 bg-white/10 px-2 py-0.5 text-[9px] font-extrabold tracking-widest uppercase backdrop-blur-md"
                      style={{ color: mix.accent }}
                    >
                      {mix.badge}
                    </span>
                    <p className="mt-1.5 truncate text-[15px] font-extrabold tracking-tight">
                      {mix.title}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] font-medium text-white/75">
                      {mix.subtitle}
                    </p>
                  </div>

                  <div
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-black opacity-85 shadow-lg transition duration-200 group-hover:scale-110 group-hover:opacity-100"
                    style={{ backgroundColor: mix.accent }}
                  >
                    <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current" />
                  </div>
                </div>
              </button>
            );
          })}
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
            {recentlyPlayed.slice(0, 12).map((track) => (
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
                className="group mf-glass mf-glass-hover w-36 shrink-0 cursor-pointer rounded-2xl p-2.5 sm:w-40"
              >
                <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-white/10">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={track.artworkUrl || "/icons/icon-192.png"}
                    alt={track.title}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                  <div className="absolute right-2 bottom-2 flex h-8 w-8 translate-y-1 items-center justify-center rounded-full bg-[var(--mf-accent)] text-white opacity-0 shadow-xl transition duration-200 group-hover:translate-y-0 group-hover:opacity-100">
                    <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current" />
                  </div>
                </div>
                <p className="mt-2.5 truncate text-xs font-bold">{track.title}</p>
                <p className="truncate text-[10.5px] text-[var(--mf-text-tertiary)]">{track.artist}</p>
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
              {plTracks.slice(0, 12).map((track, idx) => (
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
                  className="group mf-glass mf-glass-hover w-36 shrink-0 cursor-pointer rounded-2xl p-2.5 sm:w-40"
                >
                  <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-white/10">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={track.artworkUrl || "/icons/icon-192.png"}
                      alt={track.title}
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                    <div className="absolute right-2 bottom-2 flex h-8 w-8 translate-y-1 items-center justify-center rounded-full bg-[var(--mf-accent)] text-white opacity-0 shadow-xl transition duration-200 group-hover:translate-y-0 group-hover:opacity-100">
                      <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current" />
                    </div>
                  </div>
                  <p className="mt-2.5 truncate text-xs font-bold">{track.title}</p>
                  <p className="truncate text-[10.5px] text-[var(--mf-text-tertiary)]">{track.artist}</p>
                </div>
              ))}
            </div>
          </section>
        );
      })}

      {/* Top Indian Podcasts Shelf */}
      {isFeatureEnabled("podcasts") && topPodcasts.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Podcast className="h-4 w-4 text-[var(--mf-tertiary)]" />
              <h2 className="text-lg font-extrabold tracking-tight">Top Indian Podcasts</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("podcasts")}
              className="inline-flex items-center gap-0.5 text-xs font-bold text-[var(--mf-accent)]"
            >
              Explore All <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {topPodcasts.map((show) => (
              <button
                key={show.id}
                type="button"
                onClick={() => {
                  if (onOpenPodcastShow) onOpenPodcastShow(show);
                  else onNavigate("podcasts");
                }}
                className="group mf-glass mf-glass-hover w-36 shrink-0 rounded-2xl p-2.5 text-left sm:w-40"
              >
                <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-white/10">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={show.artworkUrl || "/icons/icon-192.png"}
                    alt={show.title}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                  {show.genre && (
                    <span className="absolute top-1.5 left-1.5 rounded-full bg-black/65 px-2 py-0.5 text-[9px] font-bold text-white backdrop-blur-md">
                      {show.genre}
                    </span>
                  )}
                </div>
                <p className="mt-2.5 truncate text-xs font-bold">{show.title}</p>
                <p className="truncate text-[10.5px] text-[var(--mf-text-tertiary)]">
                  {show.author}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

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
          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="mf-glass h-16 animate-pulse rounded-2xl" />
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
                      idx === 0
                        ? "bg-amber-400/20 text-amber-400 ring-1 ring-amber-400/35"
                        : idx < 3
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
                  {item.durationText && (
                    <span className="hidden text-[11px] font-medium tabular-nums text-[var(--mf-text-tertiary)] sm:inline">
                      {item.durationText}
                    </span>
                  )}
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
            className="w-full max-w-md rounded-3xl border border-[var(--mf-border)] bg-[var(--mf-dialog)] p-5 text-[var(--mf-text)] shadow-2xl"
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
                  className="rounded-full p-1 hover:bg-[var(--mf-text)]/10"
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
                    className="rounded-2xl border border-[var(--mf-border)] bg-[var(--mf-text)]/[0.05] p-3"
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
            className="w-full max-w-sm rounded-3xl border border-[var(--mf-border)] bg-[var(--mf-dialog)] p-6 text-center text-[var(--mf-text)] shadow-2xl"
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
                <div className="rounded-2xl border border-[var(--mf-border)] bg-[var(--mf-text)]/[0.05] p-3 text-center">
                  <p className="text-xl font-extrabold text-[var(--mf-accent)]">
                    {profileStats.totalPlayed}
                  </p>
                  <p className="text-[11px] text-[var(--mf-text-secondary)]">Songs played</p>
                </div>
                <div className="rounded-2xl border border-[var(--mf-border)] bg-[var(--mf-text)]/[0.05] p-3 text-center">
                  <p className="text-xl font-extrabold text-amber-400">{profileStats.totalTime}</p>
                  <p className="text-[11px] text-[var(--mf-text-secondary)]">Time listened</p>
                </div>
              </div>

              <p className="pt-1 text-[10px] font-bold tracking-widest text-[var(--mf-text-tertiary)] uppercase">
                Today
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl border border-[var(--mf-border)] bg-[var(--mf-text)]/[0.05] p-3 text-center">
                  <p className="text-xl font-extrabold text-[var(--mf-accent)]">
                    {profileStats.todayPlayed}
                  </p>
                  <p className="text-[11px] text-[var(--mf-text-secondary)]">Songs played</p>
                </div>
                <div className="rounded-2xl border border-[var(--mf-border)] bg-[var(--mf-text)]/[0.05] p-3 text-center">
                  <p className="text-xl font-extrabold text-cyan-400">{profileStats.todayTime}</p>
                  <p className="text-[11px] text-[var(--mf-text-secondary)]">Time listened</p>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowProfile(false)}
              className="mt-5 w-full rounded-2xl border border-[var(--mf-border)] py-2.5 text-xs font-bold text-[var(--mf-text-secondary)] hover:bg-[var(--mf-text)]/[0.06]"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
