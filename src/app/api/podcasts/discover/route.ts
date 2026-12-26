import { NextRequest, NextResponse } from "next/server";
import { isWebEngineAllowed } from "@/lib/masterBridge";
import { getTopPodcasts, searchPodcastsAndEpisodes } from "@/lib/podcastEngine";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const gate = await isWebEngineAllowed();
    if (!gate.allowed) {
      return NextResponse.json(
        { ok: false, error: gate.reason || "Engine disabled by Infinity Master" },
        { status: 503 },
      );
    }

    const q = (req.nextUrl.searchParams.get("q") || "").trim();
    const genre = (req.nextUrl.searchParams.get("genre") || "").trim();
    const country = (req.nextUrl.searchParams.get("country") || "in").trim().toLowerCase();

    if (q) {
      const data = await searchPodcastsAndEpisodes(q, country.toUpperCase());
      return NextResponse.json({ ok: true, mode: "search", ...data });
    }

    const shows = await getTopPodcasts(genre, country);
    return NextResponse.json({ ok: true, mode: "chart", shows, episodes: [] });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to load podcasts" },
      { status: 502 },
    );
  }
}
