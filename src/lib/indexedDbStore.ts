import type {
  ListeningEvent,
  LyricsPayload,
  OfflineTrackMeta,
  Playlist,
  RepeatMode,
  Track,
  UserPreferences,
} from "./types";

const DB_NAME = "infinity_stream_db_v2";
const DB_VERSION = 1;

export interface PersistedQueueState {
  id: "current";
  items: Track[];
  currentIndex: number;
  positionMs: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  updatedAt: number;
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  themeMode: "dark",
  searchLanguages: ["English", "Hindi"],
  skipSilence: false,
  volumeNormalization: false,
  equalizerPreset: "NORMAL",
  audioQuality: "High",
  autoDownloadLiked: false,
  podcastSpeed: 1,
  userName: "",
  howDidYouHear: "",
  onboardingDone: false,
};

type StoreName =
  | "tracks"
  | "favorites"
  | "playlists"
  | "listening_events"
  | "search_history"
  | "offline_meta"
  | "offline_blobs"
  | "lyrics"
  | "queue_state"
  | "preferences";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("IndexedDB unavailable on server"));
  }
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("tracks")) db.createObjectStore("tracks", { keyPath: "songId" });
      if (!db.objectStoreNames.contains("favorites")) db.createObjectStore("favorites", { keyPath: "songId" });
      if (!db.objectStoreNames.contains("playlists")) db.createObjectStore("playlists", { keyPath: "id" });
      if (!db.objectStoreNames.contains("listening_events"))
        db.createObjectStore("listening_events", { keyPath: "id" });
      if (!db.objectStoreNames.contains("search_history"))
        db.createObjectStore("search_history", { keyPath: "query" });
      if (!db.objectStoreNames.contains("offline_meta"))
        db.createObjectStore("offline_meta", { keyPath: "songId" });
      if (!db.objectStoreNames.contains("offline_blobs"))
        db.createObjectStore("offline_blobs", { keyPath: "songId" });
      if (!db.objectStoreNames.contains("lyrics")) db.createObjectStore("lyrics", { keyPath: "songId" });
      if (!db.objectStoreNames.contains("queue_state")) db.createObjectStore("queue_state", { keyPath: "id" });
      if (!db.objectStoreNames.contains("preferences")) db.createObjectStore("preferences", { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Could not open IndexedDB"));
  });
  return dbPromise;
}

async function idbGetAll<T>(storeName: StoreName): Promise<T[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(storeName: StoreName, key: IDBValidKey): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut<T>(storeName: StoreName, value: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDelete(storeName: StoreName, key: IDBValidKey): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbClear(storeName: StoreName): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadInitialLibrarySnapshot() {
  const [tracks, favRows, playlists, events, historyRows, offlineMeta, queueRow, prefRow] =
    await Promise.all([
      idbGetAll<Track>("tracks"),
      idbGetAll<{ songId: string; addedAt: number }>("favorites"),
      idbGetAll<Playlist>("playlists"),
      idbGetAll<ListeningEvent>("listening_events"),
      idbGetAll<{ query: string; timestamp: number }>("search_history"),
      idbGetAll<OfflineTrackMeta>("offline_meta"),
      idbGet<PersistedQueueState>("queue_state", "current"),
      idbGet<UserPreferences & { id: string }>("preferences", "prefs"),
    ]);

  const prefs: UserPreferences = prefRow
    ? { ...DEFAULT_PREFERENCES, ...prefRow }
    : DEFAULT_PREFERENCES;

  return {
    tracks,
    favoriteIds: favRows.map((f) => f.songId),
    playlists: playlists.sort((a, b) => b.updatedAt - a.updatedAt),
    events: events.sort((a, b) => b.timestamp - a.timestamp).slice(0, 800),
    searchHistory: historyRows.sort((a, b) => b.timestamp - a.timestamp).map((h) => h.query),
    offlineMeta: offlineMeta.sort((a, b) => b.downloadedAt - a.downloadedAt),
    queueState: queueRow ?? null,
    preferences: prefs,
  };
}

export const dbStore = {
  upsertTrack: (t: Track) => idbPut("tracks", t),
  putFavorite: (songId: string) => idbPut("favorites", { songId, addedAt: Date.now() }),
  removeFavorite: (songId: string) => idbDelete("favorites", songId),
  putPlaylist: (pl: Playlist) => idbPut("playlists", pl),
  deletePlaylist: (id: string) => idbDelete("playlists", id),
  putEvent: (ev: ListeningEvent) => idbPut("listening_events", ev),
  putSearchQuery: (query: string) => idbPut("search_history", { query, timestamp: Date.now() }),
  deleteSearchQuery: (query: string) => idbDelete("search_history", query),
  clearSearchHistory: () => idbClear("search_history"),
  saveOfflineTrack: async (meta: OfflineTrackMeta, blob: Blob) => {
    await idbPut("offline_blobs", { songId: meta.songId, blob });
    await idbPut("offline_meta", meta);
  },
  getOfflineBlob: async (songId: string): Promise<Blob | null> => {
    const rec = await idbGet<{ songId: string; blob: Blob }>("offline_blobs", songId);
    return rec?.blob ?? null;
  },
  deleteOfflineTrack: async (songId: string) => {
    await idbDelete("offline_blobs", songId);
    await idbDelete("offline_meta", songId);
  },
  getLyrics: (songId: string) => idbGet<LyricsPayload>("lyrics", songId),
  putLyrics: (l: LyricsPayload) => idbPut("lyrics", l),
  saveQueue: (q: Omit<PersistedQueueState, "id" | "updatedAt">) =>
    idbPut("queue_state", { ...q, id: "current", updatedAt: Date.now() }),
  savePreferences: (p: UserPreferences) => idbPut("preferences", { ...p, id: "prefs" }),
  exportBackup: async () => {
    const snap = await loadInitialLibrarySnapshot();
    return JSON.stringify(
      {
        version: 2,
        exportedAt: new Date().toISOString(),
        app: "Infinity Stream",
        tracks: snap.tracks,
        favoriteIds: snap.favoriteIds,
        playlists: snap.playlists,
        events: snap.events,
        searchHistory: snap.searchHistory,
        preferences: snap.preferences,
      },
      null,
      2,
    );
  },
  importBackup: async (rawJson: string) => {
    const parsed = JSON.parse(rawJson) as {
      tracks?: Track[];
      favoriteIds?: string[];
      playlists?: Playlist[];
      events?: ListeningEvent[];
      searchHistory?: string[];
      preferences?: UserPreferences;
    };
    if (!parsed || typeof parsed !== "object") throw new Error("Invalid backup file.");
    await Promise.all([
      ...(parsed.tracks ?? []).map((t) => idbPut("tracks", t)),
      ...(parsed.favoriteIds ?? []).map((id) => idbPut("favorites", { songId: id, addedAt: Date.now() })),
      ...(parsed.playlists ?? []).map((p) => idbPut("playlists", p)),
      ...(parsed.events ?? []).map((e) => idbPut("listening_events", e)),
      ...(parsed.searchHistory ?? []).map((q) => idbPut("search_history", { query: q, timestamp: Date.now() })),
      ...(parsed.preferences ? [idbPut("preferences", { ...parsed.preferences, id: "prefs" })] : []),
    ]);
  },
};
