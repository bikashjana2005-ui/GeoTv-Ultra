import type {
  Channel,
  Genre,
  HeroSlide,
  Language,
  ProgramSlot,
  TrendingCategory,
  TrendingItem,
} from '../types/tv';

export const IMG_ASSETS = {
  cinema: '/src/assets/images/hero_cinema_thriller_1795087848475.jpg',
  cricket: '/src/assets/images/hero_cricket_arena_1795087849044.jpg',
  royalDrama: '/src/assets/images/hero_royal_drama_1795087874437.jpg',
  news: '/src/assets/images/thumb_breaking_news_1795087850192.jpg',
  music: '/src/assets/images/thumb_music_concert_1795087850344.jpg',
  wildlife: '/src/assets/images/thumb_wildlife_india_1795087849667.jpg',
} as const;

export const ALL_LANGUAGES: Language[] = [
  'Hindi',
  'English',
  'Bengali',
  'Tamil',
  'Telugu',
  'Bhojpuri',
  'Punjabi',
  'Marathi',
];

export const ALL_GENRES: Genre[] = [
  'Entertainment',
  'News',
  'Movies',
  'Sports',
  'Music',
  'Kids',
  'Devotional',
  'Business',
  'Infotainment',
  'Lifestyle',
];

export const TRENDING_CATEGORIES: TrendingCategory[] = [
  'All Genres',
  'Drama',
  'Chartbusters',
  'News',
  'Reality',
  'Movies',
];

export const GENRE_POSTER_MAP: Record<Genre, string> = {
  Entertainment: IMG_ASSETS.royalDrama,
  Movies: IMG_ASSETS.cinema,
  News: IMG_ASSETS.news,
  Sports: IMG_ASSETS.cricket,
  Music: IMG_ASSETS.music,
  Kids: IMG_ASSETS.wildlife,
  Devotional: IMG_ASSETS.royalDrama,
  Business: IMG_ASSETS.news,
  Infotainment: IMG_ASSETS.wildlife,
  Lifestyle: IMG_ASSETS.music,
};

