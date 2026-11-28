import {
  Bookmark,
  Check,
  Cpu,
  Download,
  HardDrive,
  Headphones,
  Lock,
  Play,
  Radio,
  RefreshCw,
  Smartphone,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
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
  UserPreferences,
  WatchlistEntry,
} from '../types/tv';
import {
  type OfflineCacheStats,
  cacheAllOfflineData,
  clearOfflineCache,
  formatBytesCompact,
  getOfflineCacheStats,
} from '../utils/offlineCache';
import { clearRealtimeEpgCache } from '../utils/realtimeDirectory';

interface ProfileModalProps {
  open: boolean;
  channels: Channel[];
  prefs: UserPreferences;
  watchlist: WatchlistEntry[];
  streamStats: StreamStats | null;
  epgStatus: RealtimeEpgStatus;
  onClose: () => void;
  onUpdatePrefs: (patch: Partial<UserPreferences>) => void;
  onRemoveWatchlist: (id: string) => void;
  onPlayChannel: (ch: Channel) => void;
  onRefreshEpg: () => void;
  onMemoryCleaned?: () => void;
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

export const ProfileModal: React.FC<ProfileModalProps> = ({
  open,
  channels,
  prefs,
  watchlist,
  streamStats,
  epgStatus,
  onClose,
  onUpdatePrefs,
  onRemoveWatchlist,
  onPlayChannel,
  onRefreshEpg,
  onMemoryCleaned,
}) => {
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [cacheStats, setCacheStats] = useState<OfflineCacheStats | null>(null);
  const [cachingBusy, setCachingBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    getOfflineCacheStats().then(setCacheStats);
  }, [open]);

  if (!open) return null;

