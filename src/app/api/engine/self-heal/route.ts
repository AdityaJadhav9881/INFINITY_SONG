import { NextRequest, NextResponse } from "next/server";
import { isWebEngineAllowed } from "@/lib/masterBridge";
import { getEngineDiagnostics, runSelfHealFromYtRepo } from "@/lib/ytEngine";

export const dynamic = "force-dynamic";

function isSameOriginPost(req: NextRequest): boolean {
  const host = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  const origin = req.headers.get("origin");
  const referer = req.headers.get("referer");
  const secFetchSite = req.headers.get("sec-fetch-site");

  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
    return false;
  }
  if (origin) {
    try {
      return new URL(origin).host.toLowerCase() === host;
    } catch {
      return false;
    }
  }
  if (referer) {
    try {
      return new URL(referer).host.toLowerCase() === host;
    } catch {
      return false;
    }
  }
  return Boolean(host);
}

export async function GET() {
  return NextResponse.json({ ok: true, diagnostics: getEngineDiagnostics() });
}

export async function POST(req: NextRequest) {
  if (!isSameOriginPost(req)) {
    return NextResponse.json(
      { ok: false, error: "Forbidden cross-origin request" },
      { status: 403 },
    );
  }
  const gate = await isWebEngineAllowed();
  if (!gate.allowed) {
    return NextResponse.json(
      { ok: false, error: gate.reason || "Engine disabled by Infinity Master" },
      { status: 503 },
    );
  }
  try {
    const diagnostics = await runSelfHealFromYtRepo("Manual YT repository self-heal");
    return NextResponse.json({ ok: true, diagnostics });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Self-heal failed",
        diagnostics: getEngineDiagnostics(),
      },
      { status: 500 },
    );
  }
}
