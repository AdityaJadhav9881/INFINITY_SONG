import { NextRequest, NextResponse } from "next/server";
import { getAlbumPage, getArtistPage } from "@/lib/ytEngine";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const browseId = (req.nextUrl.searchParams.get("browseId") || "").trim();
    const kind = (req.nextUrl.searchParams.get("kind") || "").toLowerCase();
    if (!browseId) {
      return NextResponse.json({ ok: false, error: "Missing browseId" }, { status: 400 });
    }
    if (kind === "album" || browseId.startsWith("MPRE")) {
      const album = await getAlbumPage(browseId);
      if (!album) return NextResponse.json({ ok: false, error: "Album not found" }, { status: 404 });
      return NextResponse.json({ ok: true, kind: "album", album });
    }
    const artist = await getArtistPage(browseId);
    if (!artist) return NextResponse.json({ ok: false, error: "Artist not found" }, { status: 404 });
    return NextResponse.json({ ok: true, kind: "artist", artist });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Browse failed" },
      { status: 500 },
    );
  }
}
