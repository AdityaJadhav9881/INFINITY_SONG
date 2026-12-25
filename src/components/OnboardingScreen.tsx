"use client";

import { useState } from "react";
import {
  Check,
  ChevronRight,
  Download,
  ExternalLink,
  ListMusic,
  Mail,
  Sliders,
  Sparkles,
  Timer,
} from "lucide-react";
import { useMusic } from "@/context/MusicContext";

const HEAR_SUGGESTIONS = [
  "Friend or family",
  "YouTube",
  "Reddit",
  "GitHub",
  "Google Search",
  "Smart Chat",
];

const LANGUAGES = [
  "English",
  "Hindi",
  "Marathi",
  "Punjabi",
  "Tamil",
  "Telugu",
  "Spanish",
  "Korean",
  "Japanese",
];

export default function OnboardingScreen() {
  const { preferences, updatePreferences, pushNotification, refreshMasterState } = useMusic();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(preferences.userName || "");
  const [hear, setHear] = useState(preferences.howDidYouHear || "");
  const [skipSilence, setSkipSilence] = useState(preferences.skipSilence);
  const [volNorm, setVolNorm] = useState(preferences.volumeNormalization);
  const [autoDl, setAutoDl] = useState(preferences.autoDownloadLiked);
  const [langs, setLangs] = useState<string[]>(
    preferences.searchLanguages.length > 0 ? preferences.searchLanguages : ["English", "Hindi"],
  );

  const toggleLang = (lang: string) => {
    setLangs((prev) =>
      prev.includes(lang)
        ? prev.length > 1
          ? prev.filter((l) => l !== lang)
          : prev
        : [...prev, lang],
    );
  };

  const finishOnboarding = async () => {
    try {
      await updatePreferences({
        userName: name.trim() || "Listener",
        howDidYouHear: hear.trim() || "Direct",
        skipSilence,
        volumeNormalization: volNorm,
        autoDownloadLiked: autoDl,
        searchLanguages: langs,
        onboardingDone: true,
      });
      void refreshMasterState();
    } catch (err) {
      pushNotification(
        "Save Preferences Failed",
        err instanceof Error ? err.message : "Could not save onboarding settings.",
        "ERROR",
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[var(--mf-bg)] px-4 py-8">
      <div className="mf-aura-backdrop" />
      <div className="mf-glass relative z-10 w-full max-w-lg rounded-3xl p-6 shadow-2xl sm:p-8">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icons/icon-192.png" alt="Infinity Stream" className="h-10 w-10 rounded-xl" />
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-[var(--mf-text)]">
                Infinity Stream
              </h1>
              <p className="text-xs text-[var(--mf-text-secondary)]">Music that feels</p>
            </div>
          </div>
          <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-[var(--mf-accent)]">
            Step {step + 1} / 4
          </span>
        </div>

        {step === 0 && (
          <div className="space-y-4">
            <h2 className="text-2xl font-extrabold tracking-tight">Tell us about you</h2>
            <p className="text-sm text-[var(--mf-text-secondary)]">
              Personalize your greeting, feed mixes, and listening profile.
            </p>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--mf-text-secondary)]">
                Your Name
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Aditya"
                className="w-full rounded-2xl border border-[var(--mf-border)] bg-white/5 px-4 py-3 text-sm outline-none focus:border-[var(--mf-accent)]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--mf-text-secondary)]">
                How did you discover Infinity Stream?
              </label>
              <input
                value={hear}
                onChange={(e) => setHear(e.target.value)}
                placeholder="Friend, YouTube, GitHub..."
                className="w-full rounded-2xl border border-[var(--mf-border)] bg-white/5 px-4 py-2.5 text-sm outline-none focus:border-[var(--mf-accent)]"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {HEAR_SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setHear(s)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      hear === s
                        ? "bg-[var(--mf-accent)] text-black font-bold"
                        : "bg-white/5 text-[var(--mf-text-secondary)] hover:bg-white/10"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <h2 className="text-2xl font-extrabold tracking-tight">Built for pure sound</h2>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {[
                { icon: Download, title: "Offline listening", desc: "Save .m4a audio straight to your device" },
                { icon: ListMusic, title: "Infinite Mix", desc: "Queue fills seamlessly without repeating" },
                { icon: Sliders, title: "5-Band EQ & Audio", desc: "Real-time equalizer, loudness & visualizer" },
                { icon: Timer, title: "Sleep Timer", desc: "Drift off while playback fades & stops cleanly" },
              ].map((f) => (
                <div key={f.title} className="rounded-2xl border border-[var(--mf-border)] bg-white/5 p-3">
                  <f.icon className="mb-1.5 h-4 w-4 text-[var(--mf-accent)]" />
                  <p className="text-xs font-bold">{f.title}</p>
                  <p className="text-[11px] text-[var(--mf-text-secondary)]">{f.desc}</p>
                </div>
              ))}
            </div>
            <div className="space-y-2 pt-1">
              {[
                { label: "Skip Silence", desc: "Trim dead air automatically", checked: skipSilence, onToggle: () => setSkipSilence((v) => !v) },
                { label: "Volume Normalization", desc: "Keep track loudness balanced", checked: volNorm, onToggle: () => setVolNorm((v) => !v) },
                { label: "Auto-Download Favorites", desc: "Save liked songs for offline use", checked: autoDl, onToggle: () => setAutoDl((v) => !v) },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={opt.onToggle}
                  className="flex w-full items-center justify-between rounded-2xl border border-[var(--mf-border)] bg-white/5 px-4 py-2.5 text-left"
                >
                  <div>
                    <p className="text-xs font-bold">{opt.label}</p>
                    <p className="text-[11px] text-[var(--mf-text-secondary)]">{opt.desc}</p>
                  </div>
                  <div
                    className={`flex h-6 w-6 items-center justify-center rounded-full ${
                      opt.checked ? "bg-[var(--mf-accent)] text-black" : "bg-white/10 text-transparent"
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <h2 className="text-2xl font-extrabold tracking-tight">Music Languages</h2>
            <p className="text-sm text-[var(--mf-text-secondary)]">
              Choose the languages for your Trending chart & discovery feed.
            </p>
            <div className="flex flex-wrap gap-2">
              {LANGUAGES.map((lang) => {
                const selected = langs.includes(lang);
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => toggleLang(lang)}
                    className={`rounded-2xl border px-4 py-2 text-xs font-bold transition ${
                      selected
                        ? "border-[var(--mf-accent)] bg-[var(--mf-accent)]/20 text-[var(--mf-text)]"
                        : "border-[var(--mf-border)] bg-white/5 text-[var(--mf-text-secondary)]"
                    }`}
                  >
                    {lang}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--mf-accent)]/20 text-[var(--mf-accent)]">
              <Sparkles className="h-7 w-7" />
            </div>
            <h2 className="text-2xl font-extrabold tracking-tight">
              Ready to feel the music{name.trim() ? `, ${name.trim()}` : ""}?
            </h2>
            <p className="text-sm text-[var(--mf-text-secondary)]">
              Zero ads, live Web Audio visualizer, Time Machine history, Music Galaxy graph, and self-healing YouTube extraction.
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              <a
                href="https://aditya-portfolio-nine-xi.vercel.app/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--mf-border)] bg-white/5 px-3 py-1.5 text-xs font-semibold hover:bg-white/10"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Portfolio
              </a>
              <a
                href="mailto:adityajadhav0167@gmail.com"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--mf-border)] bg-white/5 px-3 py-1.5 text-xs font-semibold hover:bg-white/10"
              >
                <Mail className="h-3.5 w-3.5" /> Developer Contact
              </a>
            </div>
          </div>
        )}

        <div className="mt-7 flex items-center justify-between gap-3">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s - 1)}
              className="rounded-2xl border border-[var(--mf-border)] px-4 py-2.5 text-xs font-bold text-[var(--mf-text-secondary)] hover:bg-white/5"
            >
              Back
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void finishOnboarding()}
              className="rounded-2xl px-3 py-2 text-xs font-semibold text-[var(--mf-text-tertiary)] hover:text-[var(--mf-text)]"
            >
              Skip setup
            </button>
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-[var(--mf-accent)] px-5 py-2.5 text-xs font-extrabold text-white shadow-lg shadow-indigo-500/25 transition hover:brightness-110"
            >
              Next <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void finishOnboarding()}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-[var(--mf-accent)] px-6 py-2.5 text-xs font-extrabold text-white shadow-lg shadow-indigo-500/25 transition hover:brightness-110"
            >
              Start Listening <ChevronRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
