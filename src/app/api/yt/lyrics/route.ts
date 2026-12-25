import { NextRequest, NextResponse } from "next/server";
import { fetchLyrics } from "@/lib/ytEngine";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const videoId = req.nextUrl.searchParams.get("videoId") || "";
    const title = req.nextUrl.searchParams.get("title") || "";
    const artist = req.nextUrl.searchParams.get("artist") || "";
    const lyrics = await fetchLyrics(videoId, title, artist);
    return NextResponse.json({ ok: true, lyrics });
  } catch {
    return NextResponse.json({
      ok: true,
      lyrics: { songId: "", plainText: null, syncedLrc: null, source: "None" },
    });
  }
}
