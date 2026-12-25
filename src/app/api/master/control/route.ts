import { NextResponse } from "next/server";
import { fetchMasterWebControl, WEB_APP_VERSION } from "@/lib/masterBridge";

export const dynamic = "force-dynamic";

export async function GET() {
  const { control, connected, configured } = await fetchMasterWebControl(true);
  return NextResponse.json(
    {
      ok: true,
      appVersion: WEB_APP_VERSION,
      masterConfigured: configured,
      masterConnected: connected,
      control,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
