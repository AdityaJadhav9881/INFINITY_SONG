import { Innertube, Platform } from "youtubei.js";
import type {
  AlbumPageData,
  AlbumSummary,
  ArtistPageData,
  AudioQuality,
  EngineDiagnostics,
  LyricsPayload,
  SearchResultItem,
} from "./types";

/** Register pure-JS signature/n-sig evaluator so Innertube deciphers in-memory without Python/Deno. */
let shimRegistered = false;
function ensureInnertubeShim(): void {
  if (shimRegistered) return;
  shimRegistered = true;
  Platform.shim.eval = async (data, env) => {
    const props: string[] = [];
    if (env.n) props.push(`n: exportedVars.nFunction(${JSON.stringify(env.n)})`);
    if (env.sig) props.push(`sig: exportedVars.sigFunction(${JSON.stringify(env.sig)})`);
    return new Function(`${data.output}\nreturn { ${props.join(", ")} };`)();
  };
}

interface CachedStream {
  url: string;
  mimeType: string;
  itag: number;
  contentLength: number;
  /** Upstream bitrate in bits/sec when known — used to pick the best source. */
  bitrate?: number;
  expiresAtMs: number;
  clientUsed: string;
  userAgent: string;
}

interface EngineRuntimeState {
  innertube: Innertube | null;
  creating: Promise<Innertube> | null;
  activeClient: string;
  clientVersion: string;
  apiKey: string | null;
  visitorData: string | null;
  signatureTimestamp: number | null;
  playerHash: string;
  ytDlpLatestVersion: string;
  youtubeJsVersion: string;
  lastSelfHealAt: number | null;
  lastHealResult: string;
  resolvedCount: number;
  botHealTriggeredCount: number;
  streamCache: Map<string, CachedStream>;
}

const g = globalThis as typeof globalThis & { __infinityYtState?: EngineRuntimeState };
if (!g.__infinityYtState) {
  g.__infinityYtState = {
    innertube: null,
    creating: null,
    activeClient: "VISIONOS",
    clientVersion: "1.02",
    apiKey: null,
    visitorData: null,
    signatureTimestamp: null,
    playerHash: "default",
    ytDlpLatestVersion: "2026.12.12 (checking…)",
    youtubeJsVersion: "18.3.0",
    lastSelfHealAt: null,
    lastHealResult: "Healthy — Multi-Client Anti-Bot Active",
    resolvedCount: 0,
    botHealTriggeredCount: 0,
    streamCache: new Map<string, CachedStream>(),
  };
}
const state = g.__infinityYtState;

const YTMUSIC_UA = "com.google.android.apps.youtube.music/7.27.52 (Linux; U; Android 14; US) gzip";
const VISIONOS_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
const WEB_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";

const ITAG_QUALITY_MAP: Record<AudioQuality, number[]> = {
  Low: [249, 139, 250, 140, 251],
  Medium: [140, 250, 251, 139, 249],
  High: [251, 140, 171, 250, 249, 139],
  Lossless: [774, 252, 251, 172, 141, 171, 140],
};

export function normalizeVideoId(raw: string): string {
  const cleaned = raw.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(cleaned)) return cleaned;
  const m = /(?:v=|youtu\.be\/|shorts\/|embed\/)([a-zA-Z0-9_-]{11})/.exec(cleaned);
  return m?.[1] ?? "";
}

async function getInnertube(forceRecreate = false): Promise<Innertube> {
  ensureInnertubeShim();
  if (forceRecreate) {
    state.innertube = null;
    state.creating = null;
  }
  if (state.innertube) return state.innertube;
  if (!state.creating) {
    state.creating = Innertube.create({
      generate_session_locally: true,
      ...(state.visitorData ? { visitor_data: state.visitorData } : {}),
    })
      .then((yt) => {
        state.innertube = yt;
        state.creating = null;
        return yt;
      })
      .catch((err) => {
        state.creating = null;
        throw err;
      });
  }
  return state.creating;
}

async function ensureVisitorContext(forceRefresh = false): Promise<{
  visitorData: string | null;
  apiKey: string | null;
}> {
  if (!forceRefresh && state.visitorData && state.apiKey) {
    return { visitorData: state.visitorData, apiKey: state.apiKey };
  }
  try {
    const html = await fetch("https://www.youtube.com/embed/J7p4bzqLvCw", {
      headers: { "User-Agent": WEB_UA, "Accept-Language": "en-US,en;q=0.9" },
      signal: AbortSignal.timeout(8_000),
    }).then((r) => (r.ok ? r.text() : ""));
    if (html) {
      const visMatch = /"VISITOR_DATA":"([^"]+)"/.exec(html);
      if (visMatch?.[1]) state.visitorData = visMatch[1];
      const keyMatch = /"INNERTUBE_API_KEY":"([^"]+)"/.exec(html);
      if (keyMatch?.[1]) state.apiKey = keyMatch[1];
      const stsMatch = /"STS":(\d+)/.exec(html);
      if (stsMatch?.[1]) state.signatureTimestamp = Number(stsMatch[1]);
      const hashMatch = /\/s\/player\/([a-zA-Z0-9_-]{6,16})\//.exec(html);
      if (hashMatch?.[1]) state.playerHash = hashMatch[1];
    }
  } catch {
    // Fallback to sw.js_data visitor extraction below if embed was unavailable
  }
  if (!state.visitorData) {
    try {
      const yt = await getInnertube(false);
      state.visitorData = yt.session.context.client.visitorData ?? null;
      state.apiKey = (yt.session as { api_key?: string }).api_key ?? state.apiKey;
    } catch {
      // Ignore
    }
  }
  return { visitorData: state.visitorData, apiKey: state.apiKey };
}

let inflightSelfHealPromise: Promise<EngineDiagnostics> | null = null;
const SELF_HEAL_MIN_INTERVAL_MS = 20_000;

/**
 * Self-Heal Engine from official YT / Extractor repositories & live YouTube embeds:
 *  - Syncs latest extractor release versions (`yt-dlp` & `YouTube.js` repos on GitHub)
 *  - Extracts fresh `VISITOR_DATA` + `INNERTUBE_API_KEY` + `player` hash + `STS`
 *  - Rebuilds Innertube session cleanly and purges expired/blocked stream caches
 *  - Rate-limited single-flight execution (no shell-outs) for serverless safety
 */
