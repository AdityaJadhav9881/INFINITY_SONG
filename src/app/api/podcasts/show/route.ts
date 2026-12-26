import { NextRequest, NextResponse } from "next/server";
import { isWebEngineAllowed } from "@/lib/masterBridge";
import { getPodcastShowDetail } from "@/lib/podcastEngine";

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

    const itunesId = (req.nextUrl.searchParams.get("itunesId") || "").trim() || undefined;
    const feedUrl = (req.nextUrl.searchParams.get("feedUrl") || "").trim() || undefined;
    if (!itunesId && !feedUrl) {
      return NextResponse.json(
        { ok: false, error: "Missing itunesId or feedUrl" },
        { status: 400 },
      );
    }

    const detail = await getPodcastShowDetail({ itunesId, feedUrl });
    return NextResponse.json({ ok: true, ...detail });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to load podcast show" },
      { status: 502 },
    );
  }
}