// Flagship original Indian channels: EVERY channel strictly plays its OWN original stream URL
// (zero cross-channel fallbacks, zero duplicate broadcasts).
export const CHANNELS: Channel[] = [
  {
    id: 'ch-colors',
    epgId: '144',
    number: 101,
    name: 'Colors HD',
    shortName: 'COLORS',
    logoText: 'COLORS',
    logoSub: 'HD',
    logoUrl: 'https://jiotv.catchup.cdn.jio.com/dare_images/images/ColorsHD1.png',
    accentFrom: '#E11D48',
    accentTo: '#F97316',
    language: 'Hindi',
    audioTracks: ['Hindi', 'English'],
    genre: 'Entertainment',
    tier: 'premium',
    featuredRows: ['streaming', 'entertainment'],
    posterImage: IMG_ASSETS.royalDrama,
    defaultStreamUrl:
      'https://raw.githubusercontent.com/amazeyourself/adaptive-streams/refs/heads/main/streams/sg/YuppTV/ColorsAPAC.m3u8',
    hasDirectStream: true,
    tagline: 'Prime-time Hindi family dramas & reality shows',
  },
  {
    id: 'ch-geosports1',
    epgId: '204',
    number: 102,
    name: 'DD Sports',
    shortName: 'DD SPRT',
    logoText: 'DD',
    logoSub: 'SPORTS',
    logoUrl: 'https://jiotv.catchup.cdn.jio.com/dare_images/images/DD_Sports.png',
    accentFrom: '#D90026',
    accentTo: '#991B1B',
    language: 'English',
    audioTracks: ['English', 'Hindi', 'Tamil', 'Telugu', 'Bengali'],
    genre: 'Sports',
    tier: 'free',
    featuredRows: ['streaming', 'sports'],
    posterImage: IMG_ASSETS.cricket,
    defaultStreamUrl:
      'https://d3qs3d2rkhfqrt.cloudfront.net/out/v1/b17adfe543354fdd8d189b110617cddd/index.m3u8',
    backupStreamUrl:
      'https://mumbai-edge.smartplaytv.in/DDSportsHD/index.m3u8',
    hasDirectStream: true,
    tagline: 'Live International Cricket & Indian Sports Broadcast',
  },
  {
    id: 'ch-aajtak',
    epgId: '173',
    number: 103,
    name: 'Aaj Tak',
    shortName: 'AAJ TAK',
    logoText: 'AAJ TAK',
    logoSub: 'LIVE 24x7',
    logoUrl: 'https://jiotv.catchup.cdn.jio.com/dare_images/images/Aaj_Tak.png',
    accentFrom: '#DC2626',
    accentTo: '#7F1D1D',
    language: 'Hindi',
    audioTracks: ['Hindi'],
    genre: 'News',
    tier: 'free',
    featuredRows: ['streaming', 'news'],
    posterImage: IMG_ASSETS.news,
    defaultStreamUrl:
      'https://feeds.intoday.in/aajtak/api/aajtakhd/master.m3u8',
    // Genuine second mirror of Aaj Tak only
    backupStreamUrl:
      'https://d1rc86nwwc9fag.cloudfront.net/vglive-sk-791258/master.m3u8',
    hasDirectStream: true,
    tagline: 'India’s fastest 24x7 breaking Hindi news bulletin',
  },
  {
    id: 'ch-cineplex',
    epgId: '482',
    number: 104,
    name: 'Colors Cineplex',
    shortName: 'CINEPLEX',
    logoText: 'CINE',
    logoSub: 'PLEX',
    logoUrl:
      'https://jiotv.catchup.cdn.jio.com/dare_images/images/ColorsCineplex1.png',
    accentFrom: '#B91C1C',
    accentTo: '#F59E0B',
    language: 'Hindi',
    audioTracks: ['Hindi', 'English'],
    genre: 'Movies',
    tier: 'premium',
    featuredRows: ['streaming'],
    posterImage: IMG_ASSETS.cinema,
    defaultStreamUrl:
      'https://raw.githubusercontent.com/amazeyourself/adaptive-streams/refs/heads/main/streams/gb/YuppTV/ColorsCineplexUK.m3u8',
    hasDirectStream: true,
    tagline: 'Non-stop Bollywood premieres & action thrillers',
  },
  {
    id: 'ch-dangal',
    epgId: '701',
    number: 105,
    name: 'Dangal TV',
    shortName: 'DANGAL',
    logoText: 'DANGAL',
    logoSub: 'TV',
    logoUrl: 'https://jiotv.catchup.cdn.jio.com/dare_images/images/Dangal.png',
    accentFrom: '#EA580C',
    accentTo: '#D90026',
    language: 'Hindi',
    audioTracks: ['Hindi'],
    genre: 'Entertainment',
    tier: 'free',
    featuredRows: ['streaming', 'entertainment'],
    posterImage: IMG_ASSETS.royalDrama,
    defaultStreamUrl: 'https://live-dangal.akamaized.net/liveabr/playlist.m3u8',
    hasDirectStream: true,
    tagline: 'Iconic daily soaps & mythological epics',
  },
  {
    id: 'ch-dangal2',
    epgId: '2406',
    number: 106,
    name: 'Dangal 2',
    shortName: 'DANGAL 2',
    logoText: 'DANGAL',
    logoSub: '2',
    logoUrl: 'https://jiotv.catchup.cdn.jio.com/dare_images/images/Dangal_2.png',
    accentFrom: '#F97316',
    accentTo: '#9A3412',
    language: 'Hindi',
    audioTracks: ['Hindi'],
    genre: 'Entertainment',
    tier: 'free',
    featuredRows: ['entertainment'],
    posterImage: IMG_ASSETS.royalDrama,
    defaultStreamUrl: 'https://live-dangal2.akamaized.net/liveabr/playlist.m3u8',
    hasDirectStream: true,
    tagline: 'Hindi family entertainment & comedy classics',
  },
  {
    id: 'ch-rishtey',
    epgId: '279',
    number: 107,
    name: 'Colors Rishtey',
    shortName: 'RISHTEY',
    logoText: 'COLORS',
    logoSub: 'RISHTEY',
    logoUrl:
      'https://jiotv.catchup.cdn.jio.com/dare_images/images/ColorsRishtey1.png',
    accentFrom: '#2563EB',
    accentTo: '#1D4ED8',
    language: 'Hindi',
    audioTracks: ['Hindi'],
    genre: 'Entertainment',
    tier: 'free',
    featuredRows: ['entertainment'],
    posterImage: IMG_ASSETS.royalDrama,
    defaultStreamUrl:
      'https://manatv.akamaized.net/090823/smil:ristheyamerica.smil/playlist.m3u8',
    hasDirectStream: true,
    tagline: 'Lighthearted family sitcoms & dramas all day',
  },
  {
    id: 'ch-news18',
    epgId: '231',
    number: 108,
    name: 'News 18 India',
    shortName: 'NEWS18',
    logoText: 'NEWS18',
    logoSub: 'INDIA',
    logoUrl: 'https://jiotv.catchup.cdn.jio.com/dare_images/images/IBN_7.png',
    accentFrom: '#C81E1E',
    accentTo: '#1E293B',
    language: 'Hindi',
    audioTracks: ['Hindi', 'English'],
    genre: 'News',
    tier: 'free',
    featuredRows: ['news'],
    posterImage: IMG_ASSETS.news,
    defaultStreamUrl:
      'https://n18syndication.akamaized.net/bpk-tv/News18_India_NW18_MOB/output01/master.m3u8',
    hasDirectStream: true,
    tagline: 'Ground reports, prime debates & national headlines',
  },
  {
    id: 'ch-abpnews',
    epgId: '177',
    number: 109,
    name: 'ABP News',
    shortName: 'ABP NEWS',
    logoText: 'ABP',
    logoSub: 'NEWS',
    logoUrl: 'https://jiotv.catchup.cdn.jio.com/dare_images/images/ABP_News.png',
    accentFrom: '#DC2626',
    accentTo: '#991B1B',
    language: 'Hindi',
    audioTracks: ['Hindi'],
    genre: 'News',
    tier: 'free',
    featuredRows: ['news'],
    posterImage: IMG_ASSETS.news,
    defaultStreamUrl:
      'https://abpmitv.akamaized.net/hls/live/2042842/abpnews/master.m3u8',
    hasDirectStream: true,
    tagline: 'Live Hindi breaking news & special investigations',
  },
  {
    id: 'ch-indiatoday',
    epgId: '493',
    number: 110,
    name: 'India Today',
    shortName: 'IND TDY',
    logoText: 'INDIA',
    logoSub: 'TODAY',
    logoUrl:
      'https://jiotv.catchup.cdn.jio.com/dare_images/images/India_Today.png',
    accentFrom: '#BE123C',
    accentTo: '#312E81',
    language: 'English',
    audioTracks: ['English'],
    genre: 'News',
    tier: 'free',
    featuredRows: ['news'],
    posterImage: IMG_ASSETS.news,
    defaultStreamUrl:
      'https://indiatodaylive.akamaized.net/hls/live/2014320/indiatoday/indiatodaylive/playlist.m3u8',
    hasDirectStream: true,
    tagline: 'National & global English newsroom',
  },
  {
    id: 'ch-ndtv24x7',
    number: 111,
    name: 'NDTV 24x7',
    shortName: 'NDTV',
    logoText: 'NDTV',
    logoSub: '24x7',
    logoUrl: 'https://jiotv.catchup.cdn.jio.com/dare_images/images/NDTV_24x7.png',
    accentFrom: '#991B1B',
    accentTo: '#18181B',
    language: 'English',
    audioTracks: ['English'],
    genre: 'News',
    tier: 'free',
    featuredRows: ['news'],
    posterImage: IMG_ASSETS.news,
    defaultStreamUrl:
      'https://raw.githubusercontent.com/amazeyourself/adaptive-streams/refs/heads/main/streams/in/YuppTV/NDTV24x7.m3u8',
    backupStreamUrl:
      'https://web-ndtv24x7-uk.akamaized.net/hls/live/2109290/ndtv24x7uk/master.m3u8',
    hasDirectStream: true,
    tagline: 'Trusted English broadcast journalism & interviews',
  },
  {
    id: 'ch-news18bangla',
    epgId: '717',
    number: 112,
    name: 'News18 Bangla',
    shortName: 'N18 BN',
    logoText: 'N18',
    logoSub: 'BANGLA',
    logoUrl:
      'https://jiotv.catchup.cdn.jio.com/dare_images/images/News18Bangla.png',
    accentFrom: '#E11D48',
    accentTo: '#881337',
    language: 'Bengali',
    audioTracks: ['Bengali'],
    genre: 'News',
    tier: 'free',
    featuredRows: ['news'],
    posterImage: IMG_ASSETS.news,
    defaultStreamUrl:
      'https://amg01448-samsungin-news18bangla-samsungin-ad-qy.amagi.tv/playlist/amg01448-samsungin-news18bangla-samsungin/playlist.m3u8',
    hasDirectStream: true,
    tagline: 'Kolkata & West Bengal live 24x7 news',
  },
  {
    id: 'ch-sonyten3',
    epgId: '3512',
    number: 113,
    name: 'Sony Sports Ten 3',
    shortName: 'TEN 3',
    logoText: 'TEN 3',
    logoSub: 'HINDI',
    logoUrl:
      'https://jiotv.catchup.cdn.jio.com/dare_images/images/SonySportsTen3HinHDSTB.png',
    accentFrom: '#059669',
    accentTo: '#065F46',
    language: 'Hindi',
    audioTracks: ['Hindi', 'English'],
    genre: 'Sports',
    tier: 'free',
    featuredRows: ['sports'],
    posterImage: IMG_ASSETS.cricket,
    defaultStreamUrl: 'https://r2.amml.in/sony-ten-3-hd/live.m3u8',
    hasDirectStream: true,
    tagline: 'Live Cricket, Wrestling & Arena Sports in Hindi',
  },
  {
    id: 'ch-ddbangla',
    epgId: '690',
    number: 114,
    name: 'DD Bangla',
    shortName: 'DD BN',
    logoText: 'DD',
    logoSub: 'BANGLA',
    logoUrl: 'https://jiotv.catchup.cdn.jio.com/dare_images/images/DD_Bangla.png',
    accentFrom: '#7C3AED',
    accentTo: '#4C1D95',
    language: 'Bengali',
    audioTracks: ['Bengali'],
    genre: 'Entertainment',
    tier: 'free',
    featuredRows: ['entertainment'],
    posterImage: IMG_ASSETS.royalDrama,
    defaultStreamUrl: 'https://cdn.pishow.tv/ott/live/37/master.m3u8',
    hasDirectStream: true,
    tagline: 'Bengali cultural dramas, cinema & live programs',
  },
  {
    id: 'ch-colorstamil',
    epgId: '1371',
    number: 115,
    name: 'Colors Tamil',
    shortName: 'CLRS TN',
    logoText: 'COLORS',
    logoSub: 'TAMIL',
    logoUrl:
      'https://jiotv.catchup.cdn.jio.com/dare_images/images/ColorsTamil1.png',
    accentFrom: '#F59E0B',
    accentTo: '#DC2626',
    language: 'Tamil',
    audioTracks: ['Tamil'],
    genre: 'Entertainment',
    tier: 'premium',
    featuredRows: ['streaming', 'entertainment'],
    posterImage: IMG_ASSETS.royalDrama,
    defaultStreamUrl:
      'https://da86m1sqpm3o0.cloudfront.net/28072023/smil:colorstamilhd11.smil/playlist.m3u8',
    hasDirectStream: true,
    tagline: 'Chennai’s favorite Tamil drama & weekend cinema',
  },
  {
    id: 'ch-starmaa',
    epgId: '749',
    number: 116,
    name: 'Star Maa',
    shortName: 'STAR MAA',
    logoText: 'STAR',
    logoSub: 'MAA',
    logoUrl: 'https://jiotv.catchup.cdn.jio.com/dare_images/images/Star_Maa.png',
    accentFrom: '#EA580C',
    accentTo: '#9A3412',
    language: 'Telugu',
    audioTracks: ['Telugu'],
    genre: 'Entertainment',
    tier: 'premium',
    featuredRows: ['entertainment'],
    posterImage: IMG_ASSETS.royalDrama,
    defaultStreamUrl:
      'https://da86m1sqpm3o0.cloudfront.net/28072023/smil:starmaa1.smil/chunklist_b2628000.m3u8',
    hasDirectStream: true,
    tagline: 'Telugu prime-time serials, game shows & Tollywood',
  },
  {
    id: 'ch-9xjalwa',
    epgId: '440',
    number: 117,
    name: '9X Jalwa',
    shortName: '9X JALWA',
    logoText: '9X',
    logoSub: 'JALWA',
    logoUrl: 'https://jiotv.catchup.cdn.jio.com/dare_images/images/9X_Jalwa.png',
    accentFrom: '#DB2777',
    accentTo: '#9D174D',
    language: 'Hindi',
    audioTracks: ['Hindi', 'Punjabi'],
    genre: 'Music',
    tier: 'free',
    featuredRows: ['streaming'],
    posterImage: IMG_ASSETS.music,
    defaultStreamUrl: 'https://wiselp.wiseplayout.com/9X_Jalwa/master.m3u8',
    hasDirectStream: true,
    tagline: 'Evergreen Bollywood superhits & timeless music chartbusters',
  },
  {
    id: 'ch-mastiii',
    number: 118,
    name: 'Mastiii',
    shortName: 'MASTIII',
    logoText: 'MASTIII',
    logoSub: 'MUSIC',
    logoUrl: 'https://jiotv.catchup.cdn.jio.com/dare_images/images/Mastiii.png',
    accentFrom: '#E11D48',
    accentTo: '#4F46E5',
    language: 'Hindi',
    audioTracks: ['Hindi'],
    genre: 'Music',
    tier: 'free',
    featuredRows: ['streaming'],
    posterImage: IMG_ASSETS.music,
    defaultStreamUrl: 'https://mumbai-edge.smartplaytv.in/MastiMusic/index.m3u8',
    hasDirectStream: true,
    tagline: 'India’s favorite Bollywood music & comedy breaks',
  },
  {
    id: 'ch-7xmusic',
    epgId: '1871',
    number: 119,
    name: '7X Music',
    shortName: '7X MUS',
    logoText: '7X',
    logoSub: 'MUSIC',
    logoUrl: 'https://jiotv.catchup.cdn.jio.com/dare_images/images/7X_Music.png',
    accentFrom: '#9333EA',
    accentTo: '#4F46E5',
    language: 'Punjabi',
    audioTracks: ['Punjabi', 'Hindi'],
    genre: 'Music',
    tier: 'free',
    featuredRows: ['streaming'],
    posterImage: IMG_ASSETS.music,
    defaultStreamUrl: 'https://cdn2.in/7xPunjabihls/live.m3u8',
    hasDirectStream: true,
    tagline: 'Punjabi beats & club countdowns',
  },
  {
    id: 'ch-b4ubhojpuri',
    epgId: '1296',
    number: 120,
    name: 'B4U Bhojpuri',
    shortName: 'B4U',
    logoText: 'B4U',
    logoSub: 'BHOJPURI',
    logoUrl:
      'https://jiotv.catchup.cdn.jio.com/dare_images/images/B4U_Bhojpuri.png',
    accentFrom: '#EF4444',
    accentTo: '#B91C1C',
    language: 'Bhojpuri',
    audioTracks: ['Bhojpuri', 'Hindi'],
    genre: 'Movies',
    tier: 'free',
    featuredRows: ['streaming'],
    posterImage: IMG_ASSETS.cinema,
    defaultStreamUrl: 'https://cdnb4u.wiseplayout.com/B4U_Bhojpuri/master.m3u8',
    hasDirectStream: true,
    tagline: 'Free-to-air Bhojpuri action & blockbuster cinema',
  },
  {
    id: 'ch-bhojpuricinema',
    epgId: '486',
    number: 121,
    name: 'Bhojpuri Cinema',
    shortName: 'BHOJ',
    logoText: 'BHOJ',
    logoSub: 'CINEMA',
    logoUrl:
      'https://jiotv.catchup.cdn.jio.com/dare_images/images/Bhojpuri_Cinema.png',
    accentFrom: '#D97706',
    accentTo: '#B45309',
    language: 'Bhojpuri',
    audioTracks: ['Bhojpuri', 'Hindi'],
    genre: 'Movies',
    tier: 'free',
    featuredRows: [],
    posterImage: IMG_ASSETS.cinema,
    defaultStreamUrl:
      'https://live-bhojpuri.akamaized.net/liveabr/playlist.m3u8',
    hasDirectStream: true,
    tagline: 'Superhit Bhojpuri films & folk specials',
  },
  {
    id: 'ch-ptcpunjabi',
    epgId: '1171',
    number: 122,
    name: 'PTC Punjabi',
    shortName: 'PTC',
    logoText: 'PTC',
    logoSub: 'PUNJABI',
    logoUrl:
      'https://jiotv.catchup.cdn.jio.com/dare_images/images/PTC_Punjabi.png',
    accentFrom: '#0284C7',
    accentTo: '#1E3A8A',
    language: 'Punjabi',
    audioTracks: ['Punjabi'],
    genre: 'Entertainment',
    tier: 'free',
    featuredRows: ['entertainment'],
    posterImage: IMG_ASSETS.music,
    defaultStreamUrl:
      'https://d3qs3d2rkhfqrt.cloudfront.net/out/v1/3e22a9c278db4e3eb779afd42e41b0a6/index.m3u8',
    backupStreamUrl:
      'https://streams.tangotv.in/PTCPUNJABI/ORIGIN/index.m3u8',
    hasDirectStream: true,
    tagline: 'Punjabi entertainment, Gurbani & comedy specials',
  },
  {
    id: 'ch-colorsmarathi',
    epgId: '755',
    number: 123,
    name: 'Colors Marathi HD',
    shortName: 'CLRS MR',
    logoText: 'COLORS',
    logoSub: 'MARATHI',
    logoUrl:
      'https://jiotv.catchup.cdn.jio.com/dare_images/images/ColorsMarathiHD1.png',
    accentFrom: '#C026D3',
    accentTo: '#701A75',
    language: 'Marathi',
    audioTracks: ['Marathi'],
    genre: 'Entertainment',
    tier: 'premium',
    featuredRows: ['entertainment'],
    posterImage: IMG_ASSETS.royalDrama,
    defaultStreamUrl:
      'https://da86m1sqpm3o0.cloudfront.net/28072023/smil:colorsmarathihd.smil/playlist.m3u8',
    hasDirectStream: true,
    tagline: 'Award-winning Marathi dramas & theatre',
  },
  {
    id: 'ch-sonyyay',
    epgId: '3507',
    number: 124,
    name: 'Sony YAY!',
    shortName: 'YAY!',
    logoText: 'SONY',
    logoSub: 'YAY!',
    logoUrl:
      'https://jiotv.catchup.cdn.jio.com/dare_images/images/Sony_YAY_Hin.png',
    accentFrom: '#F97316',
    accentTo: '#EA580C',
    language: 'Hindi',
    audioTracks: ['Hindi', 'English', 'Tamil', 'Telugu'],
    genre: 'Kids',
    tier: 'free',
    featuredRows: [],
    posterImage: IMG_ASSETS.wildlife,
    defaultStreamUrl: 'https://r2.amml.in/sony-yay/live.m3u8',
    hasDirectStream: true,
    tagline: 'Animated adventures in 4 Indian languages',
  },
  {
    id: 'ch-aastha',
    epgId: '175',
    number: 125,
    name: 'Aastha',
    shortName: 'AASTHA',
    logoText: 'AASTHA',
    logoSub: 'TV',
    logoUrl: 'https://jiotv.catchup.cdn.jio.com/dare_images/images/Aastha.png',
    accentFrom: '#D97706',
    accentTo: '#78350F',
    language: 'Hindi',
    audioTracks: ['Hindi'],
    genre: 'Devotional',
    tier: 'free',
    featuredRows: [],
    posterImage: IMG_ASSETS.royalDrama,
    defaultStreamUrl:
      'https://aasthaott.akamaized.net/110923/smil:aasthatv.smil/index.m3u8',
    hasDirectStream: true,
    tagline: 'Spiritual discourses, Yoga, Aarti & Vedic culture',
  },
  {
    id: 'ch-cnbctv18',
    epgId: '143',
    number: 126,
    name: 'CNBC TV18 Prime HD',
    shortName: 'CNBC 18',
    logoText: 'CNBC',
    logoSub: 'TV18',
    logoUrl:
      'https://jiotv.catchup.cdn.jio.com/dare_images/images/CNBC_TV18_Prime_HD.png',
    accentFrom: '#0369A1',
    accentTo: '#0F172A',
    language: 'English',
    audioTracks: ['English'],
    genre: 'Business',
    tier: 'free',
    featuredRows: [],
    posterImage: IMG_ASSETS.news,
    defaultStreamUrl:
      'https://n18syndication.akamaized.net/bpk-tv/CNBC_Tv18_Prime_HD_NW18_MOB/output01/index.m3u8',
    hasDirectStream: true,
    tagline: 'Dalal Street live markets, Sensex & corporate news',
  },
  {
    id: 'ch-goodtimes',
    epgId: '560',
    number: 127,
    name: 'GOOD TiMES',
    shortName: 'GOOD T',
    logoText: 'GOOD',
    logoSub: 'TIMES',
    logoUrl:
      'https://jiotv.catchup.cdn.jio.com/dare_images/images/NDTV_Good_Times.png',
    accentFrom: '#0D9488',
    accentTo: '#115E59',
    language: 'English',
    audioTracks: ['English', 'Hindi'],
    genre: 'Lifestyle',
    tier: 'free',
    featuredRows: [],
    posterImage: IMG_ASSETS.wildlife,
    defaultStreamUrl:
      'https://amg01448-samsungin-ndtvgoodtimes-samsungin-ad-gp.amagi.tv/playlist/amg01448-samsungin-ndtvgoodtimes-samsungin/playlist.m3u8',
    hasDirectStream: true,
    tagline: 'Travel, culinary journeys & lifestyle across India',
  },
  {
    id: 'ch-ddnews',
    epgId: '203',
    number: 128,
    name: 'DD News',
    shortName: 'DD NEWS',
    logoText: 'DD',
    logoSub: 'NEWS',
    logoUrl: 'https://jiotv.catchup.cdn.jio.com/dare_images/images/DD_News.png',
    accentFrom: '#1D4ED8',
    accentTo: '#1E3A8A',
    language: 'Hindi',
    audioTracks: ['Hindi', 'English'],
    genre: 'Infotainment',
    tier: 'free',
    featuredRows: [],
    posterImage: IMG_ASSETS.news,
    defaultStreamUrl: 'https://mumbai-edge.smartplaytv.in/DDNews/index.m3u8',
    backupStreamUrl: 'https://streams.tangotv.in/DDNEWS/ORIGIN/index.m3u8',
    hasDirectStream: true,
    tagline: 'Public service broadcasts, documentaries & current affairs',
  },
  {
    id: 'ch-sanandanews',
    number: 129,
    name: 'Sananda News',
    shortName: 'SANANDA',
    logoText: 'SANANDA',
    logoSub: 'NEWS',
    accentFrom: '#B91C1C',
    accentTo: '#1E293B',
    language: 'Bengali',
    audioTracks: ['Bengali', 'Hindi'],
    genre: 'News',
    tier: 'free',
    featuredRows: ['streaming', 'news'],
    posterImage: IMG_ASSETS.news,
    defaultStreamUrl:
      'https://live-stream.utkalbongo.com/utkalbongo/stream9/hls/sanandanewslive.m3u8',
    hasDirectStream: true,
    tagline: 'West Bengal & Kolkata regional breaking news & live updates',
  },
  {
    id: 'ch-discoverykidshindi',
    epgId: '554',
    number: 130,
    name: 'Discovery Kids Hindi',
    shortName: 'DISC KIDS',
    logoText: 'DISC',
    logoSub: 'KIDS',
    logoUrl:
      'https://jiotv.catchup.cdn.jio.com/dare_images/images/DiscoveryKidsHin1.png',
    accentFrom: '#16A34A',
    accentTo: '#15803D',
    language: 'Hindi',
    audioTracks: ['Hindi', 'English'],
    genre: 'Kids',
    tier: 'free',
    featuredRows: [],
    posterImage: IMG_ASSETS.wildlife,
    defaultStreamUrl:
      'https://vodzong.mjunoon.tv:8087/streamtest/disckids-157-1/playlist.m3u8',
    hasDirectStream: true,
    tagline: 'Little Singham, Fukrey Boyzzz & Discovery Kids live broadcast',
  },
  {
    id: 'ch-nickhindi',
    epgId: '545',
    number: 131,
    name: 'Nick Hindi',
    shortName: 'NICK',
    logoText: 'NICK',
    logoSub: 'HINDI',
    logoUrl:
      'https://jiotv.catchup.cdn.jio.com/dare_images/images/Nick_Hindi.png',
    accentFrom: '#F97316',
    accentTo: '#C2410C',
    language: 'Hindi',
    audioTracks: ['Hindi', 'English'],
    genre: 'Kids',
    tier: 'free',
    featuredRows: [],
    posterImage: IMG_ASSETS.wildlife,
    defaultStreamUrl: '/api/kids-live-144p/master.m3u8?ch=ch-nickhindi',
    hasDirectStream: true,
    tagline: 'Rudra, Shiva & Ninja Hattori — Nick Hindi original live broadcast',
  },
  {
    id: 'ch-cartoonnetwork',
    epgId: '816',
    number: 132,
    name: 'Cartoon Network Hindi',
    shortName: 'CN HINDI',
    logoText: 'CN',
    logoSub: 'HINDI',
    logoUrl:
      'https://jiotv.catchup.cdn.jio.com/dare_images/images/Cartoon_Network_Hindi.png',
    accentFrom: '#111827',
    accentTo: '#0284C7',
    language: 'Hindi',
    audioTracks: ['Hindi', 'English'],
    genre: 'Kids',
    tier: 'free',
    featuredRows: [],
    posterImage: IMG_ASSETS.wildlife,
    defaultStreamUrl:
      'https://vodzong.mjunoon.tv:8087/streamtest/cartoon-network-87/live/87H/chunks.m3u8',
    hasDirectStream: true,
    tagline: 'Tom & Jerry, Ben 10, Roll No 21 & Cartoon Network live',
  },
  {
    id: 'ch-greengoldtv',
    number: 133,
    name: 'Green Gold TV (Chhota Bheem)',
    shortName: 'CHHOTA B',
    logoText: 'GREEN',
    logoSub: 'GOLD TV',
    accentFrom: '#EA580C',
    accentTo: '#B45309',
    language: 'Hindi',
    audioTracks: ['Hindi'],
    genre: 'Kids',
    tier: 'free',
    featuredRows: [],
    posterImage: IMG_ASSETS.wildlife,
    defaultStreamUrl:
      'https://cc-szrmqvu8zkg16.akamaized.net/v1/master/3722c60a815c199d9c0ef36c5b73da68a62b09d1/cc-szrmqvu8zkg16/greengold/stream/grngld/playlist.m3u8',
    hasDirectStream: true,
    tagline: 'Official 24x7 Hindi Chhota Bheem, Mighty Raju & Super Bheem',
  },
  {
    id: 'ch-wowkidz',
    number: 134,
    name: 'WOW Kidz (Motu Patlu)',
    shortName: 'WOW KIDZ',
    logoText: 'WOW',
    logoSub: 'KIDZ',
    accentFrom: '#E11D48',
    accentTo: '#7C3AED',
    language: 'Hindi',
    audioTracks: ['Hindi'],
    genre: 'Kids',
    tier: 'free',
    featuredRows: [],
    posterImage: IMG_ASSETS.wildlife,
    defaultStreamUrl:
      'https://yuppparoriglin.akamaized.net/181224/smil:wowkidzhindi.smil/playlist.m3u8?hdnts=st=1735898689~exp=1835898688~acl=*~hmac=f5fe24724fe05481e3841f9eb5ab8efdee0a3dd83645ae9dcf45703f525bab7b',
    hasDirectStream: true,
    tagline: 'Official 24x7 Hindi Motu Patlu, Vir The Robot Boy & Chacha Bhatija',
  },
  {
    id: 'ch-pogohindi',
    epgId: '559',
    number: 135,
    name: 'Pogo Hindi',
    shortName: 'POGO',
    logoText: 'POGO',
    logoSub: 'HINDI',
    logoUrl:
      'https://jiotv.catchup.cdn.jio.com/dare_images/images/Pogo_Hindi.png',
    accentFrom: '#E11D48',
    accentTo: '#9F1239',
    language: 'Hindi',
    audioTracks: ['Hindi', 'English'],
    genre: 'Kids',
    tier: 'free',
    featuredRows: [],
    posterImage: IMG_ASSETS.wildlife,
    defaultStreamUrl: '/api/kids-live-144p/master.m3u8?ch=ch-pogohindi',
    hasDirectStream: true,
    needsProxy: true,
    strictOriginalRelay: true,
    originalBroadcaster: 'Warner Bros. Discovery India',
    tagline:
      'Pogo Live — Chhota Bheem, Little Singham, Smaashhing Simmba & Mighty Raju (Original Hindi Broadcast)',
  },
  {
    id: 'ch-doraemon',
    number: 136,
    name: 'Doraemon',
    shortName: 'DORAEMON',
    logoText: 'DORAE',
    logoSub: 'MON',
    logoUrl:
      'https://upload.wikimedia.org/wikipedia/commons/0/01/Doraemon_Merch_EN_Logo.svg',
    accentFrom: '#0284C7',
    accentTo: '#1D4ED8',
    language: 'Hindi',
    audioTracks: ['Hindi'],
    genre: 'Kids',
    tier: 'free',
    featuredRows: [],
    posterImage: IMG_ASSETS.wildlife,
    defaultStreamUrl: '/api/kids-live-144p/master.m3u8?ch=ch-doraemon',
    hasDirectStream: true,
    needsProxy: true,
    strictOriginalRelay: true,
    originalBroadcaster: 'TV Asahi / Fujiko Pro India',
    tagline:
      'Doraemon Live — Original 24x7 Doraemon Hindi Broadcast Episodes & Movies',
  },
  {
    id: 'ch-superhungama',
    epgId: '1392',
    number: 137,
    name: 'Super Hungama Hindi',
    shortName: 'S HUNGAMA',
    logoText: 'SUPER',
    logoSub: 'HUNGAMA',
    logoUrl:
      'https://jiotv.catchup.cdn.jio.com/dare_images/images/Super_Hungama.png',
    accentFrom: '#7C3AED',
    accentTo: '#4C1D95',
    language: 'Hindi',
    audioTracks: ['Hindi', 'English'],
    genre: 'Kids',
    tier: 'free',
    featuredRows: [],
    posterImage: IMG_ASSETS.wildlife,
    defaultStreamUrl: '/api/kids-live-144p/master.m3u8?ch=ch-superhungama',
    hasDirectStream: true,
    needsProxy: true,
    strictOriginalRelay: true,
    originalBroadcaster: 'Disney Star Kids India',
    tagline:
      'Super Hungama Live — Pokemon, Chuck Chicken, Beyblade & Shin-chan (Original Hindi Broadcast)',
  },
  {
    id: 'ch-disneyindiahindi',
    epgId: '1373',
    number: 138,
    name: 'Disney Channel India Hindi',
    shortName: 'DISNEY IN',
    logoText: 'DISNEY',
    logoSub: 'HINDI',
    logoUrl:
      'https://jiotv.catchup.cdn.jio.com/dare_images/images/Disney_Channel.png',
    accentFrom: '#1D4ED8',
    accentTo: '#0284C7',
    language: 'Hindi',
    audioTracks: ['Hindi', 'English', 'Tamil', 'Telugu'],
    genre: 'Kids',
    tier: 'free',
    featuredRows: ['streaming'],
    posterImage: IMG_ASSETS.wildlife,
    defaultStreamUrl:
      'http://4.30.180.36:8420/disneychannel/index.m3u8?token=test',
    hasDirectStream: true,
    needsProxy: true,
    strictOriginalRelay: true,
    originalBroadcaster: 'Disney Branded Television',
    tagline:
      'Disney Channel Live — Original 24x7 Disney Channel Broadcast Program & Shows',
  },
  {
    id: 'ch-sunbangla',
    epgId: '1669',
    number: 139,
    name: 'Sun Bangla',
    shortName: 'SUN BN',
    logoText: 'SUN',
    logoSub: 'BANGLA',
    logoUrl:
      'https://jiotv.catchup.cdn.jio.com/dare_images/images/Sun_Bangla.png',
    accentFrom: '#EA580C',
    accentTo: '#DC2626',
    language: 'Bengali',
    audioTracks: ['Bengali'],
    genre: 'Entertainment',
    tier: 'free',
    featuredRows: ['streaming', 'entertainment'],
    posterImage: IMG_ASSETS.royalDrama,
    defaultStreamUrl: 'http://premiumtvs.space:80/live/1Aoen7elp5/IgMJ60tmAa/3753.ts',
    backupStreamUrl: '/api/kids-live-144p/master.m3u8?ch=ch-sunbangla',
    hasDirectStream: true,
    needsProxy: true,
    strictOriginalRelay: true,
    originalBroadcaster: 'Sun TV Network',
    tagline:
      'Sun Bangla HD Live — Chhanagiri, Lakh Takar Lokkhi Labh, Shabaas Bhola & Latest Sun Bangla Broadcasts',
  },
  {
    id: 'ch-colorsbangla',
    epgId: '756',
    number: 140,
    name: 'Colors Bangla HD',
    shortName: 'COLORS BN',
    logoText: 'COLORS',
    logoSub: 'BANGLA',
    logoUrl:
      'https://jiotv.catchup.cdn.jio.com/dare_images/images/ColorsBanglaHD1.png',
    accentFrom: '#E11D48',
    accentTo: '#9333EA',
    language: 'Bengali',
    audioTracks: ['Bengali'],
    genre: 'Entertainment',
    tier: 'free',
    featuredRows: ['streaming', 'entertainment'],
    posterImage: IMG_ASSETS.royalDrama,
    defaultStreamUrl: 'http://premiumtvs.space:80/live/1Aoen7elp5/IgMJ60tmAa/98882.ts',
    backupStreamUrl: 'http://premiumtvs.space:80/live/1Aoen7elp5/IgMJ60tmAa/23306.ts',
    hasDirectStream: true,
    needsProxy: true,
    strictOriginalRelay: true,
    originalBroadcaster: 'JioStar / Viacom18 (Colors Bangla)',
    tagline:
      'Colors Bangla HD Live — Tui Je Amar, Bigg Boss Bangla, Sadhak Bamakhyapa, Kiranmala & Original Broadcasts',
  },
];

