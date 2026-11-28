import {
  Activity,
  AlertTriangle,
  Bookmark,
  Check,
  CheckCircle2,
  Cpu,
  Download,
  HardDrive,
  Headphones,
  History,
  KeyRound,
  Loader2,
  Lock,
  Moon,
  Play,
  Radio,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import {
  ALL_LANGUAGES,
  clearScheduleMemoryCache,
} from '../data/channels';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type {
  Channel,
  Language,
  QualityOption,
  RealtimeEpgStatus,
  StreamMode,
  StreamStats,
  ThemeMode,
  UserPreferences,
  WatchHistoryEntry,
  WatchlistEntry,
} from '../types/tv';
import {
  type ConnectionTestReport,
  MIN_144P_KBPS,
  type ServerProbeResult,
  formatSpeedLabel,
  runStreamingConnectionTest,
} from '../utils/connectionTest';
import {
  type OfflineCacheStats,
  cacheAllOfflineData,
  clearOfflineCache,
  formatBytesCompact,
  formatRelativeTime,
  getOfflineCacheStats,
} from '../utils/offlineCache';
import { clearRealtimeEpgCache } from '../utils/realtimeDirectory';
import type { AutoLockDelay, ScreenLockConfig } from '../utils/screenLock';
import { ChannelLogoTile } from './ChannelLogoTile';
import type { LockScreenMode } from './LockScreen';

interface SettingsScreenProps {
  channels: Channel[];
  prefs: UserPreferences;
  watchlist: WatchlistEntry[];
  watchHistory: WatchHistoryEntry[];
  streamStats: StreamStats | null;
  epgStatus: RealtimeEpgStatus;
  screenLockConfig: ScreenLockConfig;
  onUpdatePrefs: (patch: Partial<UserPreferences>) => void;
  onRemoveWatchlist: (id: string) => void;
  onRemoveWatchHistory: (id: string) => void;
  onClearWatchHistory: () => void;
  onPlayChannel: (ch: Channel) => void;
  onRefreshEpg: () => void;
  onMemoryCleaned?: () => void;
  onOpenLockFlow: (mode: Exclude<LockScreenMode, 'unlock' | 'onboarding'>) => void;
  onLockNow: () => void;
  onChangeAutoLockDelay: (delay: AutoLockDelay) => void;
}

const QUALITY_CHOICES: QualityOption[] = [
  '144p',
  'Data Saver',
  '240p',
  '320p',
  'Auto',
];

const STREAM_MODE_OPTIONS: Array<{
  id: StreamMode;
  title: string;
  desc: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    id: 'live-144p',
    title: 'Real-Time Live 144p + Sound',
    desc: 'Original live TV channels with real sound, locked to lowest HLS bitrate.',
    icon: Radio,
  },
  {
    id: 'audio-saver',
    title: 'Audio Saver (Ultra-Low Data)',
    desc: 'Keeps real-time live broadcast sound while cutting GPU & visual decoding.',
    icon: Headphones,
  },
  {
    id: 'zero-data',
    title: '100% Zero-Data Offline Mode',
    desc: 'Uses 0.0 KB network data via cached local 144p broadcast playback.',
    icon: WifiOff,
  },
];

