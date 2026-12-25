import { NextRequest, NextResponse } from "next/server";
import { getSearchSuggestions } from "@/lib/ytEngine";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const q = req.nextUrl.searchParams.get("q") || "";
    if (!q.trim()) return NextResponse.json({ ok: true, suggestions: [] });
    const suggestions = await getSearchSuggestions(q);
    return NextResponse.json({ ok: true, suggestions });
  } catch {
    return NextResponse.json({ ok: true, suggestions: [] });
  }
}
