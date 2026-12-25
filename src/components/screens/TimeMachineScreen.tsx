"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, Clock, Play, Sparkles } from "lucide-react";
import { useMusic } from "@/context/MusicContext";
import type { ListeningEvent } from "@/lib/types";

type Period = "ALL" | "TODAY" | "WEEK" | "MONTH";

function formatDur(ms: number): string {
  if (ms <= 0) return "0m";
  const m = Math.floor(ms / 60_000);
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}h ${m % 60}m` : `${m}m`;
}

export default function TimeMachineScreen({ onBack }: { onBack?: () => void }) {
  const { events, tracks, playTrack } = useMusic();
  const [period, setPeriod] = useState<Period>("ALL");
  const [nowRef] = useState(() => Date.now());

  const trackMap = useMemo(() => new Map(tracks.map((t) => [t.songId, t])), [tracks]);

  const filtered = useMemo(() => {
    const cutoff =
      period === "TODAY"
        ? new Date().setHours(0, 0, 0, 0)
        : period === "WEEK"
          ? nowRef - 7 * 86_400_000
          : period === "MONTH"
            ? nowRef - 30 * 86_400_000
            : 0;
    return events.filter((e) => e.timestamp >= cutoff);
  }, [events, nowRef, period]);

  const stats = useMemo(() => {
    const starts = filtered.filter((e) => e.eventType === "START");
    const uniqueSongs = new Set(filtered.map((e) => e.songId));
    const totalMs = starts.reduce((sum, e) => sum + Math.max(120_000, e.durationMs), 0);
    return {
      totalTracks: starts.length,
      durationLabel: formatDur(totalMs),
      discoveries: uniqueSongs.size,
    };
  }, [filtered]);

  const grouped = useMemo(() => {
    const groups = new Map<string, ListeningEvent[]>();
    for (const ev of filtered) {
      const label = new Date(ev.timestamp).toLocaleDateString([], {
        weekday: "short",
        month: "short",
        day: "numeric",
      });
      const list = groups.get(label) ?? [];
      list.push(ev);
      groups.set(label, list);
    }
    return Array.from(groups.entries());
  }, [filtered]);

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
          <div className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-[var(--mf-accent)]" />
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Time Machine</h1>
          </div>
          <p className="mt-1 text-xs text-[var(--mf-text-secondary)]">Your listening journey across time</p>
        </div>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="mf-glass rounded-2xl p-3.5 text-center">
          <p className="text-xl font-extrabold text-[var(--mf-accent)]">{stats.totalTracks}</p>
          <p className="text-[11px] text-[var(--mf-text-secondary)]">Plays</p>
        </div>
        <div className="mf-glass rounded-2xl p-3.5 text-center">
          <p className="text-xl font-extrabold text-amber-400">{stats.durationLabel}</p>
          <p className="text-[11px] text-[var(--mf-text-secondary)]">Duration</p>
        </div>
        <div className="mf-glass rounded-2xl p-3.5 text-center">
          <p className="text-xl font-extrabold text-cyan-400">{stats.discoveries}</p>
          <p className="text-[11px] text-[var(--mf-text-secondary)]">Tracks</p>
        </div>
      </div>

      {/* Period Selector */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: "ALL", label: "All Time" },
            { id: "TODAY", label: "Today" },
            { id: "WEEK", label: "This Week" },
            { id: "MONTH", label: "This Month" },
          ] as Array<{ id: Period; label: string }>
        ).map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setPeriod(p.id)}
            className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
              period === p.id
                ? "bg-[var(--mf-accent)] text-white"
                : "mf-glass text-[var(--mf-text-secondary)]"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {grouped.length === 0 ? (
        <div className="mf-glass rounded-3xl p-8 text-center">
          <Sparkles className="mx-auto h-8 w-8 text-[var(--mf-text-tertiary)]" />
          <p className="mt-2 text-xs font-bold">No listening history in this period yet</p>
          <p className="mt-1 text-[11px] text-[var(--mf-text-secondary)]">
            Play any track and Music Memory will log your timeline automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {grouped.map(([dayLabel, list]) => (
            <section key={dayLabel} className="space-y-2">
              <h2 className="text-xs font-bold tracking-wider text-[var(--mf-text-secondary)] uppercase">
                {dayLabel}
              </h2>
              <div className="space-y-2 border-l border-[var(--mf-accent)]/30 pl-4">
                {list.slice(0, 40).map((ev) => {
                  const badgeColor =
                    ev.eventType === "COMPLETE"
                      ? "text-emerald-400 bg-emerald-500/15"
                      : ev.eventType === "SKIP"
                        ? "text-amber-400 bg-amber-500/15"
                        : ev.eventType === "ERROR"
                          ? "text-rose-400 bg-rose-500/15"
                          : "text-[var(--mf-accent)] bg-[var(--mf-accent)]/15";

                  const tr = trackMap.get(ev.songId) ?? {
                    songId: ev.songId,
                    title: ev.title,
                    artist: ev.artist,
                    artworkUrl: ev.artworkUrl,
                    playCount: 1,
                    lastPlayedAt: ev.timestamp,
                    addedAt: ev.timestamp,
                    lastPlayedPositionMs: ev.positionMs,
                    lastPlayedDurationMs: ev.durationMs,
                  };

                  return (
                    <div
                      key={ev.id}
                      onClick={() => void playTrack(tr)}
                      className="mf-glass flex cursor-pointer items-center gap-3 rounded-2xl p-2.5 transition hover:bg-white/10"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={ev.artworkUrl || "/icons/icon-192.png"}
                        alt={ev.title}
                        className="h-10 w-10 shrink-0 rounded-xl object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold">{ev.title}</p>
                        <p className="truncate text-[11px] text-[var(--mf-text-secondary)]">
                          {ev.artist} ·{" "}
                          {new Date(ev.timestamp).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      </div>
                      <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${badgeColor}`}>
                        {ev.eventType}
                      </span>
                      <Play className="h-3.5 w-3.5 shrink-0 text-[var(--mf-text-tertiary)]" />
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
