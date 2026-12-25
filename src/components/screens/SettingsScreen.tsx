"use client";

import { useRef, useState } from "react";
import {
  Cloud,
  Cpu,
  Download,
  ExternalLink,
  Languages,
  Loader2,
  LogOut,
  Mail,
  Palette,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Smartphone,
  Upload,
} from "lucide-react";
import { useMusic } from "@/context/MusicContext";
import { EQ_PRESETS } from "@/lib/audioEffects";
import { saveCustomFirebaseConfig } from "@/lib/firebaseSync";
import type { AudioQuality, EqualizerPresetName, ThemeMode } from "@/lib/types";

const LANGUAGES = ["English", "Hindi", "Marathi", "Punjabi", "Tamil", "Telugu", "Spanish", "Korean", "Japanese"];

export default function SettingsScreen() {
  const {
    preferences,
    updatePreferences,
    diagnostics,
    selfHealing,
    triggerSelfHeal,
    refreshDiagnostics,
    cloudUser,
    firebaseConfigured,
    signInWithGoogle,
    signOutGoogle,
    canInstallPwa,
    installPwa,
    exportBackup,
    importBackup,
    pushNotification,
    webControl,
    effectiveAudioQuality,
    isFeatureEnabled,
    masterConnected,
    refreshMasterState,
  } = useMusic();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fbConfigOpen, setFbConfigOpen] = useState(false);
  const [fbJsonDraft, setFbJsonDraft] = useState("");

  const toggleLanguage = (lang: string) => {
    const exists = preferences.searchLanguages.includes(lang);
    const next = exists
      ? preferences.searchLanguages.length > 1
        ? preferences.searchLanguages.filter((l) => l !== lang)
        : preferences.searchLanguages
      : [...preferences.searchLanguages, lang];
    void updatePreferences({ searchLanguages: next });
  };

  const handleExport = async () => {
    try {
      const json = await exportBackup();
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `infinity-stream-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      pushNotification("Backup Exported", "Saved full library, playlists & history JSON.", "SUCCESS");
    } catch (err) {
      pushNotification(
        "Backup Export Failed",
        err instanceof Error ? err.message : "Could not export library backup.",
        "ERROR",
      );
    }
  };

  const handleSaveFirebaseJson = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const parsed = JSON.parse(fbJsonDraft) as Record<string, string>;
      if (!parsed.apiKey || !parsed.projectId) throw new Error("Needs apiKey & projectId");
      saveCustomFirebaseConfig(parsed);
      setFbConfigOpen(false);
      window.location.reload();
    } catch (err) {
      pushNotification(
        "Invalid Firebase JSON",
        err instanceof Error ? err.message : "Could not parse config",
        "ERROR",
      );
    }
  };

  return (
    <div className="space-y-6 pb-44">
      <div className="pt-2">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Settings</h1>
        <p className="mt-1 text-xs text-[var(--mf-text-secondary)]">
          Audio effects, self-healing YouTube engine, cloud sync & PWA controls
        </p>
      </div>

      {/* PWA Install Card */}
      {canInstallPwa && (
        <div className="mf-glass flex items-center justify-between gap-3 rounded-3xl border-[var(--mf-accent)]/40 bg-[var(--mf-accent)]/10 p-4">
          <div className="flex items-center gap-3">
            <Smartphone className="h-5 w-5 text-[var(--mf-accent)]" />
            <div>
              <p className="text-xs font-extrabold">Install Infinity Stream App</p>
              <p className="text-[11px] text-[var(--mf-text-secondary)]">
                Install as a standalone dark-aura desktop or mobile PWA app
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void installPwa()}
            className="rounded-2xl bg-[var(--mf-accent)] px-4 py-2 text-xs font-extrabold text-white"
          >
            Install
          </button>
        </div>
      )}

      {/* YouTube Anti-Bot & Self-Heal Repository Engine */}
      <section className="space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-[var(--mf-text-secondary)] uppercase">
          <Cpu className="h-4 w-4 text-[var(--mf-accent)]" />
          <span>YouTube Anti-Bot & Self-Heal Engine</span>
        </div>

        <div className="mf-glass space-y-3 rounded-3xl p-4">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-2xl bg-white/5 p-2.5">
              <p className="text-[10px] text-[var(--mf-text-tertiary)] uppercase">Active Client</p>
              <p className="mt-0.5 text-xs font-extrabold text-emerald-400">
                {diagnostics?.activeClient || "VISIONOS"}
              </p>
            </div>
            <div className="rounded-2xl bg-white/5 p-2.5">
              <p className="text-[10px] text-[var(--mf-text-tertiary)] uppercase">yt-dlp Latest</p>
              <p className="mt-0.5 truncate text-xs font-bold">
                {diagnostics?.ytDlpLatestVersion || "Checking…"}
              </p>
            </div>
            <div className="rounded-2xl bg-white/5 p-2.5">
              <p className="text-[10px] text-[var(--mf-text-tertiary)] uppercase">YouTube.js</p>
              <p className="mt-0.5 truncate text-xs font-bold">
                {diagnostics?.youtubeJsVersion || "18.3.0"}
              </p>
            </div>
            <div className="rounded-2xl bg-white/5 p-2.5">
              <p className="text-[10px] text-[var(--mf-text-tertiary)] uppercase">Player Hash</p>
              <p className="mt-0.5 truncate font-mono text-xs font-bold">
                {diagnostics?.playerHash || "default"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/5 px-3.5 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-xs font-bold">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span>{diagnostics?.lastHealResult || "Healthy"}</span>
              </p>
              <p className="text-[11px] text-[var(--mf-text-secondary)]">
                Resolved {diagnostics?.resolvedCount ?? 0} streams · Bot-heals triggered:{" "}
                {diagnostics?.botHealTriggeredCount ?? 0}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void refreshDiagnostics()}
                className="rounded-xl border border-[var(--mf-border)] px-3 py-1.5 text-xs font-bold hover:bg-white/10"
              >
                Status
              </button>
              <button
                type="button"
                disabled={selfHealing || !isFeatureEnabled("self_heal")}
                onClick={() => void triggerSelfHeal()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--mf-accent)] px-3.5 py-1.5 text-xs font-extrabold text-white disabled:opacity-60"
              >
                {selfHealing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                {isFeatureEnabled("self_heal") ? "Self-Heal from YT Repo" : "Paused by Master"}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Appearance */}
      <section className="space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-[var(--mf-text-secondary)] uppercase">
          <Palette className="h-4 w-4 text-[var(--mf-accent)]" />
          <span>Appearance</span>
        </div>
        <div className="mf-glass grid grid-cols-3 gap-2 rounded-3xl p-3">
          {(["dark", "light", "system"] as ThemeMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => void updatePreferences({ themeMode: m })}
              className={`rounded-2xl py-2.5 text-xs font-bold capitalize transition ${
                preferences.themeMode === m
                  ? "bg-[var(--mf-accent)] text-white"
                  : "bg-white/5 text-[var(--mf-text-secondary)]"
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </section>

      {/* Audio Engine & Equalizer */}
      <section className="space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-[var(--mf-text-secondary)] uppercase">
          <Sliders className="h-4 w-4 text-[var(--mf-accent)]" />
          <span>Audio Engine & Playback</span>
        </div>

        <div className="mf-glass space-y-3 rounded-3xl p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold">Stream & Download Quality</p>
              <p className="text-[11px] text-[var(--mf-text-secondary)]">
                {webControl.forceAudioQuality
                  ? `Locked to ${effectiveAudioQuality} by Infinity Master`
                  : "Controls bitrate/itag ranking"}
              </p>
            </div>
            <select
              aria-label="Stream and download audio quality"
              disabled={webControl.forceAudioQuality}
              value={effectiveAudioQuality}
              onChange={(e) => void updatePreferences({ audioQuality: e.target.value as AudioQuality })}
              className="rounded-xl border border-[var(--mf-border)] bg-[var(--mf-dialog)] px-3 py-1.5 text-xs font-bold outline-none disabled:opacity-60"
            >
              <option value="Low">Low (~50k Data Saver)</option>
              <option value="Medium">Medium (128k AAC)</option>
              <option value="High">High (160k Clarity)</option>
              <option value="Lossless">Lossless (320k Studio AAC)</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold">5-Band Equalizer Preset</p>
              <p className="text-[11px] text-[var(--mf-text-secondary)]">
                {isFeatureEnabled("equalizer")
                  ? "Real-time Web Audio filter curve"
                  : "Equalizer disabled by Infinity Master"}
              </p>
            </div>
            <select
              disabled={!isFeatureEnabled("equalizer")}
              value={preferences.equalizerPreset}
              onChange={(e) =>
                void updatePreferences({ equalizerPreset: e.target.value as EqualizerPresetName })
              }
              className="rounded-xl border border-[var(--mf-border)] bg-[var(--mf-dialog)] px-3 py-1.5 text-xs font-bold outline-none disabled:opacity-60"
            >
              {(Object.keys(EQ_PRESETS) as EqualizerPresetName[]).map((k) => (
                <option key={k} value={k}>
                  {EQ_PRESETS[k].label}
                </option>
              ))}
            </select>
          </div>

          {[
            {
              label: "Skip Silence",
              desc: "Accelerates past dead air automatically",
              val: preferences.skipSilence,
              key: "skipSilence" as const,
            },
            {
              label: "Volume Normalization",
              desc: "Dynamic loudness leveling across tracks",
              val: preferences.volumeNormalization,
              key: "volumeNormalization" as const,
            },
            {
              label: "Auto-Download Liked Tracks",
              desc: "Save favorites offline automatically",
              val: preferences.autoDownloadLiked,
              key: "autoDownloadLiked" as const,
            },
          ].map((row) => (
            <button
              key={row.key}
              type="button"
              onClick={() => void updatePreferences({ [row.key]: !row.val })}
              className="flex w-full items-center justify-between rounded-2xl bg-white/5 px-3.5 py-2.5 text-left"
            >
              <div>
                <p className="text-xs font-bold">{row.label}</p>
                <p className="text-[11px] text-[var(--mf-text-secondary)]">{row.desc}</p>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                  row.val ? "bg-emerald-500/20 text-emerald-400" : "bg-white/10 text-[var(--mf-text-tertiary)]"
                }`}
              >
                {row.val ? "ON" : "OFF"}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Search & Trending Languages */}
      <section className="space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-[var(--mf-text-secondary)] uppercase">
          <Languages className="h-4 w-4 text-[var(--mf-accent)]" />
          <span>Discovery Languages</span>
        </div>
        <div className="mf-glass flex flex-wrap gap-2 rounded-3xl p-4">
          {LANGUAGES.map((lang) => {
            const active = preferences.searchLanguages.includes(lang);
            return (
              <button
                key={lang}
                type="button"
                onClick={() => toggleLanguage(lang)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  active
                    ? "bg-[var(--mf-accent)] text-white"
                    : "bg-white/5 text-[var(--mf-text-secondary)]"
                }`}
              >
                {lang}
              </button>
            );
          })}
        </div>
      </section>

      {/* Firebase Cross-Device Sync & Infinity Master Status */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-xs font-bold tracking-wider text-[var(--mf-text-secondary)] uppercase">
          <div className="flex items-center gap-2">
            <Cloud className="h-4 w-4 text-[var(--mf-accent)]" />
            <span>Account, Cloud Sync &amp; Master</span>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
              masterConnected
                ? "bg-emerald-500/15 text-emerald-400"
                : "bg-amber-500/15 text-amber-300"
            }`}
          >
            {masterConnected ? "Master Connected" : "Master Standby"}
          </span>
        </div>
        <div className="mf-glass space-y-3 rounded-3xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/5 p-3">
            <div>
              <p className="text-xs font-bold">
                {cloudUser
                  ? `Signed in as ${cloudUser.displayName || cloudUser.email}`
                  : firebaseConfigured
                    ? "Sign in with Google for cross-device sync"
                    : "IndexedDB Offline-First Active"}
              </p>
              <p className="text-[11px] text-[var(--mf-text-secondary)]">
                {cloudUser
                  ? `${cloudUser.email || cloudUser.uid} · Live Firestore sync active`
                  : firebaseConfigured
                    ? "Firestore library, playlists & favorites mirror live"
                    : "Optional: attach Firebase Web Config JSON to enable Google Firestore sync"}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void refreshMasterState()}
                className="rounded-xl border border-[var(--mf-border)] px-3 py-1.5 text-xs font-bold hover:bg-white/10"
              >
                Sync Master
              </button>
              {firebaseConfigured ? (
                cloudUser ? (
                  <button
                    type="button"
                    onClick={() => void signOutGoogle()}
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--mf-border)] px-3 py-1.5 text-xs font-bold"
                  >
                    <LogOut className="h-3.5 w-3.5" /> Sign Out
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void signInWithGoogle()}
                    className="rounded-xl bg-[var(--mf-accent)] px-3.5 py-1.5 text-xs font-bold text-white"
                  >
                    Sign In Google
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={() => setFbConfigOpen((v) => !v)}
                  className="rounded-xl border border-[var(--mf-border)] px-3 py-1.5 text-xs font-bold"
                >
                  Add Firebase Config
                </button>
              )}
            </div>
          </div>

          {fbConfigOpen && (
            <form onSubmit={handleSaveFirebaseJson} className="space-y-2 rounded-2xl bg-white/5 p-3">
              <textarea
                rows={4}
                value={fbJsonDraft}
                onChange={(e) => setFbJsonDraft(e.target.value)}
                placeholder='{"apiKey":"...","authDomain":"...","projectId":"..."}'
                className="w-full rounded-xl border border-[var(--mf-border)] bg-black/30 p-2 font-mono text-[11px] outline-none"
              />
              <button
                type="submit"
                className="rounded-xl bg-[var(--mf-accent)] px-4 py-1.5 text-xs font-bold text-white"
              >
                Save & Enable Cloud Sync
              </button>
            </form>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleExport()}
              className="inline-flex items-center gap-1.5 rounded-2xl border border-[var(--mf-border)] bg-white/5 px-4 py-2 text-xs font-bold hover:bg-white/10"
            >
              <Download className="h-3.5 w-3.5 text-[var(--mf-accent)]" /> Export Backup JSON
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-2xl border border-[var(--mf-border)] bg-white/5 px-4 py-2 text-xs font-bold hover:bg-white/10"
            >
              <Upload className="h-3.5 w-3.5 text-cyan-400" /> Restore Backup
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                void file
                  .text()
                  .then((txt) => importBackup(txt))
                  .then(() =>
                    pushNotification("Restore Complete", "Library & playlists restored.", "SUCCESS"),
                  )
                  .catch((err) =>
                    pushNotification(
                      "Restore Failed",
                      err instanceof Error ? err.message : "Invalid file",
                      "ERROR",
                    ),
                  );
                e.target.value = "";
              }}
            />
          </div>
        </div>
      </section>

      {/* About & Links */}
      <div className="mf-glass flex flex-wrap items-center justify-between gap-3 rounded-3xl p-4 text-xs">
        <div>
          <p className="font-extrabold">Infinity Stream v2.0.0</p>
          <p className="text-[11px] text-[var(--mf-text-secondary)]">Music that feels</p>
        </div>
        <div className="flex gap-2">
          <a
            href="https://aditya-portfolio-nine-xi.vercel.app/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--mf-border)] px-3 py-1.5 font-semibold"
          >
            <ExternalLink className="h-3.5 w-3.5" /> Portfolio
          </a>
          <a
            href="mailto:adityajadhav0167@gmail.com"
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--mf-border)] px-3 py-1.5 font-semibold"
          >
            <Mail className="h-3.5 w-3.5" /> Contact
          </a>
        </div>
      </div>
    </div>
  );
}
