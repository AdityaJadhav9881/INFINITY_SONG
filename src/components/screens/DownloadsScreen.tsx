"use client";

import { ArrowLeft, CloudDownload, HardDrive, Loader2, Play, Trash2 } from "lucide-react";
import { useMusic } from "@/context/MusicContext";

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export default function DownloadsScreen({ onBack }: { onBack?: () => void }) {
  const { offlineTracks, downloadJobs, preferences, playTrack, deleteOfflineTrack } = useMusic();

  const activeJobs = Object.values(downloadJobs).filter(
    (j) => j.status === "DOWNLOADING" || j.status === "QUEUED" || j.status === "FAILED",
  );
  const totalBytes = offlineTracks.reduce((sum, t) => sum + t.sizeBytes, 0);

  return (
    <div className="space-y-6 pb-48">
      <div className="flex items-start gap-3 pt-2">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Go back"
            className="mf-glass mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--mf-text-secondary)] transition hover:text-[var(--mf-text)]"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
        )}
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Offline Downloads</h1>
          <p className="mt-1 text-xs text-[var(--mf-text-secondary)]">
            Saved in browser storage for zero-network playback · Target Quality:{" "}
            <span className="font-bold text-[var(--mf-accent)]">{preferences.audioQuality}</span>
          </p>
        </div>
      </div>

      {/* Storage Banner */}
      <div className="mf-glass flex items-center justify-between rounded-3xl p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-cyan-500/15 text-cyan-400">
            <HardDrive className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-extrabold">{offlineTracks.length} Offline Tracks</p>
            <p className="text-xs text-[var(--mf-text-secondary)]">
              {formatBytes(totalBytes)} stored locally in IndexedDB
            </p>
          </div>
        </div>
      </div>

      {/* Active Jobs */}
      {activeJobs.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-sm font-extrabold text-[var(--mf-text-secondary)] uppercase">
            Download Queue
          </h2>
          {activeJobs.map((job) => (
            <div key={job.songId} className="mf-glass rounded-2xl p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold">{job.title}</p>
                  <p className="text-[11px] text-[var(--mf-text-secondary)]">
                    {job.status === "FAILED"
                      ? `Failed: ${job.error || "Unknown error"}`
                      : `${Math.round(job.progress * 100)}% · ${formatBytes(job.speedBps)}/s`}
                  </p>
                </div>
                {job.status === "DOWNLOADING" && (
                  <Loader2 className="h-4 w-4 animate-spin text-[var(--mf-accent)]" />
                )}
              </div>
              {job.status !== "FAILED" && (
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-[var(--mf-accent)] transition-[width] duration-200"
                    style={{ width: `${Math.round(job.progress * 100)}%` }}
                  />
                </div>
              )}
            </div>
          ))}
        </section>
      )}

      {/* Downloaded Tracks */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-extrabold">Downloaded Music</h2>
        {offlineTracks.length === 0 ? (
          <div className="mf-glass rounded-3xl p-8 text-center">
            <CloudDownload className="mx-auto h-8 w-8 text-[var(--mf-text-tertiary)]" />
            <p className="mt-2 text-xs font-bold">No offline tracks yet</p>
            <p className="mt-1 text-[11px] text-[var(--mf-text-secondary)]">
              Tap the Download button in the player or 3-dot menu on any song to save it offline.
            </p>
          </div>
        ) : (
          offlineTracks.map((tr) => (
            <div
              key={tr.songId}
              role="button"
              tabIndex={0}
              onClick={() =>
                void playTrack({
                  songId: tr.songId,
                  title: tr.title,
                  artist: tr.artist,
                  artworkUrl: tr.artworkUrl,
                  playCount: 0,
                  lastPlayedAt: 0,
                  addedAt: tr.downloadedAt,
                  lastPlayedPositionMs: 0,
                  lastPlayedDurationMs: 0,
                })
              }
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  void playTrack({
                    songId: tr.songId,
                    title: tr.title,
                    artist: tr.artist,
                    artworkUrl: tr.artworkUrl,
                    playCount: 0,
                    lastPlayedAt: 0,
                    addedAt: tr.downloadedAt,
                    lastPlayedPositionMs: 0,
                    lastPlayedDurationMs: 0,
                  });
                }
              }}
              className="mf-glass flex cursor-pointer items-center gap-3 rounded-2xl p-2.5 transition hover:bg-white/10"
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
                  {tr.artist} · {formatBytes(tr.sizeBytes)} · {tr.quality}
                </p>
              </div>
              <button
                type="button"
                aria-label={`Play ${tr.title} offline`}
                className="rounded-full bg-[var(--mf-accent)]/15 p-2 text-[var(--mf-accent)]"
                title="Play offline"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
              </button>
              <button
                type="button"
                aria-label={`Delete offline copy of ${tr.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  void deleteOfflineTrack(tr.songId);
                }}
                className="rounded-full p-2 text-[var(--mf-text-tertiary)] hover:text-rose-400"
                title="Delete offline copy"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
