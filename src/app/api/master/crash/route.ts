import { NextResponse } from "next/server";
import {
  fetchMasterWebControl,
  isSameOriginWebRequest,
  postToMaster,
  WEB_APP_VERSION,
} from "@/lib/masterBridge";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!isSameOriginWebRequest(req)) {
    return NextResponse.json({ ok: false, error: "Forbidden cross-origin request" }, { status: 403 });
  }

  const { control } = await fetchMasterWebControl(false);
  if (!control.analyticsEnabled) {
    return NextResponse.json({ ok: true, skipped: true });
  }

  const body = (await req.json().catch(() => ({}))) as {
    deviceId?: string;
    version?: string;
    osVersion?: string;
    errorMessage?: string;
    stackTrace?: string;
    crashType?: string;
  };
  const deviceId = (body.deviceId || "").trim().slice(0, 120);
  const errorMessage = (body.errorMessage || "").trim().slice(0, 500);
  if (!deviceId || !errorMessage) {
    return NextResponse.json({ ok: false, error: "Missing fields" }, { status: 400 });
  }

  const res = await postToMaster("/api/crashes/report", {
    deviceId,
    version: (body.version || WEB_APP_VERSION).slice(0, 32),
    platform: "web",
    osVersion: (body.osVersion || "Web Browser").slice(0, 120),
    errorMessage,
    stackTrace: (body.stackTrace || "").slice(0, 4000),
    crashType: (body.crashType || "web_runtime").slice(0, 32),
  });

  if (res?.status === 403) {
    return NextResponse.json({ ok: false, disabled: true }, { status: 403 });
  }
  return NextResponse.json({ ok: true, forwarded: Boolean(res && res.status < 400) });
}
