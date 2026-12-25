"use client";

import { useState } from "react";
import { Ban, LogOut, RefreshCw, ShieldAlert, Wrench } from "lucide-react";
import { useMusic } from "@/context/MusicContext";

export function AccessRevokedScreen() {
  const { webControl, cloudUser, webDeviceId, refreshMasterState, signOutGoogle } = useMusic();
  const [checking, setChecking] = useState(false);

  const recheck = async () => {
    setChecking(true);
    try {
      await refreshMasterState();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[var(--mf-bg)] px-5 py-8 text-center">
      <div className="mf-aura-backdrop" />
      <div className="mf-glass-high relative z-10 w-full max-w-md rounded-3xl p-7">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-rose-500/15 text-rose-400">
          <Ban className="h-8 w-8" />
        </div>
        <h1 className="mt-4 text-2xl font-extrabold tracking-tight">Access Revoked</h1>
        <p className="mt-2 text-xs leading-relaxed text-[var(--mf-text-secondary)]">
          {webControl.blockedMessage ||
            "Your account or device has been disabled by an administrator."}
        </p>

        <div className="mt-4 rounded-2xl border border-[var(--mf-border)] bg-white/5 p-3 text-left text-[11px] text-[var(--mf-text-secondary)]">
          {cloudUser?.email && <p>Account: {cloudUser.email}</p>}
          <p className="truncate font-mono">Client ID: {webDeviceId || "unknown"}</p>
        </div>

        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            disabled={checking}
            onClick={() => void recheck()}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-[var(--mf-accent)] px-4 py-2.5 text-xs font-extrabold text-white disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`} />
            Check Status
          </button>
          {cloudUser && (
            <button
              type="button"
              onClick={() => void signOutGoogle()}
              className="inline-flex items-center gap-1.5 rounded-2xl border border-[var(--mf-border)] bg-white/5 px-4 py-2.5 text-xs font-bold"
            >
              <LogOut className="h-3.5 w-3.5" />
              Switch Account
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function MaintenanceScreen() {
  const { webControl, refreshMasterState } = useMusic();
  const [checking, setChecking] = useState(false);

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-[var(--mf-bg)] px-5 py-8 text-center">
      <div className="mf-aura-backdrop" />
      <div className="mf-glass-high relative z-10 w-full max-w-md rounded-3xl p-7">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-amber-500/15 text-amber-400">
          <Wrench className="h-8 w-8" />
        </div>
        <h1 className="mt-4 text-2xl font-extrabold tracking-tight">Scheduled Maintenance</h1>
        <p className="mt-2 text-xs leading-relaxed text-[var(--mf-text-secondary)]">
          {webControl.maintenanceMessage ||
            "We're performing maintenance. Please check back in a few minutes."}
        </p>
        <button
          type="button"
          disabled={checking}
          onClick={async () => {
            setChecking(true);
            try {
              await refreshMasterState();
            } finally {
              setChecking(false);
            }
          }}
          className="mt-5 inline-flex items-center gap-1.5 rounded-2xl bg-[var(--mf-accent)] px-5 py-2.5 text-xs font-extrabold text-white disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`} />
          Check Again
        </button>
      </div>
    </div>
  );
}

export function ForceUpdateScreen({ minVersion }: { minVersion: string }) {
  const [updating, setUpdating] = useState(false);

  const handleHardRefresh = async () => {
    setUpdating(true);
    try {
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // Reload anyway
    }
    window.location.reload();
  };

  return (
    <div className="fixed inset-0 z-[78] flex items-center justify-center bg-[var(--mf-bg)] px-5 py-8 text-center">
      <div className="mf-aura-backdrop" />
      <div className="mf-glass-high relative z-10 w-full max-w-md rounded-3xl p-7">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[var(--mf-accent)]/20 text-[var(--mf-accent)]">
          <ShieldAlert className="h-8 w-8" />
        </div>
        <h1 className="mt-4 text-2xl font-extrabold tracking-tight">Update Required</h1>
        <p className="mt-2 text-xs leading-relaxed text-[var(--mf-text-secondary)]">
          Infinity Master requires version <strong className="text-[var(--mf-text)]">{minVersion}</strong> or
          newer. Refresh now to load the latest version cleanly.
        </p>
        <button
          type="button"
          disabled={updating}
          onClick={() => void handleHardRefresh()}
          className="mt-5 inline-flex items-center gap-1.5 rounded-2xl bg-[var(--mf-accent)] px-5 py-2.5 text-xs font-extrabold text-white disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${updating ? "animate-spin" : ""}`} />
          Update & Reload
        </button>
      </div>
    </div>
  );
}
