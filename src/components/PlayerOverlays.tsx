"use client";

import { useState } from "react";
import {
  Check,
  Download,
  Heart,
  ListMusic,
  ListPlus,
  Play,
  Plus,
  Radio,
  Share2,
  Timer,
  User,
  X,
} from "lucide-react";
import { useMusic } from "@/context/MusicContext";
import type { SearchResultItem, Track } from "@/lib/types";

export function AddToPlaylistModal({
  track,
  onClose,
}: {
  track: Track | SearchResultItem | null;
  onClose: () => void;
}) {
  const { playlists, createPlaylist, addTrackToPlaylist, removeTrackFromPlaylist, pushNotification } = useMusic();
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  if (!track) return null;

  const songId = "playCount" in track ? track.songId : track.videoId;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean || creating) return;
    setCreating(true);
    try {
      const pl = await createPlaylist(clean, track);
      setNewName("");
      pushNotification("Playlist Created", `Added "${track.title}" to ${pl.name}.`, "SUCCESS");
    } catch (err) {
      pushNotification(
        "Playlist Error",
        err instanceof Error ? err.message : "Could not create playlist.",
        "ERROR",
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 p-4 backdrop-blur-xs sm:items-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl border border-[var(--mf-border)] bg-[var(--mf-dialog)] p-5 text-[var(--mf-text)] shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-extrabold">Add to Playlist</h3>
            <p className="truncate text-xs text-[var(--mf-text-secondary)]">{track.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-full p-1.5 hover:bg-[var(--mf-text)]/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="mb-4 flex gap-2">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New playlist name…"
            className="min-w-0 flex-1 rounded-2xl border border-[var(--mf-border)] bg-[var(--mf-text)]/[0.06] px-3.5 py-2 text-xs text-[var(--mf-text)] outline-none placeholder:text-[var(--mf-text-tertiary)] focus:border-[var(--mf-accent)]"
          />
          <button
            type="submit"
            disabled={creating || !newName.trim()}
            className="inline-flex shrink-0 items-center gap-1 rounded-2xl bg-[var(--mf-accent)] px-4 py-2 text-xs font-bold text-white transition hover:brightness-110 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" /> {creating ? "Saving…" : "Create"}
          </button>
        </form>

        <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
          {playlists.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--mf-text-tertiary)]">
              No playlists yet. Create one above!
            </p>
          ) : (
            playlists.map((pl) => {
              const hasTrack = pl.trackIds.includes(songId);
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => {
                    if (hasTrack) {
                      void removeTrackFromPlaylist(pl.id, songId);
                    } else {
                      void addTrackToPlaylist(pl.id, track);
                      pushNotification("Added to Playlist", `"${track.title}" → ${pl.name}`, "SUCCESS");
                    }
                  }}
                  className="flex w-full items-center justify-between rounded-2xl border border-[var(--mf-border)] bg-[var(--mf-text)]/[0.05] px-3.5 py-2.5 text-left transition hover:bg-[var(--mf-text)]/[0.11]"
                >
                  <div className="min-w-0 flex-1 pr-2">
                    <p className="truncate text-xs font-bold">{pl.name}</p>
                    <p className="text-[11px] text-[var(--mf-text-secondary)]">
                      {pl.trackIds.length} track{pl.trackIds.length === 1 ? "" : "s"}
                    </p>
                  </div>
                  <div
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                      hasTrack ? "bg-[var(--mf-accent)] text-white" : "bg-[var(--mf-text)]/10 text-transparent"
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export function SleepTimerModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { sleepRemainingSec, startSleepTimer, cancelSleepTimer } = useMusic();
  const [customMin, setCustomMin] = useState("");
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 p-4 backdrop-blur-xs sm:items-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl border border-[var(--mf-border)] bg-[var(--mf-dialog)] p-5 shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Timer className="h-4 w-4 text-[var(--mf-accent)]" />
            <h3 className="text-base font-extrabold">Sleep Timer</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1.5 hover:bg-white/10">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {[10, 15, 20, 30, 45, 60].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                startSleepTimer(m);
                onClose();
              }}
              className="rounded-2xl border border-[var(--mf-border)] bg-white/5 py-2.5 text-xs font-bold transition hover:bg-[var(--mf-accent)]/20"
            >
              {m} min
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const val = Number(customMin);
            if (val > 0) {
              startSleepTimer(val);
              setCustomMin("");
              onClose();
            }
          }}
          className="mt-3 flex gap-2"
        >
          <input
            type="number"
            min={1}
            max={480}
            value={customMin}
            onChange={(e) => setCustomMin(e.target.value)}
            placeholder="Custom minutes…"
            className="min-w-0 flex-1 rounded-2xl border border-[var(--mf-border)] bg-white/5 px-3 py-2 text-xs outline-none"
          />
          <button
            type="submit"
            className="rounded-2xl bg-[var(--mf-accent)] px-4 py-2 text-xs font-bold text-white"
          >
            Set
          </button>
        </form>

        {sleepRemainingSec !== null && (
          <button
            type="button"
            onClick={() => {
              cancelSleepTimer();
              onClose();
            }}
            className="mt-3 w-full rounded-2xl border border-rose-500/40 bg-rose-500/15 py-2 text-xs font-bold text-rose-400"
          >
            Turn Off Timer ({Math.ceil(sleepRemainingSec / 60)}m left)
          </button>
        )}
      </div>
    </div>
  );
}

