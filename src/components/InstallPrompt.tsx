"use client";

import { useState } from "react";
import { Download, X } from "lucide-react";
import { useMusic } from "@/context/MusicContext";

const DISMISS_STORAGE_KEY = "infinity_install_prompt_dismissed";

export default function InstallPrompt() {
  const { canInstallPwa, installPwa, currentTrack } = useMusic();
  const [dismissed, setDismissed] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.sessionStorage.getItem(DISMISS_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [installing, setInstalling] = useState(false);

  if (typeof window !== "undefined") {
    const isNative = Boolean(
      (window as unknown as { InfinityNative?: { isNativeApp?: () => boolean } }).InfinityNative?.isNativeApp?.(),
    );
    const isStandalone =
      isNative ||
      window.matchMedia?.("(display-mode: standalone)").matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    if (isStandalone) return null;
  }

  if (!canInstallPwa || dismissed) return null;

  const handleInstall = async () => {
    if (installing) return;
    setInstalling(true);
    try {
      await installPwa();
    } finally {
      setInstalling(false);
    }
  };

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISS_STORAGE_KEY, "1");
    } catch {
      // Ignore storage failures
    }
  };

  return (
    <div
      role="region"
      aria-label="Install Infinity Stream app"
      className={`fixed right-3 z-40 flex items-center gap-1.5 rounded-full border border-[var(--mf-border-strong)] bg-[var(--mf-dialog)] p-1.5 pl-2.5 text-[var(--mf-text)] shadow-xl backdrop-blur-md transition-all sm:right-6 ${
        currentTrack
          ? "bottom-[calc(9.6rem_+_var(--mf-safe-bottom))] md:bottom-[5.75rem]"
          : "bottom-[calc(5.2rem_+_var(--mf-safe-bottom))] md:bottom-6"
      }`}
    >
      <button
        type="button"
        onClick={() => void handleInstall()}
        disabled={installing}
        className="flex items-center gap-2 rounded-full bg-[var(--mf-accent)] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{installing ? "Installing…" : "Install App"}</span>
      </button>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss install prompt"
        className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--mf-text-secondary)] transition hover:bg-white/10 hover:text-[var(--mf-text)]"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
