import Hls from 'hls.js';
import { RefreshCw, Volume2 } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import type {
  Channel,
  Language,
  ProgramSlot,
  QualityOption,
  StreamMode,
  StreamStats,
} from '../types/tv';

export type VideoFitMode = 'contain' | 'cover' | 'fill';

interface StreamEngineCanvasProps {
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
  compact?: boolean;
  videoFit?: VideoFitMode;
  unmuteSignal?: number;
  seekRequest?: { id: number; deltaSeconds: number } | null;
  onFallbackNotice?: (msg: string | null) => void;
  onAutoplayMuted?: (blocked: boolean) => void;
  onStatsUpdate?: (stats: StreamStats) => void;
}

interface StreamCandidate {
  url: string;
  isProxy: boolean;
  is144pTranscode?: boolean;
}

const SUBTITLES_BY_LANG: Record<Language, string[]> = {
  Hindi: [
    'जियो टीवी अल्ट्रा — 144p ज़ीरो-डेटा ऑफलाइन मोड',
    'कम रैम और बिना बफरिंग के स्मूद स्ट्रीमिंग',
    'अल्ट्रा डेटा सेवर मोड सक्रिय',
  ],
  English: [
    'GeoTv Ultra — 144p Zero-Data Offline Mode',
    'Low-RAM freeze-free playback active',
    '0 KB offline data-saver mode active',
  ],
  Bengali: [
    'জিও টিভি আল্ট্রা — ১৪৪p জিরো-ডাটা অফলাইন মোড',
    'বাফারিং ছাড়াই নিরবচ্ছিন্ন প্লেব্যাক',
    'কলকাতা ও বাংলার সম্প্রচার',
  ],
  Tamil: [
    'ஜியோ டிவி அல்ட்ரா — 144p ஜீரோ-டேட்டா ஆஃப்லைன்',
    'தடையற்ற மென்மையான ஒளிபரப்பு',
    'சிறப்பு நிகழ்ச்சி',
  ],
  Telugu: [
    'జియో టీవీ అல்ட்ரா — 144p జీరో-డేటా ఆఫ్‌లైన్',
    'బఫరింగ్ లేకుండా స్మూత్ స్ట్రీమింగ్',
    'ప్రైమ్ టైమ్ స్పెషల్',
  ],
  Bhojpuri: [
    'जियो टीवी अल्ट्रा — 144p बिना डेटा के ऑफलाइन मोड',
    'बिना रुकले स्मूद वीडियो चल रहल बा',
    'भोजपुरी सुपरहिट शो',
  ],
  Punjabi: [
    'ਜੀਓ ਟੀਵੀ ਅல்ਟਰਾ — 144p ਜ਼ੀਰੋ-ਡਾਟਾ ਆਫ਼ਲਾਈਨ',
    'ਬਿਨਾਂ ਰੁਕੇ ਸਮੂਦ ਸਟ੍ਰੀਮਿੰਗ ਜਾਰੀ ਹੈ',
    'ਪੰਜਾਬੀ ਸਪੈਸ਼ਲ ਸ਼ੋਅ',
  ],
  Marathi: [
    'जिओ टीव्ही अल्ट्रा — 144p झिरो-डेटा ऑफलाइन',
    'बफरिंगशिवाय स्मूथ स्ट्रीमिंग सुरू आहे',
    'महाराष्ट्रातील प्रसारण',
  ],
};

function toProxyUrl(url: string, cap?: '144p' | '240p' | '320p'): string {
  if (
    url.startsWith('/api/hls-proxy') ||
    url.startsWith('/api/hls-144p') ||
    url.startsWith('/api/kids-live-144p')
  ) {
    return url;
  }
  const capSuffix = cap ? `&cap=${cap}` : '';
  return `/api/hls-proxy?url=${encodeURIComponent(url)}${capSuffix}`;
}

function to144pRelayUrl(url: string, forceRefresh = false): string {
  if (url.startsWith('/api/hls-144p') || url.startsWith('/api/kids-live-144p')) {
    return url;
  }
  const refreshSuffix = forceRefresh ? '&refresh=1' : '';
  return `/api/hls-144p/master.m3u8?url=${encodeURIComponent(url)}${refreshSuffix}`;
}

function withFreshTranscodeParam(cand: StreamCandidate): StreamCandidate {
  if (!cand.is144pTranscode || !cand.url.startsWith('/api/hls-144p/master.m3u8')) {
    return cand;
  }
  const cleanUrl = cand.url.replace(/&refresh=1/g, '');
  return {
    ...cand,
    url: `${cleanUrl}&refresh=1`,
  };
}

