import { NextResponse } from "next/server";
import { getEngineDiagnostics, runSelfHealFromYtRepo } from "@/lib/ytEngine";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ ok: true, diagnostics: getEngineDiagnostics() });
}

export async function POST() {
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
