import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { spawn, type ChildProcess } from 'child_process';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Readable } from 'stream';
import { fileURLToPath } from 'url';
import zlib from 'zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const BROWSER_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

function isAllowedUpstreamUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    // Block loopback and private RFC1918/metadata hosts
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith('.internal') ||
      host.endsWith('.local')
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

interface ParsedMasterVariant {
  infLine: string;
  uriLine: string;
  resolvedUrl: string;
  bandwidth: number;
  height: number;
  isHevc: boolean;
  isAudioOnly: boolean;
}

function parseMasterVariants(
  manifestText: string,
  baseUrl: string
): {
  headerLines: string[];
  variants: ParsedMasterVariant[];
  hasExternalAudioGroup: boolean;
} {
  const lines = manifestText.split(/\r?\n/);
  const headerLines: string[] = [];
  const variants: ParsedMasterVariant[] = [];
  let hasExternalAudioGroup = false;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#EXT-X-MEDIA') && /TYPE=AUDIO/i.test(trimmed)) {
      hasExternalAudioGroup = true;
    }
    if (trimmed.startsWith('#EXT-X-STREAM-INF')) {
      let uriLine = '';
      let j = i + 1;
      while (j < lines.length) {
        const next = lines[j].trim();
        if (next && !next.startsWith('#')) {
          uriLine = next;
          break;
        }
        j++;
      }
      if (uriLine) {
        const bwMatch = trimmed.match(/BANDWIDTH=(\d+)/i);
        const resMatch = trimmed.match(/RESOLUTION=(\d+)x(\d+)/i);
        const codecsMatch = trimmed.match(/CODECS="([^"]+)"/i);
        const codecs = (codecsMatch?.[1] || '').toLowerCase();
        const isHevc = codecs.includes('hvc1') || codecs.includes('hev1');
        const height = resMatch ? Number(resMatch[2]) : 0;
        const bandwidth = bwMatch ? Number(bwMatch[1]) : 9999999;
        const isAudioOnly =
          height === 0 &&
          codecs.includes('mp4a') &&
          !codecs.includes('avc') &&
          !codecs.includes('hvc') &&
          !codecs.includes('hev');
        let resolvedUrl = uriLine;
        try {
          resolvedUrl = new URL(uriLine, baseUrl).toString();
        } catch {
          // Keep original
        }
        variants.push({
          infLine: lines[i],
          uriLine,
          resolvedUrl,
          bandwidth,
          height,
          isHevc,
          isAudioOnly,
        });
        i = j;
        continue;
      }
    } else if (trimmed.startsWith('#')) {
      headerLines.push(lines[i]);
    }
  }

  return { headerLines, variants, hasExternalAudioGroup };
}

function pickClearLowVariant(
  variants: ParsedMasterVariant[],
  maxHeight = 360
): ParsedMasterVariant | null {
  if (variants.length === 0) return null;
  const avcPool = variants.filter((v) => !v.isHevc && !v.isAudioOnly);
  const pool = avcPool.length > 0 ? avcPool : variants.filter((v) => !v.isAudioOnly);
  const usable = pool.length > 0 ? pool : variants;

  // Prefer visibly clear 216p-360p low-data variants over blurry <180p renditions
  const clearLow = usable.filter(
    (v) => v.height >= 216 && v.height <= maxHeight
  );
  if (clearLow.length > 0) {
    clearLow.sort((a, b) => b.height - a.height || a.bandwidth - b.bandwidth);
    return clearLow[0];
  }

  const withinCap = usable.filter((v) => v.height > 0 && v.height <= maxHeight);
  if (withinCap.length > 0) {
    withinCap.sort((a, b) => b.height - a.height || a.bandwidth - b.bandwidth);
    return withinCap[0];
  }

  const sorted = [...usable].sort((a, b) => {
    const scoreA = (a.height || 480) * 10000 + a.bandwidth / 1000;
    const scoreB = (b.height || 480) * 10000 + b.bandwidth / 1000;
    return scoreA - scoreB;
  });
  return sorted[0];
}

function filterMasterPlaylistByCap(
  manifestText: string,
  baseUrl: string,
  cap: string | undefined
): string {
  if (!cap || !manifestText.includes('#EXT-X-STREAM-INF')) {
    return manifestText;
  }
  const { headerLines, variants } = parseMasterVariants(manifestText, baseUrl);
  if (variants.length <= 1) {
    return manifestText;
  }
  const maxHeight =
    cap === '144p' ? 180 : cap === '240p' ? 288 : cap === '320p' ? 360 : 288;
  const chosen = pickClearLowVariant(variants, maxHeight);
  if (!chosen) return manifestText;

  return [...headerLines, chosen.infLine, chosen.uriLine].join('\n');
}

function rewriteHlsPlaylist(manifestText: string, baseUrl: string): string {
  const wrapProxy = (uri: string): string => {
    const trimmed = uri.trim();
    if (!trimmed || trimmed.startsWith('data:')) return trimmed;
    try {
      const resolved = new URL(trimmed, baseUrl).toString();
      return `/api/hls-proxy?url=${encodeURIComponent(resolved)}`;
    } catch {
      return trimmed;
    }
  };

  return manifestText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        // Rewrite URI="..." or URI='...' inside tags like #EXT-X-KEY, #EXT-X-MEDIA, #EXT-X-MAP
        if (trimmed.includes('URI=')) {
          return line
            .replace(/URI="([^"]+)"/g, (_m, uri) => `URI="${wrapProxy(uri)}"`)
            .replace(/URI='([^']+)'/g, (_m, uri) => `URI="${wrapProxy(uri)}"`);
        }
        return line;
      }
      return wrapProxy(trimmed);
    })
    .join('\n');
}

