#!/usr/bin/env node
/**
 * Infinity Stream — Zero-Dependency Hardened Residential Audio Relay
 *
 * Security model:
 *  - Imports ONLY `node:http` and `node:crypto` (no `fs`, no `child_process`, no npm deps)
 *  - Binds strictly to `127.0.0.1` so LAN/Wi-Fi peers cannot connect directly;
 *    expose only via `cloudflared` or `tailscale funnel`
 *  - Mandatory `X-Relay-Secret` header verified with `crypto.timingSafeEqual`
 *  - Strict `videoId` regex + SSRF host allowlist (`*.googlevideo.com` over HTTPS only)
 *  - Bounded memory cache, rate limiting, and max concurrent stream guard
 */

import http from "node:http";
import crypto from "node:crypto";

const HOST = "127.0.0.1";
const PORT = Math.max(1024, Math.min(65535, Number.parseInt(process.env.PORT || "8787", 10) || 8787));
const MAX_CONCURRENT_STREAMS = 8;
const MAX_REQUESTS_PER_MIN = 120;
const MAX_CACHE_ENTRIES = 200;

const RELAY_SECRET = (() => {
  const provided = (process.env.RELAY_SECRET || "").trim();
  if (provided.length >= 24) return provided;
  const generated = crypto.randomBytes(32).toString("hex");
  console.log("[Infinity Relay] No RELAY_SECRET (>=24 chars) provided; generated one for this session:");
  console.log(`RELAY_SECRET=${generated}`);
  return generated;
})();

const SECRET_BUF = Buffer.from(RELAY_SECRET, "utf8");

const VISIONOS_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
const IOS_UA =
  "com.google.ios.youtube/20.11.6 (iPhone10,4; U; CPU iOS 16_7_7 like Mac OS X)";
const WEB_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";

const ITAG_QUALITY_MAP = {
  Low: [249, 139, 250, 140, 251],
  Medium: [140, 250, 251, 139, 249],
  High: [140, 251, 171, 250, 249, 139],
  Lossless: [774, 252, 251, 172, 141, 171, 140],
};

let activeStreams = 0;
let windowStartMs = Date.now();
let windowCount = 0;

let cachedApiKey = null;
let cachedVisitorData = null;
let ctxFetchedAt = 0;
let inflightCtxPromise = null;
const streamCache = new Map();

function timingSafeSecretMatch(candidate) {
  if (typeof candidate !== "string" || candidate.length === 0) return false;
  const candBuf = Buffer.from(candidate, "utf8");
  if (candBuf.length !== SECRET_BUF.length) return false;
  return crypto.timingSafeEqual(candBuf, SECRET_BUF);
}

function isAllowedUpstreamHost(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    return /(^|\.)googlevideo\.com$/i.test(parsed.hostname);
  } catch {
    return false;
  }
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(body);
}

async function ensureVisitorContext(force = false) {
  if (!force && cachedApiKey && cachedVisitorData && Date.now() - ctxFetchedAt < 3600_000) {
    return { apiKey: cachedApiKey, visitorData: cachedVisitorData };
  }
  if (!force && inflightCtxPromise) {
    return inflightCtxPromise;
  }
  inflightCtxPromise = (async () => {
    try {
      const htmlRes = await fetch("https://www.youtube.com/embed/J7p4bzqLvCw", {
        headers: { "User-Agent": WEB_UA, "Accept-Language": "en-US,en;q=0.9" },
        signal: AbortSignal.timeout(6_500),
      });
      const html = htmlRes.ok ? await htmlRes.text() : "";
      const keyMatch = /"INNERTUBE_API_KEY":"([^"]+)"/.exec(html);
      const visMatch = /"VISITOR_DATA":"([^"]+)"/.exec(html);
      if (keyMatch?.[1]) cachedApiKey = keyMatch[1];
      if (visMatch?.[1]) cachedVisitorData = visMatch[1];
    } catch {
      // Fall back cleanly if embed page timed out
    }
    if (!cachedApiKey || !cachedVisitorData) {
      try {
        const mRes = await fetch("https://music.youtube.com/", {
          headers: { "User-Agent": WEB_UA, "Accept-Language": "en-US,en;q=0.9" },
          signal: AbortSignal.timeout(6_500),
        });
        const mHtml = mRes.ok ? await mRes.text() : "";
        const mKey = /"INNERTUBE_API_KEY":"([^"]+)"/.exec(mHtml);
        const mVis = /"VISITOR_DATA":"([^"]+)"/.exec(mHtml);
        if (mKey?.[1]) cachedApiKey = mKey[1];
        if (mVis?.[1]) cachedVisitorData = mVis[1];
      } catch {
        // Non-fatal
      }
    }
    if (cachedApiKey && cachedVisitorData) {
      ctxFetchedAt = Date.now();
    }
    return { apiKey: cachedApiKey, visitorData: cachedVisitorData };
  })();
  try {
    return await inflightCtxPromise;
  } finally {
    inflightCtxPromise = null;
  }
}

