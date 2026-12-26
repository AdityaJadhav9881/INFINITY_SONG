import { createHash } from "node:crypto";
import type { PodcastEpisode, PodcastShow, SearchResultItem } from "./types";

const PODCAST_UA = "InfinityStream/2.0 (Podcast RSS Client)";

export interface PodcastCategoryDef {
  id: string;
  label: string;
  genreId: string;
}

export const PODCAST_CATEGORIES: PodcastCategoryDef[] = [
  { id: "all", label: "Top India", genreId: "" },
  { id: "business", label: "Business & Startups", genreId: "1321" },
  { id: "stories", label: "Stories & Culture", genreId: "1301" },
  { id: "comedy", label: "Comedy", genreId: "1303" },
  { id: "news", label: "News & Current", genreId: "1489" },
  { id: "mindset", label: "Education & Mindset", genreId: "1304" },
  { id: "tech", label: "Technology", genreId: "1318" },
  { id: "crime", label: "True Crime", genreId: "1488" },
  { id: "sports", label: "Cricket & Sports", genreId: "1545" },
];

const BLOCKED_HOST_RE = /^(localhost|.*\.localhost|.*\.local|.*\.internal|.*\.arpa)$/i;

function isPrivateOrReservedIp(host: string): boolean {
  const clean = host.replace(/^\[|\]$/g, "");
  if (clean.includes(":")) {
    const lower = clean.toLowerCase();
    return (
      lower === "::1" ||
      lower === "::" ||
      lower.startsWith("fc") ||
      lower.startsWith("fd") ||
      lower.startsWith("fe80:")
    );
  }
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(clean);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return true; // Reject raw IP literals unconditionally for SSRF safety
}

export function isSafePublicPodcastUrl(rawUrl: unknown): URL | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (!host || !host.includes(".") || BLOCKED_HOST_RE.test(host) || isPrivateOrReservedIp(host)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function fetchSafePublicUrl(
  rawUrl: string,
  init: RequestInit & { maxRedirects?: number } = {},
): Promise<Response> {
  let currentUrl = isSafePublicPodcastUrl(rawUrl);
  if (!currentUrl) {
    throw new Error("Blocked unsafe or non-public podcast URL");
  }
  const maxRedirects = init.maxRedirects ?? 6;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const res = await fetch(currentUrl.toString(), {
      ...init,
      redirect: "manual",
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      await res.body?.cancel().catch(() => {});
      if (!location) throw new Error(`Redirect without Location header (${res.status})`);
      const nextUrl = new URL(location, currentUrl);
      const safeNext = isSafePublicPodcastUrl(nextUrl.toString());
      if (!safeNext) {
        throw new Error("Blocked unsafe redirect target");
      }
      currentUrl = safeNext;
      continue;
    }

    return res;
  }
  throw new Error("Too many redirects");
}

function stableId(prefix: string, seed: string): string {
  const hex = createHash("sha1").update(seed).digest("hex").slice(0, 14);
  return `${prefix}_${hex}`;
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(Number(num) || 32))
    .replace(/\s+/g, " ")
    .trim();
}

function formatSecToDuration(totalSec: number): string {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return "";
  const sec = Math.round(totalSec);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function parseDurationText(raw?: string): { text?: string; sec?: number } {
  if (!raw) return {};
  const cleaned = decodeXmlEntities(raw);
  if (/^\d+$/.test(cleaned)) {
    const sec = Number.parseInt(cleaned, 10);
    return sec > 0 ? { text: formatSecToDuration(sec), sec } : {};
  }
  const parts = cleaned.split(":").map((p) => Number.parseInt(p, 10));
  if (parts.every((n) => Number.isFinite(n) && n >= 0)) {
    let sec = 0;
    if (parts.length === 3) sec = parts[0] * 3600 + parts[1] * 60 + parts[2];
    else if (parts.length === 2) sec = parts[0] * 60 + parts[1];
    else if (parts.length === 1) sec = parts[0];
    return sec > 0 ? { text: formatSecToDuration(sec), sec } : {};
  }
  return {};
}

function upgradeArtworkUrl(url?: string): string {
  if (!url) return "";
  return url
    .replace(/\/(\d+)x\d+bb\.(jpg|png|webp)/i, "/600x600bb.$2")
    .replace(/^http:\/\//i, "https://");
}

function extractTag(block: string, names: string[]): string {
  for (const name of names) {
    const escaped = name.replace(":", "\\:");
    const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "i");
    const m = re.exec(block);
    if (m?.[1]) return m[1];
  }
  return "";
}

function extractAttr(block: string, tagName: string, attrName: string): string {
  const escapedTag = tagName.replace(":", "\\:");
  const tagRe = new RegExp(`<${escapedTag}\\s+([^>]+)>`, "ig");
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = tagRe.exec(block)) !== null) {
    const attrs = tagMatch[1];
    const attrRe = new RegExp(`${attrName}\\s*=\\s*["']([^"']+)["']`, "i");
    const am = attrRe.exec(attrs);
    if (am?.[1]) return am[1];
  }
  return "";
}

