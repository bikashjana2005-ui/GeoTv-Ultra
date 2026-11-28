import type { Channel } from '../types/tv';

export type ServerProbeStatus = 'pending' | 'testing' | 'ok' | 'slow' | 'error';

export interface ServerProbeResult {
  id: string;
  label: string;
  host: string;
  url: string;
  status: ServerProbeStatus;
  latencyMs: number | null;
  bytesRead: number;
  errorReason?: string;
}

export type ConnectionVerdict = 'ready' | 'marginal' | 'too-slow' | 'offline';

export interface ConnectionTestReport {
  testedAt: number;
  verdict: ConnectionVerdict;
  headline: string;
  recommendation: string;
  relayLatencyMs: number | null;
  avgServerLatencyMs: number | null;
  estimatedKbps: number | null;
  networkType: string | null;
  reachableCount: number;
  totalServers: number;
  servers: ServerProbeResult[];
}

interface NetworkInfoLike {
  effectiveType?: string;
  downlink?: number; // Mbps
  rtt?: number; // ms
}

// Minimum requirements for reliable 144p HLS live playback (video + audio)
export const MIN_144P_KBPS = 160;
export const COMFORTABLE_144P_KBPS = 320;
export const MAX_GOOD_LATENCY_MS = 700;
export const MAX_144P_LATENCY_MS = 1500;

const PROBE_TIMEOUT_MS = 5000;
const SEGMENT_SAMPLE_MAX_BYTES = 64 * 1024; // 64 KB cap to stay data-saver friendly
const SEGMENT_SAMPLE_TIMEOUT_MS = 3500;

function getBrowserNetworkInfo(): NetworkInfoLike | null {
  const nav = navigator as Navigator & {
    connection?: NetworkInfoLike;
    mozConnection?: NetworkInfoLike;
    webkitConnection?: NetworkInfoLike;
  };
  return nav.connection || nav.mozConnection || nav.webkitConnection || null;
}

function safeHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname;
  } catch {
    return rawUrl;
  }
}

export function selectProbeTargets(channels: Channel[], maxTargets = 3): ServerProbeResult[] {
  const seenHosts = new Set<string>();
  const targets: ServerProbeResult[] = [];

  for (let i = 0; i < channels.length && targets.length < maxTargets; i++) {
    const ch = channels[i];
    const rawUrl = ch.defaultStreamUrl?.trim();
    if (!ch.hasDirectStream || !rawUrl) continue;
    const host = safeHostname(rawUrl);
    if (!host || seenHosts.has(host)) continue;
    seenHosts.add(host);
    targets.push({
      id: `srv-${ch.id}`,
      label: ch.name,
      host,
      url: rawUrl,
      status: 'pending',
      latencyMs: null,
      bytesRead: 0,
    });
  }

  return targets;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  outerSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  const onOuterAbort = () => controller.abort();
  if (outerSignal) {
    if (outerSignal.aborted) {
      controller.abort();
    } else {
      outerSignal.addEventListener('abort', onOuterAbort, { once: true });
    }
  }
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
    if (outerSignal) {
      outerSignal.removeEventListener('abort', onOuterAbort);
    }
  }
}

async function measureRelayRtt(signal?: AbortSignal): Promise<number | null> {
  const samples: number[] = [];
  for (let i = 0; i < 2; i++) {
    if (signal?.aborted) return null;
    const start = performance.now();
    try {
      const res = await fetchWithTimeout(
        `/api/hls-proxy?url=${encodeURIComponent('https://aajtak.in')}&_ping=${Date.now()}_${i}`,
        { method: 'HEAD', cache: 'no-store' },
        3500,
        signal
      );
      if (res.ok) {
        samples.push(Math.max(1, Math.round(performance.now() - start)));
      }
    } catch {
      // Ignore single failed ping
    }
  }
  if (samples.length === 0) return null;
  return Math.min(...samples);
}

function extractFirstMediaUri(playlistText: string): { uri: string; isVariant: boolean } | null {
  const lines = playlistText.split(/\r?\n/);
  let nextIsVariant = false;
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#EXT-X-STREAM-INF')) {
      nextIsVariant = true;
      continue;
    }
    if (trimmed.startsWith('#')) continue;
    return { uri: trimmed, isVariant: nextIsVariant };
  }
  return null;
}