export const HERO_SLIDES: HeroSlide[] = [
  {
    id: 'hero-1',
    title: 'Aaj Tak Live: Non-Stop National Coverage',
    channelId: 'ch-aajtak',
    networkBadge: 'Aaj Tak',
    metadataLine: 'LIVE 24x7 · News · Hindi',
    description:
      'Original Aaj Tak live studio stream locked to freeze-free 144p with real-time XMLTV schedules.',
    image: IMG_ASSETS.news,
    tier: 'free',
  },
  {
    id: 'hero-2',
    title: 'DD Sports: Live Indian Stadium Broadcast',
    channelId: 'ch-geosports1',
    networkBadge: 'DD Sports',
    metadataLine: 'LIVE · Sports · English · Hindi',
    description:
      'Original DD Sports live broadcast with multi-language commentary engineered for low-RAM devices.',
    image: IMG_ASSETS.cricket,
    tier: 'free',
  },
  {
    id: 'hero-3',
    title: 'Colors Cineplex: Bollywood Blockbusters',
    channelId: 'ch-cineplex',
    networkBadge: 'Colors Cineplex',
    metadataLine: 'U/A 13+ · Movies · Hindi',
    description:
      'Watch Colors Cineplex original cinema programming uninterrupted at lowest bitrate with sound.',
    image: IMG_ASSETS.cinema,
    tier: 'premium',
  },
  {
    id: 'hero-4',
    title: 'Colors HD: Prime Time Original Drama',
    channelId: 'ch-colors',
    networkBadge: 'Colors HD',
    metadataLine: 'U/A 7+ · Entertainment · Hindi',
    description:
      'Original Colors HD broadcast paired with real-time official programme guides across 10 categories.',
    image: IMG_ASSETS.royalDrama,
    tier: 'premium',
  },
];

