import {
  Baby,
  Briefcase,
  ChevronRight,
  Clock,
  Coffee,
  Compass,
  Disc3,
  Film,
  History,
  Loader2,
  Mic,
  MicOff,
  Music,
  Newspaper,
  Pause,
  Play,
  Radio,
  Search,
  Sparkles,
  Trash2,
  Trophy,
  Tv,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ALL_GENRES,
  ALL_LANGUAGES,
  TRENDING_ITEMS,
  formatMinutes24h,
  getCurrentMinutesOfDay,
  getCurrentProgramForChannel,
} from '../data/channels';
import type {
  Channel,
  Genre,
  Language,
  MusicTrack,
  TrendingItem,
  WatchHistoryEntry,
} from '../types/tv';
import { useAiSearchSuggestions } from '../hooks/useAiSearchSuggestions';
import {
  VOICE_LANG_OPTIONS,
  type VoiceSearchLang,
  useVoiceSearch,
} from '../hooks/useVoiceSearch';
import { formatRelativeTime } from '../utils/offlineCache';
import { AiSearchSuggestions } from './AiSearchSuggestions';
import { ChannelLogoTile } from './ChannelLogoTile';
import { MusicHubView } from './MusicHubView';
import { formatMusicDuration } from './MusicVideoPlayer';

type HubMode = 'all' | 'free' | 'music';

interface SearchScreenProps {
  channels: Channel[];
  epgVersion: number;
  activeChannelId: string | null;
  watchHistory: WatchHistoryEntry[];
  searchHistory: string[];
  currentMusicTrack: MusicTrack | null;
  isMusicPlaying: boolean;
  isMusicBuffering: boolean;
  isMusicPlayerExpanded?: boolean;
  onSaveSearchQuery: (q: string) => void;
  onRemoveSearchQuery: (q: string) => void;
  onClearSearchHistory: () => void;
  onClearWatchHistory: () => void;
  onSelectChannel: (channel: Channel) => void;
  onSelectTrending: (item: TrendingItem, channel: Channel) => void;
  onSelectMusicTrack: (track: MusicTrack, queue: MusicTrack[]) => void;
  onStopMusic?: () => void;
}

const MAX_SEARCH_CHANNELS = 48;
const FREE_PAGE_SIZE = 24;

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

const GENRE_ICONS: Record<Genre, React.FC<{ className?: string }>> = {
  Entertainment: Tv,
  News: Newspaper,
  Movies: Film,
  Sports: Trophy,
  Music: Music,
  Kids: Baby,
  Devotional: Sparkles,
  Business: Briefcase,
  Infotainment: Compass,
  Lifestyle: Coffee,
};

