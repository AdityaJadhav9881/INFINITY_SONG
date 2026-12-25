import { NextRequest, NextResponse } from "next/server";
import { isWebEngineAllowed } from "@/lib/masterBridge";
import { searchMusic } from "@/lib/ytEngine";
import type { SearchResultItem } from "@/lib/types";

export const dynamic = "force-dynamic";

const BLOCKED_TERMS = ["compilation", "mashup", "jukebox", "various artists", "karaoke", "tribute"];

export async function GET(req: NextRequest) {
  try {
    const gate = await isWebEngineAllowed();
    if (!gate.allowed) {
      return NextResponse.json(
        { ok: false, error: gate.reason || "Engine disabled", results: [] },
        { status: 503 },
      );
    }
    const langsParam = req.nextUrl.searchParams.get("langs") || "English";
    const langs = langsParam.split(",").map((s) => s.trim()).filter(Boolean);
    const year = new Date().getFullYear();

    const queries: string[] = [];
    if (langs.some((l) => /hindi/i.test(l))) queries.push(`Hindi trending songs ${year}`);
    if (langs.some((l) => /marathi/i.test(l))) queries.push(`Marathi trending songs ${year}`);
    if (langs.some((l) => /punjabi/i.test(l))) queries.push(`Punjabi trending hits ${year}`);
    if (langs.some((l) => /english/i.test(l)) || queries.length === 0) {
      queries.push(`top trending songs ${year}`);
    }
    if (queries.length < 2) queries.push(`trending songs India ${year}`);

    const buckets = await Promise.all(queries.slice(0, 2).map((q) => searchMusic(q, "SONGS")));
    const merged: SearchResultItem[] = [];
    const seen = new Set<string>();
    for (const list of buckets) {
      for (const item of list) {
        if (!item.videoId || seen.has(item.videoId)) continue;
        const tLower = item.title.toLowerCase();
        const aLower = item.artist.toLowerCase();
        if (BLOCKED_TERMS.some((term) => tLower.includes(term) || aLower.includes(term))) continue;
        seen.add(item.videoId);
        merged.push(item);
        if (merged.length >= 16) break;
      }
      if (merged.length >= 16) break;
    }

    return NextResponse.json({ ok: true, results: merged });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Trending failed", results: [] },
      { status: 500 },
    );
  }
}
