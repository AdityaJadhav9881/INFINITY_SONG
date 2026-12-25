"use client";

import { useState } from "react";
import { useMusic } from "@/context/MusicContext";
import MainPlayerScreen from "@/components/MainPlayerScreen";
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

export default function InfinityStreamPage() {
  const { hydrated, preferences, currentTrack } = useMusic();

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

  return (
    <div className="relative min-h-dvh">
      <div className="mf-aura-backdrop" />

      {!splashDone && <SplashOverlay onDone={() => setSplashDone(true)} />}

      {hydrated && !preferences.onboardingDone && <OnboardingScreen />}

      <NavigationShell
        activeTab={activeTab}
        onSelectTab={(tab) => navigateTo(tab)}
      />

      {/* NOTE: intentionally NO z-index here. A `z-10` on this wrapper would
          create a stacking context, trapping every `z-50` modal rendered inside
          a screen below the fixed nav/mini-player (both z-30). Positioned
          descendants now compete in the root stacking context, so in-screen
          modals correctly paint above the chrome. */}
      <div className="relative md:pl-[268px]">
        <main className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 md:pt-5">
        {activeTab === "home" && (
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

        {activeTab === "search" && (
          <SearchScreen
            initialQuery={searchQueryTrigger}
            externalBrowse={externalBrowse}
            onClearExternalBrowse={() => setExternalBrowse(null)}
            onOpenContextMenu={(item) => setContextTrack(item)}
          />
        )}

        {activeTab === "library" && (
          <LibraryScreen
            initialFilter={libraryFilterPreset}
            selectedPlaylistId={selectedPlaylistId}
            onSelectPlaylistId={setSelectedPlaylistId}
            onNavigate={(tab) => navigateTo(tab)}
            onOpenContextMenu={(item) => setContextTrack(item)}
          />
        )}

        {activeTab === "downloads" && <DownloadsScreen />}
        {activeTab === "timemachine" && <TimeMachineScreen />}
        {activeTab === "galaxy" && <MusicGalaxyScreen />}
        {activeTab === "settings" && <SettingsScreen />}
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