export const SearchScreen: React.FC<SearchScreenProps> = ({
  channels,
  epgVersion,
  activeChannelId,
  watchHistory,
  searchHistory,
  currentMusicTrack,
  isMusicPlaying,
  isMusicBuffering,
  onSaveSearchQuery,
  onRemoveSearchQuery,
  onClearSearchHistory,
  onClearWatchHistory,
  onSelectChannel,
  onSelectTrending,
  onSelectMusicTrack,
  onStopMusic,
  isMusicPlayerExpanded = false,
}) => {
  const [hubMode, setHubMode] = useState<HubMode>('all');
  const [query, setQuery] = useState('');
  const [selectedLang, setSelectedLang] = useState<'All' | Language>('All');
  const [selectedGenre, setSelectedGenre] = useState<'All' | Genre>('All');
  const [directOnly, setDirectOnly] = useState(false);
  const [freeVisibleCount, setFreeVisibleCount] = useState(FREE_PAGE_SIZE);

  // Unified Original Full-Length Music Search State (playback persisted globally in App.tsx)
  const [activeMood, setActiveMood] = useState<string>(MUSIC_MOODS[0].label);
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [musicLoading, setMusicLoading] = useState(true);
  const [musicError, setMusicError] = useState<string | null>(null);
  const [brokenArtwork, setBrokenArtwork] = useState<Record<string, boolean>>(
    {}
  );
  const [voiceLang, setVoiceLang] = useState<VoiceSearchLang>('en-IN');

  const musicAbortRef = useRef<AbortController | null>(null);

  const handleVoiceFinalResult = useCallback(
    (spokenText: string) => {
      setQuery(spokenText);
      if (spokenText.length >= 2) {
        onSaveSearchQuery(spokenText);
      }
    },
    [onSaveSearchQuery]
  );

  const {
    isSupported: isVoiceSupported,
    isListening: isVoiceListening,
    interimTranscript: voiceInterimTranscript,
    error: voiceError,
    startListening: startVoiceSearch,
    toggleListening: toggleVoiceSearch,
    stopListening: stopVoiceSearch,
    clearError: clearVoiceError,
  } = useVoiceSearch({
    lang: voiceLang,
    onInterimResult: (partial) => setQuery(partial),
    onFinalResult: handleVoiceFinalResult,
  });

  void epgVersion;

  useEffect(() => {
    setFreeVisibleCount(FREE_PAGE_SIZE);
  }, [hubMode, query, selectedLang, selectedGenre, directOnly]);

  // Fetch full-length original studio songs from /api/music-search
  const fetchMusicTracks = useCallback(async (searchTerm: string, limit = 25) => {
    musicAbortRef.current?.abort();
    const controller = new AbortController();
    musicAbortRef.current = controller;

    setMusicLoading(true);
    setMusicError(null);
    try {
      const res = await fetch(
        `/api/music-search?q=${encodeURIComponent(searchTerm)}&limit=${limit}`,
        { signal: controller.signal }
      );
      const data = (await res.json()) as {
        tracks?: MusicTrack[];
        error?: string;
      };
      if (controller.signal.aborted) return;
      if (!res.ok) {
        setMusicError(data.error || 'Could not load music right now.');
        setTracks([]);
      } else {
        setTracks(data.tracks || []);
      }
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') return;
      setMusicError('Unable to reach the music service. Check your connection.');
      setTracks([]);
    } finally {
      if (!controller.signal.aborted) {
        setMusicLoading(false);
      }
    }
  }, []);

  // Keep music tracks synced with active search query or selected mood
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      const moodObj =
        MUSIC_MOODS.find((m) => m.label === activeMood) || MUSIC_MOODS[0];
      fetchMusicTracks(moodObj.query, 24);
      return;
    }
    const timer = window.setTimeout(() => {
      fetchMusicTracks(trimmed, 24);
    }, 340);
    return () => window.clearTimeout(timer);
  }, [query, activeMood, fetchMusicTracks]);

  // Abort pending search request only on unmount (never stop playing song across tabs!)
  useEffect(() => {
    return () => {
      musicAbortRef.current?.abort();
    };
  }, []);

  const {
    suggestions: aiSuggestions,
    loading: aiSuggestLoading,
    error: aiSuggestError,
    triggerNow: triggerAiSuggest,
  } = useAiSearchSuggestions({
    query,
    scope:
      hubMode === 'free'
        ? 'free'
        : hubMode === 'music'
          ? 'music'
          : 'discover',
    channels,
  });

  // Free TV channels (merged from Free tab)
  const allFreeChannels = useMemo(
    () => channels.filter((c) => c.tier === 'free'),
    [channels]
  );

  const filteredFreeChannels = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allFreeChannels.filter((c) => {
      if (selectedGenre !== 'All' && c.genre !== selectedGenre) return false;
      if (selectedLang !== 'All' && c.language !== selectedLang) return false;
      if (directOnly && !c.hasDirectStream) return false;
      if (
        q &&
        !c.name.toLowerCase().includes(q) &&
        !c.shortName.toLowerCase().includes(q) &&
        !c.language.toLowerCase().includes(q) &&
        !c.genre.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [allFreeChannels, selectedGenre, selectedLang, directOnly, query]);

  // Live Indian Music TV channels (direct feeds)
  const liveMusicChannels = useMemo(() => {
    return channels
      .filter((c) => c.genre === 'Music' && c.hasDirectStream && c.defaultStreamUrl)
      .slice(0, 14);
  }, [channels]);

  // Genre counts for discovery browse cards
  const genreCounts = useMemo(() => {
    const map = new Map<Genre, number>();
    for (const g of ALL_GENRES) map.set(g, 0);
    for (let i = 0; i < channels.length; i++) {
      const g = channels[i].genre;
      map.set(g, (map.get(g) || 0) + 1);
    }
    return ALL_GENRES.map((genre) => ({
      genre,
      icon: GENRE_ICONS[genre],
      count: map.get(genre) || 0,
    }));
  }, [channels]);

  const featuredDiscoveryChannels = useMemo(() => {
    const sananda = channels.find((c) => c.id === 'ch-sanandanews');
    const top = channels.filter((c) => c.id !== 'ch-sanandanews').slice(0, 14);
    return sananda ? [sananda, ...top] : top;
  }, [channels]);

  const hasChannelFilters =
    query.trim().length > 0 ||
    selectedLang !== 'All' ||
    selectedGenre !== 'All' ||
    directOnly;

  const { matchedChannels, totalMatchedChannels, matchedShows } = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!hasChannelFilters) {
      return {
        matchedChannels: [],
        totalMatchedChannels: 0,
        matchedShows: [],
      };
    }

    const exactOrPrefix: Channel[] = [];
    const contains: Channel[] = [];

    for (let i = 0; i < channels.length; i++) {
      const c = channels[i];
      if (selectedLang !== 'All' && c.language !== selectedLang) continue;
      if (selectedGenre !== 'All' && c.genre !== selectedGenre) continue;
      if (directOnly && !c.hasDirectStream) continue;
      if (q) {
        const lowerName = c.name.toLowerCase();
        const lowerShort = c.shortName.toLowerCase();
        if (lowerName.startsWith(q) || lowerShort.startsWith(q)) {
          exactOrPrefix.push(c);
        } else if (
          lowerName.includes(q) ||
          lowerShort.includes(q) ||
          c.language.toLowerCase().includes(q) ||
          c.genre.toLowerCase().includes(q) ||
          c.tagline.toLowerCase().includes(q) ||
          getCurrentProgramForChannel(c).title.toLowerCase().includes(q)
        ) {
          contains.push(c);
        }
      } else {
        exactOrPrefix.push(c);
      }
    }

    const merged = [...exactOrPrefix, ...contains];

    const shows = q
      ? TRENDING_ITEMS.filter((item) => {
          const ch = channels.find((c) => c.id === item.channelId);
          return (
            item.title.toLowerCase().includes(q) ||
            item.category.toLowerCase().includes(q) ||
            ch?.name.toLowerCase().includes(q)
          );
        })
      : [];

    return {
      matchedChannels: merged.slice(0, MAX_SEARCH_CHANNELS),
      totalMatchedChannels: merged.length,
      matchedShows: shows,
    };
  }, [
    query,
    channels,
    selectedLang,
    selectedGenre,
    directOnly,
    hasChannelFilters,
  ]);

  const handleChannelPick = (ch: Channel) => {
    onStopMusic?.();
    if (query.trim().length >= 2) {
      onSaveSearchQuery(query.trim());
    }
    onSelectChannel(ch);
  };

  const handleTrendingPick = (item: TrendingItem, ch: Channel) => {
    onStopMusic?.();
    if (query.trim().length >= 2) {
      onSaveSearchQuery(query.trim());
    }
    onSelectTrending(item, ch);
  };

  const handleSongPick = (track: MusicTrack, customQueue?: MusicTrack[]) => {
    if (query.trim().length >= 2) {
      onSaveSearchQuery(query.trim());
    }
    onSelectMusicTrack(track, customQueue && customQueue.length > 0 ? customQueue : tracks);
    if (window.scrollY > 140) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const nowMinutes = getCurrentMinutesOfDay();
  const freeSpotlight = filteredFreeChannels[0] || allFreeChannels[0];
  const freeSpotlightShow = freeSpotlight
    ? getCurrentProgramForChannel(freeSpotlight)
    : null;
  const freeQuickPicks = useMemo(() => {
    if (filteredFreeChannels.length <= 1) return [];
    return filteredFreeChannels.slice(1, 5).map((ch) => ({
      channel: ch,
      slot: getCurrentProgramForChannel(ch),
    }));
  }, [filteredFreeChannels, epgVersion]);

  const freeGridChannels = useMemo(() => {
    const startIdx = !hasChannelFilters ? 5 : 0;
    return filteredFreeChannels.slice(startIdx, startIdx + freeVisibleCount);
  }, [filteredFreeChannels, freeVisibleCount, hasChannelFilters]);

  const freeRemainingCount = Math.max(
    0,
    filteredFreeChannels.length -
      ((!hasChannelFilters ? 5 : 0) + freeGridChannels.length)
  );

  // Reusable Compact Song Card Renderer (used in unified 'All' search previews)
  const renderSongCard = (track: MusicTrack) => {
    const isSelected = currentMusicTrack?.id === track.id;
    const isThisPlaying = isSelected && isMusicPlaying;
    return (
      <button
        key={track.id}
        type="button"
        onClick={() => handleSongPick(track)}
        className={`m3-pressable w-full flex items-center gap-2.5 px-3 py-1.5 rounded-[16px] border text-left transition-colors min-h-[52px] ${
          isSelected
            ? 'bg-[var(--md-primary-container)]/65 border-[var(--md-primary)]'
            : 'm3-card hover:bg-[var(--md-surface-container-high)]'
        }`}
      >
        {/* Slim 1:1 Square Album Cover */}
        <div className="relative w-9 h-9 rounded-[9px] overflow-hidden shrink-0 bg-[var(--md-surface-container-highest)] ring-1 ring-[var(--md-outline-variant)] flex items-center justify-center">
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
            <Disc3 className="w-4 h-4 text-[var(--md-on-surface-variant)]" />
          )}
          {isSelected && (
            <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
              {isMusicBuffering ? (
                <Loader2 className="w-3.5 h-3.5 text-white animate-spin" />
              ) : isThisPlaying ? (
                <Pause className="w-3.5 h-3.5 text-white fill-white" />
              ) : (
                <Play className="w-3.5 h-3.5 text-white fill-white translate-x-[0.5px]" />
              )}
            </div>
          )}
        </div>

        {/* Unboxed Track Metadata with Full-Width Word-Wrap Song Title */}
        <div className="min-w-0 flex-1 py-0.5">
          <p
            className={`text-[13.5px] font-bold leading-snug whitespace-normal break-words ${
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
            {track.releaseYear ? ` · ${track.releaseYear}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {track.durationMs > 0 && (
            <span className="text-[11px] font-mono-tabular text-[var(--md-on-surface-variant)]">
              {formatMusicDuration(track.durationMs / 1000)}
            </span>
          )}
          <span
            className={`w-8 h-8 rounded-full flex items-center justify-center ${
              isSelected
                ? 'bg-[var(--md-primary)] text-white'
                : 'bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)]'
            }`}
          >
            {isThisPlaying ? (
              <Pause className="w-3.5 h-3.5 fill-current" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current translate-x-[1px]" />
            )}
          </span>
        </div>
      </button>
    );
  };

  return (
    <div className="min-h-screen pb-36 max-w-7xl mx-auto bg-[var(--md-surface)] app-shell-bg text-[var(--md-on-surface)]">
      <div className="px-4 sm:px-8 pt-4 sm:pt-6">
        {/* Compact Header */}
        <div className="mb-3 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-3xl font-extrabold text-[var(--md-on-surface)] tracking-tight truncate">
              Discover, Free TV &amp; Music
            </h1>
            <p className="text-xs text-[var(--md-on-surface-variant)] mt-0.5 font-mono-tabular truncate">
              {channels.length.toLocaleString()} channels ·{' '}
              {allFreeChannels.length.toLocaleString()} free TV · 64kbps
              original songs
            </p>
          </div>
        </div>

        {/* Sticky Unified Search + 3-Way Switcher (All / Free TV / Music) */}
        <div
          className={`${
            isMusicPlayerExpanded ? '' : 'sticky top-0 z-20'
          } -mx-4 px-4 sm:-mx-8 sm:px-8 py-2.5 bg-[var(--md-surface)]/95 glass-toolbar backdrop-blur-md border-b border-[var(--md-outline-variant)] space-y-2`}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (query.trim().length >= 2) {
                onSaveSearchQuery(query.trim());
                fetchMusicTracks(query.trim(), 24);
              }
            }}
            className="relative flex items-center"
          >
            <Search className="w-4 h-4 text-[var(--md-primary)] absolute left-3.5 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isVoiceListening
                  ? 'Listening... speak a channel or show name'
                  : hubMode === 'music'
                    ? 'Search original full songs, artists, movies (e.g. Arijit Singh, Kesariya)...'
                    : hubMode === 'free'
                      ? `Search ${allFreeChannels.length.toLocaleString()} free Indian channels...`
                      : 'Search channels, programs, free TV & full songs...'
              }
              className={`w-full h-11 pl-10 rounded-full bg-[var(--md-surface-container-high)] border text-sm text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)]/75 focus:outline-none transition-colors ${
                query ? 'pr-32 sm:pr-36' : 'pr-24 sm:pr-28'
              } ${
                isVoiceListening
                  ? 'border-[var(--md-primary)] ring-2 ring-[var(--md-primary)]/25'
                  : 'border-[var(--md-outline-variant)] focus:border-[var(--md-primary)]'
              }`}
            />
            <div className="absolute right-1.5 flex items-center gap-1">
              <button
                type="button"
                onClick={toggleVoiceSearch}
                aria-label={
                  isVoiceListening ? 'Stop voice search' : 'Search by voice'
                }
                aria-pressed={isVoiceListening}
                title={
                  !isVoiceSupported
                    ? 'Voice search unavailable in this browser'
                    : isVoiceListening
                      ? 'Stop voice search'
                      : 'Search channels or programs by voice'
                }
                className={`m3-pressable w-8 h-8 rounded-full flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--md-primary)] ${
                  isVoiceListening
                    ? 'bg-[var(--md-primary)] text-white shadow-[0_0_0_4px_rgba(217,0,38,0.22)]'
                    : isVoiceSupported
                      ? 'bg-[var(--md-surface-container-highest)] text-[var(--md-on-surface)] hover:bg-[var(--md-primary-container)] hover:text-[var(--md-on-primary-container)]'
                      : 'bg-[var(--md-surface-container-highest)] text-[var(--md-on-surface-variant)] opacity-60'
                }`}
              >
                {isVoiceListening ? (
                  <MicOff className="w-3.5 h-3.5" />
                ) : (
                  <Mic className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => triggerAiSuggest()}
                aria-label="Get AI search word suggestions"
                title="AI Search Suggestions"
                className="m3-pressable h-8 px-2.5 rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] text-[11px] font-bold inline-flex items-center gap-1 hover:brightness-105"
              >
                <Sparkles className="w-3 h-3" />
                <span className="hidden sm:inline">AI</span>
              </button>
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    if (isVoiceListening) stopVoiceSearch();
                    setQuery('');
                  }}
                  aria-label="Clear search query"
                  className="m3-pressable w-8 h-8 rounded-full bg-[var(--md-surface-container-highest)] flex items-center justify-center text-[var(--md-on-surface)]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </form>

          {/* Live Voice Recognition Listening Feedback & Language Selector */}
          {isVoiceListening && (
            <div
              role="status"
              aria-live="polite"
              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-[18px] bg-[var(--md-primary-container)]/70 border border-[var(--md-primary)]/40 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <Mic className="w-3.5 h-3.5 text-[var(--md-primary)] shrink-0" />
                <span className="font-semibold text-[var(--md-on-primary-container)] truncate">
                  {voiceInterimTranscript
                    ? `Heard: "${voiceInterimTranscript}"`
                    : 'Listening — say a channel or program (e.g. Sun Bangla, Colors Bangla, Doraemon)'}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {VOICE_LANG_OPTIONS.map((opt) => (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => {
                      setVoiceLang(opt.code);
                      startVoiceSearch(opt.code);
                    }}
                    title={opt.label}
                    className={`h-6 px-2 rounded-full text-[10px] font-bold transition-colors ${
                      voiceLang === opt.code
                        ? 'bg-[var(--md-primary)] text-white'
                        : 'bg-[var(--md-surface-container)] text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-high)]'
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={stopVoiceSearch}
                  className="h-6 px-2.5 rounded-full bg-[var(--md-surface-container-highest)] text-[var(--md-on-surface)] text-[10px] font-bold ml-0.5"
                >
                  Stop
                </button>
              </div>
            </div>
          )}

          {/* Voice Recognition Error / Permission Notice */}
          {voiceError && !isVoiceListening && (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-[16px] bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300"
            >
              <span className="min-w-0 truncate">{voiceError}</span>
              <button
                type="button"
                onClick={clearVoiceError}
                aria-label="Dismiss voice search message"
                className="w-6 h-6 rounded-full hover:bg-rose-500/15 flex items-center justify-center shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* AI Suggested Words & Channels Strip */}
          <AiSearchSuggestions
            suggestions={aiSuggestions}
            loading={aiSuggestLoading}
            error={aiSuggestError}
            onPickSuggestion={(word) => {
              setQuery(word);
              onSaveSearchQuery(word);
            }}
          />

          {/* Unified Hub Switcher: All | Free TV | Music */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-full bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)]">
            <button
              type="button"
              onClick={() => setHubMode('all')}
              className={`m3-pressable h-8 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                hubMode === 'all'
                  ? 'bg-[var(--md-primary)] text-white shadow-sm'
                  : 'text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
              }`}
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span>All</span>
            </button>

            <button
              type="button"
              onClick={() => setHubMode('free')}
              className={`m3-pressable h-8 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                hubMode === 'free'
                  ? 'bg-[var(--md-primary)] text-white shadow-sm'
                  : 'text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Free TV</span>
            </button>

            <button
              type="button"
              onClick={() => setHubMode('music')}
              className={`m3-pressable h-8 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                hubMode === 'music'
                  ? 'bg-[var(--md-primary)] text-white shadow-sm'
                  : 'text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
              }`}
            >
              <Music className="w-3.5 h-3.5 shrink-0" />
              <span>Music</span>
            </button>
          </div>

          {/* Context-Aware Filter Strip */}
          {hubMode === 'music' ? (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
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
                    className={`m3-pressable min-h-[36px] px-3.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-[var(--md-primary)] text-white shadow-xs'
                        : 'bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)] text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                    }`}
                  >
                    {mood.label}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => setDirectOnly((d) => !d)}
                className={`m3-pressable h-8 px-3 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  directOnly
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)] text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                }`}
              >
                <Radio className="w-3 h-3" />
                <span>Direct Feeds</span>
              </button>

              {(['All', ...ALL_LANGUAGES] as const).map((lang) => {
                const active = selectedLang === lang;
                return (
                  <button
                    key={`l-${lang}`}
                    type="button"
                    onClick={() => setSelectedLang(lang)}
                    className={`m3-pressable h-8 px-3 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] font-bold'
                        : 'bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)] text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                    }`}
                  >
                    {lang === 'All' ? 'All Languages' : lang}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* ==================== MODE 1: UNIFIED ALL (SEARCH + FREE + MUSIC) ==================== */}
        {hubMode === 'all' && !hasChannelFilters && (
          <div className="mt-5 space-y-7">
            {/* 1. Recent Searches */}
            {searchHistory.length > 0 && (
              <section aria-labelledby="search-recent-queries">
                <div className="flex items-center justify-between mb-2.5">
                  <h2
                    id="search-recent-queries"
                    className="font-display text-sm sm:text-base font-extrabold text-[var(--md-on-surface)] flex items-center gap-2"
                  >
                    <Clock className="w-4 h-4 text-[var(--md-primary)]" />
                    <span>Recent Searches</span>
                  </h2>
                  <button
                    type="button"
                    onClick={onClearSearchHistory}
                    className="text-xs font-bold text-[var(--md-on-surface-variant)] hover:text-[var(--md-primary)]"
                  >
                    Clear
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {searchHistory.map((term) => (
                    <div
                      key={term}
                      className="inline-flex items-center rounded-full bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setQuery(term)}
                        className="h-8 pl-3 pr-2 text-xs font-semibold text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-high)]"
                      >
                        {term}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveSearchQuery(term)}
                        aria-label={`Remove ${term}`}
                        className="h-8 w-7 flex items-center justify-center text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 2. Trending Full-Length Original Songs (Plays in 16:9 Video Player) */}
            <section aria-labelledby="hub-trending-songs" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Music className="w-4 h-4 text-[var(--md-primary)] shrink-0" />
                  <h2
                    id="hub-trending-songs"
                    className="font-display text-base sm:text-lg font-extrabold text-[var(--md-on-surface)]"
                  >
                    Original Full Songs
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setHubMode('music')}
                  className="text-xs font-bold text-[var(--md-primary)] inline-flex items-center gap-0.5 hover:underline"
                >
                  <span>All Music</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {musicLoading && tracks.length === 0 ? (
                <div className="m3-card rounded-[24px] p-6 flex items-center justify-center gap-2 text-xs text-[var(--md-on-surface-variant)]">
                  <Loader2 className="w-4 h-4 text-[var(--md-primary)] animate-spin" />
                  <span>Loading full original songs...</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2">
                  {tracks.slice(0, 6).map(renderSongCard)}
                </div>
              )}
            </section>

            {/* 3. Free Live TV Spotlight Strip */}
            {allFreeChannels.length > 0 && (
              <section aria-labelledby="hub-free-tv" className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[var(--md-primary)] shrink-0" />
                    <h2
                      id="hub-free-tv"
                      className="font-display text-base sm:text-lg font-extrabold text-[var(--md-on-surface)]"
                    >
                      Free Live TV
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHubMode('free')}
                    className="text-xs font-bold text-[var(--md-primary)] inline-flex items-center gap-0.5 hover:underline"
                  >
                    <span>All {allFreeChannels.length.toLocaleString()} Free</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-start gap-3.5 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0">
                  {allFreeChannels.slice(0, 14).map((ch) => (
                    <ChannelLogoTile
                      key={`hub-free-${ch.id}`}
                      channel={ch}
                      isActive={activeChannelId === ch.id}
                      onClick={() => handleChannelPick(ch)}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* 4. Continue Watching */}
            {watchHistory.length > 0 && (
              <section aria-labelledby="search-watch-history">
                <div className="flex items-center justify-between mb-3">
                  <h2
                    id="search-watch-history"
                    className="font-display text-base sm:text-lg font-extrabold text-[var(--md-on-surface)] flex items-center gap-2"
                  >
                    <History className="w-4 h-4 text-[var(--md-primary)]" />
                    <span>Continue Watching</span>
                  </h2>
                  <button
                    type="button"
                    onClick={onClearWatchHistory}
                    className="text-xs font-bold text-[var(--md-on-surface-variant)] hover:text-[var(--md-primary)] inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {watchHistory.slice(0, 6).map((entry) => {
                    const ch = channels.find((c) => c.id === entry.channelId);
                    if (!ch) return null;
                    const active = activeChannelId === ch.id;
                    return (
                      <button
                        key={`hist-${entry.id}`}
                        type="button"
                        onClick={() => handleChannelPick(ch)}
                        className={`m3-pressable flex items-center gap-3 p-3 rounded-[22px] border text-left ${
                          active
                            ? 'bg-[var(--md-primary-container)]/60 border-[var(--md-primary)]'
                            : 'm3-card hover:bg-[var(--md-surface-container-high)]'
                        }`}
                      >
                        <ChannelLogoTile
                          channel={ch}
                          size="sm"
                          showName={false}
                          isActive={active}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-[var(--md-on-surface)] truncate">
                            {entry.channelName}
                          </p>
                          <p className="text-xs text-[var(--md-on-surface)]/80 truncate mt-0.5">
                            {entry.programTitle}
                          </p>
                          <p className="text-[11px] text-[var(--md-on-surface-variant)] truncate mt-0.5 font-mono-tabular">
                            {entry.language} · {formatRelativeTime(entry.watchedAt)}
                          </p>
                        </div>
                        <span className="w-9 h-9 rounded-[13px] bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center shrink-0">
                          <Play className="w-3.5 h-3.5 fill-current translate-x-[1px]" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 5. Browse by Category Grid */}
            <section aria-labelledby="search-browse-cats">
              <h2
                id="search-browse-cats"
                className="font-display text-base sm:text-lg font-extrabold text-[var(--md-on-surface)] mb-3"
              >
                Browse by Category
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                {genreCounts.map(({ genre, icon: Icon, count }) => (
                  <button
                    key={`cat-card-${genre}`}
                    type="button"
                    onClick={() => setSelectedGenre(genre)}
                    className="m3-pressable m3-card hover:bg-[var(--md-surface-container-high)] p-3 rounded-[20px] text-left flex items-center gap-2.5 transition-colors"
                  >
                    <span className="w-9 h-9 rounded-[12px] bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-[var(--md-on-surface)] truncate">
                        {genre}
                      </p>
                      <p className="text-[11px] font-mono-tabular text-[var(--md-on-surface-variant)]">
                        {count} channels
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* 6. Popular Indian Channels */}
            <section aria-labelledby="search-popular">
              <h2
                id="search-popular"
                className="font-display text-base sm:text-lg font-extrabold text-[var(--md-on-surface)] mb-3"
              >
                Popular Indian Channels
              </h2>
              <div className="flex items-start gap-3.5 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0">
                {featuredDiscoveryChannels.map((ch) => (
                  <ChannelLogoTile
                    key={`pop-${ch.id}`}
                    channel={ch}
                    isActive={activeChannelId === ch.id}
                    onClick={() => handleChannelPick(ch)}
                  />
                ))}
              </div>
            </section>
          </div>
        )}

        {/* ==================== MODE 1B: UNIFIED SEARCH RESULTS (SONGS + SHOWS + CHANNELS) ==================== */}
        {hubMode === 'all' && hasChannelFilters && (
          <div className="mt-5 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--md-on-surface-variant)]">
              <span className="font-mono-tabular font-semibold">
                {totalMatchedChannels.toLocaleString()} channels
                {query.trim() && tracks.length > 0
                  ? ` · ${tracks.length} full songs`
                  : ''}
                {selectedGenre !== 'All' ? ` · ${selectedGenre}` : ''}
                {selectedLang !== 'All' ? ` · ${selectedLang}` : ''}
              </span>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSelectedLang('All');
                  setSelectedGenre('All');
                  setDirectOnly(false);
                }}
                className="text-xs font-bold text-[var(--md-primary)] hover:underline"
              >
                Reset Filters
              </button>
            </div>

            {/* Matching Full Original Songs (plays in 16:9 Video Player) */}
            {query.trim().length > 0 && (musicLoading || tracks.length > 0) && (
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-extrabold text-[var(--md-on-surface)] flex items-center gap-2">
                    <Music className="w-4 h-4 text-[var(--md-primary)]" />
                    <span>Original Full Songs</span>
                  </h2>
                  {tracks.length > 4 && (
                    <button
                      type="button"
                      onClick={() => setHubMode('music')}
                      className="text-xs font-bold text-[var(--md-primary)] hover:underline"
                    >
                      See all {tracks.length}
                    </button>
                  )}
                </div>
                {musicLoading ? (
                  <div className="m3-card rounded-[22px] p-5 flex items-center justify-center gap-2 text-xs text-[var(--md-on-surface-variant)]">
                    <Loader2 className="w-4 h-4 text-[var(--md-primary)] animate-spin" />
                    <span>Finding full original songs...</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {tracks.slice(0, 6).map(renderSongCard)}
                  </div>
                )}
              </section>
            )}

            {/* Matching Live Shows */}
            {matchedShows.length > 0 && (
              <section className="space-y-3">
                <h2 className="font-display text-base font-extrabold text-[var(--md-on-surface)]">
                  Matching Shows
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {matchedShows.map((item) => {
                    const ch =
                      channels.find((c) => c.id === item.channelId) ||
                      channels[0];
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleTrendingPick(item, ch)}
                        className="m3-pressable m3-card hover:bg-[var(--md-surface-container-high)] flex items-center justify-between gap-3 p-3 rounded-[22px] text-left"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={item.thumbnail}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="w-20 aspect-video rounded-[12px] object-cover shrink-0 bg-black"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[var(--md-on-surface)] truncate">
                              {item.title}
                            </p>
                            <p className="text-xs text-[var(--md-on-surface-variant)] truncate mt-0.5">
                              {ch.name} · {item.airTimeLabel}
                            </p>
                          </div>
                        </div>
                        <span className="w-9 h-9 rounded-[13px] bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center shrink-0">
                          <Play className="w-4 h-4 fill-current translate-x-0.5" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Matching Channels */}
            {matchedChannels.length > 0 ? (
              <section className="space-y-3">
                <h2 className="font-display text-base font-extrabold text-[var(--md-on-surface)]">
                  TV Channels
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {matchedChannels.map((ch) => {
                    const current = getCurrentProgramForChannel(ch);
                    const isActive = activeChannelId === ch.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => handleChannelPick(ch)}
                        className={`m3-pressable flex items-center gap-3 p-3 rounded-[22px] border text-left ${
                          isActive
                            ? 'bg-[var(--md-primary-container)]/60 border-[var(--md-primary)]'
                            : 'm3-card hover:bg-[var(--md-surface-container-high)]'
                        }`}
                      >
                        <ChannelLogoTile
                          channel={ch}
                          size="sm"
                          showName={false}
                          isActive={isActive}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-[var(--md-on-surface)] truncate">
                            {ch.name}
                          </p>
                          <p className="text-xs text-[var(--md-on-surface)]/80 truncate mt-0.5">
                            {current.title}
                          </p>
                          <p className="text-[11px] text-[var(--md-on-surface-variant)] truncate mt-0.5">
                            {ch.language} · {ch.genre} · Live 144p
                          </p>
                        </div>
                        <span
                          className={`w-9 h-9 rounded-[13px] flex items-center justify-center shrink-0 ${
                            isActive
                              ? 'bg-[var(--md-primary)] text-white'
                              : 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                          }`}
                        >
                          <Play className="w-4 h-4 fill-current translate-x-[1px]" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : (
              matchedShows.length === 0 &&
              tracks.length === 0 &&
              !musicLoading && (
                <div className="py-12 px-6 rounded-[26px] m3-card text-center">
                  <p className="text-base font-bold text-[var(--md-on-surface)]">
                    No channels or songs matched &ldquo;{query}&rdquo;
                  </p>
                  <p className="text-xs text-[var(--md-on-surface-variant)] mt-1.5">
                    Try searching a channel (Sananda News, Aaj Tak, Colors),
                    language (Bengali, Hindi), or any song/singer.
                  </p>
                </div>
              )
            )}
          </div>
        )}

        {/* ==================== MODE 2: MERGED FREE TV TAB ==================== */}
        {hubMode === 'free' && (
          <div className="mt-5 space-y-6">
            {/* Genre Pills for Free TV */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {(['All', ...ALL_GENRES] as const).map((g) => {
                const active = selectedGenre === g;
                return (
                  <button
                    key={`free-g-${g}`}
                    type="button"
                    onClick={() => setSelectedGenre(g)}
                    className={`m3-pressable h-8 px-3 rounded-full text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[var(--md-primary)] text-white'
                        : 'bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)] text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                    }`}
                  >
                    {g === 'All' ? 'All Categories' : g}
                  </button>
                );
              })}
            </div>

            {/* Free Live TV Editorial Spotlight (when unfiltered) */}
            {freeSpotlight && freeSpotlightShow && !hasChannelFilters && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                <div className="lg:col-span-7 relative rounded-[28px] overflow-hidden bg-[#120F14] min-h-[240px] sm:min-h-[300px] flex flex-col justify-end shadow-[var(--md-shadow-elev)]">
                  <img
                    src={freeSpotlightShow.thumbnail || freeSpotlight.posterImage}
                    alt={freeSpotlightShow.title}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background:
                        'linear-gradient(180deg, rgba(12,10,14,0.2) 0%, rgba(12,10,14,0.88) 76%, rgba(12,10,14,0.96) 100%)',
                    }}
                  />
                  <div className="relative z-10 p-5 sm:p-6">
                    <div className="flex items-center gap-2 text-xs text-zinc-200 font-medium">
                      <Radio className="w-3.5 h-3.5 text-[#FF3B5C]" />
                      <span>Free Live TV</span>
                      <span aria-hidden="true" className="text-white/40">
                        ·
                      </span>
                      <span>{freeSpotlight.name}</span>
                      <span aria-hidden="true" className="text-white/40">
                        ·
                      </span>
                      <span>{freeSpotlight.language}</span>
                    </div>
                    <h2 className="mt-1.5 font-display text-xl sm:text-2xl font-extrabold text-white tracking-tight leading-tight">
                      {freeSpotlightShow.title}
                    </h2>
                    <div className="mt-3.5 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => handleChannelPick(freeSpotlight)}
                        className="m3-pressable h-10 px-5 rounded-full bg-[var(--md-primary)] hover:brightness-110 text-white font-bold text-xs sm:text-sm inline-flex items-center gap-2 shadow-[0_8px_24px_rgba(217,0,38,0.42)]"
                      >
                        <Play className="w-3.5 h-3.5 fill-white" />
                        <span>Watch Free Live</span>
                      </button>
                      <span className="text-xs font-mono-tabular text-zinc-300">
                        {formatMinutes24h(freeSpotlightShow.startMinutes)}–
                        {formatMinutes24h(
                          freeSpotlightShow.startMinutes +
                            freeSpotlightShow.durationMinutes
                        )}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Quick-Tune Free Picks */}
                <div className="lg:col-span-5 rounded-[28px] m3-card p-3.5 flex flex-col justify-between">
                  <div className="flex items-baseline justify-between px-1 mb-2.5">
                    <h2 className="font-display text-sm font-extrabold text-[var(--md-on-surface)]">
                      Popular Free Channels
                    </h2>
                    <span className="text-xs font-mono-tabular text-[var(--md-on-surface-variant)]">
                      {allFreeChannels.length.toLocaleString()} free
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2 flex-1">
                    {freeQuickPicks.map(({ channel, slot }) => {
                      const isActive = activeChannelId === channel.id;
                      return (
                        <button
                          key={`free-pick-${channel.id}`}
                          type="button"
                          onClick={() => handleChannelPick(channel)}
                          className={`m3-pressable flex items-center gap-2.5 p-2 rounded-[18px] border text-left transition-colors ${
                            isActive
                              ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] border-[var(--md-primary)]/45'
                              : 'bg-[var(--md-surface-container-low)] hover:bg-[var(--md-surface-container-high)] border-[var(--md-outline-variant)]'
                          }`}
                        >
                          <ChannelLogoTile
                            channel={channel}
                            size="sm"
                            showName={false}
                            isActive={isActive}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs sm:text-sm font-bold text-[var(--md-on-surface)] truncate">
                              {channel.name}
                            </p>
                            <p className="text-[11px] text-[var(--md-on-surface-variant)] truncate mt-0.5">
                              {slot.title} · {channel.language}
                            </p>
                          </div>
                          <span className="w-8 h-8 rounded-[11px] bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center shrink-0">
                            <Play className="w-3.5 h-3.5 fill-current translate-x-[1px]" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Free TV Grid */}
            {filteredFreeChannels.length === 0 ? (
              <div className="p-10 rounded-[26px] m3-card text-center">
                <p className="text-sm font-bold text-[var(--md-on-surface)]">
                  No free channels match your current filter
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedGenre('All');
                    setSelectedLang('All');
                    setDirectOnly(false);
                    setQuery('');
                  }}
                  className="m3-pressable mt-3 h-9 px-5 rounded-full bg-[var(--md-primary)] text-xs font-bold text-white"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {freeGridChannels.map((ch) => {
                    const nowShow = getCurrentProgramForChannel(ch);
                    const active = activeChannelId === ch.id;
                    const elapsed = Math.max(
                      0,
                      nowMinutes - nowShow.startMinutes
                    );
                    const pct = Math.min(
                      100,
                      Math.max(
                        8,
                        (elapsed / Math.max(1, nowShow.durationMinutes)) * 100
                      )
                    );

                    return (
                      <button
                        key={`free-grid-${ch.id}`}
                        type="button"
                        onClick={() => handleChannelPick(ch)}
                        className={`card-virtual m3-pressable group text-left rounded-[24px] overflow-hidden border focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--md-primary)] ${
                          active
                            ? 'bg-[var(--md-primary-container)]/55 border-[var(--md-primary)]'
                            : 'm3-card hover:bg-[var(--md-surface-container-high)]'
                        }`}
                      >
                        <div className="relative aspect-[16/9] bg-[#141218] overflow-hidden">
                          <img
                            src={nowShow.thumbnail}
                            alt={nowShow.title}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                          />
                          <div
                            className="absolute inset-0"
                            style={{
                              background:
                                'linear-gradient(180deg, rgba(14,12,15,0.12) 0%, rgba(14,12,15,0.82) 100%)',
                            }}
                          />
                          <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2">
                            <span className="text-xs font-bold text-white truncate">
                              {ch.name}
                            </span>
                            <span className="w-8 h-8 rounded-[12px] liquid-glass-btn flex items-center justify-center text-white group-hover:bg-[var(--md-primary)] transition-colors shrink-0">
                              <Play className="w-3.5 h-3.5 fill-white translate-x-[1px]" />
                            </span>
                          </div>
                          <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/15">
                            <div
                              className="h-full bg-[#FF3B5C]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>

                        <div className="p-3 flex items-center gap-3">
                          <ChannelLogoTile
                            channel={ch}
                            size="sm"
                            showName={false}
                            isActive={active}
                          />
                          <div className="min-w-0 flex-1">
                            <h3 className="text-sm font-bold text-[var(--md-on-surface)] truncate">
                              {nowShow.title}
                            </h3>
                            <p className="text-xs text-[var(--md-on-surface-variant)] truncate mt-0.5 font-mono-tabular">
                              {ch.language} · {ch.genre} ·{' '}
                              {formatMinutes24h(nowShow.startMinutes)}
                            </p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {freeRemainingCount > 0 && (
                  <div className="pt-2 flex justify-center">
                    <button
                      type="button"
                      onClick={() =>
                        setFreeVisibleCount((v) => v + FREE_PAGE_SIZE)
                      }
                      className="m3-pressable h-10 px-6 rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] text-xs sm:text-sm font-bold"
                    >
                      Load More Free Channels (
                      {freeRemainingCount.toLocaleString()} remaining)
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ==================== MODE 3: REDESIGNED EDITORIAL MUSIC SCREEN ==================== */}
        {hubMode === 'music' && (
          <MusicHubView
            query={query}
            activeMood={activeMood}
            tracks={tracks}
            loading={musicLoading}
            error={musicError}
            currentMusicTrack={currentMusicTrack}
            isMusicPlaying={isMusicPlaying}
            isMusicBuffering={isMusicBuffering}
            liveMusicChannels={liveMusicChannels}
            activeChannelId={activeChannelId}
            brokenArtwork={brokenArtwork}
            onMarkArtworkBroken={(id) =>
              setBrokenArtwork((prev) => ({ ...prev, [id]: true }))
            }
            onSelectTrack={(track, customQueue) =>
              handleSongPick(track, customQueue)
            }
            onSelectChannel={handleChannelPick}
            onRetrySearch={() =>
              fetchMusicTracks(
                query.trim() ||
                  MUSIC_MOODS.find((m) => m.label === activeMood)?.query ||
                  'Bollywood hits'
              )
            }
            onQuickPickMood={(moodLabel) => {
              setQuery('');
              setActiveMood(moodLabel);
            }}
          />
        )}
      </div>
    </div>
  );
};
