import { createVerify } from "node:crypto";
import type { WebControlState } from "./types";

export const WEB_APP_VERSION = "2.0.0";

export const DEFAULT_WEB_CONTROL: WebControlState = {
  maintenanceMode: false,
  maintenanceMessage: "We're doing some maintenance. Check back in a few minutes.",
  announcement: "",
  announcementLevel: "info",
  requireLogin: true,
  allowSignup: true,
  featureFlags: [
    { key: "downloads", enabled: true, description: "Offline browser downloads" },
    { key: "lyrics", enabled: true, description: "Synced & plain lyrics panel" },
    { key: "timemachine", enabled: true, description: "Time Machine timeline" },
    { key: "music_galaxy", enabled: true, description: "2D interactive Music Galaxy" },
    { key: "equalizer", enabled: true, description: "5-Band EQ & Skip Silence" },
    { key: "self_heal", enabled: true, description: "YT Repo Self-Heal trigger" },
    { key: "infinite_mix", enabled: true, description: "Automatic Up-Next radio queue" },
  ],
  audioQuality: "High",
  forceAudioQuality: false,
  engineEnabled: true,
  analyticsEnabled: true,
  blockedMessage:
    "Your account or device has been disabled by an administrator. Contact support for help.",
  minSupportedVersion: "2.0.0",
  updatedAt: null,
  updatedBy: null,
};

const CONTROL_CACHE_TTL_MS = 3_000;
const GOOGLE_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

interface MasterCache {
  control: WebControlState;
  fetchedAtMs: number;
  connected: boolean;
}

export interface StoredYoutubeOAuth {
  access_token: string;
  refresh_token: string;
  expiry_date: string;
  token_type?: string;
  scope?: string;
  client?: { client_id: string; client_secret: string };
}

const gBridge = globalThis as typeof globalThis & {
  __infinityMasterControlCache?: MasterCache;
  __infinityFirebaseCerts?: { certs: Record<string, string>; expMs: number };
  __infinityYtOauthCache?: { creds: StoredYoutubeOAuth | null; fetchedAtMs: number };
  __infinityMasterRelayCache?: { url: string | null; fetchedAtMs: number };
};

export function getMasterConfig(): { url: string; apiKey: string; configured: boolean } {
  const url = (
    process.env.INFINITY_MASTER_URL || "https://infinity-master.vercel.app"
  )
    .trim()
    .replace(/\/+$/, "");
  const apiKey = (
    process.env.INFINITY_MASTER_API_KEY ||
    process.env.MOBILE_API_KEY ||
    ""
  ).trim();
  return { url, apiKey, configured: Boolean(url && apiKey) };
}

export async function fetchMasterWebControl(
  forceRefresh = false,
): Promise<{ control: WebControlState; connected: boolean; configured: boolean }> {
  const cfg = getMasterConfig();
  if (!cfg.configured) {
    return { control: DEFAULT_WEB_CONTROL, connected: false, configured: false };
  }

  const cached = gBridge.__infinityMasterControlCache;
  if (!forceRefresh && cached && Date.now() - cached.fetchedAtMs < CONTROL_CACHE_TTL_MS) {
    return { control: cached.control, connected: cached.connected, configured: true };
  }

  try {
    const res = await fetch(`${cfg.url}/api/web/control`, {
      method: "GET",
      headers: { "X-API-Key": cfg.apiKey },
      cache: "no-store",
      signal: AbortSignal.timeout(4_500),
    });
    if (!res.ok) {
      return {
        control: cached?.control ?? DEFAULT_WEB_CONTROL,
        connected: false,
        configured: true,
      };
    }
    const data = (await res.json()) as { ok?: boolean; control?: Partial<WebControlState> };
    const merged: WebControlState = {
      ...DEFAULT_WEB_CONTROL,
      ...(data.control ?? {}),
      featureFlags:
        Array.isArray(data.control?.featureFlags) && data.control.featureFlags.length > 0
          ? data.control.featureFlags
          : DEFAULT_WEB_CONTROL.featureFlags,
    };
    gBridge.__infinityMasterControlCache = {
      control: merged,
      fetchedAtMs: Date.now(),
      connected: true,
    };
    return { control: merged, connected: true, configured: true };
  } catch {
    return {
      control: cached?.control ?? DEFAULT_WEB_CONTROL,
      connected: false,
      configured: true,
    };
  }
}

export async function isWebEngineAllowed(): Promise<{
  allowed: boolean;
  reason?: string;
  control: WebControlState;
}> {
  const { control } = await fetchMasterWebControl(false);
  if (control.maintenanceMode) {
    return {
      allowed: false,
      reason: control.maintenanceMessage || "Service in maintenance mode.",
      control,
    };
  }
  if (!control.engineEnabled) {
    return {
      allowed: false,
      reason: "Audio engine paused by Infinity Master.",
      control,
    };
  }
  return { allowed: true, control };
}

async function getGoogleCerts(): Promise<Record<string, string>> {
  const cached = gBridge.__infinityFirebaseCerts;
  if (cached && Date.now() < cached.expMs) return cached.certs;
  const res = await fetch(GOOGLE_CERTS_URL, {
    cache: "no-store",
    signal: AbortSignal.timeout(6_000),
  });
  if (!res.ok) throw new Error("Could not fetch Google token certs");
  const certs = (await res.json()) as Record<string, string>;
  gBridge.__infinityFirebaseCerts = { certs, expMs: Date.now() + 3600_000 };
  return certs;
}

