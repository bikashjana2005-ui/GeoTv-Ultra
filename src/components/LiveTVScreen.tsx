import {
  Bell,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  Crown,
  LayoutGrid,
  List,
  PictureInPicture2,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Tv,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ALL_GENRES,
  ALL_LANGUAGES,
  formatMinutes12h,
  formatMinutes24h,
  getChannelScheduleForDay,
  getCurrentMinutesOfDay,
  getCurrentProgramForChannel,
  getDayLabel,
} from '../data/channels';
import type {
  Channel,
  ChannelTier,
  Genre,
  Language,
  ProgramSlot,
  QualityOption,
  RealtimeEpgStatus,
  StreamMode,
  StreamStats,
} from '../types/tv';
import { useAiSearchSuggestions } from '../hooks/useAiSearchSuggestions';
import { AiSearchSuggestions } from './AiSearchSuggestions';
import { ChannelLogoTile } from './ChannelLogoTile';
import { LivePlayer } from './LivePlayer';

interface LiveTVScreenProps {
  channels: Channel[];
  epgStatus: RealtimeEpgStatus;
  epgVersion: number;
  activeChannel: Channel;
  activeProgram: ProgramSlot;
  hasActivePlayback: boolean;
  isLive: boolean;
  isPlaying: boolean;
  isMuted: boolean;
  force144pLock: boolean;
  selectedQuality: QualityOption;
  streamMode: StreamMode;
  audioLanguage: Language;
  lowEndMode: boolean;
  customStreamUrl?: string;
  initialGenreFilter: Genre | null;
  initialLanguageFilter?: Language | null;
  isInWatchlist: (title: string) => boolean;
  onRefreshEpg: () => void;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onUnmuteExplicit: () => void;
  onGoLive: () => void;
  onChangeQuality: (q: QualityOption) => void;
  onToggleForce144p: (val: boolean) => void;
  onChangeStreamMode: (mode: StreamMode) => void;
  onChangeAudioLanguage: (lang: Language) => void;
  onSelectChannel: (ch: Channel) => void;
  onSelectProgramSlot: (
    ch: Channel,
    slot: ProgramSlot,
    isLiveSlot: boolean
  ) => void;
  onToggleWatchlist: (ch: Channel, slot: ProgramSlot) => void;
  onSaveCustomStream: (channelId: string, url: string) => void;
  onEnterMiniPlayer?: () => void;
  onClosePlayer: () => void;
  onStatsUpdate?: (stats: StreamStats) => void;
}

const CATCHUP_DAYS = [0, -1, -2, -3, -4, -5, -6, -7];
const PX_PER_MINUTE = 3.8;
const ROW_HEIGHT = 86;
const VERTICAL_OVERSCAN = 4;
const DECK_PAGE_SIZE = 24;

function formatCompactTimeRange(startMin: number, endMin: number): string {
  const fmt = (mins: number) => {
    const clamped = ((mins % 1440) + 1440) % 1440;
    const h24 = Math.floor(clamped / 60);
    const m = clamped % 60;
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    const suffix = h24 >= 12 ? 'PM' : 'AM';
    return { text: `${h12}:${String(m).padStart(2, '0')}`, suffix };
  };
  const s = fmt(startMin);
  const e = fmt(endMin);
  if (s.suffix === e.suffix) {
    return `${s.text}–${e.text} ${e.suffix}`;
  }
  return `${s.text} ${s.suffix}–${e.text} ${e.suffix}`;
}

