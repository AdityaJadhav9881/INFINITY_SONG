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
    eventType?: string;
    payload?: Record<string, unknown>;
    appVersion?: string;
  };
  const deviceId = (body.deviceId || "").trim().slice(0, 120);
  const eventType = (body.eventType || "").trim().slice(0, 64);
  if (!deviceId || !eventType) {
    return NextResponse.json({ ok: false, error: "Missing fields" }, { status: 400 });
  }

  const res = await postToMaster("/api/telemetry/event", {
    deviceId,
    eventType,
    appVersion: (body.appVersion || WEB_APP_VERSION).slice(0, 32),
    platform: "web",
    ...(body.payload ? { payload: body.payload } : {}),
  });

  if (res?.status === 403) {
    return NextResponse.json({ ok: false, disabled: true }, { status: 403 });
  }
  return NextResponse.json({ ok: true, forwarded: Boolean(res && res.status < 400) });
}
