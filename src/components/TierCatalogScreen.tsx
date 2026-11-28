import { Play, Radio, Search, X } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ALL_GENRES,
  ALL_LANGUAGES,
  formatMinutes24h,
  getCurrentMinutesOfDay,
  getCurrentProgramForChannel,
} from '../data/channels';
import type { Channel, ChannelTier, Genre, Language } from '../types/tv';
import { ChannelLogoTile } from './ChannelLogoTile';

interface TierCatalogScreenProps {
  channels: Channel[];
  epgVersion: number;
  tier: ChannelTier;
  activeChannelId: string | null;
  onSelectChannel: (ch: Channel) => void;
}

const PAGE_SIZE = 24;

export const TierCatalogScreen: React.FC<TierCatalogScreenProps> = ({
  channels,
  epgVersion,
  tier,
  activeChannelId,
  onSelectChannel,
}) => {
  const [selectedGenre, setSelectedGenre] = useState<'All' | Genre>('All');
  const [selectedLang, setSelectedLang] = useState<'All' | Language>('All');
  const [query, setQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [tier, selectedGenre, selectedLang, query]);

  const allTierChannels = useMemo(
    () => channels.filter((c) => c.tier === tier),
    [channels, tier]
  );

  const tierChannels = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allTierChannels.filter((c) => {
      if (selectedGenre !== 'All' && c.genre !== selectedGenre) return false;
      if (selectedLang !== 'All' && c.language !== selectedLang) return false;
      if (
        q &&
        !c.name.toLowerCase().includes(q) &&
        !c.language.toLowerCase().includes(q) &&
        !c.genre.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [allTierChannels, selectedGenre, selectedLang, query]);

  const nowMinutes = getCurrentMinutesOfDay();
  void epgVersion;

  // Lead spotlight + 4 quick-tune picks for the editorial top stage
  const spotlightChannel = tierChannels[0] || allTierChannels[0];
  const spotlightShow = spotlightChannel
    ? getCurrentProgramForChannel(spotlightChannel)
    : null;
  const quickPicks = useMemo(() => {
    if (tierChannels.length <= 1) return [];
    return tierChannels.slice(1, 5).map((ch) => ({
      channel: ch,
      slot: getCurrentProgramForChannel(ch),
    }));
  }, [tierChannels, epgVersion]);

  const gridChannels = useMemo(() => {
    const startIdx =
      !query.trim() && selectedGenre === 'All' && selectedLang === 'All'
        ? 5
        : 0;
    return tierChannels.slice(startIdx, startIdx + visibleCount);
  }, [tierChannels, visibleCount, query, selectedGenre, selectedLang]);

  const hasFilters =
    query.trim().length > 0 ||
    selectedGenre !== 'All' ||
    selectedLang !== 'All';

  const remainingCount = Math.max(
    0,
    tierChannels.length -
      ((!hasFilters ? 5 : 0) + gridChannels.length)
  );

  return (
    <div className="pt-20 sm:pt-24 pb-36 max-w-7xl mx-auto px-4 sm:px-8 bg-[var(--md-surface)] app-shell-bg text-[var(--md-on-surface)] space-y-7">
      {/* 1. Editorial Free-to-Air Spotlight Stage + Quick-Tune Deck */}
      {spotlightChannel && spotlightShow && !hasFilters && (
        <section aria-label="Featured Free Broadcast">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Lead Free Live Stage (7 cols) */}
            <div className="lg:col-span-7 relative rounded-[30px] overflow-hidden bg-[#120F14] min-h-[280px] sm:min-h-[340px] flex flex-col justify-end shadow-[var(--md-shadow-elev)]">
              <img
                src={spotlightShow.thumbnail || spotlightChannel.posterImage}
                alt={spotlightShow.title}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover"
              />
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(12,10,14,0.22) 0%, rgba(12,10,14,0.28) 40%, rgba(12,10,14,0.88) 76%, rgba(12,10,14,0.96) 100%)',
                }}
              />

              <div className="relative z-10 p-5 sm:p-7">
                <div className="flex items-center gap-2 text-xs text-zinc-200 font-medium">
                  <Radio className="w-3.5 h-3.5 text-[#FF3B5C]" />
                  <span>Free Live TV</span>
                  <span aria-hidden="true" className="text-white/40">
                    ·
                  </span>
                  <span>{spotlightChannel.name}</span>
                  <span aria-hidden="true" className="text-white/40">
                    ·
                  </span>
                  <span>{spotlightChannel.language}</span>
                </div>

                <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight text-balance leading-[1.1] max-w-xl">
                  {spotlightShow.title}
                </h1>

                <p className="mt-1.5 text-xs sm:text-sm text-zinc-300 line-clamp-2 max-w-lg">
                  {allTierChannels.length.toLocaleString()} free-to-air Indian
                  channels across news, movies, music, devotional, and regional
                  networks.
                </p>

                <div className="mt-4 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onSelectChannel(spotlightChannel)}
                    className="m3-pressable h-11 px-6 rounded-full bg-[var(--md-primary)] hover:brightness-110 text-white font-bold text-sm inline-flex items-center gap-2 shadow-[0_8px_24px_rgba(217,0,38,0.42)] whitespace-nowrap"
                  >
                    <Play className="w-4 h-4 fill-white" />
                    <span>Watch Free Live</span>
                  </button>
                  <span className="text-xs font-mono-tabular text-zinc-300">
                    {formatMinutes24h(spotlightShow.startMinutes)}–
                    {formatMinutes24h(
                      spotlightShow.startMinutes + spotlightShow.durationMinutes
                    )}
                  </span>
                </div>
              </div>
            </div>

            {/* Right Quick-Tune Free Picks (5 cols) */}
            <div className="lg:col-span-5 rounded-[30px] m3-card p-4 flex flex-col justify-between">
              <div className="flex items-baseline justify-between px-1 mb-3">
                <h2 className="font-display text-sm sm:text-base font-extrabold text-[var(--md-on-surface)]">
                  Popular Free Channels
                </h2>
                <span className="text-xs font-mono-tabular text-[var(--md-on-surface-variant)]">
                  {allTierChannels.length.toLocaleString()} free
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2 flex-1">
                {quickPicks.map(({ channel, slot }) => {
                  const isActive = activeChannelId === channel.id;
                  return (
                    <button
                      key={`pick-${channel.id}`}
                      type="button"
                      onClick={() => onSelectChannel(channel)}
                      className={`m3-pressable flex items-center gap-3 p-2.5 rounded-[20px] border text-left transition-colors ${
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
                      <span className="w-8 h-8 rounded-[12px] bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center shrink-0">
                        <Play className="w-3.5 h-3.5 fill-current translate-x-[1px]" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 2. Unified Filter & Search Ribbon */}
      <section aria-label="Filter Free Channels" className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[var(--md-on-surface-variant)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${allTierChannels.length.toLocaleString()} free Indian channels...`}
              className="w-full h-11 pl-10 pr-9 rounded-full bg-[var(--md-surface-container-high)] border border-[var(--md-outline-variant)] text-xs sm:text-sm text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)]/75 focus:outline-none focus:border-[var(--md-primary)]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-[var(--md-surface-container-highest)] flex items-center justify-center text-[var(--md-on-surface)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 text-xs text-[var(--md-on-surface-variant)]">
            <span className="font-mono-tabular font-semibold">
              {tierChannels.length.toLocaleString()} channels available
            </span>
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setSelectedGenre('All');
                  setSelectedLang('All');
                  setQuery('');
                }}
                className="font-bold text-[var(--md-primary)] hover:underline whitespace-nowrap"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Interactive Category Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(['All', ...ALL_GENRES] as const).map((g) => {
            const active = selectedGenre === g;
            return (
              <button
                key={g}
                type="button"
                onClick={() => setSelectedGenre(g)}
                className={`m3-pressable h-9 px-3.5 rounded-full text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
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

        {/* Interactive Language Selector */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(['All', ...ALL_LANGUAGES] as const).map((lang) => {
            const active = selectedLang === lang;
            return (
              <button
                key={lang}
                type="button"
                onClick={() => setSelectedLang(lang)}
                className={`m3-pressable h-8 px-3.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] font-bold'
                    : 'bg-[var(--md-surface-container-low)] border border-[var(--md-outline-variant)] text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                }`}
              >
                {lang === 'All' ? 'All Languages' : lang}
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Redesigned Clean Broadcast Grid */}
      {tierChannels.length === 0 ? (
        <div className="p-10 rounded-[28px] m3-card text-center">
          <p className="text-sm font-bold text-[var(--md-on-surface)]">
            No free channels match your current filter
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedGenre('All');
              setSelectedLang('All');
              setQuery('');
            }}
            className="m3-pressable mt-3 h-10 px-5 rounded-full bg-[var(--md-primary)] text-xs font-bold text-white"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {gridChannels.map((ch) => {
              const nowShow = getCurrentProgramForChannel(ch);
              const active = activeChannelId === ch.id;
              const elapsed = Math.max(0, nowMinutes - nowShow.startMinutes);
              const pct = Math.min(
                100,
                Math.max(
                  8,
                  (elapsed / Math.max(1, nowShow.durationMinutes)) * 100
                )
              );

              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => onSelectChannel(ch)}
                  className={`card-virtual m3-pressable group text-left rounded-[26px] overflow-hidden border focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--md-primary)] ${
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
                      <span className="w-9 h-9 rounded-[13px] liquid-glass-btn flex items-center justify-center text-white group-hover:bg-[var(--md-primary)] transition-colors shrink-0">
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

                  <div className="p-3.5 flex items-center gap-3">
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

          {remainingCount > 0 && (
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                onClick={() => setVisibleCount((v) => v + PAGE_SIZE)}
                className="m3-pressable h-11 px-6 rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] text-xs sm:text-sm font-bold"
              >
                Load More Free Channels ({remainingCount.toLocaleString()}{' '}
                remaining)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