function rankFormats(formats, quality) {
  const pref = ITAG_QUALITY_MAP[quality] || ITAG_QUALITY_MAP.High;
  const audioOnly = formats.filter((f) => (f.mimeType || "").toLowerCase().startsWith("audio/") && f.url);
  return [...audioOnly].sort((a, b) => {
    const idxA = pref.indexOf(Number(a.itag ?? -1));
    const idxB = pref.indexOf(Number(b.itag ?? -1));
    const rankA = idxA >= 0 ? idxA : pref.length + 10;
    const rankB = idxB >= 0 ? idxB : pref.length + 10;
    if (rankA !== rankB) return rankA - rankB;
    return Number(b.bitrate ?? 0) - Number(a.bitrate ?? 0);
  });
}

async function queryYouTubeClient(videoId, quality, clientName, clientVersion, userAgent, extraClient) {
  const { apiKey, visitorData } = await ensureVisitorContext(false);
  if (!apiKey || !visitorData) return null;

  const res = await fetch(
    `https://www.youtube.com/youtubei/v1/player?key=${encodeURIComponent(apiKey)}&prettyPrint=false`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": userAgent,
        "X-Goog-Visitor-Id": visitorData,
      },
      body: JSON.stringify({
        videoId,
        context: {
          client: {
            clientName,
            clientVersion,
            hl: "en",
            gl: "US",
            userAgent,
            visitorData,
            ...extraClient,
          },
        },
        contentCheckOk: true,
        racyCheckOk: true,
      }),
      signal: AbortSignal.timeout(5_000),
    },
  );
  if (!res.ok) return null;
  const data = await res.json();
  if (data.playabilityStatus?.status && data.playabilityStatus.status !== "OK") {
    return null;
  }

  const rawFormats = [
    ...(data.streamingData?.adaptiveFormats || []),
    ...(data.streamingData?.formats || []),
  ];
  const ranked = rankFormats(rawFormats, quality);
  const expSecs = Number(data.streamingData?.expiresInSeconds ?? 18_000);
  const expiresAtMs = Date.now() + Math.max(expSecs, 600) * 1000 - 300_000;

  for (const fmt of ranked.slice(0, 3)) {
    if (!fmt.url || !isAllowedUpstreamHost(fmt.url)) continue;
    const len = Number(fmt.contentLength ?? -1);
    let exactLen = len;
    // Skip redundant Range probe on VISIONOS when contentLength is already present:
    // saves a roundtrip (faster HEAD/relay response) and avoids burning per-URL range requests.
    if (clientName !== "VISIONOS" || !(len > 0)) {
      const probeRange =
        clientName === "VISIONOS"
          ? "bytes=0-63"
          : len > 1_100_000
            ? "bytes=1048576-1049087"
            : "bytes=0-511";
      const probe = await fetch(fmt.url, {
        headers: { Range: probeRange, "User-Agent": userAgent },
        signal: AbortSignal.timeout(4_500),
      });
      if (probe.status !== 200 && probe.status !== 206) {
        await probe.body?.cancel().catch(() => {});
        continue;
      }
      const cr = probe.headers.get("content-range") || "";
      const totalMatch = /\/(\d+)$/.exec(cr);
      if (totalMatch) exactLen = Number.parseInt(totalMatch[1], 10);
      await probe.body?.cancel().catch(() => {});
    }
    return {
      url: fmt.url,
      mimeType: (fmt.mimeType || "audio/mp4").split(";")[0].trim() || "audio/mp4",
      contentLength: exactLen,
      userAgent,
      clientUsed: clientName,
      expiresAtMs,
    };
  }
  return null;
}

