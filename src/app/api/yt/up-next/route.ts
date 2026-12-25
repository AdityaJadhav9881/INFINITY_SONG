import { NextRequest, NextResponse } from "next/server";
import { getUpNextQueue } from "@/lib/ytEngine";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const videoId = req.nextUrl.searchParams.get("videoId") || "";
    if (!videoId.trim()) return NextResponse.json({ ok: true, tracks: [] });
    const tracks = await getUpNextQueue(videoId);
    return NextResponse.json({ ok: true, tracks });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Up Next failed", tracks: [] },
      { status: 500 },
    );
  }
}
