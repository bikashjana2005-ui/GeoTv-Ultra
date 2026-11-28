import {
  CHANNELS,
  GENRE_POSTER_MAP,
  registerRealtimeEpgLookup,
} from '../data/channels';
import type {
  Channel,
  Genre,
  Language,
  RealtimeEpgStatus,
  TrendingCategory,
} from '../types/tv';

const SERVER_REALTIME_EPG_URL = '/api/epg/realtime';
const FALLBACK_REALTIME_EPG_URL =
  'https://raw.githubusercontent.com/mitthu786/tvepg/main/jiotv/epg.xml.gz';
const IDB_NAME = 'geotv_ultra_realtime_epg_v4';
const IDB_STORE = 'epg_store';
const IDB_KEY = 'latest_epg';
const EPG_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours cache for fresh daily live schedules

interface CompactDirectoryJson {
  v: number;
  generatedAt: number;
  langs: Language[];
  genres: Genre[];
  // [id, epgId, name, logoUrl, langIdx, genreIdx, tierIdx, streamUrl, needsProxy?]
  rows: Array<
    [string, string, string, string, number, number, number, string, number?]
  >;
}

// Compact tuple per real-time EPG programme: [dayOffset, startMin, durationMin, title, desc, iconUrl?]
type CompactProgrammeTuple = [number, number, number, string, string, string?];

interface StoredEpgPayload {
  syncedAt: number;
  dateKey: string;
  channelsWithEpg: number;
  totalProgrammes: number;
  byEpgId: Record<string, CompactProgrammeTuple[]>;
  nameToId: Record<string, string>;
}

const ACCENT_PALETTE: Array<[string, string]> = [
  ['#E11D48', '#881337'],
  ['#D90026', '#7F1D1D'],
  ['#EA580C', '#9A3412'],
  ['#2563EB', '#1E3A8A'],
  ['#7C3AED', '#4C1D95'],
  ['#059669', '#065F46'],
  ['#D97706', '#92400E'],
  ['#0D9488', '#115E59'],
  ['#DB2777', '#831843'],
];

const DEVOTIONAL_RE =
  /aastha|sanskar|bhakti|satsang|sadhna|ishwar|divya|shraddha|god|gospel|peace|madani|arihant|paras|jinvaani|subharti|dharma|vedic|svbc|bhajan|prarthana|shree|hari|shiv|surya bhakti|angel tv|calvary|jesus|shalom|blessings/i;
const BUSINESS_RE =
  /cnbc|business|et now|bloomberg|ndtv profit|bazaar|money|finance|bttv/i;
const LIFESTYLE_RE =
  /good times|food|travel|fashion|lifestyle|living|tlc|fox life|zoom|bindass|epic|luxury/i;

function refineChannelCategory(name: string, baseGenre: Genre): Genre {
  if (baseGenre === 'Kids') return 'Kids';
  if (DEVOTIONAL_RE.test(name)) return 'Devotional';
  if (BUSINESS_RE.test(name)) return 'Business';
  if (LIFESTYLE_RE.test(name)) return 'Lifestyle';
  return baseGenre;
}

function getTodayDateKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function genreToTrendingCategory(
  genre: Genre
): Exclude<TrendingCategory, 'All Genres'> {
  if (genre === 'Movies') return 'Movies';
  if (genre === 'News' || genre === 'Business') return 'News';
  if (genre === 'Music') return 'Chartbusters';
  if (genre === 'Entertainment') return 'Drama';
  return 'Reality';
}

// In-memory compact real-time EPG indices (deduplicated byEpgId + lightweight nameToId alias map)
let liveEpgIndex: Map<string, CompactProgrammeTuple[]> = new Map();
let liveEpgNameToId: Map<string, string> = new Map();

