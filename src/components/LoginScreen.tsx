"use client";

import { useState } from "react";
import { Loader2, Lock, Mail, Sparkles, User as UserIcon } from "lucide-react";
import { useMusic } from "@/context/MusicContext";

export default function LoginScreen() {
  const {
    firebaseConfigured,
    webControl,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
  } = useMusic();

  const [mode, setMode] = useState<"signin" | "signup" | "reset">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (mode === "reset") {
        await sendPasswordReset(email);
        setNotice("Password reset email sent. Check your inbox.");
        setMode("signin");
      } else if (mode === "signup") {
        if (!webControl.allowSignup) {
          throw new Error("New sign-ups are currently paused by the administrator.");
        }
        await signUpWithEmail(email, password, name);
      } else {
        await signInWithEmail(email, password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google Sign-In failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[var(--mf-bg)] px-4 py-8">
      <div className="mf-aura-backdrop" />

      <div className="mf-glass-high relative z-10 w-full max-w-md rounded-3xl p-6 sm:p-8">
        <div className="flex flex-col items-center text-center">
          <div className="relative mb-3">
            <div className="absolute -inset-3 rounded-3xl bg-gradient-to-br from-[var(--mf-accent)]/40 to-[var(--mf-tertiary)]/30 blur-xl" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/icons/icon-192.png"
              alt="Infinity Stream"
              className="relative h-16 w-16 rounded-2xl border border-white/20 shadow-2xl"
            />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight">Infinity Stream</h1>
          <p className="mt-1 text-xs font-semibold tracking-wider text-[var(--mf-accent)] uppercase">
            Sign in required · Managed by Infinity Master
          </p>
        </div>

        {webControl.announcement && (
          <div className="mt-4 rounded-2xl border border-[var(--mf-accent)]/35 bg-[var(--mf-accent)]/12 px-3.5 py-2.5 text-center text-xs text-[var(--mf-text)]">
            {webControl.announcement}
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-2xl border border-rose-500/35 bg-rose-500/12 px-3.5 py-2.5 text-xs text-rose-400">
            {error}
          </div>
        )}
        {notice && (
          <div className="mt-4 rounded-2xl border border-emerald-500/35 bg-emerald-500/12 px-3.5 py-2.5 text-xs text-emerald-400">
            {notice}
          </div>
        )}

        {!firebaseConfigured ? (
          <div className="mt-5 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-center text-xs text-[var(--mf-text-secondary)]">
            <p className="font-bold text-amber-400">Authentication Unavailable</p>
            <p className="mt-1">
              Sign-in is not configured on this server yet. Please contact the administrator.
            </p>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGoogle()}
              className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-[var(--mf-accent)] to-indigo-500 px-4 py-3 text-xs font-extrabold text-white shadow-lg shadow-indigo-500/25 transition hover:brightness-110 disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              Continue with Google
            </button>

            <div className="flex items-center gap-3 text-[11px] text-[var(--mf-text-tertiary)]">
              <div className="h-px flex-1 bg-white/10" />
              <span>or use email</span>
              <div className="h-px flex-1 bg-white/10" />
            </div>

            {webControl.allowSignup && mode !== "reset" && (
              <div className="grid grid-cols-2 gap-1 rounded-2xl bg-white/5 p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setMode("signin")}
                  className={`rounded-xl py-1.5 transition ${
                    mode === "signin" ? "bg-[var(--mf-accent)] text-white" : "text-[var(--mf-text-secondary)]"
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setMode("signup")}
                  className={`rounded-xl py-1.5 transition ${
                    mode === "signup" ? "bg-[var(--mf-accent)] text-white" : "text-[var(--mf-text-secondary)]"
                  }`}
                >
                  Create Account
                </button>
              </div>
            )}

            {!webControl.allowSignup && (
              <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-center text-[11px] text-amber-300">
                New sign-ups are currently paused by the administrator. Existing accounts can sign in.
              </p>
            )}

            <form onSubmit={handleSubmit} className="space-y-3">
              {mode === "signup" && (
                <div className="flex items-center gap-2 rounded-2xl border border-[var(--mf-border)] bg-white/5 px-3.5 py-2.5">
                  <UserIcon className="h-4 w-4 text-[var(--mf-text-tertiary)]" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Full Name"
                    className="min-w-0 flex-1 bg-transparent text-xs outline-none"
                    required
                  />
                </div>
              )}

              <div className="flex items-center gap-2 rounded-2xl border border-[var(--mf-border)] bg-white/5 px-3.5 py-2.5">
                <Mail className="h-4 w-4 text-[var(--mf-text-tertiary)]" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address"
                  className="min-w-0 flex-1 bg-transparent text-xs outline-none"
                  required
                />
              </div>

              {mode !== "reset" && (
                <div className="flex items-center gap-2 rounded-2xl border border-[var(--mf-border)] bg-white/5 px-3.5 py-2.5">
                  <Lock className="h-4 w-4 text-[var(--mf-text-tertiary)]" />
                  <input
                    type="password"
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password (min 6 chars)"
                    className="min-w-0 flex-1 bg-transparent text-xs outline-none"
                    required
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-2xl border border-[var(--mf-border)] bg-white/10 py-2.5 text-xs font-extrabold transition hover:bg-white/15 disabled:opacity-60"
              >
                {busy
                  ? "Authenticating…"
                  : mode === "signup"
                    ? "Create Account & Enter"
                    : mode === "reset"
                      ? "Send Password Reset Email"
                      : "Sign In with Email"}
              </button>
            </form>

            <div className="flex items-center justify-center text-[11px] text-[var(--mf-text-secondary)]">
              <button
                type="button"
                onClick={() => setMode(mode === "reset" ? "signin" : "reset")}
                className="hover:text-[var(--mf-accent)]"
              >
                {mode === "reset" ? "Back to Sign In" : "Forgot password?"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