export async function getTopPodcasts(genreId = "", country = "in"): Promise<PodcastShow[]> {
  const genreSegment = /^\d+$/.test(genreId) ? `/genre=${genreId}` : "";
  const chartUrl = `https://itunes.apple.com/${country}/rss/toppodcasts/limit=24${genreSegment}/json`;
  const res = await fetch(chartUrl, {
    headers: { "User-Agent": PODCAST_UA },
    signal: AbortSignal.timeout(8_000),
    next: { revalidate: 1800 },
  });
  if (!res.ok) throw new Error(`Podcast chart HTTP ${res.status}`);
  const data = (await res.json()) as {
    feed?: {
      entry?: Array<{
        id?: { attributes?: { "im:id"?: string } };
        "im:name"?: { label?: string };
        "im:artist"?: { label?: string };
        "im:image"?: Array<{ label?: string }>;
        category?: { attributes?: { label?: string } };
        summary?: { label?: string };
      }>;
    };
  };

  const entries = data.feed?.entry ?? [];
  return entries
    .map((entry): PodcastShow | null => {
      const itunesId = entry.id?.attributes?.["im:id"];
      const title = entry["im:name"]?.label?.trim();
      if (!itunesId || !title) return null;
      const imgs = entry["im:image"] ?? [];
      const rawImg = imgs[imgs.length - 1]?.label || imgs[0]?.label || "";
      return {
        id: `itunes_${itunesId}`,
        itunesId,
        title,
        author: entry["im:artist"]?.label?.trim() || "Podcast Host",
        artworkUrl: upgradeArtworkUrl(rawImg),
        genre: entry.category?.attributes?.label || "Podcast",
        description: entry.summary?.label?.trim(),
      };
    })
    .filter((s): s is PodcastShow => Boolean(s));
}