function normalizeClientChannelExact(raw: string): string {
  return raw
    .replace(/\s*\([^)]*\)/g, ' ')
    .replace(/\s*\[[^\]]*\]/g, ' ')
    .replace(/[._-]+/g, ' ')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function normalizeClientChannelBase(raw: string): string {
  return raw
    .replace(/\s*\([^)]*\)/g, ' ')
    .replace(/\s*\[[^\]]*\]/g, ' ')
    .replace(/[._-]+/g, ' ')
    .replace(/\b(hd|sd|fhd|uhd|4k|tv|india|channel|live|hindi)\b/gi, ' ')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

function parseXmltvDate(raw: string): Date | null {
  const m = raw.match(
    /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})\s*([+-]\d{4})?/
  );
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const min = Number(m[5]);
  const sec = Number(m[6]);
  const tz = m[7] || '+0000';
  const sign = tz[0] === '-' ? -1 : 1;
  const tzH = Number(tz.slice(1, 3));
  const tzM = Number(tz.slice(3, 5));
  const offsetMs = sign * (tzH * 60 + tzM) * 60 * 1000;
  const utcMs = Date.UTC(year, month, day, hour, min, sec) - offsetMs;
  return new Date(utcMs);
}

// Register real-time lookup hook into channels.ts with strict deduplication (matches epgId OR exact/base name)
registerRealtimeEpgLookup((channel: Channel, dayOffset: number) => {
  if (liveEpgIndex.size === 0) return null;

  let tuples: CompactProgrammeTuple[] | undefined;
  if (channel.epgId) {
    tuples = liveEpgIndex.get(channel.epgId);
  }
  if (!tuples || tuples.length === 0) {
    const exactKey = normalizeClientChannelExact(channel.name);
    const baseKey = normalizeClientChannelBase(channel.name);
    const resolvedId =
      liveEpgNameToId.get(exactKey) ||
      (baseKey.length >= 4 ? liveEpgNameToId.get(baseKey) : undefined);
    if (resolvedId) {
      tuples = liveEpgIndex.get(resolvedId);
    }
  }
  if (!tuples || tuples.length === 0) return null;

  const matching = tuples.filter((t) => t[0] === dayOffset);
  if (matching.length === 0) return null;

  matching.sort((a, b) => a[1] - b[1]);

  // Deduplicate overlapping or duplicate start-minute slots cleanly
  const deduped: CompactProgrammeTuple[] = [];
  for (let i = 0; i < matching.length; i++) {
    const curr = matching[i];
    const prev = deduped[deduped.length - 1];
    if (prev && prev[1] === curr[1]) {
      continue;
    }
    if (
      prev &&
      prev[3].toLowerCase() === curr[3].toLowerCase() &&
      curr[1] < prev[1] + prev[2]
    ) {
      continue;
    }
    deduped.push(curr);
  }

  const trendCat = genreToTrendingCategory(channel.genre);

  return deduped.map((t, idx) => ({
    id: `rt-${channel.epgId || channel.id}-d${dayOffset}-${idx}-${t[1]}`,
    channelId: channel.id,
    dayOffset,
    startMinutes: t[1],
    durationMinutes: Math.max(15, t[2]),
    title: t[3],
    description: t[4] || `Original ${channel.name} live broadcast`,
    thumbnail: t[5] || channel.posterImage,
    genre: channel.genre,
    rating: 'U',
    trendingCategory: trendCat,
    isRealtimeEpg: true,
  }));
});

function openEpgDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readCachedEpgFromIdb(): Promise<StoredEpgPayload | null> {
  const db = await openEpgDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => resolve((req.result as StoredEpgPayload) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeCachedEpgToIdb(payload: StoredEpgPayload): Promise<void> {
  const db = await openEpgDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(payload, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearRealtimeEpgCache(): Promise<void> {
  liveEpgIndex.clear();
  liveEpgNameToId.clear();
  const db = await openEpgDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function normalizeKidsBrandKey(name: string): string {
  const lower = name.toLowerCase();
  if (/nick\s*(jr|junior)|nickelodeon\s*jr/i.test(lower)) return 'nickjr';
  if (/\bnick\b|nickelodeon/i.test(lower)) return 'nick';
  if (/super\s*hungama/i.test(lower)) return 'superhungama';
  if (/hungama/i.test(lower)) return 'hungama';
  if (/discovery\s*kids/i.test(lower)) return 'discoverykids';
  if (/pogo/i.test(lower)) return 'pogo';
  if (/doraemon/i.test(lower)) return 'doraemon';
  if (/sony\s*yay/i.test(lower)) return 'sonyyay';
  if (/cartoon\s*network/i.test(lower)) return 'cartoonnetwork';
  if (/disney\s*junior/i.test(lower)) return 'disneyjunior';
  if (/disney\s*international/i.test(lower)) return 'disneyinternational';
  if (/disney\s*channel/i.test(lower)) return 'disneychannel';
  if (/\bsonic\b/i.test(lower)) return 'sonic';
  if (/etv\s*bal/i.test(lower)) return 'etvbalbharat';
  if (/wow\s*kidz/i.test(lower)) return 'wowkidz';
  if (/epic\s*kids/i.test(lower)) return 'epickids';
  if (/green\s*gold/i.test(lower)) return 'greengoldtv';

  return lower
    .replace(/\s*\([^)]*\)/g, ' ')
    .replace(
      /\b(hd\+?|sd|fhd|hindi|english|tamil|telugu|kannada|malayalam|marathi|bangla|bengali|gujarati|punjabi|odia|assamese|india|tv|digital)\b/gi,
      ' '
    )
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Loads the compact 2,000+ Real Original Indian TV Channels catalog (/indian-channels.json):
 * - Enforces ZERO duplicate stream URLs across channels (every channel plays strictly its own original stream).
 * - Deduplicates Kids channels to one canonical entry per brand (Hindi flagship preferred).
 * - Never substitutes another channel's stream URL as a fallback.
 * - Categorizes channels across 10 Indian TV categories (including Devotional, Business, Lifestyle).
 * - Places verified direct-stream original channels first so default browsing plays genuine live broadcasts.
 */
export async function loadFullIndianChannelCatalog(): Promise<Channel[]> {
  try {
    const res = await fetch('/indian-channels.json');
    if (!res.ok) return CHANNELS;
    const data = (await res.json()) as CompactDirectoryJson;
    if (!data?.rows?.length) return CHANNELS;

    const seenNames = new Set(
      CHANNELS.map((c) => c.name.toLowerCase().replace(/[^a-z0-9]/g, ''))
    );
    const seenKidsBrands = new Set(
      CHANNELS.filter((c) => c.genre === 'Kids').map((c) =>
        normalizeKidsBrandKey(c.name)
      )
    );
    const seenEpgIds = new Set(
      CHANNELS.map((c) => c.epgId).filter(Boolean) as string[]
    );
    const seenStreamUrls = new Set<string>();
    for (const ch of CHANNELS) {
      if (ch.defaultStreamUrl) seenStreamUrls.add(ch.defaultStreamUrl);
      if (ch.backupStreamUrl) seenStreamUrls.add(ch.backupStreamUrl);
    }

    const directExtras: Channel[] = [];
    const proxiedExtras: Channel[] = [];
    const guideExtras: Channel[] = [];
    let chNum = CHANNELS.length + 101;

    for (let i = 0; i < data.rows.length; i++) {
      const [
        id,
        epgId,
        name,
        logoUrl,
        langIdx,
        genreIdx,
        tierIdx,
        rawStreamUrl,
        needsProxyFlag,
      ] = data.rows[i];

      const norm = name.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (seenNames.has(norm) || (epgId && seenEpgIds.has(epgId))) {
        continue;
      }

      const language: Language = data.langs[langIdx] || 'Hindi';
      const baseGenre: Genre = data.genres[genreIdx] || 'Entertainment';
      const genre = refineChannelCategory(name, baseGenre);

      if (genre === 'Kids') {
        const brandKey = normalizeKidsBrandKey(name);
        if (brandKey && seenKidsBrands.has(brandKey)) {
          continue;
        }
        if (brandKey) seenKidsBrands.add(brandKey);
      }

      let originalStreamUrl = '';
      if (rawStreamUrl && rawStreamUrl.length >= 6) {
        if (seenStreamUrls.has(rawStreamUrl)) {
          continue;
        }
        originalStreamUrl = rawStreamUrl;
        seenStreamUrls.add(rawStreamUrl);
      }

      seenNames.add(norm);
      if (epgId) seenEpgIds.add(epgId);

      const tier = tierIdx === 1 ? 'premium' : 'free';
      const [accentFrom, accentTo] = ACCENT_PALETTE[i % ACCENT_PALETTE.length];

      const words = name.split(/\s+/).filter(Boolean);
      const logoText = (words[0] || name).slice(0, 8).toUpperCase();
      const logoSub = words[1] ? words[1].slice(0, 8).toUpperCase() : undefined;
      const needsProxy =
        Boolean(originalStreamUrl) &&
        (needsProxyFlag === 1 ||
          originalStreamUrl.toLowerCase().startsWith('http://'));

      const strictBroadcaster =
        id === 'jio-1373' || id === 'jio-1374'
          ? 'Disney Branded Television'
          : id === 'jio-1669'
            ? 'Sun TV Network'
            : id === 'jio-756' ||
                id === 'jio-1369' ||
                id === 'jio-1657' ||
                id === 'in-api-106'
              ? 'JioStar / Viacom18 (Colors Bangla)'
              : id === 'jio-559'
                ? 'Warner Bros. Discovery India'
                : id === 'jio-1392' || id === 'jio-1391'
                  ? 'Disney Star Kids India'
                  : undefined;
      const entry: Channel = {
        id,
        epgId: epgId || undefined,
        number: chNum++,
        name,
        shortName: name.slice(0, 10).toUpperCase(),
        logoText,
        logoSub,
        logoUrl: logoUrl || undefined,
        accentFrom,
        accentTo,
        language,
        audioTracks:
          language === 'Hindi'
            ? ['Hindi', 'English']
            : [language, 'Hindi', 'English'],
        genre,
        tier,
        featuredRows: [],
        posterImage: GENRE_POSTER_MAP[genre],
        defaultStreamUrl: originalStreamUrl,
        hasDirectStream: Boolean(originalStreamUrl),
        needsProxy,
        ...(strictBroadcaster
          ? {
              strictOriginalRelay: true,
              originalBroadcaster: strictBroadcaster,
            }
          : {}),
        tagline: `${language} ${genre} · Original Indian Broadcast`,
      };

      if (entry.hasDirectStream && !needsProxy) {
        directExtras.push(entry);
      } else if (entry.hasDirectStream && needsProxy) {
        proxiedExtras.push(entry);
      } else {
        guideExtras.push(entry);
      }
    }

    // Order: Flagship verified channels -> Direct CORS live streams -> Proxy-relayed live streams -> Restored EPG-indexed channels
    const ordered = [
      ...CHANNELS,
      ...directExtras,
      ...proxiedExtras,
      ...guideExtras,
    ];
    return ordered;
  } catch {
    return CHANNELS;
  }
}

/**
 * Real-Time Indian XMLTV EPG synchronizer.
 * Primary path: fetches compact server-aggregated real-time Indian EPG (/api/epg/realtime)
 * combining live DishTV/D2H + JioTV XMLTV feeds indexed by both epgId & channel name.
 * Fallback path: streaming client-side DecompressionStream('gzip') XMLTV parser.
 */
export async function syncRealtimeIndianEpg(
  forceRefresh = false
): Promise<RealtimeEpgStatus> {
  const todayKey = getTodayDateKey();

  const applyEpgObjects = (
    byEpgId: Record<string, CompactProgrammeTuple[]>,
    nameToId: Record<string, string>
  ) => {
    const idMap = new Map<string, CompactProgrammeTuple[]>();
    for (const [k, v] of Object.entries(byEpgId || {})) {
      idMap.set(k, v);
    }
    const aliasMap = new Map<string, string>();
    for (const [k, v] of Object.entries(nameToId || {})) {
      aliasMap.set(k, v);
    }
    liveEpgIndex = idMap;
    liveEpgNameToId = aliasMap;
  };

  if (!forceRefresh) {
    const cached = await readCachedEpgFromIdb();
    if (
      cached &&
      cached.dateKey === todayKey &&
      Date.now() - cached.syncedAt < EPG_TTL_MS &&
      cached.totalProgrammes > 0
    ) {
      applyEpgObjects(cached.byEpgId, cached.nameToId || {});
      return {
        state: 'ready',
        channelsWithEpg: cached.channelsWithEpg || liveEpgIndex.size,
        totalProgrammes: cached.totalProgrammes,
        lastSyncedAt: cached.syncedAt,
      };
    }
  }

  // 1. Primary: Instant server-aggregated real-time Indian XMLTV EPG
  try {
    const serverUrl = forceRefresh
      ? `${SERVER_REALTIME_EPG_URL}?refresh=1`
      : SERVER_REALTIME_EPG_URL;
    const resp = await fetch(serverUrl);
    if (resp.ok) {
      const data = (await resp.json()) as {
        syncedAt: number;
        channelsWithEpg: number;
        totalProgrammes: number;
        byEpgId: Record<string, CompactProgrammeTuple[]>;
        nameToId: Record<string, string>;
      };
      if (data && data.totalProgrammes > 0) {
        applyEpgObjects(data.byEpgId || {}, data.nameToId || {});
        const syncedAt = data.syncedAt || Date.now();
        writeCachedEpgToIdb({
          syncedAt,
          dateKey: todayKey,
          channelsWithEpg: data.channelsWithEpg,
          totalProgrammes: data.totalProgrammes,
          byEpgId: data.byEpgId || {},
          nameToId: data.nameToId || {},
        }).catch(() => {});

        return {
          state: 'ready',
          channelsWithEpg: data.channelsWithEpg || liveEpgIndex.size,
          totalProgrammes: data.totalProgrammes,
          lastSyncedAt: syncedAt,
        };
      }
    }
  } catch {
    // Fall back to direct streaming XMLTV below
  }

  // 2. Fallback: Direct client-side gzipped XMLTV stream
  if (typeof DecompressionStream === 'undefined') {
    return {
      state: 'error',
      channelsWithEpg: liveEpgIndex.size,
      totalProgrammes: 0,
      lastSyncedAt: null,
    };
  }

  try {
    const res = await fetch(FALLBACK_REALTIME_EPG_URL);
    if (!res.ok || !res.body) {
      throw new Error(`HTTP ${res.status}`);
    }

    const decompressedStream = res.body.pipeThrough(
      new DecompressionStream('gzip')
    );
    const reader = decompressedStream.getReader();
    const decoder = new TextDecoder('utf-8');

    const rawMap = new Map<
      string,
      Array<[number, number, number, string, string, string]>
    >();
    let latestDayMs = 0;
    let carry = '';
    let chunksProcessed = 0;

    const progRegex =
      /<programme\s+start="([^"]+)"\s+stop="([^"]+)"\s+channel="([^"]+)"[^>]*>([\s\S]*?)<\/programme>/g;
    const titleRegex = /<title[^>]*>([^<]+)<\/title>/;
    const descRegex = /<desc[^>]*>([^<]+)<\/desc>/;
    const iconRegex = /<icon\s+src="([^"]+)"/;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      carry += decoder.decode(value, { stream: true });

      const lastClose = carry.lastIndexOf('</programme>');
      if (lastClose !== -1) {
        const slice = carry.slice(0, lastClose + 12);
        carry = carry.slice(lastClose + 12);

        progRegex.lastIndex = 0;
        let match: RegExpExecArray | null;
        while ((match = progRegex.exec(slice)) !== null) {
          const startDate = parseXmltvDate(match[1]);
          const stopDate = parseXmltvDate(match[2]);
          if (!startDate || !stopDate) continue;

          const epgId = match[3];
          const body = match[4];

          const startMidnight = new Date(
            startDate.getFullYear(),
            startDate.getMonth(),
            startDate.getDate()
          ).getTime();
          if (startMidnight > latestDayMs) {
            latestDayMs = startMidnight;
          }

          const startMin = startDate.getHours() * 60 + startDate.getMinutes();
          const durationMin = Math.max(
            15,
            Math.min(
              360,
              Math.round((stopDate.getTime() - startDate.getTime()) / 60000)
            )
          );

          const tm = titleRegex.exec(body);
          if (!tm) continue;
          const title = decodeXmlEntities(tm[1].trim());
          const dm = descRegex.exec(body);
          const desc = dm ? decodeXmlEntities(dm[1].trim()).slice(0, 140) : '';
          const im = iconRegex.exec(body);
          const icon = im ? im[1].trim() : '';

          let arr = rawMap.get(epgId);
          if (!arr) {
            arr = [];
            rawMap.set(epgId, arr);
          }
          if (arr.length < 120) {
            arr.push([startMidnight, startMin, durationMin, title, desc, icon]);
          }
        }
      } else if (carry.length > 512 * 1024) {
        const firstProg = carry.indexOf('<programme ');
        if (firstProg > 0) {
          carry = carry.slice(firstProg);
        }
      }

      chunksProcessed += 1;
      if (chunksProcessed % 12 === 0) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    // Always anchor dayOffset = 0 to latestDayMs if todayMidnight isn't present in the feed
    const now = new Date();
    const todayMidnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ).getTime();
    const anchorMidnight = latestDayMs >= todayMidnight ? todayMidnight : latestDayMs;

    const map = new Map<string, CompactProgrammeTuple[]>();
    let totalProgrammes = 0;

    rawMap.forEach((entries, epgId) => {
      const seenSlots = new Set<string>();
      const clean: CompactProgrammeTuple[] = [];
      for (let i = 0; i < entries.length; i++) {
        const [midMs, startMin, durationMin, title, desc, icon] = entries[i];
        const dayOffset = Math.round(
          (midMs - anchorMidnight) / (24 * 60 * 60 * 1000)
        );
        if (dayOffset < -7 || dayOffset > 0) continue;
        const slotKey = `${dayOffset}:${startMin}`;
        if (seenSlots.has(slotKey)) continue;
        seenSlots.add(slotKey);
        clean.push([dayOffset, startMin, durationMin, title, desc, icon]);
        totalProgrammes += 1;
      }
      if (clean.length > 0) {
        map.set(epgId, clean);
      }
    });

    liveEpgIndex = map;
    const syncedAt = Date.now();

    const plainObj: Record<string, CompactProgrammeTuple[]> = {};
    map.forEach((val, key) => {
      plainObj[key] = val;
    });
    writeCachedEpgToIdb({
      syncedAt,
      dateKey: todayKey,
      channelsWithEpg: map.size,
      totalProgrammes,
      byEpgId: plainObj,
      nameToId: {},
    }).catch(() => {});

    return {
      state: 'ready',
      channelsWithEpg: map.size,
      totalProgrammes,
      lastSyncedAt: syncedAt,
    };
  } catch {
    return {
      state: 'error',
      channelsWithEpg: liveEpgIndex.size,
      totalProgrammes: 0,
      lastSyncedAt: null,
    };
  }
}