export const TRENDING_ITEMS: TrendingItem[] = [
  {
    id: 'tr-1',
    title: 'DD Sports Live Broadcast',
    channelId: 'ch-geosports1',
    category: 'Reality',
    thumbnail: IMG_ASSETS.cricket,
    airTimeLabel: 'LIVE NOW · Sports',
    durationMins: 180,
    rating: 'U',
    isLive: true,
  },
  {
    id: 'tr-2',
    title: 'Colors Cineplex Feature Presentation',
    channelId: 'ch-cineplex',
    category: 'Movies',
    thumbnail: IMG_ASSETS.cinema,
    airTimeLabel: 'On Air · Movies',
    durationMins: 142,
    rating: 'U/A 13+',
    isLive: true,
  },
  {
    id: 'tr-3',
    title: 'Aaj Tak 24x7 Live Studio',
    channelId: 'ch-aajtak',
    category: 'News',
    thumbnail: IMG_ASSETS.news,
    airTimeLabel: 'LIVE 24x7 · News',
    durationMins: 60,
    rating: 'U',
    isLive: true,
  },
  {
    id: 'tr-4',
    title: '9X Jalwa Evergreen Chartbusters',
    channelId: 'ch-9xjalwa',
    category: 'Chartbusters',
    thumbnail: IMG_ASSETS.music,
    airTimeLabel: 'On Air · Music',
    durationMins: 60,
    rating: 'U',
    isLive: true,
  },
  {
    id: 'tr-5',
    title: 'GOOD TiMES Culinary & Travel',
    channelId: 'ch-goodtimes',
    category: 'Reality',
    thumbnail: IMG_ASSETS.wildlife,
    airTimeLabel: 'Live · Lifestyle',
    durationMins: 52,
    rating: 'U',
    isLive: true,
  },
  {
    id: 'tr-6',
    title: 'Colors Tamil Prime Serials',
    channelId: 'ch-colorstamil',
    category: 'Drama',
    thumbnail: IMG_ASSETS.royalDrama,
    airTimeLabel: 'Live · Tamil',
    durationMins: 30,
    rating: 'U',
    isLive: true,
  },
];

