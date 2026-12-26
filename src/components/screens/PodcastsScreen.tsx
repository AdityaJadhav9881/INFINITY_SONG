"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Bell,
  BellRing,
  Check,
  Download,
  Gauge,
  Headphones,
  Loader2,
  Mic,
  Play,
  Podcast,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { useMusic } from "@/context/MusicContext";
import { cleanRichText } from "@/lib/textFormat";
import type { PodcastEpisode, PodcastShow } from "@/lib/types";

const PODCAST_CATEGORIES = [
  { id: "all", label: "Top India", genreId: "" },
  { id: "business", label: "Business & Startups", genreId: "1321" },
  { id: "stories", label: "Stories & Culture", genreId: "1301" },
  { id: "comedy", label: "Comedy", genreId: "1303" },
  { id: "news", label: "News & Current", genreId: "1489" },
  { id: "mindset", label: "Education & Mindset", genreId: "1304" },
  { id: "tech", label: "Technology", genreId: "1318" },
  { id: "crime", label: "True Crime", genreId: "1488" },
  { id: "sports", label: "Cricket & Sports", genreId: "1545" },
];

const SPEED_OPTIONS = [1, 1.25, 1.5, 1.75, 2];

function formatDurationMsShort(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const min = Math.round(ms / 60_000);
  if (min < 60) return `${min}m`;
  return `${Math.floor(min / 60)}h ${min % 60}m`;
}

