"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Orbit, ZoomIn, ZoomOut } from "lucide-react";
import { useMusic } from "@/context/MusicContext";
import type { Track } from "@/lib/types";

interface GalaxyNode {
  track: Track;
  x: number;
  y: number;
  radius: number;
  color: string;
}

export default function MusicGalaxyScreen({ onBack }: { onBack?: () => void }) {
  const { tracks, favoriteIds, currentTrack, playTrack, preferences } = useMusic();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  // Tracked so a window resize / orientation change re-runs the draw pass —
  // otherwise the backing store keeps its old pixel size and renders blurry.
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const dragRef = useRef<{ active: boolean; x: number; y: number; moved: boolean }>({
    active: false,
    x: 0,
    y: 0,
    moved: false,
  });

  const nodes = useMemo<GalaxyNode[]>(() => {
    const sample = tracks.slice(0, 36);
    return sample.map((t, i) => {
      const ring = Math.floor(i / 8) + 1;
      const angle = ((i % 8) / Math.min(8, sample.length)) * Math.PI * 2 + ring * 0.45;
      const dist = ring * 82;
      const fav = favoriteIds.has(t.songId);
      return {
        track: t,
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist,
        radius: Math.min(26, 12 + Math.sqrt(Math.max(1, t.playCount)) * 4),
        color: currentTrack?.songId === t.songId ? "#22D3EE" : fav ? "#FB7185" : "#7C6CFF",
      };
    });
  }, [currentTrack?.songId, favoriteIds, tracks]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round((viewport.w || rect.width) * dpr));
    canvas.height = Math.max(1, Math.round((viewport.h || rect.height) * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.clearRect(0, 0, rect.width, rect.height);
    ctx.save();
    ctx.translate(rect.width / 2 + offset.x, rect.height / 2 + offset.y);
    ctx.scale(zoom, zoom);

    // Draw edges connecting same-artist or adjacent tracks
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const a = nodes[i];
        const b = nodes[j];
        const sameArtist = a.track.artist.toLowerCase() === b.track.artist.toLowerCase();
        if (!sameArtist && j - i > 2) continue;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = sameArtist ? "rgba(34,211,238,0.34)" : "rgba(124,108,255,0.16)";
        ctx.lineWidth = sameArtist ? 1.5 : 0.8;
        ctx.stroke();
      }
    }

    // Draw nodes
    for (const n of nodes) {
      const grad = ctx.createRadialGradient(n.x, n.y, 1, n.x, n.y, n.radius * 2.2);
      grad.addColorStop(0, `${n.color}66`);
      grad.addColorStop(1, "transparent");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.radius * 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
      ctx.fillStyle = n.color;
      ctx.fill();

      const isLightTheme =
        typeof document !== "undefined" &&
        document.documentElement.getAttribute("data-theme") === "light";
      ctx.fillStyle = isLightTheme ? "rgba(15,23,42,0.88)" : "rgba(245,245,247,0.88)";
      ctx.font = "600 10px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(n.track.title.slice(0, 18), n.x, n.y + n.radius + 13);
    }

    ctx.restore();
  }, [nodes, offset, zoom, viewport, preferences.themeMode]);

  // Re-measure on resize so the canvas backing store always matches its layout box.
  useEffect(() => {
    const measure = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const r = canvas.getBoundingClientRect();
      setViewport((prev) =>
        Math.abs(prev.w - r.width) < 1 && Math.abs(prev.h - r.height) < 1
          ? prev
          : { w: r.width, h: r.height },
      );
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("orientationchange", measure);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("orientationchange", measure);
    };
  }, []);

  const handleCanvasClick = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const worldX = (clientX - rect.left - rect.width / 2 - offset.x) / zoom;
    const worldY = (clientY - rect.top - rect.height / 2 - offset.y) / zoom;

    const hit = nodes.find((n) => Math.hypot(n.x - worldX, n.y - worldY) <= n.radius + 8);
    if (hit) void playTrack(hit.track);
  };

  return (
    <div className="space-y-4 pb-48">
      <div className="flex items-center justify-between gap-2 pt-2">
        <div className="flex items-start gap-3">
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
              <Orbit className="h-5 w-5 text-cyan-400" />
              <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Music Galaxy</h1>
            </div>
            <p className="mt-1 text-xs text-[var(--mf-text-secondary)]">
              Interactive 2D constellation of your library ({nodes.length} nodes). Drag to pan, tap any star to play.
            </p>
          </div>
        </div>

        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.8, z + 0.25))}
            className="mf-glass rounded-full p-2"
            aria-label="Zoom in"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.4, z - 0.25))}
            className="mf-glass rounded-full p-2"
            aria-label="Zoom out"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Height is viewport-bound: a fixed 520px panel swallows most of a phone
          screen, and `touch-none` means swipes over it pan the galaxy instead of
          scrolling the page — so keep the panel short enough to scroll past. */}
      <div className="mf-glass relative h-[min(520px,58vh)] w-full overflow-hidden rounded-3xl">
        {nodes.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            <Orbit className="h-10 w-10 text-[var(--mf-text-tertiary)]" />
            <p className="mt-2 text-xs font-bold">Your Music Galaxy is waiting to bloom</p>
            <p className="mt-1 text-[11px] text-[var(--mf-text-secondary)]">
              Play songs in Search or Home to illuminate stars and artist connections.
            </p>
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            onPointerDown={(e) => {
              // Capture so pointerup still fires if the finger is released
              // outside the canvas — otherwise `active` stays stuck true and
              // tap-to-play silently stops working.
              e.currentTarget.setPointerCapture?.(e.pointerId);
              dragRef.current = { active: true, x: e.clientX, y: e.clientY, moved: false };
            }}
            onPointerMove={(e) => {
              if (!dragRef.current.active) return;
              const dx = e.clientX - dragRef.current.x;
              const dy = e.clientY - dragRef.current.y;
              if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragRef.current.moved = true;
              dragRef.current.x = e.clientX;
              dragRef.current.y = e.clientY;
              setOffset((o) => ({ x: o.x + dx, y: o.y + dy }));
            }}
            onPointerUp={(e) => {
              const wasTap = !dragRef.current.moved;
              dragRef.current.active = false;
              if (wasTap) handleCanvasClick(e.clientX, e.clientY);
            }}
            onPointerCancel={() => {
              dragRef.current.active = false;
            }}
            className="h-full w-full cursor-grab touch-none active:cursor-grabbing"
          />
        )}
      </div>
    </div>
  );
}