export const LiveTVScreen: React.FC<LiveTVScreenProps> = ({
  channels,
  epgStatus,
  epgVersion,
  activeChannel,
  activeProgram,
  hasActivePlayback,
  isLive,
  isPlaying,
  isMuted,
  force144pLock,
  selectedQuality,
  streamMode,
  audioLanguage,
  lowEndMode,
  customStreamUrl,
  initialGenreFilter,
  initialLanguageFilter,
  isInWatchlist,
  onRefreshEpg,
  onTogglePlay,
  onToggleMute,
  onUnmuteExplicit,
  onGoLive,
  onChangeQuality,
  onToggleForce144p,
  onChangeStreamMode,
  onChangeAudioLanguage,
  onSelectChannel,
  onSelectProgramSlot,
  onToggleWatchlist,
  onSaveCustomStream,
  onEnterMiniPlayer,
  onClosePlayer,
  onStatsUpdate,
}) => {
  const [viewMode, setViewMode] = useState<'epg' | 'deck'>('epg');
  const [dayOffset, setDayOffset] = useState<number>(0);
  const [dateMenuOpen, setDateMenuOpen] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [selectedLanguages, setSelectedLanguages] = useState<Language[]>(
    initialLanguageFilter ? [initialLanguageFilter] : []
  );
  const [selectedGenres, setSelectedGenres] = useState<Genre[]>(
    initialGenreFilter ? [initialGenreFilter] : []
  );
  const [tierFilter, setTierFilter] = useState<'all' | ChannelTier>('all');
  const [directOnly, setDirectOnly] = useState(false);
  const [epgSearch, setEpgSearch] = useState('');
  const {
    suggestions: aiSuggestions,
    loading: aiSuggestLoading,
    error: aiSuggestError,
    triggerNow: triggerAiSuggest,
  } = useAiSearchSuggestions({
    query: epgSearch,
    scope: 'channels',
    channels,
  });
  const [deckCount, setDeckCount] = useState(DECK_PAGE_SIZE);
  const [nowMinutes, setNowMinutes] = useState<number>(
    getCurrentMinutesOfDay()
  );
  const [inspectSlot, setInspectSlot] = useState<{
    channel: Channel;
    slot: ProgramSlot;
    isUpcoming: boolean;
  } | null>(null);

  // Dual-axis virtualization windows (horizontal minutes + vertical channel rows)
  const [windowStartMin, setWindowStartMin] = useState<number>(() =>
    Math.max(0, getCurrentMinutesOfDay() - 180)
  );
  const [windowEndMin, setWindowEndMin] = useState<number>(() =>
    Math.min(1440, getCurrentMinutesOfDay() + 360)
  );
  const [vScrollTop, setVScrollTop] = useState<number>(0);
  const [vViewportHeight, setVViewportHeight] = useState<number>(520);

  const verticalScrollRef = useRef<HTMLDivElement | null>(null);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);
  const hScrollRafRef = useRef<number>(0);
  const vScrollRafRef = useRef<number>(0);

  useEffect(() => {
    if (initialGenreFilter) {
      setSelectedGenres([initialGenreFilter]);
    }
  }, [initialGenreFilter]);

  useEffect(() => {
    if (initialLanguageFilter) {
      setSelectedLanguages([initialLanguageFilter]);
    }
  }, [initialLanguageFilter]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMinutes(getCurrentMinutesOfDay());
    }, 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const el = verticalScrollRef.current;
    if (!el) return;
    setVViewportHeight(el.clientHeight || 520);
    const onResize = () => setVViewportHeight(el.clientHeight || 520);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [viewMode]);

  const syncVisibleHorizontalWindow = useCallback(() => {
    const el = timelineScrollRef.current;
    if (!el) return;
    const leftMin = Math.floor(el.scrollLeft / PX_PER_MINUTE);
    const widthMin = Math.ceil(el.clientWidth / PX_PER_MINUTE);
    const nextStart = Math.max(0, leftMin - 180);
    const nextEnd = Math.min(1440, leftMin + widthMin + 240);
    const qStart = Math.floor(nextStart / 60) * 60;
    const qEnd = Math.min(1440, Math.ceil(nextEnd / 60) * 60);
    setWindowStartMin((prev) => (prev === qStart ? prev : qStart));
    setWindowEndMin((prev) => (prev === qEnd ? prev : qEnd));
  }, []);

  const handleTimelineScroll = () => {
    if (hScrollRafRef.current) return;
    hScrollRafRef.current = requestAnimationFrame(() => {
      hScrollRafRef.current = 0;
      syncVisibleHorizontalWindow();
    });
  };

  const handleVerticalScroll = () => {
    if (vScrollRafRef.current) return;
    vScrollRafRef.current = requestAnimationFrame(() => {
      vScrollRafRef.current = 0;
      const el = verticalScrollRef.current;
      if (el) {
        setVScrollTop(el.scrollTop);
      }
    });
  };

  useEffect(() => {
    return () => {
      if (hScrollRafRef.current) cancelAnimationFrame(hScrollRafRef.current);
      if (vScrollRafRef.current) cancelAnimationFrame(vScrollRafRef.current);
    };
  }, []);

  const scrollToNow = () => {
    const el = timelineScrollRef.current;
    if (!el) return;
    const targetX = Math.max(0, (nowMinutes - 45) * PX_PER_MINUTE);
    el.scrollTo({ left: targetX, behavior: lowEndMode ? 'auto' : 'smooth' });
    syncVisibleHorizontalWindow();
  };

  useEffect(() => {
    if (viewMode !== 'epg') return;
    const el = timelineScrollRef.current;
    if (!el) return;
    const targetX =
      dayOffset === 0
        ? Math.max(0, (nowMinutes - 40) * PX_PER_MINUTE)
        : 18 * 60 * PX_PER_MINUTE;
    el.scrollTo({ left: targetX, behavior: 'auto' });
    syncVisibleHorizontalWindow();
  }, [dayOffset, viewMode, syncVisibleHorizontalWindow]);

  const filteredChannels = useMemo(() => {
    const q = epgSearch.trim().toLowerCase();
    return channels.filter((ch) => {
      if (tierFilter !== 'all' && ch.tier !== tierFilter) return false;
      if (directOnly && !ch.hasDirectStream) return false;
      if (
        selectedLanguages.length > 0 &&
        !selectedLanguages.includes(ch.language)
      ) {
        return false;
      }
      if (selectedGenres.length > 0 && !selectedGenres.includes(ch.genre)) {
        return false;
      }
      if (
        q &&
        !ch.name.toLowerCase().includes(q) &&
        !ch.language.toLowerCase().includes(q) &&
        !ch.genre.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [
    channels,
    selectedLanguages,
    selectedGenres,
    tierFilter,
    directOnly,
    epgSearch,
  ]);

  useEffect(() => {
    setDeckCount(DECK_PAGE_SIZE);
    if (verticalScrollRef.current) {
      verticalScrollRef.current.scrollTop = 0;
      setVScrollTop(0);
    }
  }, [selectedLanguages, selectedGenres, tierFilter, directOnly, epgSearch]);

  // Virtualized EPG vertical slice
  const totalRows = filteredChannels.length;
  const startRowIdx = Math.max(
    0,
    Math.floor(vScrollTop / ROW_HEIGHT) - VERTICAL_OVERSCAN
  );
  const visibleCount =
    Math.ceil(vViewportHeight / ROW_HEIGHT) + VERTICAL_OVERSCAN * 2;
  const endRowIdx = Math.min(totalRows, startRowIdx + visibleCount);
  const visibleChannels = useMemo(
    () => filteredChannels.slice(startRowIdx, endRowIdx),
    [filteredChannels, startRowIdx, endRowIdx]
  );
  const topSpacerH = startRowIdx * ROW_HEIGHT;
  const bottomSpacerH = Math.max(0, (totalRows - endRowIdx) * ROW_HEIGHT);

  const deckItems = useMemo(
    () => filteredChannels.slice(0, deckCount),
    [filteredChannels, deckCount]
  );

  const activeFilterCount =
    selectedLanguages.length + selectedGenres.length + (directOnly ? 1 : 0);
  const activeDayMeta = getDayLabel(activeProgram.dayOffset);
  const selectedDayMeta = getDayLabel(dayOffset);
  const saved = isInWatchlist(activeProgram.title);

  const activeProgressPct = useMemo(() => {
    if (!isLive) return 100;
    const elapsed = Math.max(0, nowMinutes - activeProgram.startMinutes);
    return Math.min(
      100,
      Math.max(4, (elapsed / Math.max(1, activeProgram.durationMinutes)) * 100)
    );
  }, [isLive, nowMinutes, activeProgram]);

  const toggleLanguage = (lang: Language) => {
    setSelectedLanguages((prev) =>
      prev.includes(lang) ? prev.filter((l) => l !== lang) : [...prev, lang]
    );
  };

  const toggleGenre = (genre: Genre) => {
    setSelectedGenres((prev) =>
      prev.includes(genre) ? prev.filter((g) => g !== genre) : [...prev, genre]
    );
  };

  const hourMarks = useMemo(() => Array.from({ length: 24 }, (_, i) => i), []);

  void epgVersion;

  return (
    <div className="pt-0 pb-32 max-w-7xl mx-auto bg-[var(--md-surface)] app-shell-bg text-[var(--md-on-surface)]">
      {/* Sticky Top 16:9 Inline Video Player (only active when a channel is playing) */}
      {hasActivePlayback && (
        <div className="sticky top-0 z-30 bg-[var(--md-surface)] glass-toolbar border-b border-[var(--md-outline-variant)]">
          <div className="w-full lg:max-w-4xl lg:mx-auto bg-black lg:rounded-b-[28px] lg:overflow-hidden lg:border-x lg:border-b lg:border-[var(--md-outline-variant)]">
            <LivePlayer
              channels={channels}
              channel={activeChannel}
              program={activeProgram}
              isLive={isLive}
              isPlaying={isPlaying}
              isMuted={isMuted}
              force144pLock={force144pLock}
              selectedQuality={selectedQuality}
              streamMode={streamMode}
              audioLanguage={audioLanguage}
              lowEndMode={lowEndMode}
              customStreamUrl={customStreamUrl}
              onTogglePlay={onTogglePlay}
              onToggleMute={onToggleMute}
              onUnmuteExplicit={onUnmuteExplicit}
              onGoLive={onGoLive}
              onChangeQuality={onChangeQuality}
              onToggleForce144p={onToggleForce144p}
              onChangeStreamMode={onChangeStreamMode}
              onChangeAudioLanguage={onChangeAudioLanguage}
              onSelectChannel={onSelectChannel}
              onSaveCustomStream={onSaveCustomStream}
              onEnterMiniPlayer={onEnterMiniPlayer}
              onClose={onClosePlayer}
              onStatsUpdate={onStatsUpdate}
            />
          </div>

        {/* Compact Now Playing Studio Strip */}
        <div className="relative px-3 sm:px-5 py-1.5 sm:py-2 bg-[var(--md-surface)] glass-toolbar">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div
                className="w-9 h-9 rounded-[10px] shrink-0 overflow-hidden border border-[var(--md-primary)]/45 flex items-center justify-center p-1"
                style={{
                  background: `linear-gradient(140deg, ${activeChannel.accentFrom}22, ${activeChannel.accentTo}12)`,
                }}
              >
                {activeChannel.logoUrl ? (
                  <img
                    src={activeChannel.logoUrl}
                    alt={activeChannel.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <span className="text-[10px] font-extrabold text-[var(--md-on-surface)] truncate">
                    {activeChannel.shortName}
                  </span>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <h1 className="font-display text-xs sm:text-sm font-extrabold text-[var(--md-on-surface)] truncate leading-tight">
                  {activeProgram.title}
                </h1>
                <p className="text-[11px] text-[var(--md-on-surface-variant)] truncate leading-tight mt-0.5 font-mono-tabular">
                  <span className="font-sans font-semibold text-[var(--md-on-surface)]">
                    {activeChannel.name}
                  </span>
                  {' · '}
                  {formatMinutes12h(activeProgram.startMinutes)}
                  <span className="hidden sm:inline">
                    {' · '}
                    {activeDayMeta.dateHeader} · {activeProgram.durationMinutes}m
                  </span>
                  {' · '}
                  <span className="text-emerald-600 dark:text-emerald-400 font-sans font-semibold">
                    {streamMode === 'zero-data'
                      ? '0 KB'
                      : streamMode === 'audio-saver'
                        ? 'Audio'
                        : force144pLock
                          ? '144p Live'
                          : selectedQuality}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {onEnterMiniPlayer && (
                <button
                  type="button"
                  onClick={onEnterMiniPlayer}
                  title="Pop out mini video player"
                  aria-label="Pop out mini video player"
                  className="m3-pressable w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[var(--md-surface-container)] hover:bg-[var(--md-surface-container-high)] border border-[var(--md-outline-variant)] text-[var(--md-on-surface)] flex items-center justify-center"
                >
                  <PictureInPicture2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => onToggleWatchlist(activeChannel, activeProgram)}
                aria-label={saved ? 'Remove from Watchlist' : 'Add to Watchlist'}
                className={`m3-pressable h-8 sm:h-9 w-8 sm:w-auto sm:px-3 rounded-full inline-flex items-center justify-center gap-1 text-xs font-bold transition-colors shrink-0 whitespace-nowrap ${
                  saved
                    ? 'bg-emerald-600/15 dark:bg-emerald-500/20 border border-emerald-600/35 text-emerald-700 dark:text-emerald-300'
                    : 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] hover:brightness-95'
                }`}
              >
                {saved ? (
                  <>
                    <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    <span className="hidden sm:inline">Saved</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    <span className="hidden sm:inline">Watchlist</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Hairline Live Show Progress Track */}
          <div className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--md-outline-variant)]/50">
            <div
              className="h-full bg-[var(--md-primary)] transition-[width] duration-300"
              style={{ width: `${activeProgressPct}%` }}
            />
          </div>
        </div>
        </div>
      )}

      {/* Compact Broadcast Guide Toolbar */}
      <div className="px-3 sm:px-5 py-1.5 border-b border-[var(--md-outline-variant)] bg-[var(--md-surface)] glass-toolbar space-y-1.5">
        {/* Row 1: Compact Search + Compact Controls on One Tight Strip */}
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-[var(--md-on-surface-variant)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={epgSearch}
              onChange={(e) => setEpgSearch(e.target.value)}
              placeholder={`Search ${channels.length.toLocaleString()} channels...`}
              className="w-full h-8 pl-8 pr-14 rounded-full bg-[var(--md-surface-container-high)] border border-[var(--md-outline-variant)] text-xs text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)]/75 focus:outline-none focus:border-[var(--md-primary)]"
            />
            <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
              <button
                type="button"
                onClick={() => triggerAiSuggest()}
                aria-label="AI search suggestions"
                title="AI Search Suggestions"
                className="m3-pressable w-5 h-5 rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center hover:brightness-105"
              >
                <Sparkles className="w-3 h-3" />
              </button>
              {epgSearch && (
                <button
                  type="button"
                  onClick={() => setEpgSearch('')}
                  aria-label="Clear filter"
                  className="w-5 h-5 rounded-full bg-[var(--md-surface-container-highest)] flex items-center justify-center text-[var(--md-on-surface)]"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {/* Compact EPG vs Channels Toggle */}
            <div className="inline-flex items-center p-0.5 rounded-full bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)] shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('epg')}
                aria-label="EPG Guide View"
                title="EPG Guide"
                className={`h-7 px-2 rounded-full text-[11px] font-bold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                  viewMode === 'epg'
                    ? 'bg-[var(--md-primary)] text-white'
                    : 'text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                }`}
              >
                <List className="w-3 h-3" />
                <span className="hidden sm:inline">EPG</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('deck')}
                aria-label="Channels Grid View"
                title="Channels"
                className={`h-7 px-2 rounded-full text-[11px] font-bold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                  viewMode === 'deck'
                    ? 'bg-[var(--md-primary)] text-white'
                    : 'text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                }`}
              >
                <LayoutGrid className="w-3 h-3" />
                <span className="hidden sm:inline">Grid</span>
              </button>
            </div>

            {viewMode === 'epg' && (
              <button
                type="button"
                onClick={() => setDateMenuOpen((o) => !o)}
                title={selectedDayMeta.fullLabel}
                aria-label={`Select day: ${selectedDayMeta.shortLabel}`}
                className={`m3-pressable h-8 px-2 rounded-full inline-flex items-center gap-1 text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 ${
                  dayOffset !== 0
                    ? 'bg-[var(--md-primary)] text-white'
                    : 'bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)] text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-high)]'
                }`}
              >
                <Calendar className="w-3 h-3" />
                <span className="hidden sm:inline">{selectedDayMeta.shortLabel}</span>
                <ChevronDown className="w-3 h-3" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setFilterSheetOpen(true)}
              aria-label="Open channel filters"
              title="Filters"
              className={`m3-pressable h-8 px-2 rounded-full inline-flex items-center gap-1 text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 ${
                activeFilterCount > 0 || tierFilter !== 'all'
                  ? 'bg-[var(--md-primary)] text-white'
                  : 'bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)] text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-high)]'
              }`}
            >
              <SlidersHorizontal className="w-3 h-3" />
              {activeFilterCount > 0 && <span>{activeFilterCount}</span>}
            </button>

            {viewMode === 'epg' && dayOffset === 0 && (
              <button
                type="button"
                onClick={scrollToNow}
                aria-label="Jump to current time"
                title="Jump to Now"
                className="m3-pressable w-8 h-8 rounded-full bg-[var(--md-surface-container)] hover:bg-[var(--md-surface-container-high)] border border-[var(--md-outline-variant)] text-[var(--md-on-surface)] inline-flex items-center justify-center shrink-0"
              >
                <Clock className="w-3.5 h-3.5 text-[var(--md-primary)]" />
              </button>
            )}

            <button
              type="button"
              onClick={onRefreshEpg}
              disabled={epgStatus.state === 'syncing'}
              aria-label="Refresh EPG schedule"
              title={
                epgStatus.state === 'ready'
                  ? `${Math.round(epgStatus.totalProgrammes / 1000)}k EPG synced — tap to refresh`
                  : 'Sync EPG'
              }
              className="m3-pressable w-8 h-8 rounded-full bg-[var(--md-surface-container)] hover:bg-[var(--md-surface-container-high)] border border-[var(--md-outline-variant)] text-[var(--md-on-surface)] inline-flex items-center justify-center shrink-0 disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 ${
                  epgStatus.state === 'syncing' ? 'animate-spin' : ''
                }`}
              />
            </button>
          </div>
        </div>

        {/* AI Word Suggestions for Channels Search */}
        <AiSearchSuggestions
          suggestions={aiSuggestions}
          loading={aiSuggestLoading}
          error={aiSuggestError}
          onPickSuggestion={(word) => setEpgSearch(word)}
          compact
        />

        {/* Row 2: Slim Category Tabs Strip */}
        <div className="flex items-center justify-between gap-2">
          <div
            aria-label="Channel Categories"
            className="flex items-center gap-1 overflow-x-auto no-scrollbar flex-1"
          >
            <button
              type="button"
              onClick={() => setSelectedGenres([])}
              className={`m3-pressable h-6 px-2.5 rounded-full text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 ${
                selectedGenres.length === 0
                  ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                  : 'bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)] text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
              }`}
            >
              All
            </button>
            {ALL_GENRES.map((genre) => {
              const active =
                selectedGenres.length === 1 && selectedGenres[0] === genre;
              return (
                <button
                  key={`cat-${genre}`}
                  type="button"
                  onClick={() =>
                    setSelectedGenres((prev) =>
                      prev.length === 1 && prev[0] === genre ? [] : [genre]
                    )
                  }
                  className={`m3-pressable h-6 px-2.5 rounded-full text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[var(--md-primary)] text-white'
                      : 'bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)] text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                  }`}
                >
                  {genre}
                </button>
              );
            })}
          </div>
          <span className="hidden md:inline text-[11px] font-mono-tabular font-semibold text-[var(--md-on-surface-variant)] whitespace-nowrap shrink-0">
            {filteredChannels.length.toLocaleString()}
          </span>
        </div>

        {dateMenuOpen && viewMode === 'epg' && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
            {CATCHUP_DAYS.map((offset) => {
              const meta = getDayLabel(offset);
              const active = dayOffset === offset;
              return (
                <button
                  key={offset}
                  type="button"
                  onClick={() => {
                    setDayOffset(offset);
                    setDateMenuOpen(false);
                  }}
                  className={`m3-pressable h-7 px-2.5 rounded-full text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[var(--md-primary)] text-white'
                      : 'bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)] text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-high)]'
                  }`}
                >
                  {meta.fullLabel}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Content Area: Empty State / Visual Channel Deck / Redesigned Floating-Tile Real EPG Guide */}
      <section
        aria-label={
          viewMode === 'epg' ? 'Electronic Program Guide' : 'Live Channel Grid'
        }
        className="px-0 sm:px-6 mt-2.5"
      >
        {filteredChannels.length === 0 ? (
          <div className="mx-4 sm:mx-0 my-8 p-8 rounded-[28px] m3-card text-center">
            <p className="text-sm font-bold text-[var(--md-on-surface)]">
              No channels match your current filters
            </p>
            <p className="text-xs text-[var(--md-on-surface-variant)] mt-1">
              Clear filters or search text to browse all{' '}
              {channels.length.toLocaleString()} Indian channels.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedLanguages([]);
                setSelectedGenres([]);
                setTierFilter('all');
                setDirectOnly(false);
                setEpgSearch('');
              }}
              className="m3-pressable mt-4 h-10 px-5 rounded-full bg-[var(--md-primary)] text-xs font-bold text-white"
            >
              Reset All Filters
            </button>
          </div>
        ) : viewMode === 'deck' ? (
          <div className="px-3 sm:px-0 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
              {deckItems.map((ch) => {
                const todaySlots = getChannelScheduleForDay(ch, 0);
                const liveIdx = todaySlots.findIndex(
                  (s) =>
                    nowMinutes >= s.startMinutes &&
                    nowMinutes < s.startMinutes + s.durationMinutes
                );
                const slot =
                  liveIdx >= 0
                    ? todaySlots[liveIdx]
                    : getCurrentProgramForChannel(ch);
                const nextSlot =
                  liveIdx >= 0 && liveIdx + 1 < todaySlots.length
                    ? todaySlots[liveIdx + 1]
                    : null;
                const isSelected = ch.id === activeChannel.id;
                const slotEnd = slot.startMinutes + slot.durationMinutes;
                const elapsed = Math.max(0, nowMinutes - slot.startMinutes);
                const remaining = Math.max(1, slotEnd - nowMinutes);
                const pct = Math.min(
                  100,
                  Math.max(4, (elapsed / Math.max(1, slot.durationMinutes)) * 100)
                );
                return (
                  <button
                    key={`deck-${ch.id}-${epgVersion}`}
                    type="button"
                    onClick={() => onSelectChannel(ch)}
                    className={`m3-pressable relative overflow-hidden rounded-[20px] p-3 border text-left flex items-center gap-3 transition-colors ${
                      isSelected
                        ? 'bg-[var(--md-primary-container)]/65 border-[var(--md-primary)]'
                        : 'm3-card hover:bg-[var(--md-surface-container-high)]'
                    }`}
                  >
                    <ChannelLogoTile
                      channel={ch}
                      size="sm"
                      showName={false}
                      isActive={isSelected}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] font-semibold text-[var(--md-on-surface-variant)] truncate">
                          {ch.name} · {ch.language}
                        </p>
                        <span className="text-[10.5px] font-mono-tabular font-semibold text-[var(--md-primary)] shrink-0">
                          {remaining}m left
                        </span>
                      </div>
                      <p className="font-display text-[13px] font-bold text-[var(--md-on-surface)] truncate mt-0.5 leading-snug">
                        {slot.title}
                      </p>
                      <p className="text-[11px] text-[var(--md-on-surface-variant)] truncate mt-0.5 font-mono-tabular">
                        {formatCompactTimeRange(slot.startMinutes, slotEnd)}
                        {nextSlot ? ` · Next: ${nextSlot.title}` : ''}
                      </p>
                    </div>
                    <span
                      className={`w-10 h-10 rounded-[14px] flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-[var(--md-primary)] text-white'
                          : 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                      }`}
                    >
                      <Play className="w-4 h-4 fill-current translate-x-[1px]" />
                    </span>
                    <span className="absolute inset-x-0 bottom-0 h-[2.5px] bg-black/5 dark:bg-white/10">
                      <span
                        className="block h-full bg-[var(--md-primary)]"
                        style={{ width: `${pct}%` }}
                      />
                    </span>
                  </button>
                );
              })}
            </div>

            {deckCount < filteredChannels.length && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => setDeckCount((c) => c + DECK_PAGE_SIZE)}
                  className="m3-pressable h-11 px-6 rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] text-xs font-bold"
                >
                  Load More Channels (
                  {(filteredChannels.length - deckCount).toLocaleString()} left)
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="mx-2 sm:mx-0 rounded-[22px] sm:rounded-[26px] overflow-hidden border border-[var(--md-outline-variant)]/85 m3-card-low bg-[var(--md-surface-container-low)] shadow-[0_2px_14px_rgba(0,0,0,0.04)] dark:shadow-none">
            {/* Slim Broadcast Guide Meta Header (Unboxed Typography — Zero Pill Clutter) */}
            <div className="h-9 px-3 sm:px-4 flex items-center justify-between gap-2 border-b border-[var(--md-outline-variant)]/70 bg-[var(--md-surface)]/95 glass-toolbar">
              <div className="flex items-center gap-1.5 min-w-0 text-[11px] text-[var(--md-on-surface-variant)] truncate">
                <Tv className="w-3.5 h-3.5 text-[var(--md-primary)] shrink-0" />
                <span className="font-semibold text-[var(--md-on-surface)] whitespace-nowrap">
                  {selectedDayMeta.fullLabel}
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate font-mono-tabular">
                  {epgStatus.state === 'syncing'
                    ? 'Syncing live Indian TV EPG…'
                    : epgStatus.state === 'ready'
                      ? `Live EPG · ${epgStatus.channelsWithEpg.toLocaleString()} channels`
                      : `${filteredChannels.length.toLocaleString()} channels`}
                </span>
              </div>

              {dayOffset === 0 ? (
                <button
                  type="button"
                  onClick={scrollToNow}
                  className="m3-pressable px-2.5 py-1 rounded-lg text-[11px] font-bold font-mono-tabular text-[var(--md-primary)] hover:bg-[var(--md-primary-container)]/50 transition-colors whitespace-nowrap shrink-0"
                >
                  Now {formatMinutes12h(nowMinutes)}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setDayOffset(0)}
                  className="m3-pressable px-2.5 py-1 rounded-lg text-[11px] font-bold text-[var(--md-primary)] hover:bg-[var(--md-primary-container)]/50 transition-colors whitespace-nowrap shrink-0"
                >
                  Back to Today
                </button>
              )}
            </div>

            {/* Dual-Axis Virtualized Floating-Tile EPG Viewport */}
            <div
              ref={verticalScrollRef}
              onScroll={handleVerticalScroll}
              className="h-[64vh] min-h-[420px] max-h-[760px] overflow-y-auto overflow-x-hidden relative pb-24"
            >
              <div className="flex items-start min-h-full">
                {/* Fixed Left Channel Rail (Sleeker Mobile Width for Wider Show Cards) */}
                <div className="w-[78px] sm:w-[118px] shrink-0 bg-[var(--md-surface)]/95 glass-toolbar border-r border-[var(--md-outline-variant)]/75 z-20 sticky left-0">
                  <button
                    type="button"
                    onClick={scrollToNow}
                    title="Jump to current broadcast time"
                    className="w-full h-10 px-1.5 flex flex-col items-center justify-center border-b border-[var(--md-outline-variant)]/75 sticky top-0 z-30 bg-[var(--md-surface)] glass-toolbar hover:bg-[var(--md-surface-container)] transition-colors"
                  >
                    <span className="text-[10px] font-semibold text-[var(--md-on-surface-variant)] leading-none">
                      Guide
                    </span>
                    <span className="text-[10.5px] font-mono-tabular font-bold text-[var(--md-primary)] leading-tight mt-0.5">
                      {formatMinutes24h(nowMinutes)}
                    </span>
                  </button>

                  {topSpacerH > 0 && (
                    <div
                      style={{ height: `${topSpacerH}px` }}
                      aria-hidden="true"
                    />
                  )}

                  {visibleChannels.map((ch) => {
                    const isSelected = ch.id === activeChannel.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => onSelectChannel(ch)}
                        style={{ height: `${ROW_HEIGHT}px` }}
                        className={`w-full px-1.5 flex flex-col items-center justify-center border-b border-[var(--md-outline-variant)]/50 transition-colors text-center focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[var(--md-primary)] ${
                          isSelected
                            ? 'bg-[var(--md-primary-container)]/45'
                            : 'hover:bg-[var(--md-surface-container)]/70'
                        }`}
                      >
                        <div
                          className={`w-11 h-11 rounded-[13px] overflow-hidden flex items-center justify-center p-1.5 transition-transform active:scale-95 ${
                            isSelected
                              ? 'bg-white dark:bg-[#231D1F] ring-2 ring-[var(--md-primary)] shadow-sm'
                              : 'bg-white dark:bg-[#1E1A1B] ring-1 ring-black/8 dark:ring-white/10 shadow-[0_1px_2px_rgba(0,0,0,0.05)]'
                          }`}
                        >
                          {ch.logoUrl ? (
                            <img
                              src={ch.logoUrl}
                              alt={ch.name}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <span
                              className="w-full h-full rounded-[9px] flex items-center justify-center text-[9.5px] font-extrabold text-white tracking-tight"
                              style={{
                                background: `linear-gradient(135deg, ${ch.accentFrom}, ${ch.accentTo})`,
                              }}
                            >
                              {ch.shortName.slice(0, 5)}
                            </span>
                          )}
                        </div>
                        <span
                          className={`mt-1.5 text-[10px] sm:text-[11px] leading-tight truncate w-full px-0.5 ${
                            isSelected
                              ? 'font-bold text-[var(--md-primary)]'
                              : 'font-semibold text-[var(--md-on-surface)]/85'
                          }`}
                        >
                          {ch.name}
                        </span>
                      </button>
                    );
                  })}

                  {bottomSpacerH > 0 && (
                    <div
                      style={{ height: `${bottomSpacerH}px` }}
                      aria-hidden="true"
                    />
                  )}
                </div>

                {/* Right Column: Horizontally & Vertically Windowed 24-Hour Floating-Tile Timeline */}
                <div
                  ref={timelineScrollRef}
                  onScroll={handleTimelineScroll}
                  className="flex-1 overflow-x-auto no-scrollbar relative"
                >
                  <div
                    style={{ width: `${1440 * PX_PER_MINUTE}px` }}
                    className="relative"
                  >
                    {/* Sticky 30-Minute Precision Time Ruler */}
                    <div className="h-10 flex items-stretch border-b border-[var(--md-outline-variant)]/75 bg-[var(--md-surface)]/95 glass-toolbar backdrop-blur-sm sticky top-0 z-20">
                      {hourMarks.map((hr) => {
                        const h12 = hr % 12 === 0 ? 12 : hr % 12;
                        const period = hr >= 12 ? 'PM' : 'AM';
                        return (
                          <div
                            key={hr}
                            style={{ width: `${60 * PX_PER_MINUTE}px` }}
                            className="shrink-0 flex items-stretch h-full"
                          >
                            {/* Hour mark */}
                            <div className="w-1/2 relative pl-2.5 flex items-center border-l border-[var(--md-outline-variant)]/80">
                              <span className="text-[11px] font-mono-tabular font-bold text-[var(--md-on-surface)]">
                                {h12}:00
                              </span>
                              <span className="ml-1 text-[9.5px] font-semibold text-[var(--md-on-surface-variant)]">
                                {period}
                              </span>
                            </div>
                            {/* Half-hour mark */}
                            <div className="w-1/2 relative pl-2 flex items-center border-l border-dashed border-[var(--md-outline-variant)]/45">
                              <span className="text-[10px] font-mono-tabular font-medium text-[var(--md-on-surface-variant)]/75">
                                {h12}:30
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Precision Live Crimson Vertical Needle (Clipped Strictly Inside Guide) */}
                    {dayOffset === 0 && (
                      <div
                        style={{ left: `${nowMinutes * PX_PER_MINUTE}px` }}
                        className="absolute top-0 bottom-0 w-[1.5px] bg-[var(--md-primary)]/80 z-30 pointer-events-none"
                      >
                        <span className="sticky top-1.5 inline-flex items-center justify-center -translate-x-1/2 px-1.5 py-0.5 rounded-md bg-[var(--md-primary)] text-white text-[9.5px] font-mono-tabular font-bold shadow-sm whitespace-nowrap">
                          {formatMinutes24h(nowMinutes)}
                        </span>
                      </div>
                    )}

                    {topSpacerH > 0 && (
                      <div
                        style={{ height: `${topSpacerH}px` }}
                        aria-hidden="true"
                      />
                    )}

                    {/* Virtualized Channel Program Tracks (Pixel-Exact Alignment to Time Ruler) */}
                    {visibleChannels.map((ch) => {
                      const allSlots = getChannelScheduleForDay(ch, dayOffset);
                      const visibleSlots = allSlots.filter((s) => {
                        const end = s.startMinutes + s.durationMinutes;
                        return (
                          end > windowStartMin && s.startMinutes < windowEndMin
                        );
                      });

                      return (
                        <div
                          key={`${ch.id}-${epgVersion}`}
                          style={{ height: `${ROW_HEIGHT}px` }}
                          className="relative w-full border-b border-[var(--md-outline-variant)]/50"
                        >
                          {visibleSlots.map((slot) => {
                            const slotEnd =
                              slot.startMinutes + slot.durationMinutes;
                            const slotLeftPx =
                              slot.startMinutes * PX_PER_MINUTE;
                            const slotWidthPx = Math.max(
                              44,
                              slot.durationMinutes * PX_PER_MINUTE
                            );
                            const isLiveSlot =
                              dayOffset === 0 &&
                              nowMinutes >= slot.startMinutes &&
                              nowMinutes < slotEnd;
                            const isPastCatchup =
                              dayOffset < 0 ||
                              (dayOffset === 0 && slotEnd <= nowMinutes);
                            const isUpcoming =
                              dayOffset === 0 && slot.startMinutes > nowMinutes;
                            const isPlayingThisSlot =
                              activeChannel.id === ch.id &&
                              (activeProgram.id === slot.id ||
                                (isLive && isLiveSlot));
                            const isSavedRemind =
                              isUpcoming && isInWatchlist(slot.title);

                            const remainingMins = Math.max(
                              1,
                              slotEnd - nowMinutes
                            );
                            const liveProgressPct = isLiveSlot
                              ? Math.min(
                                  100,
                                  Math.max(
                                    4,
                                    ((nowMinutes - slot.startMinutes) /
                                      Math.max(1, slot.durationMinutes)) *
                                      100
                                  )
                                )
                              : 0;

                            const hasRichDesc =
                              slotWidthPx >= 150 &&
                              slot.isRealtimeEpg &&
                              slot.description &&
                              !slot.description.startsWith('Original ');

                            return (
                              <div
                                key={slot.id}
                                style={{
                                  left: `${slotLeftPx}px`,
                                  width: `${slotWidthPx}px`,
                                }}
                                className="absolute top-0 bottom-0 p-[4px]"
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isUpcoming) {
                                      setInspectSlot({
                                        channel: ch,
                                        slot,
                                        isUpcoming: true,
                                      });
                                    } else {
                                      onSelectProgramSlot(ch, slot, isLiveSlot);
                                    }
                                  }}
                                  className={`relative w-full h-full overflow-hidden rounded-[13px] px-2.5 py-2 text-left flex flex-col justify-between transition-all active:scale-[0.985] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--md-primary)] ${
                                    isPlayingThisSlot
                                      ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] ring-1 ring-[var(--md-primary)]/75 shadow-xs'
                                      : isLiveSlot
                                        ? 'bg-[var(--md-surface)] dark:bg-[#1E1A1B] text-[var(--md-on-surface)] ring-1 ring-[var(--md-outline-variant)]/90 shadow-[0_1px_3px_rgba(0,0,0,0.04)] hover:ring-[var(--md-primary)]/50'
                                        : isPastCatchup
                                          ? 'bg-[var(--md-surface-container)]/70 hover:bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)]/90 border border-[var(--md-outline-variant)]/45'
                                          : 'bg-[var(--md-surface-container-low)] hover:bg-[var(--md-surface-container)] text-[var(--md-on-surface)]/85 border border-[var(--md-outline-variant)]/55'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center justify-between gap-1.5">
                                      <span
                                        className={`font-display text-[12px] sm:text-[12.5px] font-bold truncate leading-snug ${
                                          isPlayingThisSlot
                                            ? 'text-[var(--md-on-primary-container)]'
                                            : 'text-[var(--md-on-surface)]'
                                        }`}
                                      >
                                        {slot.title}
                                      </span>
                                      {isPlayingThisSlot ? (
                                        <Play className="w-3 h-3 fill-current text-[var(--md-primary)] shrink-0" />
                                      ) : isLiveSlot ? (
                                        <Radio className="w-3 h-3 text-[var(--md-primary)] shrink-0" />
                                      ) : isSavedRemind ? (
                                        <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                      ) : isUpcoming ? (
                                        <Bell className="w-3 h-3 text-[var(--md-on-surface-variant)]/60 shrink-0" />
                                      ) : null}
                                    </div>

                                    {hasRichDesc && (
                                      <p
                                        className={`text-[10.5px] truncate leading-tight mt-0.5 ${
                                          isPlayingThisSlot
                                            ? 'text-[var(--md-on-primary-container)]/75'
                                            : 'text-[var(--md-on-surface-variant)]'
                                        }`}
                                      >
                                        {slot.description}
                                      </p>
                                    )}
                                  </div>

                                  <div
                                    className={`flex items-center justify-between gap-1.5 text-[10.5px] font-mono-tabular truncate ${
                                      isPlayingThisSlot
                                        ? 'text-[var(--md-on-primary-container)]/85'
                                        : 'text-[var(--md-on-surface-variant)]'
                                    }`}
                                  >
                                    <span className="truncate">
                                      {formatCompactTimeRange(
                                        slot.startMinutes,
                                        slotEnd
                                      )}
                                      {isLiveSlot && (
                                        <span className="font-sans font-semibold text-[var(--md-primary)]">
                                          {' '}
                                          ·{' '}
                                          {isPlayingThisSlot
                                            ? 'Watching'
                                            : `${remainingMins}m left`}
                                        </span>
                                      )}
                                      {isPastCatchup && !isLiveSlot && (
                                        <span className="font-sans">
                                          {' '}
                                          · Catch-Up
                                        </span>
                                      )}
                                      {isUpcoming && (
                                        <span
                                          className={`font-sans ${
                                            isSavedRemind
                                              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                              : ''
                                          }`}
                                        >
                                          {' '}
                                          · {isSavedRemind ? 'Saved' : 'Remind'}
                                        </span>
                                      )}
                                    </span>
                                  </div>

                                  {/* Flush Razor-Thin Progress Hairline on Live Slots */}
                                  {isLiveSlot && (
                                    <div className="absolute inset-x-0 bottom-0 h-[3px] bg-black/8 dark:bg-white/12">
                                      <div
                                        style={{ width: `${liveProgressPct}%` }}
                                        className="h-full bg-[var(--md-primary)]"
                                      />
                                    </div>
                                  )}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}

                    {bottomSpacerH > 0 && (
                      <div
                        style={{ height: `${bottomSpacerH}px` }}
                        aria-hidden="true"
                      />
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Upcoming Show Details & Reminder Bottom Sheet */}
      {inspectSlot && (
        <div
          onClick={() => setInspectSlot(null)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-sheet w-full sm:max-w-md rounded-t-[28px] sm:rounded-[28px] p-5 text-[var(--md-on-surface)]"
          >
            <div className="w-10 h-1.5 rounded-full bg-[var(--md-outline)]/35 mx-auto mb-4 sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <ChannelLogoTile
                  channel={inspectSlot.channel}
                  size="sm"
                  showName={false}
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--md-on-surface-variant)] truncate">
                    {inspectSlot.channel.name} · {inspectSlot.channel.language}
                  </p>
                  <h3 className="font-display text-base font-extrabold text-[var(--md-on-surface)] leading-snug">
                    {inspectSlot.slot.title}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectSlot(null)}
                aria-label="Close show details"
                className="m3-pressable w-9 h-9 rounded-full bg-[var(--md-surface-container-high)] flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="mt-3 text-xs font-mono-tabular text-[var(--md-on-surface-variant)]">
              {selectedDayMeta.fullLabel} ·{' '}
              {formatCompactTimeRange(
                inspectSlot.slot.startMinutes,
                inspectSlot.slot.startMinutes + inspectSlot.slot.durationMinutes
              )}{' '}
              · {inspectSlot.slot.durationMinutes} min
              {inspectSlot.slot.isRealtimeEpg ? ' · Verified EPG' : ''}
            </p>

            <p className="mt-2.5 text-sm text-[var(--md-on-surface)]/85 leading-relaxed">
              {inspectSlot.slot.description}
            </p>

            <div className="mt-5 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onToggleWatchlist(inspectSlot.channel, inspectSlot.slot);
                }}
                className={`m3-pressable flex-1 h-11 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  isInWatchlist(inspectSlot.slot.title)
                    ? 'bg-emerald-600/15 border border-emerald-600/35 text-emerald-700 dark:text-emerald-300'
                    : 'bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)]'
                }`}
              >
                {isInWatchlist(inspectSlot.slot.title) ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Reminder Saved</span>
                  </>
                ) : (
                  <>
                    <Bell className="w-4 h-4" />
                    <span>Remind Me</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetCh = inspectSlot.channel;
                  setInspectSlot(null);
                  onSelectChannel(targetCh);
                }}
                className="m3-pressable flex-1 h-11 rounded-full bg-[var(--md-primary)] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Watch Live Now</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Filters Material 3 Expressive Bottom Sheet */}
      {filterSheetOpen && (
        <div
          onClick={() => setFilterSheetOpen(false)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-sheet w-full sm:max-w-lg rounded-t-[32px] sm:rounded-[32px] p-5 sm:p-6 max-h-[85vh] overflow-y-auto no-scrollbar text-[var(--md-on-surface)]"
          >
            <div className="w-10 h-1.5 rounded-full bg-[var(--md-outline)]/35 mx-auto mb-4 sm:hidden" />

            <div className="flex items-center justify-between mb-5">
              <h2 className="font-display text-lg font-extrabold text-[var(--md-on-surface)]">
                Filter {channels.length.toLocaleString()} Channels
              </h2>
              <button
                type="button"
                onClick={() => setFilterSheetOpen(false)}
                aria-label="Close filters"
                className="m3-pressable w-9 h-9 rounded-full bg-[var(--md-surface-container-high)] hover:bg-[var(--md-surface-container-highest)] flex items-center justify-center text-[var(--md-on-surface)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mb-5">
              <h3 className="text-xs font-bold text-[var(--md-on-surface-variant)] mb-2.5">
                Access &amp; Stream Type
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                {(['all', 'free', 'premium'] as const).map((tier) => {
                  const active = tierFilter === tier;
                  return (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => setTierFilter(tier)}
                      className={`m3-pressable min-h-[38px] px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                        active
                          ? 'bg-[var(--md-primary)] text-white'
                          : 'bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)] text-[var(--md-on-surface)]'
                      }`}
                    >
                      {tier === 'premium' && <Crown className="w-3.5 h-3.5" />}
                      <span className="capitalize">
                        {tier === 'all' ? 'All Tiers' : tier}
                      </span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setDirectOnly((d) => !d)}
                  className={`m3-pressable min-h-[38px] px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                    directOnly
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)] text-[var(--md-on-surface)]'
                  }`}
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>Direct Feeds Only</span>
                </button>
              </div>
            </div>

            <div className="mb-5">
              <h3 className="text-xs font-bold text-[var(--md-on-surface-variant)] mb-2.5">
                Languages
              </h3>
              <div className="flex flex-wrap gap-2">
                {ALL_LANGUAGES.map((lang) => {
                  const active = selectedLanguages.includes(lang);
                  return (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => toggleLanguage(lang)}
                      className={`m3-pressable min-h-[38px] px-4 rounded-full text-xs font-bold transition-colors ${
                        active
                          ? 'bg-[var(--md-primary)] text-white'
                          : 'bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)] text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-high)]'
                      }`}
                    >
                      {lang}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mb-6">
              <h3 className="text-xs font-bold text-[var(--md-on-surface-variant)] mb-2.5">
                Categories
              </h3>
              <div className="flex flex-wrap gap-2">
                {ALL_GENRES.map((genre) => {
                  const active = selectedGenres.includes(genre);
                  return (
                    <button
                      key={genre}
                      type="button"
                      onClick={() => toggleGenre(genre)}
                      className={`m3-pressable min-h-[38px] px-4 rounded-full text-xs font-bold transition-colors ${
                        active
                          ? 'bg-[var(--md-primary)] text-white'
                          : 'bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)] text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-high)]'
                      }`}
                    >
                      {genre}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-3 pt-3 border-t border-[var(--md-outline-variant)]">
              <button
                type="button"
                onClick={() => {
                  setSelectedLanguages([]);
                  setSelectedGenres([]);
                  setTierFilter('all');
                  setDirectOnly(false);
                }}
                className="m3-pressable flex-1 h-11 rounded-full bg-[var(--md-surface-container-high)] hover:bg-[var(--md-surface-container-highest)] text-xs font-bold text-[var(--md-on-surface)]"
              >
                Clear All
              </button>
              <button
                type="button"
                onClick={() => setFilterSheetOpen(false)}
                className="m3-pressable flex-1 h-11 rounded-full bg-[var(--md-primary)] hover:brightness-110 text-xs font-bold text-white"
              >
                Show {filteredChannels.length.toLocaleString()} Channels
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