export default function PodcastsScreen({
  initialShow,
  onClearInitialShow,
  onBack,
  onSubViewChange,
  closeSubViewNonce = 0,
}: {
  initialShow?: PodcastShow | null;
  onClearInitialShow?: () => void;
  onBack?: () => void;
  onSubViewChange?: (open: boolean) => void;
  closeSubViewNonce?: number;
}) {
  const {
    tracks,
    currentTrack,
    isPlaying,
    offlineTracks,
    downloadJobs,
    preferences,
    subscribedPodcasts,
    toggleSubscribePodcast,
    isPodcastSubscribed,
    setPodcastSpeed,
    playPodcastEpisode,
    enqueueTrack,
    downloadTrackOffline,
    isFeatureEnabled,
  } = useMusic();

  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState(PODCAST_CATEGORIES[0]);
  const [shows, setShows] = useState<PodcastShow[]>([]);
  const [searchEpisodes, setSearchEpisodes] = useState<PodcastEpisode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchedTerm, setSearchedTerm] = useState("");

  const [activeShow, setActiveShow] = useState<PodcastShow | null>(null);
  const [showEpisodes, setShowEpisodes] = useState<PodcastEpisode[]>([]);
  const [showLoading, setShowLoading] = useState(false);
  const [showError, setShowError] = useState<string | null>(null);
  const [episodeFilter, setEpisodeFilter] = useState("");

  const downloadsEnabled = isFeatureEnabled("downloads");
  const currentSpeed = preferences.podcastSpeed ?? 1;

  const trackProgressMap = useMemo(() => {
    const m = new Map<string, { posMs: number; durMs: number }>();
    for (const t of tracks) {
      if (t.mediaKind === "podcast" && t.lastPlayedPositionMs > 0) {
        m.set(t.songId, { posMs: t.lastPlayedPositionMs, durMs: t.lastPlayedDurationMs });
      }
    }
    return m;
  }, [tracks]);

  const recentEpisodes = useMemo(
    () =>
      [...tracks]
        .filter((t) => t.mediaKind === "podcast" && t.streamUrl && t.lastPlayedAt > 0)
        .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt)
        .slice(0, 8),
    [tracks],
  );

  const loadCategoryChart = async (genreId: string) => {
    setLoading(true);
    setError(null);
    setSearchEpisodes([]);
    setSearchedTerm("");
    try {
      const res = await fetch(
        `/api/podcasts/discover?country=in&genre=${encodeURIComponent(genreId)}`,
      );
      const data = (await res.json()) as {
        ok?: boolean;
        shows?: PodcastShow[];
        error?: string;
      };
      if (!res.ok || !data.shows) throw new Error(data.error || "Failed to load podcasts");
      setShows(data.shows);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load India podcast charts");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let alive = true;
    const genreId = selectedCategory.genreId;
    fetch(`/api/podcasts/discover?country=in&genre=${encodeURIComponent(genreId)}`)
      .then(async (res) => {
        const data = (await res.json()) as {
          ok?: boolean;
          shows?: PodcastShow[];
          error?: string;
        };
        if (!res.ok || !data.shows) throw new Error(data.error || "Failed to load podcasts");
        return data.shows;
      })
      .then((list) => {
        if (alive) {
          setShows(list);
          setError(null);
          setLoading(false);
        }
      })
      .catch((e) => {
        if (alive) {
          setError(e instanceof Error ? e.message : "Could not load India podcast charts");
          setLoading(false);
        }
      });
    return () => {
      alive = false;
    };
  }, [selectedCategory.genreId]);

  const runSearch = async (rawQ: string) => {
    const clean = rawQ.trim();
    if (!clean) {
      void loadCategoryChart(selectedCategory.genreId);
      return;
    }
    setLoading(true);
    setError(null);
    setSearchedTerm(clean);
    try {
      const res = await fetch(
        `/api/podcasts/discover?country=in&q=${encodeURIComponent(clean)}`,
      );
      const data = (await res.json()) as {
        ok?: boolean;
        shows?: PodcastShow[];
        episodes?: PodcastEpisode[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Podcast search failed");
      setShows(data.shows ?? []);
      setSearchEpisodes(data.episodes ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Search failed");
    } finally {
      setLoading(false);
    }
  };

  const openShow = async (show: PodcastShow) => {
    setActiveShow(show);
    setEpisodeFilter("");
    setShowEpisodes([]);
    setShowError(null);
    setShowLoading(true);
    onSubViewChange?.(true);
    try {
      const qs = new URLSearchParams();
      if (show.itunesId) qs.set("itunesId", show.itunesId);
      if (show.feedUrl) qs.set("feedUrl", show.feedUrl);
      const res = await fetch(`/api/podcasts/show?${qs.toString()}`);
      const data = (await res.json()) as {
        ok?: boolean;
        show?: PodcastShow;
        episodes?: PodcastEpisode[];
        error?: string;
      };
      if (!res.ok || !data.show) throw new Error(data.error || "Failed to load episodes");
      setActiveShow(data.show);
      setShowEpisodes(data.episodes ?? []);
    } catch (e) {
      setShowError(e instanceof Error ? e.message : "Could not load RSS feed");
    } finally {
      setShowLoading(false);
    }
  };

  useEffect(() => {
    if (!initialShow) return;
    const t = window.setTimeout(() => {
      void openShow(initialShow);
      onClearInitialShow?.();
    }, 0);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialShow]);

  useEffect(() => {
    if (!closeSubViewNonce) return;
    void Promise.resolve().then(() => {
      setActiveShow(null);
      onSubViewChange?.(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closeSubViewNonce]);

  const toTrackPayload = (ep: PodcastEpisode, feedUrl?: string) => ({
    videoId: ep.id,
    title: ep.title,
    artist: ep.showTitle,
    thumbnailUrl: ep.artworkUrl,
    kind: "podcast" as const,
    streamUrl: ep.streamUrl,
    showName: ep.showTitle,
    showId: ep.showId,
    feedUrl,
    durationText: ep.durationText,
    description: ep.description,
    publishedAt: ep.publishedAt,
  });

  // SHOW DETAIL PAGE
  if (activeShow) {
    const subscribed = isPodcastSubscribed(activeShow.id);
    const filteredEpisodes = episodeFilter.trim()
      ? showEpisodes.filter(
          (e) =>
            e.title.toLowerCase().includes(episodeFilter.toLowerCase()) ||
            (e.description || "").toLowerCase().includes(episodeFilter.toLowerCase()),
        )
      : showEpisodes;

    return (
      <div className="space-y-6 pb-48 md:pb-32">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveShow(null);
              onSubViewChange?.(false);
            }}
            className="mf-glass inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold"
          >
            <ArrowLeft className="h-4 w-4" /> All Podcasts
          </button>

          <div className="mf-glass inline-flex items-center gap-1 rounded-full p-1">
            <Gauge className="ml-2 h-3.5 w-3.5 text-[var(--mf-accent)]" />
            {SPEED_OPTIONS.map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => setPodcastSpeed(spd)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                  Math.abs(currentSpeed - spd) < 0.05
                    ? "bg-[var(--mf-accent)] text-white"
                    : "text-[var(--mf-text-secondary)] hover:text-[var(--mf-text)]"
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>
        </div>

        {/* Hero Show Banner */}
        <div className="mf-always-dark relative overflow-hidden rounded-3xl border border-white/15 bg-[#10111a] p-5 text-white shadow-2xl sm:p-6">
          {activeShow.artworkUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={activeShow.artworkUrl}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover opacity-35 blur-3xl saturate-150"
            />
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#090a12]/90 via-[#090a12]/75 to-[#090a12]/55"
          />
          <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={activeShow.artworkUrl || "/icons/icon-512.png"}
              alt={activeShow.title}
              className="h-32 w-32 shrink-0 rounded-2xl border border-white/20 object-cover shadow-2xl"
            />
            <div className="min-w-0 flex-1 space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-extrabold tracking-widest text-cyan-300 uppercase">
                <Podcast className="h-3 w-3" /> {activeShow.genre || "Podcast Show"}
              </span>
              <h1 className="text-2xl font-black tracking-tight sm:text-3xl">{activeShow.title}</h1>
              <p className="text-xs font-semibold text-white/75">
                {activeShow.author}
                {showEpisodes.length > 0 ? ` · ${showEpisodes.length} episodes` : ""}
              </p>
              {activeShow.description && (
                <p className="line-clamp-3 max-w-2xl text-xs leading-relaxed text-white/70">
                  {cleanRichText(activeShow.description)}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {showEpisodes[0] && (
                  <button
                    type="button"
                    onClick={() =>
                      void playPodcastEpisode(
                        showEpisodes[0],
                        showEpisodes,
                        activeShow.feedUrl,
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-extrabold text-black shadow-lg transition hover:scale-[1.03]"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" /> Play Latest
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => toggleSubscribePodcast(activeShow)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-bold transition ${
                    subscribed
                      ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-300"
                      : "border-white/25 bg-white/10 text-white hover:bg-white/20"
                  }`}
                >
                  {subscribed ? (
                    <>
                      <BellRing className="h-3.5 w-3.5" /> Subscribed
                    </>
                  ) : (
                    <>
                      <Bell className="h-3.5 w-3.5" /> Subscribe
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Episode Search & List */}
        {showLoading ? (
          <div className="mf-glass flex items-center justify-center gap-2 rounded-3xl p-12 text-xs text-[var(--mf-text-secondary)]">
            <Loader2 className="h-4 w-4 animate-spin text-[var(--mf-accent)]" />
            Fetching latest episodes from RSS feed…
          </div>
        ) : showError ? (
          <div className="mf-glass rounded-3xl p-6 text-center">
            <p className="text-xs text-rose-400">{showError}</p>
            <button
              type="button"
              onClick={() => void openShow(activeShow)}
              className="mt-3 rounded-full bg-[var(--mf-accent)] px-4 py-1.5 text-xs font-bold text-white"
            >
              Retry Feed
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-extrabold">
                Episodes ({filteredEpisodes.length})
              </h2>
              {showEpisodes.length > 5 && (
                <input
                  value={episodeFilter}
                  onChange={(e) => setEpisodeFilter(e.target.value)}
                  placeholder="Filter episodes…"
                  className="mf-glass rounded-full px-3.5 py-1.5 text-xs outline-none focus:border-[var(--mf-accent)]"
                />
              )}
            </div>

            <div className="space-y-2.5">
              {filteredEpisodes.map((ep) => {
                const isActive = currentTrack?.songId === ep.id;
                const savedProg = trackProgressMap.get(ep.id);
                const totalKnownMs =
                  savedProg?.durMs || (ep.durationSec ? ep.durationSec * 1000 : 0);
                const pct =
                  savedProg && totalKnownMs > 0
                    ? Math.min(100, (savedProg.posMs / totalKnownMs) * 100)
                    : 0;
                const isOffline = offlineTracks.some((o) => o.songId === ep.id);
                const dlJob = downloadJobs[ep.id];

                return (
                  <div
                    key={ep.id}
                    className={`mf-glass rounded-2xl p-3.5 transition ${
                      isActive ? "ring-1 ring-[var(--mf-accent)]/60" : ""
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      <button
                        type="button"
                        onClick={() =>
                          void playPodcastEpisode(ep, showEpisodes, activeShow.feedUrl)
                        }
                        aria-label={`Play ${ep.title}`}
                        className="group relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-white/10"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={ep.artworkUrl || activeShow.artworkUrl || "/icons/icon-192.png"}
                          alt={ep.title}
                          className="h-full w-full object-cover"
                        />
                        <div className="absolute inset-0 flex items-center justify-center bg-black/45 transition group-hover:bg-black/60">
                          <Play className="h-5 w-5 translate-x-[1px] fill-current text-white" />
                        </div>
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              void playPodcastEpisode(ep, showEpisodes, activeShow.feedUrl)
                            }
                            className="text-left"
                          >
                            <p className="text-xs font-extrabold leading-snug sm:text-sm">
                              {ep.title}
                            </p>
                          </button>
                        </div>

                        <p className="mt-1 text-[11px] font-medium text-[var(--mf-text-tertiary)]">
                          {ep.publishedAt || "Recent"}
                          {ep.durationText ? ` · ${ep.durationText}` : ""}
                          {savedProg && totalKnownMs > savedProg.posMs && savedProg.posMs > 5000
                            ? ` · ${formatDurationMsShort(totalKnownMs - savedProg.posMs)} left`
                            : ""}
                        </p>

                        {ep.description && (
                          <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-[var(--mf-text-secondary)]">
                            {cleanRichText(ep.description)}
                          </p>
                        )}

                        {pct > 1 && (
                          <div className="mt-2.5 h-1 w-full max-w-sm overflow-hidden rounded-full bg-white/10">
                            <div
                              className="h-full rounded-full bg-[var(--mf-accent)]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        )}

                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              void playPodcastEpisode(ep, showEpisodes, activeShow.feedUrl)
                            }
                            className="inline-flex items-center gap-1 rounded-full bg-[var(--mf-accent)] px-3 py-1 text-[11px] font-bold text-white"
                          >
                            <Play className="h-3 w-3 fill-current" />
                            {isActive && isPlaying
                              ? "Playing"
                              : savedProg && savedProg.posMs > 5000
                                ? "Resume"
                                : "Listen"}
                          </button>

                          {savedProg && savedProg.posMs > 10_000 && (
                            <button
                              type="button"
                              onClick={() =>
                                void playPodcastEpisode(ep, showEpisodes, activeShow.feedUrl, {
                                  fromStart: true,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-[var(--mf-text-secondary)] hover:text-[var(--mf-text)]"
                            >
                              <RotateCcw className="h-3 w-3" /> Restart
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => enqueueTrack(toTrackPayload(ep, activeShow.feedUrl))}
                            className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-[var(--mf-text-secondary)] hover:text-[var(--mf-text)]"
                          >
                            + Queue
                          </button>

                          {downloadsEnabled && (
                            <button
                              type="button"
                              disabled={isOffline || dlJob?.status === "DOWNLOADING"}
                              onClick={() =>
                                void downloadTrackOffline(toTrackPayload(ep, activeShow.feedUrl))
                              }
                              className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-[var(--mf-text-secondary)] hover:text-[var(--mf-text)] disabled:opacity-60"
                            >
                              {isOffline ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-400" /> Saved
                                </>
                              ) : dlJob?.status === "DOWNLOADING" ? (
                                `${Math.round(dlJob.progress * 100)}%`
                              ) : (
                                <>
                                  <Download className="h-3 w-3" /> Save Offline
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  // DISCOVER & SEARCH HOME FOR PODCASTS
  return (
    <div className="space-y-6 pb-48 md:pb-32">
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="mf-glass flex h-9 w-9 items-center justify-center rounded-full"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div>
            <p className="text-[11px] font-bold tracking-widest text-[var(--mf-tertiary)] uppercase">
              Indian & Global Shows · Full Episodes
            </p>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Podcasts</h1>
          </div>
        </div>

        <div className="mf-glass inline-flex items-center gap-1 rounded-full p-1">
          <Gauge className="ml-2 h-3.5 w-3.5 text-[var(--mf-accent)]" />
          {SPEED_OPTIONS.map((spd) => (
            <button
              key={spd}
              type="button"
              onClick={() => setPodcastSpeed(spd)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                Math.abs(currentSpeed - spd) < 0.05
                  ? "bg-[var(--mf-accent)] text-white"
                  : "text-[var(--mf-text-secondary)] hover:text-[var(--mf-text)]"
              }`}
            >
              {spd}x
            </button>
          ))}
        </div>
      </div>

      {/* Podcast Search Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch(query);
        }}
        className="mf-glass-mid flex items-center gap-3 rounded-2xl px-4 py-3"
      >
        <Search className="h-4 w-4 shrink-0 text-[var(--mf-accent)]" />
        <input
          value={query}
          onChange={(e) => {
            const v = e.target.value;
            setQuery(v);
            if (!v.trim() && searchedTerm) {
              void loadCategoryChart(selectedCategory.genreId);
            }
          }}
          placeholder="Search Indian & global shows or episodes (Ranveer, Raj Shamani, Desi Crime…)"
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--mf-text-tertiary)]"
        />
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin text-[var(--mf-accent)]" />
        ) : (
          query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                void loadCategoryChart(selectedCategory.genreId);
              }}
              aria-label="Clear podcast search"
              className="rounded-full p-1 text-[var(--mf-text-secondary)] hover:bg-white/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )
        )}
      </form>

      {/* Quick Category Pills */}
      {!searchedTerm && (
        <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {PODCAST_CATEGORIES.map((cat) => {
            const active = selectedCategory.id === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setLoading(true);
                  setError(null);
                  setSearchEpisodes([]);
                  setSearchedTerm("");
                  setSelectedCategory(cat);
                }}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  active
                    ? "bg-[var(--mf-accent)] text-white shadow"
                    : "mf-glass text-[var(--mf-text-secondary)] hover:text-[var(--mf-text)]"
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Subscribed Shows Row */}
      {!searchedTerm && subscribedPodcasts.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-extrabold">Your Subscribed Shows</h2>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {subscribedPodcasts.map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => void openShow(sub)}
                className="mf-glass mf-glass-hover w-36 shrink-0 rounded-2xl p-2.5 text-left"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={sub.artworkUrl || "/icons/icon-192.png"}
                  alt={sub.title}
                  className="aspect-square w-full rounded-xl object-cover"
                />
                <p className="mt-2 truncate text-xs font-bold">{sub.title}</p>
                <p className="truncate text-[10.5px] text-[var(--mf-text-tertiary)]">{sub.author}</p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Continue Listening Episodes */}
      {!searchedTerm && recentEpisodes.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-extrabold">Continue Listening Episodes</h2>
          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
            {recentEpisodes.slice(0, 4).map((epTrack) => {
              const pct =
                epTrack.lastPlayedDurationMs > 0
                  ? Math.min(100, (epTrack.lastPlayedPositionMs / epTrack.lastPlayedDurationMs) * 100)
                  : 0;
              return (
                <button
                  key={epTrack.songId}
                  type="button"
                  onClick={() =>
                    void playPodcastEpisode({
                      id: epTrack.songId,
                      title: epTrack.title,
                      showTitle: epTrack.showName || epTrack.artist,
                      showId: epTrack.showId || epTrack.songId,
                      artworkUrl: epTrack.artworkUrl,
                      streamUrl: epTrack.streamUrl || "",
                      durationText: epTrack.durationText,
                      description: epTrack.description,
                      publishedAt: epTrack.publishedAt,
                    })
                  }
                  className="mf-glass mf-glass-hover flex items-center gap-3 rounded-2xl p-3 text-left"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={epTrack.artworkUrl || "/icons/icon-192.png"}
                    alt={epTrack.title}
                    className="h-12 w-12 shrink-0 rounded-xl object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold">{epTrack.title}</p>
                    <p className="truncate text-[11px] text-[var(--mf-text-secondary)]">
                      {epTrack.showName || epTrack.artist}
                    </p>
                    <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-[var(--mf-tertiary)]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--mf-accent)] text-white">
                    <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {error && (
        <div className="mf-glass flex items-center justify-between rounded-2xl border-rose-500/35 p-4 text-xs text-rose-400">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void runSearch(query)}
            className="inline-flex items-center gap-1 font-bold text-[var(--mf-accent)]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      )}

      {/* Matching Shows Grid */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Headphones className="h-4 w-4 text-[var(--mf-accent)]" />
            <h2 className="text-base font-extrabold">
              {searchedTerm ? `Podcast Shows for "${searchedTerm}"` : `${selectedCategory.label} Charts`}
            </h2>
          </div>
          {searchedTerm && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                void loadCategoryChart(selectedCategory.genreId);
              }}
              className="text-xs font-bold text-[var(--mf-accent)]"
            >
              Show India Charts
            </button>
          )}
        </div>

        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="mf-glass h-52 animate-pulse rounded-2xl" />
            ))}
          </div>
        ) : shows.length === 0 ? (
          <p className="py-6 text-center text-xs text-[var(--mf-text-tertiary)]">
            No matching shows found.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {shows.map((show) => (
              <button
                key={show.id}
                type="button"
                onClick={() => void openShow(show)}
                className="group mf-glass mf-glass-hover flex flex-col rounded-2xl p-2.5 text-left"
              >
                <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-white/10">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={show.artworkUrl || "/icons/icon-192.png"}
                    alt={show.title}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                  {show.genre && (
                    <span className="absolute top-2 left-2 rounded-full bg-black/65 px-2 py-0.5 text-[9px] font-bold text-white backdrop-blur-md">
                      {show.genre}
                    </span>
                  )}
                </div>
                <p className="mt-2.5 line-clamp-2 text-xs font-extrabold leading-snug">
                  {show.title}
                </p>
                <p className="mt-0.5 truncate text-[10.5px] text-[var(--mf-text-tertiary)]">
                  {show.author}
                </p>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Matching Episodes (when searching) */}
      {searchedTerm && searchEpisodes.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Mic className="h-4 w-4 text-[var(--mf-tertiary)]" />
            <h2 className="text-base font-extrabold">
              Matching Episodes ({searchEpisodes.length})
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
            {searchEpisodes.map((ep) => (
              <div
                key={ep.id}
                className="mf-glass mf-glass-hover flex items-center gap-3 rounded-2xl p-3"
              >
                <button
                  type="button"
                  onClick={() => void playPodcastEpisode(ep, searchEpisodes)}
                  className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-white/10"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={ep.artworkUrl || "/icons/icon-192.png"}
                    alt={ep.title}
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                    <Play className="h-4 w-4 translate-x-[1px] fill-current text-white" />
                  </div>
                </button>
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => void playPodcastEpisode(ep, searchEpisodes)}
                    className="block w-full text-left"
                  >
                    <p className="truncate text-xs font-bold">{ep.title}</p>
                    <p className="truncate text-[11px] text-[var(--mf-text-secondary)]">
                      {ep.showTitle}
                      {ep.durationText ? ` · ${ep.durationText}` : ""}
                      {ep.publishedAt ? ` · ${ep.publishedAt}` : ""}
                    </p>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => enqueueTrack(toTrackPayload(ep))}
                  className="shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-[10.5px] font-bold text-[var(--mf-text-secondary)] hover:text-[var(--mf-text)]"
                >
                  + Queue
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