// Channel-specific fallback schedule slot descriptors (used ONLY when a channel has no
// real-time XMLTV entry for a time slot; always prefixed/scoped uniquely to that original channel
// with strictly non-repeating consecutive blocks so no two channels look like duplicates).
const FALLBACK_SLOTS_BY_GENRE: Record<
  Genre,
  Array<{
    suffix: string;
    duration: number;
    rating: ProgramSlot['rating'];
    trendingCat: Exclude<TrendingCategory, 'All Genres'>;
  }>
> = {
  Entertainment: [
    { suffix: 'Morning Family Show', duration: 60, rating: 'U', trendingCat: 'Drama' },
    { suffix: 'Midday Serial Showcase', duration: 60, rating: 'U/A 7+', trendingCat: 'Drama' },
    { suffix: 'Afternoon Drama Hour', duration: 60, rating: 'U', trendingCat: 'Drama' },
    { suffix: 'Evening Daily Episode', duration: 60, rating: 'U/A 7+', trendingCat: 'Drama' },
    { suffix: 'Prime Time Special', duration: 60, rating: 'U/A 7+', trendingCat: 'Reality' },
    { suffix: 'Late Night Encore', duration: 60, rating: 'U', trendingCat: 'Drama' },
  ],
  News: [
    { suffix: 'Morning Headlines', duration: 60, rating: 'U', trendingCat: 'News' },
    { suffix: 'Midday Live Bulletin', duration: 60, rating: 'U', trendingCat: 'News' },
    { suffix: 'National Desk Live', duration: 60, rating: 'U', trendingCat: 'News' },
    { suffix: 'Evening Ground Report', duration: 60, rating: 'U', trendingCat: 'News' },
    { suffix: 'Prime Time Debate', duration: 60, rating: 'U', trendingCat: 'News' },
    { suffix: 'Midnight Newsroom', duration: 60, rating: 'U', trendingCat: 'News' },
  ],
  Movies: [
    { suffix: 'Morning Matinee Film', duration: 120, rating: 'U', trendingCat: 'Movies' },
    { suffix: 'Afternoon Cinema Feature', duration: 120, rating: 'U/A 13+', trendingCat: 'Movies' },
    { suffix: 'Evening Blockbuster', duration: 120, rating: 'U/A 13+', trendingCat: 'Movies' },
    { suffix: 'Prime Time Movie', duration: 120, rating: 'U/A 13+', trendingCat: 'Movies' },
    { suffix: 'Late Night Cinema', duration: 120, rating: 'U/A 13+', trendingCat: 'Movies' },
  ],
  Sports: [
    { suffix: 'Morning Sports Digest', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Live Match Coverage', duration: 120, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Pre-Match Studio Show', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Prime Arena Broadcast', duration: 120, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Post-Match Analysis', duration: 60, rating: 'U', trendingCat: 'Reality' },
  ],
  Music: [
    { suffix: 'Morning Melodies', duration: 60, rating: 'U', trendingCat: 'Chartbusters' },
    { suffix: 'Top 20 Countdown', duration: 60, rating: 'U', trendingCat: 'Chartbusters' },
    { suffix: 'Afternoon Hits', duration: 60, rating: 'U', trendingCat: 'Chartbusters' },
    { suffix: 'Evening Chartbusters', duration: 60, rating: 'U', trendingCat: 'Chartbusters' },
    { suffix: 'Night Unplugged Mix', duration: 60, rating: 'U', trendingCat: 'Chartbusters' },
  ],
  Kids: [
    { suffix: 'Morning Toon Club', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Adventure Animation', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'After-School Cartoons', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Evening Kids Fun Hour', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Bedtime Stories', duration: 60, rating: 'U', trendingCat: 'Reality' },
  ],
  Devotional: [
    { suffix: 'Prabhat Aarti & Bhajan', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Yoga & Wellness Live', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Spiritual Pravachan', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Sandhya Aarti Live', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Bhakti Sangeet', duration: 60, rating: 'U', trendingCat: 'Reality' },
  ],
  Business: [
    { suffix: 'Pre-Market Opening Bell', duration: 60, rating: 'U', trendingCat: 'News' },
    { suffix: 'Dalal Street Live Desk', duration: 60, rating: 'U', trendingCat: 'News' },
    { suffix: 'Midday Market Pulse', duration: 60, rating: 'U', trendingCat: 'News' },
    { suffix: 'Closing Bell & Sensex', duration: 60, rating: 'U', trendingCat: 'News' },
    { suffix: 'Global Markets Tonight', duration: 60, rating: 'U', trendingCat: 'News' },
  ],
  Infotainment: [
    { suffix: 'Discovery & Science Hour', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'India Heritage Special', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Wildlife Documentary', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'History & Culture Live', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Tech & Space Tonight', duration: 60, rating: 'U', trendingCat: 'Reality' },
  ],
  Lifestyle: [
    { suffix: 'Morning Wellness & Food', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Culinary Trail India', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Travel Diaries Live', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Style & Culture Evening', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Chef’s Table Showcase', duration: 60, rating: 'U', trendingCat: 'Reality' },
  ],
};

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

// Optional real-time EPG resolver injected by realtimeDirectory.ts when live XMLTV EPG is synced
type RealtimeScheduleLookup = (
  channel: Channel,
  dayOffset: number
) => ProgramSlot[] | null;

let realtimeLookupRef: RealtimeScheduleLookup | null = null;

export function registerRealtimeEpgLookup(fn: RealtimeScheduleLookup): void {
  realtimeLookupRef = fn;
  scheduleCache.clear();
}

// Memory-bounded LRU cache (max 40 channel-day schedules in RAM for low-end devices)
const MAX_SCHEDULE_CACHE = 40;
const scheduleCache = new Map<string, ProgramSlot[]>();

export function getChannelScheduleForDay(
  channel: Channel,
  dayOffset: number
): ProgramSlot[] {
  // 1. Always prioritize genuine real-time XMLTV EPG for this exact original channel (by epgId or channel name)!
  if (realtimeLookupRef) {
    const liveSlots = realtimeLookupRef(channel, dayOffset);
    if (liveSlots && liveSlots.length > 0) {
      return liveSlots;
    }
  }

  // 2. Channel-scoped fallback schedule (strictly unique per channel, zero consecutive duplicates)
  const key = `${channel.id}::${dayOffset}`;
  const cached = scheduleCache.get(key);
  if (cached) {
    scheduleCache.delete(key);
    scheduleCache.set(key, cached);
    return cached;
  }

  const DISNEY_INDIA_HINDI_SLOTS: Array<{
    suffix: string;
    duration: number;
    rating: ProgramSlot['rating'];
    trendingCat: Exclude<TrendingCategory, 'All Genres'>;
  }> = [
    { suffix: 'Doraemon (Hindi)', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Best of Luck Nikki', duration: 60, rating: 'U', trendingCat: 'Drama' },
    { suffix: 'Art Attack India (Hindi)', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Mickey Mouse Clubhouse (Hindi)', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Kiteretsu (Hindi)', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Phineas and Ferb (Hindi)', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'The Suite Life of Karan & Kabir', duration: 60, rating: 'U', trendingCat: 'Drama' },
    { suffix: 'Oye Jassie', duration: 60, rating: 'U', trendingCat: 'Drama' },
  ];

  const SUN_BANGLA_SLOTS: Array<{
    suffix: string;
    duration: number;
    rating: ProgramSlot['rating'];
    trendingCat: Exclude<TrendingCategory, 'All Genres'>;
  }> = [
    { suffix: 'Chhanagiri', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Lakh Takar Lokkhi Labh', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Roop Sagore Moner Manush', duration: 60, rating: 'U/A 7+', trendingCat: 'Drama' },
    { suffix: 'Prem Protigya', duration: 60, rating: 'U/A 7+', trendingCat: 'Drama' },
    { suffix: 'Bhalobashar Rong Route', duration: 60, rating: 'U/A 7+', trendingCat: 'Drama' },
    { suffix: 'Sunetra', duration: 60, rating: 'U/A 7+', trendingCat: 'Drama' },
    { suffix: 'Constable Manju', duration: 60, rating: 'U', trendingCat: 'Drama' },
    { suffix: 'Akash Kusum', duration: 60, rating: 'U/A 7+', trendingCat: 'Drama' },
  ];

  const DORAEMON_SLOTS: Array<{
    suffix: string;
    duration: number;
    rating: ProgramSlot['rating'];
    trendingCat: Exclude<TrendingCategory, 'All Genres'>;
  }> = [
    { suffix: 'Doraemon (Hindi)', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: "Doraemon: Nobita's Gadget Adventures", duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Doraemon Classic Episodes (Hindi)', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Doraemon the Movie: Nobita Bana Superhero', duration: 90, rating: 'U', trendingCat: 'Movies' },
    { suffix: 'Doraemon: Time Machine Special (Hindi)', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Doraemon & Friends Marathon (Hindi)', duration: 90, rating: 'U', trendingCat: 'Reality' },
  ];

  const SUPER_HUNGAMA_SLOTS: Array<{
    suffix: string;
    duration: number;
    rating: ProgramSlot['rating'];
    trendingCat: Exclude<TrendingCategory, 'All Genres'>;
  }> = [
    { suffix: 'Pokemon (Hindi)', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Chuck Chicken', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Pokémon the Series: Indigo League', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Beyblade Metal Masters (Hindi)', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Shin Chan (Hindi)', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Beyblade Metal Fury (Hindi)', duration: 60, rating: 'U', trendingCat: 'Reality' },
  ];

  const POGO_HINDI_SLOTS: Array<{
    suffix: string;
    duration: number;
    rating: ProgramSlot['rating'];
    trendingCat: Exclude<TrendingCategory, 'All Genres'>;
  }> = [
    { suffix: 'Chhota Bheem', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Smaashhing Simmba', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Little Singham', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Little Krishna Medleys', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Mighty Raju', duration: 60, rating: 'U', trendingCat: 'Reality' },
    { suffix: 'Grizzy and the Lemmings', duration: 60, rating: 'U', trendingCat: 'Reality' },
  ];

  const pool =
    channel.id === 'ch-disneyindiahindi'
      ? DISNEY_INDIA_HINDI_SLOTS
      : channel.id === 'ch-sunbangla'
        ? SUN_BANGLA_SLOTS
        : channel.id === 'ch-doraemon'
          ? DORAEMON_SLOTS
          : channel.id === 'ch-superhungama'
            ? SUPER_HUNGAMA_SLOTS
            : channel.id === 'ch-pogohindi'
              ? POGO_HINDI_SLOTS
              : FALLBACK_SLOTS_BY_GENRE[channel.genre] || FALLBACK_SLOTS_BY_GENRE.Entertainment;
  const seed = hashSeed(`${channel.id}-${dayOffset + 10}`);
  const slots: ProgramSlot[] = [];

  let cursor = 0;
  let idx = seed % pool.length;
  let slotNum = 0;

  while (cursor < 1440) {
    const template = pool[idx % pool.length];
    const remaining = 1440 - cursor;
    const duration = Math.min(template.duration, remaining);
    const dayTag = dayOffset === 0 ? '' : ' · Catch-Up';

    slots.push({
      id: `${channel.id}-d${dayOffset}-s${slotNum}`,
      channelId: channel.id,
      dayOffset,
      title:
        channel.id === 'ch-disneyindiahindi' ||
        channel.id === 'ch-sunbangla' ||
        channel.id === 'ch-doraemon' ||
        channel.id === 'ch-superhungama' ||
        channel.id === 'ch-pogohindi'
          ? template.suffix
          : `${channel.name}: ${template.suffix}`,
      genre: channel.genre,
      rating: template.rating,
      startMinutes: cursor,
      durationMinutes: duration,
      description: `Original ${channel.name} (${channel.language} ${channel.genre}) broadcast${dayTag}.`,
      thumbnail: channel.posterImage || GENRE_POSTER_MAP[channel.genre],
      trendingCategory: template.trendingCat,
      isRealtimeEpg: false,
    });

    cursor += duration;
    idx = (idx + 1) % pool.length; // Always advance strictly sequentially so no consecutive duplicate titles occur
    slotNum += 1;
  }

  if (scheduleCache.size >= MAX_SCHEDULE_CACHE) {
    const oldestKey = scheduleCache.keys().next().value;
    if (oldestKey) scheduleCache.delete(oldestKey);
  }
  scheduleCache.set(key, slots);
  return slots;
}

export function clearScheduleMemoryCache(): void {
  scheduleCache.clear();
}

export function getCurrentMinutesOfDay(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

export function getCurrentProgramForChannel(channel: Channel): ProgramSlot {
  const todaySlots = getChannelScheduleForDay(channel, 0);
  const nowMins = getCurrentMinutesOfDay();
  return (
    todaySlots.find(
      (s) =>
        nowMins >= s.startMinutes && nowMins < s.startMinutes + s.durationMinutes
    ) || todaySlots[0]
  );
}

export function formatMinutes24h(totalMins: number): string {
  const clamped = ((totalMins % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatMinutes12h(totalMins: number): string {
  const clamped = ((totalMins % 1440) + 1440) % 1440;
  const h24 = Math.floor(clamped / 60);
  const m = clamped % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

export function getDayLabel(dayOffset: number): {
  shortLabel: string;
  fullLabel: string;
  dateHeader: string;
} {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  const weekday = d.toLocaleDateString('en-IN', { weekday: 'short' });
  const dayNum = d.getDate();
  const month = d.toLocaleDateString('en-IN', { month: 'short' });
  if (dayOffset === 0) {
    return {
      shortLabel: 'Today',
      fullLabel: `Today, ${dayNum} ${month}`,
      dateHeader: `${weekday} ${dayNum} ${month}`,
    };
  }
  if (dayOffset === -1) {
    return {
      shortLabel: 'Yesterday',
      fullLabel: `Yesterday, ${dayNum} ${month}`,
      dateHeader: `${weekday} ${dayNum} ${month}`,
    };
  }
  return {
    shortLabel: `${weekday} ${dayNum}`,
    fullLabel: `${weekday}, ${dayNum} ${month}`,
    dateHeader: `${weekday} ${dayNum} ${month}`,
  };
}
