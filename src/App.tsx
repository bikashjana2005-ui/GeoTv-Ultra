import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HomeScreen } from './components/HomeScreen';
import { LiveTVScreen } from './components/LiveTVScreen';
import { LockScreen, type LockScreenMode } from './components/LockScreen';
import { LogoScreen } from './components/LogoScreen';
import { MiniPlayerPiP } from './components/MiniPlayerPiP';
import { MusicVideoPlayer } from './components/MusicVideoPlayer';
import { NavigationShell } from './components/NavigationShell';
import { SearchScreen } from './components/SearchScreen';
import { SettingsScreen } from './components/SettingsScreen';
import {
  CHANNELS,
  formatMinutes12h,
  getCurrentProgramForChannel,
  getDayLabel,
} from './data/channels';
import type {
  ActivePlayback,
  Channel,
  Genre,
  HeroSlide,
  Language,
  MusicTrack,
  NavTab,
  ProgramSlot,
  QualityOption,
  RealtimeEpgStatus,
  StreamMode,
  StreamStats,
  TrendingItem,
  UserPreferences,
  WatchHistoryEntry,
  WatchlistEntry,
} from './types/tv';
import {
  cacheAllOfflineData,
  loadPreferences,
  loadSearchHistory,
  loadWatchHistory,
  loadWatchlist,
  savePreferences,
  saveSearchHistory,
  saveWatchHistory,
  saveWatchlist,
} from './utils/offlineCache';
import {
  loadFullIndianChannelCatalog,
  syncRealtimeIndianEpg,
} from './utils/realtimeDirectory';
import {
  type AutoLockDelay,
  type ScreenLockConfig,
  getAutoLockTimeoutMs,
  loadScreenLockConfig,
  updateAutoLockDelay,
} from './utils/screenLock';

