import { NextRequest, NextResponse } from "next/server";
import { isWebEngineAllowed } from "@/lib/masterBridge";
import { fetchSafePublicUrl, isSafePublicPodcastUrl } from "@/lib/podcastEngine";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function proxyPodcastAudio(req: NextRequest) {
  const gate = await isWebEngineAllowed();
  if (!gate.allowed) {
    return NextResponse.json(
      { ok: false, error: gate.reason || "Engine disabled by Infinity Master" },
      { status: 503 },
    );
  }

  const rawSrc = req.nextUrl.searchParams.get("src") || "";
  if (!isSafePublicPodcastUrl(rawSrc)) {
    return NextResponse.json(
      { ok: false, error: "Invalid or unsafe podcast audio URL" },
      { status: 400 },
    );
  }

  const headers: Record<string, string> = {
    "User-Agent": "InfinityStream/2.0 (Podcast Audio Player)",
    Accept: "*/*",
  };
  const range = req.headers.get("range");
  if (range) headers.Range = range;

  const ac = new AbortController();
  const connectTimer = setTimeout(() => ac.abort(new Error("Podcast upstream timeout")), 20_000);
  const onAbort = () => ac.abort();
  req.signal.addEventListener("abort", onAbort, { once: true });

  try {
    const upstream = await fetchSafePublicUrl(rawSrc, {
      method: req.method === "HEAD" ? "HEAD" : "GET",
      headers,
      signal: ac.signal,
    });
    clearTimeout(connectTimer);
    req.signal.removeEventListener("abort", onAbort);

    if (!upstream.ok && upstream.status !== 206) {
      await upstream.body?.cancel().catch(() => {});
      return NextResponse.json(
        { ok: false, error: `Podcast CDN returned HTTP ${upstream.status}` },
        { status: 502 },
      );
    }

    const outHeaders = new Headers();
    outHeaders.set(
      "Content-Type",
      upstream.headers.get("content-type") || "audio/mpeg",
    );
    outHeaders.set("Accept-Ranges", upstream.headers.get("accept-ranges") || "bytes");
    const cl = upstream.headers.get("content-length");
    if (cl) outHeaders.set("Content-Length", cl);
    const cr = upstream.headers.get("content-range");
    if (cr) outHeaders.set("Content-Range", cr);
    outHeaders.set("Cache-Control", "private, max-age=1800");

    const downloadName = req.nextUrl.searchParams.get("downloadName");
    if (downloadName) {
      const safe = downloadName.replace(/[^a-zA-Z0-9._\s-]/g, "").trim() || "episode";
      const finalName = safe.endsWith(".mp3") ? safe : `${safe}.mp3`;
      outHeaders.set("Content-Disposition", `attachment; filename="${finalName}"`);
    }

    return new Response(req.method === "HEAD" ? null : upstream.body, {
      status: upstream.status,
      headers: outHeaders,
    });
  } catch (err) {
    clearTimeout(connectTimer);
    req.signal.removeEventListener("abort", onAbort);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Podcast stream failed" },
      { status: 502 },
    );
  }
}

export async function GET(req: NextRequest) {
  return proxyPodcastAudio(req);
}

export async function HEAD(req: NextRequest) {
  return proxyPodcastAudio(req);
}
