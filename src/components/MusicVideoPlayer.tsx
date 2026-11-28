import {
  ChevronDown,
  ChevronUp,
  Disc3,
  Loader2,
  Pause,
  Play,
  Repeat1,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { MusicTrack } from '../types/tv';

interface MusicVideoPlayerProps {
  track: MusicTrack;
  isExpanded: boolean;
  isPlaying: boolean;
  isMuted: boolean;
  hasLiveTvPiP?: boolean;
  onPlayingChange: (playing: boolean) => void;
  onBufferingChange?: (buffering: boolean) => void;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onPrev: () => void;
  onNext: () => void;
  onExpandToMusicTab: () => void;
  onMinimize?: () => void;
  onClose: () => void;
}

export function formatMusicDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const MusicVideoPlayer: React.FC<MusicVideoPlayerProps> = ({
  track,
  isExpanded,
  isPlaying,
  isMuted,
  hasLiveTvPiP = false,
  onPlayingChange,
  onBufferingChange,
  onTogglePlay,
  onToggleMute,
  onPrev,
  onNext,
  onExpandToMusicTab,
  onMinimize,
  onClose,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const proxyRetriedRef = useRef(false);
  const isPlayingPropRef = useRef(isPlaying);
  isPlayingPropRef.current = isPlaying;
  const isMutedPropRef = useRef(isMuted);
  isMutedPropRef.current = isMuted;

  const [seekFeedback, setSeekFeedback] = useState<string | null>(null);
  const [artFailed, setArtFailed] = useState(false);
  const [isBuffering, setIsBuffering] = useState(true);
  const [repeatOne, setRepeatOne] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(() =>
    track.durationMs > 0 ? Math.max(1, Math.round(track.durationMs / 1000)) : 0
  );

  const updateBuffering = useCallback(
    (val: boolean) => {
      setIsBuffering(val);
      onBufferingChange?.(val);
    },
    [onBufferingChange]
  );

  // Load full original 64kbps audio track cleanly into persistent <audio> element
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    let cancelled = false;
    proxyRetriedRef.current = false;

    setArtFailed(false);
    setCurrentTime(0);
    setDuration(
      track.durationMs > 0 ? Math.max(1, Math.round(track.durationMs / 1000)) : 0
    );
    updateBuffering(true);

    audio.src = track.audioUrl.startsWith('/api/')
      ? track.audioUrl
      : `/api/music-audio-64k?url=${encodeURIComponent(track.audioUrl)}`;
    audio.muted = isMutedPropRef.current;
    audio.load();

    if (isPlayingPropRef.current) {
      audio
        .play()
        .then(() => {
          if (!cancelled) {
            onPlayingChange(true);
            updateBuffering(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            onPlayingChange(false);
            updateBuffering(false);
          }
        });
    } else {
      updateBuffering(false);
    }

    return () => {
      cancelled = true;
    };
  }, [track.id, track.audioUrl, track.durationMs]);

  // Sync mute & play/pause imperatively without reloading across tab switches
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.muted = isMuted;
  }, [isMuted]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      if (audio.paused) {
        audio.play().catch(() => {
          onPlayingChange(false);
        });
      }
    } else if (!audio.paused) {
      audio.pause();
    }
  }, [isPlaying, onPlayingChange]);

  // Smooth studio audio spectrum equalizer canvas in expanded audio player
  useEffect(() => {
    if (!isExpanded) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;
    const barCount = 32;
    const heights = new Float32Array(barCount);

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      if (isPlaying && !isBuffering) {
        phase += 0.085;
      }

      const barGap = 4;
      const totalBarW = (w - barGap * (barCount - 1)) / barCount;

      for (let i = 0; i < barCount; i++) {
        const norm = i / (barCount - 1);
        const envelope = 1 - Math.abs(norm - 0.5) * 1.15;
        const target =
          isPlaying && !isBuffering
            ? Math.max(
                0.1,
                (0.28 +
                  Math.sin(phase * 1.35 + i * 0.58) * 0.28 +
                  Math.cos(phase * 2.05 - i * 0.38) * 0.22 +
                  Math.sin(phase * 0.72 + i * 1.05) * 0.14) *
                  Math.max(0.32, envelope)
              )
            : 0.1;

        heights[i] += (target - heights[i]) * 0.22;
        const bh = Math.max(3, heights[i] * h);
        const x = i * (totalBarW + barGap);
        const y = h - bh;

        const grad = ctx.createLinearGradient(0, y, 0, h);
        grad.addColorStop(0, 'rgba(255, 92, 122, 0.92)');
        grad.addColorStop(1, 'rgba(217, 0, 38, 0.3)');
        ctx.fillStyle = grad;

        ctx.beginPath();
        ctx.roundRect(x, y, Math.max(2, totalBarW), bh, 3);
        ctx.fill();
      }

      if (isPlaying && !isBuffering) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isExpanded, isPlaying, isBuffering, track.id]);

  const handleSeekTo = (seconds: number) => {
    const audio = audioRef.current;
    if (!Number.isFinite(seconds)) return;
    const clamped = Math.max(0, seconds);
    setCurrentTime(clamped);
    if (audio) {
      try {
        audio.currentTime = clamped;
      } catch {
        // Ignore seek before metadata loaded
      }
    }
  };

  const triggerSkip = (delta: number) => {
    const audio = audioRef.current;
    const maxDur = Math.max(
      duration,
      track.durationMs > 0 ? Math.round(track.durationMs / 1000) : 1
    );
    const base = audio ? audio.currentTime : currentTime;
    const target = Math.min(maxDur, Math.max(0, base + delta));
    handleSeekTo(target);
    setSeekFeedback(delta > 0 ? `+${delta}s` : `${delta}s`);
    window.setTimeout(() => setSeekFeedback(null), 650);
  };

  const safeDuration = Math.max(
    duration,
    track.durationMs > 0 ? Math.round(track.durationMs / 1000) : 1
  );
  const progressPct = Math.min(100, Math.max(0, (currentTime / safeDuration) * 100));

  return (
    <div
      className={
        isExpanded
          ? 'sticky top-0 z-30 bg-[var(--md-surface)]/92 glass-toolbar backdrop-blur-xl px-3 sm:px-8 pt-2.5 sm:pt-4 pb-2 border-b border-[var(--md-outline-variant)]'
          : `fixed left-3 right-3 sm:left-auto sm:right-4 sm:w-[392px] z-40 transition-all duration-200 ${
              hasLiveTvPiP ? 'bottom-36' : 'bottom-[82px] sm:bottom-[20px]'
            }`
      }
    >
      {/* Single Persistent Audio Engine (NEVER unmounts across tab switches!) */}
      <audio
        ref={audioRef}
        preload="auto"
        onWaiting={() => updateBuffering(true)}
        onCanPlay={() => updateBuffering(false)}
        onPlaying={() => {
          updateBuffering(false);
          onPlayingChange(true);
        }}
        onPause={() => {
          onPlayingChange(false);
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0 && d < 3600) {
            setDuration(d);
          }
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onError={() => {
          const audio = audioRef.current;
          if (audio && !proxyRetriedRef.current) {
            proxyRetriedRef.current = true;
            audio.src = track.audioUrl;
            audio.load();
            audio.play().catch(() => {
              onPlayingChange(false);
              updateBuffering(false);
            });
            return;
          }
          onPlayingChange(false);
          updateBuffering(false);
        }}
        onEnded={() => {
          if (repeatOne && audioRef.current) {
            audioRef.current.currentTime = 0;
            audioRef.current.play().catch(() => onNext());
            return;
          }
          onNext();
        }}
      />

      {isExpanded ? (
        /* Studio Audio Stage — Always-Legible, Ergonomic & Dual-Theme Harmonized */
        <div className="relative max-w-5xl mx-auto w-full rounded-[24px] bg-[#120F15] overflow-hidden select-none shadow-[var(--md-shadow-elev)] ring-1 ring-white/12">
          {/* Dynamic Blurred Album Backdrop */}
          {track.artworkUrl && !artFailed ? (
            <img
              src={track.artworkUrl}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              onError={() => setArtFailed(true)}
              className="absolute inset-0 w-full h-full object-cover scale-125 blur-3xl opacity-45 pointer-events-none"
            />
          ) : null}
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'linear-gradient(135deg, rgba(14,11,18,0.88) 0%, rgba(22,12,19,0.74) 55%, rgba(10,9,13,0.94) 100%)',
            }}
          />

          {/* Seek Feedback Toast */}
          {seekFeedback && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
              <span className="px-3 py-1 rounded-full bg-black/80 text-white text-xs font-bold font-mono-tabular">
                {seekFeedback}
              </span>
            </div>
          )}

          <div className="relative z-10 p-4 sm:p-5 space-y-3.5">
            {/* Top Row: Album Cover + Track Metadata + Live Spectrum + Close */}
            <div className="flex items-center gap-3.5 sm:gap-4">
              <div
                className={`relative w-16 h-16 sm:w-20 sm:h-20 rounded-[16px] overflow-hidden shrink-0 bg-[#1B1620] ring-1 ring-white/20 shadow-xl transition-transform duration-300 ${
                  isPlaying && !isBuffering ? 'scale-100' : 'scale-[0.96] opacity-90'
                }`}
              >
                {track.artworkUrl && !artFailed ? (
                  <img
                    src={track.artworkUrl}
                    alt={track.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Disc3 className="w-8 h-8 text-[#D90026]" />
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <p className="font-display text-base sm:text-xl font-extrabold text-white truncate leading-tight">
                  {track.title}
                </p>
                <p className="text-xs sm:text-sm text-zinc-200/90 truncate mt-0.5">
                  {track.artist}
                  {track.album && track.album !== track.title
                    ? ` · ${track.album}`
                    : ''}
                </p>
                <div className="flex items-center gap-2 mt-1.5">
                  <canvas
                    ref={canvasRef}
                    width={220}
                    height={18}
                    className="w-28 sm:w-44 h-4 opacity-95 shrink-0"
                  />
                  <span className="text-[11px] font-mono-tabular text-zinc-300/80 whitespace-nowrap truncate">
                    64kbps Studio Audio
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {onMinimize && (
                  <button
                    type="button"
                    onClick={onMinimize}
                    aria-label="Minimize to mini player"
                    title="Minimize to mini player"
                    className="m3-pressable w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors shrink-0"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close music player"
                  title="Close player"
                  className="m3-pressable w-11 h-11 rounded-full bg-white/10 hover:bg-[#D90026] text-white flex items-center justify-center transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Scrubbable Progress Rail with Visible Thumb & Tabular Timestamps */}
            <div className="space-y-1">
              <div className="group relative flex items-center h-5">
                <div className="w-full h-1.5 rounded-full bg-white/20 overflow-hidden">
                  <div
                    className="h-full bg-[#D90026] rounded-full transition-[width] duration-150"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-md ring-2 ring-[#D90026] transition-transform group-hover:scale-110"
                  style={{ left: `${progressPct}%` }}
                />
                <input
                  type="range"
                  min={0}
                  max={safeDuration}
                  step={0.5}
                  value={Math.min(currentTime, safeDuration)}
                  onChange={(e) => handleSeekTo(Number(e.target.value))}
                  aria-label="Seek song timeline"
                  className="absolute inset-0 w-full opacity-0 cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between text-[11px] font-mono-tabular text-zinc-300">
                <span>{formatMusicDuration(currentTime)}</span>
                <span>{formatMusicDuration(safeDuration)}</span>
              </div>
            </div>

            {/* Ergonomic Transport Controls (>=44px Touch Targets) */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                title={isMuted ? 'Unmute' : 'Mute'}
                className={`m3-pressable w-11 h-11 rounded-full flex items-center justify-center transition-colors shrink-0 ${
                  isMuted
                    ? 'bg-white/20 text-rose-300'
                    : 'bg-white/8 hover:bg-white/16 text-zinc-200'
                }`}
              >
                {isMuted ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>

              <div className="flex items-center justify-center gap-1.5 sm:gap-3">
                <button
                  type="button"
                  onClick={onPrev}
                  aria-label="Previous song"
                  className="m3-pressable w-11 h-11 rounded-full bg-white/8 hover:bg-white/18 text-white flex items-center justify-center transition-colors"
                >
                  <SkipBack className="w-4 h-4 fill-white" />
                </button>

                <button
                  type="button"
                  onClick={() => triggerSkip(-10)}
                  aria-label="Rewind 10 seconds"
                  className="m3-pressable w-11 h-11 rounded-full bg-white/8 hover:bg-white/18 text-white flex items-center justify-center transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={onTogglePlay}
                  aria-label={isPlaying ? 'Pause song' : 'Play song'}
                  className="m3-pressable w-12 h-12 sm:w-13 sm:h-13 rounded-full bg-[#D90026] hover:brightness-110 text-white flex items-center justify-center shadow-[0_8px_24px_rgba(217,0,38,0.5)] transition-all"
                >
                  {isBuffering ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : isPlaying ? (
                    <Pause className="w-5 h-5 fill-white" />
                  ) : (
                    <Play className="w-5 h-5 fill-white translate-x-[1px]" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => triggerSkip(10)}
                  aria-label="Forward 10 seconds"
                  className="m3-pressable w-11 h-11 rounded-full bg-white/8 hover:bg-white/18 text-white flex items-center justify-center transition-colors"
                >
                  <RotateCw className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={onNext}
                  aria-label="Next song"
                  className="m3-pressable w-11 h-11 rounded-full bg-white/8 hover:bg-white/18 text-white flex items-center justify-center transition-colors"
                >
                  <SkipForward className="w-4 h-4 fill-white" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setRepeatOne((r) => !r)}
                aria-label={repeatOne ? 'Disable repeat song' : 'Repeat song'}
                title={repeatOne ? 'Repeat One: On' : 'Repeat One: Off'}
                className={`m3-pressable w-11 h-11 rounded-full flex items-center justify-center transition-colors shrink-0 ${
                  repeatOne
                    ? 'bg-[#D90026] text-white'
                    : 'bg-white/8 hover:bg-white/16 text-zinc-200'
                }`}
              >
                <Repeat1 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Floating Cross-Tab Mini Audio Dock */
        <div
          onClick={onExpandToMusicTab}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onExpandToMusicTab();
            }
          }}
          className="liquid-glass relative flex items-center gap-3 p-2.5 rounded-[22px] select-none cursor-pointer overflow-hidden"
        >
          <div className="relative w-11 h-11 rounded-[12px] bg-[var(--md-surface-container-highest)] overflow-hidden shrink-0 ring-1 ring-[var(--md-outline-variant)]">
            {track.artworkUrl && !artFailed ? (
              <img
                src={track.artworkUrl}
                alt={track.title}
                referrerPolicy="no-referrer"
                onError={() => setArtFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <Disc3 className="w-5 h-5 text-[var(--md-primary)]" />
              </div>
            )}
            {isBuffering && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                <Loader2 className="w-4 h-4 text-white animate-spin" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-xs sm:text-sm font-bold text-[var(--md-on-surface)] truncate leading-snug">
              {track.title}
            </p>
            <p className="text-[11px] text-[var(--md-on-surface-variant)] truncate leading-tight mt-0.5 font-mono-tabular">
              {track.artist} · {formatMusicDuration(currentTime)} /{' '}
              {formatMusicDuration(safeDuration)}
            </p>
          </div>

          <div
            className="flex items-center gap-1 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause song' : 'Play song'}
              className="m3-pressable w-10 h-10 rounded-full bg-[var(--md-primary)] text-white flex items-center justify-center shadow-sm"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-white" />
              ) : (
                <Play className="w-4 h-4 fill-white translate-x-[1px]" />
              )}
            </button>

            <button
              type="button"
              onClick={onNext}
              aria-label="Next song"
              className="m3-pressable w-10 h-10 rounded-full bg-[var(--md-surface-container-high)] hover:bg-[var(--md-surface-container-highest)] text-[var(--md-on-surface)] flex items-center justify-center"
            >
              <SkipForward className="w-4 h-4 fill-current" />
            </button>

            <button
              type="button"
              onClick={onExpandToMusicTab}
              aria-label="Open music player"
              title="Open player"
              className="hidden sm:flex m3-pressable w-10 h-10 rounded-full bg-[var(--md-surface-container-high)] hover:bg-[var(--md-surface-container-highest)] text-[var(--md-on-surface)] items-center justify-center"
            >
              <ChevronUp className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close music player"
              title="Close player"
              className="m3-pressable w-10 h-10 rounded-full bg-[var(--md-surface-container-high)] hover:bg-[var(--md-primary)] hover:text-white text-[var(--md-on-surface-variant)] flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Flush Crimson Progress Hairline along Bottom Edge */}
          <div className="absolute left-0 right-0 bottom-0 h-[2.5px] bg-[var(--md-outline-variant)] pointer-events-none">
            <div
              className="h-full bg-[var(--md-primary)] transition-[width] duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