async function sampleStreamThroughputKbps(
  playlistText: string,
  signal?: AbortSignal
): Promise<number | null> {
  try {
    let entry = extractFirstMediaUri(playlistText);
    if (!entry) return null;

    // If this is a master playlist, resolve one variant playlist to find a real media segment
    if (entry.isVariant && entry.uri.startsWith('/api/hls-proxy')) {
      const variantRes = await fetchWithTimeout(
        entry.uri,
        { method: 'GET', cache: 'no-store' },
        3500,
        signal
      );
      if (!variantRes.ok) return null;
      const variantText = await variantRes.text();
      entry = extractFirstMediaUri(variantText);
      if (!entry || entry.isVariant) return null;
    }

    if (!entry.uri.startsWith('/api/hls-proxy')) return null;

    const controller = new AbortController();
    const onOuterAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) return null;
      signal.addEventListener('abort', onOuterAbort, { once: true });
    }
    const timer = window.setTimeout(() => controller.abort(), SEGMENT_SAMPLE_TIMEOUT_MS);

    const start = performance.now();
    let totalBytes = 0;
    try {
      const res = await fetch(entry.uri, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!res.ok && res.status !== 206) return null;

      if (res.body) {
        const reader = res.body.getReader();
        while (totalBytes < SEGMENT_SAMPLE_MAX_BYTES) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) totalBytes += value.byteLength;
        }
        try {
          await reader.cancel();
        } catch {
          // Ignore stream cancel errors
        }
      } else {
        const buf = await res.arrayBuffer();
        totalBytes = buf.byteLength;
      }
    } catch {
      // Aborted after reading partial bytes is fine if we collected enough data
    } finally {
      window.clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onOuterAbort);
    }

    const elapsedSec = Math.max(0.03, (performance.now() - start) / 1000);
    if (totalBytes < 4096) return null;
    return Math.round((totalBytes * 8) / 1000 / elapsedSec);
  } catch {
    return null;
  }
}

export function formatSpeedLabel(kbps: number | null): string {
  if (kbps === null || !Number.isFinite(kbps)) return '—';
  if (kbps >= 1000) return `${(kbps / 1000).toFixed(1)} Mbps`;
  return `${Math.round(kbps)} kbps`;
}