export default function App() {
  const [showLogoScreen, setShowLogoScreen] = useState(true);
  const [screenLockConfig, setScreenLockConfig] = useState<ScreenLockConfig>(() =>
    loadScreenLockConfig()
  );
  const [lockOverlayMode, setLockOverlayMode] = useState<LockScreenMode | null>(
    null
  );
  const hiddenAtRef = useRef<number | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [prefs, setPrefs] = useState<UserPreferences>(() => loadPreferences());
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>(() =>
    loadWatchlist()
  );
  const [watchHistory, setWatchHistory] = useState<WatchHistoryEntry[]>(() =>
    loadWatchHistory()
  );
  const [searchHistory, setSearchHistory] = useState<string[]>(() =>
    loadSearchHistory()
  );

  // Full 2,000+ original real Indian TV channels directory
  const [channels, setChannels] = useState<Channel[]>(CHANNELS);
  const [epgStatus, setEpgStatus] = useState<RealtimeEpgStatus>({
    state: 'idle',
    channelsWithEpg: 0,
    totalProgrammes: 0,
    lastSyncedAt: null,
  });
  const [epgVersion, setEpgVersion] = useState(0);

  const [playback, setPlayback] = useState<ActivePlayback | null>(null);
  const [streamStats, setStreamStats] = useState<StreamStats | null>(null);
  const [liveTvGenreFilter, setLiveTvGenreFilter] = useState<Genre | null>(
    null
  );
  const [liveTvLanguageFilter, setLiveTvLanguageFilter] =
    useState<Language | null>(null);
  const [miniPlayerInitialMode, setMiniPlayerInitialMode] = useState<
    'bar' | 'pip'
  >('pip');

  // Persistent Cross-Tab Music Video Playback State (never stops when switching tabs!)
  const [musicQueue, setMusicQueue] = useState<MusicTrack[]>([]);
  const [currentMusicTrack, setCurrentMusicTrack] = useState<MusicTrack | null>(
    null
  );
  const [musicIsPlaying, setMusicIsPlaying] = useState(false);
  const [musicIsBuffering, setMusicIsBuffering] = useState(false);
  const [musicIsMuted, setMusicIsMuted] = useState(false);
  const [musicPlayerExpanded, setMusicPlayerExpanded] = useState(false);

  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const handleLogoComplete = useCallback(() => {
    setShowLogoScreen(false);
    const latest = loadScreenLockConfig();
    setScreenLockConfig(latest);
    if (latest.enabled && latest.pinHash) {
      setLockOverlayMode('unlock');
    } else if (!latest.setupDismissed) {
      setLockOverlayMode('onboarding');
    }
  }, []);

  const handleLockNow = useCallback(() => {
    if (!screenLockConfig.enabled || !screenLockConfig.pinHash) {
      setLockOverlayMode('setup');
      return;
    }
    setPlayback((p) => (p && p.isPlaying ? { ...p, isPlaying: false } : p));
    setMusicIsPlaying(false);
    setLockOverlayMode('unlock');
  }, [screenLockConfig.enabled, screenLockConfig.pinHash]);

  const handleChangeAutoLockDelay = useCallback((delay: AutoLockDelay) => {
    setScreenLockConfig((prev) => updateAutoLockDelay(delay, prev));
  }, []);

  // Auto-lock when returning from background/another tab based on user's chosen delay
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) {
        hiddenAtRef.current = Date.now();
        return;
      }
      const hiddenAt = hiddenAtRef.current;
      hiddenAtRef.current = null;
      if (
        !screenLockConfig.enabled ||
        !screenLockConfig.pinHash ||
        showLogoScreen ||
        lockOverlayMode === 'unlock'
      ) {
        return;
      }
      const timeoutMs = getAutoLockTimeoutMs(screenLockConfig.autoLockDelay);
      if (timeoutMs === null || hiddenAt === null) return;
      if (Date.now() - hiddenAt >= timeoutMs) {
        setPlayback((p) => (p && p.isPlaying ? { ...p, isPlaying: false } : p));
        setMusicIsPlaying(false);
        setLockOverlayMode('unlock');
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () =>
      document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [
    screenLockConfig.enabled,
    screenLockConfig.pinHash,
    screenLockConfig.autoLockDelay,
    showLogoScreen,
    lockOverlayMode,
  ]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
  };

  useEffect(() => {
    if (!toastMsg) return;
    const id = window.setTimeout(() => setToastMsg(null), 2800);
    return () => window.clearTimeout(id);
  }, [toastMsg]);

  // Apply Android Material 3 Dark/Light Theme + Low-End Mode classes onto <html>
  useEffect(() => {
    const root = document.documentElement;
    if (prefs.themeMode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    if (prefs.liquidGlassMode) {
      root.classList.add('liquid-glass-applet');
    } else {
      root.classList.remove('liquid-glass-applet');
    }
    if (prefs.lowEndMode && !prefs.liquidGlassMode) {
      root.classList.add('low-end-mode');
    } else {
      root.classList.remove('low-end-mode');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        prefs.themeMode === 'dark' ? '#0E0C0F' : '#FFF8F8'
      );
    }
    savePreferences(prefs);
  }, [prefs]);

  useEffect(() => {
    saveWatchlist(watchlist);
  }, [watchlist]);

  useEffect(() => {
    saveWatchHistory(watchHistory);
  }, [watchHistory]);

  useEffect(() => {
    saveSearchHistory(searchHistory);
  }, [searchHistory]);

  // 1. Load 2,054+ original real Indian TV channels & official logos on boot
  useEffect(() => {
    let active = true;
    loadFullIndianChannelCatalog().then((fullList) => {
      if (active && fullList.length > 0) {
        setChannels(fullList);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // 2. Sync real-time Indian XMLTV EPG in streaming low-RAM chunks (IndexedDB cached for 4h)
  const runRealtimeEpgSync = async (forceRefresh = false) => {
    setEpgStatus((prev) => ({ ...prev, state: 'syncing' }));
    const result = await syncRealtimeIndianEpg(forceRefresh);
    setEpgStatus(result);
    if (result.state === 'ready') {
      setEpgVersion((v) => v + 1);
      setPlayback((prev) => {
        if (!prev || !prev.isLive) return prev;
        const ch = channels.find((c) => c.id === prev.channelId);
        if (!ch) return prev;
        return { ...prev, program: getCurrentProgramForChannel(ch) };
      });
      if (forceRefresh) {
        showToast(
          `Synced ${result.totalProgrammes.toLocaleString()} live Indian TV shows`
        );
      }
    } else if (forceRefresh) {
      showToast('Using offline 7-day EPG schedule');
    }
  };

  useEffect(() => {
    const t = window.setTimeout(() => {
      runRealtimeEpgSync(false);
    }, 600);
    return () => window.clearTimeout(t);
  }, []);

  // Warm offline cache snapshot once
  useEffect(() => {
    if (!prefs.offlineEpgCachedAt) {
      cacheAllOfflineData()
        .then((stats) => {
          setPrefs((prev) => ({
            ...prev,
            offlineEpgCachedAt: stats.epgCachedAt,
          }));
        })
        .catch(() => {});
    }
  }, []);

  const updatePrefs = (patch: Partial<UserPreferences>) => {
    setPrefs((prev) => ({ ...prev, ...patch }));
  };

  const defaultChannel = channels[2] || channels[0];
  const currentChannel = useMemo(() => {
    if (!playback) return defaultChannel;
    return channels.find((c) => c.id === playback.channelId) || defaultChannel;
  }, [playback, channels, defaultChannel]);

  const currentProgram = useMemo(() => {
    if (playback) {
      if (playback.isLive) {
        const liveSlot = getCurrentProgramForChannel(currentChannel);
        if (liveSlot?.isRealtimeEpg || !playback.program.isRealtimeEpg) {
          return liveSlot;
        }
      }
      return playback.program;
    }
    return getCurrentProgramForChannel(defaultChannel);
  }, [playback, currentChannel, defaultChannel, epgVersion]);

  const recordWatchHistory = (ch: Channel, programTitle: string) => {
    if (!prefs.saveWatchHistory) return;
    const entry: WatchHistoryEntry = {
      id: `wh-${ch.id}-${Date.now()}`,
      channelId: ch.id,
      channelName: ch.name,
      programTitle,
      language: ch.language,
      genre: ch.genre,
      logoUrl: ch.logoUrl,
      watchedAt: Date.now(),
    };
    setWatchHistory((prev) => [
      entry,
      ...prev.filter((item) => item.channelId !== ch.id),
    ].slice(0, 40));
  };

  const handleRemoveWatchHistory = (id: string) => {
    setWatchHistory((prev) => prev.filter((item) => item.id !== id));
  };

  const handleClearWatchHistory = () => {
    setWatchHistory([]);
    showToast('Watch history cleared');
  };

  const handleSaveSearchQuery = (raw: string) => {
    const cleaned = raw.trim();
    if (!cleaned) return;
    setSearchHistory((prev) => [
      cleaned,
      ...prev.filter((q) => q.toLowerCase() !== cleaned.toLowerCase()),
    ].slice(0, 14));
  };

  const handleRemoveSearchQuery = (query: string) => {
    setSearchHistory((prev) => prev.filter((q) => q !== query));
  };

  const handleClearSearchHistory = () => {
    setSearchHistory([]);
  };

  const handleSelectMusicTrack = useCallback(
    (track: MusicTrack, queue: MusicTrack[]) => {
      // Pause Live TV so audio tracks never overlap
      setPlayback((prev) =>
        prev && prev.isPlaying ? { ...prev, isPlaying: false } : prev
      );
      if (queue.length > 0) {
        setMusicQueue(queue);
      }
      if (currentMusicTrack?.id === track.id) {
        setMusicIsPlaying((p) => !p);
      } else {
        setCurrentMusicTrack(track);
        setMusicIsPlaying(true);
      }
    },
    [currentMusicTrack?.id]
  );

  const handleAdjacentMusicTrack = useCallback(
    (delta: -1 | 1) => {
      if (!currentMusicTrack || musicQueue.length === 0) return;
      const idx = musicQueue.findIndex((t) => t.id === currentMusicTrack.id);
      const nextIdx =
        idx === -1 ? 0 : (idx + delta + musicQueue.length) % musicQueue.length;
      const next = musicQueue[nextIdx];
      if (next) {
        setCurrentMusicTrack(next);
        setMusicIsPlaying(true);
      }
    },
    [currentMusicTrack, musicQueue]
  );

  const handleCloseMusicPlayer = useCallback(() => {
    setCurrentMusicTrack(null);
    setMusicIsPlaying(false);
    setMusicIsBuffering(false);
    setMusicPlayerExpanded(false);
  }, []);

  const tuneToChannel = (ch: Channel, navigateToLiveTV = true) => {
    // Pause music only when user explicitly tunes a Live TV channel
    setMusicIsPlaying(false);
    const liveProgram = getCurrentProgramForChannel(ch);
    const matchingAudio = ch.audioTracks.includes(prefs.audioLanguage)
      ? prefs.audioLanguage
      : ch.audioTracks[0];

    if (matchingAudio !== prefs.audioLanguage) {
      updatePrefs({ audioLanguage: matchingAudio });
    }

    setPlayback({
      channelId: ch.id,
      program: liveProgram,
      isLive: true,
      isPlaying: true,
      isMuted: false,
      customUrl: prefs.customStreams[ch.id],
    });
    recordWatchHistory(ch, liveProgram.title);

    if (navigateToLiveTV) {
      setActiveTab('livetv');
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const tuneToProgramSlot = (
    ch: Channel,
    slot: ProgramSlot,
    isLiveSlot: boolean
  ) => {
    setMusicIsPlaying(false);
    setPlayback({
      channelId: ch.id,
      program: slot,
      isLive: isLiveSlot,
      isPlaying: true,
      isMuted: false,
      customUrl: isLiveSlot ? prefs.customStreams[ch.id] : undefined,
    });
    recordWatchHistory(ch, slot.title);
    setActiveTab('livetv');
    showToast(
      isLiveSlot
        ? `Live with Sound: ${ch.name} · 144p`
        : `Catch-Up: ${slot.title}`
    );
  };

  const playTrendingItem = (item: TrendingItem, channel: Channel) => {
    setMusicIsPlaying(false);
    const baseProgram = getCurrentProgramForChannel(channel);
    const customProgram: ProgramSlot = {
      ...baseProgram,
      id: `trending-${item.id}`,
      title: item.title,
      thumbnail: item.thumbnail,
      durationMinutes: item.durationMins,
    };
    setPlayback({
      channelId: channel.id,
      program: customProgram,
      isLive: item.isLive,
      isPlaying: true,
      isMuted: false,
      customUrl: prefs.customStreams[channel.id],
    });
    recordWatchHistory(channel, customProgram.title);
    setActiveTab('livetv');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleSelectTab = (tab: NavTab) => {
    // Do NOT auto-start a Live TV channel when a song is playing so tab switches never interrupt music!
    if (tab === 'livetv' && !playback && !currentMusicTrack) {
      tuneToChannel(defaultChannel, false);
    }
    if (tab !== 'search') {
      setMusicPlayerExpanded(false);
    }
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const isInWatchlist = (title: string) =>
    watchlist.some((w) => w.title === title);

  const toggleWatchlistEntry = (
    title: string,
    channel: Channel,
    scheduleLabel: string
  ) => {
    const existing = watchlist.find((w) => w.title === title);
    if (existing) {
      setWatchlist((prev) => prev.filter((w) => w.id !== existing.id));
      showToast(`Removed "${title}" from Watchlist`);
    } else {
      const entry: WatchlistEntry = {
        id: `wl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        channelId: channel.id,
        channelName: channel.name,
        scheduleLabel,
        savedAt: Date.now(),
      };
      setWatchlist((prev) => [entry, ...prev]);
      showToast(`Saved "${title}" to Watchlist`);
    }
  };

  const handleHeroWatchlist = (slide: HeroSlide, channel: Channel) => {
    toggleWatchlistEntry(slide.title, channel, slide.metadataLine);
  };

  const handleEpgWatchlist = (channel: Channel, slot: ProgramSlot) => {
    const dayMeta = getDayLabel(slot.dayOffset);
    toggleWatchlistEntry(
      slot.title,
      channel,
      `${dayMeta.dateHeader} ${formatMinutes12h(slot.startMinutes)}`
    );
  };

  const handleSaveCustomStream = (channelId: string, url: string) => {
    const nextStreams = { ...prefs.customStreams };
    if (url) {
      nextStreams[channelId] = url;
      showToast('Custom M3U8 attached (lowest 144p bitrate locked)');
    } else {
      delete nextStreams[channelId];
      showToast('Restored default real-time live channel stream');
    }
    updatePrefs({ customStreams: nextStreams });
    setPlayback((prev) =>
      prev && prev.channelId === channelId
        ? { ...prev, customUrl: url || undefined }
        : prev
    );
  };

  const handleChangeStreamMode = (mode: StreamMode) => {
    updatePrefs({ streamMode: mode });
    if (mode === 'live-144p') {
      showToast('Live 144p Mode: Real-time channels with sound');
    } else if (mode === 'audio-saver') {
      showToast('Audio Saver: Original live sound, minimal data & GPU');
    } else {
      showToast('100% Zero-Data Offline Engine active (0 KB)');
    }
  };

  const showPiP = Boolean(playback) && activeTab !== 'livetv';
  const hasTopHeader = activeTab === 'home';

  return (
    <div className="min-h-screen bg-[var(--md-surface)] app-shell-bg text-[var(--md-on-surface)] selection:bg-[#D90026]/25 transition-colors duration-200">
      {showLogoScreen && <LogoScreen onComplete={handleLogoComplete} />}

      {!showLogoScreen && lockOverlayMode && (
        <LockScreen
          mode={lockOverlayMode}
          config={screenLockConfig}
          onUnlocked={() => setLockOverlayMode(null)}
          onConfigUpdated={(nextCfg, msg) => {
            setScreenLockConfig(nextCfg);
            setLockOverlayMode(null);
            if (msg) showToast(msg);
          }}
          onCancel={
            lockOverlayMode !== 'unlock'
              ? () => setLockOverlayMode(null)
              : undefined
          }
        />
      )}

      <NavigationShell
        activeTab={activeTab}
        watchlistCount={watchlist.length}
        onSelectTab={handleSelectTab}
      />

      <main>
        {/* Persistent Cross-Tab 144p 96kbps Music Video Player (NEVER unmounts across tab switches!) */}
        {currentMusicTrack && (
          <MusicVideoPlayer
            track={currentMusicTrack}
            isExpanded={musicPlayerExpanded && activeTab === 'search'}
            isPlaying={musicIsPlaying}
            isMuted={musicIsMuted}
            hasLiveTvPiP={showPiP}
            onPlayingChange={setMusicIsPlaying}
            onBufferingChange={setMusicIsBuffering}
            onTogglePlay={() => {
              setMusicIsPlaying((prev) => {
                if (!prev) {
                  setPlayback((p) =>
                    p && p.isPlaying ? { ...p, isPlaying: false } : p
                  );
                }
                return !prev;
              });
            }}
            onToggleMute={() => setMusicIsMuted((m) => !m)}
            onPrev={() => handleAdjacentMusicTrack(-1)}
            onNext={() => handleAdjacentMusicTrack(1)}
            onExpandToMusicTab={() => {
              setActiveTab('search');
              setMusicPlayerExpanded(true);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onMinimize={() => setMusicPlayerExpanded(false)}
            onClose={handleCloseMusicPlayer}
          />
        )}

        {activeTab === 'home' && (
          <HomeScreen
            channels={channels}
            epgStatus={epgStatus}
            epgVersion={epgVersion}
            activeChannelId={playback?.channelId ?? null}
            lowEndMode={prefs.lowEndMode}
            watchHistory={watchHistory}
            isInWatchlist={isInWatchlist}
            onSelectChannel={(ch) => tuneToChannel(ch, true)}
            onPlayTrendingItem={playTrendingItem}
            onToggleWatchlist={handleHeroWatchlist}
            onClearWatchHistory={handleClearWatchHistory}
            onOpenCategoryInLiveTV={(genre) => {
              setLiveTvGenreFilter(genre);
              setLiveTvLanguageFilter(null);
              if (!playback) {
                const match =
                  (genre && channels.find((c) => c.genre === genre)) ||
                  defaultChannel;
                tuneToChannel(match, true);
              } else {
                setActiveTab('livetv');
                window.scrollTo({ top: 0, behavior: 'auto' });
              }
            }}
            onOpenLanguageInLiveTV={(language) => {
              setLiveTvLanguageFilter(language);
              setLiveTvGenreFilter(null);
              if (!playback) {
                const match =
                  channels.find((c) => c.language === language) ||
                  defaultChannel;
                tuneToChannel(match, true);
              } else {
                setActiveTab('livetv');
                window.scrollTo({ top: 0, behavior: 'auto' });
              }
            }}
          />
        )}

        {activeTab === 'livetv' && (
          <LiveTVScreen
            channels={channels}
            epgStatus={epgStatus}
            epgVersion={epgVersion}
            activeChannel={currentChannel}
            activeProgram={currentProgram}
            hasActivePlayback={Boolean(playback)}
            isLive={playback?.isLive ?? true}
            isPlaying={playback?.isPlaying ?? true}
            isMuted={playback?.isMuted ?? false}
            force144pLock={prefs.force144pLock}
            selectedQuality={prefs.selectedQuality}
            streamMode={prefs.streamMode}
            audioLanguage={prefs.audioLanguage}
            lowEndMode={prefs.lowEndMode}
            customStreamUrl={
              playback?.customUrl ?? prefs.customStreams[currentChannel.id]
            }
            initialGenreFilter={liveTvGenreFilter}
            initialLanguageFilter={liveTvLanguageFilter}
            isInWatchlist={isInWatchlist}
            onRefreshEpg={() => runRealtimeEpgSync(true)}
            onTogglePlay={() =>
              setPlayback((prev) =>
                prev
                  ? { ...prev, isPlaying: !prev.isPlaying }
                  : {
                      channelId: currentChannel.id,
                      program: currentProgram,
                      isLive: true,
                      isPlaying: false,
                      isMuted: false,
                    }
              )
            }
            onToggleMute={() =>
              setPlayback((prev) =>
                prev
                  ? { ...prev, isMuted: !prev.isMuted }
                  : {
                      channelId: currentChannel.id,
                      program: currentProgram,
                      isLive: true,
                      isPlaying: true,
                      isMuted: true,
                    }
              )
            }
            onUnmuteExplicit={() =>
              setPlayback((prev) =>
                prev
                  ? { ...prev, isMuted: false, isPlaying: true }
                  : {
                      channelId: currentChannel.id,
                      program: currentProgram,
                      isLive: true,
                      isPlaying: true,
                      isMuted: false,
                    }
              )
            }
            onGoLive={() => tuneToChannel(currentChannel, false)}
            onChangeQuality={(q: QualityOption) => {
              updatePrefs({ selectedQuality: q });
              showToast(
                prefs.force144pLock
                  ? 'Clear Data Saver lock active for all channels'
                  : `Quality set to ${q}`
              );
            }}
            onToggleForce144p={(val: boolean) => {
              updatePrefs({
                force144pLock: val,
                selectedQuality: val ? '144p' : prefs.selectedQuality,
              });
              showToast(
                val
                  ? 'Clear Data Saver locked across all channels'
                  : 'Quality lock disabled — manual quality unlocked'
              );
            }}
            onChangeStreamMode={handleChangeStreamMode}
            onChangeAudioLanguage={(lang: Language) => {
              updatePrefs({ audioLanguage: lang });
              showToast(`Audio track switched to ${lang}`);
            }}
            onSelectChannel={(ch) => tuneToChannel(ch, false)}
            onSelectProgramSlot={tuneToProgramSlot}
            onToggleWatchlist={handleEpgWatchlist}
            onSaveCustomStream={handleSaveCustomStream}
            onEnterMiniPlayer={() => {
              setMiniPlayerInitialMode('pip');
              setActiveTab('home');
            }}
            onClosePlayer={() => setPlayback(null)}
            onStatsUpdate={setStreamStats}
          />
        )}

        {activeTab === 'search' && (
          <SearchScreen
            channels={channels}
            epgVersion={epgVersion}
            activeChannelId={playback?.channelId ?? null}
            watchHistory={watchHistory}
            searchHistory={searchHistory}
            currentMusicTrack={currentMusicTrack}
            isMusicPlaying={musicIsPlaying}
            isMusicBuffering={musicIsBuffering}
            isMusicPlayerExpanded={Boolean(currentMusicTrack) && musicPlayerExpanded}
            onSelectChannel={(ch) => tuneToChannel(ch, true)}
            onSelectTrending={playTrendingItem}
            onSaveSearchQuery={handleSaveSearchQuery}
            onRemoveSearchQuery={handleRemoveSearchQuery}
            onClearSearchHistory={handleClearSearchHistory}
            onClearWatchHistory={handleClearWatchHistory}
            onSelectMusicTrack={handleSelectMusicTrack}
            onStopMusic={handleCloseMusicPlayer}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsScreen
            channels={channels}
            epgStatus={epgStatus}
            prefs={prefs}
            watchlist={watchlist}
            watchHistory={watchHistory}
            streamStats={streamStats}
            onUpdatePrefs={updatePrefs}
            onRefreshEpg={() => runRealtimeEpgSync(true)}
            onRemoveWatchlist={(id) =>
              setWatchlist((prev) => prev.filter((w) => w.id !== id))
            }
            onRemoveWatchHistory={handleRemoveWatchHistory}
            onClearWatchHistory={handleClearWatchHistory}
            onPlayChannel={(ch) => tuneToChannel(ch, true)}
            onMemoryCleaned={() =>
              showToast('Freed EPG memory cache for low-end device performance')
            }
            screenLockConfig={screenLockConfig}
            onOpenLockFlow={(mode) => setLockOverlayMode(mode)}
            onLockNow={handleLockNow}
            onChangeAutoLockDelay={(delay) => {
              handleChangeAutoLockDelay(delay);
              showToast(
                delay === 'launch'
                  ? 'Auto-lock set to App Launch only'
                  : delay === 'immediate'
                    ? 'Auto-lock set to Immediately on return'
                    : delay === '60s'
                      ? 'Auto-lock set to 1 minute away'
                      : 'Auto-lock set to 5 minutes away'
              );
            }}
          />
        )}
      </main>

      {showPiP && playback && (
        <MiniPlayerPiP
          channel={currentChannel}
          program={currentProgram}
          isLive={playback.isLive}
          isPlaying={playback.isPlaying}
          isMuted={playback.isMuted}
          force144pLock={prefs.force144pLock}
          selectedQuality={prefs.selectedQuality}
          streamMode={prefs.streamMode}
          audioLanguage={prefs.audioLanguage}
          lowEndMode={prefs.lowEndMode}
          customStreamUrl={playback.customUrl}
          initialMode={miniPlayerInitialMode}
          onTogglePlay={() =>
            setPlayback((prev) =>
              prev ? { ...prev, isPlaying: !prev.isPlaying } : prev
            )
          }
          onToggleMute={() =>
            setPlayback((prev) =>
              prev ? { ...prev, isMuted: !prev.isMuted } : prev
            )
          }
          onExpandToLiveTV={() => {
            setActiveTab('livetv');
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
          onClose={() => setPlayback(null)}
        />
      )}

      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-full text-xs font-semibold shadow-lg whitespace-nowrap max-w-[90vw] truncate bg-[#241E22] text-[#FFF8F8] dark:bg-[#F4E6E8] dark:text-[#1F1A1C] ${
            hasTopHeader ? 'top-20' : 'top-4'
          }`}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