/**
 * Pure-Node Firebase ID token verifier (checks RS256 signature, issuer, expiry, and sub/aud).
 * When a project ID is available on the server, prevents clients from spoofing another user's UID/email.
 */
export async function verifyFirebaseIdTokenBestEffort(
  idToken: string | undefined,
  projectIdHint?: string,
): Promise<{ valid: boolean; uid?: string; email?: string }> {
  if (!idToken) return { valid: false };
  const parts = idToken.split(".");
  if (parts.length !== 3) return { valid: false };

  try {
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as {
      iss?: string;
      aud?: string;
      sub?: string;
      email?: string;
      exp?: number;
      iat?: number;
    };
    if (header.alg !== "RS256" || !header.kid || !payload.sub) return { valid: false };
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp < nowSec - 30) return { valid: false };

    const projectId = (
      process.env.FIREBASE_PROJECT_ID ||
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
      projectIdHint ||
      ""
    ).trim();
    if (projectId) {
      if (payload.aud !== projectId) return { valid: false };
      if (payload.iss !== `https://securetoken.google.com/${projectId}`) return { valid: false };
    }

    const certs = await getGoogleCerts();
    const certPem = certs[header.kid];
    if (!certPem) return { valid: false };

    const verifier = createVerify("RSA-SHA256");
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const ok = verifier.verify(certPem, Buffer.from(parts[2], "base64url"));
    if (!ok) return { valid: false };

    return { valid: true, uid: payload.sub, email: payload.email };
  } catch {
    return { valid: false };
  }
}

export async function postToMaster(
  path: string,
  payload: Record<string, unknown>,
): Promise<{ status: number; data: Record<string, unknown> } | null> {
  const cfg = getMasterConfig();
  if (!cfg.configured) return null;
  try {
    const res = await fetch(`${cfg.url}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": cfg.apiKey,
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: res.status, data };
  } catch {
    return null;
  }
}

export function isSameOriginWebRequest(req: Request): boolean {
  const host = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  const secFetchSite = req.headers.get("sec-fetch-site");
  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
    return false;
  }
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      return new URL(origin).host.toLowerCase() === host;
    } catch {
      return false;
    }
  }
  return Boolean(host);
}

export async function fetchMasterYoutubeOAuth(
  forceRefresh = false,
): Promise<StoredYoutubeOAuth | null> {
  const cached = gBridge.__infinityYtOauthCache;
  if (!forceRefresh && cached && Date.now() - cached.fetchedAtMs < 60_000) {
    return cached.creds;
  }
  const cfg = getMasterConfig();
  if (!cfg.configured) return null;
  try {
    const res = await fetch(`${cfg.url}/api/web/oauth`, {
      method: "GET",
      headers: { "X-API-Key": cfg.apiKey },
      cache: "no-store",
      signal: AbortSignal.timeout(4_500),
    });
    if (!res.ok) return cached?.creds ?? null;
    const data = (await res.json()) as { ok?: boolean; credentials?: StoredYoutubeOAuth | null };
    const creds =
      data.credentials?.access_token && data.credentials?.refresh_token
        ? data.credentials
        : null;
    gBridge.__infinityYtOauthCache = { creds, fetchedAtMs: Date.now() };
    return creds;
  } catch {
    return cached?.creds ?? null;
  }
}

export async function syncMasterYoutubeOAuth(creds: StoredYoutubeOAuth): Promise<void> {
  gBridge.__infinityYtOauthCache = { creds, fetchedAtMs: Date.now() };
  const cfg = getMasterConfig();
  if (!cfg.configured) return;
  try {
    await fetch(`${cfg.url}/api/web/oauth`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": cfg.apiKey,
      },
      body: JSON.stringify({ action: "refresh_sync", credentials: creds }),
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    // Non-fatal sync error; next refresh will retry
  }
}

export function isSafePublicHttpsRelayUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed || trimmed.length > 260) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      !host.includes(".") ||
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) ||
      host.startsWith("[")
    ) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function invalidateMasterRelayCache(): void {
  gBridge.__infinityMasterRelayCache = undefined;
}

export async function fetchMasterRelayUrl(forceRefresh = false): Promise<string | null> {
  const cached = gBridge.__infinityMasterRelayCache;
  if (!forceRefresh && cached && Date.now() - cached.fetchedAtMs < 15_000) {
    return cached.url;
  }
  const cfg = getMasterConfig();
  if (!cfg.configured) return null;
  try {
    const res = await fetch(`${cfg.url}/api/web/relay`, {
      method: "GET",
      headers: { "X-API-Key": cfg.apiKey },
      cache: "no-store",
      signal: AbortSignal.timeout(4_000),
    });
    if (!res.ok) return cached?.url ?? null;
    const data = (await res.json()) as { ok?: boolean; relayUrl?: unknown };
    const safeUrl = isSafePublicHttpsRelayUrl(data.relayUrl);
    gBridge.__infinityMasterRelayCache = { url: safeUrl, fetchedAtMs: Date.now() };
    return safeUrl;
  } catch {
    return cached?.url ?? null;
  }
}
