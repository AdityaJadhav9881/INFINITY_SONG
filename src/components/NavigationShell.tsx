"use client";

import {
  Clock,
  Download,
  Home,
  Library,
  Orbit,
  Podcast,
  Search,
  Settings,
  Smartphone,
} from "lucide-react";
import { useMusic } from "@/context/MusicContext";
import type { NavTab } from "@/lib/types";

const DISCOVER_TABS: Array<{ id: NavTab; label: string; icon: typeof Home }> = [
  { id: "home", label: "Home", icon: Home },
  { id: "search", label: "Search", icon: Search },
  { id: "podcasts", label: "Podcasts", icon: Podcast },
  { id: "library", label: "Library", icon: Library },
  { id: "downloads", label: "Downloads", icon: Download },
];

const EXPERIENCE_TABS: Array<{ id: NavTab; label: string; icon: typeof Home }> = [
  { id: "timemachine", label: "Time Machine", icon: Clock },
  { id: "galaxy", label: "Music Galaxy", icon: Orbit },
];

const MOBILE_PRIMARY_TABS: Array<{ id: NavTab; label: string; icon: typeof Home }> = [
  { id: "home", label: "Home", icon: Home },
  { id: "search", label: "Search", icon: Search },
  { id: "library", label: "Library", icon: Library },
  { id: "downloads", label: "Downloads", icon: Download },
  { id: "settings", label: "Settings", icon: Settings },
];

