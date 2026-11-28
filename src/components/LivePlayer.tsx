import {
  Check,
  Headphones,
  Languages,
  Link2,
  ListVideo,
  Lock,
  LockOpen,
  Maximize,
  Minimize,
  Pause,
  Play,
  Radio,
  Search,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  Channel,
  Language,
  ProgramSlot,
  QualityOption,
  StreamMode,
  StreamStats,
} from '../types/tv';
import { formatBytesCompact } from '../utils/offlineCache';
import { ChannelLogoTile } from './ChannelLogoTile';
import { StreamEngineCanvas } from './StreamEngineCanvas';

interface LivePlayerProps {
  channels: Channel[];
  channel: Channel;
  program: ProgramSlot;
  isLive: boolean;
  isPlaying: boolean;
  isMuted: boolean;
  force144pLock: boolean;
  selectedQuality: QualityOption;
  streamMode: StreamMode;
  audioLanguage: Language;
  lowEndMode: boolean;
  customStreamUrl?: string;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onUnmuteExplicit: () => void;
  onGoLive: () => void;
  onChangeQuality: (q: QualityOption) => void;
  onToggleForce144p: (val: boolean) => void;
  onChangeStreamMode: (mode: StreamMode) => void;
  onChangeAudioLanguage: (lang: Language) => void;
  onSelectChannel: (ch: Channel) => void;
  onSaveCustomStream: (channelId: string, url: string) => void;
  onEnterMiniPlayer?: () => void;
  onClose?: () => void;
  onStatsUpdate?: (stats: StreamStats) => void;
}

const QUALITY_OPTIONS: Array<{
  value: QualityOption;
  label: string;
  detail: string;
}> = [
  {
    value: '144p',
    label: '144p Video Quality',
    detail: 'Crisp 144p low-data live relay · Prevents freezes',
  },
  {
    value: 'Data Saver',
    label: 'Data Saver',
    detail: 'Lowest 144p HLS bitrate · RAM-capped buffer',
  },
  { value: '240p', label: '240p Standard', detail: 'Unlock 144p lock to enable' },
  { value: '320p', label: '360p Sharp', detail: 'Unlock 144p lock to enable' },
  { value: 'Auto', label: 'Auto', detail: 'Adaptive quality based on network' },
];