function buildOriginalStreamCandidates(
  customStreamUrl: string | undefined,
  channel: Channel,
  wantsTrue144p: boolean,
  qualityCap?: '144p' | '240p' | '320p'
): StreamCandidate[] {
  const ordered: StreamCandidate[] = [];
  const seen = new Set<string>();

  const pushUnique = (cand: StreamCandidate) => {
    if (!cand.url || seen.has(cand.url)) return;
    seen.add(cand.url);
    ordered.push(cand);
  };

  const addSource = (
    raw: string | undefined,
    includeDirectBackup: boolean
  ) => {
    const trimmed = raw?.trim();
    if (!trimmed || trimmed.length < 6) return;
    const isHttpOnly = trimmed.toLowerCase().startsWith('http://');

    const isRawTsLive = /\.ts(?:$|\?)/i.test(trimmed);

    if (trimmed.startsWith('/api/kids-live-144p')) {
      pushUnique({
        url: trimmed,
        isProxy: true,
        is144pTranscode: true,
      });
      return;
    }

    if (isRawTsLive) {
      // Raw live MPEG-TS broadcasts must always be repackaged/transcoded to HLS by /api/hls-144p
      pushUnique({
        url: to144pRelayUrl(trimmed),
        isProxy: true,
        is144pTranscode: true,
      });
      return;
    }

    if (wantsTrue144p) {
      // 1. Default: True 144p ultra-low-data live relay (~150-220 kbps, native 144p fast-path or server 144p transcode)
      pushUnique({
        url: to144pRelayUrl(trimmed),
        isProxy: true,
        is144pTranscode: true,
      });
      // 2. Fallback for same feed: lowest-variant-only filtered HLS relay (never exposes 720p/1080p)
      pushUnique({
        url: toProxyUrl(trimmed, '144p'),
        isProxy: true,
      });
      return;
    }

    // Unlocked quality mode (240p / 320p / Auto)
    pushUnique({ url: toProxyUrl(trimmed, qualityCap), isProxy: true });
    if (includeDirectBackup && !isHttpOnly && !qualityCap) {
      pushUnique({ url: trimmed, isProxy: false });
    }
  };

  // Strictly play ONLY the channel's own original broadcast (no cross-channel live relays)
  addSource(customStreamUrl, true);
  addSource(channel.defaultStreamUrl, true);
  addSource(channel.backupStreamUrl, false);

  return ordered;
}

function getTargetCanvasResolution(
  force144pLock: boolean,
  quality: QualityOption,
  compact: boolean
): { w: number; h: number } {
  if (
    compact ||
    force144pLock ||
    quality === '144p' ||
    quality === 'Data Saver'
  ) {
    return { w: 256, h: 144 };
  }
  if (quality === '240p') return { w: 384, h: 216 };
  if (quality === '320p') return { w: 480, h: 270 };
  return { w: 256, h: 144 };
}

