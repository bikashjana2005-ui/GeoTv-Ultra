import { CHANNELS, IMG_ASSETS, getChannelScheduleForDay } from '../data/channels';
import type {
  UserPreferences,
  WatchHistoryEntry,
  WatchlistEntry,
} from '../types/tv';

const PREFS_KEY = 'geotv_ultra_prefs_v2';
const WATCHLIST_KEY = 'geotv_ultra_watchlist_v1';
const WATCH_HISTORY_KEY = 'geotv_ultra_watch_history_v1';
const SEARCH_HISTORY_KEY = 'geotv_ultra_search_history_v1';
const EPG_SNAPSHOT_KEY = 'geotv_ultra_offline_epg_v1';
const MEDIA_CACHE_NAME = 'geotv-ultra-offline-assets-v1';

export function detectLowEndDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const cores = navigator.hardwareConcurrency || 8;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory || 8;
  const conn = (
    navigator as unknown as {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  const saveData = Boolean(conn?.saveData);
  const slowNet =
    conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g';
  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return cores <= 4 || mem <= 4 || saveData || slowNet || reducedMotion;
}

export function getDefaultPreferences(): UserPreferences {
  return {
    themeMode: 'dark',
    preferredLanguages: ['Hindi', 'English'],
    force144pLock: true,
    selectedQuality: '144p',
    streamMode: 'live-144p',
    audioLanguage: 'Hindi',
    lowEndMode: detectLowEndDevice(),
    liquidGlassMode: false,
    saveWatchHistory: true,
    offlineEpgCachedAt: null,
    customStreams: {},
  };
}

export function loadPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return getDefaultPreferences();
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      ...getDefaultPreferences(),
      ...parsed,
      themeMode: parsed.themeMode === 'light' ? 'light' : 'dark',
      force144pLock: parsed.force144pLock ?? true,
      selectedQuality: parsed.selectedQuality ?? '144p',
      streamMode: parsed.streamMode ?? 'live-144p',
      liquidGlassMode: Boolean(parsed.liquidGlassMode),
      saveWatchHistory: parsed.saveWatchHistory ?? true,
    };
  } catch {
    return getDefaultPreferences();
  }
}

export function savePreferences(prefs: UserPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Storage quota exceeded — fail gracefully
  }
}

export function loadWatchlist(): WatchlistEntry[] {
  try {
    const raw = localStorage.getItem(WATCHLIST_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as WatchlistEntry[];
  } catch {
    return [];
  }
}

export function saveWatchlist(entries: WatchlistEntry[]): void {
  try {
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify(entries));
  } catch {
    // Fail gracefully
  }
}

export function loadWatchHistory(): WatchHistoryEntry[] {
  try {
    const raw = localStorage.getItem(WATCH_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WatchHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveWatchHistory(entries: WatchHistoryEntry[]): void {
  try {
    localStorage.setItem(WATCH_HISTORY_KEY, JSON.stringify(entries.slice(0, 40)));
  } catch {
    // Fail gracefully
  }
}

export function loadSearchHistory(): string[] {
  try {
    const raw = localStorage.getItem(SEARCH_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string')
      : [];
  } catch {
    return [];
  }
}

export function saveSearchHistory(queries: string[]): void {
  try {
    localStorage.setItem(
      SEARCH_HISTORY_KEY,
      JSON.stringify(queries.slice(0, 14))
    );
  } catch {
    // Fail gracefully
  }
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return 'Yesterday';
  return `${diffDay}d ago`;
}

export function formatBytesCompact(bytes: number): string {
  if (bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface OfflineCacheStats {
  epgCachedAt: number | null;
  cachedProgramCount: number;
  cachedAssetCount: number;
  estimatedSizeKB: number;
}

export async function cacheAllOfflineData(): Promise<OfflineCacheStats> {
  const days = [0, -1, -2, -3, -4, -5, -6, -7];
  const snapshot: Record<string, number> = {};
  let totalPrograms = 0;

  for (const channel of CHANNELS) {
    for (const day of days) {
      const slots = getChannelScheduleForDay(channel, day);
      totalPrograms += slots.length;
    }
    snapshot[channel.id] = days.length;
  }

  const now = Date.now();
  const payload = JSON.stringify({
    cachedAt: now,
    channelCount: CHANNELS.length,
    totalPrograms,
    channels: CHANNELS.map((c) => ({
      id: c.id,
      name: c.name,
      language: c.language,
      genre: c.genre,
      tier: c.tier,
    })),
    snapshot,
  });

  try {
    localStorage.setItem(EPG_SNAPSHOT_KEY, payload);
  } catch {
    // Fallback cleanly
  }

  let cachedAssets = 0;
  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cache = await caches.open(MEDIA_CACHE_NAME);
      const urls = Object.values(IMG_ASSETS);
      await Promise.allSettled(
        urls.map(async (url) => {
          const existing = await cache.match(url);
          if (!existing) {
            await cache.add(url);
          }
          cachedAssets += 1;
        })
      );
    } catch {
      // Cache API unavailable in restricted context
    }
  }

  return {
    epgCachedAt: now,
    cachedProgramCount: totalPrograms,
    cachedAssetCount: cachedAssets || Object.values(IMG_ASSETS).length,
    estimatedSizeKB: Math.round(payload.length / 1024) + cachedAssets * 48,
  };
}

export async function getOfflineCacheStats(): Promise<OfflineCacheStats> {
  let epgCachedAt: number | null = null;
  let cachedProgramCount = 0;
  let payloadKB = 0;

  try {
    const raw = localStorage.getItem(EPG_SNAPSHOT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        cachedAt?: number;
        totalPrograms?: number;
      };
      epgCachedAt = parsed.cachedAt ?? null;
      cachedProgramCount = parsed.totalPrograms ?? 0;
      payloadKB = Math.round(raw.length / 1024);
    }
  } catch {
    // Ignore parse errors
  }

  let cachedAssetCount = 0;
  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cache = await caches.open(MEDIA_CACHE_NAME);
      const keys = await cache.keys();
      cachedAssetCount = keys.length;
    } catch {
      // Ignore
    }
  }

  return {
    epgCachedAt,
    cachedProgramCount,
    cachedAssetCount,
    estimatedSizeKB: payloadKB + cachedAssetCount * 48,
  };
}

export async function clearOfflineCache(): Promise<void> {
  try {
    localStorage.removeItem(EPG_SNAPSHOT_KEY);
  } catch {
    // Ignore
  }
  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      await caches.delete(MEDIA_CACHE_NAME);
    } catch {
      // Ignore
    }
  }
}
