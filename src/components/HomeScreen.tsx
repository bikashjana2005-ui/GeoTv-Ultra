import {
  Baby,
  Bookmark,
  Briefcase,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Coffee,
  Compass,
  Film,
  LayoutGrid,
  List,
  Music,
  Newspaper,
  Play,
  Radio,
  Sparkles,
  Trophy,
  Tv,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ALL_GENRES,
  ALL_LANGUAGES,
  HERO_SLIDES,
  formatMinutes24h,
  getCurrentMinutesOfDay,
  getCurrentProgramForChannel,
} from '../data/channels';
import type {
  Channel,
  Genre,
  HeroSlide,
  Language,
  RealtimeEpgStatus,
  TrendingItem,
  WatchHistoryEntry,
} from '../types/tv';
import { formatRelativeTime } from '../utils/offlineCache';
import { ChannelLogoTile } from './ChannelLogoTile';

interface HomeScreenProps {
  channels: Channel[];
  epgStatus: RealtimeEpgStatus;
  epgVersion: number;
  activeChannelId: string | null;
  lowEndMode: boolean;
  watchHistory?: WatchHistoryEntry[];
  isInWatchlist: (title: string) => boolean;
  onSelectChannel: (channel: Channel) => void;
  onPlayTrendingItem: (item: TrendingItem, channel: Channel) => void;
  onToggleWatchlist: (slide: HeroSlide, channel: Channel) => void;
  onClearWatchHistory?: () => void;
  onOpenCategoryInLiveTV: (genre: Genre | null) => void;
  onOpenLanguageInLiveTV: (language: Language) => void;
}

const CATEGORY_ICONS: Record<Genre, React.FC<{ className?: string }>> = {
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

function computeProgress(
  startMinutes: number,
  durationMinutes: number,
  nowMinutes: number
): { progressPct: number; minsLeft: number } {
  const safeDuration = Math.max(1, durationMinutes);
  const elapsed = Math.max(0, nowMinutes - startMinutes);
  const progressPct = Math.min(100, Math.max(6, (elapsed / safeDuration) * 100));
  const minsLeft = Math.max(1, Math.round(safeDuration - elapsed));
  return { progressPct, minsLeft };
}

/**
 * Zero-CLS Broadcast Artwork Renderer:
 * Reserves exact geometry via CSS aspect ratio + intrinsic dimensions, renders a
 * channel-tinted gradient backdrop immediately, fades image in smoothly on decode,
 * and falls back gracefully if any poster fails to load.
 */
interface BroadcastArtworkProps {
  src: string;
  alt: string;
  accentFrom: string;
  accentTo: string;
  priority?: boolean;
  className?: string;
}

const BroadcastArtwork: React.FC<BroadcastArtworkProps> = React.memo(
  ({ src, alt, accentFrom, accentTo, priority = false, className = '' }) => {
    const [loaded, setLoaded] = useState(false);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
      setLoaded(false);
      setFailed(false);
    }, [src]);

    return (
      <div
        className="absolute inset-0 overflow-hidden bg-[#120F16] [contain:layout_paint]"
        style={{
          background: `radial-gradient(circle at 25% 20%, ${accentFrom}52, transparent 70%), linear-gradient(155deg, ${accentFrom}28 0%, ${accentTo}1A 45%, #110E15 100%)`,
        }}
      >
        {src && !failed && (
          <img
            src={src}
            alt={alt}
            width={640}
            height={360}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            fetchPriority={priority ? 'high' : 'auto'}
            referrerPolicy="no-referrer"
            onLoad={() => setLoaded(true)}
            onError={() => setFailed(true)}
            className={`w-full h-full object-cover object-center transition-opacity duration-300 ${
              loaded ? 'opacity-100' : 'opacity-0'
            } ${className}`}
          />
        )}
      </div>
    );
  }
);
BroadcastArtwork.displayName = 'BroadcastArtwork';