export function SongContextMenu({
  track,
  onClose,
  onAddToPlaylist,
  onBrowseArtist,
}: {
  track: Track | SearchResultItem | null;
  onClose: () => void;
  onAddToPlaylist: (item: Track | SearchResultItem) => void;
  onBrowseArtist?: (browseId: string) => void;
}) {
  const {
    favoriteIds,
    playTrack,
    playNextInQueue,
    enqueueTrack,
    toggleFavorite,
    downloadTrackOffline,
    pushNotification,
    isFeatureEnabled,
  } = useMusic();

  if (!track) return null;
  const songId = "playCount" in track ? track.songId : track.videoId;
  const artistBrowseId =
    "playCount" in track ? track.browseArtistId : track.artistBrowseId;
  const liked = favoriteIds.has(songId);

  const actions = [
    {
      label: "Play Now + Start Infinite Mix",
      icon: Play,
      onClick: () => void playTrack(track, { autoFillUpNext: true }),
    },
    {
      label: "Play Next",
      icon: Radio,
      onClick: () => playNextInQueue(track),
    },
    {
      label: "Add to Queue",
      icon: ListPlus,
      onClick: () => enqueueTrack(track),
    },
    {
      label: liked ? "Remove from Favorites" : "Add to Favorites",
      icon: Heart,
      onClick: () => void toggleFavorite(track),
    },
    {
      label: "Add to Playlist",
      icon: ListMusic,
      onClick: () => onAddToPlaylist(track),
    },
    ...(isFeatureEnabled("downloads")
      ? [
          {
            label: "Download Offline (.m4a)",
            icon: Download,
            onClick: () => void downloadTrackOffline(track),
          },
        ]
      : []),
    ...(artistBrowseId && onBrowseArtist
      ? [
          {
            label: "Open Artist Page",
            icon: User,
            onClick: () => onBrowseArtist(artistBrowseId),
          },
        ]
      : []),
    {
      label: "Copy YouTube Link",
      icon: Share2,
      onClick: () => {
        void navigator.clipboard?.writeText(`https://music.youtube.com/watch?v=${songId}`);
        pushNotification("Link Copied", `https://music.youtube.com/watch?v=${songId}`, "INFO");
      },
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 p-4 backdrop-blur-xs sm:items-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl border border-[var(--mf-border)] bg-[var(--mf-dialog)] p-4 shadow-2xl"
      >
        <div className="mb-3 flex items-center gap-3 border-b border-[var(--mf-border)] pb-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={("artworkUrl" in track ? track.artworkUrl : track.thumbnailUrl) || "/icons/icon-192.png"}
            alt={track.title}
            className="h-11 w-11 rounded-xl object-cover"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-extrabold">{track.title}</p>
            <p className="truncate text-[11px] text-[var(--mf-text-secondary)]">{track.artist}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1 hover:bg-white/10">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-1">
          {actions.map((a) => (
            <button
              key={a.label}
              type="button"
              onClick={() => {
                a.onClick();
                onClose();
              }}
              className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-xs font-semibold transition hover:bg-white/10"
            >
              <a.icon className="h-4 w-4 text-[var(--mf-accent)]" />
              <span>{a.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
