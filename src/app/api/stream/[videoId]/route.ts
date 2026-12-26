import { NextRequest, NextResponse } from "next/server";
import { isWebEngineAllowed } from "@/lib/masterBridge";
import {
  invalidateCachedStream,
  normalizeVideoId,
  resolveAudioStream,
} from "@/lib/ytEngine";
import type { AudioQuality } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function proxyAudioRequest(req: NextRequest, videoId: string) {
  const gate = await isWebEngineAllowed();
  if (!gate.allowed) {
    return NextResponse.json(
      { ok: false, error: gate.reason || "Engine disabled by Infinity Master" },
      { status: 503 },
    );
  }

  const qualityParam = (req.nextUrl.searchParams.get("quality") || "High") as AudioQuality;
  const requestedQuality: AudioQuality =
    qualityParam === "Low" || qualityParam === "Medium" || qualityParam === "Lossless"
      ? qualityParam
      : "High";
  const quality: AudioQuality = gate.control.forceAudioQuality
    ? gate.control.audioQuality
    : requestedQuality;
  const downloadName = req.nextUrl.searchParams.get("downloadName");
  const hintTitle = req.nextUrl.searchParams.get("title") || undefined;
  const hintArtist = req.nextUrl.searchParams.get("artist") || undefined;
  const hintDurationRaw = Number(req.nextUrl.searchParams.get("duration") || 0);
  const hintDurationSec =
    Number.isFinite(hintDurationRaw) && hintDurationRaw > 0
      ? Math.round(hintDurationRaw)
      : undefined;
  const hints =
    hintTitle || hintArtist || hintDurationSec
      ? { title: hintTitle, artist: hintArtist, durationSec: hintDurationSec }
      : undefined;
  const rangeHeader = req.headers.get("range");

  let streamInfo = await resolveAudioStream(videoId, quality, true, hints);

  const fetchUpstream = async (info: typeof streamInfo) => {
    const hdrs: Record<string, string> = {
      "User-Agent": info.userAgent,
      Accept: "*/*",
      ...(info.extraHeaders ?? {}),
    };
    if (rangeHeader) hdrs.Range = rangeHeader;
    const ac = new AbortController();
    const connectTimer = setTimeout(() => ac.abort(new Error("Upstream connect timeout")), 25_000);
    const onReqAbort = () => ac.abort();
    req.signal.addEventListener("abort", onReqAbort, { once: true });
    try {
      const res = await fetch(info.url, { headers: hdrs, signal: ac.signal });
      clearTimeout(connectTimer);
      req.signal.removeEventListener("abort", onReqAbort);
      return res;
    } catch (err) {
      clearTimeout(connectTimer);
      req.signal.removeEventListener("abort", onReqAbort);
      throw err;
    }
  };

  let upstream = await fetchUpstream(streamInfo);

  // Self-heal retry once if googlevideo link expired or returned 403
  if (upstream.status === 403 || upstream.status === 410 || upstream.status === 404) {
    invalidateCachedStream(videoId);
    streamInfo = await resolveAudioStream(videoId, quality, true, hints);
    upstream = await fetchUpstream(streamInfo);
  }

  if (!upstream.ok && upstream.status !== 206) {
    const upDetail = await upstream.text().catch(() => "");
    return NextResponse.json(
      {
        ok: false,
        error: upDetail
          ? `Upstream audio returned HTTP ${upstream.status}: ${upDetail.slice(0, 140)}`
          : `Upstream audio returned HTTP ${upstream.status}`,
      },
      { status: 502 },
    );
  }

  const outHeaders = new Headers();
  outHeaders.set(
    "Content-Type",
    upstream.headers.get("content-type") || streamInfo.mimeType || "audio/mp4",
  );
  outHeaders.set("Accept-Ranges", upstream.headers.get("accept-ranges") || "bytes");
  const cl = upstream.headers.get("content-length");
  if (cl) outHeaders.set("Content-Length", cl);
  const cr = upstream.headers.get("content-range");
  if (cr) outHeaders.set("Content-Range", cr);
  outHeaders.set("Cache-Control", "private, max-age=1800");
  if (downloadName) {
    const safeName = downloadName.replace(/[^a-zA-Z0-9._\s-]/g, "").trim() || `${videoId}.m4a`;
    const ext = streamInfo.mimeType.includes("webm") ? ".webm" : ".m4a";
    const finalName = safeName.endsWith(ext) ? safeName : `${safeName}${ext}`;
    outHeaders.set("Content-Disposition", `attachment; filename="${finalName}"`);
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: outHeaders,
  });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ videoId: string }> },
) {
  try {
    const { videoId: rawId } = await context.params;
    const videoId = normalizeVideoId(rawId);
    if (!videoId) {
      return NextResponse.json({ ok: false, error: "Invalid videoId" }, { status: 400 });
    }
    return await proxyAudioRequest(req, videoId);
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Stream extraction failed" },
      { status: 502 },
    );
  }
}

export async function HEAD(
  req: NextRequest,
  context: { params: Promise<{ videoId: string }> },
) {
  try {
    const gate = await isWebEngineAllowed();
    if (!gate.allowed) return new Response(null, { status: 503 });

    const { videoId: rawId } = await context.params;
    const videoId = normalizeVideoId(rawId);
    if (!videoId) return new Response(null, { status: 400 });
    const qualityParam = (req.nextUrl.searchParams.get("quality") || "High") as AudioQuality;
    const requestedQuality: AudioQuality =
      qualityParam === "Low" || qualityParam === "Medium" || qualityParam === "Lossless"
        ? qualityParam
        : "High";
    const quality: AudioQuality = gate.control.forceAudioQuality
      ? gate.control.audioQuality
      : requestedQuality;
    const hintTitle = req.nextUrl.searchParams.get("title") || undefined;
    const hintArtist = req.nextUrl.searchParams.get("artist") || undefined;
    const hintDurationRaw = Number(req.nextUrl.searchParams.get("duration") || 0);
    const hintDurationSec =
      Number.isFinite(hintDurationRaw) && hintDurationRaw > 0
        ? Math.round(hintDurationRaw)
        : undefined;
    const hints =
      hintTitle || hintArtist || hintDurationSec
        ? { title: hintTitle, artist: hintArtist, durationSec: hintDurationSec }
        : undefined;
    const streamInfo = await resolveAudioStream(videoId, quality, true, hints);
    const headers = new Headers();
    headers.set("Content-Type", streamInfo.mimeType);
    headers.set("Accept-Ranges", "bytes");
    if (streamInfo.contentLength > 0) {
      headers.set("Content-Length", String(streamInfo.contentLength));
    }
    return new Response(null, { status: 200, headers });
  } catch {
    return new Response(null, { status: 502 });
  }
}
