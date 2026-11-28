export type NavTab = 'home' | 'livetv' | 'search' | 'settings';

export type Language =
  | 'Hindi'
  | 'English'
  | 'Bengali'
  | 'Tamil'
  | 'Telugu'
  | 'Bhojpuri'
  | 'Punjabi'
  | 'Marathi';

export type Genre =
  | 'Entertainment'
  | 'News'
  | 'Movies'
  | 'Sports'
  | 'Music'
  | 'Kids'
  | 'Devotional'
  | 'Business'
  | 'Infotainment'
  | 'Lifestyle';

export type QualityOption = '144p' | 'Auto' | '320p' | '240p' | 'Data Saver';

export type StreamMode = 'live-144p' | 'audio-saver' | 'zero-data';

export type ThemeMode = 'dark' | 'light';

export type TrendingCategory =
  | 'All Genres'
  | 'Drama'
  | 'Chartbusters'
  | 'News'
  | 'Reality'
  | 'Movies';

export type ChannelTier = 'free' | 'premium';

export interface Channel {
  id: string;
  epgId?: string;
  number: number;
  name: string;
  shortName: string;
  logoText: string;
  logoSub?: string;
  logoUrl?: string;
  accentFrom: string;
  accentTo: string;
  language: Language;
  audioTracks: Language[];
  genre: Genre;
  tier: ChannelTier;
  featuredRows: Array<'streaming' | 'entertainment' | 'news' | 'sports'>;
  posterImage: string;
  defaultStreamUrl: string;
  backupStreamUrl?: string;
  hasDirectStream?: boolean;
  needsProxy?: boolean;
  strictOriginalRelay?: boolean;
  originalBroadcaster?: string;
  tagline: string;
}

export interface ProgramSlot {
  id: string;
  channelId: string;
  dayOffset: number; // 0 = Today, -1..-7 = past 7 days catch-up
  title: string;
  genre: Genre;
  rating: 'U' | 'U/A 7+' | 'U/A 13+' | 'U/A 16+';
  startMinutes: number; // 0..1440
  durationMinutes: number;
  description: string;
  thumbnail: string;
  trendingCategory: Exclude<TrendingCategory, 'All Genres'>;
  isRealtimeEpg?: boolean;
}

export interface RealtimeEpgStatus {
  state: 'idle' | 'syncing' | 'ready' | 'error';
  channelsWithEpg: number;
  totalProgrammes: number;
  lastSyncedAt: number | null;
}

export interface HeroSlide {
  id: string;
  title: string;
  channelId: string;
  networkBadge: string;
  metadataLine: string;
  description: string;
  image: string;
  tier: ChannelTier;
}

export interface TrendingItem {
  id: string;
  title: string;
  channelId: string;
  category: Exclude<TrendingCategory, 'All Genres'>;
  thumbnail: string;
  airTimeLabel: string;
  durationMins: number;
  rating: string;
  isLive: boolean;
}

export interface WatchlistEntry {
  id: string;
  title: string;
  channelId: string;
  channelName: string;
  scheduleLabel: string;
  savedAt: number;
}

export interface WatchHistoryEntry {
  id: string;
  channelId: string;
  channelName: string;
  programTitle: string;
  language: Language;
  genre: Genre;
  logoUrl?: string;
  watchedAt: number;
}

export interface UserPreferences {
  themeMode: ThemeMode;
  preferredLanguages: Language[];
  force144pLock: boolean;
  selectedQuality: QualityOption;
  streamMode: StreamMode;
  audioLanguage: Language;
  lowEndMode: boolean;
  liquidGlassMode: boolean;
  saveWatchHistory: boolean;
  offlineEpgCachedAt: number | null;
  customStreams: Record<string, string>;
}

export interface StreamStats {
  activeMode: 'hls-live' | 'audio-saver' | 'zero-data';
  resolutionLabel: string;
  bitrateKbps: number;
  sessionBytes: number;
  status: 'connecting' | 'live' | 'recovering' | 'zero-data';
  hasAudio: boolean;
}

export interface ActivePlayback {
  channelId: string;
  program: ProgramSlot;
  isLive: boolean;
  isPlaying: boolean;
  isMuted: boolean;
  customUrl?: string;
}

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  artworkUrl: string;
  audioUrl: string;
  durationMs: number;
  releaseYear?: string;
  isFullTrack?: boolean;
}