async function resolveTrack(videoId, quality) {
  const key = `${videoId}:${quality}`;
  const hit = streamCache.get(key);
  if (hit && hit.expiresAtMs > Date.now() + 60_000) {
    return hit;
  }

  // VISIONOS allows full-track single-request `Range: bytes=0-` without 1MB 403 cutoff;
  // ANDROID_VR / IOS serve as fallbacks if a video refuses VISIONOS.
  const attempts = [
    () =>
      queryYouTubeClient(videoId, quality, "VISIONOS", "1.02", VISIONOS_UA, {
        deviceMake: "Apple",
        deviceModel: "RealityDevice17,1",
        osName: "visionOS",
        osVersion: "26.5.23O471",
      }),
    () =>
      queryYouTubeClient(
        videoId,
        quality,
        "ANDROID_VR",
        "1.65.10",
        "com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip",
        { deviceMake: "Oculus", deviceModel: "Quest 3", androidSdkVersion: 32 },
      ),
    () =>
      queryYouTubeClient(videoId, quality, "IOS", "20.11.6", IOS_UA, {
        deviceMake: "Apple",
        deviceModel: "iPhone10,4",
        osName: "iOS",
        osVersion: "16.7.7.20H330",
      }),
  ];

  for (const run of attempts) {
    try {
      const resolved = await run();
      if (resolved) {
        if (streamCache.size >= MAX_CACHE_ENTRIES) {
          const oldest = streamCache.keys().next().value;
          if (oldest) streamCache.delete(oldest);
        }
        streamCache.set(key, resolved);
        return resolved;
      }
    } catch {
      // Try next client
    }
  }
  throw new Error("Could not extract playable YouTube audio");
}

async function fetchUpstreamRange(targetInfo, rangeHeader, signal) {
  if (!isAllowedUpstreamHost(targetInfo.url)) {
    throw new Error("Blocked non-googlevideo host");
  }
  return fetch(targetInfo.url, {
    headers: {
      "User-Agent": targetInfo.userAgent,
      Accept: "*/*",
      Range: rangeHeader,
    },
    signal,
  });
}