export async function runStreamingConnectionTest(
  channels: Channel[],
  options?: {
    signal?: AbortSignal;
    onProgress?: (servers: ServerProbeResult[], stageLabel: string) => void;
  }
): Promise<ConnectionTestReport> {
  const signal = options?.signal;
  const onProgress = options?.onProgress;

  const netInfo = getBrowserNetworkInfo();
  const networkType = netInfo?.effectiveType ? netInfo.effectiveType.toUpperCase() : null;
  const targets = selectProbeTargets(channels, 3);

  const serverResults: ServerProbeResult[] = targets.map((t) => ({ ...t }));

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const offlineServers = serverResults.map((s) => ({
      ...s,
      status: 'error' as ServerProbeStatus,
      errorReason: 'Device offline',
    }));
    onProgress?.(offlineServers, 'Device is offline');
    return {
      testedAt: Date.now(),
      verdict: 'offline',
      headline: 'No Internet Connection',
      recommendation:
        'Your device is offline. Switch to 100% Zero-Data Offline Mode to continue using cached schedules and local 144p playback.',
      relayLatencyMs: null,
      avgServerLatencyMs: null,
      estimatedKbps: 0,
      networkType,
      reachableCount: 0,
      totalServers: offlineServers.length,
      servers: offlineServers,
    };
  }

  onProgress?.([...serverResults], 'Measuring stream relay latency...');
  const relayLatencyMs = await measureRelayRtt(signal);

  let samplePlaylistForSpeed: string | null = null;

  for (let i = 0; i < serverResults.length; i++) {
    if (signal?.aborted) break;

    serverResults[i] = { ...serverResults[i], status: 'testing' };
    onProgress?.(
      [...serverResults],
      `Testing server ${i + 1} of ${serverResults.length}: ${serverResults[i].label}`
    );

    const proxyUrl = `/api/hls-proxy?url=${encodeURIComponent(serverResults[i].url)}&_t=${Date.now()}`;
    const start = performance.now();

    try {
      const res = await fetchWithTimeout(
        proxyUrl,
        { method: 'GET', cache: 'no-store' },
        PROBE_TIMEOUT_MS,
        signal
      );
      const text = await res.text();
      const latencyMs = Math.max(1, Math.round(performance.now() - start));
      const isValidHls = res.ok && text.trimStart().startsWith('#EXTM3U');

      if (isValidHls) {
        if (!samplePlaylistForSpeed) {
          samplePlaylistForSpeed = text;
        }
        serverResults[i] = {
          ...serverResults[i],
          status: latencyMs >= MAX_144P_LATENCY_MS ? 'slow' : 'ok',
          latencyMs,
          bytesRead: text.length,
        };
      } else {
        serverResults[i] = {
          ...serverResults[i],
          status: 'error',
          latencyMs,
          errorReason: res.ok ? 'Invalid manifest' : `HTTP ${res.status}`,
        };
      }
    } catch (err) {
      if (signal?.aborted) break;
      const isTimeout = err instanceof DOMException && err.name === 'AbortError';
      serverResults[i] = {
        ...serverResults[i],
        status: 'error',
        latencyMs: null,
        errorReason: isTimeout ? 'Timed out (>5s)' : 'Unreachable',
      };
    }

    onProgress?.([...serverResults], `Checked ${serverResults[i].label}`);
  }

  let estimatedKbps: number | null = null;
  if (!signal?.aborted && samplePlaylistForSpeed) {
    onProgress?.([...serverResults], 'Measuring 144p segment download speed...');
    estimatedKbps = await sampleStreamThroughputKbps(samplePlaylistForSpeed, signal);
  }

  // Fallback to browser Network Information downlink (in Mbps -> kbps) if segment sample was unavailable
  if (estimatedKbps === null && typeof netInfo?.downlink === 'number' && netInfo.downlink > 0) {
    estimatedKbps = Math.round(netInfo.downlink * 1000);
  }

  const reachable = serverResults.filter(
    (s) => (s.status === 'ok' || s.status === 'slow') && s.latencyMs !== null
  );
  const avgServerLatencyMs =
    reachable.length > 0
      ? Math.round(
          reachable.reduce((acc, s) => acc + (s.latencyMs || 0), 0) / reachable.length
        )
      : null;

  const is2gNetwork =
    netInfo?.effectiveType === 'slow-2g' || netInfo?.effectiveType === '2g';

  let verdict: ConnectionVerdict;
  let headline: string;
  let recommendation: string;

  if (reachable.length === 0) {
    verdict = 'offline';
    headline = 'Streaming Servers Unreachable';
    recommendation =
      'None of the live broadcast servers responded in time. Check your Wi-Fi or mobile data, or switch to Zero-Data Offline Mode.';
  } else if (
    (avgServerLatencyMs !== null && avgServerLatencyMs >= MAX_144P_LATENCY_MS) ||
    (estimatedKbps !== null && estimatedKbps < MIN_144P_KBPS) ||
    (is2gNetwork && (estimatedKbps === null || estimatedKbps < 200))
  ) {
    verdict = 'too-slow';
    headline = 'Network Too Slow for 144p Video';
    recommendation =
      'Measured connection falls below the 160 kbps / 1500 ms threshold needed for smooth 144p live video. Switch to Audio Saver to keep live sound without buffering, or enable Zero-Data Offline Mode.';
  } else if (
    (avgServerLatencyMs !== null && avgServerLatencyMs >= MAX_GOOD_LATENCY_MS) ||
    (estimatedKbps !== null && estimatedKbps < COMFORTABLE_144P_KBPS) ||
    reachable.length < Math.min(2, serverResults.length)
  ) {
    verdict = 'marginal';
    headline = 'Tight Bandwidth — Lock 144p Recommended';
    recommendation =
      'Your connection can stream 144p live TV, but higher qualities will buffer. Keep Force 144p Lock and Low-End Mode enabled for steady playback.';
  } else {
    verdict = 'ready';
    headline = 'Ready for Smooth 144p Live TV';
    recommendation =
      estimatedKbps !== null && estimatedKbps >= 700 && (avgServerLatencyMs ?? 999) < 400
        ? 'Low latency and fast throughput detected. 144p Data Saver will start instantly, and 240p/320p are also supported.'
        : 'Streaming servers responded quickly with sufficient speed for freeze-free 144p live broadcasts.';
  }

  return {
    testedAt: Date.now(),
    verdict,
    headline,
    recommendation,
    relayLatencyMs,
    avgServerLatencyMs,
    estimatedKbps,
    networkType,
    reachableCount: reachable.length,
    totalServers: serverResults.length,
    servers: serverResults,
  };
}
