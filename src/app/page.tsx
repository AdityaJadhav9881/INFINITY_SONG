"use client";

import { useState } from "react";
import { useMusic } from "@/context/MusicContext";
import LoginScreen from "@/components/LoginScreen";
import MainPlayerScreen from "@/components/MainPlayerScreen";
import {
  AccessRevokedScreen,
  ForceUpdateScreen,
  MaintenanceScreen,
} from "@/components/MasterGateScreens";
import MiniPlayer from "@/components/MiniPlayer";
import NavigationShell from "@/components/NavigationShell";
import OnboardingScreen from "@/components/OnboardingScreen";
import {
  AddToPlaylistModal,
  SleepTimerModal,
  SongContextMenu,
} from "@/components/PlayerOverlays";
import SplashOverlay from "@/components/SplashOverlay";
import DownloadsScreen from "@/components/screens/DownloadsScreen";
import HomeScreen from "@/components/screens/HomeScreen";
import LibraryScreen, { type LibraryFilter } from "@/components/screens/LibraryScreen";
import MusicGalaxyScreen from "@/components/screens/MusicGalaxyScreen";
import SearchScreen from "@/components/screens/SearchScreen";
import SettingsScreen from "@/components/screens/SettingsScreen";
import TimeMachineScreen from "@/components/screens/TimeMachineScreen";
import type { NavTab, SearchResultItem, Track } from "@/lib/types";

const CLIENT_APP_VERSION = "2.0.0";

function isVersionOlder(current: string, minRequired: string): boolean {
  const c = current.split(".").map((n) => parseInt(n, 10) || 0);
  const m = minRequired.split(".").map((n) => parseInt(n, 10) || 0);
  const len = Math.max(c.length, m.length);
  for (let i = 0; i < len; i++) {
    const cv = c[i] ?? 0;
    const mv = m[i] ?? 0;
    if (cv < mv) return true;
    if (cv > mv) return false;
  }
  return false;
}

