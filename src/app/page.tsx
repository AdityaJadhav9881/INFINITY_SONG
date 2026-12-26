"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMusic } from "@/context/MusicContext";
import InstallPrompt from "@/components/InstallPrompt";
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
import PodcastsScreen from "@/components/screens/PodcastsScreen";
import SearchScreen from "@/components/screens/SearchScreen";
import SettingsScreen from "@/components/screens/SettingsScreen";
import TimeMachineScreen from "@/components/screens/TimeMachineScreen";
import type { NavTab, PodcastShow, SearchResultItem, Track } from "@/lib/types";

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
  const [selectedPodcastShow, setSelectedPodcastShow] = useState<PodcastShow | null>(null);
  const [podcastSubViewOpen, setPodcastSubViewOpen] = useState(false);

  const [playerExpanded, setPlayerExpanded] = useState(false);
  const [contextTrack, setContextTrack] = useState<Track | SearchResultItem | null>(null);
  const [playlistModalTrack, setPlaylistModalTrack] = useState<Track | SearchResultItem | null>(null);
  const [sleepTimerOpen, setSleepTimerOpen] = useState(false);
  const [searchSubViewOpen, setSearchSubViewOpen] = useState(false);
  const [closeSubViewNonce, setCloseSubViewNonce] = useState(0);

  const historyDepthRef = useRef(0);
  const tabHistoryRef = useRef<NavTab[]>([]);
  const navStateRef = useRef({
    activeTab: "home" as NavTab,
    selectedPlaylistId: null as string | null,
    searchSubViewOpen: false,
    podcastSubViewOpen: false,
    playerExpanded: false,
    contextOpen: false,
    playlistOpen: false,
    sleepOpen: false,
  });

  useEffect(() => {
    navStateRef.current = {
      activeTab,
      selectedPlaylistId,
      searchSubViewOpen,
      podcastSubViewOpen,
      playerExpanded,
      contextOpen: Boolean(contextTrack),
      playlistOpen: Boolean(playlistModalTrack),
      sleepOpen: sleepTimerOpen,
    };
  }, [
    activeTab,
    contextTrack,
    playerExpanded,
    playlistModalTrack,
    podcastSubViewOpen,
    searchSubViewOpen,
    selectedPlaylistId,
    sleepTimerOpen,
  ]);

  const pushHistoryStep = useCallback((kind: string) => {
    if (typeof window === "undefined") return;
    historyDepthRef.current += 1;
    window.history.pushState({ mfNav: true, kind, depth: historyDepthRef.current }, "");
  }, []);

  const performBackStep = useCallback(() => {
    const s = navStateRef.current;
    if (s.sleepOpen) {
      setSleepTimerOpen(false);
      return;
    }
    if (s.playlistOpen) {
      setPlaylistModalTrack(null);
      return;
    }
    if (s.contextOpen) {
      setContextTrack(null);
      return;
    }
    if (s.playerExpanded) {
      setPlayerExpanded(false);
      return;
    }
    if (s.activeTab === "search" && s.searchSubViewOpen) {
      setCloseSubViewNonce((n) => n + 1);
      setSearchSubViewOpen(false);
      return;
    }
    if (s.activeTab === "podcasts" && s.podcastSubViewOpen) {
      setCloseSubViewNonce((n) => n + 1);
      setPodcastSubViewOpen(false);
      return;
    }
    if (s.activeTab === "library" && s.selectedPlaylistId) {
      setSelectedPlaylistId(null);
      return;
    }
    if (tabHistoryRef.current.length > 0) {
      const prevTab = tabHistoryRef.current.pop()!;
      setActiveTab(prevTab);
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      return;
    }
    if (s.activeTab !== "home") {
      setActiveTab("home");
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPopState = () => {
      if (historyDepthRef.current > 0) {
        historyDepthRef.current -= 1;
      }
      performBackStep();
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [performBackStep]);

  const triggerBack = useCallback(() => {
    if (typeof window !== "undefined" && historyDepthRef.current > 0) {
      window.history.back();
      return;
    }
    performBackStep();
  }, [performBackStep]);

  const navigateTo = (tab: NavTab, presetFilter?: "FAVORITES" | "DOWNLOADS") => {
    if (tab === "library") {
      setSelectedPlaylistId(null);
      setLibraryFilterPreset(presetFilter ?? "ALL");
    }
    if (tab !== activeTab) {
      tabHistoryRef.current = [...tabHistoryRef.current, activeTab].slice(-20);
      pushHistoryStep(`tab:${tab}`);
      setActiveTab(tab);
    }
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const visibleTab: NavTab =
    (activeTab === "downloads" && !isFeatureEnabled("downloads")) ||
    (activeTab === "podcasts" && !isFeatureEnabled("podcasts")) ||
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
              tabHistoryRef.current = [...tabHistoryRef.current, activeTab].slice(-20);
              pushHistoryStep("playlist");
              setSelectedPlaylistId(pid);
              setActiveTab("library");
            }}
            onOpenContextMenu={(item) => {
              pushHistoryStep("modal:context");
              setContextTrack(item);
            }}
            onLaunchSearchQuery={(q) => {
              tabHistoryRef.current = [...tabHistoryRef.current, activeTab].slice(-20);
              pushHistoryStep("tab:search");
              setSearchQueryTrigger(q);
              setActiveTab("search");
            }}
            onOpenPodcastShow={(show) => {
              tabHistoryRef.current = [...tabHistoryRef.current, activeTab].slice(-20);
              pushHistoryStep("tab:podcasts");
              setSelectedPodcastShow(show);
              setActiveTab("podcasts");
            }}
          />
        )}

        {visibleTab === "search" && (
          <SearchScreen
            initialQuery={searchQueryTrigger}
            externalBrowse={externalBrowse}
            onClearExternalBrowse={() => setExternalBrowse(null)}
            onOpenContextMenu={(item) => {
              pushHistoryStep("modal:context");
              setContextTrack(item);
            }}
            onOpenPodcastShow={(show) => {
              tabHistoryRef.current = [...tabHistoryRef.current, activeTab].slice(-20);
              pushHistoryStep("tab:podcasts");
              setSelectedPodcastShow(show);
              setActiveTab("podcasts");
            }}
            onBack={triggerBack}
            onSubViewChange={(open) => {
              if (open && !navStateRef.current.searchSubViewOpen) {
                pushHistoryStep("searchSub");
              }
              setSearchSubViewOpen(open);
            }}
            closeSubViewNonce={closeSubViewNonce}
          />
        )}

        {visibleTab === "podcasts" && (
          <PodcastsScreen
            initialShow={selectedPodcastShow}
            onClearInitialShow={() => setSelectedPodcastShow(null)}
            onBack={triggerBack}
            onSubViewChange={(open) => {
              if (open && !navStateRef.current.podcastSubViewOpen) {
                pushHistoryStep("podcastSub");
              }
              setPodcastSubViewOpen(open);
            }}
            closeSubViewNonce={closeSubViewNonce}
          />
        )}

        {visibleTab === "library" && (
          <LibraryScreen
            initialFilter={libraryFilterPreset}
            selectedPlaylistId={selectedPlaylistId}
            onSelectPlaylistId={(pid) => {
              if (pid && !navStateRef.current.selectedPlaylistId) {
                pushHistoryStep("playlistDetail");
              }
              setSelectedPlaylistId(pid);
            }}
            onNavigate={(tab) => navigateTo(tab)}
            onOpenContextMenu={(item) => {
              pushHistoryStep("modal:context");
              setContextTrack(item);
            }}
            onBack={triggerBack}
          />
        )}

        {visibleTab === "downloads" && <DownloadsScreen onBack={triggerBack} />}
        {visibleTab === "timemachine" && <TimeMachineScreen onBack={triggerBack} />}
        {visibleTab === "galaxy" && <MusicGalaxyScreen onBack={triggerBack} />}
        {visibleTab === "settings" && <SettingsScreen onBack={triggerBack} />}
        </main>
      </div>

      <MiniPlayer
        onExpand={() => {
          pushHistoryStep("player");
          setPlayerExpanded(true);
        }}
      />

      {!masterDisabled && !webControl.maintenanceMode && !updateRequired && !authBlocked && (
        <InstallPrompt />
      )}

      <MainPlayerScreen
        open={playerExpanded}
        onClose={() => {
          if (navStateRef.current.playerExpanded) triggerBack();
          else setPlayerExpanded(false);
        }}
        onOpenPlaylistModal={() => {
          if (currentTrack) {
            pushHistoryStep("modal:playlist");
            setPlaylistModalTrack(currentTrack);
          }
        }}
        onOpenSleepTimer={() => {
          pushHistoryStep("modal:sleep");
          setSleepTimerOpen(true);
        }}
      />

      <SongContextMenu
        track={contextTrack}
        onClose={() => setContextTrack(null)}
        onAddToPlaylist={(it) => {
          pushHistoryStep("modal:playlist");
          setPlaylistModalTrack(it);
        }}
        onBrowseArtist={(browseId) => {
          tabHistoryRef.current = [...tabHistoryRef.current, activeTab].slice(-20);
          pushHistoryStep("artistBrowse");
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
