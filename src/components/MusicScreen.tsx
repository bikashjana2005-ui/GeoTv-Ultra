import {
  Disc3,
  Loader2,
  Music,
  Pause,
  Play,
  Radio,
  Search,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Channel, MusicTrack } from '../types/tv';
import { ChannelLogoTile } from './ChannelLogoTile';

interface MusicScreenProps {
  channels: Channel[];
  activeChannelId: string | null;
  onSelectMusicChannel: (channel: Channel) => void;
  onStartMusicPlayback?: () => void;
}

const MUSIC_MOODS: Array<{ label: string; query: string }> = [
  { label: 'Trending India', query: 'Bollywood hits' },
  { label: 'Arijit Singh', query: 'Arijit Singh' },
  { label: 'Shreya Ghoshal', query: 'Shreya Ghoshal' },
  { label: 'Punjabi Beats', query: 'Diljit Dosanjh Punjabi' },
  { label: 'Bengali Songs', query: 'Bengali songs Arijit Anupam' },
  { label: 'Tamil Melodies', query: 'AR Rahman Anirudh Tamil' },
  { label: 'Telugu Hits', query: 'Telugu film songs' },
  { label: '90s Retro', query: 'Kumar Sanu Alka Yagnik 90s' },
  { label: 'Devotional', query: 'Hindi bhajan devotional' },
  { label: 'Global Pop', query: 'Top Pop hits' },
];

function formatAudioSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const MusicScreen: React.FC<MusicScreenProps> = ({
  channels,
  activeChannelId,
  onSelectMusicChannel,
  onStartMusicPlayback,
}) => {
  const [query, setQuery] = useState('');
  const [activeMood, setActiveMood] = useState<string>(MUSIC_MOODS[0].label);
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [brokenArtwork, setBrokenArtwork] = useState<Record<string, boolean>>(
    {}
  );

  // Built-in HTML5 Audio Player state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const [currentTrack, setCurrentTrack] = useState<MusicTrack | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const audioProxyRetriedRef = useRef(false);

  // Real live Music TV channels from the catalog (direct original streams only)
  const liveMusicChannels = useMemo(() => {
    return channels
      .filter((c) => c.genre === 'Music' && c.hasDirectStream && c.defaultStreamUrl)
      .slice(0, 14);
  }, [channels]);

  const fetchTracks = useCallback(async (searchTerm: string) => {
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/music-search?q=${encodeURIComponent(searchTerm)}&limit=25`,
        { signal: controller.signal }
      );
      const data = (await res.json()) as {
        tracks?: MusicTrack[];
        error?: string;
      };
      if (controller.signal.aborted) return;
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not load music right now.');
        setTracks([]);
      } else {
        setTracks(data.tracks || []);
      }
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') return;
      setErrorMsg('Unable to reach the music service. Check your connection.');
      setTracks([]);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  // Debounced live search when typing, or initial Trending India load
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      const moodObj =
        MUSIC_MOODS.find((m) => m.label === activeMood) || MUSIC_MOODS[0];
      fetchTracks(moodObj.query);
      return;
    }
    const timer = window.setTimeout(() => {
      fetchTracks(trimmed);
    }, 360);
    return () => window.clearTimeout(timer);
  }, [query, activeMood, fetchTracks]);

  // Cleanup audio & pending requests on unmount
  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
        audioRef.current.load();
      }
    };
  }, []);

  const playTrack = useCallback(
    (track: MusicTrack) => {
      const audio = audioRef.current;
      if (!audio) return;

      // Pause any active Live TV PiP so audio streams never collide
      onStartMusicPlayback?.();

      if (currentTrack?.id === track.id) {
        if (isPlaying) {
          audio.pause();
          setIsPlaying(false);
        } else {
          audio
            .play()
            .then(() => setIsPlaying(true))
            .catch(() => setIsPlaying(false));
        }
        return;
      }

      setCurrentTrack(track);
      setCurrentTime(0);
      setDuration(
        track.durationMs > 0 ? Math.max(1, Math.round(track.durationMs / 1000)) : 0
      );
      setIsBuffering(true);
      audioProxyRetriedRef.current = false;
      audio.src = track.audioUrl;
      audio.muted = isMuted;
      audio.load();
      audio
        .play()
        .then(() => {
          setIsPlaying(true);
          setIsBuffering(false);
        })
        .catch(() => {
          setIsPlaying(false);
          setIsBuffering(false);
        });
    },
    [currentTrack?.id, isPlaying, isMuted, onStartMusicPlayback]
  );

  const playAdjacentTrack = useCallback(
    (delta: -1 | 1) => {
      if (!currentTrack || tracks.length === 0) return;
      const idx = tracks.findIndex((t) => t.id === currentTrack.id);
      const nextIdx =
        idx === -1
          ? 0
          : (idx + delta + tracks.length) % tracks.length;
      const next = tracks[nextIdx];
      if (next) {
        const audio = audioRef.current;
        if (!audio) return;
        onStartMusicPlayback?.();
        setCurrentTrack(next);
        setCurrentTime(0);
        setDuration(
          next.durationMs > 0 ? Math.max(1, Math.round(next.durationMs / 1000)) : 0
        );
        setIsBuffering(true);
        audioProxyRetriedRef.current = false;
        audio.src = next.audioUrl;
        audio.muted = isMuted;
        audio.load();
        audio
          .play()
          .then(() => {
            setIsPlaying(true);
            setIsBuffering(false);
          })
          .catch(() => {
            setIsPlaying(false);
            setIsBuffering(false);
          });
      }
    },
    [currentTrack, tracks, isMuted, onStartMusicPlayback]
  );

  const togglePlayPause = () => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      onStartMusicPlayback?.();
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  };

  const toggleMute = () => {
    const audio = audioRef.current;
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (audio) audio.muted = nextMuted;
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextSec = Number(e.target.value);
    setCurrentTime(nextSec);
    if (audioRef.current && Number.isFinite(nextSec)) {
      audioRef.current.currentTime = nextSec;
    }
  };

  const dismissPlayer = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }
    setCurrentTrack(null);
    setIsPlaying(false);
    setIsBuffering(false);
    setCurrentTime(0);
  };

  return (
    <div
      className={`min-h-screen max-w-6xl mx-auto px-4 sm:px-8 pt-5 sm:pt-7 ${
        currentTrack ? 'pb-52' : 'pb-36'
      }`}
    >
      {/* Hidden Real Full-Track Audio Element */}
      <audio
        ref={audioRef}
        preload="auto"
        onWaiting={() => setIsBuffering(true)}
        onPlaying={() => {
          setIsBuffering(false);
          setIsPlaying(true);
        }}
        onPause={() => setIsPlaying(false)}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onError={() => {
          const audio = audioRef.current;
          if (
            audio &&
            currentTrack &&
            !audioProxyRetriedRef.current &&
            !currentTrack.audioUrl.startsWith('/api/hls-proxy')
          ) {
            audioProxyRetriedRef.current = true;
            audio.src = `/api/hls-proxy?url=${encodeURIComponent(currentTrack.audioUrl)}`;
            audio.load();
            audio.play().catch(() => {
              setIsPlaying(false);
              setIsBuffering(false);
            });
            return;
          }
          setIsPlaying(false);
          setIsBuffering(false);
        }}
        onEnded={() => playAdjacentTrack(1)}
      />

      {/* Sticky Music Search Header */}
      <div className="sticky top-0 z-20 -mx-4 px-4 sm:-mx-8 sm:px-8 pt-1 pb-3 bg-[var(--md-surface)]/95 glass-toolbar backdrop-blur-xl border-b border-[var(--md-outline-variant)] space-y-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--md-on-surface)] tracking-tight">
              Music
            </h1>
            <p className="text-xs text-[var(--md-on-surface-variant)] mt-0.5">
              Search &amp; play full-length songs, artists &amp; live music channels
            </p>
          </div>
          {tracks.length > 0 && !loading && (
            <span className="text-xs font-mono-tabular text-[var(--md-on-surface-variant)] whitespace-nowrap shrink-0">
              {tracks.length} songs
            </span>
          )}
        </div>

        {/* Search Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (query.trim()) fetchTracks(query.trim());
          }}
          className="relative"
        >
          <Search className="w-4 h-4 text-[var(--md-on-surface-variant)] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search songs, artists, movies (e.g. Arijit Singh, Kesariya, Punjabi)..."
            className="w-full h-12 pl-11 pr-11 rounded-full bg-[var(--md-surface-container-high)] border border-[var(--md-outline-variant)] text-sm text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)]/75 focus:outline-none focus:border-[var(--md-primary)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear music search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-[var(--md-surface-container-highest)] flex items-center justify-center text-[var(--md-on-surface)]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </form>

        {/* Mood & Language Quick Search Filter Row */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {MUSIC_MOODS.map((mood) => {
            const active = !query.trim() && activeMood === mood.label;
            return (
              <button
                key={mood.label}
                type="button"
                onClick={() => {
                  setQuery('');
                  setActiveMood(mood.label);
                }}
                className={`m3-pressable min-h-[38px] px-3.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[var(--md-primary)] text-white'
                    : 'bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)] text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                }`}
              >
                {mood.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-6 space-y-8">
        {/* 1. Searchable & Playable Song Results */}
        <section aria-labelledby="music-tracks-heading" className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2
              id="music-tracks-heading"
              className="font-display text-lg sm:text-xl font-extrabold text-[var(--md-on-surface)] tracking-tight truncate"
            >
              {query.trim()
                ? `Results for “${query.trim()}”`
                : activeMood}
            </h2>
            {tracks.length > 0 && !loading && (
              <button
                type="button"
                onClick={() => playTrack(tracks[0])}
                className="m3-pressable min-h-[36px] px-3.5 rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Play All</span>
              </button>
            )}
          </div>

          {loading ? (
            <div className="m3-card rounded-[28px] p-8 flex flex-col items-center justify-center text-center gap-2.5">
              <Loader2 className="w-6 h-6 text-[var(--md-primary)] animate-spin" />
              <p className="text-xs font-semibold text-[var(--md-on-surface-variant)]">
                Searching music catalog...
              </p>
            </div>
          ) : errorMsg ? (
            <div className="m3-card rounded-[28px] p-6 text-center space-y-2.5">
              <p className="text-sm font-bold text-[var(--md-on-surface)]">
                {errorMsg}
              </p>
              <button
                type="button"
                onClick={() =>
                  fetchTracks(
                    query.trim() ||
                      MUSIC_MOODS.find((m) => m.label === activeMood)?.query ||
                      'Bollywood hits'
                  )
                }
                className="m3-pressable h-10 px-5 rounded-full bg-[var(--md-primary)] text-white text-xs font-bold"
              >
                Retry Search
              </button>
            </div>
          ) : tracks.length === 0 ? (
            <div className="m3-card rounded-[28px] p-8 text-center">
              <Music className="w-7 h-7 text-[var(--md-on-surface-variant)] mx-auto mb-2" />
              <p className="text-sm font-bold text-[var(--md-on-surface)]">
                No songs found
              </p>
              <p className="text-xs text-[var(--md-on-surface-variant)] mt-1">
                Try another song name, singer, or tap one of the moods above.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {tracks.map((track) => {
                const isSelected = currentTrack?.id === track.id;
                const isThisPlaying = isSelected && isPlaying;
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => playTrack(track)}
                    className={`m3-pressable w-full flex items-center gap-3 p-2.5 rounded-[22px] border text-left transition-colors ${
                      isSelected
                        ? 'bg-[var(--md-primary-container)]/70 border-[var(--md-primary)]'
                        : 'm3-card hover:bg-[var(--md-surface-container-high)]'
                    }`}
                  >
                    {/* Album Artwork */}
                    <div className="relative w-13 h-13 rounded-[14px] overflow-hidden shrink-0 bg-[var(--md-surface-container-highest)] flex items-center justify-center">
                      {track.artworkUrl && !brokenArtwork[track.id] ? (
                        <img
                          src={track.artworkUrl}
                          alt={track.title}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenArtwork((prev) => ({
                              ...prev,
                              [track.id]: true,
                            }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Disc3 className="w-6 h-6 text-[var(--md-on-surface-variant)]" />
                      )}
                      {isSelected && (
                        <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                          {isBuffering ? (
                            <Loader2 className="w-4 h-4 text-white animate-spin" />
                          ) : isThisPlaying ? (
                            <Pause className="w-4 h-4 text-white fill-white" />
                          ) : (
                            <Play className="w-4 h-4 text-white fill-white translate-x-0.5" />
                          )}
                        </div>
                      )}
                    </div>

                    {/* Track Title & Unboxed Metadata */}
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-sm font-bold truncate leading-snug ${
                          isSelected
                            ? 'text-[var(--md-primary)]'
                            : 'text-[var(--md-on-surface)]'
                        }`}
                      >
                        {track.title}
                      </p>
                      <p className="text-xs text-[var(--md-on-surface)]/80 truncate mt-0.5">
                        {track.artist}
                      </p>
                      <p className="text-[11px] text-[var(--md-on-surface-variant)] truncate mt-0.5 font-mono-tabular">
                        {track.album}
                        {track.releaseYear ? ` · ${track.releaseYear}` : ''}
                        {track.durationMs > 0
                          ? ` · ${formatAudioSeconds(track.durationMs / 1000)}`
                          : ''}
                      </p>
                    </div>

                    {/* Play / Pause Action Button */}
                    <span
                      className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-[var(--md-primary)] text-white'
                          : 'bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)]'
                      }`}
                    >
                      {isThisPlaying ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current translate-x-[1px]" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* 2. Live Indian Music TV Channels (Direct Original Broadcasts) */}
        {liveMusicChannels.length > 0 && (
          <section aria-labelledby="live-music-tv-heading" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-[var(--md-primary)] shrink-0" />
                <h2
                  id="live-music-tv-heading"
                  className="font-display text-lg sm:text-xl font-extrabold text-[var(--md-on-surface)] tracking-tight"
                >
                  Live Music TV Channels
                </h2>
              </div>
              <span className="text-xs font-mono-tabular text-[var(--md-on-surface-variant)]">
                {liveMusicChannels.length} direct feeds
              </span>
            </div>

            <div className="flex items-start gap-3.5 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0">
              {liveMusicChannels.map((ch) => (
                <ChannelLogoTile
                  key={`music-ch-${ch.id}`}
                  channel={ch}
                  isActive={activeChannelId === ch.id}
                  onClick={() => {
                    dismissPlayer();
                    onSelectMusicChannel(ch);
                  }}
                />
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Floating Material 3 Expressive Now Playing Music Dock */}
      {currentTrack && (
        <div className="fixed left-1/2 -translate-x-1/2 bottom-[84px] sm:bottom-[92px] z-30 w-[calc(100%-24px)] max-w-[560px]">
          <div className="m3-card rounded-[24px] px-3.5 py-2.5 shadow-[var(--md-shadow-elev)] border border-[var(--md-outline-variant)] bg-[var(--md-surface-container)]/96 backdrop-blur-xl space-y-2">
            <div className="flex items-center gap-3">
              {/* Artwork */}
              <div className="w-11 h-11 rounded-[12px] overflow-hidden shrink-0 bg-[var(--md-surface-container-highest)] flex items-center justify-center">
                {currentTrack.artworkUrl && !brokenArtwork[currentTrack.id] ? (
                  <img
                    src={currentTrack.artworkUrl}
                    alt={currentTrack.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Music className="w-5 h-5 text-[var(--md-primary)]" />
                )}
              </div>

              {/* Track Info */}
              <div className="min-w-0 flex-1">
                <p className="text-xs sm:text-sm font-bold text-[var(--md-on-surface)] truncate leading-tight">
                  {currentTrack.title}
                </p>
                <p className="text-[11px] text-[var(--md-on-surface-variant)] truncate leading-tight mt-0.5">
                  {currentTrack.artist} · {currentTrack.genre}
                </p>
              </div>

              {/* Playback Transport Controls */}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => playAdjacentTrack(-1)}
                  aria-label="Previous song"
                  className="m3-pressable w-9 h-9 rounded-full hover:bg-[var(--md-surface-container-high)] flex items-center justify-center text-[var(--md-on-surface)]"
                >
                  <SkipBack className="w-4 h-4 fill-current" />
                </button>

                <button
                  type="button"
                  onClick={togglePlayPause}
                  aria-label={isPlaying ? 'Pause song' : 'Play song'}
                  className="m3-pressable w-10 h-10 rounded-full bg-[var(--md-primary)] text-white flex items-center justify-center shadow-sm"
                >
                  {isBuffering ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : isPlaying ? (
                    <Pause className="w-4 h-4 fill-white" />
                  ) : (
                    <Play className="w-4 h-4 fill-white translate-x-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => playAdjacentTrack(1)}
                  aria-label="Next song"
                  className="m3-pressable w-9 h-9 rounded-full hover:bg-[var(--md-surface-container-high)] flex items-center justify-center text-[var(--md-on-surface)]"
                >
                  <SkipForward className="w-4 h-4 fill-current" />
                </button>

                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? 'Unmute music' : 'Mute music'}
                  className="hidden sm:flex m3-pressable w-9 h-9 rounded-full hover:bg-[var(--md-surface-container-high)] items-center justify-center text-[var(--md-on-surface-variant)]"
                >
                  {isMuted ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={dismissPlayer}
                  aria-label="Close music player"
                  className="m3-pressable w-8 h-8 rounded-full hover:bg-[var(--md-surface-container-high)] flex items-center justify-center text-[var(--md-on-surface-variant)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Scrubbable Full-Song Progress Slider */}
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono-tabular text-[var(--md-on-surface-variant)] w-9 text-right shrink-0">
                {formatAudioSeconds(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={duration || 1}
                step={0.5}
                value={Math.min(currentTime, duration || 1)}
                onChange={handleSeek}
                aria-label="Seek song position"
                className="flex-1 h-1.5 accent-[var(--md-primary)] cursor-pointer"
              />
              <span className="text-[10px] font-mono-tabular text-[var(--md-on-surface-variant)] w-9 shrink-0">
                {formatAudioSeconds(duration)}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
