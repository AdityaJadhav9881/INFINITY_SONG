"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { User } from "firebase/auth";
import { createWebAudioGraph, type WebAudioGraph } from "@/lib/audioEffects";
import {
  DEFAULT_PREFERENCES,
  dbStore,
  loadInitialLibrarySnapshot,
} from "@/lib/indexedDbStore";
import {
  getCloudIdToken,
  getFirebaseProjectIdClient,
  isFirebaseConfigured,
  observeCloudAuth,
  pushCloudLibrarySnapshot,
  resetCloudPassword,
  signInCloudEmail,
  signInCloudGoogle,
  signOutCloud,
  signUpCloudEmail,
  subscribeCloudLibrary,
} from "@/lib/firebaseSync";
import type {
  AppNotification,
  AudioQuality,
  DownloadJob,
  EngineDiagnostics,
  ListeningEvent,
  OfflineTrackMeta,
  PlaybackStatus,
  Playlist,
  PodcastEpisode,
  PodcastShow,
  RepeatMode,
  SearchResultItem,
  SubscribedPodcast,
  Track,
  UserPreferences,
  WebControlState,
} from "@/lib/types";

const DEVICE_ID_KEY = "infinity_stream_device_id_v1";
const PODCAST_SUBS_KEY = "infinity_subscribed_podcasts_v1";
const CLIENT_WEB_APP_VERSION = "2.0.0";