async function fetchUpstreamWithRetry(
  target: URL,
  rangeHeader: string | undefined,
  signal: AbortSignal
): Promise<Response> {
  const baseHeaders: Record<string, string> = {
    'User-Agent': BROWSER_UA,
    Accept: '*/*',
    'Accept-Language': 'en-IN,en;q=0.9',
  };
  if (rangeHeader) {
    baseHeaders.Range = rangeHeader;
  }

  let upstream = await fetch(target.toString(), {
    method: 'GET',
    headers: baseHeaders,
    redirect: 'follow',
    signal,
  });

  // Many Indian broadcasters/CDNs reject requests lacking Referer/Origin
  if (upstream.status === 403 || upstream.status === 401) {
    try {
      await upstream.body?.cancel();
    } catch {
      // Ignore cancel errors
    }
    upstream = await fetch(target.toString(), {
      method: 'GET',
      headers: {
        ...baseHeaders,
        Referer: `${target.origin}/`,
        Origin: target.origin,
      },
      redirect: 'follow',
      signal,
    });
  }

  return upstream;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));

  // CORS-safe Live HLS Stream & Segment Proxy for Indian TV channels
  app.options('/api/hls-proxy', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
    res.status(204).end();
  });

  app.head('/api/hls-proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const target = isAllowedUpstreamUrl(rawUrl);
    if (!target) {
      res.status(400).end();
      return;
    }
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.status(200).end();
  });

  app.get('/api/hls-proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const target = isAllowedUpstreamUrl(rawUrl);
    if (!target) {
      res.status(400).json({ error: 'Invalid or disallowed stream URL' });
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 11000);
    req.on('close', () => {
      clearTimeout(timeout);
      controller.abort();
    });

    try {
      const rangeHeader =
        typeof req.headers.range === 'string' ? req.headers.range : undefined;
      const upstream = await fetchUpstreamWithRetry(
        target,
        rangeHeader,
        controller.signal
      );

      clearTimeout(timeout);

      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader(
        'Access-Control-Expose-Headers',
        'Content-Length, Content-Range'
      );

      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status).send(`Upstream error ${upstream.status}`);
        return;
      }

      const contentType = upstream.headers.get('content-type') || '';
      const lowerCt = contentType.toLowerCase();
      const finalUrl = upstream.url || target.toString();
      const lowerUrl = finalUrl.toLowerCase();
      const isLikelyBinarySegment =
        /\.(ts|m4s|m4a|m4v|mp4|aac|mp3|key|bin|vtt|jpg|png)(\?|$)/i.test(
          lowerUrl
        ) ||
        lowerCt.includes('video/') ||
        lowerCt.includes('audio/') ||
        lowerCt.includes('mp2t');

      const rawLength = Number(upstream.headers.get('content-length') || 0);
      const isPlaylist =
        !isLikelyBinarySegment &&
        (lowerUrl.includes('.m3u8') ||
          lowerUrl.includes('playlist') ||
          lowerUrl.includes('manifest') ||
          lowerCt.includes('mpegurl') ||
          lowerCt.includes('vnd.apple.mpegurl') ||
          lowerCt.includes('text/plain') ||
          ((lowerCt === '' || lowerCt.includes('octet-stream')) &&
            rawLength > 0 &&
            rawLength < 256000));

      if (isPlaylist) {
        const buf = Buffer.from(await upstream.arrayBuffer());
        const head = buf.subarray(0, 64).toString('utf8').trimStart();
        if (head.startsWith('#EXTM3U')) {
          const text = buf.toString('utf8');
          const capParam =
            typeof req.query.cap === 'string' ? req.query.cap.trim().toLowerCase() : undefined;
          const filtered = filterMasterPlaylistByCap(text, finalUrl, capParam);
          const rewritten = rewriteHlsPlaylist(filtered, finalUrl);
          res.setHeader(
            'Content-Type',
            'application/vnd.apple.mpegurl; charset=utf-8'
          );
          res.setHeader(
            'Cache-Control',
            'no-cache, no-store, must-revalidate'
          );
          res.status(200).send(rewritten);
          return;
        }
        if (contentType) {
          res.setHeader('Content-Type', contentType);
        }
        res.status(upstream.status).send(buf);
        return;
      }

      // Binary media segment (.ts, .m4s, .aac, .mp4, .key) — stream directly
      if (contentType) {
        res.setHeader('Content-Type', contentType);
      }
      const contentLength = upstream.headers.get('content-length');
      if (contentLength) {
        res.setHeader('Content-Length', contentLength);
      }
      const contentRange = upstream.headers.get('content-range');
      if (contentRange) {
        res.setHeader('Content-Range', contentRange);
      }
      res.setHeader('Cache-Control', 'public, max-age=15');
      res.status(upstream.status);

      if (upstream.body) {
        const nodeStream = Readable.fromWeb(
          upstream.body as unknown as import('stream/web').ReadableStream
        );
        nodeStream.on('error', () => {
          if (!res.headersSent) {
            res.status(502).end();
          } else {
            res.end();
          }
        });
        nodeStream.pipe(res);
      } else {
        const buf = Buffer.from(await upstream.arrayBuffer());
        res.send(buf);
      }
    } catch {
      clearTimeout(timeout);
      if (!res.headersSent) {
        res.status(502).json({ error: 'Upstream stream unreachable' });
      } else {
        res.end();
      }
    }
  });

  // =========================================================================
  // True 144p Ultra-Low-Data Live Relay Transcoder (/api/hls-144p/*)
  // - Fast-path: if upstream already offers a native <=180p / <=240kbps AVC variant,
  //   serves ONLY that single native low-bitrate variant (0% CPU, <400ms start).
  // - Otherwise transcodes live on-the-fly with ffmpeg to 256x144 (~150-185 kbps total,
  //   saving up to 90%+ data on 720p/1080p streams!) with strict idle & concurrency cleanup.
  // =========================================================================
  interface TranscodeSession {
    id: string;
    upstreamUrl: string;
    dir: string;
    proc: ChildProcess;
    lastAccess: number;
    lastPlaylistSig: string;
    lastPlaylistAdvancedAt: number;
    exited: boolean;
    readyPromise: Promise<boolean>;
  }

  const MAX_TRANSCODE_SESSIONS = 2;
  const TRANSCODE_IDLE_MS = 22000;
  const TRANSCODE_STALE_MS = 14000;
  const transcodeSessions = new Map<string, TranscodeSession>();
  const TRANSCODE_ROOT = path.join(os.tmpdir(), 'geotv_ultra_144p');
  try {
    fs.rmSync(TRANSCODE_ROOT, { recursive: true, force: true });
    fs.mkdirSync(TRANSCODE_ROOT, { recursive: true });
  } catch {
    // Ignore tmp init errors
  }

  const destroyTranscodeSession = (id: string) => {
    const sess = transcodeSessions.get(id);
    if (!sess) return;
    transcodeSessions.delete(id);
    sess.exited = true;
    try {
      sess.proc.kill('SIGKILL');
    } catch {
      // Ignore
    }
    try {
      fs.rmSync(sess.dir, { recursive: true, force: true });
    } catch {
      // Ignore
    }
  };

  const cleanupAllTranscoders = () => {
    for (const id of Array.from(transcodeSessions.keys())) {
      destroyTranscodeSession(id);
    }
  };
  process.once('SIGINT', () => {
    cleanupAllTranscoders();
    process.exit(0);
  });
  process.once('SIGTERM', () => {
    cleanupAllTranscoders();
    process.exit(0);
  });
  process.once('exit', cleanupAllTranscoders);

  setInterval(() => {
    const now = Date.now();
    for (const [id, sess] of transcodeSessions.entries()) {
      const playlistStalled =
        sess.lastPlaylistSig !== '' &&
        now - sess.lastPlaylistAdvancedAt > TRANSCODE_STALE_MS;
      if (
        sess.exited ||
        now - sess.lastAccess > TRANSCODE_IDLE_MS ||
        playlistStalled
      ) {
        destroyTranscodeSession(id);
      }
    }
  }, 4000).unref();

  const extractPlaylistSegmentSig = (content: string): string =>
    content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#') && l.endsWith('.ts'))
      .join('|');

  const startOrReuse144pSession = (
    cacheKeyUrl: string,
    ffmpegInputUrl: string,
    originHeader: string,
    forceRefresh = false
  ): TranscodeSession => {
    const id = crypto
      .createHash('sha1')
      .update(cacheKeyUrl)
      .digest('hex')
      .slice(0, 12);

    const existing = transcodeSessions.get(id);
    if (existing && !existing.exited && !forceRefresh) {
      const playlistStalled =
        existing.lastPlaylistSig !== '' &&
        Date.now() - existing.lastPlaylistAdvancedAt > TRANSCODE_STALE_MS;
      if (!playlistStalled) {
        existing.lastAccess = Date.now();
        return existing;
      }
    }
    if (existing) {
      destroyTranscodeSession(id);
    }

    // Evict oldest session if at concurrency limit so channel switching never piles up CPU
    while (transcodeSessions.size >= MAX_TRANSCODE_SESSIONS) {
      let oldestId: string | null = null;
      let oldestTs = Infinity;
      for (const [sid, s] of transcodeSessions.entries()) {
        if (s.lastAccess < oldestTs) {
          oldestTs = s.lastAccess;
          oldestId = sid;
        }
      }
      if (oldestId) {
        destroyTranscodeSession(oldestId);
      } else {
        break;
      }
    }

    const dir = path.join(TRANSCODE_ROOT, id);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });

    const playlistPath = path.join(dir, 'index.m3u8');
    const segPattern = path.join(dir, 'seg_%05d.ts');

    const isRawTsLive = /\.ts(?:$|\?)/i.test(ffmpegInputUrl);
    const hlsDemuxFlags = isRawTsLive
      ? []
      : ['-re', '-live_start_index', '-3', '-allowed_extensions', 'ALL'];

    const ffArgs = [
      '-loglevel',
      'error',
      ...hlsDemuxFlags,
      '-fflags',
      '+genpts+discardcorrupt+igndts',
      '-err_detect',
      'ignore_err',
      '-analyzeduration',
      isRawTsLive ? '3000000' : '2000000',
      '-probesize',
      isRawTsLive ? '3000000' : '2000000',
      '-rw_timeout',
      '12000000',
      '-reconnect',
      '1',
      '-reconnect_streamed',
      '1',
      '-reconnect_on_network_error',
      '1',
      '-reconnect_delay_max',
      '2',
      '-user_agent',
      BROWSER_UA,
      '-headers',
      `Referer: ${originHeader}/\r\nOrigin: ${originHeader}\r\n`,
      '-i',
      ffmpegInputUrl,
      '-avoid_negative_ts',
      'make_zero',
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-vf',
      'scale=-2:144:flags=lanczos,unsharp=3:3:0.5:3:3:0.0,fps=24',
      '-af',
      'aresample=async=1:first_pts=0',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-profile:v',
      'main',
      '-level',
      '3.0',
      '-pix_fmt',
      'yuv420p',
      '-b:v',
      '145k',
      '-maxrate',
      '190k',
      '-bufsize',
      '380k',
      '-g',
      '48',
      '-keyint_min',
      '48',
      '-sc_threshold',
      '0',
      '-c:a',
      'aac',
      '-b:a',
      '64k',
      '-ac',
      '2',
      '-ar',
      '44100',
      '-f',
      'hls',
      '-hls_time',
      '2',
      '-hls_list_size',
      '14',
      '-hls_delete_threshold',
      '6',
      '-hls_flags',
      'delete_segments+independent_segments+omit_endlist+temp_file',
      '-hls_segment_filename',
      segPattern,
      playlistPath,
    ];

    const proc = spawn('ffmpeg', ffArgs, { stdio: ['ignore', 'ignore', 'pipe'] });
    let resolveReady!: (ok: boolean) => void;
    const readyPromise = new Promise<boolean>((resolve) => {
      resolveReady = resolve;
    });

    const startedAt = Date.now();
    const session: TranscodeSession = {
      id,
      upstreamUrl: cacheKeyUrl,
      dir,
      proc,
      lastAccess: startedAt,
      lastPlaylistSig: '',
      lastPlaylistAdvancedAt: startedAt,
      exited: false,
      readyPromise,
    };
    transcodeSessions.set(id, session);

    let settled = false;
    const finishReady = (ok: boolean) => {
      if (settled) return;
      settled = true;
      resolveReady(ok);
    };

    const poll = setInterval(() => {
      if (session.exited) {
        clearInterval(poll);
        finishReady(false);
        return;
      }
      try {
        if (fs.existsSync(playlistPath)) {
          const content = fs.readFileSync(playlistPath, 'utf8');
          const sig = extractPlaylistSegmentSig(content);
          if (sig) {
            if (sig !== session.lastPlaylistSig) {
              session.lastPlaylistSig = sig;
              session.lastPlaylistAdvancedAt = Date.now();
            }
            const segCount = sig.split('|').length;
            // Wait for 2 segments (~4s smooth anti-freeze cushion) or 1 segment after 5s
            if (segCount >= 2 || Date.now() - startedAt >= 5200) {
              clearInterval(poll);
              finishReady(true);
            }
          }
        }
      } catch {
        // Keep polling
      }
    }, 180);

    const startupTimer = setTimeout(() => {
      clearInterval(poll);
      if (!settled) {
        finishReady(false);
        destroyTranscodeSession(id);
      }
    }, 11500);

    proc.on('exit', () => {
      session.exited = true;
      clearInterval(poll);
      clearTimeout(startupTimer);
      finishReady(false);
    });
    proc.on('error', () => {
      session.exited = true;
      clearInterval(poll);
      clearTimeout(startupTimer);
      finishReady(false);
    });

    return session;
  };

  app.get('/api/hls-144p/master.m3u8', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const target = isAllowedUpstreamUrl(rawUrl);
    if (!target) {
      res.status(400).json({ error: 'Invalid stream URL' });
      return;
    }

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

    const ctrl = new AbortController();
    const probeTimeout = setTimeout(() => ctrl.abort(), 3500);
    req.on('close', () => {
      clearTimeout(probeTimeout);
      ctrl.abort();
    });

    let ffmpegInputUrl = target.toString();
    let originHeader = target.origin;

    try {
      const probe = await fetchUpstreamWithRetry(target, undefined, ctrl.signal);
      clearTimeout(probeTimeout);
      if (!probe.ok) {
        res.status(probe.status).send(`Upstream error ${probe.status}`);
        return;
      }

      const finalUrl = probe.url || target.toString();
      try {
        originHeader = new URL(finalUrl).origin;
      } catch {
        // Keep target origin
      }

      const contentType = (probe.headers.get('content-type') || '').toLowerCase();
      const isRawTsBroadcast =
        /\.ts(?:$|\?)/i.test(target.pathname) ||
        /\.ts(?:$|\?)/i.test(finalUrl) ||
        contentType.includes('video/mp2t') ||
        contentType.includes('application/octet-stream');

      if (isRawTsBroadcast) {
        // Never buffer an infinite live MPEG-TS broadcast via probe.text(); close probe & hand directly to ffmpeg 144p transcoder
        try {
          await probe.body?.cancel();
        } catch {
          // Ignore cancel errors
        }
        ffmpegInputUrl = finalUrl;
      } else {
        const text = await probe.text();
        if (!text.trimStart().startsWith('#EXTM3U')) {
          res.status(502).send('Upstream is not a valid HLS playlist');
          return;
        }

        if (text.includes('#EXT-X-STREAM-INF')) {
          const { variants, hasExternalAudioGroup } = parseMasterVariants(
            text,
            finalUrl
          );
          const lowest144 = pickClearLowVariant(variants, 180);
          if (lowest144) {
            // Fast-path ONLY when upstream already provides a genuine native <=180p (144p) AVC stream
            if (
              !lowest144.isHevc &&
              !lowest144.isAudioOnly &&
              ((lowest144.height > 0 &&
                lowest144.height <= 180 &&
                lowest144.bandwidth <= 300000) ||
                (lowest144.height === 0 &&
                  lowest144.bandwidth > 0 &&
                  lowest144.bandwidth <= 260000))
            ) {
              const filtered = filterMasterPlaylistByCap(text, finalUrl, '144p');
              const rewritten = rewriteHlsPlaylist(filtered, finalUrl);
              res.setHeader(
                'Content-Type',
                'application/vnd.apple.mpegurl; charset=utf-8'
              );
              res.status(200).send(rewritten);
              return;
            }

            // Feed clean low upstream rendition to ffmpeg so 144p transcoding starts fast & sharp
            const sourcePick = pickClearLowVariant(variants, 360) || lowest144;
            if (!hasExternalAudioGroup && sourcePick.resolvedUrl) {
              ffmpegInputUrl = sourcePick.resolvedUrl;
            } else {
              ffmpegInputUrl = finalUrl;
            }
          }
        } else {
          ffmpegInputUrl = finalUrl;
        }
      }
    } catch {
      clearTimeout(probeTimeout);
      if (!res.headersSent) {
        res.status(502).send('Upstream probe failed');
      }
      return;
    }

    const forceRefresh = req.query.refresh === '1';
    const session = startOrReuse144pSession(
      target.toString(),
      ffmpegInputUrl,
      originHeader,
      forceRefresh
    );
    const ready = await session.readyPromise;
    if (!ready || session.exited) {
      if (!res.headersSent) {
        res.status(502).send('144p live transcoder unavailable');
      }
      return;
    }

    session.lastAccess = Date.now();
    const masterPlaylist = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      '#EXT-X-STREAM-INF:BANDWIDTH=235000,AVERAGE-BANDWIDTH=220000,RESOLUTION=256x144,FRAME-RATE=24.000,CODECS="avc1.4d401e,mp4a.40.2"',
      `/api/hls-144p/stream/${session.id}/index.m3u8`,
    ].join('\n');

    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
    res.status(200).send(masterPlaylist);
  });

  app.get('/api/hls-144p/stream/:id/index.m3u8', (req, res) => {
    const id = req.params.id.replace(/[^a-f0-9]/gi, '');
    const session = transcodeSessions.get(id);
    if (!session || session.exited) {
      res.status(404).send('144p relay session expired');
      return;
    }
    const now = Date.now();
    session.lastAccess = now;
    const playlistPath = path.join(session.dir, 'index.m3u8');
    try {
      const content = fs.readFileSync(playlistPath, 'utf8');
      const sig = extractPlaylistSegmentSig(content);
      if (sig) {
        if (sig !== session.lastPlaylistSig) {
          session.lastPlaylistSig = sig;
          session.lastPlaylistAdvancedAt = now;
        } else if (now - session.lastPlaylistAdvancedAt > TRANSCODE_STALE_MS) {
          destroyTranscodeSession(id);
          res.status(503).send('144p relay stalled; reconnecting');
          return;
        }
      }
      const rewritten = content
        .split(/\r?\n/)
        .map((line) => {
          const trimmed = line.trim();
          if (trimmed && !trimmed.startsWith('#') && trimmed.endsWith('.ts')) {
            return `/api/hls-144p/seg/${session.id}/${encodeURIComponent(trimmed)}`;
          }
          return line;
        })
        .join('\n');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.status(200).send(rewritten);
    } catch {
      res.status(404).send('Playlist not ready');
    }
  });

  app.get('/api/hls-144p/seg/:id/:file', (req, res) => {
    const id = req.params.id.replace(/[^a-f0-9]/gi, '');
    const file = path.basename(req.params.file);
    if (!/^seg_\d+\.ts$/.test(file)) {
      res.status(400).end();
      return;
    }
    const session = transcodeSessions.get(id);
    if (!session) {
      res.status(404).end();
      return;
    }
    session.lastAccess = Date.now();
    const segPath = path.join(session.dir, file);
    if (!fs.existsSync(segPath)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'video/mp2t');
    res.setHeader('Cache-Control', 'public, max-age=10');
    res.sendFile(segPath);
  });

  // Strict Same-Channel Live Relay Index (cached live Indian broadcast mirrors; ZERO cross-channel matching)
  const CHANNEL_RELAY_TTL_MS = 30 * 60 * 1000;
  interface RelayEntry {
    name: string;
    url: string;
  }
  let relayIndexCache: {
    loadedAt: number;
    exact: Map<string, RelayEntry[]>;
    base: Map<string, RelayEntry[]>;
  } | null = null;
  let relayIndexPromise: Promise<{
    loadedAt: number;
    exact: Map<string, RelayEntry[]>;
    base: Map<string, RelayEntry[]>;
  }> | null = null;

  const NETWORK_BRAND_TOKENS = [
    'sun',
    'star',
    'jalsha',
    'zee',
    'colors',
    'sony',
    'dangal',
    'aajtak',
    'abp',
    'news18',
    'disney',
    'doraemon',
    'nick',
    'pogo',
    'hungama',
    'cartoonnetwork',
    'discovery',
    'dd',
    'ptc',
    'b4u',
    'aastha',
    'cnbc',
    'ndtv',
    'republic',
    'sananda',
  ] as const;

  const extractNetworkBrands = (raw: string): Set<string> => {
    const cleaned = raw
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const compact = cleaned.replace(/\s+/g, '');
    const words = new Set(cleaned.split(' ').filter(Boolean));
    const found = new Set<string>();
    for (const token of NETWORK_BRAND_TOKENS) {
      if (words.has(token) || (token.length >= 4 && compact.includes(token))) {
        found.add(token);
      }
    }
    return found;
  };

  const isSameBroadcasterChannel = (
    requestedName: string,
    candidateName: string,
    candidateUrl: string
  ): boolean => {
    const reqBrands = extractNetworkBrands(requestedName);
    const candNameBrands = extractNetworkBrands(candidateName);
    const candUrlBrands = extractNetworkBrands(candidateUrl);

    // Every brand token in the candidate name MUST exist in the requested name and vice-versa
    for (const b of reqBrands) {
      if (!candNameBrands.has(b)) return false;
    }
    for (const b of candNameBrands) {
      if (!reqBrands.has(b)) return false;
    }
    // Reject if the stream URL explicitly names a rival broadcaster (e.g. star/jalsha URL for Sun Bangla)
    for (const b of candUrlBrands) {
      if (reqBrands.size > 0 && !reqBrands.has(b)) return false;
    }
    // Prevent Disney sub-brands (Disney Channel vs Disney Junior vs Disney XD) from cross-relaying
    if (reqBrands.has('disney')) {
      const reqSub = /\b(junior|jr)\b/i.test(requestedName)
        ? 'junior'
        : /\bxd\b/i.test(requestedName)
          ? 'xd'
          : 'channel';
      const candSub = /\b(junior|jr)\b/i.test(candidateName)
        ? 'junior'
        : /\bxd\b/i.test(candidateName)
          ? 'xd'
          : 'channel';
      if (reqSub !== candSub) return false;
    }
    // Prevent Hungama vs Super Hungama from cross-relaying
    if (reqBrands.has('hungama')) {
      const reqSuper = /super\s*hungama/i.test(requestedName);
      const candSuper = /super\s*hungama/i.test(candidateName);
      if (reqSuper !== candSuper) return false;
    }
    return true;
  };

  const normalizeExactChannelKey = (raw: string): string =>
    raw
      .replace(/\s*\([^)]*\)/g, ' ')
      .replace(/\s*\[[^\]]*\]/g, ' ')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

  const normalizeBaseChannelKey = (raw: string): string =>
    raw
      .replace(/\s*\([^)]*\)/g, ' ')
      .replace(/\s*\[[^\]]*\]/g, ' ')
      .replace(/\b(hd|sd|fhd|uhd|4k|stb|1080p|720p|576i|480p|live)\b/gi, ' ')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

  const getSameChannelRelayIndex = async () => {
    if (
      relayIndexCache &&
      Date.now() - relayIndexCache.loadedAt < CHANNEL_RELAY_TTL_MS
    ) {
      return relayIndexCache;
    }
    if (relayIndexPromise) return relayIndexPromise;

    relayIndexPromise = (async () => {
      const exact = new Map<string, RelayEntry[]>();
      const base = new Map<string, RelayEntry[]>();
      const relaySources = [
        'https://raw.githubusercontent.com/iptv-org/iptv/master/streams/in.m3u',
        'https://iptv-org.github.io/iptv/categories/kids.m3u',
        'https://iptv-org.github.io/iptv/languages/hin.m3u',
        'https://iptv-org.github.io/iptv/languages/ben.m3u',
        'https://iptv-org.github.io/iptv/countries/pk.m3u',
      ];
      const pushEntry = (
        map: Map<string, RelayEntry[]>,
        key: string,
        entry: RelayEntry
      ) => {
        if (!key || key.length < 4) return;
        const list = map.get(key) || [];
        if (!list.some((item) => item.url === entry.url)) {
          list.push(entry);
          map.set(key, list);
        }
      };

      const results = await Promise.allSettled(
        relaySources.map(async (srcUrl) => {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 7500);
          try {
            const r = await fetch(srcUrl, {
              headers: { 'User-Agent': BROWSER_UA },
              signal: ctrl.signal,
            });
            if (!r.ok) return '';
            return await r.text();
          } finally {
            clearTimeout(t);
          }
        })
      );

      for (const resItem of results) {
        if (resItem.status !== 'fulfilled' || !resItem.value) continue;
        const lines = resItem.value.split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          if (!line.startsWith('#EXTINF')) continue;
          const namePart = line.split(',').slice(1).join(',').trim();
          let streamUrl = '';
          for (let j = i + 1; j < Math.min(lines.length, i + 4); j++) {
            const candidate = lines[j].trim();
            if (candidate.startsWith('http://') || candidate.startsWith('https://')) {
              streamUrl = candidate;
              break;
            }
          }
          if (!namePart || !streamUrl || !isAllowedUpstreamUrl(streamUrl)) {
            continue;
          }
          if (
            /playlisttest|giatv-209902|giatv-210448|giatv-209622|27\.124\.71\.27\/Sun_Bangla|103\.16\.24\.4:8083\/12\.m3u8/i.test(
              streamUrl
            )
          ) {
            continue;
          }

          const exactKey = normalizeExactChannelKey(namePart);
          const baseKey = normalizeBaseChannelKey(namePart);
          const entry: RelayEntry = { name: namePart, url: streamUrl };
          pushEntry(exact, exactKey, entry);
          if (baseKey.length >= 5) {
            pushEntry(base, baseKey, entry);
          }
        }
      }
      const next = { loadedAt: Date.now(), exact, base };
      if (exact.size > 0 || !relayIndexCache) {
        relayIndexCache = next;
      }
      relayIndexPromise = null;
      return relayIndexCache || next;
    })();

    return relayIndexPromise;
  };

  app.get('/api/channel-relay', async (req, res) => {
    const channelName =
      typeof req.query.name === 'string' ? req.query.name.trim() : '';
    const excludeRaw =
      typeof req.query.exclude === 'string' ? req.query.exclude : '';

    if (!channelName || channelName.length < 2) {
      res.status(400).json({ channel: channelName, relays: [] });
      return;
    }

    const excluded = new Set(
      excludeRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    );

    try {
      const idx = await getSameChannelRelayIndex();
      const exactKey = normalizeExactChannelKey(channelName);
      const baseKey = normalizeBaseChannelKey(channelName);

      const collected: string[] = [];
      const seen = new Set<string>();
      const addList = (entries: RelayEntry[] | undefined) => {
        if (!entries) return;
        for (const item of entries) {
          if (seen.has(item.url) || excluded.has(item.url)) continue;
          if (!isSameBroadcasterChannel(channelName, item.name, item.url)) {
            continue;
          }
          seen.add(item.url);
          collected.push(item.url);
        }
      };

      // Strictly match ONLY this exact channel & verified broadcaster (zero cross-channel relays)
      addList(idx.exact.get(exactKey));
      if (collected.length < 4 && baseKey.length >= 5) {
        addList(idx.base.get(baseKey));
      }

      // Prefer HTTPS reliable CDNs before raw HTTP IP endpoints
      collected.sort((a, b) => {
        const score = (u: string) => {
          let s = 0;
          if (u.startsWith('https://')) s += 4;
          if (/cloudfront|akamaized|amagi|wiseplayout|smartplaytv|intoday|tangotv/i.test(u)) s += 3;
          if (/pishow\.tv/i.test(u)) s -= 1;
          return s;
        };
        return score(b) - score(a);
      });

      res.setHeader('Cache-Control', 'public, max-age=300');
      res.status(200).json({
        channel: channelName,
        relays: collected.slice(0, 6),
      });
    } catch {
      res.status(200).json({ channel: channelName, relays: [] });
    }
  });

  // Real-Time Indian XMLTV EPG Aggregator (merges live DishTV/D2H IN4 + JioTV mitthu786 + JioTV IN1)
  // Returns deduplicated compact gzipped JSON (~350KB) indexed by epgId + lightweight nameToId alias table.
  type CompactEpgTuple = [number, number, number, string, string];
  interface AggregatedEpgPayload {
    syncedAt: number;
    istDateKey: string;
    channelsWithEpg: number;
    totalProgrammes: number;
    sources: string[];
    byEpgId: Record<string, CompactEpgTuple[]>;
    nameToId: Record<string, string>;
  }

  const EPG_SERVER_TTL_MS = 2 * 60 * 60 * 1000;
  let cachedEpgPayload: AggregatedEpgPayload | null = null;
  let cachedEpgGzip: Buffer | null = null;
  let epgBuildPromise: Promise<AggregatedEpgPayload> | null = null;

  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

  const decodeXmlText = (str: string): string =>
    str
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#039;|&#39;|&apos;/g, "'")
      .replace(/\s+/g, ' ')
      .trim();

  const parseXmltvUtcMs = (raw: string): number | null => {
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
    return Date.UTC(year, month, day, hour, min, sec) - offsetMs;
  };

  const toIstDayAndMin = (utcMs: number): { istDayIndex: number; startMin: number } => {
    const istMs = utcMs + IST_OFFSET_MS;
    const d = new Date(istMs);
    const istDayIndex = Math.floor(
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 86400000
    );
    const startMin = d.getUTCHours() * 60 + d.getUTCMinutes();
    return { istDayIndex, startMin };
  };

  const getCurrentIstDayIndex = (): { istDayIndex: number; istDateKey: string } => {
    const d = new Date(Date.now() + IST_OFFSET_MS);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth();
    const day = d.getUTCDate();
    return {
      istDayIndex: Math.floor(Date.UTC(y, m, day) / 86400000),
      istDateKey: `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    };
  };

  const normalizeEpgChannelName = (raw: string): string =>
    raw
      .replace(/\s*\([^)]*\)/g, ' ')
      .replace(/\s*\[[^\]]*\]/g, ' ')
      .replace(/\.in$/i, '')
      .replace(/[._-]+/g, ' ')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

  const normalizeEpgBaseName = (raw: string): string =>
    raw
      .replace(/\s*\([^)]*\)/g, ' ')
      .replace(/\s*\[[^\]]*\]/g, ' ')
      .replace(/\.in$/i, '')
      .replace(/[._-]+/g, ' ')
      .replace(/\b(hd|sd|fhd|uhd|4k|tv|india|channel|live|duplicate\d*)\b/gi, ' ')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

  const consolidateEpgTuples = (
    rawList: CompactEpgTuple[]
  ): CompactEpgTuple[] => {
    if (rawList.length <= 1) return rawList;
    const sorted = [...rawList].sort((a, b) =>
      a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]
    );
    const merged: CompactEpgTuple[] = [];
    for (const item of sorted) {
      const prev = merged[merged.length - 1];
      if (prev && prev[0] === item[0]) {
        const prevEnd = prev[1] + prev[2];
        const sameTitle = prev[3].toLowerCase() === item[3].toLowerCase();
        // Merge consecutive identical-title ad-break slices (up to 6m gap, max 240m block)
        if (sameTitle && item[1] <= prevEnd + 6) {
          const newEnd = Math.min(1440, Math.max(prevEnd, item[1] + item[2]));
          const newDur = Math.min(240, newEnd - prev[1]);
          if (newDur > prev[2]) {
            prev[2] = newDur;
          }
          if (!prev[4] && item[4]) prev[4] = item[4];
          continue;
        }
        if (item[1] === prev[1]) {
          continue;
        }
        if (item[1] < prevEnd) {
          const trimmedPrevDur = item[1] - prev[1];
          if (trimmedPrevDur >= 10) {
            prev[2] = trimmedPrevDur;
          } else {
            continue;
          }
        }
      }
      merged.push([...item] as CompactEpgTuple);
    }
    return merged;
  };

  const fetchAndParseXmltvSource = async (
    url: string,
    timeoutMs: number,
    todayIstDay: number,
    allowAnchorLatestToToday: boolean
  ): Promise<{
    channels: Map<string, string>;
    programmes: Map<string, CompactEpgTuple[]>;
  }> => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const resp = await fetch(url, {
        headers: { 'User-Agent': BROWSER_UA },
        signal: ctrl.signal,
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const buf = Buffer.from(await resp.arrayBuffer());
      const xml =
        url.endsWith('.gz') || (buf[0] === 0x1f && buf[1] === 0x8b)
          ? zlib.gunzipSync(buf).toString('utf8')
          : buf.toString('utf8');

      const channels = new Map<string, string>();
      const chRegex =
        /<channel\s+id="([^"]+)"[^>]*>([\s\S]*?)<\/channel>/g;
      const dispRegex = /<display-name[^>]*>([^<]+)<\/display-name>/;
      let cm: RegExpExecArray | null;
      while ((cm = chRegex.exec(xml)) !== null) {
        const dm = dispRegex.exec(cm[2]);
        if (dm) {
          channels.set(cm[1].trim(), decodeXmlText(dm[1]));
        }
      }

      const rawByCh = new Map<
        string,
        Array<[number, number, number, string, string]>
      >();
      let maxIstDay = 0;

      const progRegex = /<programme\s+([^>]+)>([\s\S]*?)<\/programme>/g;
      const startAttr = /start="([^"]+)"/;
      const stopAttr = /stop="([^"]+)"/;
      const chAttr = /channel="([^"]+)"/;
      const titleEnRegex = /<title[^>]*lang="en[^"]*"[^>]*>([^<]+)<\/title>/i;
      const titleAnyRegex = /<title[^>]*>([^<]+)<\/title>/;
      const descEnRegex = /<desc[^>]*lang="en[^"]*"[^>]*>([^<]+)<\/desc>/i;
      const descAnyRegex = /<desc[^>]*>([^<]+)<\/desc>/;

      let pm: RegExpExecArray | null;
      while ((pm = progRegex.exec(xml)) !== null) {
        const attrs = pm[1];
        const body = pm[2];
        const sm = startAttr.exec(attrs);
        const em = stopAttr.exec(attrs);
        const chm = chAttr.exec(attrs);
        if (!sm || !em || !chm) continue;

        const startUtc = parseXmltvUtcMs(sm[1]);
        const stopUtc = parseXmltvUtcMs(em[1]);
        if (startUtc === null || stopUtc === null) continue;

        const { istDayIndex, startMin } = toIstDayAndMin(startUtc);
        if (istDayIndex > maxIstDay) maxIstDay = istDayIndex;

        const durMin = Math.max(
          15,
          Math.min(300, Math.round((stopUtc - startUtc) / 60000))
        );
        const tm = titleEnRegex.exec(body) || titleAnyRegex.exec(body);
        if (!tm) continue;
        const title = decodeXmlText(tm[1]);
        if (!title) continue;

        const dm = descEnRegex.exec(body) || descAnyRegex.exec(body);
        const desc = dm ? decodeXmlText(dm[1]).slice(0, 110) : '';

        const chId = chm[1].trim();
        let arr = rawByCh.get(chId);
        if (!arr) {
          arr = [];
          rawByCh.set(chId, arr);
        }
        if (arr.length < 160) {
          arr.push([istDayIndex, startMin, durMin, title, desc]);
        }
      }

      const hasToday = maxIstDay >= todayIstDay;
      const anchorDay =
        hasToday || !allowAnchorLatestToToday
          ? todayIstDay
          : maxIstDay > 0
            ? maxIstDay
            : todayIstDay;

      const programmes = new Map<string, CompactEpgTuple[]>();
      rawByCh.forEach((entries, chId) => {
        const mapped: CompactEpgTuple[] = [];
        for (const [istDay, startMin, durMin, title, desc] of entries) {
          const dayOffset = istDay - anchorDay;
          if (dayOffset < -7 || dayOffset > 0) continue;
          const clampedDur = Math.min(durMin, Math.max(15, 1440 - startMin));
          mapped.push([dayOffset, startMin, clampedDur, title, desc]);
        }
        if (mapped.length > 0) {
          programmes.set(chId, consolidateEpgTuples(mapped));
        }
      });

      return { channels, programmes };
    } finally {
      clearTimeout(timer);
    }
  };

  const mergeChannelSchedules = (
    primary: CompactEpgTuple[] | undefined,
    secondary: CompactEpgTuple[] | undefined
  ): CompactEpgTuple[] => {
    if (!primary || primary.length === 0) return secondary || [];
    if (!secondary || secondary.length === 0) return primary;

    const result: CompactEpgTuple[] = primary.map(
      (t) => [...t] as CompactEpgTuple
    );
    for (const sec of secondary) {
      const secStart = sec[1];
      const secEnd = sec[1] + sec[2];
      const overlapsPrimary = primary.some(
        (p) => p[0] === sec[0] && secStart < p[1] + p[2] && secEnd > p[1]
      );
      if (!overlapsPrimary) {
        result.push([...sec] as CompactEpgTuple);
      }
    }
    return consolidateEpgTuples(result);
  };

  const buildAggregatedIndianEpg = async (): Promise<AggregatedEpgPayload> => {
    const { istDayIndex, istDateKey } = getCurrentIstDayIndex();

    const [in4Res, mitthuRes, in1Res] = await Promise.allSettled([
      fetchAndParseXmltvSource(
        'https://epgshare01.online/epgshare01/epg_ripper_IN4.xml.gz',
        15000,
        istDayIndex,
        false
      ),
      fetchAndParseXmltvSource(
        'https://raw.githubusercontent.com/mitthu786/tvepg/main/jiotv/epg.xml.gz',
        14000,
        istDayIndex,
        true
      ),
      fetchAndParseXmltvSource(
        'https://epgshare01.online/epgshare01/epg_ripper_IN1.xml.gz',
        18000,
        istDayIndex,
        false
      ),
    ]);

    const in4ByName = new Map<string, CompactEpgTuple[]>();
    const canonicalById = new Map<string, CompactEpgTuple[]>();
    const nameToIdMap = new Map<string, string>();
    const sources: string[] = [];

    const bindAliases = (displayName: string, canonicalId: string) => {
      const exactKey = normalizeEpgChannelName(displayName);
      const baseKey = normalizeEpgBaseName(displayName);
      if (exactKey.length >= 2) {
        nameToIdMap.set(exactKey, canonicalId);
      }
      if (baseKey.length >= 4 && baseKey !== exactKey && !nameToIdMap.has(baseKey)) {
        nameToIdMap.set(baseKey, canonicalId);
      }
    };

    // 1. Index live TODAY English DishTV/D2H IN4 schedules first
    if (in4Res.status === 'fulfilled' && in4Res.value.programmes.size > 0) {
      sources.push('IN4-Live');
      in4Res.value.programmes.forEach((tuples, chId) => {
        const dname = in4Res.value.channels.get(chId) || chId;
        const exactKey = normalizeEpgChannelName(dname);
        const baseKey = normalizeEpgBaseName(dname);
        if (exactKey.length >= 2) in4ByName.set(exactKey, tuples);
        if (baseKey.length >= 4 && !in4ByName.has(baseKey)) {
          in4ByName.set(baseKey, tuples);
        }
      });
    }

    // 2. Store every numeric JioTV channel ONCE under its numeric epgId, merging IN4 live today on top!
    if (mitthuRes.status === 'fulfilled' && mitthuRes.value.programmes.size > 0) {
      sources.push('JioTV-XMLTV');
      mitthuRes.value.programmes.forEach((tuples, epgId) => {
        const dname = mitthuRes.value.channels.get(epgId) || '';
        const exactKey = dname ? normalizeEpgChannelName(dname) : '';
        const baseKey = dname ? normalizeEpgBaseName(dname) : '';
        const liveIn4 =
          (exactKey && in4ByName.get(exactKey)) ||
          (baseKey && in4ByName.get(baseKey)) ||
          undefined;
        const merged = mergeChannelSchedules(liveIn4, tuples);
        canonicalById.set(epgId, merged);
        if (dname) {
          bindAliases(dname, epgId);
        }
      });
    }

    // 3. Add any IN4 channels that didn't already map to a JioTV numeric epgId
    if (in4Res.status === 'fulfilled' && in4Res.value.programmes.size > 0) {
      in4Res.value.programmes.forEach((tuples, chId) => {
        const dname = in4Res.value.channels.get(chId) || chId;
        const exactKey = normalizeEpgChannelName(dname);
        const baseKey = normalizeEpgBaseName(dname);
        const mappedId = nameToIdMap.get(exactKey) || nameToIdMap.get(baseKey);
        if (mappedId && canonicalById.has(mappedId)) {
          return;
        }
        const cid = `n_${exactKey}`;
        canonicalById.set(cid, tuples);
        bindAliases(dname, cid);
      });
    }

    // 4. Fill remaining Indian channels from live IN1 feed only when absent
    if (in1Res.status === 'fulfilled' && in1Res.value.programmes.size > 0) {
      sources.push('IN1-Live');
      in1Res.value.programmes.forEach((tuples, chId) => {
        const dname = in1Res.value.channels.get(chId) || chId;
        const exactKey = normalizeEpgChannelName(dname);
        const baseKey = normalizeEpgBaseName(dname);
        if (nameToIdMap.has(exactKey) || nameToIdMap.has(baseKey)) {
          return;
        }
        const cid = `n_${exactKey}`;
        canonicalById.set(cid, tuples);
        bindAliases(dname, cid);
      });
    }

    const byEpgId: Record<string, CompactEpgTuple[]> = {};
    const nameToId: Record<string, string> = {};
    let totalProgrammes = 0;

    canonicalById.forEach((val, key) => {
      byEpgId[key] = val;
      totalProgrammes += val.length;
    });
    nameToIdMap.forEach((val, key) => {
      nameToId[key] = val;
    });

    const payload: AggregatedEpgPayload = {
      syncedAt: Date.now(),
      istDateKey,
      channelsWithEpg: canonicalById.size,
      totalProgrammes,
      sources,
      byEpgId,
      nameToId,
    };

    if (payload.channelsWithEpg > 0) {
      cachedEpgPayload = payload;
      cachedEpgGzip = zlib.gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'));
    }
    return payload;
  };

  // Pre-warm live Indian EPG quietly in the background 1.5s after boot so first browser load is instant
  setTimeout(() => {
    if (!cachedEpgPayload && !epgBuildPromise) {
      epgBuildPromise = buildAggregatedIndianEpg()
        .catch(() => ({
          syncedAt: Date.now(),
          istDateKey: '',
          channelsWithEpg: 0,
          totalProgrammes: 0,
          sources: [],
          byEpgId: {},
          nameToId: {},
        }))
        .finally(() => {
          epgBuildPromise = null;
        });
    }
  }, 1500).unref();

  app.get('/api/epg/realtime', async (req, res) => {
    const forceRefresh = req.query.refresh === '1';
    const isFresh =
      cachedEpgPayload &&
      cachedEpgGzip &&
      !forceRefresh &&
      Date.now() - cachedEpgPayload.syncedAt < EPG_SERVER_TTL_MS;

    try {
      if (!isFresh) {
        if (!epgBuildPromise) {
          epgBuildPromise = buildAggregatedIndianEpg().finally(() => {
            epgBuildPromise = null;
          });
        }
        await epgBuildPromise;
      }

      if (!cachedEpgPayload || !cachedEpgGzip) {
        res.status(502).json({ error: 'Real-time EPG unavailable' });
        return;
      }

      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=1800');
      const acceptEnc = String(req.headers['accept-encoding'] || '');
      if (acceptEnc.includes('gzip')) {
        res.setHeader('Content-Encoding', 'gzip');
        res.status(200).send(cachedEpgGzip);
      } else {
        res.status(200).json(cachedEpgPayload);
      }
    } catch {
      if (cachedEpgPayload && cachedEpgGzip) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Encoding', 'gzip');
        res.status(200).send(cachedEpgGzip);
        return;
      }
      res.status(502).json({ error: 'Failed to load real-time EPG' });
    }
  });

  const decodeHtmlEntities = (str: string): string =>
    str
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&')
      .replace(/&#039;|&#39;|&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>');

  const capitalizeWord = (str: string): string =>
    str ? str.charAt(0).toUpperCase() + str.slice(1).toLowerCase() : 'Music';

  // Full-Length Indian & Global Music Search endpoint (JioSaavn full tracks + iTunes fallback)
  app.get('/api/music-search', async (req, res) => {
    const rawQuery =
      typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const query = rawQuery || 'Bollywood hits';
    const rawLimit = Number(req.query.limit || 24);
    const limit = Math.min(
      40,
      Math.max(5, Number.isFinite(rawLimit) ? rawLimit : 24)
    );

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    req.on('close', () => {
      clearTimeout(timeout);
      controller.abort();
    });

    try {
      // 1. Primary: Original Full-Length Indian & global songs via JioSaavn API
      const fetchLimit = Math.min(40, limit + 14);
      const saavnUrl = `https://saavn.sumit.co/api/search/songs?query=${encodeURIComponent(
        query
      )}&limit=${fetchLimit}`;
      const saavnRes = await fetch(saavnUrl, {
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (saavnRes.ok) {
        const saavnData = (await saavnRes.json()) as {
          success?: boolean;
          data?: {
            results?: Array<{
              id?: string;
              name?: string;
              year?: string | null;
              duration?: number | string | null;
              language?: string | null;
              playCount?: number | string | null;
              album?: { name?: string | null } | null;
              artists?: {
                primary?: Array<{ name?: string }>;
                all?: Array<{ name?: string }>;
              };
              image?: Array<{ quality?: string; url?: string }>;
              downloadUrl?: Array<{ quality?: string; url?: string }>;
            }>;
          };
        };

        const lowerQuery = query.toLowerCase();
        const userAskedForVariant =
          /\b(lofi|lo-fi|slowed|reverb|remix|mashup|cover|karaoke|instrumental|unplugged|8d|sped up|ringtone)\b/i.test(
            lowerQuery
          );
        const variantPattern =
          /\b(lofi|lo-fi|slowed|reverb|remix|mashup|cover|karaoke|instrumental|8d|sped up|ringtone|dj mix|dance mix|flip)\b/i;

        const seenIds = new Set<string>();
        const rawMapped = (saavnData.data?.results || [])
          .map((song, idx) => {
            const downloads = song.downloadUrl || [];
            // Lock song audio quality to 96kbps for low-data full-length studio playback
            const chosenAudio =
              downloads.find((d) => d.quality === '96kbps')?.url ||
              downloads.find((d) => d.quality === '160kbps')?.url ||
              downloads.find((d) => d.quality === '48kbps')?.url ||
              downloads.find((d) => d.quality === '320kbps')?.url ||
              downloads[downloads.length - 1]?.url ||
              '';

            if (!chosenAudio || !song.name) return null;
            const id = String(song.id || `${song.name}-${chosenAudio}`);
            if (seenIds.has(id)) return null;
            seenIds.add(id);

            const images = song.image || [];
            const artworkUrl =
              images.find((img) => img.quality === '500x500')?.url ||
              images.find((img) => img.quality === '150x150')?.url ||
              images[images.length - 1]?.url ||
              '';

            const primaryArtists = (song.artists?.primary || [])
              .map((a) => decodeHtmlEntities(String(a.name || '').trim()))
              .filter(Boolean);
            const fallbackArtists = (song.artists?.all || [])
              .slice(0, 3)
              .map((a) => decodeHtmlEntities(String(a.name || '').trim()))
              .filter(Boolean);
            const artistStr =
              (primaryArtists.length > 0 ? primaryArtists : fallbackArtists)
                .slice(0, 3)
                .join(', ') || 'Unknown Artist';

            const durationSec = Number(song.duration || 0);
            const durationMs =
              Number.isFinite(durationSec) && durationSec > 0
                ? Math.round(durationSec * 1000)
                : 210000;

            const cleanTitle = decodeHtmlEntities(song.name.trim());
            const cleanAlbum = decodeHtmlEntities(
              String(song.album?.name || 'Single').trim()
            );
            const isVariantEdit =
              !userAskedForVariant &&
              (variantPattern.test(cleanTitle) || variantPattern.test(cleanAlbum));

            return {
              track: {
                id,
                title: cleanTitle,
                artist: artistStr,
                album: cleanAlbum,
                genre: capitalizeWord(String(song.language || 'Music')),
                artworkUrl,
                audioUrl: chosenAudio,
                durationMs,
                releaseYear: song.year ? String(song.year).slice(0, 4) : undefined,
                isFullTrack: true,
              },
              durationSec,
              isVariantEdit,
              playCount: Number(song.playCount || 0),
              idx,
            };
          })
          .filter((item): item is NonNullable<typeof item> => item !== null);

        // Keep genuine full-length songs (>= 60s) when available so short clips/ringtones are excluded
        const fullLengthOnly = rawMapped.filter((x) => x.durationSec >= 60);
        const pool = fullLengthOnly.length >= 3 ? fullLengthOnly : rawMapped;

        // Sort original studio versions ahead of lofi/remix/cover edits while preserving relevance
        pool.sort((a, b) => {
          if (a.isVariantEdit !== b.isVariantEdit) {
            return a.isVariantEdit ? 1 : -1;
          }
          return a.idx - b.idx;
        });

        const fullTracks = pool.slice(0, limit).map((x) => x.track);

        if (fullTracks.length > 0) {
          clearTimeout(timeout);
          res.setHeader('Cache-Control', 'public, max-age=300');
          res.status(200).json({ tracks: fullTracks });
          return;
        }
      }

      // 2. Fallback: iTunes Search API if full-track provider returned empty/error
      const apiUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(
        query
      )}&media=music&entity=song&country=IN&limit=${limit}`;
      const upstream = await fetch(apiUrl, {
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!upstream.ok) {
        res.status(upstream.status).json({ tracks: [], error: 'Music search failed' });
        return;
      }

      const data = (await upstream.json()) as {
        results?: Array<{
          trackId?: number;
          trackName?: string;
          artistName?: string;
          collectionName?: string;
          primaryGenreName?: string;
          artworkUrl100?: string;
          artworkUrl60?: string;
          previewUrl?: string;
          trackTimeMillis?: number;
          releaseDate?: string;
        }>;
      };

      const tracks = (data.results || [])
        .filter((item) => Boolean(item.previewUrl && item.trackName))
        .map((item) => {
          const art = (item.artworkUrl100 || item.artworkUrl60 || '').replace(
            /100x100bb|60x60bb/,
            '300x300bb'
          );
          return {
            id: String(item.trackId || `${item.trackName}-${item.artistName}`),
            title: item.trackName || 'Untitled Track',
            artist: item.artistName || 'Unknown Artist',
            album: item.collectionName || 'Single',
            genre: item.primaryGenreName || 'Music',
            artworkUrl: art,
            audioUrl: item.previewUrl || '',
            durationMs: item.trackTimeMillis || 30000,
            releaseYear: item.releaseDate ? item.releaseDate.slice(0, 4) : undefined,
            isFullTrack: false,
          };
        });

      res.setHeader('Cache-Control', 'public, max-age=300');
      res.status(200).json({ tracks });
    } catch {
      clearTimeout(timeout);
      if (!res.headersSent) {
        res.status(502).json({ tracks: [], error: 'Music service unreachable' });
      }
    }
  });

  // =========================================================================
  // Exact 64kbps Stereo AAC Audio Transcoder & Seekable Cache (/api/music-audio-64k)
  // Delivers full-length songs at exact 64kbps AAC (.m4a faststart) with Range seek support.
  // =========================================================================
  const MUSIC_64K_CACHE_DIR = path.join(os.tmpdir(), 'geotv_music_audio_64k');
  const MAX_MUSIC_64K_FILES = 10;
  const music64kFiles = new Map<string, { filePath: string; lastAccess: number }>();
  const music64kInFlight = new Map<string, Promise<string | null>>();

  try {
    fs.rmSync(MUSIC_64K_CACHE_DIR, { recursive: true, force: true });
    fs.mkdirSync(MUSIC_64K_CACHE_DIR, { recursive: true });
  } catch {
    // Ignore tmp init errors
  }

  process.once('exit', () => {
    try {
      fs.rmSync(MUSIC_64K_CACHE_DIR, { recursive: true, force: true });
    } catch {
      // Ignore
    }
  });

  const pruneMusic64kCache = () => {
    while (music64kFiles.size > MAX_MUSIC_64K_FILES) {
      let oldestKey: string | null = null;
      let oldestTs = Infinity;
      for (const [k, entry] of music64kFiles.entries()) {
        if (entry.lastAccess < oldestTs) {
          oldestTs = entry.lastAccess;
          oldestKey = k;
        }
      }
      if (!oldestKey) break;
      const entry = music64kFiles.get(oldestKey);
      music64kFiles.delete(oldestKey);
      if (entry) {
        try {
          fs.unlinkSync(entry.filePath);
        } catch {
          // Ignore
        }
      }
    }
  };

  app.get('/api/music-audio-64k', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const target = isAllowedUpstreamUrl(rawUrl);
    if (!target) {
      res.status(400).send('Invalid audio URL');
      return;
    }

    const cacheKey = crypto
      .createHash('sha1')
      .update(target.toString())
      .digest('hex')
      .slice(0, 16);

    const cached = music64kFiles.get(cacheKey);
    if (cached && fs.existsSync(cached.filePath)) {
      cached.lastAccess = Date.now();
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Content-Type', 'audio/mp4');
      res.setHeader('Cache-Control', 'public, max-age=1800');
      res.sendFile(cached.filePath);
      return;
    }

    let job = music64kInFlight.get(cacheKey);
    if (!job) {
      const outPath = path.join(MUSIC_64K_CACHE_DIR, `${cacheKey}.m4a`);
      const tmpPath = path.join(MUSIC_64K_CACHE_DIR, `${cacheKey}.tmp.m4a`);

      job = new Promise<string | null>((resolve) => {
        const proc = spawn(
          'ffmpeg',
          [
            '-y',
            '-loglevel',
            'error',
            '-user_agent',
            BROWSER_UA,
            '-i',
            target.toString(),
            '-vn',
            '-c:a',
            'aac',
            '-b:a',
            '64k',
            '-ac',
            '2',
            '-ar',
            '44100',
            '-movflags',
            '+faststart',
            tmpPath,
          ],
          { stdio: ['ignore', 'ignore', 'pipe'] }
        );

        const timer = setTimeout(() => {
          try {
            proc.kill('SIGKILL');
          } catch {
            // Ignore
          }
          resolve(null);
        }, 15000);

        proc.on('exit', (code) => {
          clearTimeout(timer);
          if (code === 0 && fs.existsSync(tmpPath)) {
            try {
              fs.renameSync(tmpPath, outPath);
              music64kFiles.set(cacheKey, { filePath: outPath, lastAccess: Date.now() });
              pruneMusic64kCache();
              resolve(outPath);
              return;
            } catch {
              // Fall through
            }
          }
          try {
            fs.unlinkSync(tmpPath);
          } catch {
            // Ignore
          }
          resolve(null);
        });

        proc.on('error', () => {
          clearTimeout(timer);
          resolve(null);
        });
      }).finally(() => {
        music64kInFlight.delete(cacheKey);
      });

      music64kInFlight.set(cacheKey, job);
    }

    const filePath = await job;
    if (!filePath || !fs.existsSync(filePath)) {
      if (!res.headersSent) {
        res.status(502).send('64kbps audio transcoder unavailable');
      }
      return;
    }

    const entry = music64kFiles.get(cacheKey);
    if (entry) entry.lastAccess = Date.now();
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'audio/mp4');
    res.setHeader('Cache-Control', 'public, max-age=1800');
    res.sendFile(filePath);
  });

  // =========================================================================
  // Shared Dailymotion Direct HLS Extractor (Separates fMP4 Video & Audio, Skips Subtitles)
  // Prevents ffmpeg crash on Dailymotion SUBTITLES tracks and downloads lowest variant only.
  // =========================================================================
  interface ResolvedMediaInputs {
    videoUrl: string;
    audioUrl?: string;
  }

  async function resolveDailymotionStreamInputs(
    videoId: string,
    signal: AbortSignal
  ): Promise<ResolvedMediaInputs | null> {
    const metaRes = await fetch(
      `https://www.dailymotion.com/player/metadata/video/${encodeURIComponent(videoId)}`,
      {
        headers: { 'User-Agent': BROWSER_UA },
        signal,
      }
    );
    if (!metaRes.ok) return null;
    const metaJson = (await metaRes.json()) as {
      qualities?: { auto?: Array<{ url?: string }> };
      error?: unknown;
    };
    if (metaJson.error) return null;
    const autoMasterUrl = metaJson.qualities?.auto?.[0]?.url;
    if (!autoMasterUrl || !isAllowedUpstreamUrl(autoMasterUrl)) return null;

    try {
      const masterRes = await fetch(autoMasterUrl, {
        headers: { 'User-Agent': BROWSER_UA },
        signal,
      });
      if (!masterRes.ok) return { videoUrl: autoMasterUrl };
      const masterText = await masterRes.text();
      const finalBase = masterRes.url || autoMasterUrl;

      if (!masterText.includes('#EXT-X-STREAM-INF')) {
        return { videoUrl: finalBase };
      }

      const { variants, hasExternalAudioGroup } = parseMasterVariants(
        masterText,
        finalBase
      );
      const lowest = [...variants]
        .filter((v) => !v.isHevc && !v.isAudioOnly)
        .sort(
          (a, b) =>
            (a.height || 480) - (b.height || 480) || a.bandwidth - b.bandwidth
        )[0];

      if (!lowest?.resolvedUrl) {
        return { videoUrl: autoMasterUrl };
      }

      if (hasExternalAudioGroup) {
        const audioGroupMatch = lowest.infLine.match(/AUDIO="([^"]+)"/i);
        const preferredGroup = audioGroupMatch?.[1];
        const audioLines = masterText
          .split(/\r?\n/)
          .filter((l) => l.includes('TYPE=AUDIO') && l.includes('URI='));
        const matchedLine =
          (preferredGroup
            ? audioLines.find((l) => l.includes(`GROUP-ID="${preferredGroup}"`))
            : undefined) || audioLines[0];
        const uriMatch = matchedLine?.match(/URI="([^"]+)"/i);
        if (uriMatch?.[1]) {
          try {
            const resolvedAudio = new URL(uriMatch[1], finalBase).toString();
            return {
              videoUrl: lowest.resolvedUrl,
              audioUrl: resolvedAudio,
            };
          } catch {
            // Fall through
          }
        }
      }

      return { videoUrl: lowest.resolvedUrl };
    } catch {
      return { videoUrl: autoMasterUrl };
    }
  }

  // =========================================================================
  // Full-Length Music Video Resolver & Exact 144p + 96kbps HLS Transcoder
  // Resolves official full music videos & streams them at 256x144 (144p) + 96kbps AAC
  // with seekable event playlist so timeline scrubbing & cross-tab persistence work smoothly.
  // =========================================================================
  interface MusicVideoSession {
    id: string;
    videoUrl: string;
    audioUrl?: string;
    dir: string;
    proc: ChildProcess;
    lastAccess: number;
    exited: boolean;
    finished: boolean;
    readyPromise: Promise<boolean>;
  }

  const MAX_MUSIC_VIDEO_SESSIONS = 1;
  const MUSIC_VIDEO_IDLE_MS = 120000;
  const MUSIC_META_TTL_MS = 18 * 60 * 1000;
  const musicVideoSessions = new Map<string, MusicVideoSession>();
  const resolvedMusicVideoUrls = new Map<
    string,
    {
      videoUrl: string;
      audioUrl?: string;
      durationSec: number;
      title: string;
      cachedAt: number;
    }
  >();
  const MUSIC_TRANSCODE_ROOT = path.join(os.tmpdir(), 'geotv_music_video_144p');
  try {
    fs.rmSync(MUSIC_TRANSCODE_ROOT, { recursive: true, force: true });
    fs.mkdirSync(MUSIC_TRANSCODE_ROOT, { recursive: true });
  } catch {
    // Ignore tmp init errors
  }

  const destroyMusicVideoSession = (id: string) => {
    const sess = musicVideoSessions.get(id);
    if (!sess) return;
    musicVideoSessions.delete(id);
    sess.exited = true;
    try {
      sess.proc.kill('SIGKILL');
    } catch {
      // Ignore
    }
    try {
      fs.rmSync(sess.dir, { recursive: true, force: true });
    } catch {
      // Ignore
    }
  };

  process.once('exit', () => {
    for (const id of Array.from(musicVideoSessions.keys())) {
      destroyMusicVideoSession(id);
    }
  });

  setInterval(() => {
    const now = Date.now();
    for (const [id, sess] of musicVideoSessions.entries()) {
      if (now - sess.lastAccess > MUSIC_VIDEO_IDLE_MS) {
        destroyMusicVideoSession(id);
      }
    }
    for (const [key, meta] of resolvedMusicVideoUrls.entries()) {
      if (now - meta.cachedAt > MUSIC_META_TTL_MS) {
        resolvedMusicVideoUrls.delete(key);
      }
    }
  }, 15000).unref();

  const startOrReuseMusic144pSession = (
    videoId: string,
    videoUrl: string,
    audioUrl?: string
  ): MusicVideoSession => {
    const safeId = videoId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
    const existing = musicVideoSessions.get(safeId);
    if (existing && (!existing.exited || existing.finished)) {
      existing.lastAccess = Date.now();
      return existing;
    }
    if (existing) {
      destroyMusicVideoSession(safeId);
    }

    // Keep at most 1 active music-video ffmpeg process for low CPU / RAM footprint
    while (musicVideoSessions.size >= MAX_MUSIC_VIDEO_SESSIONS) {
      const oldestKey = musicVideoSessions.keys().next().value;
      if (oldestKey) {
        destroyMusicVideoSession(oldestKey);
      } else {
        break;
      }
    }

    const dir = path.join(MUSIC_TRANSCODE_ROOT, safeId);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });

    const playlistPath = path.join(dir, 'index.m3u8');
    const segPattern = path.join(dir, 'seg_%05d.ts');

    const inputArgs = audioUrl
      ? [
          '-allowed_extensions',
          'ALL',
          '-user_agent',
          BROWSER_UA,
          '-i',
          videoUrl,
          '-allowed_extensions',
          'ALL',
          '-user_agent',
          BROWSER_UA,
          '-i',
          audioUrl,
          '-map',
          '0:v:0',
          '-map',
          '1:a:0',
        ]
      : [
          '-allowed_extensions',
          'ALL',
          '-user_agent',
          BROWSER_UA,
          '-i',
          videoUrl,
          '-map',
          '0:v:0',
          '-map',
          '0:a:0?',
        ];

    const ffArgs = [
      '-loglevel',
      'error',
      '-fflags',
      'discardcorrupt',
      ...inputArgs,
      '-vf',
      'scale=-2:144:flags=lanczos,unsharp=3:3:0.45:3:3:0.0,fps=24',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-profile:v',
      'main',
      '-level',
      '3.0',
      '-pix_fmt',
      'yuv420p',
      '-b:v',
      '115k',
      '-maxrate',
      '150k',
      '-bufsize',
      '300k',
      '-g',
      '48',
      '-keyint_min',
      '48',
      '-sc_threshold',
      '0',
      '-c:a',
      'aac',
      '-b:a',
      '96k',
      '-ac',
      '2',
      '-ar',
      '44100',
      '-f',
      'hls',
      '-hls_time',
      '2',
      '-hls_list_size',
      '0',
      '-hls_playlist_type',
      'event',
      '-hls_flags',
      'independent_segments',
      '-hls_segment_filename',
      segPattern,
      playlistPath,
    ];

    const proc = spawn('ffmpeg', ffArgs, { stdio: ['ignore', 'ignore', 'pipe'] });
    let resolveReady!: (ok: boolean) => void;
    const readyPromise = new Promise<boolean>((resolve) => {
      resolveReady = resolve;
    });

    const session: MusicVideoSession = {
      id: safeId,
      videoUrl,
      audioUrl,
      dir,
      proc,
      lastAccess: Date.now(),
      exited: false,
      finished: false,
      readyPromise,
    };
    musicVideoSessions.set(safeId, session);

    let settled = false;
    const finishReady = (ok: boolean) => {
      if (settled) return;
      settled = true;
      resolveReady(ok);
    };

    const poll = setInterval(() => {
      if (session.exited && !session.finished) {
        clearInterval(poll);
        finishReady(false);
        return;
      }
      try {
        if (fs.existsSync(playlistPath)) {
          const content = fs.readFileSync(playlistPath, 'utf8');
          if (content.includes('.ts')) {
            clearInterval(poll);
            finishReady(true);
          }
        }
      } catch {
        // Keep polling
      }
    }, 160);

    const startupTimer = setTimeout(() => {
      clearInterval(poll);
      if (!settled) {
        finishReady(false);
        destroyMusicVideoSession(safeId);
      }
    }, 13000);

    proc.on('exit', (code) => {
      session.exited = true;
      clearInterval(poll);
      clearTimeout(startupTimer);
      if (code === 0 && fs.existsSync(playlistPath)) {
        session.finished = true;
        finishReady(true);
      } else {
        finishReady(false);
      }
    });
    proc.on('error', () => {
      session.exited = true;
      clearInterval(poll);
      clearTimeout(startupTimer);
      finishReady(false);
    });

    return session;
  };

  app.get('/api/music-video', async (req, res) => {
    const rawTitle = typeof req.query.title === 'string' ? req.query.title.trim() : '';
    const rawArtist = typeof req.query.artist === 'string' ? req.query.artist.trim() : '';
    const rawAlbum = typeof req.query.album === 'string' ? req.query.album.trim() : '';

    if (!rawTitle) {
      res.status(400).json({ found: false });
      return;
    }

    const cleanTitle = rawTitle
      .replace(/\s*\([^)]*\)/g, '')
      .replace(/\s*\[[^\]]*\]/g, '')
      .replace(/\s*-\s*from\s+.*$/i, '')
      .replace(/["'“”‘’]/g, '')
      .trim();
    const primaryArtist = rawArtist.split(',')[0]?.trim() || '';
    const cleanAlbum =
      rawAlbum && rawAlbum.toLowerCase() !== 'single'
        ? rawAlbum.replace(/\s*\([^)]*\)/g, '').replace(/["'“”‘’]/g, '').trim()
        : '';

    const titleWords = cleanTitle
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2);
    const badVariantRe =
      /\b(mashup|lofi|lo-fi|slowed|reverb|cover|karaoke|8d|ringtone|status|shorts|whatsapp|reaction|tutorial|piano|guitar|dj mix|remix|dance cover)\b/i;
    const titleWantsVariant = badVariantRe.test(cleanTitle.toLowerCase());

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 11000);
    req.on('close', () => {
      clearTimeout(timeout);
      controller.abort();
    });

    const searchQueries = [
      `${cleanTitle} ${primaryArtist}`.trim(),
      cleanAlbum ? `${cleanTitle} ${cleanAlbum}`.trim() : `${cleanTitle} official video`,
      `${cleanTitle} video song`.trim(),
    ].filter((q, idx, arr) => q.length >= 2 && arr.indexOf(q) === idx);

    try {
      const candidateMap = new Map<
        string,
        { id: string; title: string; duration: number; score: number }
      >();

      for (const searchQ of searchQueries) {
        const searchUrl = `https://api.dailymotion.com/videos?search=${encodeURIComponent(
          searchQ
        )}&fields=id,title,duration,channel&limit=10`;
        const sr = await fetch(searchUrl, {
          headers: { 'User-Agent': BROWSER_UA },
          signal: controller.signal,
        });
        if (!sr.ok) continue;
        const sj = (await sr.json()) as {
          list?: Array<{ id?: string; title?: string; duration?: number; channel?: string }>;
        };

        for (const v of sj.list || []) {
          if (!v.id || !v.title) continue;
          const dur = Number(v.duration || 0);
          if (dur < 45 || dur > 660) continue;

          const lt = v.title.toLowerCase();
          const matchedWords = titleWords.filter((w) => lt.includes(w)).length;
          const ratio = titleWords.length > 0 ? matchedWords / titleWords.length : 0;
          const hasExactPhrase =
            cleanTitle.length >= 3 && lt.includes(cleanTitle.toLowerCase());

          // Strict song match so wrong songs never play
          const minRatio = titleWords.length <= 2 ? 1 : 0.66;
          if (!hasExactPhrase && ratio < minRatio) continue;

          let score = ratio * 100 + (hasExactPhrase ? 45 : 0);
          if (dur >= 120 && dur <= 480) score += 28;
          else if (dur >= 80) score += 12;
          if (v.channel === 'music') score += 15;
          if (!titleWantsVariant && badVariantRe.test(lt)) score -= 55;
          if (/\b(official|full video|video song|full song|music video|hd)\b/i.test(lt)) {
            score += 14;
          }
          const artistToken = primaryArtist.toLowerCase().split(/\s+/)[0] || '';
          if (artistToken.length >= 3 && lt.includes(artistToken)) {
            score += 14;
          }
          if (cleanAlbum.length >= 3 && lt.includes(cleanAlbum.toLowerCase())) {
            score += 12;
          }

          const prev = candidateMap.get(v.id);
          if (!prev || score > prev.score) {
            candidateMap.set(v.id, { id: v.id, title: v.title, duration: dur, score });
          }
        }

        const topNow = Array.from(candidateMap.values()).sort((a, b) => b.score - a.score)[0];
        if (topNow && topNow.score >= 125) break;
      }

      const rankedCandidates = Array.from(candidateMap.values())
        .filter((c) => c.score >= 82)
        .sort((a, b) => b.score - a.score)
        .slice(0, 6);

      for (const cand of rankedCandidates) {
        const inputs = await resolveDailymotionStreamInputs(cand.id, controller.signal);
        if (!inputs) continue;

        clearTimeout(timeout);
        resolvedMusicVideoUrls.set(cand.id, {
          videoUrl: inputs.videoUrl,
          audioUrl: inputs.audioUrl,
          durationSec: cand.duration,
          title: cand.title,
          cachedAt: Date.now(),
        });

        res.setHeader('Cache-Control', 'public, max-age=300');
        res.status(200).json({
          found: true,
          videoId: cand.id,
          title: cand.title,
          durationSec: cand.duration,
          qualityLabel: '144p · 96kbps',
          hls144pUrl: `/api/music-video-144p/master.m3u8?id=${encodeURIComponent(cand.id)}`,
        });
        return;
      }

      clearTimeout(timeout);
      res.status(200).json({ found: false });
    } catch {
      clearTimeout(timeout);
      if (!res.headersSent) {
        res.status(200).json({ found: false });
      }
    }
  });

  app.get('/api/music-video-144p/master.m3u8', async (req, res) => {
    const rawId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeId) {
      res.status(400).send('Invalid music video ID');
      return;
    }

    const cached = resolvedMusicVideoUrls.get(safeId);
    if (!cached) {
      res.status(404).send('Music video session expired');
      return;
    }

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

    const session = startOrReuseMusic144pSession(safeId, cached.videoUrl, cached.audioUrl);
    const ready = await session.readyPromise;
    if (!ready || (session.exited && !session.finished)) {
      if (!res.headersSent) {
        res.status(502).send('144p 96kbps music video transcoder unavailable');
      }
      return;
    }

    session.lastAccess = Date.now();
    const masterPlaylist = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      '#EXT-X-STREAM-INF:BANDWIDTH=215000,AVERAGE-BANDWIDTH=211000,RESOLUTION=256x144,FRAME-RATE=24.000,CODECS="avc1.4d401e,mp4a.40.2"',
      `/api/music-video-144p/stream/${session.id}/index.m3u8`,
    ].join('\n');

    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
    res.status(200).send(masterPlaylist);
  });

  app.get('/api/music-video-144p/stream/:id/index.m3u8', async (req, res) => {
    const id = req.params.id.replace(/[^a-zA-Z0-9_-]/g, '');
    let session = musicVideoSessions.get(id);
    if (!session || (session.exited && !session.finished)) {
      const cached = resolvedMusicVideoUrls.get(id);
      if (!cached) {
        res.status(404).send('Music video session expired');
        return;
      }
      session = startOrReuseMusic144pSession(id, cached.videoUrl, cached.audioUrl);
      const ready = await session.readyPromise;
      if (!ready || (session.exited && !session.finished)) {
        if (!res.headersSent) {
          res.status(502).send('144p 96kbps music video transcoder unavailable');
        }
        return;
      }
    }
    session.lastAccess = Date.now();
    const playlistPath = path.join(session.dir, 'index.m3u8');
    try {
      const content = fs.readFileSync(playlistPath, 'utf8');
      const rewritten = content
        .split(/\r?\n/)
        .map((line) => {
          const trimmed = line.trim();
          if (trimmed && !trimmed.startsWith('#') && trimmed.endsWith('.ts')) {
            return `/api/music-video-144p/seg/${session.id}/${encodeURIComponent(trimmed)}`;
          }
          return line;
        })
        .join('\n');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.status(200).send(rewritten);
    } catch {
      res.status(404).send('Playlist not ready');
    }
  });

  app.get('/api/music-video-144p/seg/:id/:file', (req, res) => {
    const id = req.params.id.replace(/[^a-zA-Z0-9_-]/g, '');
    const file = path.basename(req.params.file);
    if (!/^seg_\d+\.ts$/.test(file)) {
      res.status(400).end();
      return;
    }
    const session = musicVideoSessions.get(id);
    if (!session) {
      res.status(404).end();
      return;
    }
    session.lastAccess = Date.now();
    const segPath = path.join(session.dir, file);
    if (!fs.existsSync(segPath)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'video/mp2t');
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.sendFile(segPath);
  });

  // =========================================================================
  // Original Kids Broadcast Show Episode 144p Live Relay (Zero Cross-Relay!)
  // Each Kids channel streams ONLY its own original broadcast program episodes
  // at crisp 144p (256x144) + 64kbps AAC synced to real wall-clock broadcast time.
  // =========================================================================
  interface KidsShowProfile {
    epgId?: string;
    queries: string[];
    mustMatch: RegExp;
    excludeMatch?: RegExp;
    minSec?: number;
    seedEpisodes?: KidsEpisodeMeta[];
    skipDynamicSearch?: boolean;
  }

  const DEFAULT_KIDS_EXCLUDE_RE =
    /how to watch|download|technical|minecraft|gta|roblox|reaction|gameplay|whatsapp status|shorts|remix|toy|unboxing|trailer|teaser|review|explained|theory|kahani|amv/i;

  const KIDS_CHANNEL_PROFILES: Record<string, KidsShowProfile> = {
    'ch-doraemon': {
      queries: [
        'Doraemon full episode in hindi',
        'Doraemon new episode in hindi',
        'Doraemon episode in hindi',
        'Doraemon hindi movie',
        'Doraemon cartoon hindi',
      ],
      mustMatch: /doraemon/i,
      excludeMatch: DEFAULT_KIDS_EXCLUDE_RE,
      minSec: 220,
    },
    'ch-nickhindi': {
      epgId: '545',
      queries: ['Rudra cartoon hindi episode', 'Shiva cartoon hindi episode', 'Ninja Hattori hindi'],
      mustMatch: /rudra|shiva|hattori|motu|nick/i,
      excludeMatch: DEFAULT_KIDS_EXCLUDE_RE,
      minSec: 240,
    },
    'ch-pogohindi': {
      epgId: '559',
      queries: [
        'Chhota Bheem hindi full episode',
        'Little Singham hindi full episode',
        'Simmba cartoon hindi',
        'Mighty Raju hindi episode',
      ],
      mustMatch: /chhota\s*bheem|bheem|little\s*singham|simmba|mighty\s*raju|krishna|pogo/i,
      excludeMatch: DEFAULT_KIDS_EXCLUDE_RE,
      minSec: 240,
    },
    'ch-superhungama': {
      epgId: '1392',
      queries: [
        'Pokemon episode in hindi',
        'Chuck Chicken hindi',
        'Beyblade Metal Masters hindi',
        'Shinchan new episode in hindi',
      ],
      mustMatch: /pokemon|pokémon|chuck\s*chicken|beyblade|shin\s*chan|shinchan|hungama/i,
      excludeMatch: DEFAULT_KIDS_EXCLUDE_RE,
      minSec: 240,
    },
    'jio-1391': {
      epgId: '1391',
      queries: ['Ninja Hattori hindi', 'Shinchan in hindi'],
      mustMatch: /hattori|shin\s*chan|shinchan|hungama/i,
      excludeMatch: DEFAULT_KIDS_EXCLUDE_RE,
      minSec: 240,
    },
    'jio-815': {
      queries: ['Pakdam Pakdai hindi full episode', 'Golmaal Jr hindi episode'],
      mustMatch: /pakdam|golmaal|sonic/i,
      minSec: 240,
    },
    'in-ext-63': {
      queries: ['Shinchan new episode in hindi', 'Shinchan in hindi'],
      mustMatch: /shin\s*chan|shinchan/i,
      minSec: 240,
    },
    'in-ext-38': {
      queries: ['Mr Bean animated full episode', 'Mr Bean cartoon episode'],
      mustMatch: /mr\s*bean|bean/i,
      minSec: 180,
    },
    'in-api-314': {
      queries: ['Motu Patlu new episode in hindi', 'Motu Patlu hindi full episode'],
      mustMatch: /motu\s*patlu/i,
      minSec: 240,
    },
    'in-api-208': {
      queries: ['Gopal Bhar full episode', 'Gopal Bhar episode'],
      mustMatch: /gopal\s*bhar/i,
      minSec: 240,
    },
    'jio-2774': {
      queries: ['Vir the Robot Boy hindi', 'Vir the Robot Boy episode'],
      mustMatch: /vir|robot boy|power kids/i,
      minSec: 180,
    },
    'jio-557': {
      queries: ['Chutti TV cartoon tamil', 'Chutti TV tamil episode'],
      mustMatch: /chutti|tamil/i,
      minSec: 180,
    },
    'jio-558': {
      queries: ['Kushi TV telugu cartoon', 'Kushi TV telugu episode'],
      mustMatch: /kushi|telugu/i,
      minSec: 180,
    },
    'jio-555': {
      queries: ['Chintu TV kannada cartoon', 'Chintu TV kannada'],
      mustMatch: /chintu|kannada/i,
      minSec: 150,
    },
    'jio-1375': {
      queries: ['Phineas and Ferb episode', 'DuckTales episode'],
      mustMatch: /phineas|ferb|ducktales|gravity/i,
      minSec: 180,
    },
    'in-api-164': {
      queries: ['Abhimanyu cartoon hindi', 'Bal Chanakya hindi cartoon'],
      mustMatch: /abhimanyu|chanakya|bal bharat|mahabharat/i,
      minSec: 180,
    },
    'in-api-127': {
      queries: ['Science Programs for Kids', 'Science for kids episode'],
      mustMatch: /science|kids|vinci/i,
      minSec: 120,
    },
    'in-api-142': {
      queries: ['Disney princess stories', 'Disney animated story'],
      mustMatch: /disney|princess|story/i,
      minSec: 120,
    },
    'in-api-32': {
      queries: ['Panchatantra stories hindi', 'Panchatantra animated story hindi'],
      mustMatch: /panchatantra|story|hindi/i,
      minSec: 120,
    },
    'in-api-117': {
      queries: ['Chotu Dada cartoon hindi', 'Isapniti hindi cartoon'],
      mustMatch: /chotu|isapniti|hindi|cartoon/i,
      minSec: 150,
    },
    // Verified original Sun Bangla TV / Sun NXT full-screen broadcast episodes only
    // (visually confirmed SUN বাংলা / SUN NXT watermarks; zero Star Jalsha, Zee Bangla, Sananda TV, or spam wrappers)
    'ch-sunbangla': {
      epgId: '1669',
      queries: [],
      mustMatch: /kanyadaan|saathi|sun\s*bangla/i,
      minSec: 600,
      skipDynamicSearch: true,
      seedEpisodes: [
        {
          id: 'x7xyodu',
          title: 'Kanyadaan Full Episode — Sun Bangla Original Broadcast',
          durationSec: 1795,
        },
        {
          id: 'x8siygq',
          title: 'Saathi Full Episode — Sun Bangla Original Broadcast',
          durationSec: 1273,
        },
        {
          id: 'x8py3mb',
          title: 'Saathi Full Episode — Sun Bangla Original Broadcast',
          durationSec: 1211,
        },
        {
          id: 'x8seu4s',
          title: 'Saathi Full Episode — Sun Bangla Original Broadcast',
          durationSec: 1266,
        },
      ],
    },
    'jio-1669': {
      epgId: '1669',
      queries: [],
      mustMatch: /kanyadaan|saathi|sun\s*bangla/i,
      minSec: 600,
      skipDynamicSearch: true,
      seedEpisodes: [
        {
          id: 'x7xyodu',
          title: 'Kanyadaan Full Episode — Sun Bangla Original Broadcast',
          durationSec: 1795,
        },
        {
          id: 'x8siygq',
          title: 'Saathi Full Episode — Sun Bangla Original Broadcast',
          durationSec: 1273,
        },
        {
          id: 'x8py3mb',
          title: 'Saathi Full Episode — Sun Bangla Original Broadcast',
          durationSec: 1211,
        },
        {
          id: 'x8seu4s',
          title: 'Saathi Full Episode — Sun Bangla Original Broadcast',
          durationSec: 1266,
        },
      ],
    },
  };

  interface KidsEpisodeMeta {
    id: string;
    title: string;
    durationSec: number;
  }

  interface KidsLiveSession {
    channelId: string;
    episodeId: string;
    slotKey: number;
    startedAt: number;
    durationSec: number;
    dir: string;
    proc: ChildProcess;
    lastAccess: number;
    exited: boolean;
    finished: boolean;
    readyPromise: Promise<boolean>;
  }

  const MAX_KIDS_LIVE_SESSIONS = 2;
  const KIDS_LIVE_IDLE_MS = 120000;
  const KIDS_POOL_TTL_MS = 30 * 60 * 1000;
  const kidsEpisodePoolCache = new Map<
    string,
    { episodes: KidsEpisodeMeta[]; cachedAt: number }
  >();
  const kidsLiveSessions = new Map<string, KidsLiveSession>();
  const kidsNextOffsetMap = new Map<string, number>();
  const KIDS_TRANSCODE_ROOT = path.join(os.tmpdir(), 'geotv_kids_live_144p');
  try {
    fs.rmSync(KIDS_TRANSCODE_ROOT, { recursive: true, force: true });
    fs.mkdirSync(KIDS_TRANSCODE_ROOT, { recursive: true });
  } catch {
    // Ignore tmp init errors
  }

  const destroyKidsLiveSession = (channelId: string) => {
    const sess = kidsLiveSessions.get(channelId);
    if (!sess) return;
    kidsLiveSessions.delete(channelId);
    sess.exited = true;
    try {
      sess.proc.kill('SIGKILL');
    } catch {
      // Ignore
    }
    try {
      fs.rmSync(sess.dir, { recursive: true, force: true });
    } catch {
      // Ignore
    }
  };

  process.once('exit', () => {
    for (const id of Array.from(kidsLiveSessions.keys())) {
      destroyKidsLiveSession(id);
    }
  });

  setInterval(() => {
    const now = Date.now();
    for (const [id, sess] of kidsLiveSessions.entries()) {
      if (now - sess.lastAccess > KIDS_LIVE_IDLE_MS) {
        destroyKidsLiveSession(id);
      }
    }
  }, 15000).unref();

  const getActiveKidsEpgTitle = (epgId?: string): string | null => {
    if (!epgId || !cachedEpgPayload) return null;
    const tuples = cachedEpgPayload.byEpgId?.[epgId];
    if (!tuples || tuples.length === 0) return null;
    const nowIst = new Date(Date.now() + IST_OFFSET_MS);
    const nowMin = nowIst.getUTCHours() * 60 + nowIst.getUTCMinutes();
    const todaySlots = tuples.filter((t) => t[0] === 0);
    const active =
      todaySlots.find((t) => nowMin >= t[1] && nowMin < t[1] + t[2]) ||
      todaySlots[0];
    return active?.[3] || null;
  };

  async function getKidsEpisodePool(
    channelId: string,
    signal: AbortSignal
  ): Promise<KidsEpisodeMeta[]> {
    const cached = kidsEpisodePoolCache.get(channelId);
    if (cached && Date.now() - cached.cachedAt < KIDS_POOL_TTL_MS && cached.episodes.length > 0) {
      return cached.episodes;
    }

    const profile = KIDS_CHANNEL_PROFILES[channelId];
    if (!profile) return [];

    const seen = new Set<string>();
    const seeded: KidsEpisodeMeta[] = [];
    if (profile.seedEpisodes && profile.seedEpisodes.length > 0) {
      for (const ep of profile.seedEpisodes) {
        if (!ep.id || seen.has(ep.id)) continue;
        seen.add(ep.id);
        seeded.push(ep);
      }
      if (profile.skipDynamicSearch && seeded.length > 0) {
        kidsEpisodePoolCache.set(channelId, { episodes: seeded, cachedAt: Date.now() });
        return seeded;
      }
    }

    const buckets: KidsEpisodeMeta[][] = [];
    const minSec = profile.minSec ?? 180;
    const excludeRe = profile.excludeMatch || DEFAULT_KIDS_EXCLUDE_RE;

    for (const q of profile.queries) {
      const bucket: KidsEpisodeMeta[] = [];
      try {
        const res = await fetch(
          `https://api.dailymotion.com/videos?search=${encodeURIComponent(
            q
          )}&fields=id,title,duration&limit=25`,
          { headers: { 'User-Agent': BROWSER_UA }, signal }
        );
        if (!res.ok) continue;
        const json = (await res.json()) as {
          list?: Array<{ id?: string; title?: string; duration?: number }>;
        };
        for (const item of json.list || []) {
          if (!item.id || !item.title || seen.has(item.id)) continue;
          const dur = Number(item.duration || 0);
          if (dur < minSec || dur > 5400) continue;
          if (!profile.mustMatch.test(item.title)) continue;
          if (excludeRe.test(item.title)) continue;
          seen.add(item.id);
          bucket.push({ id: item.id, title: item.title, durationSec: dur });
          if (bucket.length >= 8) break;
        }
      } catch {
        // Continue to next query
      }
      if (bucket.length > 0) buckets.push(bucket);
    }

    // Interleave across show buckets so multi-show channels (Pogo, Super Hungama) stay balanced
    const episodes: KidsEpisodeMeta[] = [...seeded];
    let round = 0;
    while (episodes.length < 24) {
      let added = false;
      for (const b of buckets) {
        if (round < b.length) {
          episodes.push(b[round]);
          added = true;
          if (episodes.length >= 24) break;
        }
      }
      if (!added) break;
      round += 1;
    }

    if (episodes.length > 0) {
      kidsEpisodePoolCache.set(channelId, { episodes, cachedAt: Date.now() });
    }
    return episodes;
  }

  const startOrReuseKidsLive144p = (
    channelId: string,
    episodeId: string,
    slotKey: number,
    durationSec: number,
    inputs: ResolvedMediaInputs,
    forceReplace = false
  ): KidsLiveSession => {
    const safeCh = channelId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
    const existing = kidsLiveSessions.get(safeCh);
    if (!forceReplace && existing && (!existing.exited || existing.finished)) {
      existing.lastAccess = Date.now();
      return existing;
    }
    if (existing) {
      destroyKidsLiveSession(safeCh);
    }

    while (kidsLiveSessions.size >= MAX_KIDS_LIVE_SESSIONS) {
      const oldestKey = kidsLiveSessions.keys().next().value;
      if (oldestKey) {
        destroyKidsLiveSession(oldestKey);
      } else {
        break;
      }
    }

    const dir = path.join(KIDS_TRANSCODE_ROOT, safeCh);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });

    const playlistPath = path.join(dir, 'index.m3u8');
    const segPattern = path.join(dir, 'seg_%05d.ts');

    const inputArgs = inputs.audioUrl
      ? [
          '-allowed_extensions',
          'ALL',
          '-user_agent',
          BROWSER_UA,
          '-i',
          inputs.videoUrl,
          '-allowed_extensions',
          'ALL',
          '-user_agent',
          BROWSER_UA,
          '-i',
          inputs.audioUrl,
          '-map',
          '0:v:0',
          '-map',
          '1:a:0',
        ]
      : [
          '-allowed_extensions',
          'ALL',
          '-user_agent',
          BROWSER_UA,
          '-i',
          inputs.videoUrl,
          '-map',
          '0:v:0',
          '-map',
          '0:a:0?',
        ];

    const ffArgs = [
      '-loglevel',
      'error',
      '-fflags',
      '+genpts+discardcorrupt',
      ...inputArgs,
      '-avoid_negative_ts',
      'make_zero',
      '-vf',
      'scale=-2:144:flags=lanczos,unsharp=3:3:0.5:3:3:0.0,fps=24',
      '-af',
      'aresample=async=1:first_pts=0',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-profile:v',
      'main',
      '-level',
      '3.0',
      '-pix_fmt',
      'yuv420p',
      '-b:v',
      '145k',
      '-maxrate',
      '190k',
      '-bufsize',
      '380k',
      '-g',
      '48',
      '-keyint_min',
      '48',
      '-sc_threshold',
      '0',
      '-c:a',
      'aac',
      '-b:a',
      '64k',
      '-ac',
      '2',
      '-ar',
      '44100',
      '-f',
      'hls',
      '-hls_time',
      '2',
      '-hls_list_size',
      '0',
      '-hls_playlist_type',
      'event',
      '-hls_flags',
      'independent_segments+temp_file',
      '-hls_segment_filename',
      segPattern,
      playlistPath,
    ];

    const proc = spawn('ffmpeg', ffArgs, { stdio: ['ignore', 'ignore', 'pipe'] });
    let resolveReady!: (ok: boolean) => void;
    const readyPromise = new Promise<boolean>((resolve) => {
      resolveReady = resolve;
    });

    const session: KidsLiveSession = {
      channelId: safeCh,
      episodeId,
      slotKey,
      startedAt: Date.now(),
      durationSec,
      dir,
      proc,
      lastAccess: Date.now(),
      exited: false,
      finished: false,
      readyPromise,
    };
    kidsLiveSessions.set(safeCh, session);

    let settled = false;
    const finishReady = (ok: boolean) => {
      if (settled) return;
      settled = true;
      resolveReady(ok);
    };

    const poll = setInterval(() => {
      if (session.exited && !session.finished) {
        clearInterval(poll);
        finishReady(false);
        return;
      }
      try {
        if (fs.existsSync(playlistPath)) {
          const content = fs.readFileSync(playlistPath, 'utf8');
          if (content.includes('.ts')) {
            clearInterval(poll);
            finishReady(true);
          }
        }
      } catch {
        // Keep polling
      }
    }, 150);

    const startupTimer = setTimeout(() => {
      clearInterval(poll);
      if (!settled) {
        finishReady(false);
        destroyKidsLiveSession(safeCh);
      }
    }, 11000);

    proc.on('exit', (code) => {
      session.exited = true;
      clearInterval(poll);
      clearTimeout(startupTimer);
      if (code === 0 && fs.existsSync(playlistPath)) {
        session.finished = true;
        finishReady(true);
      } else {
        finishReady(false);
      }
    });
    proc.on('error', () => {
      session.exited = true;
      clearInterval(poll);
      clearTimeout(startupTimer);
      finishReady(false);
    });

    return session;
  };

  app.get('/api/kids-live-144p/master.m3u8', async (req, res) => {
    const rawCh = typeof req.query.ch === 'string' ? req.query.ch.trim() : '';
    const safeCh = rawCh.replace(/[^a-zA-Z0-9_-]/g, '');
    const profile = safeCh ? KIDS_CHANNEL_PROFILES[safeCh] : undefined;
    if (!safeCh || !profile) {
      res.status(404).send('Unknown kids channel');
      return;
    }

    const wantsNextEpisode =
      typeof req.query.next === 'string' && req.query.next.trim().length > 0;
    const hourSlot = Math.floor(Date.now() / (30 * 60 * 1000));

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

    const existing = kidsLiveSessions.get(safeCh);
    const existingSlotExpired =
      Boolean(existing?.finished) &&
      existing !== undefined &&
      (existing.slotKey !== hourSlot ||
        Date.now() - existing.startedAt >= Math.max(120, existing.durationSec) * 1000);

    if (
      !wantsNextEpisode &&
      !existingSlotExpired &&
      existing &&
      (!existing.exited || existing.finished)
    ) {
      const ok = await existing.readyPromise;
      if (ok && (!existing.exited || existing.finished)) {
        existing.lastAccess = Date.now();
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.status(200).send(
          [
            '#EXTM3U',
            '#EXT-X-VERSION:3',
            '#EXT-X-STREAM-INF:BANDWIDTH=235000,AVERAGE-BANDWIDTH=220000,RESOLUTION=256x144,FRAME-RATE=24.000,CODECS="avc1.4d401e,mp4a.40.2"',
            `/api/kids-live-144p/stream/${safeCh}/index.m3u8`,
          ].join('\n')
        );
        return;
      }
    }

    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 16000);
    req.on('close', () => {
      clearTimeout(timeout);
      ctrl.abort();
    });

    try {
      const pool = await getKidsEpisodePool(safeCh, ctrl.signal);
      if (pool.length === 0) {
        clearTimeout(timeout);
        res.status(502).send('No original episodes found for channel');
        return;
      }

      // Sync to the real-time EPG show currently airing on this channel (when available)
      const activeShowTitle = getActiveKidsEpgTitle(profile.epgId);
      let orderedPool = pool;
      if (activeShowTitle) {
        const keywordMatch = activeShowTitle
          .toLowerCase()
          .match(/pokemon|pokémon|chuck\s*chicken|beyblade|shin\s*chan|chhota\s*bheem|bheem|little\s*singham|simmba|krishna|mighty\s*raju|doraemon|rudra|shiva|hattori/);
        if (keywordMatch) {
          const kw = keywordMatch[0].replace(/\s+/g, '\\s*');
          const showRe = new RegExp(kw, 'i');
          const epgMatched = pool.filter((ep) => showRe.test(ep.title));
          if (epgMatched.length > 0) {
            const others = pool.filter((ep) => !showRe.test(ep.title));
            orderedPool = [...epgMatched, ...others];
          }
        }
      }

      let advanceOffset = kidsNextOffsetMap.get(safeCh) || 0;
      if (wantsNextEpisode || existingSlotExpired) {
        advanceOffset += 1;
        kidsNextOffsetMap.set(safeCh, advanceOffset);
      }

      const startIdx = (hourSlot + advanceOffset) % orderedPool.length;

      for (let attempt = 0; attempt < Math.min(8, orderedPool.length); attempt++) {
        const ep = orderedPool[(startIdx + attempt) % orderedPool.length];
        if (
          (wantsNextEpisode || existingSlotExpired) &&
          existing &&
          ep.id === existing.episodeId &&
          orderedPool.length > 1
        ) {
          continue;
        }
        const inputs = await resolveDailymotionStreamInputs(ep.id, ctrl.signal);
        if (!inputs) continue;

        const session = startOrReuseKidsLive144p(
          safeCh,
          ep.id,
          hourSlot,
          ep.durationSec,
          inputs,
          wantsNextEpisode || existingSlotExpired
        );
        const ready = await session.readyPromise;
        if (ready && (!session.exited || session.finished)) {
          clearTimeout(timeout);
          session.lastAccess = Date.now();
          res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
          res.status(200).send(
            [
              '#EXTM3U',
              '#EXT-X-VERSION:3',
              '#EXT-X-STREAM-INF:BANDWIDTH=235000,AVERAGE-BANDWIDTH=220000,RESOLUTION=256x144,FRAME-RATE=24.000,CODECS="avc1.4d401e,mp4a.40.2"',
              `/api/kids-live-144p/stream/${safeCh}/index.m3u8`,
            ].join('\n')
          );
          return;
        }
      }

      clearTimeout(timeout);
      if (!res.headersSent) {
        res.status(502).send('Kids 144p live relay unavailable');
      }
    } catch {
      clearTimeout(timeout);
      if (!res.headersSent) {
        res.status(502).send('Kids live relay failed');
      }
    }
  });

  app.get('/api/kids-live-144p/stream/:ch/index.m3u8', (req, res) => {
    const ch = req.params.ch.replace(/[^a-zA-Z0-9_-]/g, '');
    const session = kidsLiveSessions.get(ch);
    if (!session || (session.exited && !session.finished)) {
      res.status(404).send('Kids live session expired');
      return;
    }
    session.lastAccess = Date.now();
    const playlistPath = path.join(session.dir, 'index.m3u8');
    try {
      const content = fs.readFileSync(playlistPath, 'utf8');
      const rewritten = content
        .split(/\r?\n/)
        .map((line) => {
          const trimmed = line.trim();
          if (trimmed && !trimmed.startsWith('#') && trimmed.endsWith('.ts')) {
            return `/api/kids-live-144p/seg/${session.channelId}/${encodeURIComponent(trimmed)}`;
          }
          return line;
        })
        .join('\n');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.status(200).send(rewritten);
    } catch {
      res.status(404).send('Playlist not ready');
    }
  });

  app.get('/api/kids-live-144p/seg/:ch/:file', (req, res) => {
    const ch = req.params.ch.replace(/[^a-zA-Z0-9_-]/g, '');
    const file = path.basename(req.params.file);
    if (!/^seg_\d+\.ts$/.test(file)) {
      res.status(400).end();
      return;
    }
    const session = kidsLiveSessions.get(ch);
    if (!session) {
      res.status(404).end();
      return;
    }
    session.lastAccess = Date.now();
    const segPath = path.join(session.dir, file);
    if (!fs.existsSync(segPath)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'video/mp2t');
    res.setHeader('Cache-Control', 'public, max-age=15');
    res.sendFile(segPath);
  });

  // =========================================================================
  // Gemini AI Search Suggestions for Live TV Channels & Programs
  // =========================================================================
  const aiSuggestCache = new Map<string, { suggestions: string[]; cachedAt: number }>();
  const AI_SUGGEST_TTL_MS = 5 * 60 * 1000;
  const MAX_AI_SUGGEST_CACHE = 240;

  let geminiClient: GoogleGenAI | null = null;
  let geminiClientKey = '';
  const getGeminiClient = (): GoogleGenAI | null => {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
    if (!geminiClient || geminiClientKey !== apiKey) {
      geminiClient = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: { 'User-Agent': 'aistudio-build' },
        },
      });
      geminiClientKey = apiKey;
    }
    return geminiClient;
  };

  app.post('/api/ai-search-suggest', async (req, res) => {
    const rawQuery =
      typeof req.body?.query === 'string' ? req.body.query.trim().slice(0, 100) : '';
    const rawScope =
      typeof req.body?.scope === 'string' ? req.body.scope.trim().slice(0, 24) : 'channels';
    const rawCatalog = Array.isArray(req.body?.sampleChannels)
      ? (req.body.sampleChannels as unknown[])
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => item.trim().slice(0, 48))
          .slice(0, 45)
      : [];

    if (!rawQuery) {
      res.status(400).json({ suggestions: [], error: 'Enter at least 1 character to get AI suggestions.' });
      return;
    }

    const cacheKey = `${rawScope}::${rawQuery.toLowerCase()}`;
    const cached = aiSuggestCache.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < AI_SUGGEST_TTL_MS) {
      res.setHeader('Cache-Control', 'private, max-age=60');
      res.status(200).json({ suggestions: cached.suggestions, query: rawQuery, cached: true });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        suggestions: [],
        error: 'AI search suggestions require GEMINI_API_KEY on the server.',
      });
      return;
    }

    const catalogHint =
      rawCatalog.length > 0
        ? `Available Indian TV channels include: ${rawCatalog.join(', ')}.`
        : 'Popular Indian TV channels include Disney Channel India Hindi, Doraemon, Nick Hindi, Pogo Hindi, Cartoon Network Hindi, Sony YAY!, Aaj Tak, ABP News, Sananda News, NDTV 24x7, Colors HD, Sony SAB, Star Maa, DD Sports, Sony Sports Ten 3, 9X Jalwa, Mastiii, Aastha, CNBC TV18.';

    const prompt = [
      `You are an instant autocomplete & search word suggestion assistant for an Indian Live TV channel guide (${rawScope} search).`,
      catalogHint,
      `User typed: "${rawQuery}"`,
      `Return 5 or 6 short, high-intent searchable word or phrase suggestions (1 to 4 words each) that complete, correct typos in, or expand the user's input for finding Indian TV channels, kids cartoons, news, sports, movies, genres, or regional languages.`,
      `Keep suggestions concise, clean, and directly searchable in a channel list. Do not add numbering, quotes, or explanations.`,
    ].join('\n');

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              suggestions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['suggestions'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{}') as { suggestions?: unknown };
      const rawList = Array.isArray(parsed.suggestions) ? parsed.suggestions : [];
      const seen = new Set<string>();
      const cleaned: string[] = [];

      for (const item of rawList) {
        if (typeof item !== 'string') continue;
        const text = item.replace(/\s+/g, ' ').trim().slice(0, 44);
        if (!text) continue;
        const key = text.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        cleaned.push(text);
        if (cleaned.length >= 6) break;
      }

      if (aiSuggestCache.size >= MAX_AI_SUGGEST_CACHE) {
        const oldestKey = aiSuggestCache.keys().next().value;
        if (oldestKey) aiSuggestCache.delete(oldestKey);
      }
      aiSuggestCache.set(cacheKey, { suggestions: cleaned, cachedAt: Date.now() });

      res.setHeader('Cache-Control', 'private, max-age=60');
      res.status(200).json({ suggestions: cleaned, query: rawQuery });
    } catch (err) {
      const errObj = err as { status?: number; message?: string };
      const safeDetail = (errObj?.message || '').slice(0, 180);
      console.error('[ai-search-suggest] upstream error:', errObj?.status, safeDetail);
      res.status(502).json({
        suggestions: [],
        error: 'AI suggestions temporarily unavailable. Please try again.',
        code: errObj?.status || 502,
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { maxAge: '1d' }));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GeoTv Ultra server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