  const togglePreferredLang = (lang: Language) => {
    const exists = prefs.preferredLanguages.includes(lang);
    const next = exists
      ? prefs.preferredLanguages.filter((l) => l !== lang)
      : [...prefs.preferredLanguages, lang];
    onUpdatePrefs({
      preferredLanguages: next.length > 0 ? next : ['Hindi'],
    });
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
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="liquid-glass-sheet w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl max-h-[88vh] overflow-y-auto no-scrollbar p-5 sm:p-6"
      >
        <div className="w-10 h-1.5 rounded-full bg-white/20 mx-auto mb-4 sm:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-xl font-bold text-white">
              GeoTv Ultra Settings
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5 flex items-center gap-1.5">
              {isOnline ? (
                <>
                  <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                  <span>
                    Online · Session Data:{' '}
                    <strong className="font-mono-tabular text-zinc-200">
                      {formatBytesCompact(streamStats?.sessionBytes || 0)}
                    </strong>
                  </span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-amber-400" />
                  <span>Offline Mode · Serving Cached EPG & 0 KB Engine</span>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-5 space-y-6">
          {/* 1. Data Minimization & Live Stream Mode */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Data Saver & Playback Engine
            </h3>
            <div className="space-y-2">
              {STREAM_MODE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = prefs.streamMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdatePrefs({ streamMode: opt.id })}
                    className={`w-full flex items-start gap-3 p-3.5 rounded-2xl border text-left transition-colors ${
                      active
                        ? 'bg-[#D90026]/16 border-[#D90026]/50'
                        : 'bg-[#18181B] border-white/10 hover:border-white/25'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 mt-0.5 shrink-0 ${
                        active ? 'text-[#ff3b5c]' : 'text-zinc-400'
                      }`}
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-white">
                        {opt.title}
                      </p>
                      <p className="text-xs text-zinc-400 mt-0.5">{opt.desc}</p>
                    </div>
                    {active && (
                      <Check className="w-4 h-4 text-[#D90026] shrink-0 mt-0.5" />
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Forced 144p Lock */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Resolution Lock
            </h3>

            <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#18181B] border border-white/10 cursor-pointer">
              <div className="flex items-start gap-3">
                <Lock className="w-4 h-4 text-[#D90026] mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-white">
                    Force 144p Lowest Resolution Lock
                  </p>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Prevents HLS bitrate upscaling so streams stay freeze-free on slow networks.
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.force144pLock}
                onChange={(e) =>
                  onUpdatePrefs({
                    force144pLock: e.target.checked,
                    selectedQuality: e.target.checked
                      ? '144p'
                      : prefs.selectedQuality,
                  })
                }
                className="w-5 h-5 accent-[#D90026] shrink-0 cursor-pointer"
              />
            </label>

            <div className="flex flex-wrap gap-2">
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
                    className={`min-h-[38px] px-3.5 rounded-full text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[#D90026] text-white'
                        : lockedOut
                          ? 'bg-white/5 text-zinc-500 cursor-not-allowed'
                          : 'bg-[#18181B] border border-white/15 text-zinc-200 hover:border-white/30'
                    }`}
                  >
                    {q}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. Low-End Device & RAM Optimization */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Low-End Device & RAM Optimization
            </h3>
            <div className="p-4 rounded-2xl bg-[#18181B] border border-white/10 space-y-3">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div className="flex items-start gap-3">
                  <Cpu className="w-4 h-4 text-sky-400 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-white">
                      Low-End Device Compatibility Mode
                    </p>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Caps HLS buffer to 3 MB RAM, strips GPU backdrop blurs, and keeps smooth 140ms compositor transitions.
                    </p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.lowEndMode}
                  onChange={(e) =>
                    onUpdatePrefs({ lowEndMode: e.target.checked })
                  }
                  className="w-5 h-5 accent-[#D90026] shrink-0 cursor-pointer"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                <span className="text-[11px] font-mono-tabular text-zinc-400">
                  Buffer Cap: {prefs.lowEndMode ? '3 MB / 10s' : '6 MB / 16s'} ·
                  EPG Windowed
                </span>
                <button
                  type="button"
                  onClick={handleTrimMemory}
                  className="h-8 px-3 rounded-full bg-white/10 hover:bg-white/15 text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Free RAM Cache</span>
                </button>
              </div>
            </div>
          </section>

          {/* 4. Real-Time EPG & Offline Caching Manager */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Real-Time EPG &amp; Offline Storage
            </h3>
            <div className="p-4 rounded-2xl bg-[#18181B] border border-white/10 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <Radio
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      epgStatus.state === 'ready'
                        ? 'text-emerald-400'
                        : epgStatus.state === 'syncing'
                          ? 'text-amber-400 animate-pulse'
                          : 'text-zinc-400'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">
                      {channels.length.toLocaleString()} Indian Channels · Real-Time XMLTV EPG
                    </p>
                    <p className="text-xs text-zinc-400 mt-0.5 font-mono-tabular">
                      {epgStatus.state === 'syncing'
                        ? 'Streaming live XMLTV feed via low-RAM gzip parser...'
                        : epgStatus.state === 'ready'
                          ? `${epgStatus.channelsWithEpg.toLocaleString()} channels · ${epgStatus.totalProgrammes.toLocaleString()} live schedules synced`
                          : 'Tap Sync Live EPG to fetch current Indian TV guide'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={epgStatus.state === 'syncing'}
                  onClick={onRefreshEpg}
                  className="h-9 px-3 rounded-full bg-[#D90026]/20 border border-[#D90026]/45 hover:bg-[#D90026]/30 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      epgStatus.state === 'syncing' ? 'animate-spin' : ''
                    }`}
                  />
                  <span>{epgStatus.state === 'syncing' ? 'Syncing' : 'Sync EPG'}</span>
                </button>
              </div>

              <div className="pt-3 border-t border-white/10 flex items-start gap-3">
                <HardDrive className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-white">
                    7-Day EPG &amp; Media Offline Cache
                  </p>
                  <p className="text-xs text-zinc-400 mt-0.5 font-mono-tabular">
                    {cacheStats?.epgCachedAt
                      ? `${cacheStats.cachedProgramCount} programs · ${cacheStats.cachedAssetCount} posters (${cacheStats.estimatedSizeKB} KB cached)`
                      : 'Cache schedules & artwork locally for instant offline startup'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={cachingBusy}
                  onClick={handleCacheOffline}
                  className="h-10 px-4 rounded-full bg-white text-[#0A0A0C] hover:bg-zinc-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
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
                    className="h-10 px-4 rounded-full bg-white/10 hover:bg-white/15 text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Cache</span>
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* 5. In-App PWA Install */}
          {!isInstalled && (isInstallable || isIOS) && (
            <section className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Install App
              </h3>
              <div className="p-4 rounded-2xl bg-[#18181B] border border-white/10 flex items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Smartphone className="w-4 h-4 text-[#D90026] mt-0.5 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-white">
                      Install GeoTv Ultra on Home Screen
                    </p>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Launch full-screen with instant offline EPG caching.
                    </p>
                  </div>
                </div>
                {isInstallable ? (
                  <button
                    type="button"
                    onClick={install}
                    className="h-10 px-4 rounded-full bg-[#D90026] hover:bg-[#b80020] text-xs font-semibold text-white whitespace-nowrap shrink-0"
                  >
                    Install App
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowIOSGuide((s) => !s)}
                    className="h-10 px-4 rounded-full bg-[#D90026] hover:bg-[#b80020] text-xs font-semibold text-white whitespace-nowrap shrink-0"
                  >
                    Install on iOS
                  </button>
                )}
              </div>
              {showIOSGuide && (
                <div className="p-3.5 rounded-2xl bg-white/8 border border-white/15 text-xs text-zinc-200 leading-relaxed">
                  1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
                  <br />
                  2. Scroll down and tap <strong>Add to Home Screen</strong>.
                </div>
              )}
            </section>
          )}

          {/* 6. Preferred Languages */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Preferred Languages
            </h3>
            <div className="flex flex-wrap gap-2">
              {ALL_LANGUAGES.map((lang) => {
                const selected = prefs.preferredLanguages.includes(lang);
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => togglePreferredLang(lang)}
                    className={`min-h-[38px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                      selected
                        ? 'bg-[#D90026] text-white'
                        : 'bg-[#18181B] border border-white/12 text-zinc-300 hover:text-white'
                    }`}
                  >
                    {selected && <Check className="w-3.5 h-3.5" />}
                    <span>{lang}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 7. Watchlist */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              My Watchlist ({watchlist.length})
            </h3>
            {watchlist.length === 0 ? (
              <div className="p-4 rounded-2xl bg-[#18181B] border border-white/10 text-xs text-zinc-400 flex items-center gap-2.5">
                <Bookmark className="w-4 h-4 text-zinc-500 shrink-0" />
                <span>
                  Tap &quot;+ Watchlist&quot; on any show or upcoming EPG program to save it here.
                </span>
              </div>
            ) : (
              <div className="space-y-2">
                {watchlist.map((entry) => {
                  const ch = channels.find((c) => c.id === entry.channelId);
                  return (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[#18181B] border border-white/10"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {entry.title}
                        </p>
                        <p className="text-xs text-zinc-400 truncate">
                          {entry.channelName} · {entry.scheduleLabel}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {ch && (
                          <button
                            type="button"
                            onClick={() => {
                              onPlayChannel(ch);
                              onClose();
                            }}
                            aria-label={`Play ${entry.channelName}`}
                            className="w-9 h-9 rounded-full bg-[#D90026] hover:bg-[#b80020] text-white flex items-center justify-center"
                          >
                            <Play className="w-3.5 h-3.5 fill-white translate-x-0.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRemoveWatchlist(entry.id)}
                          aria-label={`Remove ${entry.title}`}
                          className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-zinc-300 flex items-center justify-center"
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
