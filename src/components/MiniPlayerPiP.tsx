import {
  Maximize2,
  Minimize2,
  MoveDiagonal2,
  Pause,
  PictureInPicture2,
  Play,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getCurrentMinutesOfDay } from '../data/channels';
import type {
  Channel,
  Language,
  ProgramSlot,
  QualityOption,
  StreamMode,
} from '../types/tv';
import { StreamEngineCanvas } from './StreamEngineCanvas';

interface MiniPlayerPiPProps {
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
  initialMode?: 'bar' | 'pip';
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onExpandToLiveTV: () => void;
  onClose: () => void;
}

const MIN_PIP_WIDTH = 180;
const SIZE_PRESETS = [
  { label: 'S', width: 204 },
  { label: 'M', width: 278 },
  { label: 'L', width: 376 },
] as const;

function getMaxPipWidth(): number {
  if (typeof window === 'undefined') return 460;
  return Math.max(240, Math.min(480, Math.floor(window.innerWidth - 24)));
}

export const MiniPlayerPiP: React.FC<MiniPlayerPiPProps> = ({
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
  initialMode = 'pip',
  onTogglePlay,
  onToggleMute,
  onExpandToLiveTV,
  onClose,
}) => {
  const [mode, setMode] = useState<'bar' | 'pip'>(initialMode);
  const [showPipOverlay, setShowPipOverlay] = useState(true);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [barSwipeX, setBarSwipeX] = useState(0);
  const [dismissDir, setDismissDir] = useState<-1 | 0 | 1>(0);
  const [isDragging, setIsDragging] = useState(false);
  const [pipWidth, setPipWidth] = useState<number>(() => {
    if (typeof window === 'undefined') return 268;
    return window.innerWidth < 640 ? 248 : 292;
  });
  const [isResizing, setIsResizing] = useState(false);
  const [autoplayMuted, setAutoplayMuted] = useState(false);
  const [unmuteSignal, setUnmuteSignal] = useState(0);

  const dismissTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (dismissTimerRef.current !== null) {
        window.clearTimeout(dismissTimerRef.current);
      }
    };
  }, []);

  const triggerDismiss = (direction: -1 | 1) => {
    setDismissDir(direction);
    if (dismissTimerRef.current !== null) {
      window.clearTimeout(dismissTimerRef.current);
    }
    dismissTimerRef.current = window.setTimeout(() => {
      onClose();
    }, 180);
  };

  const handleMuteButtonClick = () => {
    if (autoplayMuted || isMuted) {
      setAutoplayMuted(false);
      setUnmuteSignal((n) => n + 1);
      if (isMuted) {
        onToggleMute();
      }
    } else {
      onToggleMute();
    }
  };

  useEffect(() => {
    if (initialMode === 'pip') {
      setMode('pip');
      setShowPipOverlay(true);
    }
  }, [initialMode]);

  useEffect(() => {
    const onWindowResize = () => {
      const maxW = getMaxPipWidth();
      setPipWidth((w) => Math.min(w, maxW));
    };
    window.addEventListener('resize', onWindowResize);
    return () => window.removeEventListener('resize', onWindowResize);
  }, []);

  const dragState = useRef<{
    dragging: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    startTime: number;
    origX: number;
    origY: number;
    lastDx: number;
    lastDy: number;
  }>({
    dragging: false,
    moved: false,
    startX: 0,
    startY: 0,
    startTime: 0,
    origX: 0,
    origY: 0,
    lastDx: 0,
    lastDy: 0,
  });

  const resizeState = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origW: number;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    origW: 268,
  });

  const liveProgressPct = useMemo(() => {
    if (!isLive) return 60;
    const nowMin = getCurrentMinutesOfDay();
    const elapsed = Math.max(0, nowMin - program.startMinutes);
    return Math.min(
      100,
      Math.max(8, (elapsed / Math.max(1, program.durationMinutes)) * 100)
    );
  }, [isLive, program.startMinutes, program.durationMinutes]);

  const handleDragPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dismissDir !== 0) return;
    if (
      (e.target as HTMLElement).closest('button, [data-resize-handle="true"]')
    ) {
      return;
    }
    dragState.current = {
      dragging: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      origX: offset.x,
      origY: offset.y,
      lastDx: 0,
      lastDy: 0,
    };
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer errors
    }
  };

  const handleDragPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState.current.dragging) return;
    const dx = e.clientX - dragState.current.startX;
    const dy = e.clientY - dragState.current.startY;
    dragState.current.lastDx = dx;
    dragState.current.lastDy = dy;

    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
      dragState.current.moved = true;
    }

    if (mode === 'bar') {
      // Horizontal swipe left or right to dismiss the docked bar
      setBarSwipeX(dx);
      return;
    }

    // Floating PiP: free 2D repositioning + allows horizontal swipe-past-edge to dismiss
    const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 760;
    const pipHeight = Math.round((pipWidth * 9) / 16);
    const maxLeftShift = Math.max(16, vw - pipWidth - 20);
    const maxUpShift = Math.max(120, vh - pipHeight - 130);
    // Allow generous horizontal overscroll left or right so user feels the dismiss gesture clearly
    const clampedX = Math.max(
      -(maxLeftShift + 160),
      Math.min(180, dragState.current.origX + dx)
    );
    const clampedY = Math.max(
      -maxUpShift,
      Math.min(8, dragState.current.origY + dy)
    );
    setOffset({ x: clampedX, y: clampedY });
  };

  const handleDragPointerUp = () => {
    if (!dragState.current.dragging) return;
    const wasTap = !dragState.current.moved;
    const dx = dragState.current.lastDx;
    const dy = dragState.current.lastDy;
    const dt = Math.max(16, performance.now() - dragState.current.startTime);
    const velocityX = Math.abs(dx) / dt; // px per ms

    dragState.current.dragging = false;
    setIsDragging(false);

    if (mode === 'bar') {
      if (Math.abs(dx) >= 88 || (Math.abs(dx) >= 42 && velocityX > 0.5)) {
        triggerDismiss(dx < 0 ? -1 : 1);
      } else {
        setBarSwipeX(0);
      }
      return;
    }

    // Floating PiP horizontal swipe left/right to dismiss:
    // Triggers when user performs a deliberate horizontal flick OR drags past horizontal bounds
    const isHorizontalGesture = Math.abs(dx) > Math.abs(dy) * 1.45;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
    const maxLeftShift = Math.max(16, vw - pipWidth - 20);
    const pushedPastRight = offset.x > 64;
    const pushedPastLeft = offset.x < -(maxLeftShift + 64);
    const fastHorizontalFlick =
      isHorizontalGesture &&
      ((Math.abs(dx) >= 84 && velocityX > 0.45) || Math.abs(dx) >= 135);

    if (pushedPastRight || pushedPastLeft || fastHorizontalFlick) {
      triggerDismiss(dx < 0 ? -1 : 1);
      return;
    }

    // Clamp cleanly back inside viewport if user didn't complete dismiss
    if (offset.x > 8 || offset.x < -maxLeftShift) {
      setOffset((prev) => ({
        x: Math.max(-maxLeftShift, Math.min(8, prev.x)),
        y: prev.y,
      }));
    }

    if (wasTap) {
      setShowPipOverlay((v) => !v);
    }
  };

  // Smooth corner drag-resize (anchored to bottom-right: pulling left/up enlarges, right/down shrinks)
  const handleResizePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    e.stopPropagation();
    resizeState.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origW: pipWidth,
    };
    setIsResizing(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleResizePointerMove = (
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (!resizeState.current.active) return;
    e.stopPropagation();
    const dx = resizeState.current.startX - e.clientX;
    const dy = (resizeState.current.startY - e.clientY) * (16 / 9);
    const delta = Math.abs(dx) >= Math.abs(dy) ? dx : dy;
    const maxW = getMaxPipWidth();
    const nextW = Math.round(
      Math.max(
        MIN_PIP_WIDTH,
        Math.min(maxW, resizeState.current.origW + delta)
      )
    );
    setPipWidth(nextW);
  };

  const handleResizePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!resizeState.current.active) return;
    e.stopPropagation();
    resizeState.current.active = false;
    setIsResizing(false);
  };

  const cycleSizePreset = () => {
    const maxW = getMaxPipWidth();
    const next =
      SIZE_PRESETS.find((p) => p.width > pipWidth + 16 && p.width <= maxW) ||
      SIZE_PRESETS[0];
    setPipWidth(Math.min(next.width, maxW));
  };

  const activeSizeLabel = pipWidth < 235 ? 'S' : pipWidth < 330 ? 'M' : 'L';

  const qualityLabel =
    streamMode === 'zero-data'
      ? '0 KB Offline'
      : streamMode === 'audio-saver'
        ? 'Audio Saver'
        : force144pLock
          ? '144p Live'
          : selectedQuality;

  const isPip = mode === 'pip';

  // Compute smooth swipe-to-dismiss transform & opacity
  const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
  const maxLeftShift = Math.max(16, vw - pipWidth - 20);
  const pipOvershoot = isPip
    ? offset.x > 8
      ? offset.x - 8
      : offset.x < -maxLeftShift
        ? -maxLeftShift - offset.x
        : Math.abs(dragState.current.lastDx) > 70 &&
            Math.abs(dragState.current.lastDx) >
              Math.abs(dragState.current.lastDy) * 1.45 &&
            isDragging
          ? Math.abs(dragState.current.lastDx) - 70
          : 0
    : 0;

  const swipeOpacity =
    dismissDir !== 0
      ? 0
      : isPip
        ? Math.max(0.28, 1 - pipOvershoot / 180)
        : Math.max(0.22, 1 - Math.abs(barSwipeX) / 200);

  const containerStyle: React.CSSProperties = isPip
    ? {
        width: `${pipWidth}px`,
        transform:
          dismissDir !== 0
            ? `translate3d(${offset.x + dismissDir * 340}px, ${offset.y}px, 0) scale(0.92)`
            : `translate3d(${offset.x}px, ${offset.y}px, 0)`,
        opacity: swipeOpacity,
        transition: isDragging
          ? 'none'
          : 'transform 180ms cubic-bezier(0.2, 0, 0, 1), opacity 180ms ease-out',
      }
    : {
        transform:
          dismissDir !== 0
            ? `translate3d(calc(-50% + ${dismissDir * 420}px), 0, 0)`
            : `translate3d(calc(-50% + ${barSwipeX}px), 0, 0)`,
        opacity: swipeOpacity,
        transition: isDragging
          ? 'none'
          : 'transform 180ms cubic-bezier(0.2, 0, 0, 1), opacity 180ms ease-out',
      };

  return (
    <div
      onPointerDown={handleDragPointerDown}
      onPointerMove={handleDragPointerMove}
      onPointerUp={handleDragPointerUp}
      onPointerCancel={handleDragPointerUp}
      style={containerStyle}
      aria-label="Mini video player. Swipe left or right to dismiss."
      className={
        isPip
          ? `fixed bottom-[94px] right-3 sm:right-6 z-40 aspect-video rounded-[24px] overflow-hidden bg-black border shadow-[0_20px_50px_rgba(0,0,0,0.68)] touch-none will-change-transform cursor-grab active:cursor-grabbing ${
              isResizing
                ? 'border-[#FF3B5C] ring-2 ring-[#FF3B5C]/40'
                : 'border-white/20'
            }`
          : 'fixed bottom-[88px] left-1/2 z-40 w-[calc(100%-24px)] max-w-[468px] m3-nav-bar rounded-[26px] overflow-hidden touch-pan-y will-change-transform cursor-grab active:cursor-grabbing'
      }
    >
      <div
        className={
          isPip
            ? 'relative w-full h-full'
            : 'flex items-center gap-2.5 p-1.5 pr-2'
        }
      >
        {/* Single Persistent Live Video Surface */}
        <div
          onClick={() => {
            if (!isPip && !dragState.current.moved) onExpandToLiveTV();
          }}
          role={isPip ? undefined : 'button'}
          tabIndex={isPip ? undefined : 0}
          onKeyDown={(e) => {
            if (!isPip && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              onExpandToLiveTV();
            }
          }}
          aria-label={isPip ? undefined : `Expand ${channel.name} to Live TV`}
          className={
            isPip
              ? 'relative w-full h-full bg-black'
              : 'relative w-[104px] h-[58px] rounded-[18px] overflow-hidden shrink-0 bg-black border border-black/15 dark:border-white/12 cursor-pointer'
          }
        >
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
            videoFit="cover"
            unmuteSignal={unmuteSignal}
            onAutoplayMuted={setAutoplayMuted}
            compact
          />

          {!isPip && (
            <div className="absolute bottom-1 left-1.5 pointer-events-none">
              <span className="px-1.5 py-[1px] rounded-md bg-[var(--md-primary)] text-[9px] font-bold tracking-wider text-white leading-tight">
                {isLive ? 'LIVE' : 'VOD'}
              </span>
            </div>
          )}

          {/* Live Resize Dimensions Indicator */}
          {isPip && isResizing && (
            <div className="absolute top-2 left-1/2 -translate-x-1/2 z-30 px-2.5 py-0.5 rounded-full bg-black/85 border border-white/25 text-[10px] font-mono-tabular font-bold text-white pointer-events-none">
              {pipWidth} × {Math.round((pipWidth * 9) / 16)}
            </div>
          )}

          {/* Top-Left Corner Drag-Resize Grip */}
          {isPip && (
            <button
              type="button"
              data-resize-handle="true"
              onPointerDown={handleResizePointerDown}
              onPointerMove={handleResizePointerMove}
              onPointerUp={handleResizePointerUp}
              onPointerCancel={handleResizePointerUp}
              title="Drag to resize mini video player"
              aria-label="Drag to resize mini video player"
              className="absolute top-0 left-0 z-30 w-9 h-9 rounded-br-[16px] bg-black/65 hover:bg-[var(--md-primary)] text-white flex items-center justify-center cursor-nwse-resize touch-none transition-colors"
            >
              <MoveDiagonal2 className="w-3.5 h-3.5" />
            </button>
          )}

          {isPip && (
            <div
              className={`absolute inset-0 flex flex-col justify-between p-2 transition-opacity duration-150 ${
                showPipOverlay || isResizing
                  ? 'opacity-100 bg-gradient-to-b from-black/75 via-black/12 to-black/85'
                  : 'opacity-0 pointer-events-none'
              }`}
            >
              {/* Top Floating PiP Controls */}
              <div className="flex items-center justify-between gap-1 pl-8">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={cycleSizePreset}
                    title="Resize Mini Player (S / M / L)"
                    aria-label={`Resize mini player, current size ${activeSizeLabel}`}
                    className="h-7 px-2 rounded-full bg-black/65 hover:bg-black/85 border border-white/15 text-[10px] font-bold font-mono-tabular text-white flex items-center justify-center"
                  >
                    {activeSizeLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOffset({ x: 0, y: 0 });
                      setBarSwipeX(0);
                      setMode('bar');
                    }}
                    aria-label="Dock as compact bar"
                    title="Dock mini bar"
                    className="w-7 h-7 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center"
                  >
                    <Minimize2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={onExpandToLiveTV}
                    aria-label="Expand to full Live TV"
                    title="Full Live TV player"
                    className="w-7 h-7 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close mini video player"
                    className="w-7 h-7 rounded-full bg-black/65 hover:bg-[var(--md-primary)] text-white flex items-center justify-center transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Center Play / Pause */}
              <div className="flex items-center justify-center">
                <button
                  type="button"
                  onClick={onTogglePlay}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className="m3-pressable w-10 h-10 rounded-[15px] bg-[var(--md-primary)] text-white flex items-center justify-center shadow-lg"
                >
                  {isPlaying ? (
                    <Pause className="w-4 h-4 fill-white" />
                  ) : (
                    <Play className="w-4 h-4 fill-white translate-x-[1px]" />
                  )}
                </button>
              </div>

              {/* Bottom Channel Info + Sound Toggle */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  {channel.logoUrl && (
                    <img
                      src={channel.logoUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-4 h-4 object-contain shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-white truncate leading-tight">
                      {channel.name}
                    </p>
                    <p className="text-[10px] text-zinc-300 truncate leading-tight">
                      {program.title}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleMuteButtonClick}
                  aria-label={isMuted || autoplayMuted ? 'Unmute' : 'Mute'}
                  className="w-7 h-7 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center shrink-0"
                >
                  {isMuted || autoplayMuted ? (
                    <VolumeX className="w-3.5 h-3.5 text-zinc-300" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                </button>
              </div>
            </div>
          )}

          {isPip && (
            <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/15 pointer-events-none">
              <div
                className="h-full bg-[var(--md-primary)]"
                style={{ width: `${liveProgressPct}%` }}
              />
            </div>
          )}
        </div>

        {/* M3 Expressive Docked Mini Video Bar Copy & Controls */}
        {!isPip && (
          <>
            <button
              type="button"
              onClick={() => {
                if (!dragState.current.moved) onExpandToLiveTV();
              }}
              className="flex-1 min-w-0 text-left py-0.5 focus:outline-none"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {channel.logoUrl && (
                  <img
                    src={channel.logoUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-3.5 h-3.5 object-contain shrink-0"
                  />
                )}
                <span className="text-[11px] font-semibold text-[var(--md-on-surface-variant)] truncate">
                  {channel.name}
                </span>
              </div>
              <p className="text-[13px] font-bold text-[var(--md-on-surface)] truncate leading-snug mt-0.5">
                {program.title}
              </p>
              <p className="text-[10px] font-mono-tabular text-[var(--md-on-surface-variant)] truncate mt-0.5">
                {channel.genre} · {qualityLabel} · Swipe to dismiss
              </p>
            </button>

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pause mini video' : 'Play mini video'}
                className="m3-pressable w-10 h-10 rounded-[15px] bg-[var(--md-primary)] text-white flex items-center justify-center shadow-sm"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 fill-white" />
                ) : (
                  <Play className="w-4 h-4 fill-white translate-x-[1px]" />
                )}
              </button>

              <button
                type="button"
                onClick={handleMuteButtonClick}
                aria-label={
                  isMuted || autoplayMuted ? 'Unmute audio' : 'Mute audio'
                }
                className="m3-pressable w-9 h-9 rounded-full hover:bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)] flex items-center justify-center transition-colors"
              >
                {isMuted || autoplayMuted ? (
                  <VolumeX className="w-4 h-4 text-[var(--md-on-surface-variant)]" />
                ) : (
                  <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setOffset({ x: 0, y: 0 });
                  setBarSwipeX(0);
                  setShowPipOverlay(true);
                  setMode('pip');
                }}
                aria-label="Float resizable mini video player"
                title="Resizable Floating PiP"
                className="m3-pressable w-9 h-9 rounded-full hover:bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)] flex items-center justify-center transition-colors"
              >
                <PictureInPicture2 className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close mini video player"
                className="m3-pressable w-9 h-9 rounded-full hover:bg-[var(--md-surface-container-high)] text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)] flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </>
        )}
      </div>

      {!isPip && (
        <div className="h-[3px] w-full bg-[var(--md-surface-container-highest)] overflow-hidden">
          <div
            className="h-full bg-[var(--md-primary)]"
            style={{ width: `${liveProgressPct}%` }}
          />
        </div>
      )}
    </div>
  );
};
