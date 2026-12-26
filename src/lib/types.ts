export type NavTab =
  | "home"
  | "search"
  | "podcasts"
  | "library"
  | "downloads"
  | "timemachine"
  | "galaxy"
  | "settings";

export type PlaybackStatus =
  | "IDLE"
  | "EXTRACTING"
  | "PREPARING"
  | "BUFFERING"
  | "PLAYING"
  | "PAUSED"
  | "RESTORING"
  | "FILLING_QUEUE"
  | "ERROR";

export type RepeatMode = "OFF" | "ALL" | "ONE";

export type EqualizerPresetName =
  | "NORMAL"
  | "BASS_BOOST"
  | "DEEP_BASS"
  | "VOCAL"
  | "ROCK"
  | "ELECTRONIC"
  | "TREBLE_BOOST"
  | "CUSTOM";

export type AudioQuality = "Low" | "Medium" | "High" | "Lossless";

export type ThemeMode = "dark" | "light" | "system";

export interface Track {
  songId: string;
  title: string;
  artist: string;
  artworkUrl: string;
  browseArtistId?: string;
  browseAlbumId?: string;
  durationText?: string;
  mediaKind?: "song" | "podcast";
  streamUrl?: string;
  showName?: string;
  showId?: string;
  feedUrl?: string;
  description?: string;
  publishedAt?: string;
  playCount: number;
  lastPlayedAt: number;
  addedAt: number;
  lastPlayedPositionMs: number;
  lastPlayedDurationMs: number;
}

export interface SearchResultItem {
  videoId: string;
  title: string;
  artist: string;
  thumbnailUrl: string;
  kind: "song" | "artist" | "album" | "playlist" | "podcast";
  browseId?: string;
  artistBrowseId?: string;
  albumBrowseId?: string;
  durationText?: string;
  streamUrl?: string;
  feedUrl?: string;
  showId?: string;
  showName?: string;
  description?: string;
  publishedAt?: string;
}

export interface PodcastShow {
  id: string;
  itunesId?: string;
  title: string;
  author: string;
  artworkUrl: string;
  feedUrl?: string;
  genre?: string;
  episodeCount?: number;
  description?: string;
}

export interface PodcastEpisode {
  id: string;
  title: string;
  showTitle: string;
  showId: string;
  artworkUrl: string;
  streamUrl: string;
  durationText?: string;
  durationSec?: number;
  publishedAt?: string;
  description?: string;
}

export interface SubscribedPodcast {
  id: string;
  itunesId?: string;
  title: string;
  author: string;
  artworkUrl: string;
  feedUrl?: string;
  genre?: string;
  subscribedAt: number;
}

export interface Playlist {
  id: string;
  name: string;
  trackIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface ListeningEvent {
  id: string;
  songId: string;
  title: string;
  artist: string;
  artworkUrl: string;
  eventType: "START" | "PAUSE" | "COMPLETE" | "SKIP" | "ERROR";
  positionMs: number;
  durationMs: number;
  timestamp: number;
}

export interface OfflineTrackMeta {
  songId: string;
  title: string;
  artist: string;
  artworkUrl: string;
  sizeBytes: number;
  mimeType: string;
  downloadedAt: number;
  quality: AudioQuality;
}

export interface DownloadJob {
  songId: string;
  title: string;
  artist: string;
  artworkUrl: string;
  status: "QUEUED" | "DOWNLOADING" | "COMPLETED" | "FAILED" | "CANCELLED";
  progress: number;
  speedBps: number;
  totalBytes: number;
  downloadedBytes: number;
  error?: string;
}

export interface AlbumSummary {
  browseId: string;
  title: string;
  thumbnailUrl: string;
  artist: string;
}

export interface ArtistPageData {
  browseId: string;
  name: string;
  thumbnailUrl: string;
  description?: string;
  songs: SearchResultItem[];
  albums: AlbumSummary[];
}

export interface AlbumPageData {
  browseId: string;
  title: string;
  artist: string;
  thumbnailUrl: string;
  year?: string;
  tracks: SearchResultItem[];
}

export interface LyricsPayload {
  songId: string;
  plainText: string | null;
  syncedLrc: string | null;
  source: string;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  type: "SUCCESS" | "ERROR" | "INFO";
  timestamp: number;
}

export interface UserPreferences {
  themeMode: ThemeMode;
  searchLanguages: string[];
  skipSilence: boolean;
  volumeNormalization: boolean;
  equalizerPreset: EqualizerPresetName;
  customEqGains?: [number, number, number, number, number];
  audioQuality: AudioQuality;
  autoDownloadLiked: boolean;
  podcastSpeed?: number;
  userName: string;
  howDidYouHear: string;
  onboardingDone: boolean;
}

export interface EngineDiagnostics {
  engineName: string;
  activeClient: string;
  clientVersion: string;
  playerHash: string;
  signatureTimestamp: number | null;
  visitorDataPresent: boolean;
  ytDlpLatestVersion: string;
  youtubeJsVersion: string;
  lastSelfHealAt: number | null;
  lastHealResult: string;
  resolvedCount: number;
  botHealTriggeredCount: number;
  cacheEntries: number;
  relayStatus?: string;
}

export type WebAnnouncementLevel = "info" | "warning" | "critical";

export interface WebFeatureFlag {
  key: string;
  enabled: boolean;
  description: string;
}

export interface WebControlState {
  maintenanceMode: boolean;
  maintenanceMessage: string;
  announcement: string;
  announcementLevel: WebAnnouncementLevel;
  requireLogin: boolean;
  allowSignup: boolean;
  featureFlags: WebFeatureFlag[];
  audioQuality: AudioQuality;
  forceAudioQuality: boolean;
  engineEnabled: boolean;
  analyticsEnabled: boolean;
  blockedMessage: string;
  minSupportedVersion: string;
  updatedAt: string | null;
  updatedBy: string | null;
}