export default function InfinityStreamPage() {
  const {
    hydrated,
    authReady,
    cloudUser,
    webControl,
    masterDisabled,
    isFeatureEnabled,
    preferences,
    currentTrack,
  } = useMusic();

  const [splashDone, setSplashDone] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>("home");
  const [libraryFilterPreset, setLibraryFilterPreset] = useState<LibraryFilter>("ALL");
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [searchQueryTrigger, setSearchQueryTrigger] = useState("");
  const [externalBrowse, setExternalBrowse] = useState<{
    browseId: string;
    kind: "artist" | "album";
  } | null>(null);

  const [playerExpanded, setPlayerExpanded] = useState(false);
  const [contextTrack, setContextTrack] = useState<Track | SearchResultItem | null>(null);
  const [playlistModalTrack, setPlaylistModalTrack] = useState<Track | SearchResultItem | null>(null);
  const [sleepTimerOpen, setSleepTimerOpen] = useState(false);

  const navigateTo = (tab: NavTab, presetFilter?: "FAVORITES" | "DOWNLOADS") => {
    if (tab === "library") {
      setSelectedPlaylistId(null);
      setLibraryFilterPreset(presetFilter ?? "ALL");
    }
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const visibleTab: NavTab =
    (activeTab === "downloads" && !isFeatureEnabled("downloads")) ||
    (activeTab === "timemachine" && !isFeatureEnabled("timemachine")) ||
    (activeTab === "galaxy" && !isFeatureEnabled("music_galaxy"))
      ? "home"
      : activeTab;

  const updateRequired = isVersionOlder(CLIENT_APP_VERSION, webControl.minSupportedVersion || "2.0.0");
  const authBlocked = webControl.requireLogin && authReady && !cloudUser;
  const authPending = webControl.requireLogin && !authReady;

  return (
    <div className="relative min-h-dvh">
      <div className="mf-aura-backdrop" />

      {!splashDone && <SplashOverlay onDone={() => setSplashDone(true)} />}

      {masterDisabled && <AccessRevokedScreen />}
      {!masterDisabled && webControl.maintenanceMode && <MaintenanceScreen />}
      {!masterDisabled && !webControl.maintenanceMode && updateRequired && (
        <ForceUpdateScreen minVersion={webControl.minSupportedVersion} />
      )}
      {!masterDisabled && !webControl.maintenanceMode && !updateRequired && authBlocked && (
        <LoginScreen />
      )}
      {!masterDisabled &&
        !webControl.maintenanceMode &&
        !updateRequired &&
        authPending &&
        splashDone && (
          <div className="fixed inset-0 z-[72] flex items-center justify-center bg-[var(--mf-bg)]">
            <div className="mf-aura-backdrop" />
            <div className="mf-glass relative z-10 rounded-3xl px-6 py-4 text-xs font-bold text-[var(--mf-text-secondary)]">
              Checking account session…
            </div>
          </div>
        )}

      {hydrated &&
        !preferences.onboardingDone &&
        !masterDisabled &&
        !webControl.maintenanceMode &&
        !updateRequired &&
        !authBlocked &&
        !authPending && <OnboardingScreen />}

      <NavigationShell
        activeTab={visibleTab}
        onSelectTab={(tab) => navigateTo(tab)}
      />

      {/* NOTE: intentionally NO z-index here. A `z-10` on this wrapper would
          create a stacking context, trapping every `z-50` modal rendered inside
          a screen below the fixed nav/mini-player (both z-30). Positioned
          descendants now compete in the root stacking context, so in-screen
          modals correctly paint above the chrome. */}
      <div className="relative md:pl-[268px]">
        <main className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 md:pt-5">
        {visibleTab === "home" && (
          <HomeScreen
            onNavigate={navigateTo}
            onOpenPlaylist={(pid) => {
              setSelectedPlaylistId(pid);
              setActiveTab("library");
            }}
            onOpenContextMenu={(item) => setContextTrack(item)}
            onLaunchSearchQuery={(q) => {
              setSearchQueryTrigger(q);
              setActiveTab("search");
            }}
          />
        )}

        {visibleTab === "search" && (
          <SearchScreen
            initialQuery={searchQueryTrigger}
            externalBrowse={externalBrowse}
            onClearExternalBrowse={() => setExternalBrowse(null)}
            onOpenContextMenu={(item) => setContextTrack(item)}
          />
        )}

        {visibleTab === "library" && (
          <LibraryScreen
            initialFilter={libraryFilterPreset}
            selectedPlaylistId={selectedPlaylistId}
            onSelectPlaylistId={setSelectedPlaylistId}
            onNavigate={(tab) => navigateTo(tab)}
            onOpenContextMenu={(item) => setContextTrack(item)}
          />
        )}

        {visibleTab === "downloads" && <DownloadsScreen />}
        {visibleTab === "timemachine" && <TimeMachineScreen />}
        {visibleTab === "galaxy" && <MusicGalaxyScreen />}
        {visibleTab === "settings" && <SettingsScreen />}
        </main>
      </div>

      <MiniPlayer onExpand={() => setPlayerExpanded(true)} />

      <MainPlayerScreen
        open={playerExpanded}
        onClose={() => setPlayerExpanded(false)}
        onOpenPlaylistModal={() => {
          if (currentTrack) setPlaylistModalTrack(currentTrack);
        }}
        onOpenSleepTimer={() => setSleepTimerOpen(true)}
      />

      <SongContextMenu
        track={contextTrack}
        onClose={() => setContextTrack(null)}
        onAddToPlaylist={(it) => setPlaylistModalTrack(it)}
        onBrowseArtist={(browseId) => {
          setExternalBrowse({ browseId, kind: "artist" });
          setActiveTab("search");
        }}
      />

      <AddToPlaylistModal
        track={playlistModalTrack}
        onClose={() => setPlaylistModalTrack(null)}
      />

      <SleepTimerModal open={sleepTimerOpen} onClose={() => setSleepTimerOpen(false)} />
    </div>
  );
}
