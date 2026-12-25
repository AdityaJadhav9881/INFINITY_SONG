import { NextResponse } from "next/server";
import {
  fetchMasterWebControl,
  isSameOriginWebRequest,
  postToMaster,
  verifyFirebaseIdTokenBestEffort,
  WEB_APP_VERSION,
} from "@/lib/masterBridge";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!isSameOriginWebRequest(req)) {
    return NextResponse.json({ ok: false, error: "Forbidden cross-origin request" }, { status: 403 });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      deviceId?: string;
      osVersion?: string;
      appVersion?: string;
      fullName?: string;
      howDidYouHear?: string;
      uid?: string;
      email?: string;
      photoURL?: string;
      authProvider?: string;
      idToken?: string;
      projectIdHint?: string;
    };

    const deviceId = (body.deviceId || "").trim().slice(0, 120);
    if (!deviceId) {
      return NextResponse.json({ ok: false, error: "deviceId required" }, { status: 400 });
    }

    let verifiedUid = body.uid?.trim().slice(0, 128);
    let verifiedEmail = body.email?.trim().slice(0, 160);
    if (body.idToken) {
      const check = await verifyFirebaseIdTokenBestEffort(body.idToken, body.projectIdHint);
      if (check.valid && check.uid) {
        verifiedUid = check.uid;
        if (check.email) verifiedEmail = check.email;
      }
    }

    const [{ control, connected, configured }, masterRes] = await Promise.all([
      fetchMasterWebControl(true),
      postToMaster("/api/devices", {
        deviceId,
        platform: "web",
        osVersion: (body.osVersion || "Web Browser").slice(0, 120),
        appVersion: (body.appVersion || WEB_APP_VERSION).slice(0, 32),
        ...(body.fullName ? { fullName: body.fullName.trim().slice(0, 80) } : {}),
        ...(body.howDidYouHear ? { howDidYouHear: body.howDidYouHear.trim().slice(0, 80) } : {}),
        ...(verifiedUid ? { uid: verifiedUid } : {}),
        ...(verifiedEmail ? { email: verifiedEmail } : {}),
        ...(body.photoURL ? { photoURL: body.photoURL.slice(0, 400) } : {}),
        ...(body.authProvider ? { authProvider: body.authProvider.slice(0, 32) } : {}),
      }),
    ]);

    const disabled = masterRes?.status === 403 || Boolean(masterRes?.data?.disabled);
    const forceLogoutAt = Number(masterRes?.data?.forceLogoutAt ?? 0) || 0;

    return NextResponse.json(
      {
        ok: !disabled,
        disabled,
        forceLogoutAt,
        masterConfigured: configured,
        masterConnected: connected || Boolean(masterRes),
        control,
      },
      {
        status: disabled ? 403 : 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Session sync failed" },
      { status: 500 },
    );
  }
}