export const LivePlayer: React.FC<LivePlayerProps> = ({
  channels,
  channel,
  program,
  isLive,
  isPlaying,
  isMuted,
  force144pLock,
  selectedQuality,
  streamMode,
  audioLanguage,
  lowEndMode,
  customStreamUrl,
  onTogglePlay,
  onToggleMute,
  onUnmuteExplicit,
  onGoLive,
  onChangeQuality,
  onToggleForce144p,
  onChangeStreamMode,
  onChangeAudioLanguage,
  onSelectChannel,
  onSaveCustomStream,
  onClose,
  onStatsUpdate,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [activeDrawer, setActiveDrawer] = useState<
    null | 'quality' | 'audio' | 'channels' | 'streamUrl'
  >(null);
  const [channelQuery, setChannelQuery] = useState('');
  const [urlInput, setUrlInput] = useState(customStreamUrl || '');
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [autoplayMuted, setAutoplayMuted] = useState(false);
  const [unmuteSignal, setUnmuteSignal] = useState(0);
  const [isScreenLocked, setIsScreenLocked] = useState(false);
  const [unlockHintVisible, setUnlockHintVisible] = useState(false);

  const drawerChannels = useMemo(() => {
    const q = channelQuery.trim().toLowerCase();
    if (!q) return channels.slice(0, 36);
    const matches: Channel[] = [];
    for (let i = 0; i < channels.length; i++) {
      const ch = channels[i];
      if (
        ch.name.toLowerCase().includes(q) ||
        ch.shortName.toLowerCase().includes(q) ||
        ch.language.toLowerCase().includes(q) ||
        ch.genre.toLowerCase().includes(q)
      ) {
        matches.push(ch);
        if (matches.length >= 36) break;
      }
    }
    return matches;
  }, [channels, channelQuery]);

  const [stats, setStats] = useState<StreamStats>({
    activeMode: streamMode === 'zero-data' ? 'zero-data' : 'hls-live',
    resolutionLabel: '144p',
    bitrateKbps: 0,
    sessionBytes: 0,
    status: streamMode === 'zero-data' ? 'zero-data' : 'connecting',
    hasAudio: !isMuted,
  });

  useEffect(() => {
    setUrlInput(customStreamUrl || '');
  }, [customStreamUrl, channel.id]);

  useEffect(() => {
    if (!controlsVisible || !isPlaying || activeDrawer) return;
    const timer = window.setTimeout(() => setControlsVisible(false), 3800);
    return () => window.clearTimeout(timer);
  }, [controlsVisible, isPlaying, activeDrawer]);

  useEffect(() => {
    if (!isScreenLocked || !unlockHintVisible) return;
    const timer = window.setTimeout(() => setUnlockHintVisible(false), 2600);
    return () => window.clearTimeout(timer);
  }, [isScreenLocked, unlockHintVisible]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen restricted in embedded preview
    }
  };

  const handleStats = (next: StreamStats) => {
    setStats(next);
    onStatsUpdate?.(next);
  };

  return (
    <div
      ref={containerRef}
      onClick={() => {
        if (isScreenLocked) {
          setUnlockHintVisible(true);
          return;
        }
        if (!activeDrawer) setControlsVisible((v) => !v);
      }}
      className="relative w-full aspect-video bg-[#0A0A0C] overflow-hidden select-none group"
    >
      {/* Underlying Real-Time HLS / Low-RAM 144p / Zero-Data Engine */}
      <StreamEngineCanvas
        key={channel.id}
        channel={channel}
        program={program}
        isLive={isLive}
        isPlaying={isPlaying}
        isMuted={isMuted}
        force144pLock={force144pLock}
        selectedQuality={selectedQuality}
        streamMode={streamMode}
        audioLanguage={audioLanguage}
        lowEndMode={lowEndMode}
        customStreamUrl={customStreamUrl}
        videoFit="contain"
        unmuteSignal={unmuteSignal}
        onFallbackNotice={setFallbackNotice}
        onAutoplayMuted={setAutoplayMuted}
        onStatsUpdate={handleStats}
      />

      {/* One-Tap Sound Unlock Pill when Browser Restricts Initial Unmuted Autoplay */}
      {(autoplayMuted || isMuted) && isPlaying && !activeDrawer && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setAutoplayMuted(false);
            setUnmuteSignal((n) => n + 1);
            onUnmuteExplicit();
          }}
          className="absolute bottom-14 left-1/2 -translate-x-1/2 z-20 h-10 px-4 rounded-full bg-[#D90026] hover:bg-[#b80020] text-white text-xs font-bold inline-flex items-center gap-2 shadow-[0_6px_24px_rgba(217,0,38,0.65)] transition-transform active:scale-95 whitespace-nowrap"
        >
          <Volume2 className="w-4 h-4" />
          <span>Tap for Original Live Sound</span>
        </button>
      )}

      {/* Fallback Notice */}
      {fallbackNotice && (
        <div className="absolute top-12 left-3 right-3 z-20 flex items-center justify-between gap-2 rounded-xl bg-black/85 border border-white/15 px-3 py-2 text-xs text-zinc-200">
          <span className="truncate">{fallbackNotice}</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setFallbackNotice(null);
            }}
            className="text-zinc-400 hover:text-white shrink-0"
            aria-label="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Player Touch Screen Lock Overlay (Blocks Accidental Taps While Watching) */}
      {isScreenLocked && (
        <div className="absolute inset-0 z-25 flex items-end justify-center pb-5 pointer-events-none">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsScreenLocked(false);
              setUnlockHintVisible(false);
              setControlsVisible(true);
            }}
            aria-label="Unlock player screen"
            className={`pointer-events-auto liquid-glass-btn min-h-[42px] px-4 rounded-full inline-flex items-center gap-2 text-xs font-bold text-white transition-opacity duration-200 ${
              unlockHintVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            <LockOpen className="w-4 h-4 text-[#D90026]" />
            <span>Screen Locked · Tap to Unlock</span>
          </button>
        </div>
      )}

      {/* Clean Previous OS-Style Controls Overlay */}
      <div
        className={`absolute inset-0 z-10 flex flex-col justify-between p-3 sm:p-4 transition-opacity duration-150 ${
          !isScreenLocked && (controlsVisible || !isPlaying || activeDrawer)
            ? 'opacity-100'
            : 'opacity-0 pointer-events-none'
        }`}
        style={{
          background:
            'linear-gradient(180deg, rgba(10,10,12,0.74) 0%, rgba(10,10,12,0.06) 36%, rgba(10,10,12,0.14) 66%, rgba(10,10,12,0.88) 100%)',
        }}
      >
        {/* Top Overlay Row */}
        <div
          className="flex items-center justify-between gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-2 min-w-0">
            {isLive ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D90026] px-2.5 py-1 text-[11px] font-bold tracking-wide text-white shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                {stats.status === 'recovering' ? 'SYNC' : 'LIVE'}
              </span>
            ) : (
              <button
                type="button"
                onClick={onGoLive}
                className="inline-flex items-center gap-1.5 rounded-full liquid-glass-btn px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#D90026]/80 transition-colors shrink-0"
              >
                <Radio className="w-3 h-3 text-[#D90026]" />
                Catch-Up · Go Live
              </button>
            )}

            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-white/90 truncate">
              <Lock className="w-3 h-3 text-emerald-400 shrink-0" />
              <span className="font-mono-tabular">{stats.resolutionLabel}</span>
              <span className="text-white/40">·</span>
              <span className="text-emerald-300 font-mono-tabular">
                {stats.activeMode === 'zero-data'
                  ? '0 KB Offline'
                  : `${formatBytesCompact(stats.sessionBytes)} used`}
              </span>
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                setActiveDrawer(activeDrawer === 'streamUrl' ? null : 'streamUrl')
              }
              title="Custom M3U8 / HLS URL"
              className="liquid-glass-btn h-9 px-2.5 rounded-full inline-flex items-center gap-1.5 text-xs font-medium text-white whitespace-nowrap"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span className="hidden md:inline">M3U8</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setActiveDrawer(activeDrawer === 'channels' ? null : 'channels')
              }
              title="Quick Channel Switcher"
              className="liquid-glass-btn h-9 px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-medium text-white whitespace-nowrap"
            >
              <ListVideo className="w-3.5 h-3.5" />
              <span>Channels</span>
            </button>

            {onClose && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                aria-label="Close video player"
                title="Close video player"
                className="liquid-glass-btn h-9 w-9 rounded-full hover:bg-[#D90026] inline-flex items-center justify-center text-white transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Center Play / Pause Button */}
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTogglePlay();
            }}
            aria-label={isPlaying ? 'Pause stream' : 'Play stream'}
            className="liquid-glass-btn w-14 h-14 sm:w-16 sm:h-16 rounded-full flex items-center justify-center text-white active:scale-95 transition-transform"
          >
            {isPlaying ? (
              <Pause className="w-6 h-6 sm:w-7 sm:h-7 fill-white" />
            ) : (
              <Play className="w-6 h-6 sm:w-7 sm:h-7 fill-white translate-x-0.5" />
            )}
          </button>
        </div>

        {/* Bottom Control Strip */}
        <div
          className="flex items-center justify-between gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="w-9 h-9 rounded-full liquid-glass-btn flex items-center justify-center text-white"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4 translate-x-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                if (autoplayMuted || isMuted) {
                  setAutoplayMuted(false);
                  setUnmuteSignal((n) => n + 1);
                  if (isMuted) {
                    onToggleMute();
                  } else {
                    onUnmuteExplicit();
                  }
                } else {
                  onToggleMute();
                }
              }}
              aria-label={isMuted || autoplayMuted ? 'Unmute sound' : 'Mute sound'}
              className="w-9 h-9 rounded-full liquid-glass-btn flex items-center justify-center text-white"
            >
              {isMuted || autoplayMuted ? (
                <VolumeX className="w-4 h-4 text-zinc-300" />
              ) : (
                <Volume2 className="w-4 h-4 text-emerald-400" />
              )}
            </button>

            <span className="sm:hidden text-[11px] font-mono-tabular text-emerald-300 bg-black/55 px-2 py-0.5 rounded-full border border-white/10">
              {stats.activeMode === 'zero-data'
                ? 'Offline · 0 KB'
                : `${stats.resolutionLabel} · ${formatBytesCompact(stats.sessionBytes)}`}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() =>
                setActiveDrawer(activeDrawer === 'audio' ? null : 'audio')
              }
              className="liquid-glass-btn h-9 px-2.5 sm:px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-medium text-white whitespace-nowrap"
            >
              <Languages className="w-3.5 h-3.5 text-zinc-200" />
              <span>{audioLanguage}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setActiveDrawer(activeDrawer === 'quality' ? null : 'quality')
              }
              className="liquid-glass-btn h-9 px-2.5 sm:px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold text-white whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#D90026]" />
              <span className="font-mono-tabular">
                {streamMode === 'zero-data'
                  ? '0 KB'
                  : streamMode === 'audio-saver'
                    ? 'Audio'
                    : force144pLock
                      ? stats.resolutionLabel || '144p'
                      : selectedQuality}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveDrawer(null);
                setControlsVisible(false);
                setIsScreenLocked(true);
                setUnlockHintVisible(true);
              }}
              aria-label="Lock player screen"
              title="Lock player screen against accidental taps"
              className="w-9 h-9 rounded-full liquid-glass-btn flex items-center justify-center text-white"
            >
              <Lock className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              className="w-9 h-9 rounded-full liquid-glass-btn flex items-center justify-center text-white"
            >
              {isFullscreen ? (
                <Minimize className="w-4 h-4" />
              ) : (
                <Maximize className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* In-Player Material 3 Expressive Drawers */}
      {activeDrawer && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-0 z-30 bg-black/70 flex items-end sm:items-center justify-end p-2 sm:p-4"
        >
          <div className="liquid-glass-sheet w-full sm:w-84 max-h-full rounded-[24px] p-4 overflow-y-auto no-scrollbar text-[var(--md-on-surface)]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-display font-extrabold text-[var(--md-on-surface)]">
                {activeDrawer === 'quality' && 'Data Mode & 144p Lock'}
                {activeDrawer === 'audio' && 'Audio Language Track'}
                {activeDrawer === 'channels' && 'Quick Channel Switcher'}
                {activeDrawer === 'streamUrl' && 'Custom M3U8 / HLS Stream'}
              </h3>
              <button
                type="button"
                onClick={() => setActiveDrawer(null)}
                className="m3-pressable w-8 h-8 rounded-full bg-[var(--md-surface-container-high)] hover:bg-[var(--md-surface-container-highest)] flex items-center justify-center text-[var(--md-on-surface)]"
                aria-label="Close panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {activeDrawer === 'quality' && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-[18px] bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)]">
                  {(
                    [
                      { id: 'live-144p', label: 'Live 144p', icon: Radio },
                      {
                        id: 'audio-saver',
                        label: 'Audio Saver',
                        icon: Headphones,
                      },
                      { id: 'zero-data', label: '0 KB Off', icon: WifiOff },
                    ] as const
                  ).map((m) => {
                    const Icon = m.icon;
                    const active = streamMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onChangeStreamMode(m.id)}
                        className={`m3-pressable py-2 px-1.5 rounded-[14px] flex flex-col items-center gap-1 text-[11px] font-bold transition-colors ${
                          active
                            ? 'bg-[var(--md-primary)] text-white'
                            : 'text-[var(--md-on-surface-variant)] hover:bg-[var(--md-surface-container-high)] hover:text-[var(--md-on-surface)]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span className="whitespace-nowrap">{m.label}</span>
                      </button>
                    );
                  })}
                </div>

                <label className="flex items-center justify-between gap-3 p-3 rounded-[18px] bg-[var(--md-primary-container)]/60 border border-[var(--md-primary)]/35 cursor-pointer">
                  <div>
                    <p className="text-xs font-bold text-[var(--md-on-primary-container)]">
                      Force 144p on All Channels
                    </p>
                    <p className="text-[11px] text-[var(--md-on-primary-container)]/80">
                      Locks lowest HLS bitrate & 3 MB RAM buffer
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={force144pLock}
                    onChange={(e) => onToggleForce144p(e.target.checked)}
                    className="w-4 h-4 accent-[#D90026] cursor-pointer"
                  />
                </label>

                <div className="space-y-1">
                  {QUALITY_OPTIONS.map((opt) => {
                    const isSelected = force144pLock
                      ? opt.value === '144p'
                      : selectedQuality === opt.value;
                    const disabledByLock =
                      force144pLock &&
                      opt.value !== '144p' &&
                      opt.value !== 'Data Saver';

                    return (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={disabledByLock}
                        onClick={() => {
                          onChangeQuality(opt.value);
                          setActiveDrawer(null);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-[14px] text-left transition-colors ${
                          isSelected
                            ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                            : disabledByLock
                              ? 'opacity-45 cursor-not-allowed text-[var(--md-on-surface-variant)]'
                              : 'hover:bg-[var(--md-surface-container)] text-[var(--md-on-surface)]'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-bold">{opt.label}</div>
                          <div className="text-[11px] opacity-75">
                            {opt.detail}
                          </div>
                        </div>
                        {isSelected && (
                          <Check className="w-4 h-4 text-[var(--md-primary)]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeDrawer === 'audio' && (
              <div className="space-y-1.5">
                {channel.audioTracks.map((lang) => {
                  const active = audioLanguage === lang;
                  return (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => {
                        onChangeAudioLanguage(lang);
                        setActiveDrawer(null);
                      }}
                      className={`m3-pressable w-full flex items-center justify-between px-3 py-2.5 rounded-[16px] text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                          : 'bg-[var(--md-surface-container)] hover:bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)]'
                      }`}
                    >
                      <span>{lang} (Original Broadcast Audio)</span>
                      {active && (
                        <Check className="w-4 h-4 text-[var(--md-primary)]" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {activeDrawer === 'channels' && (
              <div className="space-y-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--md-on-surface-variant)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={channelQuery}
                    onChange={(e) => setChannelQuery(e.target.value)}
                    placeholder={`Search ${channels.length.toLocaleString()} Indian channels...`}
                    className="w-full h-9 pl-8 pr-3 rounded-full bg-[var(--md-surface-container-high)] border border-[var(--md-outline-variant)] text-xs text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)]/75 focus:outline-none focus:border-[var(--md-primary)]"
                  />
                </div>
                {drawerChannels.length === 0 ? (
                  <p className="text-xs text-[var(--md-on-surface-variant)] text-center py-6">
                    No channels match &ldquo;{channelQuery}&rdquo;
                  </p>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {drawerChannels.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => {
                          onSelectChannel(ch);
                          setActiveDrawer(null);
                          setChannelQuery('');
                        }}
                        className={`m3-pressable flex flex-col items-center p-1.5 rounded-[18px] transition-colors ${
                          ch.id === channel.id
                            ? 'bg-[var(--md-primary-container)] ring-1 ring-[var(--md-primary)]'
                            : 'bg-[var(--md-surface-container)] hover:bg-[var(--md-surface-container-high)]'
                        }`}
                      >
                        <ChannelLogoTile
                          channel={ch}
                          size="sm"
                          showName={false}
                          isActive={ch.id === channel.id}
                        />
                        <span className="mt-1 text-[10px] font-semibold text-[var(--md-on-surface)] truncate w-full text-center">
                          {ch.shortName}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeDrawer === 'streamUrl' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onSaveCustomStream(channel.id, urlInput.trim());
                  setActiveDrawer(null);
                }}
                className="space-y-3"
              >
                <p className="text-xs text-[var(--md-on-surface-variant)] leading-relaxed">
                  Currently streaming live for{' '}
                  <strong className="text-[var(--md-on-surface)]">
                    {channel.name}
                  </strong>
                  . Override with any custom{' '}
                  <code className="text-[var(--md-on-surface)] font-semibold">
                    .m3u8
                  </code>{' '}
                  URL below, or clear to restore the default real-time feed.
                </p>
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder={channel.defaultStreamUrl}
                  className="w-full rounded-full bg-[var(--md-surface-container-high)] border border-[var(--md-outline-variant)] px-3.5 py-2 text-xs text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)]/75 focus:outline-none focus:border-[var(--md-primary)]"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="m3-pressable flex-1 h-9 rounded-full bg-[var(--md-primary)] hover:brightness-110 text-xs font-bold text-white transition-colors"
                  >
                    Apply M3U8
                  </button>
                  {customStreamUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setUrlInput('');
                        onSaveCustomStream(channel.id, '');
                        setActiveDrawer(null);
                      }}
                      className="m3-pressable h-9 px-3.5 rounded-full bg-[var(--md-surface-container-high)] text-xs font-semibold text-[var(--md-on-surface)]"
                    >
                      Default Live
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