const server = http.createServer(async (req, res) => {
  const now = Date.now();
  if (now - windowStartMs > 60_000) {
    windowStartMs = now;
    windowCount = 0;
  }
  windowCount += 1;
  if (windowCount > MAX_REQUESTS_PER_MIN) {
    return sendJson(res, 429, { ok: false, error: "Rate limit exceeded" });
  }

  const providedSecret = req.headers["x-relay-secret"];
  if (!timingSafeSecretMatch(providedSecret)) {
    return sendJson(res, 401, { ok: false, error: "Unauthorized" });
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    return sendJson(res, 405, { ok: false, error: "Method not allowed" });
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(req.url || "/", `http://${HOST}:${PORT}`);
  } catch {
    return sendJson(res, 400, { ok: false, error: "Invalid request URL" });
  }

  if (parsedUrl.pathname === "/health") {
    return sendJson(res, 200, {
      ok: true,
      activeStreams,
      cachedTracks: streamCache.size,
    });
  }

  const m = /^\/api\/stream\/([a-zA-Z0-9_-]{11})$/.exec(parsedUrl.pathname);
  if (!m) {
    return sendJson(res, 404, { ok: false, error: "Not found" });
  }
  const videoId = m[1];
  const rawQuality = parsedUrl.searchParams.get("quality") || "High";
  const quality =
    rawQuality === "Low" || rawQuality === "Medium" || rawQuality === "Lossless"
      ? rawQuality
      : "High";

  if (activeStreams >= MAX_CONCURRENT_STREAMS) {
    return sendJson(res, 503, { ok: false, error: "Relay busy" });
  }

  activeStreams += 1;
  const ac = new AbortController();
  // Watch `res.on("close")` (ONLY if response wasn't cleanly finished), NOT `req.on("close")`,
  // because Node fires `req` close as soon as the empty GET request finishes parsing under HTTP/2.
  const onResClose = () => {
    if (!res.writableEnded) ac.abort();
  };
  res.on("close", onResClose);

  try {
    let info = await resolveTrack(videoId, quality);

    if (req.method === "HEAD") {
      const hdrs = {
        "Content-Type": info.mimeType,
        "Accept-Ranges": "bytes",
        "X-Relay-Client": info.clientUsed,
        ...(info.contentLength > 0 ? { "Content-Length": String(info.contentLength) } : {}),
      };
      res.writeHead(200, hdrs);
      res.end();
      return;
    }

    const rawRange = typeof req.headers.range === "string" ? req.headers.range.trim() : "";
    const rangeMatch = /^bytes=(\d+)-(\d*)$/.exec(rawRange);

    // Single-request streaming via `Range`: avoids YouTube non-Range 403s AND avoids
    // multi-chunk per-URL 1MB 403 limits.
    const totalKnown = info.contentLength > 0 ? info.contentLength : 0;
    const upstreamRange = rangeMatch
      ? rangeMatch[2]
        ? `bytes=${rangeMatch[1]}-${rangeMatch[2]}`
        : `bytes=${rangeMatch[1]}-`
      : "bytes=0-";

    let upstream = await fetchUpstreamRange(info, upstreamRange, ac.signal);
    if (upstream.status === 403 || upstream.status === 410 || upstream.status === 404) {
      await upstream.body?.cancel().catch(() => {});
      streamCache.delete(`${videoId}:${quality}`);
      await ensureVisitorContext(true).catch(() => {});
      info = await resolveTrack(videoId, quality);
      upstream = await fetchUpstreamRange(info, upstreamRange, ac.signal);
    }
    if (!upstream.ok && upstream.status !== 206) {
      await upstream.body?.cancel().catch(() => {});
      return sendJson(res, 502, { ok: false, error: `Upstream audio HTTP ${upstream.status}` });
    }

    const cr = upstream.headers.get("content-range") || "";
    const crTotal = /\/(\d+)$/.exec(cr);
    const totalLen = crTotal ? crTotal[1] : totalKnown > 0 ? String(totalKnown) : "";
    const cl = upstream.headers.get("content-length") || totalLen;

    const outHeaders = {
      "Content-Type": upstream.headers.get("content-type") || info.mimeType,
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=1800",
      "X-Content-Type-Options": "nosniff",
      "X-Relay-Client": info.clientUsed,
    };
    if (rangeMatch) {
      if (cl) outHeaders["Content-Length"] = cl;
      if (cr) outHeaders["Content-Range"] = cr;
      res.writeHead(upstream.status, outHeaders);
    } else {
      // Client requested full track without Range: reply 200 OK with full Content-Length
      if (totalLen) outHeaders["Content-Length"] = totalLen;
      else if (cl) outHeaders["Content-Length"] = cl;
      res.writeHead(200, outHeaders);
    }

    if (!upstream.body) {
      res.end();
      return;
    }
    const reader = upstream.body.getReader();
    while (!res.destroyed && !res.writableEnded) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && !res.destroyed && !res.writableEnded) {
        if (!res.write(value)) {
          await new Promise((resolve) => {
            const finish = () => {
              res.off("drain", finish);
              res.off("close", finish);
              res.off("error", finish);
              resolve();
            };
            res.once("drain", finish);
            res.once("close", finish);
            res.once("error", finish);
          });
        }
      }
    }
    if (!res.destroyed && !res.writableEnded) res.end();
  } catch (err) {
    if (!res.headersSent) {
      sendJson(res, 502, {
        ok: false,
        error: err instanceof Error ? err.message : "Relay extraction failed",
      });
    } else if (!res.destroyed) {
      res.destroy();
    }
  } finally {
    res.off("close", onResClose);
    activeStreams = Math.max(0, activeStreams - 1);
  }
});

server.requestTimeout = 0;
server.headersTimeout = 10_000;
server.listen(PORT, HOST, () => {
  console.log(`[Infinity Relay] Listening securely on http://${HOST}:${PORT} (localhost-only)`);
  ensureVisitorContext(false).catch(() => {});
});
