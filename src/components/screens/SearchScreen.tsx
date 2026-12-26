"use client";

import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Disc3,
  History,
  Loader2,
  MoreVertical,
  Play,
  Search,
  Trash2,
  User,
  X,
} from "lucide-react";
import { useMusic } from "@/context/MusicContext";
import type { AlbumPageData, ArtistPageData, PodcastShow, SearchResultItem, Track } from "@/lib/types";

type SearchFilter = "SONGS" | "PODCASTS" | "ARTISTS" | "ALBUMS" | "PLAYLISTS";

export default function SearchScreen({
  initialQuery = "",
  externalBrowse,
  onClearExternalBrowse,
  onOpenContextMenu,
  onOpenPodcastShow,
  onBack,
  onSubViewChange,
  closeSubViewNonce = 0,
}: {
  initialQuery?: string;
  externalBrowse?: { browseId: string; kind: "artist" | "album" } | null;
  onClearExternalBrowse?: () => void;
  onOpenContextMenu: (item: Track | SearchResultItem) => void;
  onOpenPodcastShow?: (show: PodcastShow) => void;
  onBack?: () => void;
  onSubViewChange?: (open: boolean) => void;
  closeSubViewNonce?: number;
}) {
  const {
    searchHistory,
    addSearchHistory,
    deleteSearchHistoryItem,
    clearSearchHistory,
    playTrack,
    playQueue,
    currentTrack,
  } = useMusic();

  const [query, setQuery] = useState(initialQuery);
  const [filter, setFilter] = useState<SearchFilter>("SONGS");
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [podcastShows, setPodcastShows] = useState<PodcastShow[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searchedQuery, setSearchedQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  const [artistView, setArtistView] = useState<ArtistPageData | null>(null);
  const [albumView, setAlbumView] = useState<AlbumPageData | null>(null);
  const [browseLoading, setBrowseLoading] = useState(false);

  const runSearch = async (q: string, activeFilter = filter) => {
    const clean = q.trim();
    if (!clean) return;
    setShowSuggestions(false);
    setArtistView(null);
    setAlbumView(null);
    setLoading(true);
    setError(null);
    addSearchHistory(clean);
    try {
      const r = await fetch(
        `/api/yt/search?q=${encodeURIComponent(clean)}&filter=${encodeURIComponent(activeFilter)}`,
      );
      const d = (await r.json()) as {
        ok?: boolean;
        results?: SearchResultItem[];
        shows?: PodcastShow[];
        error?: string;
      };
      if (!r.ok) throw new Error(d.error || "Search failed");
      setResults(d.results ?? []);
      setPodcastShows(Array.isArray(d.shows) ? d.shows : []);
      setSearchedQuery(clean);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Search failed");
      setSearchedQuery(clean);
    } finally {
      setLoading(false);
    }
  };

  const openBrowsePage = async (browseId: string, kind: "artist" | "album") => {
    setBrowseLoading(true);
    setError(null);
    try {
      const r = await fetch(
        `/api/yt/browse?browseId=${encodeURIComponent(browseId)}&kind=${kind}`,
      );
      const d = (await r.json()) as {
        ok?: boolean;
        artist?: ArtistPageData;
        album?: AlbumPageData;
        error?: string;
      };
      if (!r.ok) throw new Error(d.error || "Failed to load page");
      if (d.artist) {
        setAlbumView(null);
        setArtistView(d.artist);
        onSubViewChange?.(true);
      } else if (d.album) {
        setArtistView(null);
        setAlbumView(d.album);
        onSubViewChange?.(true);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load details");
    } finally {
      setBrowseLoading(false);
    }
  };

  useEffect(() => {
    if (!initialQuery.trim()) return;
    const t = window.setTimeout(() => {
      setQuery(initialQuery);
      void runSearch(initialQuery);
    }, 0);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  useEffect(() => {
    if (!externalBrowse) return;
    const t = window.setTimeout(() => {
      void openBrowsePage(externalBrowse.browseId, externalBrowse.kind);
      onClearExternalBrowse?.();
    }, 0);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalBrowse]);

  useEffect(() => {
    if (!closeSubViewNonce) return;
    void Promise.resolve().then(() => {
      setArtistView(null);
      setAlbumView(null);
      onSubViewChange?.(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closeSubViewNonce]);

  useEffect(() => {
    const q = query.trim();
    if (!q || artistView || albumView) return;
    const timer = window.setTimeout(() => {
      fetch(`/api/yt/suggestions?q=${encodeURIComponent(q)}`)
        .then((r) => r.json())
        .then((d: { suggestions?: string[] }) => {
          setSuggestions(d.suggestions ?? []);
        })
        .catch(() => {});
    }, 240);
    return () => window.clearTimeout(timer);
  }, [albumView, artistView, query]);

  if (artistView) {
    return (
      <div className="space-y-6 pb-48">
        <button
          type="button"
          onClick={() => {
            setArtistView(null);
            onSubViewChange?.(false);
          }}
          className="mf-glass inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Search
        </button>

        <div className="mf-glass flex flex-col gap-5 rounded-3xl p-5 sm:flex-row sm:items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={artistView.thumbnailUrl || "/icons/icon-192.png"}
            alt={artistView.name}
            className="h-28 w-28 rounded-3xl object-cover shadow-xl"
          />
          <div className="flex-1 space-y-2">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-widest text-[var(--mf-accent)] uppercase">
              <User className="h-3 w-3" /> Artist
            </span>
            <h1 className="text-2xl font-extrabold">{artistView.name}</h1>
            {artistView.description && (
              <p className="line-clamp-3 text-xs text-[var(--mf-text-secondary)]">
                {artistView.description}
              </p>
            )}
            {artistView.songs.length > 0 && (
              <button
                type="button"
                onClick={() => void playQueue(artistView.songs, 0)}
                className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[var(--mf-accent)] px-5 py-2 text-xs font-extrabold text-white"
              >
                <Play className="h-3.5 w-3.5 fill-current" /> Play Top Songs
              </button>
            )}
          </div>
        </div>

        {artistView.songs.length > 0 && (
          <div className="space-y-2">
            <h2 className="text-base font-extrabold">Top Songs</h2>
            {artistView.songs.map((s) => (
              <div
                key={s.videoId}
                role="button"
                tabIndex={0}
                onClick={() => void playTrack(s)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    void playTrack(s);
                  }
                }}
                className="mf-glass flex cursor-pointer items-center gap-3 rounded-2xl p-2.5 transition hover:bg-white/10"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={s.thumbnailUrl || "/icons/icon-192.png"}
                  alt={s.title}
                  className="h-11 w-11 rounded-xl object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold">{s.title}</p>
                  <p className="truncate text-[11px] text-[var(--mf-text-secondary)]">{s.artist}</p>
                </div>
                <button
                  type="button"
                  aria-label={`More options for ${s.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenContextMenu(s);
                  }}
                  className="rounded-full p-1.5 text-[var(--mf-text-secondary)] hover:bg-white/10"
                >
                  <MoreVertical className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        {artistView.albums.length > 0 && (
          <div className="space-y-2">
            <h2 className="text-base font-extrabold">Albums & Singles</h2>
            <div className="flex gap-3 overflow-x-auto pb-2">
              {artistView.albums.map((al) => (
                <button
                  key={al.browseId}
                  type="button"
                  onClick={() => void openBrowsePage(al.browseId, "album")}
                  className="mf-glass w-36 shrink-0 rounded-2xl p-2.5 text-left transition hover:bg-white/10"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={al.thumbnailUrl || "/icons/icon-192.png"}
                    alt={al.title}
                    className="aspect-square w-full rounded-xl object-cover"
                  />
                  <p className="mt-2 truncate text-xs font-bold">{al.title}</p>
                  <p className="truncate text-[10px] text-[var(--mf-text-secondary)]">{al.artist}</p>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (albumView) {
    return (
      <div className="space-y-6 pb-48">
        <button
          type="button"
          onClick={() => {
            setAlbumView(null);
            onSubViewChange?.(false);
          }}
          className="mf-glass inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Search
        </button>

        <div className="mf-glass flex flex-col gap-5 rounded-3xl p-5 sm:flex-row sm:items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={albumView.thumbnailUrl || "/icons/icon-192.png"}
            alt={albumView.title}
            className="h-28 w-28 rounded-3xl object-cover shadow-xl"
          />
          <div className="flex-1 space-y-1.5">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-widest text-cyan-400 uppercase">
              <Disc3 className="h-3 w-3" /> Album {albumView.year ? `· ${albumView.year}` : ""}
            </span>
            <h1 className="text-2xl font-extrabold">{albumView.title}</h1>
            <p className="text-xs text-[var(--mf-text-secondary)]">{albumView.artist}</p>
            {albumView.tracks.length > 0 && (
              <button
                type="button"
                onClick={() => void playQueue(albumView.tracks, 0)}
                className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[var(--mf-accent)] px-5 py-2 text-xs font-extrabold text-white"
              >
                <Play className="h-3.5 w-3.5 fill-current" /> Play Album ({albumView.tracks.length})
              </button>
            )}
          </div>
        </div>

        <div className="space-y-2">
          {albumView.tracks.map((tr, i) => (
            <div
              key={`${tr.videoId}_${i}`}
              role="button"
              tabIndex={0}
              onClick={() => void playQueue(albumView.tracks, i)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  void playQueue(albumView.tracks, i);
                }
              }}
              className="mf-glass flex cursor-pointer items-center gap-3 rounded-2xl p-2.5 transition hover:bg-white/10"
            >
              <span className="w-6 text-center text-xs font-bold text-[var(--mf-text-tertiary)]">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold">{tr.title}</p>
                <p className="truncate text-[11px] text-[var(--mf-text-secondary)]">{tr.artist}</p>
              </div>
              <button
                type="button"
                aria-label={`More options for ${tr.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenContextMenu(tr);
                }}
                className="rounded-full p-1.5 text-[var(--mf-text-secondary)] hover:bg-white/10"
              >
                <MoreVertical className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-48">
      <div className="flex items-center gap-3 pt-2">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Go back"
            className="mf-glass flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--mf-text-secondary)] transition hover:text-[var(--mf-text)]"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
        )}
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Search Music & Podcasts</h1>
      </div>

      {/* Search Bar + In-Flow Autocomplete (never overlaps tabs or history below) */}
      <div className="space-y-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch(query);
          }}
          className="mf-glass flex items-center gap-2 rounded-2xl px-4 py-3"
        >
          <Search className="h-4 w-4 shrink-0 text-[var(--mf-text-secondary)]" />
          <input
            value={query}
            onFocus={() => setShowSuggestions(true)}
            onChange={(e) => {
              const nextVal = e.target.value;
              setQuery(nextVal);
              setShowSuggestions(true);
              if (!nextVal.trim()) setSearchedQuery("");
            }}
            placeholder="Songs, podcasts, artists, albums, or moods…"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--mf-text-tertiary)]"
          />
          {loading || browseLoading ? (
            <Loader2 className="h-4 w-4 animate-spin text-[var(--mf-accent)]" />
          ) : (
            query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQuery("");
                  setSearchedQuery("");
                  setResults([]);
                  setSuggestions([]);
                }}
                className="rounded-full p-1 text-[var(--mf-text-secondary)] hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )
          )}
        </form>

        {query.trim().length > 0 && showSuggestions && suggestions.length > 0 && (
          <div className="overflow-hidden rounded-2xl border border-[var(--mf-border-strong)] bg-[var(--mf-dialog)] shadow-xl">
            <div className="flex items-center justify-between border-b border-[var(--mf-border)] px-4 py-2">
              <span className="text-[10px] font-bold tracking-wider text-[var(--mf-text-tertiary)] uppercase">
                Suggestions
              </span>
              <button
                type="button"
                onClick={() => setShowSuggestions(false)}
                className="text-[11px] font-semibold text-[var(--mf-text-secondary)] hover:text-[var(--mf-text)]"
              >
                Hide
              </button>
            </div>
            {suggestions.map((sug) => (
              <button
                key={sug}
                type="button"
                onClick={() => {
                  setQuery(sug);
                  void runSearch(sug);
                }}
                className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-xs font-medium hover:bg-white/10"
              >
                <Search className="h-3.5 w-3.5 shrink-0 text-[var(--mf-text-tertiary)]" />
                <span className="truncate">{sug}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {(["SONGS", "PODCASTS", "ARTISTS", "ALBUMS", "PLAYLISTS"] as SearchFilter[]).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => {
              setFilter(f);
              if (query.trim()) void runSearch(query, f);
            }}
            className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
              filter === f
                ? "bg-[var(--mf-accent)] text-white"
                : "mf-glass text-[var(--mf-text-secondary)] hover:text-[var(--mf-text)]"
            }`}
          >
            {f[0] + f.slice(1).toLowerCase()}
          </button>
        ))}
      </div>

      {filter === "PODCASTS" && podcastShows.length > 0 && (
        <div className="space-y-2.5">
          <p className="text-xs font-extrabold tracking-wider text-[var(--mf-text-secondary)] uppercase">
            Podcast Shows
          </p>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {podcastShows.map((show) => (
              <button
                key={show.id}
                type="button"
                onClick={() => onOpenPodcastShow?.(show)}
                className="mf-glass mf-glass-hover w-32 shrink-0 rounded-2xl p-2 text-left"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={show.artworkUrl || "/icons/icon-192.png"}
                  alt={show.title}
                  className="aspect-square w-full rounded-xl object-cover"
                />
                <p className="mt-2 truncate text-xs font-bold">{show.title}</p>
                <p className="truncate text-[10px] text-[var(--mf-text-tertiary)]">{show.author}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-400">
          {error}
        </div>
      )}

      {/* Search Results OR Recent Searches */}
      {results.length > 0 ? (
        <div className="space-y-2">
          {results.map((item, idx) => {
            const active = currentTrack?.songId === item.videoId;
            const activateItem = () => {
              if (item.kind === "artist" && item.browseId) {
                void openBrowsePage(item.browseId, "artist");
              } else if (item.kind === "album" && item.browseId) {
                void openBrowsePage(item.browseId, "album");
              } else {
                void playTrack(item);
              }
            };
            return (
              <div
                key={`${item.videoId}_${idx}`}
                role="button"
                tabIndex={0}
                onClick={activateItem}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    activateItem();
                  }
                }}
                className={`mf-glass flex cursor-pointer items-center gap-3 rounded-2xl p-2.5 transition hover:bg-white/10 ${
                  active ? "ring-1 ring-[var(--mf-accent)]/60" : ""
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.thumbnailUrl || "/icons/icon-192.png"}
                  alt={item.title}
                  className={`h-12 w-12 shrink-0 object-cover ${
                    item.kind === "artist" ? "rounded-full" : "rounded-xl"
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold">{item.title}</p>
                  <p className="truncate text-[11px] text-[var(--mf-text-secondary)]">
                    {item.artist}
                    {item.durationText ? ` · ${item.durationText}` : ""}
                  </p>
                </div>
                {(item.kind === "song" || item.kind === "podcast") && (
                  <button
                    type="button"
                    aria-label={`More options for ${item.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenContextMenu(item);
                    }}
                    className="rounded-full p-2 text-[var(--mf-text-secondary)] hover:bg-white/10"
                  >
                    <MoreVertical className="h-4 w-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : searchedQuery && !loading && !error ? (
        <div className="mf-glass rounded-3xl p-8 text-center">
          <Search className="mx-auto h-8 w-8 text-[var(--mf-text-tertiary)]" />
          <p className="mt-2 text-sm font-extrabold">No results for &ldquo;{searchedQuery}&rdquo;</p>
          <p className="mt-1 text-xs text-[var(--mf-text-secondary)]">
            Try different keywords or switch the filter above.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setSearchedQuery("");
            }}
            className="mt-3 rounded-full bg-[var(--mf-accent)]/15 px-4 py-1.5 text-xs font-bold text-[var(--mf-accent)]"
          >
            Back to Recent Searches
          </button>
        </div>
      ) : (
        searchHistory.length > 0 && (
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold tracking-wider text-[var(--mf-text-secondary)] uppercase">
                Recent Searches
              </p>
              <button
                type="button"
                onClick={clearSearchHistory}
                className="text-xs font-bold text-[var(--mf-accent)]"
              >
                Clear All
              </button>
            </div>
            <div className="space-y-1.5">
              {searchHistory.map((item) => (
                <div
                  key={item}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setQuery(item);
                    void runSearch(item);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setQuery(item);
                      void runSearch(item);
                    }
                  }}
                  className="mf-glass flex cursor-pointer items-center justify-between rounded-2xl px-3.5 py-2.5 transition hover:bg-white/10"
                >
                  <div className="flex items-center gap-2.5">
                    <History className="h-3.5 w-3.5 text-[var(--mf-text-tertiary)]" />
                    <span className="text-xs font-medium">{item}</span>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${item} from search history`}
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteSearchHistoryItem(item);
                    }}
                    className="rounded-full p-1 text-[var(--mf-text-tertiary)] hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )
      )}
    </div>
  );
}