export async function runSelfHealFromYtRepo(reason = "Manual self-heal"): Promise<EngineDiagnostics> {
  if (inflightSelfHealPromise) return inflightSelfHealPromise;
  if (state.lastSelfHealAt && Date.now() - state.lastSelfHealAt < SELF_HEAL_MIN_INTERVAL_MS) {
    state.streamCache.clear();
    return getEngineDiagnostics();
  }

  inflightSelfHealPromise = (async () => {
    const notes: string[] = [];
    state.streamCache.clear();

    const [ytDlpRes, ytJsRes] = await Promise.allSettled([
      fetch("https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest", {
        headers: { "User-Agent": "InfinityStream-SelfHeal/2.0", Accept: "application/vnd.github+json" },
        signal: AbortSignal.timeout(8_000),
      }).then((r) => (r.ok ? (r.json() as Promise<{ tag_name?: string }>) : null)),
      fetch("https://api.github.com/repos/LuanRT/YouTube.js/releases/latest", {
        headers: { "User-Agent": "InfinityStream-SelfHeal/2.0", Accept: "application/vnd.github+json" },
        signal: AbortSignal.timeout(8_000),
      }).then((r) => (r.ok ? (r.json() as Promise<{ tag_name?: string }>) : null)),
      ensureVisitorContext(true),
    ]);

    if (ytDlpRes.status === "fulfilled" && ytDlpRes.value?.tag_name) {
      state.ytDlpLatestVersion = ytDlpRes.value.tag_name;
      notes.push(`yt-dlp ${ytDlpRes.value.tag_name}`);
    }
    if (ytJsRes.status === "fulfilled" && ytJsRes.value?.tag_name) {
      state.youtubeJsVersion = `${ytJsRes.value.tag_name} (active 18.3.0)`;
      notes.push(`YT.js ${ytJsRes.value.tag_name}`);
    }
    if (state.playerHash && state.playerHash !== "default") {
      notes.push(`player=${state.playerHash}`);
    }

    await getInnertube(true);
    state.lastSelfHealAt = Date.now();
    state.lastHealResult = `${reason}: ${notes.length > 0 ? notes.join(" · ") : "Session rotated"}`;
    return getEngineDiagnostics();
  })();

  try {
    return await inflightSelfHealPromise;
  } finally {
    inflightSelfHealPromise = null;
  }
}

export function getEngineDiagnostics(): EngineDiagnostics {
  return {
    engineName: "Infinity Anti-Bot Audio Engine v2",
    activeClient: state.activeClient,
    clientVersion: state.clientVersion,
    playerHash: state.playerHash,
    signatureTimestamp: state.signatureTimestamp,
    visitorDataPresent: Boolean(state.visitorData),
    ytDlpLatestVersion: state.ytDlpLatestVersion,
    youtubeJsVersion: state.youtubeJsVersion,
    lastSelfHealAt: state.lastSelfHealAt,
    lastHealResult: state.lastHealResult,
    resolvedCount: state.resolvedCount,
    botHealTriggeredCount: state.botHealTriggeredCount,
    cacheEntries: state.streamCache.size,
  };
}

export function invalidateCachedStream(videoId: string): void {
  for (const key of Array.from(state.streamCache.keys())) {
    if (key.startsWith(`${videoId}:`)) {
      state.streamCache.delete(key);
    }
  }
}

function rankFormats(
  formats: Array<{
    itag?: number;
    mime_type?: string;
    bitrate?: number;
    content_length?: number;
    url?: string;
    decipher?: (player: Innertube["session"]["player"]) => Promise<string> | string;
  }>,
  quality: AudioQuality,
) {
  const pref = ITAG_QUALITY_MAP[quality] ?? ITAG_QUALITY_MAP.High;
  const audioOnly = formats.filter((f) => (f.mime_type || "").toLowerCase().startsWith("audio/"));
  return [...audioOnly].sort((a, b) => {
    const idxA = pref.indexOf(Number(a.itag ?? -1));
    const idxB = pref.indexOf(Number(b.itag ?? -1));
    const rankA = idxA >= 0 ? idxA : pref.length + 10;
    const rankB = idxB >= 0 ? idxB : pref.length + 10;
    if (rankA !== rankB) return rankA - rankB;
    return Number(b.bitrate ?? 0) - Number(a.bitrate ?? 0);
  });
}

async function resolveViaVisionOS(
  videoId: string,
  quality: AudioQuality,
  forceRefreshVisitor = false,
): Promise<CachedStream | null> {
  const { visitorData, apiKey } = await ensureVisitorContext(forceRefreshVisitor);
  if (!visitorData || !apiKey) return null;

  const res = await fetch(
    `https://www.youtube.com/youtubei/v1/player?key=${encodeURIComponent(apiKey)}&prettyPrint=false`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": VISIONOS_UA,
        "X-YouTube-Client-Name": "101",
        "X-YouTube-Client-Version": "1.02",
        "X-Goog-Visitor-Id": visitorData,
        Origin: "https://www.youtube.com",
      },
      body: JSON.stringify({
        videoId,
        context: {
          client: {
            clientName: "VISIONOS",
            clientVersion: "1.02",
            deviceMake: "Apple",
            deviceModel: "RealityDevice17,1",
            hl: "en",
            gl: "US",
            osName: "visionOS",
            osVersion: "26.5.23O471",
            userAgent: VISIONOS_UA,
            visitorData,
          },
        },
        contentCheckOk: true,
        racyCheckOk: true,
      }),
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!res.ok) return null;

  const data = (await res.json()) as {
    playabilityStatus?: { status?: string };
    streamingData?: {
      expiresInSeconds?: string | number;
      adaptiveFormats?: Array<{
        itag?: number;
        mimeType?: string;
        bitrate?: number;
        contentLength?: string | number;
        url?: string;
      }>;
      formats?: Array<{
        itag?: number;
        mimeType?: string;
        bitrate?: number;
        contentLength?: string | number;
        url?: string;
      }>;
    };
  };

  if (data.playabilityStatus?.status && data.playabilityStatus.status !== "OK") {
    return null;
  }

  const rawFormats = [
    ...(data.streamingData?.adaptiveFormats ?? []),
    ...(data.streamingData?.formats ?? []),
  ];
  const mapped = rawFormats.map((f) => ({
    itag: f.itag,
    mime_type: f.mimeType,
    bitrate: f.bitrate,
    content_length: Number(f.contentLength ?? -1),
    url: f.url,
  }));
  const ranked = rankFormats(mapped, quality);
  const expSecs = Number(data.streamingData?.expiresInSeconds ?? 18_000);
  const expMs = Date.now() + Math.max(expSecs, 600) * 1000 - 300_000;

  for (const fmt of ranked.slice(0, 3)) {
    if (!fmt.url || !fmt.url.startsWith("https://")) continue;
    // Probe past 1MB (if long enough) or byte 0 to ensure zero 403 cutoff
    const probeRange =
      Number(fmt.content_length ?? 0) > 1_100_000 ? "bytes=1048576-1049087" : "bytes=0-511";
    const probe = await fetch(fmt.url, {
      headers: { Range: probeRange, "User-Agent": VISIONOS_UA },
      signal: AbortSignal.timeout(8_000),
    });
    if (probe.status !== 200 && probe.status !== 206) continue;
    if (probe.body) await probe.body.cancel().catch(() => {});

    return {
      url: fmt.url,
      mimeType: (fmt.mime_type || "audio/mp4").split(";")[0].trim() || "audio/mp4",
      itag: Number(fmt.itag ?? 140),
      contentLength: Number(fmt.content_length ?? -1),
      bitrate: Number(fmt.bitrate ?? 0) || undefined,
      expiresAtMs: expMs,
      clientUsed: "VISIONOS",
      userAgent: VISIONOS_UA,
    };
  }
  return null;
}

