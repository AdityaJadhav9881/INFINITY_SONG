import { NextRequest, NextResponse } from "next/server";
import { isWebEngineAllowed } from "@/lib/masterBridge";
import { searchPodcastsAndEpisodes } from "@/lib/podcastEngine";
import { searchMusic } from "@/lib/ytEngine";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const gate = await isWebEngineAllowed();
    if (!gate.allowed) {
      return NextResponse.json(
        { ok: false, error: gate.reason || "Engine disabled", results: [] },
        { status: 503 },
      );
    }
    const q = req.nextUrl.searchParams.get("q") || "";
    const filterRaw = (req.nextUrl.searchParams.get("filter") || "SONGS").toUpperCase();
    if (!q.trim()) {
      return NextResponse.json({ ok: true, results: [] });
    }

    if (filterRaw === "PODCASTS") {
      const podData = await searchPodcastsAndEpisodes(q, "IN");
      if (podData.searchItems.length > 0) {
        return NextResponse.json({
          ok: true,
          results: podData.searchItems,
          shows: podData.shows,
        });
      }
      const ytPodFallback = await searchMusic(`${q} podcast`, "SONGS", "hi");
      return NextResponse.json({
        ok: true,
        results: ytPodFallback.map((it) => ({ ...it, kind: "podcast" as const })),
        shows: podData.shows,
      });
    }

    const filter =
      filterRaw === "ALBUMS" || filterRaw === "ARTISTS" || filterRaw === "PLAYLISTS"
        ? filterRaw
        : "SONGS";
    const lang = req.nextUrl.searchParams.get("lang") || "en";
    const results = await searchMusic(q, filter, lang);
    return NextResponse.json({ ok: true, results });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Search failed", results: [] },
      { status: 500 },
    );
  }
}
