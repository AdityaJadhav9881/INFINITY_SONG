"use client";

import { useRef, useState } from "react";
import {
  ArrowLeft,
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
import {
  EQ_BAND_LABELS,
  EQ_PRESETS,
  computePreampHeadroomDb,
  resolveEqGains,
  type EqGainsTuple,
} from "@/lib/audioEffects";
import { saveCustomFirebaseConfig } from "@/lib/firebaseSync";
import type { AudioQuality, EqualizerPresetName, ThemeMode } from "@/lib/types";

const LANGUAGES = ["English", "Hindi", "Marathi", "Punjabi", "Tamil", "Telugu", "Spanish", "Korean", "Japanese"];

export default function SettingsScreen({ onBack }: { onBack?: () => void }) {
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
    <div className="space-y-6 pb-48">
      <div className="flex items-start gap-3 pt-2">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Go back"
            className="mf-glass mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--mf-text-secondary)] transition hover:text-[var(--mf-text)]"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
        )}
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Settings</h1>
          <p className="mt-1 text-xs text-[var(--mf-text-secondary)]">
            Audio quality, self-healing YouTube engine, cloud sync &amp; PWA controls
          </p>
        </div>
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

          <div className="flex flex-col gap-3 rounded-2xl bg-white/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="flex items-start gap-1.5 text-xs font-bold leading-snug">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span>{diagnostics?.lastHealResult || "Healthy"}</span>
              </p>
              <p className="text-[11px] leading-relaxed text-[var(--mf-text-secondary)]">
                Resolved {diagnostics?.resolvedCount ?? 0} streams · Bot-heals triggered:{" "}
                {diagnostics?.botHealTriggeredCount ?? 0}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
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
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-bold">Stream &amp; Download Quality</p>
              <p className="text-[11px] text-[var(--mf-text-secondary)]">
                {webControl.forceAudioQuality
                  ? `Locked to ${effectiveAudioQuality} by Infinity Master`
                  : "Controls bitrate & codec priority for exact matched streams"}
              </p>
            </div>
            <select
              aria-label="Stream and download audio quality"
              disabled={webControl.forceAudioQuality}
              value={effectiveAudioQuality}
              onChange={(e) => void updatePreferences({ audioQuality: e.target.value as AudioQuality })}
              className="w-full rounded-xl border border-[var(--mf-border)] bg-[var(--mf-dialog)] px-3 py-2 text-xs font-bold outline-none disabled:opacity-60 sm:w-auto"
            >
              <option value="Low">Low (~50k Data Saver)</option>
              <option value="Medium">Medium (128k AAC)</option>
              <option value="High">High (160k Clarity)</option>
              <option value="Lossless">Lossless (Studio Bitrate)</option>
            </select>
          </div>

          <div className="space-y-3 rounded-2xl bg-white/5 p-3.5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-bold">5-Band Studio Equalizer</p>
                <p className="text-[11px] text-[var(--mf-text-secondary)]">
                  {!isFeatureEnabled("equalizer")
                    ? "Equalizer disabled by Infinity Master"
                    : "Anti-clipping auto-preamp + playback buffer (zero background distortion)"}
                </p>
              </div>
              {(() => {
                const activeGains = resolveEqGains(
                  preferences.equalizerPreset,
                  preferences.customEqGains,
                );
                const preampDb = computePreampHeadroomDb(activeGains);
                return (
                  <span className="w-fit shrink-0 rounded-full bg-[var(--mf-accent)]/15 px-3 py-1 text-[10px] font-bold text-[var(--mf-accent)]">
                    {preampDb < 0
                      ? `Auto-Preamp ${preampDb.toFixed(1)} dB · Clean`
                      : "Hardware Offload · Flat"}
                  </span>
                );
              })()}
            </div>

            {/* Preset Selector Pills */}
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(EQ_PRESETS) as EqualizerPresetName[]).map((key) => {
                const selected = preferences.equalizerPreset === key;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={!isFeatureEnabled("equalizer")}
                    onClick={() => {
                      const presetGains =
                        key === "CUSTOM"
                          ? resolveEqGains("CUSTOM", preferences.customEqGains)
                          : EQ_PRESETS[key].gains;
                      void updatePreferences({
                        equalizerPreset: key,
                        ...(key === "CUSTOM" ? { customEqGains: presetGains } : {}),
                      });
                    }}
                    className={`rounded-xl px-3 py-1.5 text-[11px] font-bold transition disabled:opacity-50 ${
                      selected
                        ? "bg-[var(--mf-accent)] text-white shadow-sm"
                        : "bg-white/8 text-[var(--mf-text-secondary)] hover:bg-white/15 hover:text-[var(--mf-text)]"
                    }`}
                  >
                    {EQ_PRESETS[key].label}
                  </button>
                );
              })}
            </div>

            {/* 5-Band Sliders (-8 dB to +8 dB) */}
            {(() => {
              const activeGains = resolveEqGains(
                preferences.equalizerPreset,
                preferences.customEqGains,
              );
              return (
                <div className="space-y-2.5 pt-1">
                  {EQ_BAND_LABELS.map((bandLabel, idx) => {
                    const val = activeGains[idx];
                    return (
                      <div key={bandLabel} className="grid grid-cols-[56px_1fr_52px] items-center gap-3">
                        <span className="text-[11px] font-semibold text-[var(--mf-text-secondary)]">
                          {bandLabel}
                        </span>
                        <input
                          type="range"
                          min={-8}
                          max={8}
                          step={0.5}
                          disabled={!isFeatureEnabled("equalizer")}
                          aria-label={`${bandLabel} equalizer band`}
                          value={val}
                          onChange={(e) => {
                            const nextGains = [...activeGains] as EqGainsTuple;
                            nextGains[idx] = Number(e.target.value);
                            void updatePreferences({
                              equalizerPreset: "CUSTOM",
                              customEqGains: nextGains,
                            });
                          }}
                          className="h-1.5 w-full cursor-pointer accent-[var(--mf-accent)] disabled:opacity-50"
                        />
                        <span className="text-right font-mono text-[11px] font-bold text-[var(--mf-text)]">
                          {val > 0 ? `+${val}` : val} dB
                        </span>
                      </div>
                    );
                  })}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        void updatePreferences({
                          volumeNormalization: !preferences.volumeNormalization,
                        })
                      }
                      className="inline-flex items-center gap-2 rounded-xl border border-[var(--mf-border)] px-3 py-1.5 text-[11px] font-bold hover:bg-white/10"
                    >
                      <span>Gentle Leveling:</span>
                      <span
                        className={
                          preferences.volumeNormalization
                            ? "text-emerald-400"
                            : "text-[var(--mf-text-tertiary)]"
                        }
                      >
                        {preferences.volumeNormalization ? "ON" : "OFF"}
                      </span>
                    </button>
                    {preferences.equalizerPreset !== "NORMAL" && (
                      <button
                        type="button"
                        onClick={() =>
                          void updatePreferences({
                            equalizerPreset: "NORMAL",
                            customEqGains: [0, 0, 0, 0, 0],
                          })
                        }
                        className="rounded-xl border border-[var(--mf-border)] px-3 py-1.5 text-[11px] font-bold text-[var(--mf-text-secondary)] hover:bg-white/10"
                      >
                        Reset Flat
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>

          <button
            type="button"
            onClick={() =>
              void updatePreferences({ autoDownloadLiked: !preferences.autoDownloadLiked })
            }
            className="flex w-full items-center justify-between rounded-2xl bg-white/5 px-3.5 py-2.5 text-left"
          >
            <div>
              <p className="text-xs font-bold">Auto-Download Liked Tracks</p>
              <p className="text-[11px] text-[var(--mf-text-secondary)]">
                Save favorites offline automatically
              </p>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                preferences.autoDownloadLiked
                  ? "bg-emerald-500/20 text-emerald-400"
                  : "bg-white/10 text-[var(--mf-text-tertiary)]"
              }`}
            >
              {preferences.autoDownloadLiked ? "ON" : "OFF"}
            </span>
          </button>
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