async function resolveViaYtDlp(
  videoId: string,
  quality: AudioQuality = "High",
): Promise<CachedStream | null> {
  try {
    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const execFileAsync = promisify(execFile);
    const formatExpr =
      quality === "Low"
        ? "bestaudio[abr<=75]/worstaudio/bestaudio"
        : quality === "Medium"
          ? "bestaudio[abr<=145][ext=m4a]/bestaudio[ext=m4a]/bestaudio"
          : "bestaudio/bestaudio[ext=m4a]";
    const { stdout } = await execFileAsync(
      "python",
      [
        "-m",
        "yt_dlp",
        "--no-warnings",
        "--js-runtimes",
        "node",
        "-j",
        "-f",
        formatExpr,
        `https://www.youtube.com/watch?v=${videoId}`,
      ],
      { timeout: 22_000, maxBuffer: 4 * 1024 * 1024 },
    );
    const d = JSON.parse(stdout) as {
      url?: string;
      format_id?: string;
      filesize?: number;
      abr?: number;
      ext?: string;
      http_headers?: Record<string, string>;
    };
    if (!d.url || !d.url.startsWith("https://")) return null;
    return {
      url: d.url,
      mimeType: d.ext === "webm" ? "audio/webm" : "audio/mp4",
      itag: Number(d.format_id ?? 140) || 140,
      contentLength: Number(d.filesize ?? -1),
      bitrate: typeof d.abr === "number" ? Math.round(d.abr * 1000) : undefined,
      expiresAtMs: Date.now() + 4 * 3600_000,
      clientUsed: "YT_DLP_SELF_HEALED",
      userAgent: d.http_headers?.["User-Agent"] || VISIONOS_UA,
    };
  } catch {
    return null;
  }
}