export default function NavigationShell({
  activeTab,
  onSelectTab,
}: {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}) {
  const {
    canInstallPwa,
    installPwa,
    isFeatureEnabled,
    webControl,
    masterConnected,
    cloudUser,
  } = useMusic();

  const tabAllowed = (id: NavTab) => {
    if (id === "downloads") return isFeatureEnabled("downloads");
    if (id === "podcasts") return isFeatureEnabled("podcasts");
    if (id === "timemachine") return isFeatureEnabled("timemachine");
    if (id === "galaxy") return isFeatureEnabled("music_galaxy");
    return true;
  };

  const visibleDiscoverTabs = DISCOVER_TABS.filter((t) => tabAllowed(t.id));
  const visibleExperienceTabs = EXPERIENCE_TABS.filter((t) => tabAllowed(t.id));
  const visibleMobileTabs = MOBILE_PRIMARY_TABS.filter((t) => tabAllowed(t.id));

  const renderDesktopNavItem = (tab: { id: NavTab; label: string; icon: typeof Home }) => {
    const Icon = tab.icon;
    const selected = activeTab === tab.id;
    return (
      <button
        key={tab.id}
        type="button"
        onClick={() => onSelectTab(tab.id)}
        className={`group relative flex w-full items-center gap-3 overflow-hidden rounded-2xl px-3.5 py-2.5 text-left text-xs font-bold transition ${
          selected
            ? "bg-gradient-to-r from-[var(--mf-accent)]/25 via-[var(--mf-accent)]/14 to-transparent text-[var(--mf-text)] ring-1 ring-[var(--mf-accent)]/40 shadow-lg shadow-indigo-500/10"
            : "text-[var(--mf-text-secondary)] hover:bg-white/8 hover:text-[var(--mf-text)]"
        }`}
      >
        {selected && (
          <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-gradient-to-b from-[var(--mf-accent)] to-[var(--mf-tertiary)]" />
        )}
        <Icon
          className={`h-4 w-4 shrink-0 transition ${
            selected ? "text-[var(--mf-accent)]" : "opacity-75 group-hover:opacity-100"
          }`}
        />
        <span className="truncate">{tab.label}</span>
      </button>
    );
  };

  return (
    <>
      {/* Desktop Left Glass Rail */}
      <aside className="mf-glass-mid fixed top-4 bottom-4 left-4 z-30 hidden w-60 flex-col justify-between rounded-3xl p-4 md:flex">
        <div className="min-h-0 space-y-5 overflow-y-auto pr-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button
            type="button"
            onClick={() => onSelectTab("home")}
            className="flex w-full items-center gap-3 rounded-2xl px-2 pt-1 text-left transition hover:opacity-90"
          >
            <div className="relative shrink-0">
              <div className="absolute -inset-1 rounded-2xl bg-gradient-to-br from-emerald-400/35 via-[var(--mf-tertiary)]/25 to-[var(--mf-accent)]/35 blur-md" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/icons/icon-192.png"
                alt="Infinity Stream"
                className="relative h-9 w-9 rounded-xl border border-white/20 shadow"
              />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold tracking-tight">Infinity Stream</p>
              <p className="truncate text-[10px] font-bold tracking-wider text-[var(--mf-tertiary)] uppercase">
                Studio Edition
              </p>
            </div>
          </button>

          <div className="space-y-1.5">
            <p className="px-3 text-[10px] font-extrabold tracking-widest text-[var(--mf-text-tertiary)] uppercase">
              Discover
            </p>
            <nav className="space-y-1">{visibleDiscoverTabs.map(renderDesktopNavItem)}</nav>
          </div>

          {visibleExperienceTabs.length > 0 && (
            <div className="space-y-1.5">
              <p className="px-3 text-[10px] font-extrabold tracking-widest text-[var(--mf-text-tertiary)] uppercase">
                Explore
              </p>
              <nav className="space-y-1">{visibleExperienceTabs.map(renderDesktopNavItem)}</nav>
            </div>
          )}
        </div>

        <div className="space-y-2 border-t border-[var(--mf-border)] pt-3 pb-0.5">
          {renderDesktopNavItem({ id: "settings", label: "Settings", icon: Settings })}

          {canInstallPwa && (
            <button
              type="button"
              onClick={() => void installPwa()}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[var(--mf-accent)] to-indigo-500 px-3 py-2.5 text-xs font-extrabold text-white shadow-lg shadow-indigo-500/30 transition hover:brightness-110"
            >
              <Smartphone className="h-4 w-4" />
              Install App
            </button>
          )}

          <div className="mf-glass flex items-center gap-2 rounded-2xl px-3 py-2 text-[10px] font-medium text-[var(--mf-text-secondary)]">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                !webControl.engineEnabled
                  ? "bg-rose-400 shadow-[0_0_8px_#fb7185]"
                  : masterConnected
                    ? "bg-emerald-400 shadow-[0_0_8px_#34d399]"
                    : "bg-amber-400 shadow-[0_0_8px_#fbbf24]"
              }`}
            />
            <span className="truncate">
              {!webControl.engineEnabled
                ? "Engine Paused by Master"
                : cloudUser?.email
                  ? cloudUser.email
                  : "Obsidian Engine · Auto Anti-Bot"}
            </span>
          </div>
        </div>
      </aside>

      {/* Subtle bottom fade curtain so scrolled cards never peek under mobile nav */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-20 h-32 bg-gradient-to-t from-[var(--mf-bg)] via-[var(--mf-bg)]/95 to-transparent md:hidden"
      />

      {/* Mobile Floating Glass Bottom Navigation */}
      <nav
        className="mf-glass-high fixed inset-x-3 bottom-[calc(0.6rem_+_var(--mf-safe-bottom))] z-30 rounded-3xl px-2 py-1.5 md:hidden"
      >
        <div
          className="grid items-center gap-1"
          style={{ gridTemplateColumns: `repeat(${visibleMobileTabs.length}, minmax(0, 1fr))` }}
        >
          {visibleMobileTabs.map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className="flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 transition"
              >
                <div
                  className={`flex h-7 w-9 items-center justify-center rounded-xl transition ${
                    selected ? "bg-[var(--mf-accent)]/18 text-[var(--mf-accent)]" : "text-[var(--mf-text-tertiary)]"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <span
                  className={`text-[10px] ${
                    selected ? "font-bold text-[var(--mf-accent)]" : "text-[var(--mf-text-tertiary)]"
                  }`}
                >
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