export const HomeScreen: React.FC<HomeScreenProps> = ({
  channels,
  epgStatus,
  epgVersion,
  activeChannelId,
  lowEndMode,
  watchHistory = [],
  isInWatchlist,
  onSelectChannel,
  onToggleWatchlist,
  onClearWatchHistory,
  onOpenCategoryInLiveTV,
  onOpenLanguageInLiveTV,
}) => {
  const [heroIdx, setHeroIdx] = useState(0);
  const [activeCategory, setActiveCategory] = useState<'All' | Genre>('All');
  const [activeLanguage, setActiveLanguage] = useState<Language>('Hindi');
  const [onAirLayout, setOnAirLayout] = useState<'grid' | 'lineup'>('grid');
  const [expandNetworks, setExpandNetworks] = useState(false);

  useEffect(() => {
    if (lowEndMode) return;
    const timer = window.setInterval(() => {
      setHeroIdx((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 7500);
    return () => window.clearInterval(timer);
  }, [lowEndMode]);

  const nowMinutes = getCurrentMinutesOfDay();
  void epgVersion;

  // Spotlight broadcast items enriched with real-time EPG schedules
  const spotlightDeck = useMemo(() => {
    return HERO_SLIDES.map((slide) => {
      const ch = channels.find((c) => c.id === slide.channelId) || channels[0];
      const slot = getCurrentProgramForChannel(ch);
      const { progressPct, minsLeft } = computeProgress(
        slot.startMinutes,
        slot.durationMinutes,
        nowMinutes
      );
      return { slide, channel: ch, slot, progressPct, minsLeft };
    });
  }, [channels, nowMinutes, epgVersion]);

  const activeDeckItem = spotlightDeck[heroIdx] || spotlightDeck[0];
  const saved = isInWatchlist(activeDeckItem.slot.title);

  // Recently watched resume items
  const recentHistoryItems = useMemo(() => {
    if (!watchHistory.length) return [];
    const byId = new Map<string, Channel>();
    for (let i = 0; i < channels.length; i++) {
      byId.set(channels[i].id, channels[i]);
    }
    return watchHistory
      .slice(0, 8)
      .map((entry) => {
        const channel = byId.get(entry.channelId);
        return channel ? { entry, channel } : null;
      })
      .filter(
        (x): x is { entry: WatchHistoryEntry; channel: Channel } => x !== null
      );
  }, [watchHistory, channels]);

  // Verified live networks with official logos for the adaptive thumbnail grid
  const popularNetworks = useMemo(() => {
    return channels.filter((c) => Boolean(c.logoUrl)).slice(0, 24);
  }, [channels]);

  const visibleNetworks = expandNetworks
    ? popularNetworks
    : popularNetworks.slice(0, 12);

  // Category counts for the interactive category filter bar
  const categoryItems = useMemo(() => {
    const counts = new Map<Genre, number>();
    for (const g of ALL_GENRES) counts.set(g, 0);
    for (let i = 0; i < channels.length; i++) {
      const g = channels[i].genre;
      counts.set(g, (counts.get(g) || 0) + 1);
    }
    return ALL_GENRES.map((genre) => ({
      genre,
      icon: CATEGORY_ICONS[genre],
      count: counts.get(genre) || 0,
    }));
  }, [channels]);

  // On Air Now channels for the adaptive broadcast grid / lineup
  const liveWallChannels = useMemo(() => {
    const filtered =
      activeCategory === 'All'
        ? channels
        : channels.filter((c) => c.genre === activeCategory);
    return filtered.slice(0, 8).map((ch) => {
      const slot = getCurrentProgramForChannel(ch);
      const { progressPct, minsLeft } = computeProgress(
        slot.startMinutes,
        slot.durationMinutes,
        nowMinutes
      );
      return { channel: ch, slot, progressPct, minsLeft };
    });
  }, [channels, activeCategory, nowMinutes, epgVersion]);

  // Regional language counts & live channels for active language
  const languageCounts = useMemo(() => {
    const map: Record<Language, number> = {
      Hindi: 0,
      English: 0,
      Bengali: 0,
      Tamil: 0,
      Telugu: 0,
      Bhojpuri: 0,
      Punjabi: 0,
      Marathi: 0,
    };
    for (let i = 0; i < channels.length; i++) {
      const l = channels[i].language;
      if (l in map) map[l] += 1;
    }
    return ALL_LANGUAGES.map((lang) => ({ language: lang, count: map[lang] }));
  }, [channels]);

  const regionalChannels = useMemo(() => {
    return channels
      .filter((c) => c.language === activeLanguage)
      .slice(0, 8)
      .map((ch) => {
        const slot = getCurrentProgramForChannel(ch);
        const { progressPct } = computeProgress(
          slot.startMinutes,
          slot.durationMinutes,
          nowMinutes
        );
        return { channel: ch, slot, progressPct };
      });
  }, [channels, activeLanguage, nowMinutes, epgVersion]);

  return (
    <div className="pt-[70px] sm:pt-20 pb-36 bg-[var(--md-surface)] app-shell-bg text-[var(--md-on-surface)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-8 space-y-8 sm:space-y-10">
        {/* 1. Adaptive Cinema Spotlight Stage (Aspect-Locked Zero-CLS Frame) + 4-Up Switcher Grid */}
        <section aria-label="Featured Live Broadcast" className="space-y-3">
          <div className="relative rounded-[28px] overflow-hidden bg-[#110E14] aspect-[4/4.3] sm:aspect-[16/9] lg:aspect-[21/9] min-h-[340px] max-h-[470px] w-full flex flex-col justify-between shadow-[var(--md-shadow-elev)] ring-1 ring-black/10 dark:ring-white/10">
            <BroadcastArtwork
              src={activeDeckItem.slide.image}
              alt={activeDeckItem.slot.title}
              accentFrom={activeDeckItem.channel.accentFrom}
              accentTo={activeDeckItem.channel.accentTo}
              priority
            />

            {/* Measured Multi-Stop Scrim for >= 7:1 Text Legibility */}
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'linear-gradient(180deg, rgba(10,9,14,0.62) 0%, rgba(10,9,14,0.18) 38%, rgba(10,9,14,0.8) 74%, rgba(10,9,14,0.96) 100%)',
              }}
            />
            <div
              aria-hidden="true"
              className="hidden sm:block absolute inset-0 pointer-events-none"
              style={{
                background:
                  'linear-gradient(90deg, rgba(10,9,14,0.8) 0%, rgba(10,9,14,0.35) 48%, rgba(10,9,14,0.06) 100%)',
              }}
            />

            {/* Top Unboxed Broadcast Bar */}
            <div className="relative z-10 px-5 sm:px-8 pt-5 sm:pt-6 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {activeDeckItem.channel.logoUrl && (
                  <div className="w-7 h-7 rounded-[7px] bg-white/95 p-0.5 shrink-0 flex items-center justify-center overflow-hidden shadow-xs">
                    <img
                      src={activeDeckItem.channel.logoUrl}
                      alt=""
                      width={24}
                      height={24}
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  </div>
                )}
                <div className="flex items-center gap-2 text-xs font-semibold text-white/95 min-w-0 truncate">
                  <span className="font-bold truncate">
                    {activeDeckItem.channel.name}
                  </span>
                  <span aria-hidden="true" className="text-white/40">
                    ·
                  </span>
                  <span className="text-zinc-200 truncate">
                    {activeDeckItem.channel.genre}
                  </span>
                  <span
                    aria-hidden="true"
                    className="hidden sm:inline text-white/40"
                  >
                    ·
                  </span>
                  <span className="hidden sm:inline text-zinc-200">
                    {activeDeckItem.channel.language}
                  </span>
                </div>
              </div>

              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#FF4D6D] shrink-0 whitespace-nowrap">
                <Radio className="w-3.5 h-3.5" />
                <span>On Air</span>
              </div>
            </div>

            {/* Bottom Stage Copy, Live Progress & Primary CTA */}
            <div className="relative z-10 px-5 sm:px-8 pb-5 sm:pb-7 pt-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="max-w-xl space-y-2">
                <h1
                  className="font-display text-2xl sm:text-4xl lg:text-[42px] font-extrabold text-white tracking-tight leading-[1.06]"
                  style={{ textWrap: 'balance' }}
                >
                  {activeDeckItem.slot.title}
                </h1>

                <p className="text-xs sm:text-sm text-zinc-200/90 line-clamp-2 max-w-lg leading-relaxed">
                  {activeDeckItem.slot.description}
                </p>

                {/* Live Airtime + Subtle Progress Bar */}
                <div className="flex items-center gap-3 pt-0.5 text-xs font-mono-tabular text-zinc-200/90">
                  <span className="whitespace-nowrap">
                    {formatMinutes24h(activeDeckItem.slot.startMinutes)}–
                    {formatMinutes24h(
                      activeDeckItem.slot.startMinutes +
                        activeDeckItem.slot.durationMinutes
                    )}
                  </span>
                  <div className="w-28 sm:w-36 h-1 rounded-full bg-white/25 overflow-hidden">
                    <div
                      className="h-full bg-[#FF3B5C] rounded-full"
                      style={{ width: `${activeDeckItem.progressPct}%` }}
                    />
                  </div>
                  <span className="text-zinc-300 whitespace-nowrap">
                    {activeDeckItem.minsLeft}m left
                  </span>
                </div>

                <div className="pt-1.5 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onSelectChannel(activeDeckItem.channel)}
                    className="m3-pressable min-h-[44px] px-6 rounded-full bg-[var(--md-primary)] hover:brightness-110 text-white font-bold text-sm inline-flex items-center gap-2 shadow-[0_10px_28px_rgba(217,0,38,0.45)] whitespace-nowrap"
                  >
                    <Play className="w-4 h-4 fill-white translate-x-[0.5px]" />
                    <span>Watch Live</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onToggleWatchlist(
                        {
                          ...activeDeckItem.slide,
                          title: activeDeckItem.slot.title,
                        },
                        activeDeckItem.channel
                      )
                    }
                    aria-label={
                      saved ? 'Remove from Watchlist' : 'Save to Watchlist'
                    }
                    title={saved ? 'Saved in Watchlist' : 'Save to Watchlist'}
                    className="m3-pressable liquid-glass-btn w-11 h-11 rounded-full flex items-center justify-center text-white shrink-0"
                  >
                    {saved ? (
                      <Check className="w-5 h-5 text-emerald-300" />
                    ) : (
                      <Bookmark className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Clean Slide Switcher Bars on Desktop */}
              <div className="hidden sm:flex items-center gap-1.5 pb-1 shrink-0">
                {spotlightDeck.map((item, idx) => (
                  <button
                    key={`dot-${item.slide.id}`}
                    type="button"
                    onClick={() => setHeroIdx(idx)}
                    aria-label={`Spotlight ${item.channel.name}`}
                    className="py-2 px-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded"
                  >
                    <span
                      className={`block h-1 rounded-full transition-all duration-200 ${
                        idx === heroIdx
                          ? 'w-8 bg-white'
                          : 'w-3 bg-white/35 hover:bg-white/60'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Adaptive 4-Channel Spotlight Strip (Fixed Row Height, Zero Nested Cards) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {spotlightDeck.map((item, idx) => {
              const isCurrent = idx === heroIdx;
              const isPlayingThis = activeChannelId === item.channel.id;
              return (
                <div
                  key={`switch-${item.slide.id}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => setHeroIdx(idx)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setHeroIdx(idx);
                    }
                  }}
                  className={`group m3-pressable relative rounded-[18px] px-3 py-2.5 min-h-[76px] flex items-center gap-2.5 cursor-pointer overflow-hidden transition-colors [contain:layout_style] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--md-primary)] ${
                    isCurrent
                      ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] ring-1 ring-[var(--md-primary)]/45'
                      : 'm3-card hover:bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)]'
                  }`}
                >
                  <ChannelLogoTile
                    channel={item.channel}
                    size="sm"
                    showName={false}
                    priority
                    isActive={isPlayingThis}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold truncate leading-snug">
                      {item.channel.name}
                    </p>
                    <p
                      className={`text-[11px] truncate mt-0.5 leading-tight ${
                        isCurrent
                          ? 'text-[var(--md-on-primary-container)]/80'
                          : 'text-[var(--md-on-surface-variant)]'
                      }`}
                    >
                      {item.slot.title}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectChannel(item.channel);
                    }}
                    aria-label={`Play ${item.channel.name} live`}
                    className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${
                      isCurrent
                        ? 'bg-[var(--md-primary)] text-white'
                        : 'bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)]'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5 fill-current translate-x-[0.5px]" />
                  </button>

                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-black/5 dark:bg-white/10"
                  >
                    <div
                      className={`h-full ${
                        isCurrent
                          ? 'bg-[var(--md-primary)]'
                          : 'bg-[var(--md-primary)]/45'
                      }`}
                      style={{ width: `${item.progressPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 2. Continue Watching — Mobile Horizontal Snap Rail -> Adaptive Multi-Col Desktop Grid */}
        {recentHistoryItems.length > 0 && (
          <section
            aria-labelledby="section-recently-watched"
            className="space-y-3"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-baseline gap-2 min-w-0">
                <h2
                  id="section-recently-watched"
                  className="font-display text-lg sm:text-xl font-extrabold text-[var(--md-on-surface)] tracking-tight truncate"
                >
                  Continue Watching
                </h2>
                <span className="text-xs font-mono-tabular text-[var(--md-on-surface-variant)] shrink-0">
                  {recentHistoryItems.length}
                </span>
              </div>
              {onClearWatchHistory && (
                <button
                  type="button"
                  onClick={onClearWatchHistory}
                  className="min-h-[36px] px-2.5 text-xs font-semibold text-[var(--md-on-surface-variant)] hover:text-[var(--md-primary)] transition-colors whitespace-nowrap"
                >
                  Clear History
                </button>
              )}
            </div>

            <div className="flex md:grid md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 items-stretch gap-2.5 overflow-x-auto md:overflow-visible no-scrollbar snap-x snap-mandatory pb-1 md:pb-0 -mx-4 px-4 md:mx-0 md:px-0">
              {recentHistoryItems.map(({ entry, channel }) => {
                const isPlayingThis = activeChannelId === channel.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => onSelectChannel(channel)}
                    className={`m3-pressable shrink-0 md:shrink w-[248px] md:w-auto min-h-[76px] snap-start rounded-[20px] p-2.5 flex items-center gap-2.5 border text-left transition-colors [contain:layout_style] ${
                      isPlayingThis
                        ? 'bg-[var(--md-primary-container)]/65 border-[var(--md-primary)]'
                        : 'm3-card hover:bg-[var(--md-surface-container-high)]'
                    }`}
                  >
                    <ChannelLogoTile
                      channel={channel}
                      size="sm"
                      showName={false}
                      isActive={isPlayingThis}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[var(--md-on-surface)] truncate leading-snug">
                        {channel.name}
                      </p>
                      <p className="text-[11px] text-[var(--md-on-surface)]/80 truncate mt-0.5 leading-tight">
                        {entry.programTitle}
                      </p>
                      <p className="text-[10px] font-mono-tabular text-[var(--md-on-surface-variant)] mt-0.5 truncate inline-flex items-center gap-1">
                        <Clock className="w-2.5 h-2.5 shrink-0" />
                        <span>{formatRelativeTime(entry.watchedAt)}</span>
                      </p>
                    </div>
                    <span
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                        isPlayingThis
                          ? 'bg-[var(--md-primary)] text-white'
                          : 'bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)]'
                      }`}
                    >
                      <Play className="w-3.5 h-3.5 fill-current translate-x-[0.5px]" />
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* 3. Adaptive Quick-Zap Channel Thumbnail Grid (Auto-Fill Responsive Columns, Zero CLS) */}
        <section aria-labelledby="section-networks" className="space-y-3.5">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <h2
                id="section-networks"
                className="font-display text-lg sm:text-xl font-extrabold text-[var(--md-on-surface)] tracking-tight"
              >
                Quick-Zap Channels
              </h2>
              <p className="text-xs font-mono-tabular text-[var(--md-on-surface-variant)] mt-0.5">
                {channels.length.toLocaleString()} live Indian broadcasts
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {popularNetworks.length > 12 && (
                <button
                  type="button"
                  onClick={() => setExpandNetworks((v) => !v)}
                  className="m3-pressable min-h-[40px] px-3.5 rounded-full bg-[var(--md-surface-container)] hover:bg-[var(--md-surface-container-high)] border border-[var(--md-outline-variant)] inline-flex items-center gap-1 text-xs font-semibold text-[var(--md-on-surface)] whitespace-nowrap"
                >
                  <span>{expandNetworks ? 'Less' : 'More'}</span>
                  {expandNetworks ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenCategoryInLiveTV(null)}
                className="m3-pressable min-h-[40px] px-3.5 rounded-full bg-[var(--md-surface-container)] hover:bg-[var(--md-surface-container-high)] border border-[var(--md-outline-variant)] inline-flex items-center gap-1 text-xs font-bold text-[var(--md-on-surface)] whitespace-nowrap"
              >
                <span>Full Guide</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-[repeat(auto-fill,minmax(82px,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(102px,1fr))] gap-3 sm:gap-3.5">
            {visibleNetworks.map((ch, idx) => (
              <ChannelLogoTile
                key={`net-${ch.id}`}
                channel={ch}
                fluid
                priority={idx < 6}
                isActive={activeChannelId === ch.id}
                onClick={() => onSelectChannel(ch)}
              />
            ))}
          </div>
        </section>

        {/* 4. On Air Right Now — Adaptive Broadcast Thumbnail Grid + Compact Lineup Switcher */}
        <section aria-labelledby="section-live-wall" className="space-y-4">
          <div className="flex items-end justify-between gap-3 flex-wrap">
            <div className="min-w-0">
              <h2
                id="section-live-wall"
                className="font-display text-lg sm:text-xl font-extrabold text-[var(--md-on-surface)] tracking-tight"
              >
                {activeCategory === 'All'
                  ? 'On Air Right Now'
                  : `${activeCategory} Live`}
              </h2>
              <p className="text-xs font-mono-tabular text-[var(--md-on-surface-variant)] mt-0.5">
                {epgStatus.state === 'ready'
                  ? `${epgStatus.totalProgrammes.toLocaleString()} live EPG schedules synced`
                  : 'Real-time broadcast guide · 144p Data Saver'}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div
                role="group"
                aria-label="Broadcast grid density"
                className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)]"
              >
                <button
                  type="button"
                  onClick={() => setOnAirLayout('grid')}
                  aria-label="Visual grid view"
                  aria-pressed={onAirLayout === 'grid'}
                  className={`m3-pressable min-h-[36px] px-2.5 rounded-[9px] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    onAirLayout === 'grid'
                      ? 'bg-[var(--md-surface-container-lowest)] text-[var(--md-on-surface)] shadow-xs'
                      : 'text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Grid</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOnAirLayout('lineup')}
                  aria-label="Compact lineup view"
                  aria-pressed={onAirLayout === 'lineup'}
                  className={`m3-pressable min-h-[36px] px-2.5 rounded-[9px] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    onAirLayout === 'lineup'
                      ? 'bg-[var(--md-surface-container-lowest)] text-[var(--md-on-surface)] shadow-xs'
                      : 'text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Lineup</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  onOpenCategoryInLiveTV(
                    activeCategory === 'All' ? null : activeCategory
                  )
                }
                className="m3-pressable min-h-[40px] px-3.5 rounded-full bg-[var(--md-surface-container)] hover:bg-[var(--md-surface-container-high)] border border-[var(--md-outline-variant)] inline-flex items-center gap-1 text-xs font-bold text-[var(--md-on-surface)] whitespace-nowrap shrink-0"
              >
                <span>See All</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Interactive Category Filter Bar */}
          <div
            role="tablist"
            aria-label="Filter live channels by category"
            className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 -mx-4 px-4 sm:mx-0 sm:px-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeCategory === 'All'}
              onClick={() => setActiveCategory('All')}
              className={`m3-pressable min-h-[40px] px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                activeCategory === 'All'
                  ? 'bg-[var(--md-primary)] text-white'
                  : 'bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)] text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-high)]'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>All Live</span>
              <span className="font-mono-tabular opacity-75">
                {channels.length}
              </span>
            </button>

            {categoryItems.map(({ genre, icon: Icon, count }) => {
              if (count === 0) return null;
              const selected = activeCategory === genre;
              return (
                <button
                  key={genre}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveCategory(genre)}
                  className={`m3-pressable min-h-[40px] px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                    selected
                      ? 'bg-[var(--md-primary)] text-white'
                      : 'bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)] text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-high)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{genre}</span>
                  <span className="font-mono-tabular opacity-70">{count}</span>
                </button>
              );
            })}
          </div>

          {onAirLayout === 'grid' ? (
            /* Adaptive Aspect-Locked Visual Broadcast Grid (1 -> 2 -> 3 -> 4 Cols, Zero CLS) */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {liveWallChannels.map(
                ({ channel, slot, progressPct, minsLeft }, idx) => {
                  const isPlayingNow = activeChannelId === channel.id;
                  return (
                    <button
                      key={channel.id}
                      type="button"
                      onClick={() => onSelectChannel(channel)}
                      className={`card-virtual m3-pressable group text-left rounded-[22px] overflow-hidden border flex flex-col focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--md-primary)] ${
                        isPlayingNow
                          ? 'bg-[var(--md-primary-container)]/55 border-[var(--md-primary)]'
                          : 'm3-card hover:bg-[var(--md-surface-container-high)]'
                      }`}
                    >
                      {/* Locked 16:9 Thumbnail Frame — Zero Layout Shift */}
                      <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#120F16]">
                        <BroadcastArtwork
                          src={channel.posterImage}
                          alt={slot.title}
                          accentFrom={channel.accentFrom}
                          accentTo={channel.accentTo}
                          priority={idx < 2}
                          className="group-hover:scale-[1.03] transition-transform duration-300"
                        />
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 bg-gradient-to-t from-black/88 via-black/25 to-black/15 pointer-events-none"
                        />

                        {/* Top-Left Network Mark + Top-Right Time Left */}
                        <div className="absolute top-2.5 left-2.5 right-2.5 z-10 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {channel.logoUrl && (
                              <div className="w-7 h-7 rounded-[8px] bg-white/95 p-0.5 shrink-0 flex items-center justify-center overflow-hidden shadow-xs">
                                <img
                                  src={channel.logoUrl}
                                  alt=""
                                  width={24}
                                  height={24}
                                  loading="lazy"
                                  decoding="async"
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-contain"
                                />
                              </div>
                            )}
                            <span className="text-xs font-bold text-white truncate drop-shadow-xs">
                              {channel.name}
                            </span>
                          </div>
                          <span className="text-[10.5px] font-mono-tabular font-semibold text-zinc-200 shrink-0 drop-shadow-xs">
                            {minsLeft}m left
                          </span>
                        </div>

                        {/* Bottom-Right Floating Play Cue */}
                        <span
                          aria-hidden="true"
                          className={`absolute bottom-2.5 right-2.5 z-10 w-9 h-9 rounded-full flex items-center justify-center shadow-md transition-transform duration-200 group-hover:scale-105 ${
                            isPlayingNow
                              ? 'bg-[var(--md-primary)] text-white'
                              : 'bg-black/65 backdrop-blur-md text-white border border-white/20'
                          }`}
                        >
                          <Play className="w-3.5 h-3.5 fill-white translate-x-[0.5px]" />
                        </span>

                        {/* Flush Live Progress Hairline */}
                        <div
                          aria-hidden="true"
                          className="absolute inset-x-0 bottom-0 h-[3px] bg-white/20 z-10"
                        >
                          <div
                            className="h-full bg-[#FF3B5C]"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      </div>

                      {/* Fixed-Height Metadata Footer (Consistent Grid Row Alignment) */}
                      <div className="p-3.5 flex flex-col justify-between gap-1 flex-1 min-h-[72px]">
                        <h3
                          className={`text-sm font-bold truncate leading-snug ${
                            isPlayingNow
                              ? 'text-[var(--md-primary)]'
                              : 'text-[var(--md-on-surface)]'
                          }`}
                        >
                          {slot.title}
                        </h3>
                        <p className="text-[11px] font-mono-tabular text-[var(--md-on-surface-variant)] truncate">
                          {channel.genre} · {channel.language} ·{' '}
                          {formatMinutes24h(slot.startMinutes)}–
                          {formatMinutes24h(
                            slot.startMinutes + slot.durationMinutes
                          )}
                        </p>
                      </div>
                    </button>
                  );
                }
              )}
            </div>
          ) : (
            /* Adaptive Compact Lineup View (1 Col Mobile -> 2 Col Desktop) */
            <div className="m3-card rounded-[24px] overflow-hidden">
              <div className="grid grid-cols-1 lg:grid-cols-2 divide-y divide-[var(--md-outline-variant)] lg:divide-y-0">
                {liveWallChannels.map(({ channel, slot, progressPct }) => {
                  const isPlayingNow = activeChannelId === channel.id;
                  return (
                    <button
                      key={`line-${channel.id}`}
                      type="button"
                      onClick={() => onSelectChannel(channel)}
                      className={`group w-full flex items-center gap-3 px-3.5 sm:px-4 py-2.5 min-h-[72px] text-left transition-colors lg:border-b lg:border-[var(--md-outline-variant)] lg:odd:border-r focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--md-primary)] ${
                        isPlayingNow
                          ? 'bg-[var(--md-primary-container)]/55'
                          : 'hover:bg-[var(--md-surface-container-high)]/75'
                      }`}
                    >
                      <ChannelLogoTile
                        channel={channel}
                        size="sm"
                        showName={false}
                        isActive={isPlayingNow}
                      />

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <p
                            className={`text-sm font-bold truncate leading-snug ${
                              isPlayingNow
                                ? 'text-[var(--md-primary)]'
                                : 'text-[var(--md-on-surface)]'
                            }`}
                          >
                            {slot.title}
                          </p>
                          <span className="hidden sm:inline text-[11px] font-mono-tabular text-[var(--md-on-surface-variant)] shrink-0">
                            {formatMinutes24h(slot.startMinutes)}–
                            {formatMinutes24h(
                              slot.startMinutes + slot.durationMinutes
                            )}
                          </span>
                        </div>

                        <div className="flex items-center gap-2.5">
                          <p className="text-xs text-[var(--md-on-surface-variant)] truncate">
                            {channel.name} · {channel.language}
                          </p>
                          <div className="hidden sm:block w-16 h-1 rounded-full bg-[var(--md-surface-container-highest)] overflow-hidden shrink-0">
                            <div
                              className="h-full bg-[var(--md-primary)] rounded-full"
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      <span
                        className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${
                          isPlayingNow
                            ? 'bg-[var(--md-primary)] text-white'
                            : 'bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)]'
                        }`}
                      >
                        <Play className="w-3.5 h-3.5 fill-current translate-x-[0.5px]" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* 5. Adaptive Regional Live TV Grid (1 -> 2 -> 3 -> 4 Cols, Height-Locked Cards) */}
        <section aria-labelledby="section-regional" className="space-y-3.5">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <h2
                id="section-regional"
                className="font-display text-lg sm:text-xl font-extrabold text-[var(--md-on-surface)] tracking-tight"
              >
                Regional Live TV
              </h2>
              <p className="text-xs text-[var(--md-on-surface-variant)] mt-0.5">
                Watch original broadcasts in your language
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenLanguageInLiveTV(activeLanguage)}
              className="m3-pressable min-h-[40px] px-3.5 rounded-full bg-[var(--md-surface-container)] hover:bg-[var(--md-surface-container-high)] border border-[var(--md-outline-variant)] inline-flex items-center gap-1 text-xs font-bold text-[var(--md-on-surface)] whitespace-nowrap shrink-0"
            >
              <span>All {activeLanguage}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Filter regional TV by language"
            className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 -mx-4 px-4 sm:mx-0 sm:px-0"
          >
            {languageCounts.map(({ language, count }) => {
              if (count === 0) return null;
              const selected = activeLanguage === language;
              return (
                <button
                  key={language}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveLanguage(language)}
                  className={`m3-pressable min-h-[38px] px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                    selected
                      ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                      : 'bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)] text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                  }`}
                >
                  <span>{language}</span>
                  <span className="font-mono-tabular opacity-70">{count}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {regionalChannels.map(({ channel, slot, progressPct }) => {
              const active = activeChannelId === channel.id;
              return (
                <button
                  key={`reg-${channel.id}`}
                  type="button"
                  onClick={() => onSelectChannel(channel)}
                  className={`card-virtual group m3-pressable relative overflow-hidden flex items-center gap-3 p-3 min-h-[80px] rounded-[20px] border text-left transition-colors [contain:layout_style] ${
                    active
                      ? 'bg-[var(--md-primary-container)]/60 border-[var(--md-primary)]'
                      : 'm3-card hover:bg-[var(--md-surface-container-high)]'
                  }`}
                >
                  <ChannelLogoTile
                    channel={channel}
                    size="sm"
                    showName={false}
                    isActive={active}
                  />
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-sm font-bold truncate leading-snug ${
                        active
                          ? 'text-[var(--md-primary)]'
                          : 'text-[var(--md-on-surface)]'
                      }`}
                    >
                      {channel.name}
                    </p>
                    <p className="text-xs text-[var(--md-on-surface)]/85 truncate mt-0.5 leading-tight">
                      {slot.title}
                    </p>
                    <p className="text-[11px] font-mono-tabular text-[var(--md-on-surface-variant)] mt-0.5 truncate">
                      {channel.genre} · {formatMinutes24h(slot.startMinutes)}–
                      {formatMinutes24h(
                        slot.startMinutes + slot.durationMinutes
                      )}
                    </p>
                  </div>
                  <span
                    className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${
                      active
                        ? 'bg-[var(--md-primary)] text-white'
                        : 'bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)]'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5 fill-current translate-x-[0.5px]" />
                  </span>

                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2.5px] bg-black/5 dark:bg-white/10"
                  >
                    <div
                      className="h-full bg-[var(--md-primary)]/80"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