export async function searchPodcastsAndEpisodes(
  query: string,
  country = "IN",
): Promise<{ shows: PodcastShow[]; episodes: PodcastEpisode[]; searchItems: SearchResultItem[] }> {
  const clean = query.trim();
  if (!clean) return { shows: [], episodes: [], searchItems: [] };

  const [showRes, epRes] = await Promise.allSettled([
    fetch(
      `https://itunes.apple.com/search?media=podcast&entity=podcast&country=${country}&limit=16&term=${encodeURIComponent(clean)}`,
      { headers: { "User-Agent": PODCAST_UA }, signal: AbortSignal.timeout(7_000) },
    ).then((r) => (r.ok ? r.json() : { results: [] })),
    fetch(
      `https://itunes.apple.com/search?media=podcast&entity=podcastEpisode&country=${country}&limit=18&term=${encodeURIComponent(clean)}`,
      { headers: { "User-Agent": PODCAST_UA }, signal: AbortSignal.timeout(7_000) },
    ).then((r) => (r.ok ? r.json() : { results: [] })),
  ]);

  const rawShows =
    showRes.status === "fulfilled" && Array.isArray(showRes.value?.results)
      ? (showRes.value.results as Array<Record<string, unknown>>)
      : [];
  const rawEpisodes =
    epRes.status === "fulfilled" && Array.isArray(epRes.value?.results)
      ? (epRes.value.results as Array<Record<string, unknown>>)
      : [];

  const shows: PodcastShow[] = rawShows
    .map((r): PodcastShow | null => {
      const colId = r.collectionId ? String(r.collectionId) : "";
      const title = String(r.collectionName || r.trackName || "").trim();
      const feedUrl = typeof r.feedUrl === "string" ? r.feedUrl : undefined;
      if (!title || (!colId && !feedUrl)) return null;
      return {
        id: colId ? `itunes_${colId}` : stableId("podshow", feedUrl || title),
        ...(colId ? { itunesId: colId } : {}),
        title,
        author: String(r.artistName || "Podcast Host"),
        artworkUrl: upgradeArtworkUrl(
          String(r.artworkUrl600 || r.artworkUrl100 || ""),
        ),
        ...(feedUrl ? { feedUrl } : {}),
        genre: String(r.primaryGenreName || "Podcast"),
        episodeCount: Number(r.trackCount || 0) || undefined,
      };
    })
    .filter((s): s is PodcastShow => Boolean(s));

  const episodes: PodcastEpisode[] = rawEpisodes
    .map((r): PodcastEpisode | null => {
      const streamUrl = typeof r.episodeUrl === "string" ? r.episodeUrl.trim() : "";
      const title = String(r.trackName || "").trim();
      if (!title || !streamUrl || !isSafePublicPodcastUrl(streamUrl)) return null;
      const durMs = Number(r.trackTimeMillis || 0);
      const durSec = durMs > 0 ? Math.round(durMs / 1000) : undefined;
      const colId = r.collectionId ? String(r.collectionId) : "";
      const epId = r.trackId ? `podep_${r.trackId}` : stableId("pod", streamUrl);
      return {
        id: epId,
        title,
        showTitle: String(r.collectionName || "Podcast"),
        showId: colId ? `itunes_${colId}` : stableId("podshow", String(r.collectionName || title)),
        artworkUrl: upgradeArtworkUrl(
          String(r.artworkUrl600 || r.artworkUrl160 || r.artworkUrl100 || ""),
        ),
        streamUrl,
        ...(durSec ? { durationSec: durSec, durationText: formatSecToDuration(durSec) } : {}),
        publishedAt: typeof r.releaseDate === "string" ? r.releaseDate.slice(0, 10) : undefined,
        description:
          typeof r.description === "string"
            ? r.description.slice(0, 900)
            : typeof r.shortDescription === "string"
              ? r.shortDescription.slice(0, 900)
              : undefined,
      };
    })
    .filter((ep): ep is PodcastEpisode => Boolean(ep));

  const searchItems: SearchResultItem[] = episodes.map((ep) => ({
    videoId: ep.id,
    title: ep.title,
    artist: `${ep.showTitle}${ep.publishedAt ? ` · ${ep.publishedAt}` : ""}`,
    thumbnailUrl: ep.artworkUrl,
    kind: "podcast",
    streamUrl: ep.streamUrl,
    showId: ep.showId,
    showName: ep.showTitle,
    durationText: ep.durationText,
    description: ep.description,
    publishedAt: ep.publishedAt,
  }));

  return { shows, episodes, searchItems };
}