function cleanMusicQueryPart(raw: string): string {
  return raw
    .replace(/\([^)]*(official|video|audio|lyric|full\s*song|hd|4k|from\s*")[^)]*\)/gi, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\|.*$/g, " ")
    .replace(/\b(feat\.?|ft\.?|official|video|audio|lyrics|full song|mv)\b/gi, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchOEmbedMeta(videoId: string): Promise<{ title: string; artist: string } | null> {
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
      { headers: { "User-Agent": WEB_UA }, signal: AbortSignal.timeout(4_500) },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { title?: string; author_name?: string };
    return {
      title: (data.title || "").trim(),
      artist: (data.author_name || "").replace(/\s*-\s*Topic$/i, "").trim(),
    };
  } catch {
    return null;
  }
}

function decodeBasicEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

/**
 * Tier 2 Cloud/Vercel-Resilient 320kbps AAC CDN Resolver:
 * Uses track metadata (or YouTube oEmbed) to match & resolve direct `audio/mp4` streams
 * from `aac.saavncdn.com`, bypassing AWS/Vercel datacenter IP bot blocks on YouTube.
 */
async function resolveViaDirectAacCdn(
  videoId: string,
  quality: AudioQuality,
  hints?: { title?: string; artist?: string },
): Promise<CachedStream | null> {
  let rawTitle = (hints?.title || "").trim();
  let rawArtist = (hints?.artist || "").trim();

  if (!rawTitle) {
    const oem = await fetchOEmbedMeta(videoId);
    if (!oem?.title) return null;
    rawTitle = oem.title;
    if (!rawArtist) rawArtist = oem.artist;
  }

  const cleanTitle = cleanMusicQueryPart(rawTitle);
  const cleanArtist = cleanMusicQueryPart(rawArtist);
  if (!cleanTitle) return null;

  const queries = [
    cleanArtist ? `${cleanTitle} ${cleanArtist.split(" ").slice(0, 2).join(" ")}` : cleanTitle,
    cleanTitle,
  ];

  const titleWords = cleanTitle
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  const artistWords = cleanArtist
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  let bestEnc: string | null = null;
  for (const q of queries) {
    try {
      const searchUrl = `https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=6&q=${encodeURIComponent(q)}`;
      const res = await fetch(searchUrl, {
        headers: { "User-Agent": WEB_UA },
        signal: AbortSignal.timeout(5_500),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        results?: Array<{
          title?: string;
          subtitle?: string;
          more_info?: {
            encrypted_media_url?: string;
            artistMap?: { primary_artists?: Array<{ name?: string }> };
          };
        }>;
      };
      const candidates = json.results ?? [];
      let bestScore = -1;
      for (const item of candidates) {
        const enc = item.more_info?.encrypted_media_url;
        if (!enc) continue;
        const candTitle = cleanMusicQueryPart(decodeBasicEntities(item.title || "")).toLowerCase();
        const candSub = decodeBasicEntities(item.subtitle || "").toLowerCase();
        const candArtists = (item.more_info?.artistMap?.primary_artists ?? [])
          .map((a) => (a.name || "").toLowerCase())
          .join(" ");
        const titleHits = titleWords.filter((w) => candTitle.includes(w)).length;
        if (titleWords.length > 0 && titleHits === 0) continue;
        const exactBoost =
          candTitle === cleanTitle.toLowerCase()
            ? 8
            : candTitle.includes(cleanTitle.toLowerCase()) || cleanTitle.toLowerCase().includes(candTitle)
              ? 4
              : 0;
        const artistHits = artistWords.filter(
          (w) => candSub.includes(w) || candArtists.includes(w),
        ).length;
        const remixPenalty =
          (/remix|lofi|slowed|reverb|cover|karaoke|instrumental/i.test(candTitle) &&
            !/remix|lofi|slowed|reverb|cover|karaoke|instrumental/i.test(rawTitle))
            ? -3
            : 0;
        const score = titleHits * 3 + exactBoost + artistHits * 2 + remixPenalty;
        if (score > bestScore) {
          bestScore = score;
          bestEnc = enc;
        }
      }
      if (bestEnc && bestScore >= 3) break;
    } catch {
      // Try next query variant
    }
  }

  if (!bestEnc) return null;

  const bitrate = quality === "Low" ? "96" : quality === "Lossless" ? "320" : "160";
  const authRes = await fetch(
    `https://www.jiosaavn.com/api.php?__call=song.generateAuthToken&url=${encodeURIComponent(bestEnc)}&bitrate=${quality === "Low" ? "96" : "320"}&api_version=4&_format=json&ctx=web6dot0&_marker=0`,
    { headers: { "User-Agent": WEB_UA }, signal: AbortSignal.timeout(5_500) },
  );
  if (!authRes.ok) return null;
  const authJson = (await authRes.json()) as { auth_url?: string };
  if (!authJson.auth_url) return null;

  const parsedAuth = new URL(authJson.auth_url);
  const directPath = parsedAuth.pathname.replace(/_\d+\.mp4$/, `_${bitrate}.mp4`);
  let directAacUrl = `https://aac.saavncdn.com${directPath}`;
  let probe = await fetch(directAacUrl, {
    headers: { Range: "bytes=0-511", "User-Agent": WEB_UA },
    signal: AbortSignal.timeout(5_500),
  });
  let ct = (probe.headers.get("content-type") || "").toLowerCase();
  if ((probe.status !== 200 && probe.status !== 206) || ct.includes("text/html")) {
    if (probe.body) await probe.body.cancel().catch(() => {});
    if (directPath !== parsedAuth.pathname) {
      directAacUrl = `https://aac.saavncdn.com${parsedAuth.pathname}`;
      probe = await fetch(directAacUrl, {
        headers: { Range: "bytes=0-511", "User-Agent": WEB_UA },
        signal: AbortSignal.timeout(5_500),
      });
      ct = (probe.headers.get("content-type") || "").toLowerCase();
    }
  }
  if ((probe.status !== 200 && probe.status !== 206) || ct.includes("text/html")) {
    return null;
  }
  const cr = probe.headers.get("content-range") || "";
  const clMatch = /\/(\d+)$/.exec(cr);
  const totalLen = clMatch ? Number.parseInt(clMatch[1], 10) : -1;
  if (probe.body) await probe.body.cancel().catch(() => {});

  return {
    url: directAacUrl,
    mimeType: "audio/mp4",
    itag: quality === "Lossless" ? 320 : quality === "Low" ? 96 : 160,
    contentLength: Number.isFinite(totalLen) ? totalLen : -1,
    bitrate: Number(bitrate) * 1000,
    expiresAtMs: Date.now() + 4 * 3600_000,
    clientUsed: `DIRECT_AAC_${bitrate}K`,
    userAgent: WEB_UA,
  };
}

/**
 * Multi-client anti-bot stream resolver with distinct quality tiers:
 *  - `Lossless`: prefers 320kbps Studio AAC CDN -> else highest-bitrate YouTube Opus/AAC
 *  - `High`: prefers 160kbps AAC CDN -> else YouTube 251 Opus (~146-160k) / 140 AAC
 *  - `Medium`: prefers YouTube 140 AAC (~130k) -> fallback 160k AAC CDN
 *  - `Low`: prefers YouTube 249/139 (~50k Data Saver) -> fallback 96k AAC CDN
 */
export async function resolveAudioStream(
  rawVideoId: string,
  quality: AudioQuality = "High",
  allowSelfHeal = true,
  hints?: { title?: string; artist?: string },
): Promise<CachedStream> {
  const videoId = normalizeVideoId(rawVideoId);
  if (!videoId) throw new Error("Invalid videoId");

  const cacheKey = `${videoId}:${quality}`;
  const cached = state.streamCache.get(cacheKey);
  if (cached && cached.expiresAtMs > Date.now() + 60_000) {
    return cached;
  }

  // High (160k AAC) and Lossless (320k Studio AAC) try Direct AAC CDN first so quality tiers
  // deliver genuine higher bitrates instead of topping out at YouTube's ~130k free-tier ceiling.
  if (quality === "Lossless" || quality === "High") {
    try {
      const aacStream = await resolveViaDirectAacCdn(videoId, quality, hints);
      if (aacStream) {
        state.activeClient = aacStream.clientUsed;
        state.resolvedCount += 1;
        state.streamCache.set(cacheKey, aacStream);
        return aacStream;
      }
    } catch {
      // Fall through to VISIONOS
    }
  }

  // Tier 1 / Fallback: VISIONOS pure-Node direct stream (~450ms on unblocked IPs)
  try {
    const vision = await resolveViaVisionOS(videoId, quality, false);
    if (vision) {
      state.activeClient = vision.clientUsed;
      state.clientVersion = "1.02";
      state.resolvedCount += 1;
      state.streamCache.set(cacheKey, vision);
      return vision;
    }
  } catch {
    // Fall through to Direct AAC / InnerTube
  }

  // Direct AAC CDN fallback for Medium/Low when YouTube blocks datacenter IPs (e.g. Vercel)
  if (quality === "Medium" || quality === "Low") {
    try {
      const aacStream = await resolveViaDirectAacCdn(videoId, quality, hints);
      if (aacStream) {
        state.activeClient = aacStream.clientUsed;
        state.resolvedCount += 1;
        state.streamCache.set(cacheKey, aacStream);
        return aacStream;
      }
    } catch {
      // Fall through to InnerTube
    }
  }

  // Tier 3: InnerTube multi-client rotation
  const yt = await getInnertube(false);
  const clientsToTry = ["TV", "IOS", "YTMUSIC_ANDROID", "WEB_EMBEDDED", "YTMUSIC", "WEB"] as const;
  let lastError = "No playable audio formats returned";

  for (const client of clientsToTry) {
    try {
      const info = await yt.getBasicInfo(videoId, { client });
      const status = info.playability_status?.status;
      if (status && status !== "OK") {
        lastError = `${client}: ${status} ${info.playability_status?.reason ?? ""}`.trim();
        continue;
      }

      const sd = info.streaming_data as
        | {
            expires?: Date;
            adaptive_formats?: Array<{
              itag?: number;
              mime_type?: string;
              bitrate?: number;
              content_length?: number;
              url?: string;
              decipher?: (player: Innertube["session"]["player"]) => Promise<string> | string;
            }>;
            formats?: Array<{
              itag?: number;
              mime_type?: string;
              bitrate?: number;
              content_length?: number;
              url?: string;
              decipher?: (player: Innertube["session"]["player"]) => Promise<string> | string;
            }>;
          }
        | undefined;

      const combined = [...(sd?.adaptive_formats ?? []), ...(sd?.formats ?? [])];
      const ranked = rankFormats(combined, quality);
      if (ranked.length === 0) {
        lastError = `${client}: no audio streams`;
        continue;
      }

      for (const fmt of ranked.slice(0, 3)) {
        const resolvedUrl =
          fmt.url || (fmt.decipher ? await Promise.resolve(fmt.decipher(yt.session.player)) : "");
        if (!resolvedUrl || !resolvedUrl.startsWith("https://")) continue;

        const ua =
          client === "IOS"
            ? "com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)"
            : WEB_UA;
        const probeRange =
          Number(fmt.content_length ?? 0) > 1_100_000 ? "bytes=1048576-1049087" : "bytes=0-511";
        const probe = await fetch(resolvedUrl, {
          headers: { Range: probeRange, "User-Agent": ua },
          signal: AbortSignal.timeout(8_000),
        });
        if (probe.status !== 200 && probe.status !== 206) {
          lastError = `${client}: upstream returned HTTP ${probe.status}`;
          continue;
        }
        if (probe.body) await probe.body.cancel().catch(() => {});

        const expMs = sd?.expires instanceof Date ? sd.expires.getTime() : Date.now() + 5 * 3600_000;
        const entry: CachedStream = {
          url: resolvedUrl,
          mimeType: (fmt.mime_type || "audio/mp4").split(";")[0].trim() || "audio/mp4",
          itag: Number(fmt.itag ?? 140),
          contentLength: Number(fmt.content_length ?? -1),
          bitrate: Number(fmt.bitrate ?? 0) || undefined,
          expiresAtMs: expMs - 300_000,
          clientUsed: client,
          userAgent: ua,
        };
        state.activeClient = client;
        state.resolvedCount += 1;
        state.streamCache.set(cacheKey, entry);
        return entry;
      }
    } catch (err) {
      lastError = `${client}: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  // Tier 4: Local yt-dlp fallback
  const ytDlpEntry = await resolveViaYtDlp(videoId, quality);
  if (ytDlpEntry) {
    state.activeClient = ytDlpEntry.clientUsed;
    state.resolvedCount += 1;
    state.streamCache.set(cacheKey, ytDlpEntry);
    return ytDlpEntry;
  }

  if (allowSelfHeal) {
    const cooldownElapsed = !state.lastSelfHealAt || Date.now() - state.lastSelfHealAt > 60_000;
    if (cooldownElapsed) {
      state.botHealTriggeredCount += 1;
      await runSelfHealFromYtRepo("Auto anti-bot self-heal").catch(() => {});
      return resolveAudioStream(videoId, quality, false, hints);
    }
  }

  throw new Error(`Could not resolve stream for ${videoId}: ${lastError}`);
}

/* -------------------------------------------------------------------------- *
 * YouTube Music Innertube Discovery (mirrors MusicFlow's InnertubeClient.kt) *
 * -------------------------------------------------------------------------- */

function buildYtmContext(language = "en") {
  return {
    context: {
      client: {
        clientName: "ANDROID_MUSIC",
        clientVersion: "7.27.52",
        androidSdkVersion: 34,
        hl: language,
        gl: "US",
        ...(state.visitorData ? { visitorData: state.visitorData } : {}),
      },
    },
  };
}

async function postYtm(path: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await fetch(`https://music.youtube.com/youtubei/v1/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": YTMUSIC_UA,
      "X-YouTube-Client-Name": "21",
      "X-YouTube-Client-Version": "7.27.52",
      "Accept-Language": "en-US,en;q=0.9",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`YouTube Music API returned HTTP ${res.status}`);
  return (await res.json()) as Record<string, unknown>;
}

function getRunsText(node: unknown): string {
  const obj = node as { runs?: Array<{ text?: string }>; simpleText?: string } | undefined;
  if (!obj) return "";
  if (typeof obj.simpleText === "string") return obj.simpleText;
  if (Array.isArray(obj.runs)) return obj.runs.map((r) => r?.text ?? "").join("");
  return "";
}

function getThumbUrl(node: unknown): string {
  const obj = node as {
    musicThumbnailRenderer?: { thumbnail?: { thumbnails?: Array<{ url?: string }> } };
    thumbnail?: { thumbnails?: Array<{ url?: string }> };
    thumbnails?: Array<{ url?: string }>;
  };
  const arr =
    obj?.musicThumbnailRenderer?.thumbnail?.thumbnails ??
    obj?.thumbnail?.thumbnails ??
    obj?.thumbnails ??
    [];
  const raw = arr[arr.length - 1]?.url ?? "";
  return raw.startsWith("//") ? `https:${raw}` : raw;
}

function parseResponsiveItem(
  renderer: Record<string, unknown>,
  defaultKind: SearchResultItem["kind"] = "song",
): SearchResultItem | null {
  const navEp = renderer.navigationEndpoint as {
    watchEndpoint?: { videoId?: string };
    browseEndpoint?: { browseId?: string };
  } | undefined;
  const playlistData = renderer.playlistItemData as { videoId?: string } | undefined;
  const videoId = navEp?.watchEndpoint?.videoId ?? playlistData?.videoId ?? "";
  const browseId = navEp?.browseEndpoint?.browseId ?? "";
  if (!videoId && !browseId) return null;

  const flexColumns = Array.isArray(renderer.flexColumns)
    ? (renderer.flexColumns as Array<{
        musicResponsiveListItemFlexColumnRenderer?: {
          text?: { runs?: Array<{ text?: string; navigationEndpoint?: { browseEndpoint?: { browseId?: string } } }> };
        };
      }>)
    : [];

  const titleRuns = flexColumns[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [];
  const subRuns = flexColumns[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [];
  const title = titleRuns.map((r) => r?.text ?? "").join("").trim() || "Unknown Track";
  const subtitle = subRuns.map((r) => r?.text ?? "").join("").trim();

  let artistBrowseId: string | undefined;
  let albumBrowseId: string | undefined;
  for (const run of subRuns) {
    const bid = run?.navigationEndpoint?.browseEndpoint?.browseId;
    if (!bid) continue;
    if (bid.startsWith("UC") && !artistBrowseId) artistBrowseId = bid;
    if (bid.startsWith("MPRE") && !albumBrowseId) albumBrowseId = bid;
  }

  // Extract clean artist + optional duration
  const parts = subtitle.split(" • ").map((p) => p.trim()).filter(Boolean);
  const durationPart = parts.find((p) => /^\d{1,2}:\d{2}(:\d{2})?$/.test(p));
  const artistParts = parts.filter(
    (p) =>
      p !== durationPart &&
      !/^(Song|Video|Album|Artist|EP|Single|Playlist)$/i.test(p) &&
      !/^\d+(\.\d+)?[KMB]?\s+plays?$/i.test(p),
  );
  const artist = artistParts[0] || parts[0] || "Unknown Artist";

  const thumbnailUrl =
    getThumbUrl(renderer.thumbnail) ||
    (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : "");

  const inferredKind: SearchResultItem["kind"] = videoId
    ? "song"
    : browseId.startsWith("UC")
      ? "artist"
      : browseId.startsWith("MPRE")
        ? "album"
        : browseId.startsWith("VL") || browseId.startsWith("PL")
          ? "playlist"
          : defaultKind;

  return {
    videoId: videoId || browseId,
    title,
    artist,
    thumbnailUrl,
    kind: inferredKind,
    ...(browseId ? { browseId } : {}),
    ...(artistBrowseId ? { artistBrowseId } : {}),
    ...(albumBrowseId ? { albumBrowseId } : {}),
    ...(durationPart ? { durationText: durationPart } : {}),
  };
}

function upgradeArtResolution(url: string): string {
  if (!url) return "";
  return url.replace(/=w\d+-h\d+([^&]*)/, "=w544-h544$1");
}

function parseTwoColumnItem(
  renderer: Record<string, unknown>,
  defaultKind: SearchResultItem["kind"] = "song",
): SearchResultItem | null {
  const navEp = renderer.navigationEndpoint as {
    watchEndpoint?: { videoId?: string };
    browseEndpoint?: { browseId?: string };
  } | undefined;
  const videoId = navEp?.watchEndpoint?.videoId ?? "";
  const browseId = navEp?.browseEndpoint?.browseId ?? "";
  if (!videoId && !browseId) return null;

  const title = getRunsText(renderer.title).trim() || "Unknown Title";
  const subtitleRuns = ((renderer.subtitle as { runs?: Array<{ text?: string; navigationEndpoint?: { browseEndpoint?: { browseId?: string } } }> })?.runs) ?? [];
  const subtitle = subtitleRuns.map((r) => r?.text ?? "").join("").trim();
  const parts = subtitle.split(" • ").map((p) => p.trim()).filter(Boolean);
  const durationPart = parts.find((p) => /^\d{1,2}:\d{2}(:\d{2})?$/.test(p));
  const artistParts = parts.filter(
    (p) =>
      p !== durationPart &&
      !/^(Song|Video|Album|Artist|EP|Single|Playlist)$/i.test(p) &&
      !/^\d+(\.\d+)?[KMB]?\s+plays?$/i.test(p),
  );
  const artist = artistParts[0] || parts[0] || "Unknown Artist";

  let artistBrowseId: string | undefined;
  let albumBrowseId: string | undefined;
  const menuItems = (((renderer.menu as Record<string, unknown>)?.menuRenderer as Record<string, unknown>)
    ?.items as Array<Record<string, unknown>>) ?? [];
  for (const m of menuItems) {
    const bid = ((m.menuNavigationItemRenderer as Record<string, unknown>)?.navigationEndpoint as {
      browseEndpoint?: { browseId?: string };
    })?.browseEndpoint?.browseId;
    if (!bid) continue;
    if (bid.startsWith("UC") && !artistBrowseId) artistBrowseId = bid;
    if (bid.startsWith("MPRE") && !albumBrowseId) albumBrowseId = bid;
  }

  const rawThumb = getThumbUrl(renderer.thumbnail);
  const thumbnailUrl =
    upgradeArtResolution(rawThumb) ||
    (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : "");

  const inferredKind: SearchResultItem["kind"] = videoId
    ? "song"
    : browseId.startsWith("UC")
      ? "artist"
      : browseId.startsWith("MPRE")
        ? "album"
        : browseId.startsWith("VL") || browseId.startsWith("PL")
          ? "playlist"
          : defaultKind;

  return {
    videoId: videoId || browseId,
    title,
    artist,
    thumbnailUrl,
    kind: inferredKind,
    ...(browseId ? { browseId } : {}),
    ...(artistBrowseId ? { artistBrowseId } : {}),
    ...(albumBrowseId ? { albumBrowseId } : {}),
    ...(durationPart ? { durationText: durationPart } : {}),
  };
}

export async function searchMusic(
  query: string,
  filter: "SONGS" | "ALBUMS" | "ARTISTS" | "PLAYLISTS" = "SONGS",
  language = "en",
): Promise<SearchResultItem[]> {
  const q = query.trim();
  if (!q) return [];
  const paramsMap = {
    SONGS: "EgWKAQIIAWoKEAMQBBAJEAoQBQ==",
    ALBUMS: "EgWKAQIYAWoKEAMQBBAJEAoQBQ==",
    ARTISTS: "EgWKAQIgAWoKEAMQBBAJEAoQBQ==",
    PLAYLISTS: "EgWKAQIoAWoKEAMQBBAJEAoQBQ==",
  };
  const json = await postYtm("search", {
    ...buildYtmContext(language),
    query: q,
    params: paramsMap[filter] ?? paramsMap.SONGS,
  });

  const defaultKind: SearchResultItem["kind"] =
    filter === "ARTISTS"
      ? "artist"
      : filter === "ALBUMS"
        ? "album"
        : filter === "PLAYLISTS"
          ? "playlist"
          : "song";

  const results: SearchResultItem[] = [];
  const tabs = ((json.contents as Record<string, unknown>)?.tabbedSearchResultsRenderer as Record<string, unknown>)
    ?.tabs as Array<Record<string, unknown>> | undefined;
  const sections = ((tabs?.[0]?.tabRenderer as Record<string, unknown>)?.content as Record<string, unknown>)
    ?.sectionListRenderer as { contents?: Array<Record<string, unknown>> } | undefined;

  for (const section of sections?.contents ?? []) {
    const shelf =
      (section.musicShelfRenderer as { contents?: Array<Record<string, unknown>> } | undefined) ??
      (section.itemSectionRenderer as { contents?: Array<Record<string, unknown>> } | undefined);
    for (const item of shelf?.contents ?? []) {
      const twoCol = item.musicTwoColumnItemRenderer as Record<string, unknown> | undefined;
      if (twoCol) {
        const parsed = parseTwoColumnItem(twoCol, defaultKind);
        if (parsed) results.push(parsed);
        continue;
      }
      const mrl = item.musicResponsiveListItemRenderer as Record<string, unknown> | undefined;
      if (mrl) {
        const parsed = parseResponsiveItem(mrl, defaultKind);
        if (parsed) results.push(parsed);
        continue;
      }
      // Mobile ElementRenderer format used occasionally by ANDROID_MUSIC
      const er = item.elementRenderer as Record<string, unknown> | undefined;
      const model = ((er?.newElement as Record<string, unknown>)?.type as Record<string, unknown>)
        ?.componentType as Record<string, unknown> | undefined;
      const itemData = ((model?.model as Record<string, unknown>)?.musicListItemWrapperModel as Record<string, unknown>)
        ?.musicListItemData as Record<string, unknown> | undefined;
      if (itemData) {
        const vid = ((itemData.onTap as Record<string, unknown>)?.innertubeCommand as Record<string, unknown>)
          ?.watchEndpoint as { videoId?: string } | undefined;
        if (vid?.videoId) {
          const title = String(itemData.title ?? "Unknown Track");
          const subtitle = String(itemData.subtitle ?? "");
          results.push({
            videoId: vid.videoId,
            title,
            artist: subtitle.split(" • ")[1]?.trim() || subtitle || "Unknown Artist",
            thumbnailUrl: getThumbUrl(itemData.thumbnail) || `https://i.ytimg.com/vi/${vid.videoId}/hqdefault.jpg`,
            kind: "song",
          });
        }
      }
    }
  }

  // Fallback to pure youtubei.js web search if ANDROID_MUSIC shelf returned empty
  if (results.length === 0) {
    try {
      const yt = await getInnertube(false);
      const s = await yt.search(q, { type: "video" });
      for (const r of s.videos ?? []) {
        const item = r as {
          id?: string;
          title?: { toString?: () => string };
          author?: { name?: string };
          thumbnails?: Array<{ url?: string }>;
          duration?: { text?: string };
        };
        if (!item.id) continue;
        results.push({
          videoId: item.id,
          title: item.title?.toString?.() || "Untitled",
          artist: item.author?.name || "YouTube",
          thumbnailUrl: item.thumbnails?.[0]?.url || `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`,
          kind: "song",
          durationText: item.duration?.text,
        });
      }
    } catch {
      // ignore fallback search failure
    }
  }

  return results;
}

export async function getSearchSuggestions(query: string): Promise<string[]> {
  const q = query.trim();
  if (!q) return [];
  const out = new Set<string>();
  try {
    const r = await fetch(
      `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(q)}`,
      { signal: AbortSignal.timeout(4_000) },
    );
    if (r.ok) {
      const data = (await r.json()) as [string, string[]];
      for (const item of data?.[1] ?? []) {
        if (typeof item === "string" && item.trim()) out.add(item.trim());
      }
    }
  } catch {
    // Fall back to YTM suggestions
  }

  if (out.size === 0) {
    try {
      const json = await postYtm("music/get_search_suggestions", {
        ...buildYtmContext("en"),
        input: q,
      });
      const contents = (json.contents as Array<Record<string, unknown>>) ?? [];
      for (const sec of contents) {
        const renderer = sec.searchSuggestionsSectionRenderer as {
          contents?: Array<Record<string, unknown>>;
        } | undefined;
        for (const item of renderer?.contents ?? []) {
          const s = item.searchSuggestionRenderer as { suggestion?: unknown } | undefined;
          const text = getRunsText(s?.suggestion).trim();
          if (text) out.add(text);
        }
      }
    } catch {
      // Non-fatal
    }
  }

  return Array.from(out).slice(0, 8);
}

export async function getUpNextQueue(rawVideoId: string): Promise<SearchResultItem[]> {
  const videoId = normalizeVideoId(rawVideoId);
  if (!videoId) return [];
  const json = await postYtm("next", {
    ...buildYtmContext("en"),
    videoId,
    playlistId: `RDAMVM${videoId}`,
  });

  const tabs = (((json.contents as Record<string, unknown>)?.singleColumnMusicWatchNextResultsRenderer as Record<string, unknown>)
    ?.tabbedRenderer as Record<string, unknown>)
    ?.watchNextTabbedResultsRenderer as { tabs?: Array<Record<string, unknown>> } | undefined;
  const panelContents = (((tabs?.tabs?.[0]?.tabRenderer as Record<string, unknown>)?.content as Record<string, unknown>)
    ?.musicQueueRenderer as Record<string, unknown>)
    ?.content as { playlistPanelRenderer?: { contents?: Array<Record<string, unknown>> } } | undefined;

  const list: SearchResultItem[] = [];
  for (const entry of panelContents?.playlistPanelRenderer?.contents ?? []) {
    const r = entry.playlistPanelVideoRenderer as Record<string, unknown> | undefined;
    if (!r) continue;
    const vid = String(
      r.videoId ?? (r.playlistItemData as { videoId?: string } | undefined)?.videoId ?? "",
    );
    if (!vid || vid === videoId) continue;
    const title = getRunsText(r.title) || "Unknown Title";
    const byline = getRunsText(r.shortBylineText) || getRunsText(r.longBylineText) || "Unknown Artist";
    const artist = byline.split(" • ")[0]?.trim() || byline;
    const thumb = getThumbUrl(r.thumbnail) || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
    const lengthText = getRunsText(r.lengthText);
    list.push({
      videoId: vid,
      title,
      artist,
      thumbnailUrl: thumb,
      kind: "song",
      ...(lengthText ? { durationText: lengthText } : {}),
    });
  }
  return list.slice(0, 20);
}

async function postYtmWebBrowse(browseId: string): Promise<Record<string, unknown>> {
  const res = await fetch("https://music.youtube.com/youtubei/v1/browse", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-YouTube-Client-Name": "67",
      "X-YouTube-Client-Version": "1.20250303.01.00",
      "User-Agent": WEB_UA,
      Origin: "https://music.youtube.com",
      Referer: "https://music.youtube.com/",
      "Accept-Language": "en-US,en;q=0.9",
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: "WEB_REMIX",
          clientVersion: "1.20250303.01.00",
          hl: "en",
          gl: "US",
          ...(state.visitorData ? { visitorData: state.visitorData } : {}),
        },
      },
      browseId,
    }),
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`YouTube Music Browse returned HTTP ${res.status}`);
  return (await res.json()) as Record<string, unknown>;
}

export async function getArtistPage(browseId: string): Promise<ArtistPageData | null> {
  const json = await postYtmWebBrowse(browseId);
  const headerObj = (json.header as Record<string, unknown>) ?? {};
  const header =
    (headerObj.musicImmersiveHeaderRenderer as Record<string, unknown> | undefined) ??
    (headerObj.musicVisualHeaderRenderer as Record<string, unknown> | undefined);
  const name = getRunsText(header?.title);
  if (!name) return null;

  const thumbnailUrl = upgradeArtResolution(
    getThumbUrl(header?.thumbnail ?? headerObj.backgroundArt ?? header?.backgroundArt),
  );
  const description = getRunsText(header?.description) || undefined;

  const tabs = ((json.contents as Record<string, unknown>)?.singleColumnBrowseResultsRenderer as {
    tabs?: Array<Record<string, unknown>>;
  })?.tabs;
  const sections = ((tabs?.[0]?.tabRenderer as Record<string, unknown>)?.content as {
    sectionListRenderer?: { contents?: Array<Record<string, unknown>> };
  })?.sectionListRenderer?.contents;

  const songs: SearchResultItem[] = [];
  const albums: AlbumSummary[] = [];

  for (const sec of sections ?? []) {
    const shelf = (sec.musicShelfRenderer ?? sec.musicCarouselShelfRenderer ?? sec.gridRenderer) as
      | { header?: unknown; title?: unknown; contents?: Array<Record<string, unknown>>; items?: Array<Record<string, unknown>> }
      | undefined;
    if (!shelf) continue;
    const items = shelf.contents ?? shelf.items ?? [];
    for (const item of items) {
      const mrl = item.musicResponsiveListItemRenderer as Record<string, unknown> | undefined;
      if (mrl) {
        const parsed = parseResponsiveItem(mrl);
        if (parsed?.kind === "song") {
          songs.push({ ...parsed, thumbnailUrl: upgradeArtResolution(parsed.thumbnailUrl) });
        } else if (parsed?.browseId) {
          albums.push({
            browseId: parsed.browseId,
            title: parsed.title,
            thumbnailUrl: upgradeArtResolution(parsed.thumbnailUrl),
            artist: parsed.artist || name,
          });
        }
      }
      const twoRow = item.musicTwoRowItemRenderer as Record<string, unknown> | undefined;
      if (twoRow) {
        const bid = ((twoRow.navigationEndpoint as Record<string, unknown>)?.browseEndpoint as { browseId?: string })?.browseId;
        if (bid) {
          albums.push({
            browseId: bid,
            title: getRunsText(twoRow.title) || "Album",
            thumbnailUrl: upgradeArtResolution(getThumbUrl(twoRow.thumbnailRenderer)),
            artist: getRunsText(twoRow.subtitle) || name,
          });
        }
      }
    }
  }

  return { browseId, name, thumbnailUrl, description, songs, albums };
}

export async function getAlbumPage(browseId: string): Promise<AlbumPageData | null> {
  const json = await postYtmWebBrowse(browseId);
  const twoCol = (json.contents as Record<string, unknown>)?.twoColumnBrowseResultsRenderer as
    | { tabs?: Array<Record<string, unknown>>; secondaryContents?: { sectionListRenderer?: { contents?: Array<Record<string, unknown>> } } }
    | undefined;
  const headerFromLeft = (((twoCol?.tabs?.[0]?.tabRenderer as Record<string, unknown>)?.content as {
    sectionListRenderer?: { contents?: Array<Record<string, unknown>> };
  })?.sectionListRenderer?.contents?.[0]?.musicResponsiveHeaderRenderer as Record<string, unknown> | undefined);

  const headerObj = (json.header as Record<string, unknown>) ?? {};
  const header =
    headerFromLeft ??
    (headerObj.musicResponsiveHeaderRenderer as Record<string, unknown> | undefined) ??
    (headerObj.musicDetailHeaderRenderer as Record<string, unknown> | undefined);
  const title = getRunsText(header?.title);
  if (!title) return null;

  const subtitle = getRunsText(header?.subtitle);
  const yearMatch = /\b(19|20)\d{2}\b/.exec(subtitle);
  const artist = getRunsText(header?.straplineTextOne) || subtitle.split(" • ")[0] || "Artist";
  const thumbnailUrl = upgradeArtResolution(getThumbUrl(header?.thumbnail));

  const tabs = ((json.contents as Record<string, unknown>)?.singleColumnBrowseResultsRenderer as {
    tabs?: Array<Record<string, unknown>>;
  })?.tabs;
  const sections =
    twoCol?.secondaryContents?.sectionListRenderer?.contents ??
    ((tabs?.[0]?.tabRenderer as Record<string, unknown>)?.content as {
      sectionListRenderer?: { contents?: Array<Record<string, unknown>> };
    })?.sectionListRenderer?.contents;

  const tracks: SearchResultItem[] = [];
  for (const sec of sections ?? []) {
    const shelf = sec.musicShelfRenderer as { contents?: Array<Record<string, unknown>> } | undefined;
    for (const item of shelf?.contents ?? []) {
      const mrl = item.musicResponsiveListItemRenderer as Record<string, unknown> | undefined;
      if (!mrl) continue;
      const parsed = parseResponsiveItem(mrl, "song");
      if (parsed) {
        tracks.push({
          ...parsed,
          thumbnailUrl: upgradeArtResolution(parsed.thumbnailUrl) || thumbnailUrl,
          artist: parsed.artist === "Unknown Artist" ? artist : parsed.artist,
        });
      }
    }
  }

  return { browseId, title, artist, thumbnailUrl, year: yearMatch?.[0], tracks };
}

export async function fetchLyrics(
  videoId: string,
  title: string,
  artist: string,
): Promise<LyricsPayload> {
  let plainText: string | null = null;
  let syncedLrc: string | null = null;
  let source = "None";

  // 1) Try LRCLIB first for clean synced LRC + plain lyrics!
  if (title) {
    try {
      const cleanArtist = artist.split(/[•,&-]/)[0]?.trim() ?? artist;
      const u = new URL("https://lrclib.net/api/get");
      u.searchParams.set("track_name", title.replace(/\s*\([^)]*\)|\s*\[[^\]]*\]/g, "").trim());
      if (cleanArtist && cleanArtist !== "Unknown Artist") u.searchParams.set("artist_name", cleanArtist);
      const r = await fetch(u.toString(), { signal: AbortSignal.timeout(5_000) });
      if (r.ok) {
        const d = (await r.json()) as { syncedLyrics?: string; plainLyrics?: string };
        if (d.syncedLyrics) {
          syncedLrc = d.syncedLyrics;
          source = "LRCLIB Synced";
        }
        if (d.plainLyrics) {
          plainText = d.plainLyrics;
          if (!syncedLrc) source = "LRCLIB";
        }
      }
    } catch {
      // Fall through to YouTube Music lyrics
    }
  }

  // 2) YouTube Music /next -> browse lyrics tab
  if (!plainText && videoId) {
    try {
      const nextJson = await postYtm("next", { ...buildYtmContext("en"), videoId });
      const tabs = (((nextJson.contents as Record<string, unknown>)?.singleColumnMusicWatchNextResultsRenderer as Record<string, unknown>)
        ?.tabbedRenderer as Record<string, unknown>)
        ?.watchNextTabbedResultsRenderer as { tabs?: Array<Record<string, unknown>> } | undefined;
      const lyricsBrowseId = ((tabs?.tabs?.[1]?.tabRenderer as Record<string, unknown>)?.endpoint as {
        browseEndpoint?: { browseId?: string };
      })?.browseEndpoint?.browseId;
      if (lyricsBrowseId) {
        const lJson = await postYtm("browse", { ...buildYtmContext("en"), browseId: lyricsBrowseId });
        const contents = ((lJson.contents as Record<string, unknown>)?.sectionListRenderer as {
          contents?: Array<Record<string, unknown>>;
        })?.contents;
        for (const sec of contents ?? []) {
          const desc = sec.musicDescriptionShelfRenderer as { description?: unknown } | undefined;
          const text = getRunsText(desc?.description).trim();
          if (text) {
            plainText = text;
            source = syncedLrc ? `${source} + YTMusic` : "YouTube Music";
            break;
          }
        }
      }
    } catch {
      // Ignore if track has no YTMusic lyrics
    }
  }

  return { songId: videoId, plainText, syncedLrc, source };
}
