import { Play, Search, X } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  TRENDING_ITEMS,
  getCurrentProgramForChannel,
} from '../data/channels';
import type { Channel, TrendingItem } from '../types/tv';
import { ChannelLogoTile } from './ChannelLogoTile';

interface SearchModalProps {
  open: boolean;
  channels: Channel[];
  onClose: () => void;
  onSelectChannel: (channel: Channel) => void;
  onSelectTrending: (item: TrendingItem, channel: Channel) => void;
}

export const SearchModal: React.FC<SearchModalProps> = ({
  open,
  channels,
  onClose,
  onSelectChannel,
  onSelectTrending,
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      const id = window.setTimeout(() => inputRef.current?.focus(), 60);
      return () => window.clearTimeout(id);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const { matchedChannels, totalMatchedChannels, matchedShows } = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return {
        matchedChannels: channels.slice(0, 12),
        totalMatchedChannels: channels.length,
        matchedShows: TRENDING_ITEMS.slice(0, 4),
      };
    }

    const chs: Channel[] = [];
    for (let i = 0; i < channels.length; i++) {
      const c = channels[i];
      if (
        c.name.toLowerCase().includes(q) ||
        c.language.toLowerCase().includes(q) ||
        c.genre.toLowerCase().includes(q) ||
        c.tagline.toLowerCase().includes(q)
      ) {
        chs.push(c);
      }
    }

    const shows = TRENDING_ITEMS.filter((item) => {
      const ch = channels.find((c) => c.id === item.channelId);
      return (
        item.title.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        ch?.name.toLowerCase().includes(q)
      );
    });

    // Cap rendered DOM results at 30 for instant search on low-end devices
    return {
      matchedChannels: chs.slice(0, 30),
      totalMatchedChannels: chs.length,
      matchedShows: shows,
    };
  }, [query, channels]);

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 flex items-start justify-center p-3 sm:p-6 pt-16 sm:pt-24"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="liquid-glass-sheet w-full max-w-2xl rounded-3xl overflow-hidden max-h-[80vh] flex flex-col"
      >
        {/* Instant Search Input */}
        <div className="flex items-center gap-3 px-4 sm:px-5 py-3.5 border-b border-white/12">
          <Search className="w-5 h-5 text-[#D90026] shrink-0" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${channels.length.toLocaleString()} Indian TV channels (Star, Zee, Sony, Aaj Tak, Sun TV...)`}
            className="flex-1 bg-transparent text-sm sm:text-base text-white placeholder:text-zinc-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div className="p-4 sm:p-5 overflow-y-auto no-scrollbar space-y-6">
          {matchedChannels.length === 0 && matchedShows.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-semibold text-white">
                No channels or shows found for &quot;{query}&quot;
              </p>
              <p className="text-xs text-zinc-400 mt-1">
                Try searching &quot;Star Plus&quot;, &quot;Zee&quot;, &quot;Colors&quot;, &quot;Aaj Tak&quot;, &quot;Sports&quot;, or &quot;Tamil&quot;.
              </p>
            </div>
          ) : (
            <>
              {matchedChannels.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                      {query
                        ? `Matching Channels (${totalMatchedChannels.toLocaleString()})`
                        : `Popular Live Channels (${channels.length.toLocaleString()} Total)`}
                    </h3>
                    {totalMatchedChannels > matchedChannels.length && (
                      <span className="text-[11px] text-zinc-500">
                        Showing top {matchedChannels.length}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {matchedChannels.map((ch) => {
                      const current = getCurrentProgramForChannel(ch);
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => {
                            onSelectChannel(ch);
                            onClose();
                          }}
                          className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/8 text-left transition-colors"
                        >
                          <ChannelLogoTile
                            channel={ch}
                            size="sm"
                            showName={false}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-white truncate">
                              {ch.name}
                            </p>
                            <p className="text-xs text-zinc-400 truncate">
                              Now: {current.title}
                            </p>
                            <p className="text-[11px] text-zinc-500 truncate">
                              {ch.language} · {ch.genre} ·{' '}
                              {ch.hasDirectStream ? 'Direct Live' : '144p'}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {matchedShows.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-3">
                    {query ? 'Matching Shows' : 'Trending Right Now'}
                  </h3>
                  <div className="space-y-2">
                    {matchedShows.map((item) => {
                      const ch =
                        channels.find((c) => c.id === item.channelId) ||
                        channels[0];
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            onSelectTrending(item, ch);
                            onClose();
                          }}
                          className="w-full flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/8 text-left transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={item.thumbnail}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-20 aspect-video rounded-lg object-cover shrink-0 bg-[#18181B]"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-white truncate">
                                {item.title}
                              </p>
                              <p className="text-xs text-zinc-400 truncate">
                                {ch.name} · {item.airTimeLabel}
                              </p>
                            </div>
                          </div>
                          <span className="w-9 h-9 rounded-full bg-[#D90026]/20 text-[#D90026] flex items-center justify-center shrink-0">
                            <Play className="w-4 h-4 fill-[#D90026] translate-x-0.5" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