export const StreamEngineCanvas: React.FC<StreamEngineCanvasProps> = ({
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
  compact = false,
  videoFit = 'contain',
  unmuteSignal = 0,
  seekRequest = null,
  onFallbackNotice,
  onAutoplayMuted,
  onStatsUpdate,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const sessionBytesRef = useRef<number>(0);
  const seenFragsRef = useRef<Set<string>>(new Set());
  const autoplayBlockedRef = useRef<boolean>(false);

  const [retryNonce, setRetryNonce] = useState(0);
  const [streamError, setStreamError] = useState(false);
  const [hasRenderedFrame, setHasRenderedFrame] = useState(false);

  // Canvas ONLY runs when user explicitly turns on 0 KB Zero-Data Offline Mode.
  // In Live 144p & Audio-Saver modes, EVERY channel plays real live HLS video + sound!
  const isExplicitZeroData = streamMode === 'zero-data';

  const [liveStatus, setLiveStatus] = useState<
    'connecting' | 'live' | 'recovering' | 'zero-data'
  >(isExplicitZeroData ? 'zero-data' : 'connecting');

  // Reset first-frame flag only when tuning to a different channel/source or explicitly retrying
  useEffect(() => {
    setHasRenderedFrame(false);
  }, [channel.id, customStreamUrl, retryNonce, isExplicitZeroData]);

  const callbacksRef = useRef({
    onFallbackNotice,
    onAutoplayMuted,
    onStatsUpdate,
  });
  callbacksRef.current = { onFallbackNotice, onAutoplayMuted, onStatsUpdate };

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;

  // Handle seek requests cleanly inside HLS buffer
  useEffect(() => {
    if (!seekRequest || isExplicitZeroData) return;
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.currentTime)) return;
    try {
      if (video.seekable && video.seekable.length > 0) {
        const minSeek = video.seekable.start(0);
        const maxSeek = video.seekable.end(video.seekable.length - 1);
        const target = Math.max(
          minSeek,
          Math.min(maxSeek - 0.5, video.currentTime + seekRequest.deltaSeconds)
        );
        video.currentTime = target;
      }
    } catch {
      // Ignore live edge seek bounds
    }
  }, [seekRequest, isExplicitZeroData]);

  // Preload poster ONLY when explicit Zero-Data Offline Mode or Audio-Saver cover is active
  useEffect(() => {
    if (!isExplicitZeroData && streamMode !== 'audio-saver') {
      imgRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = program.thumbnail || channel.posterImage;
    img.onload = () => {
      imgRef.current = img;
    };
    return () => {
      img.onload = null;
    };
  }, [channel.posterImage, program.thumbnail, isExplicitZeroData, streamMode]);

  // Real-Time Live HLS Engine (Original Feed -> Server CORS Relay -> Guaranteed Live Genre Relay)
  useEffect(() => {
    if (isExplicitZeroData) {
      setStreamError(false);
      setLiveStatus('zero-data');
      callbacksRef.current.onFallbackNotice?.(null);
      callbacksRef.current.onAutoplayMuted?.(false);
      callbacksRef.current.onStatsUpdate?.({
        activeMode: 'zero-data',
        resolutionLabel: '144p Offline',
        bitrateKbps: 0,
        sessionBytes: 0,
        status: 'zero-data',
        hasAudio: !isMutedRef.current,
      });
      return;
    }

    const wantsTrue144p =
      force144pLock ||
      selectedQuality === '144p' ||
      selectedQuality === 'Data Saver' ||
      streamMode === 'audio-saver';
    const qualityCap: '144p' | '240p' | '320p' | undefined = wantsTrue144p
      ? '144p'
      : selectedQuality === '240p'
        ? '240p'
        : selectedQuality === '320p'
          ? '320p'
          : undefined;

    const candidates = buildOriginalStreamCandidates(
      customStreamUrl,
      channel,
      wantsTrue144p,
      qualityCap
    );
    const triedRawUrls = new Set<string>(
      [customStreamUrl, channel.defaultStreamUrl, channel.backupStreamUrl]
        .map((u) => u?.trim() || '')
        .filter((u) => u.length >= 6)
    );
    const video = videoRef.current;
    if (!video) {
      setStreamError(true);
      setLiveStatus('recovering');
      callbacksRef.current.onFallbackNotice?.(null);
      return;
    }

    let relayLookupAttempted = false;
    const relayLookupController = new AbortController();

    let cancelled = false;
    let sourceIdx = 0;
    let fullPassCount = 0;
    let stallCount = 0;
    let mediaErrorCount = 0;
    let earlyFragErrors = 0;
    let lastTime = -1;
    let watchdogId: number | null = null;
    let connectTimerId: number | null = null;
    let retryTimerId: number | null = null;
    let hasReceivedMedia = false;
    let currentResLabel = '144p';
    let currentBitrateKbps = 215;

    autoplayBlockedRef.current = false;
    sessionBytesRef.current = 0;
    seenFragsRef.current.clear();

    setStreamError(false);
    setLiveStatus('connecting');
    callbacksRef.current.onFallbackNotice?.(null);

    const reportStats = (
      status: StreamStats['status'],
      resLabel = currentResLabel,
      kbps = currentBitrateKbps
    ) => {
      if (cancelled) return;
      callbacksRef.current.onStatsUpdate?.({
        activeMode: streamMode === 'audio-saver' ? 'audio-saver' : 'hls-live',
        resolutionLabel: resLabel,
        bitrateKbps: kbps,
        sessionBytes: sessionBytesRef.current,
        status,
        hasAudio: !video.muted,
      });
    };

    const jumpOverInitialGap = () => {
      try {
        if (video.buffered.length > 0) {
          const bufStart = video.buffered.start(0);
          const bufEnd = video.buffered.end(video.buffered.length - 1);
          if (video.currentTime < bufStart - 0.1 && bufEnd > bufStart + 0.15) {
            video.currentTime = bufStart + 0.1;
          }
        }
      } catch {
        // Ignore seek range errors
      }
    };

    const cleanupHls = () => {
      if (connectTimerId !== null) {
        window.clearTimeout(connectTimerId);
        connectTimerId = null;
      }
      if (retryTimerId !== null) {
        window.clearTimeout(retryTimerId);
        retryTimerId = null;
      }
      if (watchdogId !== null) {
        window.clearInterval(watchdogId);
        watchdogId = null;
      }
      if (hlsRef.current) {
        try {
          hlsRef.current.stopLoad();
          hlsRef.current.detachMedia();
          hlsRef.current.destroy();
        } catch {
          // Ignore teardown errors
        }
        hlsRef.current = null;
      }
      video.oncanplay = null;
      video.oncanplaythrough = null;
      video.onloadeddata = null;
      video.onplaying = null;
      video.ontimeupdate = null;
      video.onerror = null;
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // Ignore
      }
    };

    const safePlayWithSound = async () => {
      if (cancelled || !isPlayingRef.current) return;
      jumpOverInitialGap();
      const shouldMute = isMutedRef.current || autoplayBlockedRef.current;
      video.muted = shouldMute;
      video.volume = 1;
      try {
        await video.play();
        if (!video.muted) {
          autoplayBlockedRef.current = false;
          callbacksRef.current.onAutoplayMuted?.(false);
        }
      } catch (err) {
        if (cancelled) return;
        const name = (err as DOMException)?.name;
        if (
          !video.muted &&
          (name === 'NotAllowedError' || name === 'SecurityError')
        ) {
          // Browser blocked unmuted autoplay: immediately start muted so live video NEVER stops!
          autoplayBlockedRef.current = true;
          video.muted = true;
          callbacksRef.current.onAutoplayMuted?.(true);
          try {
            await video.play();
          } catch {
            // Will retry on next canplay / buffered event
          }
        }
      }
    };

    const lookupSameChannelRelays = async () => {
      if (cancelled || relayLookupAttempted) return;
      relayLookupAttempted = true;
      setLiveStatus('connecting');
      reportStats('connecting');

      try {
        const excludeParam = Array.from(triedRawUrls).join(',');
        const res = await fetch(
          `/api/channel-relay?name=${encodeURIComponent(channel.name)}&exclude=${encodeURIComponent(excludeParam)}`,
          { signal: relayLookupController.signal }
        );
        if (cancelled || !res.ok) {
          throw new Error('No same-channel relay');
        }
        const data = (await res.json()) as { relays?: string[] };
        const freshRelays = (data.relays || []).filter(
          (u) => typeof u === 'string' && u.length >= 6 && !triedRawUrls.has(u)
        );
        if (cancelled) return;

        if (freshRelays.length > 0) {
          const nextStartIdx = candidates.length;
          for (const rawUrl of freshRelays) {
            triedRawUrls.add(rawUrl);
            if (wantsTrue144p) {
              candidates.push({
                url: to144pRelayUrl(rawUrl),
                isProxy: true,
                is144pTranscode: true,
              });
              candidates.push({
                url: toProxyUrl(rawUrl, '144p'),
                isProxy: true,
              });
            } else {
              candidates.push({
                url: toProxyUrl(rawUrl, qualityCap),
                isProxy: true,
              });
            }
          }
          sourceIdx = nextStartIdx;
          stallCount = 0;
          mediaErrorCount = 0;
          earlyFragErrors = 0;
          hasReceivedMedia = false;
          setStreamError(false);
          setLiveStatus('recovering');
          reportStats('recovering');
          mountStream(candidates[sourceIdx]);
          return;
        }
      } catch {
        // Fall through to honest unavailable state (never cross-channel relay)
      }

      if (!cancelled) {
        setStreamError(true);
        setLiveStatus('recovering');
        reportStats('recovering');
      }
    };

    const advanceToNextLiveCandidate = () => {
      if (cancelled) return;
      cleanupHls();
      const maxPasses = channel.strictOriginalRelay ? 3 : 1;
      if (sourceIdx + 1 < candidates.length) {
        sourceIdx += 1;
        stallCount = 0;
        mediaErrorCount = 0;
        earlyFragErrors = 0;
        hasReceivedMedia = false;
        setLiveStatus('recovering');
        reportStats('recovering');
        mountStream(candidates[sourceIdx]);
      } else if (
        !channel.strictOriginalRelay &&
        !relayLookupAttempted &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        // Query verified live relay mirrors for THIS EXACT SAME CHANNEL ONLY (skipped for strictOriginalRelay channels)
        void lookupSameChannelRelays();
      } else if (
        fullPassCount < maxPasses &&
        candidates.length > 0 &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        // Clean reconnect pass on this channel's own original broadcast stream (forces fresh transcoder session)
        fullPassCount += 1;
        sourceIdx = 0;
        stallCount = 0;
        mediaErrorCount = 0;
        earlyFragErrors = 0;
        hasReceivedMedia = false;
        setLiveStatus('recovering');
        reportStats('recovering');
        const nextCand = withFreshTranscodeParam(candidates[sourceIdx]);
        retryTimerId = window.setTimeout(() => {
          if (!cancelled) {
            mountStream(nextCand);
          }
        }, 1100);
      } else {
        setStreamError(true);
        setLiveStatus('recovering');
        reportStats('recovering');
      }
    };

    const markPlaybackHealthy = () => {
      if (cancelled) return;
      if (!hasReceivedMedia) {
        hasReceivedMedia = true;
        if (connectTimerId !== null) {
          window.clearTimeout(connectTimerId);
          connectTimerId = null;
        }
        setStreamError(false);
        setHasRenderedFrame(true);
        setLiveStatus('live');
        callbacksRef.current.onFallbackNotice?.(null);
      }
      reportStats('live');
    };

    const mountStream = (cand: StreamCandidate) => {
      if (cancelled) return;
      hasReceivedMedia = false;
      mediaErrorCount = 0;
      earlyFragErrors = 0;
      stallCount = 0;
      lastTime = -1;
      reportStats('connecting');

      const resetConnectTimer = (timeoutMs: number) => {
        if (connectTimerId !== null) {
          window.clearTimeout(connectTimerId);
        }
        connectTimerId = window.setTimeout(() => {
          if (!cancelled && !hasReceivedMedia) {
            advanceToNextLiveCandidate();
          }
        }, timeoutMs);
      };

      const isKidsLiveRelay = cand.url.includes('/api/kids-live-144p');
      // Allow comfortable headroom for real-time paced 144p transcoder startup (~4-6s), fast hop for regular proxy
      resetConnectTimer(
        isKidsLiveRelay ? 18500 : cand.is144pTranscode ? 14500 : 6000
      );

      const handleVideoReady = () => {
        if (cancelled) return;
        jumpOverInitialGap();
        if (video.videoWidth > 0) {
          setHasRenderedFrame(true);
        }
        if (isPlayingRef.current && video.paused) {
          safePlayWithSound();
        }
        if (
          video.readyState >= 3 &&
          !video.paused &&
          (video.videoWidth > 0 || streamMode === 'audio-saver')
        ) {
          markPlaybackHealthy();
        }
      };

      video.onloadedmetadata = () => {
        if (cancelled) return;
        if (video.videoWidth > 0) {
          setHasRenderedFrame(true);
        }
      };
      video.onloadeddata = handleVideoReady;
      video.oncanplay = handleVideoReady;
      video.oncanplaythrough = handleVideoReady;
      video.onplaying = () => {
        if (cancelled) return;
        setHasRenderedFrame(true);
        if (video.videoWidth > 0 || streamMode === 'audio-saver' || video.currentTime > 0.05) {
          markPlaybackHealthy();
        }
      };
      video.ontimeupdate = () => {
        if (cancelled) return;
        if (video.currentTime > 0 || video.videoWidth > 0) {
          setHasRenderedFrame(true);
        }
        if (hasReceivedMedia) return;
        if (
          video.currentTime > 0.05 &&
          (video.videoWidth > 0 || streamMode === 'audio-saver' || video.readyState >= 2)
        ) {
          markPlaybackHealthy();
        }
      };

      video.onended = () => {
        if (cancelled || !isPlayingRef.current) return;
        if (isKidsLiveRelay) {
          cleanupHls();
          hasReceivedMedia = false;
          setLiveStatus('recovering');
          reportStats('recovering');
          const baseKidsUrl = cand.url.replace(/[&?]next=\d+/g, '');
          const nextUrl = `${baseKidsUrl}${baseKidsUrl.includes('?') ? '&' : '?'}next=${Date.now()}`;
          mountStream({ ...cand, url: nextUrl });
          return;
        }
        // Seamless continuous playback if an event stream reaches its end
        try {
          if (video.seekable && video.seekable.length > 0) {
            video.currentTime = video.seekable.start(0);
          } else {
            video.currentTime = 0;
          }
          safePlayWithSound();
        } catch {
          // Ignore seek errors
        }
      };

      const isHlsUrl =
        cand.url.toLowerCase().includes('.m3u8') ||
        cand.url.includes('/api/hls-proxy') ||
        cand.url.includes('/api/hls-144p') ||
        isKidsLiveRelay ||
        cand.url.toLowerCase().includes('playlist') ||
        cand.url.toLowerCase().includes('manifest');

      if (Hls.isSupported() && isHlsUrl) {
        const hls = new Hls({
          autoStartLoad: false,
          enableWorker: !lowEndMode,
          lowLatencyMode: false,
          startLevel: -1,
          capLevelToPlayerSize: false,
          abrEwmaDefaultEstimate: wantsTrue144p ? 280000 : 480000,
          abrBandWidthFactor: 0.72,
          abrBandWidthUpFactor: 0.45,
          backBufferLength: wantsTrue144p ? 8 : lowEndMode ? 10 : 18,
          maxBufferLength: wantsTrue144p ? 18 : lowEndMode ? 14 : 24,
          maxMaxBufferLength: wantsTrue144p ? 30 : lowEndMode ? 24 : 40,
          maxBufferSize: wantsTrue144p ? 10 * 1000 * 1000 : lowEndMode ? 16 * 1000 * 1000 : 32 * 1000 * 1000,
          maxBufferHole: 2.0,
          highBufferWatchdogPeriod: 2,
          nudgeOffset: 0.4,
          nudgeMaxRetry: 15,
          manifestLoadingTimeOut: isKidsLiveRelay
            ? 18000
            : cand.is144pTranscode
              ? 14000
              : 7500,
          manifestLoadingMaxRetry: 3,
          manifestLoadingRetryDelay: 600,
          levelLoadingTimeOut: 9000,
          levelLoadingMaxRetry: 5,
          levelLoadingRetryDelay: 600,
          fragLoadingTimeOut: 12000,
          fragLoadingMaxRetry: 6,
          fragLoadingRetryDelay: 500,
          fragLoadingMaxRetryTimeout: 4000,
          liveSyncDurationCount: 4,
          liveMaxLatencyDurationCount: 12,
          maxLiveSyncPlaybackRate: 1.08,
        });

        hlsRef.current = hls;
        hls.attachMedia(video);

        hls.on(Hls.Events.MEDIA_ATTACHED, () => {
          if (!cancelled) {
            hls.loadSource(cand.url);
          }
        });

        hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
          if (cancelled) return;
          // Stage 2: Server responded with a valid live playlist — give slower 4G phones up to 11s to download & decode first segment!
          resetConnectTimer(11000);

          if (data.levels && data.levels.length > 0) {
            // Prefer H.264/AVC video levels (skip audio-only or unsupported HEVC when AVC exists)
            const hasAvcVideo = data.levels.some((lvl) => {
              const vc = (lvl.videoCodec || '').toLowerCase();
              const isHevc = vc.includes('hvc1') || vc.includes('hev1');
              const isAudioOnly =
                !lvl.height && !lvl.width && Boolean(lvl.audioCodec);
              return !isHevc && !isAudioOnly;
            });

            let lowestIdx = 0;
            let lowestScore = Infinity;

            data.levels.forEach((lvl, idx) => {
              const vc = (lvl.videoCodec || '').toLowerCase();
              const isHevc = vc.includes('hvc1') || vc.includes('hev1');
              const isAudioOnly =
                !lvl.height && !lvl.width && Boolean(lvl.audioCodec);
              if (hasAvcVideo && (isHevc || isAudioOnly)) return;

              const score =
                (lvl.height || 480) * 1000 + (lvl.bitrate || 500000) / 1000;
              if (score < lowestScore) {
                lowestScore = score;
                lowestIdx = idx;
              }
            });

            const forceLowest =
              force144pLock ||
              streamMode === 'audio-saver' ||
              selectedQuality === '144p' ||
              selectedQuality === 'Data Saver';

            if (forceLowest) {
              hls.startLevel = lowestIdx;
              hls.currentLevel = lowestIdx;
              hls.nextLevel = lowestIdx;
              hls.loadLevel = lowestIdx;
              hls.autoLevelCapping = lowestIdx;
            } else if (
              selectedQuality === '240p' ||
              selectedQuality === '320p'
            ) {
              const targetH = selectedQuality === '240p' ? 288 : 360;
              let bestIdx = lowestIdx;
              data.levels.forEach((lvl, idx) => {
                if (lvl.height && lvl.height <= targetH) {
                  bestIdx = idx;
                }
              });
              hls.startLevel = bestIdx;
              hls.currentLevel = bestIdx;
              hls.autoLevelCapping = bestIdx;
            } else {
              hls.startLevel = lowestIdx;
              hls.autoLevelCapping = -1;
            }

            const activeLvl =
              data.levels[
                hls.currentLevel >= 0 ? hls.currentLevel : lowestIdx
              ];
            const hPx = activeLvl?.height || 144;
            currentResLabel = `${hPx}p`;
            currentBitrateKbps = Math.round(
              (activeLvl?.bitrate || 220000) / 1000
            );
          }

          // Start loading the exact chosen level (never wastes time fetching 1080p level 0 first)
          hls.startLoad(-1);
          safePlayWithSound();
        });

        hls.on(Hls.Events.FRAG_LOADED, (_evt, data) => {
          if (cancelled) return;
          const fragKey = data.frag.relurl || String(data.frag.sn);
          if (!seenFragsRef.current.has(fragKey)) {
            if (seenFragsRef.current.size > 60) {
              seenFragsRef.current.clear();
            }
            seenFragsRef.current.add(fragKey);
            sessionBytesRef.current += data.frag.stats?.total || 0;
          }
          if (hasReceivedMedia) {
            reportStats('live');
          }
          if (isPlayingRef.current && video.paused) {
            safePlayWithSound();
          }
        });

        hls.on(Hls.Events.FRAG_BUFFERED, () => {
          if (cancelled) return;
          jumpOverInitialGap();
          if (video.videoWidth > 0 || video.readyState >= 2) {
            setHasRenderedFrame(true);
          }
          if (isPlayingRef.current && video.paused) {
            safePlayWithSound();
          }
          if (
            !video.paused &&
            video.readyState >= 2 &&
            (video.videoWidth > 0 || streamMode === 'audio-saver')
          ) {
            markPlaybackHealthy();
          }
        });

        hls.on(Hls.Events.ERROR, (_evt, data) => {
          if (cancelled) return;
          if (!data.fatal) {
            if (data.details === Hls.ErrorDetails.BUFFER_STALLED_ERROR) {
              jumpOverInitialGap();
              if (video.buffered.length > 0) {
                // Step gently over any tiny buffer hole without jumping past buffered cushion
                let jumped = false;
                for (let i = 0; i < video.buffered.length; i++) {
                  const s = video.buffered.start(i);
                  const e = video.buffered.end(i);
                  if (s > video.currentTime && e - s > 0.4) {
                    video.currentTime = s + 0.12;
                    jumped = true;
                    break;
                  }
                }
                if (!jumped) {
                  const end = video.buffered.end(video.buffered.length - 1);
                  if (end - video.currentTime > 1.2) {
                    video.currentTime = Math.min(end - 0.8, video.currentTime + 0.35);
                  }
                }
              }
              if (isPlayingRef.current && video.paused) {
                safePlayWithSound();
              }
            } else if (
              !hasReceivedMedia &&
              (data.details === Hls.ErrorDetails.FRAG_LOAD_ERROR ||
                data.details === Hls.ErrorDetails.LEVEL_LOAD_ERROR ||
                data.details === Hls.ErrorDetails.KEY_LOAD_ERROR ||
                data.details === Hls.ErrorDetails.BUFFER_APPEND_ERROR)
            ) {
              earlyFragErrors += 1;
              if (earlyFragErrors >= 3) {
                advanceToNextLiveCandidate();
              }
            }
            return;
          }

          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            mediaErrorCount += 1;
            if (mediaErrorCount === 1) {
              hls.recoverMediaError();
            } else if (mediaErrorCount === 2) {
              hls.swapAudioCodec();
              hls.recoverMediaError();
            } else {
              advanceToNextLiveCandidate();
            }
          } else if (
            data.type === Hls.ErrorTypes.NETWORK_ERROR &&
            hasReceivedMedia &&
            mediaErrorCount < 2
          ) {
            // Smooth in-place network reconnect before tearing down an active live stream
            mediaErrorCount += 1;
            hls.startLoad(-1);
          } else {
            advanceToNextLiveCandidate();
          }
        });

        watchdogId = window.setInterval(() => {
          if (cancelled || !isPlayingRef.current) return;
          jumpOverInitialGap();
          if (video.paused && (hasReceivedMedia || video.readyState >= 2)) {
            safePlayWithSound();
            return;
          }
          if (!hasReceivedMedia) return;
          const nowTime = video.currentTime;
          if (Math.abs(nowTime - lastTime) < 0.05) {
            stallCount += 1;
            if (stallCount === 1) {
              // Fast 2s micro-stall recovery: step over any gap in buffer silently
              if (video.buffered.length > 0) {
                for (let i = 0; i < video.buffered.length; i++) {
                  if (video.buffered.start(i) > nowTime) {
                    video.currentTime = video.buffered.start(i) + 0.15;
                    break;
                  }
                }
              }
              if (video.paused) safePlayWithSound();
            } else if (stallCount === 2) {
              // 4s stall: pull fresh live edge segments cleanly without restarting video element
              hls.startLoad(-1);
            } else if (stallCount === 3) {
              // 6s stall: recover media decoder + step to safe buffered point
              hls.recoverMediaError();
              if (video.buffered.length > 0) {
                const end = video.buffered.end(video.buffered.length - 1);
                const start = video.buffered.start(video.buffered.length - 1);
                const safeTarget = Math.max(start + 0.1, end - 2.0);
                if (Number.isFinite(safeTarget) && Math.abs(safeTarget - nowTime) > 0.3) {
                  video.currentTime = safeTarget;
                }
              }
            } else if (stallCount >= 6) {
              advanceToNextLiveCandidate();
            }
          } else {
            stallCount = 0;
            mediaErrorCount = 0;
            lastTime = nowTime;
          }
        }, 2000);
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = cand.url;
        video.onloadeddata = () => {
          if (cancelled) return;
          currentResLabel = '144p HLS';
          jumpOverInitialGap();
          safePlayWithSound();
          markPlaybackHealthy();
        };
        video.onerror = () => {
          advanceToNextLiveCandidate();
        };
      } else {
        advanceToNextLiveCandidate();
      }
    };

    if (candidates.length > 0) {
      mountStream(candidates[sourceIdx]);
    } else if (!channel.strictOriginalRelay) {
      // No local URL saved for this channel yet: check for a verified same-channel live relay
      void lookupSameChannelRelays();
    } else {
      setStreamError(true);
      setLiveStatus('recovering');
      reportStats('recovering');
    }

    return () => {
      cancelled = true;
      relayLookupController.abort();
      cleanupHls();
    };
  }, [
    channel.id,
    channel.name,
    channel.defaultStreamUrl,
    channel.backupStreamUrl,
    channel.needsProxy,
    channel.strictOriginalRelay,
    customStreamUrl,
    force144pLock,
    selectedQuality,
    streamMode,
    lowEndMode,
    isExplicitZeroData,
    retryNonce,
  ]);

  // Explicit user unmute trigger (works even when isMuted prop was already false due to autoplay restriction!)
  useEffect(() => {
    if (!unmuteSignal || isExplicitZeroData) return;
    const video = videoRef.current;
    if (!video) return;
    autoplayBlockedRef.current = false;
    video.muted = false;
    video.volume = 1;
    callbacksRef.current.onAutoplayMuted?.(false);
    if (isPlayingRef.current) {
      video.play().catch(() => {});
    }
  }, [unmuteSignal, isExplicitZeroData]);

  // Sync play/pause & mute cleanly without overriding autoplay-muted state during stats re-renders
  useEffect(() => {
    const video = videoRef.current;
    if (!video || isExplicitZeroData) return;

    if (isMuted) {
      video.muted = true;
    } else if (!autoplayBlockedRef.current) {
      video.muted = false;
      video.volume = 1;
      callbacksRef.current.onAutoplayMuted?.(false);
    }

    if (isPlaying) {
      if (video.paused && video.readyState >= 2) {
        video.play().catch((err) => {
          if (
            !video.muted &&
            (err as DOMException)?.name === 'NotAllowedError'
          ) {
            autoplayBlockedRef.current = true;
            video.muted = true;
            callbacksRef.current.onAutoplayMuted?.(true);
            video.play().catch(() => {});
          }
        });
      }
    } else {
      video.pause();
    }
  }, [isPlaying, isMuted, isExplicitZeroData]);

  // Optional ambient tone ONLY when user explicitly chooses Zero-Data Offline Mode
  useEffect(() => {
    if (!isExplicitZeroData || isMuted || !isPlaying) {
      if (gainRef.current && audioCtxRef.current) {
        gainRef.current.gain.setTargetAtTime(
          0,
          audioCtxRef.current.currentTime,
          0.08
        );
      }
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      if (!audioCtxRef.current) {
        const ctx = new AudioCtx();
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        osc1.type = 'sine';
        osc1.frequency.value = 196;
        osc2.type = 'triangle';
        osc2.frequency.value = 293.66;
        filter.type = 'lowpass';
        filter.frequency.value = 420;
        gain.gain.value = 0.0;

        osc1.connect(filter);
        osc2.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc1.start();
        osc2.start();

        audioCtxRef.current = ctx;
        gainRef.current = gain;
      }

      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      if (gainRef.current) {
        gainRef.current.gain.setTargetAtTime(
          0.02,
          audioCtxRef.current.currentTime,
          0.12
        );
      }
    } catch {
      // Ignore Web Audio restriction errors
    }

    return () => {
      if (gainRef.current && audioCtxRef.current) {
        gainRef.current.gain.setTargetAtTime(
          0,
          audioCtxRef.current.currentTime,
          0.08
        );
      }
    };
  }, [isMuted, isPlaying, isExplicitZeroData]);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  // Explicit Zero-Data Offline 144p Canvas Renderer (ONLY runs when user explicitly enables Zero-Data Offline Mode)
  useEffect(() => {
    if (!isExplicitZeroData) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const { w, h } = getTargetCanvasResolution(
      force144pLock,
      selectedQuality,
      compact
    );
    canvas.width = w;
    canvas.height = h;

    let rafId = 0;
    let lastRender = 0;
    const targetFrameMs = lowEndMode ? 1000 / 20 : 1000 / 30;
    const startTs = performance.now();

    const subtitles =
      SUBTITLES_BY_LANG[audioLanguage] || SUBTITLES_BY_LANG.English;
    const newsHeadline = `OFFLINE 144P · ${channel.name.toUpperCase()} · ${program.title.toUpperCase()} · 0 KB ZERO-DATA MODE · `;

    const drawFrame = (now: number) => {
      if (isPlaying) {
        rafId = requestAnimationFrame(drawFrame);
      }
      if (now - lastRender < targetFrameMs && lastRender !== 0) return;
      lastRender = now;

      const t = isPlaying ? (now - startTs) / 1000 : 0;
      const scale = w / 256;

      ctx.fillStyle = '#0A0A0C';
      ctx.fillRect(0, 0, w, h);

      const img = imgRef.current;
      if (img && img.complete && img.naturalWidth > 0) {
        const zoom = lowEndMode ? 1.04 : 1.06 + Math.sin(t * 0.25) * 0.04;
        const drawW = w * zoom;
        const drawH = h * zoom;
        ctx.drawImage(img, (w - drawW) / 2, (h - drawH) / 2, drawW, drawH);
      } else {
        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, channel.accentFrom);
        grad.addColorStop(1, '#0A0A0C');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }

      const vig = ctx.createLinearGradient(0, 0, 0, h);
      vig.addColorStop(0, 'rgba(10,10,12,0.45)');
      vig.addColorStop(0.5, 'rgba(10,10,12,0.12)');
      vig.addColorStop(1, 'rgba(10,10,12,0.85)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      if (channel.genre === 'News' || channel.genre === 'Business') {
        const tickerH = 16 * scale;
        const ty = h - tickerH;
        ctx.fillStyle = 'rgba(12, 12, 16, 0.92)';
        ctx.fillRect(0, ty, w, tickerH);
        ctx.save();
        ctx.beginPath();
        ctx.rect(36 * scale, ty, w - 36 * scale, tickerH);
        ctx.clip();
        ctx.fillStyle = '#F4F4F5';
        ctx.font = `600 ${6.5 * scale}px sans-serif`;
        const scrollX = w - ((t * 32 * scale) % (w + 420 * scale));
        ctx.fillText(newsHeadline + newsHeadline, scrollX, ty + 10.5 * scale);
        ctx.restore();
        ctx.fillStyle = '#D90026';
        ctx.fillRect(0, ty, 36 * scale, tickerH);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${6 * scale}px sans-serif`;
        ctx.fillText('0 KB', 6 * scale, ty + 10.5 * scale);
      } else if (!compact) {
        const barH = 26 * scale;
        const by = h - barH - 6 * scale;
        const bx = 8 * scale;
        const bw = w - 16 * scale;
        ctx.fillStyle = 'rgba(12, 10, 14, 0.78)';
        ctx.fillRect(bx, by, bw, barH);
        ctx.fillStyle = channel.accentFrom || '#D90026';
        ctx.fillRect(bx, by, 3 * scale, barH);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 ${7.5 * scale}px sans-serif`;
        ctx.fillText(
          program.title.slice(0, 42),
          bx + 8 * scale,
          by + 11 * scale,
          bw - 16 * scale
        );
        const line = subtitles[Math.floor(t / 4.5) % subtitles.length];
        ctx.fillStyle = '#D4D4D8';
        ctx.font = `500 ${6 * scale}px sans-serif`;
        ctx.fillText(
          `${channel.name} · ${line}`,
          bx + 8 * scale,
          by + 20.5 * scale,
          bw - 16 * scale
        );
      }
    };

    drawFrame(performance.now());

    return () => {
      cancelAnimationFrame(rafId);
      canvas.width = 1;
      canvas.height = 1;
    };
  }, [
    channel,
    program,
    isLive,
    isPlaying,
    force144pLock,
    selectedQuality,
    audioLanguage,
    lowEndMode,
    compact,
    isExplicitZeroData,
  ]);

  const showAudioSaverCover =
    !isExplicitZeroData && streamMode === 'audio-saver';

  const objectFitClass =
    videoFit === 'cover'
      ? 'object-cover'
      : videoFit === 'fill'
        ? 'object-fill'
        : 'object-contain';

  return (
    <div className="relative w-full h-full bg-black overflow-hidden select-none">
      {/* Real-Time Live HLS Video + Sound Element (controlled imperatively for autoplay reliability) */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        preload="auto"
        className={`w-full h-full ${objectFitClass} bg-black ${
          !isExplicitZeroData && !showAudioSaverCover ? 'block' : 'hidden'
        }`}
      />

      {/* Audio-Saver Ultra-Low-CPU Visual Cover (Real Live Audio Playing Underneath!) */}
      {showAudioSaverCover && (
        <div className="relative w-full h-full flex flex-col items-center justify-center p-4 text-center bg-[#0D0B0F]">
          <img
            src={program.thumbnail || channel.posterImage}
            alt={channel.name}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-20"
          />
          <div className="relative z-10 flex flex-col items-center">
            <div className="w-12 h-12 rounded-full bg-[#D90026]/25 border border-[#D90026]/60 flex items-center justify-center mb-2">
              <Volume2 className="w-6 h-6 text-[#ff4d6d]" />
            </div>
            <p className="font-display text-sm sm:text-base font-bold text-white">
              {channel.name} · Live Audio Saver
            </p>
            <p className="text-[11px] text-zinc-300 mt-0.5">
              Original real-time broadcast audio active
            </p>
          </div>
        </div>
      )}

      {/* Subtle 2px top-edge hairline progress bar ONLY during initial black-screen cold connect — NEVER anything in the middle of the video */}
      {!isExplicitZeroData &&
        !streamError &&
        !hasRenderedFrame &&
        liveStatus === 'connecting' &&
        !showAudioSaverCover && (
          <div
            aria-hidden="true"
            className="absolute top-0 inset-x-0 h-[2px] bg-white/10 overflow-hidden pointer-events-none"
          >
            <div className="h-full w-1/3 bg-[#D90026] animate-[pulse_1.1s_ease-in-out_infinite]" />
          </div>
        )}

      {/* Honest Same-Channel Live Relay Status (Zero Cross-Channel Relay) */}
      {!isExplicitZeroData && streamError && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/90 p-4 text-center"
        >
          {channel.logoUrl && !compact && (
            <img
              src={channel.logoUrl}
              alt=""
              referrerPolicy="no-referrer"
              className="w-11 h-11 object-contain mb-2"
            />
          )}
          <p className="text-xs sm:text-sm font-bold text-white">
            {`${channel.name} live relay unavailable`}
          </p>
          {!compact && (
            <p className="text-[11px] text-zinc-400 mt-1 max-w-xs">
              Same-channel live relay only (no cross-channel relay). Retry or attach a custom M3U8 URL for {channel.name}.
            </p>
          )}
          <button
            type="button"
            onClick={() => {
              setStreamError(false);
              setLiveStatus('connecting');
              setRetryNonce((n) => n + 1);
            }}
            className="mt-3 h-9 px-4 rounded-full bg-[#D90026] hover:bg-[#b80020] text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry Live Relay</span>
          </button>
        </div>
      )}

      {/* Explicit Zero-Data Offline Mode Canvas */}
      {isExplicitZeroData && (
        <canvas
          ref={canvasRef}
          aria-label={`Zero-data offline view of ${channel.name}: ${program.title}`}
          className="w-full h-full object-cover block"
          style={{ imageRendering: 'auto' }}
        />
      )}
    </div>
  );
};