export async function getPodcastShowDetail(opts: {
  itunesId?: string;
  feedUrl?: string;
}): Promise<{ show: PodcastShow; episodes: PodcastEpisode[] }> {
  let feedUrl = (opts.feedUrl || "").trim();
  let showMeta: Partial<PodcastShow> = {};

  if (opts.itunesId && /^\d+$/.test(opts.itunesId)) {
    const lookupRes = await fetch(
      `https://itunes.apple.com/lookup?id=${encodeURIComponent(opts.itunesId)}`,
      { headers: { "User-Agent": PODCAST_UA }, signal: AbortSignal.timeout(7_000) },
    );
    if (lookupRes.ok) {
      const lJson = (await lookupRes.json()) as { results?: Array<Record<string, unknown>> };
      const r = lJson.results?.[0];
      if (r) {
        if (!feedUrl && typeof r.feedUrl === "string") feedUrl = r.feedUrl;
        showMeta = {
          id: `itunes_${opts.itunesId}`,
          itunesId: opts.itunesId,
          title: String(r.collectionName || "Podcast"),
          author: String(r.artistName || "Host"),
          artworkUrl: upgradeArtworkUrl(String(r.artworkUrl600 || r.artworkUrl100 || "")),
          genre: String(r.primaryGenreName || "Podcast"),
          episodeCount: Number(r.trackCount || 0) || undefined,
          feedUrl,
        };
      }
    }
  }

  if (!feedUrl || !isSafePublicPodcastUrl(feedUrl)) {
    throw new Error("Could not resolve a safe RSS feed URL for this podcast");
  }

  const rssRes = await fetchSafePublicUrl(feedUrl, {
    headers: { "User-Agent": PODCAST_UA, Accept: "application/rss+xml, application/xml, text/xml" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!rssRes.ok) {
    throw new Error(`Podcast feed returned HTTP ${rssRes.status}`);
  }
  const xml = await rssRes.text();

  const channelHeader = xml.split(/<item[\s>]/i)[0] || xml;
  const channelTitle = decodeXmlEntities(extractTag(channelHeader, ["title"])) || showMeta.title || "Podcast";
  const channelAuthor =
    decodeXmlEntities(extractTag(channelHeader, ["itunes:author", "author", "managingEditor"])) ||
    showMeta.author ||
    "Host";
  const channelDesc = decodeXmlEntities(
    extractTag(channelHeader, ["itunes:summary", "description"]),
  ).slice(0, 600);
  const channelArt =
    upgradeArtworkUrl(
      extractAttr(channelHeader, "itunes:image", "href") ||
        decodeXmlEntities(extractTag(extractTag(channelHeader, ["image"]), ["url"])),
    ) ||
    showMeta.artworkUrl ||
    "";

  const show: PodcastShow = {
    id: showMeta.id || stableId("podshow", feedUrl),
    ...(showMeta.itunesId ? { itunesId: showMeta.itunesId } : {}),
    title: channelTitle,
    author: channelAuthor,
    artworkUrl: channelArt,
    feedUrl,
    genre: showMeta.genre || "Podcast",
    description: channelDesc || showMeta.description,
    episodeCount: showMeta.episodeCount,
  };

  const episodes: PodcastEpisode[] = [];
  const itemRe = /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi;
  let m: RegExpExecArray | null;
  while ((m = itemRe.exec(xml)) !== null && episodes.length < 60) {
    const block = m[1];
    const encUrl =
      extractAttr(block, "enclosure", "url") ||
      extractAttr(block, "media:content", "url");
    if (!encUrl || !isSafePublicPodcastUrl(encUrl)) continue;

    const title = decodeXmlEntities(extractTag(block, ["title"])) || "Untitled Episode";
    const dur = parseDurationText(extractTag(block, ["itunes:duration", "duration"]));
    const pubRaw = decodeXmlEntities(extractTag(block, ["pubDate", "published"]));
    const pubParsed = pubRaw ? new Date(pubRaw) : null;
    const publishedAt =
      pubParsed && !Number.isNaN(pubParsed.getTime())
        ? pubParsed.toISOString().slice(0, 10)
        : undefined;
    const desc = decodeXmlEntities(
      extractTag(block, ["itunes:summary", "description", "content:encoded"]),
    ).slice(0, 1200);
    const epArt =
      upgradeArtworkUrl(extractAttr(block, "itunes:image", "href")) || channelArt;

    episodes.push({
      id: stableId("pod", encUrl),
      title,
      showTitle: show.title,
      showId: show.id,
      artworkUrl: epArt,
      streamUrl: encUrl,
      ...(dur.text ? { durationText: dur.text } : {}),
      ...(dur.sec ? { durationSec: dur.sec } : {}),
      ...(publishedAt ? { publishedAt } : {}),
      ...(desc ? { description: desc } : {}),
    });
  }

  return {
    show: { ...show, episodeCount: show.episodeCount || episodes.length },
    episodes,
  };
}