// Authentic Android Material 3 Expressive Switch Component
const M3Switch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
}> = ({ checked, onChange, ariaLabel }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    onClick={() => onChange(!checked)}
    className={`relative w-[52px] h-[32px] rounded-full shrink-0 transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--md-primary)] ${
      checked
        ? 'bg-[var(--md-primary)] border-2 border-[var(--md-primary)]'
        : 'bg-[var(--md-surface-container-highest)] border-2 border-[var(--md-outline)]'
    }`}
  >
    <span
      className={`absolute top-1/2 -translate-y-1/2 rounded-full flex items-center justify-center transition-all duration-200 ${
        checked
          ? 'left-[22px] w-6 h-6 bg-white text-[var(--md-primary)] shadow-sm'
          : 'left-[4px] w-4 h-4 bg-[var(--md-outline)] text-transparent'
      }`}
    >
      {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
    </span>
  </button>
);

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  channels,
  prefs,
  watchlist,
  watchHistory,
  streamStats,
  epgStatus,
  screenLockConfig,
  onUpdatePrefs,
  onRemoveWatchlist,
  onRemoveWatchHistory,
  onClearWatchHistory,
  onPlayChannel,
  onRefreshEpg,
  onMemoryCleaned,
  onOpenLockFlow,
  onLockNow,
  onChangeAutoLockDelay,
}) => {
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [cacheStats, setCacheStats] = useState<OfflineCacheStats | null>(null);
  const [cachingBusy, setCachingBusy] = useState(false);

  // Streaming server latency & 144p network check state
  const [connTesting, setConnTesting] = useState(false);
  const [connStage, setConnStage] = useState<string>('');
  const [liveServers, setLiveServers] = useState<ServerProbeResult[]>([]);
  const [connReport, setConnReport] = useState<ConnectionTestReport | null>(null);
  const connAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    getOfflineCacheStats().then(setCacheStats);
    return () => {
      connAbortRef.current?.abort();
    };
  }, []);

  const handleCheckConnection = async () => {
    if (connTesting) {
      connAbortRef.current?.abort();
      connAbortRef.current = null;
      setConnTesting(false);
      setConnStage('');
      return;
    }

    const controller = new AbortController();
    connAbortRef.current = controller;
    setConnTesting(true);
    setConnStage('Preparing server probes...');
    setLiveServers([]);

    try {
      const report = await runStreamingConnectionTest(channels, {
        signal: controller.signal,
        onProgress: (servers, stageLabel) => {
          if (!controller.signal.aborted) {
            setLiveServers(servers);
            setConnStage(stageLabel);
          }
        },
      });
      if (!controller.signal.aborted) {
        setConnReport(report);
        setLiveServers(report.servers);
      }
    } finally {
      if (connAbortRef.current === controller) {
        connAbortRef.current = null;
      }
      setConnTesting(false);
      setConnStage('');
    }
  };

  const togglePreferredLang = (lang: Language) => {
    const exists = prefs.preferredLanguages.includes(lang);
    const next = exists
      ? prefs.preferredLanguages.filter((l) => l !== lang)
      : [...prefs.preferredLanguages, lang];
    onUpdatePrefs({
      preferredLanguages: next.length > 0 ? next : ['Hindi'],
    });
  };

  const handleThemeChange = (mode: ThemeMode) => {
    onUpdatePrefs({ themeMode: mode });
  };

  const handleCacheOffline = async () => {
    setCachingBusy(true);
    const stats = await cacheAllOfflineData();
    setCacheStats(stats);
    onUpdatePrefs({ offlineEpgCachedAt: stats.epgCachedAt });
    setCachingBusy(false);
  };

  const handleClearCache = async () => {
    setCachingBusy(true);
    await Promise.all([clearOfflineCache(), clearRealtimeEpgCache()]);
    const stats = await getOfflineCacheStats();
    setCacheStats(stats);
    onUpdatePrefs({ offlineEpgCachedAt: null });
    setCachingBusy(false);
  };

  const handleTrimMemory = () => {
    clearScheduleMemoryCache();
    onMemoryCleaned?.();
  };

  return (
    <div className="min-h-screen pb-32 max-w-5xl mx-auto px-4 sm:px-8 pt-6 sm:pt-8">
      {/* Expressive M3 Large Top Title */}
      <div className="pb-5">
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[var(--md-on-surface)] tracking-tight">
          Settings
        </h1>
        <p className="text-xs sm:text-sm text-[var(--md-on-surface-variant)] mt-1.5 flex flex-wrap items-center gap-2">
          {isOnline ? (
            <>
              <Wifi className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                Online · Session Data:{' '}
                <strong className="font-mono-tabular text-[var(--md-on-surface)]">
                  {formatBytesCompact(streamStats?.sessionBytes || 0)}
                </strong>
              </span>
            </>
          ) : (
            <>
              <WifiOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>Offline Mode · Cached EPG &amp; 0 KB Engine</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">
            {channels.length.toLocaleString()} Indian channels
          </span>
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Column 1: Appearance, Playback Engine, 144p Lock & Device Optimization */}
        <div className="space-y-6">
          {/* 1. Appearance — Light Mode & Dark Mode (Android Material 3 Expressive) */}
          <section className="space-y-2.5">
            <h2 className="text-xs font-bold tracking-wide text-[var(--md-primary)] px-1">
              Appearance · Material 3 Expressive
            </h2>
            <div className="m3-card rounded-[28px] p-4 space-y-3">
              <p className="text-xs text-[var(--md-on-surface-variant)]">
                Choose your preferred display theme across the entire app.
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                {(
                  [
                    {
                      id: 'light' as ThemeMode,
                      label: 'Light Mode',
                      desc: 'Warm Porcelain',
                      icon: Sun,
                    },
                    {
                      id: 'dark' as ThemeMode,
                      label: 'Dark Mode',
                      desc: 'OLED Crimson',
                      icon: Moon,
                    },
                  ] as const
                ).map(({ id, label, desc, icon: Icon }) => {
                  const active = prefs.themeMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleThemeChange(id)}
                      aria-pressed={active}
                      className={`m3-pressable flex items-center gap-3 p-3.5 rounded-[20px] border text-left transition-colors ${
                        active
                          ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] border-[var(--md-primary)]'
                          : 'bg-[var(--md-surface-container-low)] text-[var(--md-on-surface)] border-[var(--md-outline-variant)] hover:bg-[var(--md-surface-container-high)]'
                      }`}
                    >
                      <span
                        className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                          active
                            ? 'bg-[var(--md-primary)] text-white'
                            : 'bg-[var(--md-surface-container-high)] text-[var(--md-on-surface-variant)]'
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold leading-tight truncate">
                          {label}
                        </p>
                        <p
                          className={`text-[11px] truncate mt-0.5 ${
                            active
                              ? 'opacity-85'
                              : 'text-[var(--md-on-surface-variant)]'
                          }`}
                        >
                          {desc}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
              {/* iOS-Like Full Liquid Glass Applet Toggle */}
              <div className="flex items-center justify-between gap-3 pt-3.5 border-t border-[var(--md-outline-variant)]">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center shrink-0 mt-0.5">
                    <Sparkles className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[var(--md-on-surface)]">
                      iOS Liquid Glass Applet
                    </p>
                    <p className="text-xs text-[var(--md-on-surface-variant)] mt-0.5 leading-relaxed">
                      Full translucent frosted glass cards, specular rim highlights, and luminous depth across the entire app.
                    </p>
                  </div>
                </div>
                <M3Switch
                  checked={prefs.liquidGlassMode}
                  ariaLabel="Toggle iOS Liquid Glass Applet"
                  onChange={(checked) =>
                    onUpdatePrefs(
                      checked
                        ? { liquidGlassMode: true, lowEndMode: false }
                        : { liquidGlassMode: false }
                    )
                  }
                />
              </div>
            </div>
          </section>

          {/* 1b. Screen Lock & 4-Digit Numerical PIN */}
          <section className="space-y-2.5">
            <h2 className="text-xs font-bold tracking-wide text-[var(--md-primary)] px-1">
              Screen Lock &amp; Privacy
            </h2>
            <div className="m3-card rounded-[28px] p-4 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center shrink-0 mt-0.5">
                    <ShieldCheck className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[var(--md-on-surface)]">
                      4-Digit Numerical Lock Screen
                    </p>
                    <p className="text-xs text-[var(--md-on-surface-variant)] mt-0.5 leading-relaxed">
                      {screenLockConfig.enabled
                        ? 'Active · Asks for your 4-digit PIN right after the logo screen.'
                        : 'Set a personal 4-digit PIN shown after the logo screen on launch.'}
                    </p>
                  </div>
                </div>
                <M3Switch
                  checked={screenLockConfig.enabled}
                  ariaLabel="Toggle 4-digit lock screen"
                  onChange={(nextChecked) => {
                    if (nextChecked) {
                      onOpenLockFlow('setup');
                    } else {
                      onOpenLockFlow('verify-disable');
                    }
                  }}
                />
              </div>

              {screenLockConfig.enabled ? (
                <>
                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--md-outline-variant)]">
                    <button
                      type="button"
                      onClick={() => onOpenLockFlow('change')}
                      className="m3-pressable min-h-[40px] px-4 rounded-full bg-[var(--md-surface-container-high)] hover:bg-[var(--md-surface-container-highest)] text-[var(--md-on-surface)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Change 4-Digit PIN</span>
                    </button>
                    <button
                      type="button"
                      onClick={onLockNow}
                      className="m3-pressable min-h-[40px] px-4 rounded-full bg-[var(--md-primary)] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Lock Screen Now</span>
                    </button>
                  </div>

                  <div className="pt-3 border-t border-[var(--md-outline-variant)] space-y-2">
                    <p className="text-xs font-semibold text-[var(--md-on-surface-variant)]">
                      Auto-Lock Timing
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {(
                        [
                          { id: 'launch' as AutoLockDelay, label: 'On Launch' },
                          { id: 'immediate' as AutoLockDelay, label: 'Immediate' },
                          { id: '60s' as AutoLockDelay, label: '1 Min Away' },
                          { id: '300s' as AutoLockDelay, label: '5 Min Away' },
                        ] as const
                      ).map((opt) => {
                        const active = screenLockConfig.autoLockDelay === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onChangeAutoLockDelay(opt.id)}
                            className={`m3-pressable min-h-[38px] px-3 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                              active
                                ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] border border-[var(--md-primary)]'
                                : 'bg-[var(--md-surface-container-low)] text-[var(--md-on-surface)] border border-[var(--md-outline-variant)] hover:bg-[var(--md-surface-container-high)]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              ) : (
                <div className="pt-3 border-t border-[var(--md-outline-variant)] flex items-center justify-between gap-3">
                  <span className="text-xs text-[var(--md-on-surface-variant)]">
                    No PIN configured yet
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenLockFlow('setup')}
                    className="m3-pressable min-h-[40px] px-4 rounded-full bg-[var(--md-primary)] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Set 4-Digit PIN</span>
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* 2. Data Saver & Playback Engine */}
          <section className="space-y-2.5">
            <h2 className="text-xs font-bold tracking-wide text-[var(--md-primary)] px-1">
              Data Saver &amp; Playback Engine
            </h2>
            <div className="m3-card rounded-[28px] p-2 space-y-1.5">
              {STREAM_MODE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = prefs.streamMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdatePrefs({ streamMode: opt.id })}
                    className={`m3-pressable w-full flex items-start gap-3 p-3.5 rounded-[22px] text-left transition-colors ${
                      active
                        ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                        : 'hover:bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)]'
                    }`}
                  >
                    <span
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                        active
                          ? 'bg-[var(--md-primary)] text-white'
                          : 'bg-[var(--md-surface-container-high)] text-[var(--md-on-surface-variant)]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold leading-snug">
                        {opt.title}
                      </p>
                      <p
                        className={`text-xs mt-0.5 leading-relaxed ${
                          active
                            ? 'opacity-85'
                            : 'text-[var(--md-on-surface-variant)]'
                        }`}
                      >
                        {opt.desc}
                      </p>
                    </div>
                    {active && <Check className="w-5 h-5 shrink-0 mt-1" />}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. Resolution Lock */}
          <section className="space-y-2.5">
            <h2 className="text-xs font-bold tracking-wide text-[var(--md-primary)] px-1">
              Resolution Lock
            </h2>
            <div className="m3-card rounded-[28px] p-4 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center shrink-0 mt-0.5">
                    <Lock className="w-4 h-4" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-[var(--md-on-surface)]">
                      Force 144p Lowest Resolution Lock
                    </p>
                    <p className="text-xs text-[var(--md-on-surface-variant)] mt-0.5">
                      Locks all channels to lowest bitrate for freeze-free playback.
                    </p>
                  </div>
                </div>
                <M3Switch
                  checked={prefs.force144pLock}
                  ariaLabel="Force 144p lowest resolution lock"
                  onChange={(checked) =>
                    onUpdatePrefs({
                      force144pLock: checked,
                      selectedQuality: checked ? '144p' : prefs.selectedQuality,
                    })
                  }
                />
              </div>

              <div className="flex flex-wrap gap-2 pt-3 border-t border-[var(--md-outline-variant)]">
                {QUALITY_CHOICES.map((q) => {
                  const lockedOut =
                    prefs.force144pLock && q !== '144p' && q !== 'Data Saver';
                  const active = prefs.force144pLock
                    ? q === '144p'
                    : prefs.selectedQuality === q;
                  return (
                    <button
                      key={q}
                      type="button"
                      disabled={lockedOut}
                      onClick={() => onUpdatePrefs({ selectedQuality: q })}
                      className={`m3-pressable min-h-[38px] px-4 rounded-full text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[var(--md-primary)] text-white'
                          : lockedOut
                            ? 'bg-[var(--md-surface-container-low)] text-[var(--md-on-surface-variant)] opacity-45 cursor-not-allowed'
                            : 'bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-highest)]'
                      }`}
                    >
                      {q}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 4. Low-End Device & RAM Optimization */}
          <section className="space-y-2.5">
            <h2 className="text-xs font-bold tracking-wide text-[var(--md-primary)] px-1">
              Low-End Device &amp; RAM Optimization
            </h2>
            <div className="m3-card rounded-[28px] p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-full bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0 mt-0.5">
                    <Cpu className="w-4 h-4" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-[var(--md-on-surface)]">
                      Low-End Device Compatibility Mode
                    </p>
                    <p className="text-xs text-[var(--md-on-surface-variant)] mt-0.5">
                      Caps HLS buffer to 3 MB RAM and disables heavy GPU blurs.
                    </p>
                  </div>
                </div>
                <M3Switch
                  checked={prefs.lowEndMode}
                  ariaLabel="Low-End Device Compatibility Mode"
                  onChange={(checked) => onUpdatePrefs({ lowEndMode: checked })}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--md-outline-variant)]">
                <span className="text-[11px] font-mono-tabular text-[var(--md-on-surface-variant)]">
                  Buffer Cap: {prefs.lowEndMode ? '3 MB / 10s' : '6 MB / 16s'} ·
                  EPG Virtualized
                </span>
                <button
                  type="button"
                  onClick={handleTrimMemory}
                  className="m3-pressable h-9 px-4 rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Free RAM Cache</span>
                </button>
              </div>
            </div>
          </section>
        </div>

        {/* Column 2: Check Connection, Real-Time EPG, Offline Storage, Install, Languages, History & Watchlist */}
        <div className="space-y-6">
          {/* 5. Check Connection — Streaming Server Latency & 144p Readiness */}
          <section className="space-y-2.5">
            <h2 className="text-xs font-bold tracking-wide text-[var(--md-primary)] px-1">
              Connection &amp; 144p Readiness
            </h2>
            <div className="m3-card rounded-[28px] p-4 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center shrink-0 mt-0.5">
                    {connTesting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Activity className="w-4 h-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[var(--md-on-surface)]">
                      Streaming Server Latency Check
                    </p>
                    <p className="text-xs text-[var(--md-on-surface-variant)] mt-0.5 leading-relaxed">
                      {connTesting
                        ? connStage || 'Testing live streaming servers...'
                        : 'Measures ping and speed to live Indian TV servers to verify 144p playback.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCheckConnection}
                  className={`m3-pressable min-h-[40px] px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                    connTesting
                      ? 'bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)]'
                      : 'bg-[var(--md-primary)] text-white hover:brightness-110'
                  }`}
                >
                  {connTesting ? (
                    <span>Cancel</span>
                  ) : (
                    <>
                      <Activity className="w-3.5 h-3.5" />
                      <span>{connReport ? 'Check Again' : 'Check Connection'}</span>
                    </>
                  )}
                </button>
              </div>

              {/* Verdict Feedback Banner */}
              {connReport && !connTesting && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`rounded-[20px] p-3.5 border space-y-2.5 ${
                    connReport.verdict === 'ready'
                      ? 'bg-emerald-500/10 border-emerald-500/30'
                      : connReport.verdict === 'marginal'
                        ? 'bg-amber-500/10 border-amber-500/30'
                        : 'bg-rose-500/10 border-rose-500/30'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {connReport.verdict === 'ready' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0 mt-0.5" />
                    ) : connReport.verdict === 'offline' ? (
                      <WifiOff className="w-4 h-4 text-rose-700 dark:text-rose-300 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          connReport.verdict === 'marginal'
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-rose-700 dark:text-rose-300'
                        }`}
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-xs font-bold leading-snug ${
                          connReport.verdict === 'ready'
                            ? 'text-emerald-800 dark:text-emerald-200'
                            : connReport.verdict === 'marginal'
                              ? 'text-amber-800 dark:text-amber-200'
                              : 'text-rose-800 dark:text-rose-200'
                        }`}
                      >
                        {connReport.headline}
                      </p>
                      <p className="text-xs text-[var(--md-on-surface)]/85 mt-1 leading-relaxed">
                        {connReport.recommendation}
                      </p>
                    </div>
                  </div>

                  {/* 1-Tap Remediation Actions when network is too slow, marginal, or offline */}
                  {connReport.verdict === 'too-slow' && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {prefs.streamMode !== 'audio-saver' && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdatePrefs({
                              streamMode: 'audio-saver',
                              force144pLock: true,
                              selectedQuality: '144p',
                            })
                          }
                          className="m3-pressable min-h-[38px] px-3.5 rounded-full bg-[var(--md-primary)] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Headphones className="w-3.5 h-3.5" />
                          <span>Switch to Audio Saver</span>
                        </button>
                      )}
                      {prefs.streamMode !== 'zero-data' && (
                        <button
                          type="button"
                          onClick={() => onUpdatePrefs({ streamMode: 'zero-data' })}
                          className="m3-pressable min-h-[38px] px-3.5 rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <WifiOff className="w-3.5 h-3.5" />
                          <span>Zero-Data Offline</span>
                        </button>
                      )}
                    </div>
                  )}

                  {connReport.verdict === 'offline' && prefs.streamMode !== 'zero-data' && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => onUpdatePrefs({ streamMode: 'zero-data' })}
                        className="m3-pressable min-h-[38px] px-3.5 rounded-full bg-[var(--md-primary)] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <WifiOff className="w-3.5 h-3.5" />
                        <span>Enable Zero-Data Offline Mode</span>
                      </button>
                    </div>
                  )}

                  {connReport.verdict === 'marginal' &&
                    (!prefs.force144pLock || !prefs.lowEndMode) && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdatePrefs({
                              force144pLock: true,
                              selectedQuality: '144p',
                              lowEndMode: true,
                            })
                          }
                          className="m3-pressable min-h-[38px] px-3.5 rounded-full bg-[var(--md-primary)] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Lock 144p &amp; Low-End Mode</span>
                        </button>
                      </div>
                    )}
                </div>
              )}

              {/* Tabular Latency & Speed Summary Strip */}
              {connReport && !connTesting && (
                <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[var(--md-outline-variant)]">
                  <div>
                    <p className="text-[11px] text-[var(--md-on-surface-variant)]">
                      Server Latency
                    </p>
                    <p className="text-sm font-bold font-mono-tabular text-[var(--md-on-surface)] mt-0.5">
                      {connReport.avgServerLatencyMs !== null
                        ? `${connReport.avgServerLatencyMs} ms`
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[var(--md-on-surface-variant)]">
                      Est. Speed
                    </p>
                    <p className="text-sm font-bold font-mono-tabular text-[var(--md-on-surface)] mt-0.5">
                      {formatSpeedLabel(connReport.estimatedKbps)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[var(--md-on-surface-variant)]">
                      Relay Ping
                    </p>
                    <p className="text-sm font-bold font-mono-tabular text-[var(--md-on-surface)] mt-0.5">
                      {connReport.relayLatencyMs !== null
                        ? `${connReport.relayLatencyMs} ms`
                        : '—'}
                    </p>
                  </div>
                </div>
              )}

              {/* Per-Server Probe Breakdown */}
              {liveServers.length > 0 && (
                <div className="pt-3 border-t border-[var(--md-outline-variant)] divide-y divide-[var(--md-outline-variant)]">
                  {liveServers.map((srv) => (
                    <div
                      key={srv.id}
                      className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--md-on-surface)] truncate">
                          {srv.label}
                        </p>
                        <p className="text-[11px] font-mono-tabular text-[var(--md-on-surface-variant)] truncate">
                          {srv.host}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-mono-tabular font-semibold whitespace-nowrap shrink-0 ${
                          srv.status === 'ok'
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : srv.status === 'slow'
                              ? 'text-amber-700 dark:text-amber-300'
                              : srv.status === 'error'
                                ? 'text-rose-700 dark:text-rose-300'
                                : 'text-[var(--md-on-surface-variant)]'
                        }`}
                      >
                        {srv.status === 'testing'
                          ? 'Testing...'
                          : srv.status === 'pending'
                            ? 'Waiting'
                            : srv.status === 'error'
                              ? srv.errorReason || 'Failed'
                              : `${srv.latencyMs} ms`}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {connReport && !connTesting && (
                <p className="text-[11px] font-mono-tabular text-[var(--md-on-surface-variant)] pt-2 border-t border-[var(--md-outline-variant)]">
                  144p target: &ge; {MIN_144P_KBPS} kbps &amp; &lt; 1500 ms
                  {connReport.networkType ? ` · ${connReport.networkType}` : ''}
                  {' · '}
                  {connReport.reachableCount}/{connReport.totalServers} servers · Tested{' '}
                  {formatRelativeTime(connReport.testedAt)}
                </p>
              )}
            </div>
          </section>

          {/* 6. Real-Time EPG & Offline Storage */}
          <section className="space-y-2.5">
            <h2 className="text-xs font-bold tracking-wide text-[var(--md-primary)] px-1">
              Real-Time EPG &amp; Offline Storage
            </h2>
            <div className="m3-card rounded-[28px] p-4 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                    <Radio className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[var(--md-on-surface)]">
                      Real-Time Indian XMLTV EPG
                    </p>
                    <p className="text-xs text-[var(--md-on-surface-variant)] mt-0.5 font-mono-tabular">
                      {epgStatus.state === 'syncing'
                        ? 'Streaming live XMLTV feed...'
                        : epgStatus.state === 'ready'
                          ? `${epgStatus.channelsWithEpg.toLocaleString()} channels · ${epgStatus.totalProgrammes.toLocaleString()} schedules`
                          : 'Tap Sync EPG to fetch live Indian TV guide'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={epgStatus.state === 'syncing'}
                  onClick={onRefreshEpg}
                  className="m3-pressable h-9 px-3.5 rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      epgStatus.state === 'syncing' ? 'animate-spin' : ''
                    }`}
                  />
                  <span>
                    {epgStatus.state === 'syncing' ? 'Syncing' : 'Sync EPG'}
                  </span>
                </button>
              </div>

              <div className="pt-3.5 border-t border-[var(--md-outline-variant)] flex items-start gap-3">
                <span className="w-9 h-9 rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)] flex items-center justify-center shrink-0 mt-0.5">
                  <HardDrive className="w-4 h-4" />
                </span>
                <div>
                  <p className="text-sm font-bold text-[var(--md-on-surface)]">
                    7-Day EPG &amp; Media Offline Cache
                  </p>
                  <p className="text-xs text-[var(--md-on-surface-variant)] mt-0.5 font-mono-tabular">
                    {cacheStats?.epgCachedAt
                      ? `${cacheStats.cachedProgramCount} programs · ${cacheStats.cachedAssetCount} posters (${cacheStats.estimatedSizeKB} KB)`
                      : 'Cache schedules & artwork locally for instant offline startup'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={cachingBusy}
                  onClick={handleCacheOffline}
                  className="m3-pressable h-10 px-5 rounded-full bg-[var(--md-primary)] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    {cachingBusy
                      ? 'Caching...'
                      : cacheStats?.epgCachedAt
                        ? 'Refresh Offline Cache'
                        : 'Cache All Offline'}
                  </span>
                </button>

                {(cacheStats?.epgCachedAt || epgStatus.state === 'ready') && (
                  <button
                    type="button"
                    disabled={cachingBusy}
                    onClick={handleClearCache}
                    className="m3-pressable h-10 px-4 rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)] text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Cache</span>
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* 6. In-App PWA Install */}
          {!isInstalled && (isInstallable || isIOS) && (
            <section className="space-y-2.5">
              <h2 className="text-xs font-bold tracking-wide text-[var(--md-primary)] px-1">
                Install App
              </h2>
              <div className="m3-card rounded-[28px] p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="w-9 h-9 rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center shrink-0 mt-0.5">
                      <Smartphone className="w-4 h-4" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-[var(--md-on-surface)]">
                        Install GeoTv Ultra
                      </p>
                      <p className="text-xs text-[var(--md-on-surface-variant)] mt-0.5">
                        Launch full-screen with instant offline EPG caching.
                      </p>
                    </div>
                  </div>
                  {isInstallable ? (
                    <button
                      type="button"
                      onClick={install}
                      className="m3-pressable h-10 px-5 rounded-full bg-[var(--md-primary)] text-white text-xs font-bold whitespace-nowrap shrink-0"
                    >
                      Install
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowIOSGuide((s) => !s)}
                      className="m3-pressable h-10 px-5 rounded-full bg-[var(--md-primary)] text-white text-xs font-bold whitespace-nowrap shrink-0"
                    >
                      iOS Guide
                    </button>
                  )}
                </div>
                {showIOSGuide && (
                  <div className="p-3.5 rounded-2xl bg-[var(--md-surface-container-low)] border border-[var(--md-outline-variant)] text-xs text-[var(--md-on-surface)] leading-relaxed">
                    1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
                    <br />
                    2. Scroll down and tap <strong>Add to Home Screen</strong>.
                  </div>
                )}
              </div>
            </section>
          )}

          {/* 7. Preferred Languages */}
          <section className="space-y-2.5">
            <h2 className="text-xs font-bold tracking-wide text-[var(--md-primary)] px-1">
              Preferred Languages
            </h2>
            <div className="m3-card rounded-[28px] p-4 flex flex-wrap gap-2">
              {ALL_LANGUAGES.map((lang) => {
                const selected = prefs.preferredLanguages.includes(lang);
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => togglePreferredLang(lang)}
                    className={`m3-pressable min-h-[38px] px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                      selected
                        ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] border border-[var(--md-primary)]'
                        : 'bg-[var(--md-surface-container-low)] border border-[var(--md-outline-variant)] text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-high)]'
                    }`}
                  >
                    {selected && <Check className="w-3.5 h-3.5" />}
                    <span>{lang}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 8. Watch History */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-bold tracking-wide text-[var(--md-primary)]">
                Watch History ({watchHistory.length})
              </h2>
              {watchHistory.length > 0 && (
                <button
                  type="button"
                  onClick={onClearWatchHistory}
                  className="text-xs font-semibold text-[var(--md-on-surface-variant)] hover:text-[var(--md-primary)] whitespace-nowrap"
                >
                  Clear All
                </button>
              )}
            </div>

            <div className="m3-card rounded-[28px] p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center shrink-0 mt-0.5">
                    <History className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[var(--md-on-surface)]">
                      Save Watch History
                    </p>
                    <p className="text-xs text-[var(--md-on-surface-variant)] mt-0.5">
                      Remember recently played channels &amp; shows for 1-tap resume.
                    </p>
                  </div>
                </div>
                <M3Switch
                  checked={prefs.saveWatchHistory}
                  ariaLabel="Save Watch History"
                  onChange={(checked) =>
                    onUpdatePrefs({ saveWatchHistory: checked })
                  }
                />
              </div>

              {watchHistory.length === 0 ? (
                <div className="pt-3 border-t border-[var(--md-outline-variant)] text-xs text-[var(--md-on-surface-variant)]">
                  {prefs.saveWatchHistory
                    ? 'Channels you watch will appear here for quick replay.'
                    : 'Watch history saving is paused.'}
                </div>
              ) : (
                <div className="pt-3 border-t border-[var(--md-outline-variant)] space-y-1.5 max-h-[340px] overflow-y-auto no-scrollbar">
                  {watchHistory.slice(0, 12).map((entry) => {
                    const ch = channels.find((c) => c.id === entry.channelId);
                    return (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between gap-2.5 p-2.5 rounded-[18px] bg-[var(--md-surface-container-low)]"
                      >
                        {ch && (
                          <ChannelLogoTile
                            channel={ch}
                            size="sm"
                            showName={false}
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-[var(--md-on-surface)] truncate">
                            {entry.channelName}
                          </p>
                          <p className="text-[11px] text-[var(--md-on-surface)]/80 truncate">
                            {entry.programTitle}
                          </p>
                          <p className="text-[10px] font-mono-tabular text-[var(--md-on-surface-variant)] truncate mt-0.5">
                            {entry.genre} · {entry.language} ·{' '}
                            {formatRelativeTime(entry.watchedAt)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {ch && (
                            <button
                              type="button"
                              onClick={() => onPlayChannel(ch)}
                              aria-label={`Replay ${entry.channelName}`}
                              className="m3-pressable w-9 h-9 rounded-full bg-[var(--md-primary)] text-white flex items-center justify-center"
                            >
                              <Play className="w-3.5 h-3.5 fill-white translate-x-0.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onRemoveWatchHistory(entry.id)}
                            aria-label={`Remove ${entry.channelName} from history`}
                            className="m3-pressable w-9 h-9 rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)] flex items-center justify-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* 9. Watchlist */}
          <section className="space-y-2.5">
            <h2 className="text-xs font-bold tracking-wide text-[var(--md-primary)] px-1">
              My Watchlist ({watchlist.length})
            </h2>
            {watchlist.length === 0 ? (
              <div className="m3-card rounded-[28px] p-4 text-xs text-[var(--md-on-surface-variant)] flex items-center gap-3">
                <Bookmark className="w-4 h-4 shrink-0" />
                <span>
                  Tap Watchlist on any show or upcoming EPG program to save it here.
                </span>
              </div>
            ) : (
              <div className="m3-card rounded-[28px] p-2 space-y-1.5">
                {watchlist.map((entry) => {
                  const ch = channels.find((c) => c.id === entry.channelId);
                  return (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-[20px] bg-[var(--md-surface-container-low)]"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[var(--md-on-surface)] truncate">
                          {entry.title}
                        </p>
                        <p className="text-xs text-[var(--md-on-surface-variant)] truncate">
                          {entry.channelName} · {entry.scheduleLabel}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {ch && (
                          <button
                            type="button"
                            onClick={() => onPlayChannel(ch)}
                            aria-label={`Play ${entry.channelName}`}
                            className="m3-pressable w-9 h-9 rounded-full bg-[var(--md-primary)] text-white flex items-center justify-center"
                          >
                            <Play className="w-3.5 h-3.5 fill-white translate-x-0.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRemoveWatchlist(entry.id)}
                          aria-label={`Remove ${entry.title}`}
                          className="m3-pressable w-9 h-9 rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)] flex items-center justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
