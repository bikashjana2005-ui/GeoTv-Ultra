import { Flame, Play } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { TRENDING_CATEGORIES, TRENDING_ITEMS } from '../data/channels';
import type { Channel, TrendingCategory, TrendingItem } from '../types/tv';
import { ChannelLogoTile } from './ChannelLogoTile';

interface TrendingScreenProps {
  channels: Channel[];
  onPlayTrendingItem: (item: TrendingItem, channel: Channel) => void;
}

export const TrendingScreen: React.FC<TrendingScreenProps> = ({
  channels,
  onPlayTrendingItem,
}) => {
  const [selectedCategory, setSelectedCategory] =
    useState<TrendingCategory>('All Genres');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const filteredItems = useMemo(() => {
    if (selectedCategory === 'All Genres') return TRENDING_ITEMS;
    return TRENDING_ITEMS.filter((item) => item.category === selectedCategory);
  }, [selectedCategory]);

  return (
    <div className="pt-20 sm:pt-24 pb-28 max-w-7xl mx-auto px-4 sm:px-8">
      <div className="mb-4">
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
          Trending Across India
        </h1>
        <p className="text-xs sm:text-sm text-[#9CA3AF] mt-1">
          Most-watched live broadcasts & highlights streaming smoothly at 144p with sound
        </p>
      </div>

      {/* Horizontal Scrollable Genre Filter Chips */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-5 -mx-4 px-4 sm:mx-0 sm:px-0">
        {TRENDING_CATEGORIES.map((category) => {
          const active = selectedCategory === category;
          return (
            <button
              key={category}
              type="button"
              onClick={() => setSelectedCategory(category)}
              className={`min-h-[40px] px-4 rounded-full text-xs sm:text-sm font-semibold transition-all whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#D90026] text-white shadow-[0_6px_20px_rgba(217,0,38,0.42)]'
                  : 'bg-[#18181B] border border-white/12 text-zinc-300 hover:text-white hover:border-white/25'
              }`}
            >
              {category}
            </button>
          );
        })}
      </div>

      {/* Responsive Widescreen 16:9 Trending Feed */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {filteredItems.map((item) => {
          const channel =
            channels.find((c) => c.id === item.channelId) || channels[0];

          return (
            <article
              key={item.id}
              onClick={() => onPlayTrendingItem(item, channel)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onPlayTrendingItem(item, channel);
                }
              }}
              className="card-virtual group rounded-2xl bg-[#18181B] border border-white/10 hover:border-white/25 overflow-hidden cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D90026]"
            >
              <div className="relative aspect-video bg-[#0A0A0C] overflow-hidden">
                {!brokenImages[item.id] ? (
                  <img
                    src={item.thumbnail}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    decoding="async"
                    onError={() =>
                      setBrokenImages((prev) => ({ ...prev, [item.id]: true }))
                    }
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                  />
                ) : (
                  <div
                    className="w-full h-full flex items-center justify-center"
                    style={{
                      background: `linear-gradient(135deg, ${channel.accentFrom}44, #0A0A0C)`,
                    }}
                  >
                    <span className="font-display text-lg font-bold text-white">
                      {channel.name}
                    </span>
                  </div>
                )}

                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'linear-gradient(180deg, rgba(10,10,12,0.06) 40%, rgba(10,10,12,0.78) 100%)',
                  }}
                />

                <div
                  title={
                    item.isLive
                      ? 'Live Trending Broadcast'
                      : 'Trending Catch-Up'
                  }
                  className="absolute bottom-3 left-3 w-8 h-8 rounded-full bg-[#D90026] text-white flex items-center justify-center shadow-[0_0_16px_rgba(217,0,38,0.7)] border border-white/25"
                >
                  <Flame className="w-4 h-4 fill-white" />
                </div>

                <div className="absolute bottom-3 right-3 w-10 h-10 rounded-full liquid-glass-btn flex items-center justify-center text-white group-hover:bg-[#D90026] transition-colors">
                  <Play className="w-4 h-4 fill-white translate-x-0.5" />
                </div>
              </div>

              <div className="p-4 flex items-center gap-3.5">
                <ChannelLogoTile
                  channel={channel}
                  size="sm"
                  showName={false}
                />
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-base font-bold text-white leading-snug line-clamp-1 group-hover:text-white">
                    {item.title}
                  </h2>
                  <p className="text-xs text-[#9CA3AF] mt-1 font-mono-tabular truncate">
                    {channel.name} · {item.airTimeLabel}
                  </p>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
