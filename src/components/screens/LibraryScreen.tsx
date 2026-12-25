"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeft,
  Clock,
  Copy,
  Edit3,
  Heart,
  ListMusic,
  MoreVertical,
  Orbit,
  Play,
  Plus,
  Search,
  Shuffle,
  Trash2,
} from "lucide-react";
import { useMusic } from "@/context/MusicContext";
import type { NavTab, SearchResultItem, Track } from "@/lib/types";

export type LibraryFilter = "ALL" | "PLAYLISTS" | "FAVORITES" | "DOWNLOADS";
export type LibrarySort = "RECENT" | "ADDED_DESC" | "TITLE_ASC" | "ARTIST_ASC" | "MOST_PLAYED";

export default function LibraryScreen({
  initialFilter = "ALL",
  selectedPlaylistId,
  onSelectPlaylistId,
  onNavigate,
  onOpenContextMenu,
  onBack,
}: {
  initialFilter?: LibraryFilter;
  selectedPlaylistId: string | null;
  onSelectPlaylistId: (id: string | null) => void;
  onNavigate: (tab: NavTab) => void;
  onOpenContextMenu: (item: Track | SearchResultItem) => void;
  onBack?: () => void;
}) {
  const {
    tracks,
    favoriteIds,
    playlists,
    offlineTracks,
    currentTrack,
    playTrack,
    playQueue,
    toggleFavorite,
    createPlaylist,
    renamePlaylist,
    duplicatePlaylist,
    deletePlaylist,
    removeTrackFromPlaylist,
  } = useMusic();

  const [filter, setFilter] = useState<LibraryFilter>(initialFilter);
  const [sort, setSort] = useState<LibrarySort>("RECENT");
  const [searchQ, setSearchQ] = useState("");
  const [newPlName, setNewPlName] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");

  const trackMap = useMemo(() => new Map(tracks.map((t) => [t.songId, t])), [tracks]);
  const offlineSet = useMemo(() => new Set(offlineTracks.map((o) => o.songId)), [offlineTracks]);

  const filteredTracks = useMemo(() => {
    let base = [...tracks];
    if (filter === "FAVORITES") base = base.filter((t) => favoriteIds.has(t.songId));
    if (filter === "DOWNLOADS") base = base.filter((t) => offlineSet.has(t.songId));
    if (searchQ.trim()) {
      const q = searchQ.trim().toLowerCase();
      base = base.filter(
        (t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q),
      );
    }
    base.sort((a, b) => {
      if (sort === "TITLE_ASC") return a.title.localeCompare(b.title);
      if (sort === "ARTIST_ASC") return a.artist.localeCompare(b.artist);
      if (sort === "MOST_PLAYED") return b.playCount - a.playCount;
      if (sort === "ADDED_DESC") return b.addedAt - a.addedAt;
      return b.lastPlayedAt - a.lastPlayedAt;
    });
    return base;
  }, [favoriteIds, filter, offlineSet, searchQ, sort, tracks]);

  const activePlaylist = selectedPlaylistId
    ? playlists.find((p) => p.id === selectedPlaylistId) ?? null
    : null;

  if (activePlaylist) {
    const plTracks = activePlaylist.trackIds
      .map((id) => trackMap.get(id))
      .filter((t): t is Track => Boolean(t));

    return (
      <div className="space-y-5 pb-44">
        <button
          type="button"
          onClick={() => {
            setRenaming(false);
            onSelectPlaylistId(null);
          }}
          className="mf-glass inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Library
        </button>

        <div className="mf-glass space-y-4 rounded-3xl p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            {renaming ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void renamePlaylist(activePlaylist.id, renameDraft);
                  setRenaming(false);
                }}
                className="flex flex-1 gap-2"
              >
                <input
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  className="min-w-0 flex-1 rounded-2xl border border-[var(--mf-border)] bg-white/5 px-3 py-2 text-sm font-bold outline-none"
                  autoFocus
                />
                <button
                  type="submit"
                  className="rounded-2xl bg-[var(--mf-accent)] px-4 py-2 text-xs font-bold text-white"
                >
                  Save
                </button>
              </form>
            ) : (
              <div>
                <p className="text-[10px] font-bold tracking-widest text-[var(--mf-accent)] uppercase">
                  Playlist
                </p>
                <h1 className="text-2xl font-extrabold">{activePlaylist.name}</h1>
                <p className="text-xs text-[var(--mf-text-secondary)]">
                  {plTracks.length} track{plTracks.length === 1 ? "" : "s"}
                </p>
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setRenameDraft(activePlaylist.name);
                  setRenaming(true);
                }}
                className="rounded-full bg-white/10 p-2 hover:bg-white/15"
                title="Rename"
              >
                <Edit3 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => void duplicatePlaylist(activePlaylist.id)}
                className="rounded-full bg-white/10 p-2 hover:bg-white/15"
                title="Duplicate"
              >
                <Copy className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  void deletePlaylist(activePlaylist.id);
                  onSelectPlaylistId(null);
                }}
                className="rounded-full bg-rose-500/15 p-2 text-rose-400 hover:bg-rose-500/25"
                title="Delete"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          {plTracks.length > 0 && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void playQueue(plTracks, 0)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--mf-accent)] px-5 py-2 text-xs font-extrabold text-white"
              >
                <Play className="h-3.5 w-3.5 fill-current" /> Play All
              </button>
              <button
                type="button"
                onClick={() => {
                  const shuffled = [...plTracks].sort(() => Math.random() - 0.5);
                  void playQueue(shuffled, 0);
                }}
                className="mf-glass inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold"
              >
                <Shuffle className="h-3.5 w-3.5" /> Shuffle
              </button>
            </div>
          )}
        </div>

        <div className="space-y-2">
          {plTracks.length === 0 ? (
            <p className="py-10 text-center text-xs text-[var(--mf-text-tertiary)]">
              No tracks in this playlist yet. Use the 3-dot menu on any song to add it!
            </p>
          ) : (
            plTracks.map((tr, idx) => (
              <div
                key={tr.songId}
                role="button"
                tabIndex={0}
                onClick={() => void playQueue(plTracks, idx)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    void playQueue(plTracks, idx);
                  }
                }}
                className="mf-glass flex cursor-pointer items-center gap-3 rounded-2xl p-2.5 transition hover:bg-white/10"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={tr.artworkUrl || "/icons/icon-192.png"}
                  alt={tr.title}
                  className="h-11 w-11 rounded-xl object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold">{tr.title}</p>
                  <p className="truncate text-[11px] text-[var(--mf-text-secondary)]">{tr.artist}</p>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void removeTrackFromPlaylist(activePlaylist.id, tr.songId);
                  }}
                  className="rounded-full p-1.5 text-[var(--mf-text-tertiary)] hover:text-rose-400"
                  title="Remove from playlist"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-48">
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <div className="flex items-center gap-3">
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
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Your Library</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate("timemachine")}
            className="mf-glass inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold"
          >
            <Clock className="h-3.5 w-3.5 text-[var(--mf-accent)]" /> Time Machine
          </button>
          <button
            type="button"
            onClick={() => onNavigate("galaxy")}
            className="mf-glass inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold"
          >
            <Orbit className="h-3.5 w-3.5 text-cyan-400" /> Galaxy
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="mf-glass flex flex-1 items-center gap-2 rounded-2xl px-3.5 py-2.5">
          <Search className="h-4 w-4 text-[var(--mf-text-tertiary)]" />
          <input
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Filter your library…"
            className="min-w-0 flex-1 bg-transparent text-xs outline-none"
          />
        </div>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as LibrarySort)}
          className="mf-glass rounded-2xl bg-[var(--mf-dialog)] px-3.5 py-2.5 text-xs font-bold outline-none"
        >
          <option value="RECENT">Recently Played</option>
          <option value="ADDED_DESC">Recently Added</option>
          <option value="MOST_PLAYED">Most Played</option>
          <option value="TITLE_ASC">Title A–Z</option>
          <option value="ARTIST_ASC">Artist A–Z</option>
        </select>
      </div>

      <div className="flex flex-wrap gap-2">
        {(["ALL", "PLAYLISTS", "FAVORITES", "DOWNLOADS"] as LibraryFilter[]).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
              filter === f
                ? "bg-[var(--mf-accent)] text-white"
                : "mf-glass text-[var(--mf-text-secondary)]"
            }`}
          >
            {f[0] + f.slice(1).toLowerCase()}
          </button>
        ))}
      </div>

      {/* Playlists Section */}
      {(filter === "ALL" || filter === "PLAYLISTS") && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-extrabold">Playlists ({playlists.length})</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newPlName.trim()) return;
                void createPlaylist(newPlName.trim());
                setNewPlName("");
              }}
              className="flex gap-1.5"
            >
              <input
                value={newPlName}
                onChange={(e) => setNewPlName(e.target.value)}
                placeholder="New playlist…"
                className="mf-glass w-36 rounded-full px-3 py-1.5 text-xs outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-full bg-[var(--mf-accent)] px-3 py-1.5 text-xs font-bold text-white"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </form>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {playlists.map((pl) => (
              <button
                key={pl.id}
                type="button"
                onClick={() => onSelectPlaylistId(pl.id)}
                className="mf-glass flex items-center gap-3 rounded-2xl p-3 text-left transition hover:bg-white/10"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--mf-accent)]/20 text-[var(--mf-accent)]">
                  <ListMusic className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold">{pl.name}</p>
                  <p className="text-[11px] text-[var(--mf-text-secondary)]">
                    {pl.trackIds.length} songs
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Songs Section */}
      {filter !== "PLAYLISTS" && (
        <section className="space-y-2">
          <h2 className="text-base font-extrabold">
            Tracks ({filteredTracks.length})
          </h2>
          {filteredTracks.length === 0 ? (
            <div className="mf-glass rounded-2xl p-8 text-center text-xs text-[var(--mf-text-tertiary)]">
              No tracks match this filter yet. Search and play music to build your library!
            </div>
          ) : (
            filteredTracks.map((tr) => {
              const liked = favoriteIds.has(tr.songId);
              const active = currentTrack?.songId === tr.songId;
              return (
                <div
                  key={tr.songId}
                  role="button"
                  tabIndex={0}
                  onClick={() => void playTrack(tr)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      void playTrack(tr);
                    }
                  }}
                  className={`mf-glass flex cursor-pointer items-center gap-3 rounded-2xl p-2.5 transition hover:bg-white/10 ${
                    active ? "ring-1 ring-[var(--mf-accent)]/50" : ""
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={tr.artworkUrl || "/icons/icon-192.png"}
                    alt={tr.title}
                    className="h-11 w-11 shrink-0 rounded-xl object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold">{tr.title}</p>
                    <p className="truncate text-[11px] text-[var(--mf-text-secondary)]">
                      {tr.artist}
                      {tr.playCount > 0 ? ` · ${tr.playCount} plays` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={liked ? `Remove ${tr.title} from favorites` : `Add ${tr.title} to favorites`}
                    onClick={(e) => {
                      e.stopPropagation();
                      void toggleFavorite(tr);
                    }}
                    className="rounded-full p-1.5 hover:bg-white/10"
                  >
                    <Heart
                      className={`h-4 w-4 ${
                        liked ? "fill-rose-500 text-rose-500" : "text-[var(--mf-text-tertiary)]"
                      }`}
                    />
                  </button>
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
              );
            })
          )}
        </section>
      )}
    </div>
  );
}
