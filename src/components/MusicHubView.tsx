import {
  Disc3,
  Heart,
  Loader2,
  Music,
  Pause,
  Play,
  Radio,
  Shuffle,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { getCurrentProgramForChannel } from '../data/channels';
import type { Channel, MusicTrack } from '../types/tv';
import { ChannelLogoTile } from './ChannelLogoTile';
import { formatMusicDuration } from './MusicVideoPlayer';

const LIKED_SONGS_KEY = 'geotv_liked_music_tracks_v1';

function loadLikedTracks(): MusicTrack[] {
  try {
    const raw = localStorage.getItem(LIKED_SONGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MusicTrack[]) : [];
  } catch {
    return [];
  }
}

function saveLikedTracks(list: MusicTrack[]) {
  try {
    localStorage.setItem(LIKED_SONGS_KEY, JSON.stringify(list.slice(0, 80)));
  } catch {
    // Ignore storage quota errors
  }
}

interface MusicHubViewProps {
  query: string;
  activeMood: string;
  tracks: MusicTrack[];
  loading: boolean;
  error: string | null;
  currentMusicTrack: MusicTrack | null;
  isMusicPlaying: boolean;
  isMusicBuffering: boolean;
  liveMusicChannels: Channel[];
  activeChannelId: string | null;
  brokenArtwork: Record<string, boolean>;
  onMarkArtworkBroken: (id: string) => void;
  onSelectTrack: (track: MusicTrack, queue: MusicTrack[]) => void;
  onSelectChannel: (channel: Channel) => void;
  onRetrySearch: () => void;
  onQuickPickMood: (moodLabel: string) => void;
}

const EqualizerIndicator: React.FC<{ active: boolean; className?: string }> = ({
  active,
  className = 'bg-[var(--md-primary)]',
}) => (
  <span
    aria-hidden="true"
    className="inline-flex items-end justify-center gap-[2px] w-4 h-3.5"
  >
    {[0, 140, 280].map((delay, i) => (
      <span
        key={i}
        className={`w-[2.5px] h-full rounded-full ${className} ${
          active ? 'music-eq-bar' : 'scale-y-[0.35]'
        }`}
        style={active ? { animationDelay: `${delay}ms` } : undefined}
      />
    ))}
  </span>
);

export const MusicHubView: React.FC<MusicHubViewProps> = ({
  query,
  activeMood,
  tracks,
  loading,
  error,
  currentMusicTrack,
  isMusicPlaying,
  isMusicBuffering,
  liveMusicChannels,
  activeChannelId,
  brokenArtwork,
  onMarkArtworkBroken,
  onSelectTrack,
  onSelectChannel,
  onRetrySearch,
  onQuickPickMood,
}) => {
  const [likedTracks, setLikedTracks] = useState<MusicTrack[]>(() =>
    loadLikedTracks()
  );
  const [viewFilter, setViewFilter] = useState<'discover' | 'liked'>('discover');

  useEffect(() => {
    if (query.trim()) {
      setViewFilter('discover');
    }
  }, [query]);

  const likedIds = useMemo(
    () => new Set(likedTracks.map((t) => t.id)),
    [likedTracks]
  );

  const toggleLike = (e: React.MouseEvent, track: MusicTrack) => {
    e.stopPropagation();
    setLikedTracks((prev) => {
      const exists = prev.some((t) => t.id === track.id);
      const next = exists
        ? prev.filter((t) => t.id !== track.id)
        : [track, ...prev];
      saveLikedTracks(next);
      return next;
    });
  };

  const activeList = viewFilter === 'liked' ? likedTracks : tracks;

  const handlePlayAll = () => {
    if (activeList.length === 0) return;
    onSelectTrack(activeList[0], activeList);
  };

  const handleShufflePlay = () => {
    if (activeList.length === 0) return;
    const shuffled = [...activeList];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    onSelectTrack(shuffled[0], shuffled);
  };

  const totalDurationMin = useMemo(() => {
    const ms = activeList.reduce((acc, t) => acc + (t.durationMs || 0), 0);
    return Math.max(1, Math.round(ms / 60000));
  }, [activeList]);

  const isLoadingView = viewFilter === 'discover' && loading;

  const headingLabel =
    viewFilter === 'liked'
      ? 'Saved Tracks'
      : query.trim()
        ? `Tracks for “${query.trim()}”`
        : `${activeMood} Tracks`;

  return (
    <div className="mt-2.5 space-y-4 pb-6">
      {/* Slim Segmented Sub-Navigation + Compact Summary */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)]">
          <button
            type="button"
            onClick={() => setViewFilter('discover')}
            className={`m3-pressable min-h-[34px] px-3 rounded-[9px] text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
              viewFilter === 'discover'
                ? 'bg-[var(--md-surface-container-lowest)] text-[var(--md-on-surface)] shadow-xs'
                : 'text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
            }`}
          >
            {query.trim() ? 'Search Results' : activeMood}
          </button>
          <button
            type="button"
            onClick={() => setViewFilter('liked')}
            className={`m3-pressable min-h-[34px] px-3 rounded-[9px] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              viewFilter === 'liked'
                ? 'bg-[var(--md-surface-container-lowest)] text-[var(--md-on-surface)] shadow-xs'
                : 'text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
            }`}
          >
            <Heart
              className={`w-3.5 h-3.5 ${
                viewFilter === 'liked'
                  ? 'text-[var(--md-primary)] fill-[var(--md-primary)]'
                  : ''
              }`}
            />
            <span>Liked</span>
            {likedTracks.length > 0 && (
              <span className="font-mono-tabular opacity-75">
                {likedTracks.length}
              </span>
            )}
          </button>
        </div>

        {activeList.length > 0 && !isLoadingView && (
          <p className="text-[11px] font-mono-tabular text-[var(--md-on-surface-variant)] whitespace-nowrap">
            {activeList.length} songs · {totalDurationMin} min · 64kbps
          </p>
        )}
      </div>

      {/* Slim Loading Skeleton */}
      {isLoadingView ? (
        <div className="m3-card rounded-[20px] divide-y divide-[var(--md-outline-variant)] overflow-hidden" aria-busy="true" aria-label="Loading music">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={`sk-${idx}`}
              className="flex items-center gap-2.5 px-3 sm:px-4 py-2"
            >
              <div className="w-5 h-3 rounded bg-[var(--md-surface-container-highest)] shrink-0" />
              <div className="w-9 h-9 rounded-[9px] bg-[var(--md-surface-container-highest)] shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3.5 w-3/4 max-w-[280px] rounded bg-[var(--md-surface-container-highest)]" />
                <div className="h-2.5 w-1/2 max-w-[180px] rounded bg-[var(--md-surface-container-highest)]" />
              </div>
              <div className="w-8 h-3 rounded bg-[var(--md-surface-container-highest)] shrink-0" />
            </div>
          ))}
        </div>
      ) : viewFilter === 'discover' && error ? (
        <div className="m3-card rounded-[24px] p-6 text-center space-y-3">
          <p className="text-sm font-bold text-[var(--md-on-surface)]">
            {error}
          </p>
          <button
            type="button"
            onClick={onRetrySearch}
            className="m3-pressable min-h-[42px] px-5 rounded-full bg-[var(--md-primary)] text-white text-xs font-bold whitespace-nowrap"
          >
            Retry Search
          </button>
        </div>
      ) : activeList.length === 0 ? (
        <div className="m3-card rounded-[24px] p-7 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[var(--md-surface-container-high)] flex items-center justify-center mx-auto">
            {viewFilter === 'liked' ? (
              <Heart className="w-5 h-5 text-[var(--md-primary)]" />
            ) : (
              <Music className="w-5 h-5 text-[var(--md-on-surface-variant)]" />
            )}
          </div>
          <div className="space-y-1 max-w-sm mx-auto">
            <p className="font-display text-base font-extrabold text-[var(--md-on-surface)]">
              {viewFilter === 'liked'
                ? 'No liked songs yet'
                : 'No original songs found'}
            </p>
            <p className="text-xs text-[var(--md-on-surface-variant)] leading-relaxed">
              {viewFilter === 'liked'
                ? 'Tap the heart on any song to build your personal quick-play collection.'
                : 'Try another singer, film name, or jump into a curated mix below.'}
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
            {viewFilter === 'liked' ? (
              <button
                type="button"
                onClick={() => setViewFilter('discover')}
                className="m3-pressable min-h-[42px] px-5 rounded-full bg-[var(--md-primary)] text-white text-xs font-bold whitespace-nowrap"
              >
                Browse Trending India
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onQuickPickMood('Trending India')}
                  className="m3-pressable min-h-[42px] px-5 rounded-full bg-[var(--md-primary)] text-white text-xs font-bold whitespace-nowrap"
                >
                  Trending India
                </button>
                <button
                  type="button"
                  onClick={() => onQuickPickMood('Arijit Singh')}
                  className="m3-pressable min-h-[42px] px-5 rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)] text-xs font-bold whitespace-nowrap"
                >
                  Arijit Singh
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        /* Slim Single-Column Full-Width Tracklist with Full Word-Wrapped Song Names */
        <section aria-labelledby="music-tracklist-heading" className="space-y-2.5">
          {/* Compact Single-Row Header + Play/Shuffle Controls */}
          <div className="flex items-center justify-between gap-2.5">
            <h2
              id="music-tracklist-heading"
              className="font-display text-base sm:text-lg font-extrabold text-[var(--md-on-surface)] tracking-tight leading-tight truncate"
            >
              {headingLabel}
            </h2>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handlePlayAll}
                className="m3-pressable min-h-[36px] px-3.5 rounded-full bg-[var(--md-primary)] hover:brightness-110 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs whitespace-nowrap shrink-0"
              >
                <Play className="w-3 h-3 fill-white translate-x-[0.5px]" />
                <span>Play All</span>
              </button>
              <button
                type="button"
                onClick={handleShufflePlay}
                className="m3-pressable min-h-[36px] px-3 rounded-full bg-[var(--md-surface-container)] hover:bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)] border border-[var(--md-outline-variant)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Shuffle className="w-3 h-3" />
                <span>Shuffle</span>
              </button>
            </div>
          </div>

          {/* Slim Single-Line-Per-Track List */}
          <div className="m3-card rounded-[20px] overflow-hidden divide-y divide-[var(--md-outline-variant)]">
            {activeList.map((track, idx) => {
              const rank = idx + 1;
              const isTopThree = viewFilter === 'discover' && !query.trim() && rank <= 3;
              const isSelected = currentMusicTrack?.id === track.id;
              const isThisPlaying = isSelected && isMusicPlaying;
              const isLiked = likedIds.has(track.id);

              return (
                <div
                  key={track.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectTrack(track, activeList)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectTrack(track, activeList);
                    }
                  }}
                  className={`group flex items-center gap-2.5 sm:gap-3 px-3 sm:px-4 py-1.5 sm:py-2 min-h-[52px] cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[var(--md-primary)] ${
                    isSelected
                      ? 'bg-[var(--md-primary-container)]/55'
                      : 'hover:bg-[var(--md-surface-container-high)]/75'
                  }`}
                >
                  {/* Slim Chart Rank Number / Live Equalizer */}
                  <div className="w-5 sm:w-6 shrink-0 flex items-center justify-center">
                    {isSelected && isMusicBuffering ? (
                      <Loader2 className="w-3.5 h-3.5 text-[var(--md-primary)] animate-spin" />
                    ) : isSelected ? (
                      <EqualizerIndicator active={isThisPlaying} />
                    ) : (
                      <span
                        className={`font-mono-tabular font-bold leading-none ${
                          isTopThree
                            ? 'text-xs text-[var(--md-primary)]'
                            : 'text-[11px] text-[var(--md-on-surface-variant)]'
                        }`}
                      >
                        {String(rank).padStart(2, '0')}
                      </span>
                    )}
                  </div>

                  {/* Slim 1:1 Square Artwork */}
                  <div className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-[9px] overflow-hidden shrink-0 bg-[var(--md-surface-container-highest)] ring-1 ring-[var(--md-outline-variant)]">
                    {track.artworkUrl && !brokenArtwork[track.id] ? (
                      <img
                        src={track.artworkUrl}
                        alt={track.title}
                        loading={rank <= 8 ? 'eager' : 'lazy'}
                        referrerPolicy="no-referrer"
                        onError={() => onMarkArtworkBroken(track.id)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Disc3 className="w-4 h-4 text-[var(--md-on-surface-variant)]" />
                      </div>
                    )}
                    <div
                      className={`absolute inset-0 bg-black/45 flex items-center justify-center transition-opacity duration-150 ${
                        isSelected
                          ? 'opacity-100'
                          : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      {isThisPlaying ? (
                        <Pause className="w-3.5 h-3.5 text-white fill-white" />
                      ) : (
                        <Play className="w-3.5 h-3.5 text-white fill-white translate-x-[0.5px]" />
                      )}
                    </div>
                  </div>

                  {/* Full Song Name (Natural Word-Wrap) + Slim 1-Line Artist Subtitle */}
                  <div className="min-w-0 flex-1 py-0.5">
                    <p
                      className={`text-[13.5px] sm:text-sm font-bold leading-snug whitespace-normal break-words ${
                        isSelected
                          ? 'text-[var(--md-primary)]'
                          : 'text-[var(--md-on-surface)]'
                      }`}
                      style={{ textWrap: 'pretty' }}
                    >
                      {track.title}
                    </p>
                    <p className="text-[11px] text-[var(--md-on-surface-variant)] leading-tight truncate mt-0.5">
                      <span>{track.artist}</span>
                      {track.album && track.album !== track.title && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span>{track.album}</span>
                        </>
                      )}
                      {track.releaseYear ? (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono-tabular">
                            {track.releaseYear}
                          </span>
                        </>
                      ) : null}
                    </p>
                  </div>

                  {/* Slim Right Actions: Heart + Tabular Duration */}
                  <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => toggleLike(e, track)}
                      aria-label={
                        isLiked
                          ? `Remove ${track.title} from liked songs`
                          : `Like ${track.title}`
                      }
                      className="m3-pressable w-9 h-9 rounded-full hover:bg-[var(--md-surface-container-highest)] flex items-center justify-center text-[var(--md-on-surface-variant)] transition-colors"
                    >
                      <Heart
                        className={`w-3.5 h-3.5 transition-colors ${
                          isLiked
                            ? 'text-[var(--md-primary)] fill-[var(--md-primary)]'
                            : 'hover:text-[var(--md-on-surface)]'
                        }`}
                      />
                    </button>

                    {track.durationMs > 0 && (
                      <span className="text-[11px] font-mono-tabular text-[var(--md-on-surface-variant)] w-9 text-right">
                        {formatMusicDuration(track.durationMs / 1000)}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Live Indian Music TV Channels Showcase */}
      {liveMusicChannels.length > 0 && (
        <section
          aria-labelledby="live-music-tv-heading"
          className="space-y-3 pt-1"
        >
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Radio className="w-4 h-4 text-[var(--md-primary)] shrink-0" />
              <h3
                id="live-music-tv-heading"
                className="font-display text-base sm:text-lg font-extrabold text-[var(--md-on-surface)] tracking-tight truncate"
              >
                Live Music TV Broadcasts
              </h3>
            </div>
            <span className="text-xs font-mono-tabular text-[var(--md-on-surface-variant)] whitespace-nowrap shrink-0">
              {liveMusicChannels.length} channels
            </span>
          </div>

          <div className="flex items-start gap-3.5 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0">
            {liveMusicChannels.map((ch) => {
              const liveSlot = getCurrentProgramForChannel(ch);
              return (
                <div
                  key={`music-ch-${ch.id}`}
                  className="flex flex-col items-center w-[92px] sm:w-[104px] shrink-0"
                >
                  <ChannelLogoTile
                    channel={ch}
                    isActive={activeChannelId === ch.id}
                    onClick={() => onSelectChannel(ch)}
                  />
                  {liveSlot?.title && (
                    <p className="text-[10px] text-[var(--md-on-surface-variant)] text-center truncate w-full mt-0.5 px-1">
                      {liveSlot.title}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