const DEFAULT_CLIENT_WEB_CONTROL: WebControlState = {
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

function getOrCreateWebDeviceId(): string {
  if (typeof window === "undefined") return "web_ssr";
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `web_${crypto.randomUUID()}`
        : `web_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(DEVICE_ID_KEY, generated);
    return generated;
  } catch {
    return "web_ephemeral";
  }
}

function getBrowserOsLabel(): string {
  if (typeof navigator === "undefined") return "Web Browser";
  const ua = navigator.userAgent || "";
  if (/Android/i.test(ua)) return "Android Web";
  if (/iPhone|iPad|iPod/i.test(ua)) return "iOS Safari Web";
  if (/Windows/i.test(ua)) return "Windows Web";
  if (/Mac OS X/i.test(ua)) return "macOS Web";
  if (/Linux/i.test(ua)) return "Linux Web";
  return "Web Browser";
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface YtPlayerLike {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (sec: number, allowSeekAhead?: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  loadVideoById: (id: string, startSeconds?: number) => void;
  stopVideo: () => void;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: string | HTMLElement,
        opts: {
          height?: string;
          width?: string;
          videoId?: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (e: { target: YtPlayerLike }) => void;
            onStateChange?: (e: { data: number; target: YtPlayerLike }) => void;
            onError?: (e: { data: number }) => void;
          };
        },
      ) => YtPlayerLike;
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

function parseDurationSec(durationText?: string, durationMs?: number): number | undefined {
  if (durationText) {
    const parts = durationText
      .trim()
      .split(":")
      .map((n) => Number.parseInt(n, 10));
    if (parts.every((n) => Number.isFinite(n) && n >= 0)) {
      if (parts.length === 2) return parts[0] * 60 + parts[1];
      if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    }
  }
  if (durationMs && Number.isFinite(durationMs) && durationMs > 1000) {
    return Math.round(durationMs / 1000);
  }
  return undefined;
}

function buildStreamUrl(track: Track, quality: AudioQuality): string {
  if (track.streamUrl) {
    return `/api/podcasts/stream?src=${encodeURIComponent(track.streamUrl)}`;
  }
  const qs = new URLSearchParams({ quality });
  if (track.title) qs.set("title", track.title);
  if (track.artist) qs.set("artist", track.artist);
  const durSec = parseDurationSec(track.durationText, track.lastPlayedDurationMs);
  if (durSec && durSec > 0) qs.set("duration", String(durSec));
  return `/api/stream/${encodeURIComponent(track.songId)}?${qs.toString()}`;
}

function episodeToTrack(ep: PodcastEpisode, feedUrl?: string): Track {
  return {
    songId: ep.id,
    title: ep.title,
    artist: ep.showTitle,
    artworkUrl: ep.artworkUrl,
    ...(ep.durationText ? { durationText: ep.durationText } : {}),
    mediaKind: "podcast",
    streamUrl: ep.streamUrl,
    showName: ep.showTitle,
    showId: ep.showId,
    ...(feedUrl ? { feedUrl } : {}),
    ...(ep.description ? { description: ep.description } : {}),
    ...(ep.publishedAt ? { publishedAt: ep.publishedAt } : {}),
    playCount: 0,
    lastPlayedAt: 0,
    addedAt: Date.now(),
    lastPlayedPositionMs: 0,
    lastPlayedDurationMs: ep.durationSec ? ep.durationSec * 1000 : 0,
  };
}

interface MusicContextValue {
  hydrated: boolean;
  authReady: boolean;
  tracks: Track[];
  favoriteIds: Set<string>;
  playlists: Playlist[];
  events: ListeningEvent[];
  searchHistory: string[];
  offlineTracks: OfflineTrackMeta[];
  downloadJobs: Record<string, DownloadJob>;
  preferences: UserPreferences;
  notifications: AppNotification[];
  cloudUser: User | null;
  firebaseConfigured: boolean;
  isOnline: boolean;

  // Infinity Master Web Control
  webDeviceId: string;
  webControl: WebControlState;
  masterDisabled: boolean;
  masterConnected: boolean;
  effectiveAudioQuality: AudioQuality;
  isFeatureEnabled: (key: string) => boolean;
  refreshMasterState: () => Promise<void>;
  trackMasterEvent: (eventType: string, payload?: Record<string, unknown>) => void;

  // Player state
  queue: Track[];
  currentIndex: number;
  currentTrack: Track | null;
  isPlaying: boolean;
  playbackStatus: PlaybackStatus;
  playbackError: string | null;
  positionMs: number;
  durationMs: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  sleepRemainingSec: number | null;
  visualizerBars: number[];

  // Engine & PWA
  diagnostics: EngineDiagnostics | null;
  selfHealing: boolean;
  canInstallPwa: boolean;
  installPwa: () => Promise<void>;

  // Podcasts
  subscribedPodcasts: SubscribedPodcast[];
  toggleSubscribePodcast: (show: PodcastShow) => void;
  isPodcastSubscribed: (showId: string) => boolean;
  setPodcastSpeed: (rate: number) => void;
  playPodcastEpisode: (
    episode: PodcastEpisode,
    showEpisodes?: PodcastEpisode[],
    feedUrl?: string,
    opts?: { fromStart?: boolean },
  ) => Promise<void>;

  // Actions
  playTrack: (input: Track | SearchResultItem, opts?: { autoFillUpNext?: boolean }) => Promise<void>;
  playQueue: (items: Array<Track | SearchResultItem>, startIndex?: number) => Promise<void>;
  playNextInQueue: (item: Track | SearchResultItem) => void;
  enqueueTrack: (item: Track | SearchResultItem) => void;
  togglePlayPause: () => Promise<void>;
  skipNext: () => Promise<void>;
  skipPrevious: () => Promise<void>;
  seekTo: (ms: number) => void;
  seekBy: (deltaMs: number) => void;
  jumpToQueueIndex: (index: number) => Promise<void>;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  toggleFavorite: (item: Track | SearchResultItem) => Promise<void>;
  createPlaylist: (name: string, initialTrack?: Track | SearchResultItem) => Promise<Playlist>;
  renamePlaylist: (playlistId: string, name: string) => Promise<void>;
  duplicatePlaylist: (playlistId: string) => Promise<void>;
  deletePlaylist: (playlistId: string) => Promise<void>;
  addTrackToPlaylist: (playlistId: string, item: Track | SearchResultItem) => Promise<void>;
  removeTrackFromPlaylist: (playlistId: string, songId: string) => Promise<void>;
  downloadTrackOffline: (item: Track | SearchResultItem) => Promise<void>;
  deleteOfflineTrack: (songId: string) => Promise<void>;
  addSearchHistory: (query: string) => void;
  deleteSearchHistoryItem: (query: string) => void;
  clearSearchHistory: () => void;
  updatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  startSleepTimer: (minutes: number) => void;
  cancelSleepTimer: () => void;
  clearNotifications: () => void;
  pushNotification: (title: string, message: string, type?: AppNotification["type"]) => void;
  refreshDiagnostics: () => Promise<void>;
  triggerSelfHeal: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName?: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  signOutGoogle: () => Promise<void>;
  exportBackup: () => Promise<string>;
  importBackup: (json: string) => Promise<void>;
}

const MusicContext = createContext<MusicContextValue | null>(null);

export function useMusic(): MusicContextValue {
  const ctx = useContext(MusicContext);
  if (!ctx) throw new Error("useMusic must be used within MusicProvider");
  return ctx;
}

function toTrack(input: Track | SearchResultItem, existing?: Track): Track {
  if ("playCount" in input) return input;
  const now = Date.now();
  return {
    songId: input.videoId,
    title: input.title,
    artist: input.artist,
    artworkUrl: input.thumbnailUrl,
    ...(input.artistBrowseId ? { browseArtistId: input.artistBrowseId } : {}),
    ...(input.albumBrowseId ? { browseAlbumId: input.albumBrowseId } : {}),
    ...(input.durationText ? { durationText: input.durationText } : {}),
    ...(input.kind === "podcast" ? { mediaKind: "podcast" as const } : existing?.mediaKind ? { mediaKind: existing.mediaKind } : {}),
    ...(input.streamUrl ? { streamUrl: input.streamUrl } : existing?.streamUrl ? { streamUrl: existing.streamUrl } : {}),
    ...(input.showName ? { showName: input.showName } : existing?.showName ? { showName: existing.showName } : {}),
    ...(input.showId ? { showId: input.showId } : existing?.showId ? { showId: existing.showId } : {}),
    ...(input.feedUrl ? { feedUrl: input.feedUrl } : existing?.feedUrl ? { feedUrl: existing.feedUrl } : {}),
    ...(input.description ? { description: input.description } : existing?.description ? { description: existing.description } : {}),
    ...(input.publishedAt ? { publishedAt: input.publishedAt } : existing?.publishedAt ? { publishedAt: existing.publishedAt } : {}),
    playCount: existing?.playCount ?? 0,
    lastPlayedAt: existing?.lastPlayedAt ?? 0,
    addedAt: existing?.addedAt ?? now,
    lastPlayedPositionMs: existing?.lastPlayedPositionMs ?? 0,
    lastPlayedDurationMs: existing?.lastPlayedDurationMs ?? 0,
  };
}

export function MusicProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [events, setEvents] = useState<ListeningEvent[]>([]);
  const [searchHistory, setSearchHistory] = useState<string[]>([]);
  const [offlineTracks, setOfflineTracks] = useState<OfflineTrackMeta[]>([]);
  const [downloadJobs, setDownloadJobs] = useState<Record<string, DownloadJob>>({});
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [subscribedPodcasts, setSubscribedPodcasts] = useState<SubscribedPodcast[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [firebaseConfigured, setFirebaseConfigured] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [webDeviceId, setWebDeviceId] = useState("");
  const [webControl, setWebControl] = useState<WebControlState>(DEFAULT_CLIENT_WEB_CONTROL);
  const [masterDisabled, setMasterDisabled] = useState(false);
  const [masterConnected, setMasterConnected] = useState(false);

  const [queue, setQueue] = useState<Track[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackStatus, setPlaybackStatus] = useState<PlaybackStatus>("IDLE");
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [positionMs, setPositionMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>("OFF");
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [visualizerBars, setVisualizerBars] = useState<number[]>(() => Array(24).fill(0.08));

  const [diagnostics, setDiagnostics] = useState<EngineDiagnostics | null>(null);
  const [selfHealing, setSelfHealing] = useState(false);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const graphRef = useRef<WebAudioGraph | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YtPlayerLike | null>(null);
  const usingYtBridgeRef = useRef(false);
  const ytPollTimerRef = useRef<number | null>(null);
  const consecutiveErrorRef = useRef(0);
  const queueRef = useRef<Track[]>([]);
  const indexRef = useRef<number>(-1);
  const tracksRef = useRef<Track[]>([]);
  const playlistsRef = useRef<Playlist[]>([]);
  const favoriteIdsRef = useRef<Set<string>>(new Set());
  const eventsRef = useRef<ListeningEvent[]>([]);
  const prefsRef = useRef<UserPreferences>(preferences);
  const shuffleRef = useRef(shuffle);
  const repeatRef = useRef(repeatMode);
  const cloudUserRef = useRef<User | null>(null);
  const webDeviceIdRef = useRef<string>("");
  const sessionStartedAtRef = useRef<number>(0);
  const webControlRef = useRef<WebControlState>(DEFAULT_CLIENT_WEB_CONTROL);

  useEffect(() => {
    sessionStartedAtRef.current = Date.now();
  }, []);
  const positionRef = useRef(0);
  const durationRef = useRef(0);
  const lastRecordedSongRef = useRef<string | null>(null);
  const retryAttemptRef = useRef<Record<string, number>>({});
  const pendingResumeMsRef = useRef<number>(0);

  useEffect(() => {
    queueRef.current = queue;
    indexRef.current = currentIndex;
  }, [queue, currentIndex]);

  useEffect(() => {
    tracksRef.current = tracks;
  }, [tracks]);

  useEffect(() => {
    playlistsRef.current = playlists;
  }, [playlists]);

  useEffect(() => {
    favoriteIdsRef.current = favoriteIds;
  }, [favoriteIds]);

  useEffect(() => {
    eventsRef.current = events;
  }, [events]);

  useEffect(() => {
    prefsRef.current = preferences;
    const needsEq =
      preferences.equalizerPreset !== "NORMAL" || preferences.volumeNormalization;
    if (needsEq && audioRef.current && !graphRef.current) {
      try {
        graphRef.current = createWebAudioGraph(audioRef.current);
      } catch {
        // Fallback cleanly to native <audio> if WebAudio is blocked
      }
    }
    if (graphRef.current) {
      graphRef.current.applyEq(preferences.equalizerPreset, preferences.customEqGains);
      graphRef.current.applyVolumeNorm(preferences.volumeNormalization);
    }
    if (typeof document === "undefined") return;
    const applyTheme = () => {
      const wantsLight =
        preferences.themeMode === "light" ||
        (preferences.themeMode === "system" &&
          window.matchMedia?.("(prefers-color-scheme: light)").matches);
      document.documentElement.setAttribute("data-theme", wantsLight ? "light" : "dark");
    };
    applyTheme();
    if (preferences.themeMode !== "system" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    mq.addEventListener?.("change", applyTheme);
    return () => mq.removeEventListener?.("change", applyTheme);
  }, [preferences]);

  useEffect(() => {
    shuffleRef.current = shuffle;
    repeatRef.current = repeatMode;
  }, [shuffle, repeatMode]);

  useEffect(() => {
    webControlRef.current = webControl;
  }, [webControl]);

  const effectiveAudioQuality: AudioQuality = webControl.forceAudioQuality
    ? webControl.audioQuality
    : preferences.audioQuality;

  const isFeatureEnabled = useCallback(
    (key: string) => {
      const normalized = key.trim().toLowerCase();
      const match = webControl.featureFlags.find((f) => f.key === normalized);
      return match ? match.enabled : true;
    },
    [webControl.featureFlags],
  );

  const trackMasterEvent = useCallback(
    (eventType: string, payload?: Record<string, unknown>) => {
      if (typeof window === "undefined" || !webControlRef.current.analyticsEnabled) return;
      const deviceId = webDeviceIdRef.current || getOrCreateWebDeviceId();
      void fetch("/api/master/telemetry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceId,
          eventType,
          appVersion: CLIENT_WEB_APP_VERSION,
          payload: {
            ...(payload ?? {}),
            ...(cloudUserRef.current?.uid ? { uid: cloudUserRef.current.uid } : {}),
          },
        }),
      }).catch(() => {});
    },
    [],
  );

  const pushNotification = useCallback(
    (title: string, message: string, type: AppNotification["type"] = "INFO") => {
      setNotifications((prev) =>
        [{ id: `n_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, title, message, type, timestamp: Date.now() }, ...prev].slice(0, 25),
      );
    },
    [],
  );

  const syncToCloud = useCallback(
    (override?: {
      tracks?: Track[];
      favoriteIds?: Set<string>;
      playlists?: Playlist[];
      events?: ListeningEvent[];
      preferences?: UserPreferences;
    }) => {
      const u = cloudUserRef.current;
      if (!u) return;
      void pushCloudLibrarySnapshot(u.uid, {
        tracks: override?.tracks ?? tracksRef.current,
        favoriteIds: Array.from(override?.favoriteIds ?? favoriteIdsRef.current),
        playlists: override?.playlists ?? playlistsRef.current,
        events: override?.events ?? eventsRef.current,
        preferences: override?.preferences ?? prefsRef.current,
      }).catch(() => {});
    },
    [],
  );

  const refreshMasterState = useCallback(async () => {
    if (typeof window === "undefined") return;
    const deviceId = webDeviceIdRef.current || getOrCreateWebDeviceId();
    webDeviceIdRef.current = deviceId;
    const user = cloudUserRef.current;
    try {
      const idToken = user ? await getCloudIdToken() : null;
      const res = await fetch("/api/master/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceId,
          osVersion: getBrowserOsLabel(),
          appVersion: CLIENT_WEB_APP_VERSION,
          fullName: user?.displayName || prefsRef.current.userName || undefined,
          howDidYouHear: prefsRef.current.howDidYouHear || undefined,
          uid: user?.uid || undefined,
          email: user?.email || undefined,
          photoURL: user?.photoURL || undefined,
          authProvider: user?.providerData?.[0]?.providerId || undefined,
          idToken: idToken || undefined,
          projectIdHint: getFirebaseProjectIdClient() || undefined,
        }),
      });
      const d = (await res.json().catch(() => ({}))) as {
        disabled?: boolean;
        forceLogoutAt?: number;
        masterConnected?: boolean;
        control?: WebControlState;
      };
      if (d.control) {
        setWebControl(d.control);
        webControlRef.current = d.control;
      }
      setMasterConnected(Boolean(d.masterConnected));
      const blocked = res.status === 403 || Boolean(d.disabled);
      setMasterDisabled(blocked);

      // Force remote logout if admin clicked Sign Out after user's session started
      if (
        !blocked &&
        user &&
        typeof d.forceLogoutAt === "number" &&
        d.forceLogoutAt > sessionStartedAtRef.current
      ) {
        sessionStartedAtRef.current = Date.now();
        audioRef.current?.pause();
        setIsPlaying(false);
        setPlaybackStatus("IDLE");
        await signOutCloud().catch(() => {});
        pushNotification(
          "Signed Out by Admin",
          "Your web session was ended by Infinity Master.",
          "INFO",
        );
      }
    } catch {
      // Fall back to /api/master/control on transient session errors
      fetch("/api/master/control")
        .then((r) => r.json())
        .then((d: { control?: WebControlState; masterConnected?: boolean }) => {
          if (d.control) setWebControl(d.control);
          setMasterConnected(Boolean(d.masterConnected));
        })
        .catch(() => {});
    }
  }, [pushNotification]);

  // Hydrate from IndexedDB + inspect Engine Diagnostics + Service Worker + PWA prompt
  useEffect(() => {
    if (typeof window !== "undefined") {
      const devId = getOrCreateWebDeviceId();
      webDeviceIdRef.current = devId;
      void Promise.resolve().then(() => {
        setWebDeviceId(devId);
        setFirebaseConfigured(isFirebaseConfigured());
        setIsOnline(typeof navigator.onLine === "boolean" ? navigator.onLine : true);
        try {
          const rawSubs = window.localStorage.getItem(PODCAST_SUBS_KEY);
          if (rawSubs) {
            const parsed = JSON.parse(rawSubs) as SubscribedPodcast[];
            if (Array.isArray(parsed)) setSubscribedPodcasts(parsed);
          }
        } catch {
          // Ignore malformed podcast cache
        }
      });
      const onOn = () => setIsOnline(true);
      const onOff = () => setIsOnline(false);
      window.addEventListener("online", onOn);
      window.addEventListener("offline", onOff);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("/sw.js").catch(() => {});
      }
      const onPrompt = (e: Event) => {
        e.preventDefault();
        setInstallEvent(e as BeforeInstallPromptEvent);
      };
      window.addEventListener("beforeinstallprompt", onPrompt);

      // Global browser crash catcher -> forwards runtime crashes to Infinity Master
      const reportCrash = (msg: string, stack?: string, crashType = "web_runtime") => {
        if (!webControlRef.current.analyticsEnabled) return;
        void fetch("/api/master/crash", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            deviceId: devId,
            version: CLIENT_WEB_APP_VERSION,
            osVersion: getBrowserOsLabel(),
            errorMessage: msg.slice(0, 500),
            stackTrace: (stack || "").slice(0, 4000),
            crashType,
          }),
        }).catch(() => {});
      };
      const onWinErr = (ev: ErrorEvent) => {
        if (ev.message) reportCrash(ev.message, ev.error?.stack, "window_error");
      };
      const onRejection = (ev: PromiseRejectionEvent) => {
        const msg =
          ev.reason instanceof Error ? ev.reason.message : String(ev.reason || "Unhandled rejection");
        const stack = ev.reason instanceof Error ? ev.reason.stack : "";
        if (msg && !/AbortError|play\(\) request was interrupted/i.test(msg)) {
          reportCrash(msg, stack, "unhandled_rejection");
        }
      };
      window.addEventListener("error", onWinErr);
      window.addEventListener("unhandledrejection", onRejection);

      void refreshMasterState();
      trackMasterEvent("app_launch", { path: window.location.pathname });
      const masterPoll = window.setInterval(() => {
        void refreshMasterState();
      }, 45_000);
      const onFocusRefresh = () => void refreshMasterState();
      window.addEventListener("focus", onFocusRefresh);

      void loadInitialLibrarySnapshot()
        .then((snap) => {
          tracksRef.current = snap.tracks;
          setTracks(snap.tracks);
          const favSet = new Set(snap.favoriteIds);
          favoriteIdsRef.current = favSet;
          setFavoriteIds(favSet);
          playlistsRef.current = snap.playlists;
          setPlaylists(snap.playlists);
          eventsRef.current = snap.events;
          setEvents(snap.events);
          setSearchHistory(snap.searchHistory);
          setOfflineTracks(snap.offlineMeta);
          setPreferences(snap.preferences);
          if (snap.queueState && snap.queueState.items.length > 0) {
            setQueue(snap.queueState.items);
            setCurrentIndex(
              Math.min(snap.queueState.currentIndex, snap.queueState.items.length - 1),
            );
            setShuffle(snap.queueState.shuffle);
            setRepeatMode(snap.queueState.repeatMode);
            setPositionMs(snap.queueState.positionMs || 0);
          }
        })
        .catch(() => {})
        .finally(() => setHydrated(true));

      fetch("/api/engine/self-heal")
        .then((r) => r.json())
        .then((d: { diagnostics?: EngineDiagnostics }) => {
          if (d.diagnostics) setDiagnostics(d.diagnostics);
        })
        .catch(() => {});

      return () => {
        window.removeEventListener("online", onOn);
        window.removeEventListener("offline", onOff);
        window.removeEventListener("beforeinstallprompt", onPrompt);
        window.removeEventListener("error", onWinErr);
        window.removeEventListener("unhandledrejection", onRejection);
        window.removeEventListener("focus", onFocusRefresh);
        window.clearInterval(masterPoll);
      };
    }
    void Promise.resolve().then(() => setHydrated(true));
  }, [refreshMasterState, trackMasterEvent]);

  // Firebase Auth & Real-time Firestore Library Sync
  useEffect(() => {
    let unsubCloud: () => void = () => {};
    const unsubAuth = observeCloudAuth((user) => {
      cloudUserRef.current = user;
      setCloudUser(user);
      setAuthReady(true);
      unsubCloud();
      if (user) {
        sessionStartedAtRef.current = Date.now();
        if (user.displayName && !prefsRef.current.userName) {
          const nextPrefs = { ...prefsRef.current, userName: user.displayName };
          prefsRef.current = nextPrefs;
          setPreferences(nextPrefs);
          void dbStore.savePreferences(nextPrefs);
        }
        void refreshMasterState();
        trackMasterEvent("user_login", {
          provider: user.providerData?.[0]?.providerId || "firebase",
          email: user.email || "",
        });
        unsubCloud = subscribeCloudLibrary(user.uid, (snap) => {
          if (Array.isArray(snap.tracks) && snap.tracks.length > 0) {
            setTracks((prev) => {
              const map = new Map(prev.map((t) => [t.songId, t]));
              for (const t of snap.tracks!) {
                const cur = map.get(t.songId);
                if (!cur || t.lastPlayedAt >= cur.lastPlayedAt) map.set(t.songId, t);
              }
              const merged = Array.from(map.values());
              void Promise.all(merged.map((t) => dbStore.upsertTrack(t)));
              return merged;
            });
          }
          if (Array.isArray(snap.favoriteIds)) {
            const favSet = new Set(snap.favoriteIds);
            favoriteIdsRef.current = favSet;
            setFavoriteIds(favSet);
          }
          if (Array.isArray(snap.playlists)) {
            playlistsRef.current = snap.playlists;
            setPlaylists(snap.playlists);
            void Promise.all(snap.playlists.map((p) => dbStore.putPlaylist(p)));
          }
        });
      }
    });
    return () => {
      unsubCloud();
      unsubAuth();
    };
  }, [refreshMasterState, trackMasterEvent]);

  const recordListeningEvent = useCallback(
    (track: Track, eventType: ListeningEvent["eventType"], posMs: number, durMs: number) => {
      const ev: ListeningEvent = {
        id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        songId: track.songId,
        title: track.title,
        artist: track.artist,
        artworkUrl: track.artworkUrl,
        eventType,
        positionMs: Math.round(posMs),
        durationMs: Math.round(durMs),
        timestamp: Date.now(),
      };
      setEvents((prev) => [ev, ...prev].slice(0, 800));
      void dbStore.putEvent(ev);
    },
    [],
  );

  const persistQueueSnapshot = useCallback(
    (items: Track[], idx: number, shuf: boolean, rep: RepeatMode, pos: number) => {
      void dbStore.saveQueue({
        items,
        currentIndex: idx,
        shuffle: shuf,
        repeatMode: rep,
        positionMs: pos,
      });
    },
    [],
  );

  const ensureAudioGraph = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.preservesPitch = true;
    audio.playbackRate = 1;
    audio.volume = 1;

    const eqEnabled =
      webControlRef.current.featureFlags.find((f) => f.key === "equalizer")?.enabled !== false;
    const needsProcessing =
      eqEnabled &&
      (prefsRef.current.equalizerPreset !== "NORMAL" || prefsRef.current.volumeNormalization);

    if (needsProcessing && !graphRef.current) {
      try {
        const graph = createWebAudioGraph(audio);
        if (graph) {
          graph.applyEq(prefsRef.current.equalizerPreset, prefsRef.current.customEqGains);
          graph.applyVolumeNorm(prefsRef.current.volumeNormalization);
          graphRef.current = graph;
        }
      } catch {
        // Non-blocking: native HTML5 audio plays cleanly without WebAudio
      }
    }
    void graphRef.current?.resumeIfSuspended();
  }, []);

  const stopYtBridge = useCallback(() => {
    usingYtBridgeRef.current = false;
    if (ytPollTimerRef.current !== null) {
      window.clearInterval(ytPollTimerRef.current);
      ytPollTimerRef.current = null;
    }
    try {
      ytPlayerRef.current?.stopVideo();
    } catch {
      // Ignore
    }
  }, []);

  const loadAndPlayAtIndex = useCallback(
    async (items: Track[], index: number, resumePosMs = 0) => {
      const track = items[index];
      if (!track || !audioRef.current) return;

      stopYtBridge();
      const existingTrack = tracksRef.current.find((t) => t.songId === track.songId);
      let startMs = resumePosMs > 1000 ? resumePosMs : 0;
      if (
        startMs === 0 &&
        resumePosMs >= 0 &&
        track.mediaKind === "podcast" &&
        existingTrack &&
        existingTrack.lastPlayedPositionMs > 5_000
      ) {
        const knownDur = existingTrack.lastPlayedDurationMs || track.lastPlayedDurationMs;
        if (!knownDur || existingTrack.lastPlayedPositionMs < knownDur * 0.95) {
          startMs = existingTrack.lastPlayedPositionMs;
        }
      }
      setPlaybackError(null);
      setPlaybackStatus("EXTRACTING");
      setCurrentIndex(index);
      indexRef.current = index;
      lastRecordedSongRef.current = null;
      positionRef.current = startMs;
      durationRef.current = 0;
      setPositionMs(startMs);
      setDurationMs(0);
      pendingResumeMsRef.current = startMs;
      persistQueueSnapshot(items, index, shuffleRef.current, repeatRef.current, startMs);

      const audio = audioRef.current;
      ensureAudioGraph();

      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
        activeObjectUrlRef.current = null;
      }

      if (masterDisabled || webControlRef.current.maintenanceMode || !webControlRef.current.engineEnabled) {
        setPlaybackStatus("ERROR");
        setPlaybackError(
          masterDisabled
            ? "Account disabled by Infinity Master."
            : webControlRef.current.maintenanceMode
              ? webControlRef.current.maintenanceMessage
              : "Audio engine paused by Infinity Master.",
        );
        return;
      }

      try {
        const offlineBlob = await dbStore.getOfflineBlob(track.songId).catch(() => null);
        let srcUrl: string;
        if (offlineBlob) {
          srcUrl = URL.createObjectURL(offlineBlob);
          activeObjectUrlRef.current = srcUrl;
        } else {
          const activeQuality = webControlRef.current.forceAudioQuality
            ? webControlRef.current.audioQuality
            : prefsRef.current.audioQuality;
          srcUrl = buildStreamUrl(track, activeQuality);
        }

        setPlaybackStatus("PREPARING");
        audio.loop = repeatRef.current === "ONE";
        audio.preservesPitch = true;
        audio.playbackRate =
          track.mediaKind === "podcast"
            ? Math.min(2.5, Math.max(0.75, prefsRef.current.podcastSpeed ?? 1))
            : 1;
        audio.src = srcUrl;
        await audio.play();
        consecutiveErrorRef.current = 0;
        setIsPlaying(true);
        setPlaybackStatus("PLAYING");
        retryAttemptRef.current[track.songId] = 0;

        // Pre-warm next track stream so screen-off / Recents queue transition is instant
        const nextTrack = items[index + 1];
        if (nextTrack && typeof window !== "undefined") {
          const activeQuality = webControlRef.current.forceAudioQuality
            ? webControlRef.current.audioQuality
            : prefsRef.current.audioQuality;
          void fetch(buildStreamUrl(nextTrack, activeQuality), { method: "HEAD" }).catch(() => {});
        }

        // Upsert track + mark played once playback starts
        const now = Date.now();
        const existing = tracksRef.current.find((t) => t.songId === track.songId);
        const updatedTrack: Track = {
          ...track,
          playCount: (existing?.playCount ?? track.playCount) + 1,
          lastPlayedAt: now,
          addedAt: existing?.addedAt ?? track.addedAt ?? now,
        };
        setTracks((prev) => [updatedTrack, ...prev.filter((t) => t.songId !== track.songId)]);
        void dbStore.upsertTrack(updatedTrack);
        recordListeningEvent(updatedTrack, "START", resumePosMs, durationRef.current);
        trackMasterEvent("song_play", { trackId: track.songId, title: track.title });
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          // User switched tracks mid-load; the newer call owns state
          return;
        }
        // Let <audio onError> engage residential YouTube IFrame bridge if audio failed
      }
    },
    [
      ensureAudioGraph,
      masterDisabled,
      persistQueueSnapshot,
      recordListeningEvent,
      stopYtBridge,
      trackMasterEvent,
    ],
  );

  const fillUpNextFromTrack = useCallback(async (seedTrack: Track) => {
    try {
      setPlaybackStatus((prev) => (prev === "PLAYING" ? prev : "FILLING_QUEUE"));
      const res = await fetch(`/api/yt/up-next?videoId=${encodeURIComponent(seedTrack.songId)}`);
      const data = (await res.json()) as { tracks?: SearchResultItem[] };
      const incoming = (data.tracks ?? []).map((item) => toTrack(item));
      if (incoming.length === 0) return;

      setQueue((prev) => {
        const existingIds = new Set(prev.map((t) => t.songId));
        const fresh = incoming.filter((t) => !existingIds.has(t.songId));
        if (fresh.length === 0) return prev;
        const merged = [...prev, ...fresh];
        persistQueueSnapshot(merged, indexRef.current, shuffleRef.current, repeatRef.current, positionRef.current);
        return merged;
      });
    } catch {
      // Non-fatal radio fill failure
    }
  }, [persistQueueSnapshot]);

  const playTrack = useCallback(
    async (input: Track | SearchResultItem, opts?: { autoFillUpNext?: boolean }) => {
      const existing = tracksRef.current.find(
        (t) => t.songId === ("playCount" in input ? input.songId : input.videoId),
      );
      const track = toTrack(input, existing);
      const nextQueue = [track];
      setQueue(nextQueue);
      queueRef.current = nextQueue;
      await loadAndPlayAtIndex(nextQueue, 0, 0);
      if (track.mediaKind !== "podcast" && opts?.autoFillUpNext !== false) {
        void fillUpNextFromTrack(track);
      }
    },
    [fillUpNextFromTrack, loadAndPlayAtIndex],
  );

  const playPodcastEpisode = useCallback(
    async (
      episode: PodcastEpisode,
      showEpisodes?: PodcastEpisode[],
      feedUrl?: string,
      opts?: { fromStart?: boolean },
    ) => {
      const toSavedTrack = (ep: PodcastEpisode): Track => {
        const base = episodeToTrack(ep, feedUrl);
        const existing = tracksRef.current.find((t) => t.songId === base.songId);
        return existing ? { ...existing, ...base, playCount: existing.playCount, lastPlayedAt: existing.lastPlayedAt, lastPlayedPositionMs: existing.lastPlayedPositionMs, lastPlayedDurationMs: existing.lastPlayedDurationMs || base.lastPlayedDurationMs } : base;
      };

      let queueItems: Track[];
      let startIdx = 0;
      if (showEpisodes && showEpisodes.length > 0) {
        const clickedIdx = showEpisodes.findIndex((e) => e.id === episode.id);
        const sliced = clickedIdx >= 0 ? showEpisodes.slice(clickedIdx, clickedIdx + 12) : [episode];
        queueItems = sliced.map(toSavedTrack);
        startIdx = 0;
      } else {
        queueItems = [toSavedTrack(episode)];
      }
      setQueue(queueItems);
      queueRef.current = queueItems;
      await loadAndPlayAtIndex(queueItems, startIdx, opts?.fromStart ? -1 : 0);
    },
    [loadAndPlayAtIndex],
  );

  const playQueue = useCallback(
    async (items: Array<Track | SearchResultItem>, startIndex = 0) => {
      if (items.length === 0) return;
      const mapped = items.map((it) =>
        toTrack(it, tracksRef.current.find((t) => t.songId === ("playCount" in it ? it.songId : it.videoId))),
      );
      const safeIndex = Math.max(0, Math.min(startIndex, mapped.length - 1));
      setQueue(mapped);
      queueRef.current = mapped;
      await loadAndPlayAtIndex(mapped, safeIndex, 0);
    },
    [loadAndPlayAtIndex],
  );

  const playNextInQueue = useCallback(
    (item: Track | SearchResultItem) => {
      const track = toTrack(item);
      const prev = queueRef.current;
      let nextQueue: Track[];
      let nextIdx = indexRef.current;
      if (prev.length === 0) {
        nextQueue = [track];
        nextIdx = 0;
        setCurrentIndex(0);
        indexRef.current = 0;
      } else {
        const curSongId = prev[indexRef.current]?.songId;
        const filtered = prev.filter((t) => t.songId !== track.songId);
        const curPos = curSongId ? filtered.findIndex((t) => t.songId === curSongId) : -1;
        const insertAt = curPos >= 0 ? curPos + 1 : Math.min(filtered.length, Math.max(0, indexRef.current + 1));
        nextQueue = [...filtered];
        nextQueue.splice(insertAt, 0, track);
        nextIdx = curPos >= 0 ? curPos : Math.max(0, Math.min(indexRef.current, nextQueue.length - 1));
        if (nextIdx !== indexRef.current) {
          indexRef.current = nextIdx;
          setCurrentIndex(nextIdx);
        }
      }
      queueRef.current = nextQueue;
      setQueue(nextQueue);
      persistQueueSnapshot(nextQueue, nextIdx, shuffleRef.current, repeatRef.current, positionRef.current);
      pushNotification("Playing Next", `${track.title} added right after the current track.`, "INFO");
    },
    [persistQueueSnapshot, pushNotification],
  );

  const enqueueTrack = useCallback(
    (item: Track | SearchResultItem) => {
      const track = toTrack(item);
      const prev = queueRef.current;
      if (prev.some((t) => t.songId === track.songId)) {
        pushNotification("Already in Queue", `${track.title} is already queued.`, "INFO");
        return;
      }
      const nextQueue = [...prev, track];
      const nextIdx = indexRef.current >= 0 ? indexRef.current : 0;
      queueRef.current = nextQueue;
      indexRef.current = nextIdx;
      setQueue(nextQueue);
      if (currentIndex < 0) setCurrentIndex(0);
      persistQueueSnapshot(nextQueue, nextIdx, shuffleRef.current, repeatRef.current, positionRef.current);
      pushNotification("Added to Queue", `${track.title} queued.`, "INFO");
    },
    [currentIndex, persistQueueSnapshot, pushNotification],
  );

  const skipNext = useCallback(async (fromEnded = false) => {
    const list = queueRef.current;
    const idx = indexRef.current;
    if (list.length === 0) return;

    const current = list[idx];
    if (!fromEnded && current && positionRef.current > 2000 && positionRef.current < durationRef.current * 0.8) {
      recordListeningEvent(current, "SKIP", positionRef.current, durationRef.current);
    }

    if (fromEnded && repeatRef.current === "ONE") {
      if (audioRef.current && audioRef.current.src) {
        audioRef.current.currentTime = 0;
        await audioRef.current.play().catch(() => loadAndPlayAtIndex(list, idx, 0));
      } else {
        await loadAndPlayAtIndex(list, idx, 0);
      }
      return;
    }

    if (shuffleRef.current && list.length > 1) {
      let randIdx = idx;
      while (randIdx === idx) randIdx = Math.floor(Math.random() * list.length);
      await loadAndPlayAtIndex(list, randIdx, 0);
      return;
    }

    if (idx + 1 < list.length) {
      await loadAndPlayAtIndex(list, idx + 1, 0);
      if (idx + 2 >= list.length && current) {
        void fillUpNextFromTrack(list[idx + 1]);
      }
      return;
    }

    if (repeatRef.current === "ALL") {
      await loadAndPlayAtIndex(list, 0, 0);
    } else if (current) {
      await fillUpNextFromTrack(current);
      if (queueRef.current.length > idx + 1) {
        await loadAndPlayAtIndex(queueRef.current, idx + 1, 0);
      } else {
        setIsPlaying(false);
        setPlaybackStatus("PAUSED");
      }
    }
  }, [fillUpNextFromTrack, loadAndPlayAtIndex, recordListeningEvent]);

  const skipPrevious = useCallback(async () => {
    if (usingYtBridgeRef.current && ytPlayerRef.current) {
      const curSec = ytPlayerRef.current.getCurrentTime?.() ?? 0;
      if (curSec > 4) {
        ytPlayerRef.current.seekTo(0, true);
        setPositionMs(0);
        return;
      }
    }
    const audio = audioRef.current;
    if (audio && audio.currentTime > 4) {
      audio.currentTime = 0;
      setPositionMs(0);
      return;
    }
    const list = queueRef.current;
    const idx = indexRef.current;
    if (list.length === 0) return;
    const prevIdx = idx > 0 ? idx - 1 : repeatRef.current === "ALL" ? list.length - 1 : 0;
    await loadAndPlayAtIndex(list, prevIdx, 0);
  }, [loadAndPlayAtIndex]);

  const togglePlayPause = useCallback(async () => {
    if (usingYtBridgeRef.current && ytPlayerRef.current) {
      const st = ytPlayerRef.current.getPlayerState?.();
      if (st === 1) {
        ytPlayerRef.current.pauseVideo();
      } else {
        ytPlayerRef.current.playVideo();
      }
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    ensureAudioGraph();
    if (!audio.src && queueRef.current.length > 0 && indexRef.current >= 0) {
      await loadAndPlayAtIndex(queueRef.current, indexRef.current, positionRef.current);
      return;
    }
    if (audio.paused) {
      await audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  }, [ensureAudioGraph, loadAndPlayAtIndex]);

  const seekTo = useCallback((ms: number) => {
    if (!Number.isFinite(ms)) return;
    const clampedSec = Math.max(0, ms / 1000);
    if (usingYtBridgeRef.current && ytPlayerRef.current) {
      ytPlayerRef.current.seekTo(clampedSec, true);
      setPositionMs(ms);
      positionRef.current = ms;
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = clampedSec;
    setPositionMs(ms);
    positionRef.current = ms;
  }, []);

  const seekBy = useCallback(
    (deltaMs: number) => {
      seekTo(Math.max(0, positionRef.current + deltaMs));
    },
    [seekTo],
  );

  const jumpToQueueIndex = useCallback(
    async (idx: number) => {
      if (idx < 0 || idx >= queueRef.current.length) return;
      await loadAndPlayAtIndex(queueRef.current, idx, 0);
    },
    [loadAndPlayAtIndex],
  );

  const removeFromQueue = useCallback(
    (idx: number) => {
      const prev = queueRef.current;
      if (idx < 0 || idx >= prev.length) return;
      const curIdx = indexRef.current;
      const next = prev.filter((_, i) => i !== idx);
      let nextIdx: number;
      if (next.length === 0) {
        nextIdx = -1;
      } else if (idx < curIdx) {
        nextIdx = Math.max(0, curIdx - 1);
      } else if (idx === curIdx) {
        nextIdx = Math.min(curIdx, next.length - 1);
      } else {
        nextIdx = curIdx;
      }
      queueRef.current = next;
      indexRef.current = nextIdx;
      setQueue(next);
      setCurrentIndex(nextIdx);
      persistQueueSnapshot(next, nextIdx, shuffleRef.current, repeatRef.current, positionRef.current);
    },
    [persistQueueSnapshot],
  );

  const clearQueue = useCallback(() => {
    stopYtBridge();
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
    }
    queueRef.current = [];
    indexRef.current = -1;
    positionRef.current = 0;
    durationRef.current = 0;
    setQueue([]);
    setCurrentIndex(-1);
    setPositionMs(0);
    setDurationMs(0);
    setIsPlaying(false);
    setPlaybackStatus("IDLE");
    persistQueueSnapshot([], -1, shuffleRef.current, repeatRef.current, 0);
  }, [persistQueueSnapshot, stopYtBridge]);

  const toggleShuffle = useCallback(() => {
    const next = !shuffleRef.current;
    shuffleRef.current = next;
    setShuffle(next);
    persistQueueSnapshot(queueRef.current, indexRef.current, next, repeatRef.current, positionRef.current);
  }, [persistQueueSnapshot]);

  const cycleRepeat = useCallback(() => {
    const cur = repeatRef.current;
    const next: RepeatMode = cur === "OFF" ? "ALL" : cur === "ALL" ? "ONE" : "OFF";
    repeatRef.current = next;
    setRepeatMode(next);
    if (audioRef.current) {
      audioRef.current.loop = next === "ONE";
    }
    persistQueueSnapshot(queueRef.current, indexRef.current, shuffleRef.current, next, positionRef.current);
  }, [persistQueueSnapshot]);

  const downloadTrackOffline = useCallback(
    async (item: Track | SearchResultItem) => {
      if (
        webControlRef.current.featureFlags.find((f) => f.key === "downloads")?.enabled === false
      ) {
        pushNotification(
          "Downloads Disabled",
          "Offline downloads are currently paused by Infinity Master.",
          "INFO",
        );
        return;
      }
      const track = toTrack(item);
      if (offlineTracks.some((o) => o.songId === track.songId)) return;

      setDownloadJobs((prev) => ({
        ...prev,
        [track.songId]: {
          songId: track.songId,
          title: track.title,
          artist: track.artist,
          artworkUrl: track.artworkUrl,
          status: "DOWNLOADING",
          progress: 0,
          speedBps: 0,
          totalBytes: 0,
          downloadedBytes: 0,
        },
      }));

      try {
        const activeQuality = webControlRef.current.forceAudioQuality
          ? webControlRef.current.audioQuality
          : prefsRef.current.audioQuality;

        const attemptDownload = async (q: AudioQuality) => {
          const res = await fetch(buildStreamUrl(track, q));
          if (!res.ok || !res.body) {
            const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
            const detail = errJson?.error || `HTTP ${res.status}`;
            throw new Error(
              /LOGIN_REQUIRED|bot/i.test(detail)
                ? "Stream blocked by YouTube anti-bot — keep your Termux phone relay active (or link OAuth2 in Master)."
                : detail,
            );
          }

          const total = Number(res.headers.get("content-length") || 0);
          const mimeType = res.headers.get("content-type") || "audio/mp4";
          const reader = res.body.getReader();
          const chunks: BlobPart[] = [];
          let downloaded = 0;
          let lastTick = performance.now();
          let lastBytes = 0;
          let speedBps = 0;

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              chunks.push(new Uint8Array(value));
              downloaded += value.byteLength;
              const now = performance.now();
              if (now - lastTick >= 400) {
                speedBps = Math.round(((downloaded - lastBytes) * 1000) / (now - lastTick));
                lastTick = now;
                lastBytes = downloaded;
                setDownloadJobs((prev) => ({
                  ...prev,
                  [track.songId]: {
                    ...prev[track.songId],
                    progress: total > 0 ? downloaded / total : 0.4,
                    downloadedBytes: downloaded,
                    totalBytes: total,
                    speedBps,
                  },
                }));
              }
            }
          }

          if (downloaded === 0 || (total > 0 && downloaded < total * 0.95)) {
            throw new Error("Download interrupted before full audio arrived");
          }
          return { chunks, mimeType, downloaded };
        };

        let result: { chunks: BlobPart[]; mimeType: string; downloaded: number };
        let usedQuality = activeQuality;
        try {
          result = await attemptDownload(activeQuality);
        } catch (firstErr) {
          if (track.streamUrl || activeQuality === "Medium" || activeQuality === "Low") {
            throw firstErr;
          }
          // Fall back once to faster M4A (itag 140) if heavy Lossless/High stream timed out
          usedQuality = "Medium";
          result = await attemptDownload("Medium");
        }

        const blob = new Blob(result.chunks, { type: result.mimeType });
        const meta: OfflineTrackMeta = {
          songId: track.songId,
          title: track.title,
          artist: track.artist,
          artworkUrl: track.artworkUrl,
          sizeBytes: blob.size,
          mimeType: result.mimeType,
          downloadedAt: Date.now(),
          quality: usedQuality,
        };
        await dbStore.saveOfflineTrack(meta, blob);
        await dbStore.upsertTrack(track);
        setTracks((prev) => (prev.some((t) => t.songId === track.songId) ? prev : [track, ...prev]));
        setOfflineTracks((prev) => [meta, ...prev.filter((o) => o.songId !== track.songId)]);
        setDownloadJobs((prev) => ({
          ...prev,
          [track.songId]: {
            ...prev[track.songId],
            status: "COMPLETED",
            progress: 1,
            downloadedBytes: blob.size,
            totalBytes: blob.size,
          },
        }));
        pushNotification("Download Complete", `${track.title} is now available offline.`, "SUCCESS");
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Download failed";
        setDownloadJobs((prev) => ({
          ...prev,
          [track.songId]: {
            ...prev[track.songId],
            status: "FAILED",
            error: msg,
          },
        }));
        pushNotification("Download Failed", `${track.title}: ${msg}`, "ERROR");
      }
    },
    [offlineTracks, pushNotification],
  );

  const deleteOfflineTrack = useCallback(async (songId: string) => {
    await dbStore.deleteOfflineTrack(songId);
    setOfflineTracks((prev) => prev.filter((o) => o.songId !== songId));
  }, []);

  const toggleFavorite = useCallback(
    async (item: Track | SearchResultItem) => {
      const itemId = "playCount" in item ? item.songId : item.videoId;
      const track = toTrack(item, tracksRef.current.find((t) => t.songId === itemId));
      const nextTracks = tracksRef.current.some((t) => t.songId === track.songId)
        ? tracksRef.current
        : [track, ...tracksRef.current];
      tracksRef.current = nextTracks;
      setTracks(nextTracks);
      await dbStore.upsertTrack(track);

      const isFav = favoriteIdsRef.current.has(track.songId);
      const nextSet = new Set(favoriteIdsRef.current);
      if (isFav) {
        nextSet.delete(track.songId);
        await dbStore.removeFavorite(track.songId);
      } else {
        nextSet.add(track.songId);
        await dbStore.putFavorite(track.songId);
        if (prefsRef.current.autoDownloadLiked) {
          void downloadTrackOffline(track);
        }
      }
      favoriteIdsRef.current = nextSet;
      setFavoriteIds(nextSet);
      syncToCloud({ favoriteIds: nextSet, tracks: nextTracks });
    },
    [downloadTrackOffline, syncToCloud],
  );

  const createPlaylist = useCallback(
    async (name: string, initialTrack?: Track | SearchResultItem) => {
      let nextTracks = tracksRef.current;
      const initialIds: string[] = [];
      if (initialTrack) {
        const initId = "playCount" in initialTrack ? initialTrack.songId : initialTrack.videoId;
        const track = toTrack(
          initialTrack,
          tracksRef.current.find((t) => t.songId === initId),
        );
        if (!tracksRef.current.some((t) => t.songId === track.songId)) {
          nextTracks = [track, ...tracksRef.current];
          tracksRef.current = nextTracks;
          setTracks(nextTracks);
        }
        await dbStore.upsertTrack(track);
        initialIds.push(track.songId);
      }

      const now = Date.now();
      const pl: Playlist = {
        id: `pl_${now}_${Math.random().toString(36).slice(2, 6)}`,
        name: name.trim() || "Untitled Playlist",
        trackIds: initialIds,
        createdAt: now,
        updatedAt: now,
      };
      const next = [pl, ...playlistsRef.current];
      playlistsRef.current = next;
      setPlaylists(next);
      await dbStore.putPlaylist(pl);
      syncToCloud({ playlists: next, tracks: nextTracks });
      return pl;
    },
    [syncToCloud],
  );

  const renamePlaylist = useCallback(
    async (playlistId: string, name: string) => {
      const next = playlistsRef.current.map((p) =>
        p.id === playlistId ? { ...p, name: name.trim() || p.name, updatedAt: Date.now() } : p,
      );
      playlistsRef.current = next;
      setPlaylists(next);
      const target = next.find((p) => p.id === playlistId);
      if (target) await dbStore.putPlaylist(target);
      syncToCloud({ playlists: next });
    },
    [syncToCloud],
  );

  const duplicatePlaylist = useCallback(
    async (playlistId: string) => {
      const src = playlistsRef.current.find((p) => p.id === playlistId);
      if (!src) return;
      const copy: Playlist = {
        ...src,
        id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: `${src.name} (Copy)`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      const next = [copy, ...playlistsRef.current];
      playlistsRef.current = next;
      setPlaylists(next);
      await dbStore.putPlaylist(copy);
      syncToCloud({ playlists: next });
    },
    [syncToCloud],
  );

  const deletePlaylist = useCallback(
    async (playlistId: string) => {
      const next = playlistsRef.current.filter((p) => p.id !== playlistId);
      playlistsRef.current = next;
      setPlaylists(next);
      await dbStore.deletePlaylist(playlistId);
      syncToCloud({ playlists: next });
    },
    [syncToCloud],
  );

  const addTrackToPlaylist = useCallback(
    async (playlistId: string, item: Track | SearchResultItem) => {
      const itemId = "playCount" in item ? item.songId : item.videoId;
      const track = toTrack(item, tracksRef.current.find((t) => t.songId === itemId));
      const nextTracks = tracksRef.current.some((t) => t.songId === track.songId)
        ? tracksRef.current
        : [track, ...tracksRef.current];
      tracksRef.current = nextTracks;
      setTracks(nextTracks);
      await dbStore.upsertTrack(track);

      const next = playlistsRef.current.map((p) => {
        if (p.id !== playlistId) return p;
        if (p.trackIds.includes(track.songId)) return p;
        return { ...p, trackIds: [...p.trackIds, track.songId], updatedAt: Date.now() };
      });
      playlistsRef.current = next;
      setPlaylists(next);
      const target = next.find((p) => p.id === playlistId);
      if (target) await dbStore.putPlaylist(target);
      syncToCloud({ playlists: next, tracks: nextTracks });
    },
    [syncToCloud],
  );

  const removeTrackFromPlaylist = useCallback(
    async (playlistId: string, songId: string) => {
      const next = playlistsRef.current.map((p) =>
        p.id === playlistId
          ? { ...p, trackIds: p.trackIds.filter((id) => id !== songId), updatedAt: Date.now() }
          : p,
      );
      playlistsRef.current = next;
      setPlaylists(next);
      const target = next.find((p) => p.id === playlistId);
      if (target) await dbStore.putPlaylist(target);
      syncToCloud({ playlists: next });
    },
    [syncToCloud],
  );

  const addSearchHistory = useCallback((query: string) => {
    const clean = query.trim();
    if (!clean) return;
    setSearchHistory((prev) => [clean, ...prev.filter((q) => q !== clean)].slice(0, 20));
    void dbStore.putSearchQuery(clean);
  }, []);

  const deleteSearchHistoryItem = useCallback((query: string) => {
    setSearchHistory((prev) => prev.filter((q) => q !== query));
    void dbStore.deleteSearchQuery(query);
  }, []);

  const clearSearchHistory = useCallback(() => {
    setSearchHistory([]);
    void dbStore.clearSearchHistory();
  }, []);

  const updatePreferences = useCallback(
    async (patch: Partial<UserPreferences>) => {
      const next = { ...prefsRef.current, ...patch };
      prefsRef.current = next;
      setPreferences(next);
      await dbStore.savePreferences(next);
      syncToCloud({ preferences: next });
    },
    [syncToCloud],
  );

  const toggleSubscribePodcast = useCallback(
    (show: PodcastShow) => {
      setSubscribedPodcasts((prev) => {
        const exists = prev.some((s) => s.id === show.id);
        const next: SubscribedPodcast[] = exists
          ? prev.filter((s) => s.id !== show.id)
          : [
              {
                id: show.id,
                ...(show.itunesId ? { itunesId: show.itunesId } : {}),
                title: show.title,
                author: show.author,
                artworkUrl: show.artworkUrl,
                ...(show.feedUrl ? { feedUrl: show.feedUrl } : {}),
                ...(show.genre ? { genre: show.genre } : {}),
                subscribedAt: Date.now(),
              },
              ...prev,
            ];
        if (typeof window !== "undefined") {
          try {
            window.localStorage.setItem(PODCAST_SUBS_KEY, JSON.stringify(next));
          } catch {
            // Non-fatal storage quota
          }
        }
        pushNotification(
          exists ? "Unsubscribed" : "Subscribed to Show",
          exists ? `Removed ${show.title} from your shows.` : `Added ${show.title} to your podcasts.`,
          "INFO",
        );
        return next;
      });
    },
    [pushNotification],
  );

  const isPodcastSubscribed = useCallback(
    (showId: string) => subscribedPodcasts.some((s) => s.id === showId),
    [subscribedPodcasts],
  );

  const setPodcastSpeed = useCallback(
    (rate: number) => {
      const clamped = Math.min(2.5, Math.max(0.75, Math.round(rate * 100) / 100));
      void updatePreferences({ podcastSpeed: clamped });
      const cur = queueRef.current[indexRef.current];
      if (audioRef.current && cur?.mediaKind === "podcast") {
        audioRef.current.preservesPitch = true;
        audioRef.current.playbackRate = clamped;
      }
    },
    [updatePreferences],
  );

  // Ambient Visualizer Wave + Periodic Resume Save Loop (without AudioContext hijack)
  useEffect(() => {
    if (!isPlaying) return;
    let lastTick = 0;
    let lastSave = 0;
    let phase = 0;

    const timer = window.setInterval(() => {
      const now = performance.now();
      const audio = audioRef.current;

      // Only animate visualizer bars when tab is foregrounded to save background battery/CPU
      if (typeof document === "undefined" || !document.hidden) {
        if (now - lastTick >= 90) {
          lastTick = now;
          phase += 0.28;
          const bars = Array.from({ length: 24 }, (_, i) => {
            const centerBias = 1 - Math.abs(i - 11.5) / 16;
            const wave =
              0.38 +
              0.34 * Math.sin(phase + i * 0.55) +
              0.22 * Math.cos(phase * 1.4 - i * 0.32);
            return Math.max(0.12, Math.min(0.95, wave * (0.65 + centerBias * 0.45)));
          });
          setVisualizerBars(bars);
        }
      }

      const targetRate =
        queueRef.current[indexRef.current]?.mediaKind === "podcast"
          ? Math.min(2.5, Math.max(0.75, prefsRef.current.podcastSpeed ?? 1))
          : 1;
      if (audio && Math.abs(audio.playbackRate - targetRate) > 0.01) {
        audio.preservesPitch = true;
        audio.playbackRate = targetRate;
      }

      if (audio && now - lastSave > 4000 && indexRef.current >= 0) {
        lastSave = now;
        const cur = queueRef.current[indexRef.current];
        if (cur) {
          const updated: Track = {
            ...cur,
            lastPlayedPositionMs: Math.round(audio.currentTime * 1000),
            lastPlayedDurationMs: Math.round((audio.duration || 0) * 1000),
          };
          const mergedTracks = tracksRef.current.some((t) => t.songId === updated.songId)
            ? tracksRef.current.map((t) => (t.songId === updated.songId ? { ...t, ...updated } : t))
            : [updated, ...tracksRef.current];
          tracksRef.current = mergedTracks;
          void dbStore.upsertTrack(updated);
          persistQueueSnapshot(
            queueRef.current,
            indexRef.current,
            shuffleRef.current,
            repeatRef.current,
            updated.lastPlayedPositionMs,
          );
        }
      }
    }, 100);

    return () => window.clearInterval(timer);
  }, [isPlaying, persistQueueSnapshot]);

  // Sleep Timer countdown
  useEffect(() => {
    if (sleepRemainingSec === null) return;
    if (sleepRemainingSec <= 0) {
      const t = window.setTimeout(() => {
        audioRef.current?.pause();
        setSleepRemainingSec(null);
        pushNotification("Sleep Timer Finished", "Playback paused cleanly.", "INFO");
      }, 0);
      return () => window.clearTimeout(t);
    }
    const timer = window.setTimeout(() => {
      setSleepRemainingSec((s) => (s !== null ? s - 1 : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [pushNotification, sleepRemainingSec]);

  // MediaSession hardware / lockscreen controls & native Repeat-One loop sync
  const currentTrack = currentIndex >= 0 ? (queue[currentIndex] ?? null) : null;
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.loop = repeatMode === "ONE";
    }
  }, [repeatMode]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator) || !currentTrack) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.showName || "Infinity Stream",
      artwork: currentTrack.artworkUrl
        ? [{ src: currentTrack.artworkUrl, sizes: "512x512", type: "image/jpeg" }]
        : [],
    });
    navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
    navigator.mediaSession.setActionHandler("play", () => void togglePlayPause());
    navigator.mediaSession.setActionHandler("pause", () => void togglePlayPause());
    navigator.mediaSession.setActionHandler("previoustrack", () => void skipPrevious());
    navigator.mediaSession.setActionHandler("nexttrack", () => void skipNext(false));
    navigator.mediaSession.setActionHandler("seekbackward", (d) => {
      const offset = d.seekOffset || (currentTrack.mediaKind === "podcast" ? 15 : 10);
      seekBy(-offset * 1000);
    });
    navigator.mediaSession.setActionHandler("seekforward", (d) => {
      const offset = d.seekOffset || (currentTrack.mediaKind === "podcast" ? 30 : 10);
      seekBy(offset * 1000);
    });
    navigator.mediaSession.setActionHandler("seekto", (d) => {
      if (typeof d.seekTime === "number") seekTo(d.seekTime * 1000);
    });
  }, [currentTrack, isPlaying, seekBy, seekTo, skipNext, skipPrevious, togglePlayPause]);

  useEffect(() => {
    if (
      typeof navigator === "undefined" ||
      !("mediaSession" in navigator) ||
      typeof navigator.mediaSession.setPositionState !== "function" ||
      !currentTrack ||
      durationMs <= 0
    ) {
      return;
    }
    try {
      navigator.mediaSession.setPositionState({
        duration: durationMs / 1000,
        playbackRate:
          currentTrack.mediaKind === "podcast" ? (preferences.podcastSpeed ?? 1) : 1,
        position: Math.min(durationMs / 1000, Math.max(0, positionMs / 1000)),
      });
    } catch {
      // Ignore transient seek state mismatches
    }
  }, [currentTrack, durationMs, positionMs, preferences.podcastSpeed]);

  const refreshDiagnostics = useCallback(async () => {
    try {
      const r = await fetch("/api/engine/self-heal");
      const d = (await r.json()) as { diagnostics?: EngineDiagnostics; error?: string };
      if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
      if (d.diagnostics) setDiagnostics(d.diagnostics);
    } catch (err) {
      pushNotification(
        "Engine Status Error",
        err instanceof Error ? err.message : "Could not reach diagnostics API.",
        "ERROR",
      );
    }
  }, [pushNotification]);

  const triggerSelfHeal = useCallback(async () => {
    setSelfHealing(true);
    try {
      const r = await fetch("/api/engine/self-heal", { method: "POST" });
      const d = (await r.json()) as { ok?: boolean; diagnostics?: EngineDiagnostics; error?: string };
      if (d.diagnostics) setDiagnostics(d.diagnostics);
      if (d.ok) {
        pushNotification("Self-Heal Complete", d.diagnostics?.lastHealResult || "YT extractors synced.", "SUCCESS");
      } else {
        pushNotification("Self-Heal Issue", d.error || "Check network connection.", "ERROR");
      }
    } catch (err) {
      pushNotification(
        "Self-Heal Failed",
        err instanceof Error ? err.message : "Network error during self-heal.",
        "ERROR",
      );
    } finally {
      setSelfHealing(false);
    }
  }, [pushNotification]);

  const installPwa = useCallback(async () => {
    if (!installEvent) return;
    try {
      await installEvent.prompt();
      const res = await installEvent.userChoice;
      if (res.outcome === "accepted") setInstallEvent(null);
    } catch (err) {
      pushNotification(
        "Install Prompt Closed",
        err instanceof Error ? err.message : "Could not trigger PWA installation.",
        "INFO",
      );
    }
  }, [installEvent, pushNotification]);

  // Immediately stop playback if Infinity Master locks access or disables engine
  useEffect(() => {
    if (masterDisabled || webControl.maintenanceMode || !webControl.engineEnabled) {
      stopYtBridge();
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
      }
      void Promise.resolve().then(() => setIsPlaying(false));
    }
  }, [masterDisabled, stopYtBridge, webControl.engineEnabled, webControl.maintenanceMode]);

  const value = useMemo<MusicContextValue>(
    () => ({
      hydrated,
      authReady,
      tracks,
      favoriteIds,
      playlists,
      events,
      searchHistory,
      offlineTracks,
      downloadJobs,
      preferences,
      notifications,
      cloudUser,
      firebaseConfigured,
      isOnline,
      webDeviceId,
      webControl,
      masterDisabled,
      masterConnected,
      effectiveAudioQuality,
      isFeatureEnabled,
      refreshMasterState,
      trackMasterEvent,
      queue,
      currentIndex,
      currentTrack,
      isPlaying,
      playbackStatus,
      playbackError,
      positionMs,
      durationMs,
      shuffle,
      repeatMode,
      sleepRemainingSec,
      visualizerBars,
      diagnostics,
      selfHealing,
      canInstallPwa: Boolean(installEvent),
      installPwa,
      subscribedPodcasts,
      toggleSubscribePodcast,
      isPodcastSubscribed,
      setPodcastSpeed,
      playPodcastEpisode,
      playTrack,
      playQueue,
      playNextInQueue,
      enqueueTrack,
      togglePlayPause,
      skipNext,
      skipPrevious,
      seekTo,
      seekBy,
      jumpToQueueIndex,
      removeFromQueue,
      clearQueue,
      toggleShuffle,
      cycleRepeat,
      toggleFavorite,
      createPlaylist,
      renamePlaylist,
      duplicatePlaylist,
      deletePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      downloadTrackOffline,
      deleteOfflineTrack,
      addSearchHistory,
      deleteSearchHistoryItem,
      clearSearchHistory,
      updatePreferences,
      startSleepTimer: (mins: number) => setSleepRemainingSec(Math.max(1, Math.round(mins)) * 60),
      cancelSleepTimer: () => setSleepRemainingSec(null),
      clearNotifications: () => setNotifications([]),
      pushNotification,
      refreshDiagnostics,
      triggerSelfHeal,
      signInWithGoogle: async () => {
        try {
          await signInCloudGoogle();
          pushNotification("Cloud Sync Connected", "Signed in to Google Firebase sync.", "SUCCESS");
        } catch (err) {
          pushNotification(
            "Sign-In Failed",
            err instanceof Error ? err.message : "Could not sign in with Google.",
            "ERROR",
          );
          throw err;
        }
      },
      signInWithEmail: async (email, password) => {
        await signInCloudEmail(email, password);
        pushNotification("Welcome Back", `Signed in as ${email}`, "SUCCESS");
      },
      signUpWithEmail: async (email, password, displayName) => {
        await signUpCloudEmail(email, password, displayName);
        pushNotification("Account Created", `Welcome to Infinity Stream, ${displayName || email}!`, "SUCCESS");
      },
      sendPasswordReset: async (email) => {
        await resetCloudPassword(email);
        pushNotification("Reset Email Sent", `Password reset instructions sent to ${email}.`, "INFO");
      },
      signOutGoogle: async () => {
        try {
          audioRef.current?.pause();
          stopYtBridge();
          await signOutCloud();
          pushNotification("Signed Out", "Your session has ended cleanly.", "INFO");
        } catch (err) {
          pushNotification(
            "Sign-Out Error",
            err instanceof Error ? err.message : "Could not sign out cleanly.",
            "ERROR",
          );
        }
      },
      exportBackup: dbStore.exportBackup,
      importBackup: async (raw) => {
        try {
          await dbStore.importBackup(raw);
          const snap = await loadInitialLibrarySnapshot();
          setTracks(snap.tracks);
          setFavoriteIds(new Set(snap.favoriteIds));
          setPlaylists(snap.playlists);
          setEvents(snap.events);
          setPreferences(snap.preferences);
        } catch (err) {
          pushNotification(
            "Import Failed",
            err instanceof Error ? err.message : "Invalid backup file.",
            "ERROR",
          );
          throw err;
        }
      },
    }),
    [
      addSearchHistory,
      addTrackToPlaylist,
      authReady,
      clearQueue,
      clearSearchHistory,
      cloudUser,
      createPlaylist,
      currentIndex,
      currentTrack,
      cycleRepeat,
      deleteOfflineTrack,
      deletePlaylist,
      deleteSearchHistoryItem,
      diagnostics,
      downloadJobs,
      downloadTrackOffline,
      duplicatePlaylist,
      durationMs,
      effectiveAudioQuality,
      enqueueTrack,
      events,
      favoriteIds,
      firebaseConfigured,
      hydrated,
      installEvent,
      installPwa,
      isFeatureEnabled,
      isOnline,
      isPlaying,
      isPodcastSubscribed,
      jumpToQueueIndex,
      masterConnected,
      masterDisabled,
      notifications,
      offlineTracks,
      playNextInQueue,
      playPodcastEpisode,
      playQueue,
      playTrack,
      playbackError,
      playbackStatus,
      playlists,
      positionMs,
      preferences,
      pushNotification,
      queue,
      refreshDiagnostics,
      refreshMasterState,
      removeFromQueue,
      removeTrackFromPlaylist,
      renamePlaylist,
      repeatMode,
      searchHistory,
      seekBy,
      seekTo,
      selfHealing,
      setPodcastSpeed,
      shuffle,
      skipNext,
      skipPrevious,
      sleepRemainingSec,
      stopYtBridge,
      subscribedPodcasts,
      toggleFavorite,
      togglePlayPause,
      toggleShuffle,
      toggleSubscribePodcast,
      trackMasterEvent,
      tracks,
      triggerSelfHeal,
      updatePreferences,
      visualizerBars,
      webControl,
      webDeviceId,
    ],
  );

  const startYtBridgePlayback = useCallback(
    (track: Track, startMs = 0) => {
      if (typeof window === "undefined" || !ytHostRef.current) return;
      usingYtBridgeRef.current = true;
      setPlaybackError(null);
      setPlaybackStatus("PREPARING");

      const attachPoll = (player: YtPlayerLike) => {
        if (ytPollTimerRef.current !== null) window.clearInterval(ytPollTimerRef.current);
        ytPollTimerRef.current = window.setInterval(() => {
          if (!usingYtBridgeRef.current) return;
          try {
            const curMs = Math.round((player.getCurrentTime?.() ?? 0) * 1000);
            const durMs = Math.round((player.getDuration?.() ?? 0) * 1000);
            positionRef.current = curMs;
            durationRef.current = durMs;
            setPositionMs(curMs);
            if (durMs > 0) setDurationMs(durMs);
          } catch {
            // Ignore transient bridge poll error
          }
        }, 500);
      };

      const initOrLoad = () => {
        if (!window.YT?.Player || !ytHostRef.current) return;
        const startSec = Math.max(0, Math.floor(startMs / 1000));
        if (ytPlayerRef.current) {
          ytPlayerRef.current.loadVideoById(track.songId, startSec);
          attachPoll(ytPlayerRef.current);
          return;
        }
        ytPlayerRef.current = new window.YT.Player(ytHostRef.current, {
          height: "1",
          width: "1",
          videoId: track.songId,
          playerVars: { autoplay: 1, controls: 0, disablekb: 1, rel: 0, playsinline: 1, start: startSec },
          events: {
            onReady: ({ target }) => {
              target.playVideo();
              attachPoll(target);
            },
            onStateChange: ({ data, target }) => {
              if (!usingYtBridgeRef.current) return;
              if (data === 1) {
                consecutiveErrorRef.current = 0;
                setIsPlaying(true);
                setPlaybackStatus("PLAYING");
                const durMs = Math.round((target.getDuration?.() ?? 0) * 1000);
                if (durMs > 0) {
                  durationRef.current = durMs;
                  setDurationMs(durMs);
                }
              } else if (data === 2) {
                setIsPlaying(false);
                setPlaybackStatus("PAUSED");
              } else if (data === 3) {
                setPlaybackStatus("BUFFERING");
              } else if (data === 0) {
                const cur = queueRef.current[indexRef.current];
                if (cur) recordListeningEvent(cur, "COMPLETE", durationRef.current, durationRef.current);
                if (repeatRef.current === "ONE") {
                  target.seekTo(0, true);
                  target.playVideo();
                } else {
                  void skipNext(true);
                }
              }
            },
            onError: () => {
              if (!usingYtBridgeRef.current) return;
              stopYtBridge();
              consecutiveErrorRef.current += 1;
              setPlaybackStatus("ERROR");
              setPlaybackError("Track unavailable for streaming.");
              setIsPlaying(false);
              if (consecutiveErrorRef.current < 2) {
                window.setTimeout(() => void skipNext(), 1200);
              }
            },
          },
        });
      };

      if (window.YT?.Player) {
        initOrLoad();
      } else {
        window.onYouTubeIframeAPIReady = initOrLoad;
        if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
          const s = document.createElement("script");
          s.src = "https://www.youtube.com/iframe_api";
          s.async = true;
          document.head.appendChild(s);
        }
      }
    },
    [recordListeningEvent, skipNext, stopYtBridge],
  );

  return (
    <MusicContext.Provider value={value}>
      {children}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed bottom-0 left-0 h-px w-px overflow-hidden opacity-0"
      >
        <div ref={ytHostRef} />
      </div>
      <audio
        ref={audioRef}
        preload="auto"
        onLoadedMetadata={() => {
          const audio = audioRef.current;
          if (!audio) return;
          const cur = queueRef.current[indexRef.current];
          const targetRate =
            cur?.mediaKind === "podcast"
              ? Math.min(2.5, Math.max(0.75, prefsRef.current.podcastSpeed ?? 1))
              : 1;
          audio.preservesPitch = true;
          audio.playbackRate = targetRate;
          if (pendingResumeMsRef.current > 1000 && audio.duration > pendingResumeMsRef.current / 1000 + 2) {
            audio.currentTime = pendingResumeMsRef.current / 1000;
          }
          pendingResumeMsRef.current = 0;
        }}
        onWaiting={() => {
          if (!usingYtBridgeRef.current) setPlaybackStatus("BUFFERING");
        }}
        onPlaying={() => {
          consecutiveErrorRef.current = 0;
          setIsPlaying(true);
          setPlaybackStatus("PLAYING");
        }}
        onPause={() => {
          if (usingYtBridgeRef.current) return;
          setIsPlaying(false);
          setPlaybackStatus((s) => (s === "EXTRACTING" || s === "PREPARING" ? s : "PAUSED"));
          const cur = queueRef.current[indexRef.current];
          if (cur && audioRef.current && !audioRef.current.ended) {
            recordListeningEvent(cur, "PAUSE", positionRef.current, durationRef.current);
          }
        }}
        onTimeUpdate={() => {
          if (usingYtBridgeRef.current) return;
          const audio = audioRef.current;
          if (!audio) return;
          const pos = Math.round(audio.currentTime * 1000);
          const dur = Math.round((audio.duration || 0) * 1000);
          positionRef.current = pos;
          durationRef.current = dur;
          setPositionMs(pos);
          setDurationMs(dur);
        }}
        onEnded={() => {
          if (usingYtBridgeRef.current) return;
          const cur = queueRef.current[indexRef.current];
          if (cur) {
            recordListeningEvent(cur, "COMPLETE", durationRef.current, durationRef.current);
          }
          void skipNext(true);
        }}
        onError={() => {
          if (usingYtBridgeRef.current) return;
          const cur = queueRef.current[indexRef.current];
          if (!cur) return;
          if (cur.streamUrl) {
            pendingResumeMsRef.current = 0;
            setPlaybackStatus("ERROR");
            setPlaybackError("Podcast episode audio unavailable right now.");
            setIsPlaying(false);
            return;
          }
          const startMs = pendingResumeMsRef.current;
          pendingResumeMsRef.current = 0;
          startYtBridgePlayback(cur, startMs);
        }}
      />
    </MusicContext.Provider>
  );
}
