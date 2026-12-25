import { NextRequest, NextResponse } from "next/server";
import { isWebEngineAllowed } from "@/lib/masterBridge";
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
    const filter =
      filterRaw === "ALBUMS" || filterRaw === "ARTISTS" || filterRaw === "PLAYLISTS"
        ? filterRaw
        : "SONGS";
    const lang = req.nextUrl.searchParams.get("lang") || "en";
    if (!q.trim()) {
      return NextResponse.json({ ok: true, results: [] });
    }
    const results = await searchMusic(q, filter, lang);
    return NextResponse.json({ ok: true, results });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Search failed", results: [] },
      { status: 500 },
    );
  }
}
