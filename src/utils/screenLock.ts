export type AutoLockDelay = 'launch' | 'immediate' | '60s' | '300s';

export interface ScreenLockConfig {
  enabled: boolean;
  pinHash: string | null;
  salt: string | null;
  setupDismissed: boolean;
  autoLockDelay: AutoLockDelay;
  updatedAt: number | null;
}

const SCREEN_LOCK_KEY = 'geotv_ultra_screen_lock_v1';

export function getDefaultScreenLockConfig(): ScreenLockConfig {
  return {
    enabled: false,
    pinHash: null,
    salt: null,
    setupDismissed: false,
    autoLockDelay: 'launch',
    updatedAt: null,
  };
}

export function loadScreenLockConfig(): ScreenLockConfig {
  try {
    const raw = localStorage.getItem(SCREEN_LOCK_KEY);
    if (!raw) return getDefaultScreenLockConfig();
    const parsed = JSON.parse(raw) as Partial<ScreenLockConfig>;
    const validDelay: AutoLockDelay =
      parsed.autoLockDelay === 'immediate' ||
      parsed.autoLockDelay === '60s' ||
      parsed.autoLockDelay === '300s' ||
      parsed.autoLockDelay === 'launch'
        ? parsed.autoLockDelay
        : 'launch';
    const hasHash = typeof parsed.pinHash === 'string' && parsed.pinHash.length >= 16;
    const hasSalt = typeof parsed.salt === 'string' && parsed.salt.length >= 8;
    return {
      enabled: Boolean(parsed.enabled && hasHash && hasSalt),
      pinHash: hasHash ? parsed.pinHash! : null,
      salt: hasSalt ? parsed.salt! : null,
      setupDismissed: Boolean(parsed.setupDismissed),
      autoLockDelay: validDelay,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : null,
    };
  } catch {
    return getDefaultScreenLockConfig();
  }
}

export function saveScreenLockConfig(cfg: ScreenLockConfig): void {
  try {
    localStorage.setItem(SCREEN_LOCK_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

function generateSalt(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // Fallback below
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 18)}`;
}

// Deterministic fallback hash for insecure non-HTTPS preview contexts where crypto.subtle is unavailable
function fallbackSaltedHash(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (
    'fb_' +
    (h2 >>> 0).toString(16).padStart(8, '0') +
    (h1 >>> 0).toString(16).padStart(8, '0')
  );
}

async function hashPinWithSalt(pin: string, salt: string): Promise<string> {
  const payload = `geotv-ultra-lock:${salt}:${pin}`;
  try {
    if (
      typeof crypto !== 'undefined' &&
      crypto.subtle &&
      typeof TextEncoder !== 'undefined'
    ) {
      const buf = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(payload)
      );
      const hex = Array.from(new Uint8Array(buf), (b) =>
        b.toString(16).padStart(2, '0')
      ).join('');
      return `sha256_${hex}`;
    }
  } catch {
    // Fall back gracefully
  }
  return fallbackSaltedHash(payload);
}

export async function setScreenLockPin(
  pin: string,
  prev?: ScreenLockConfig
): Promise<ScreenLockConfig> {
  const clean = pin.replace(/\D/g, '').slice(0, 4);
  if (clean.length !== 4) {
    throw new Error('PIN must be exactly 4 digits');
  }
  const base = prev || loadScreenLockConfig();
  const salt = generateSalt();
  const pinHash = await hashPinWithSalt(clean, salt);
  const next: ScreenLockConfig = {
    ...base,
    enabled: true,
    pinHash,
    salt,
    setupDismissed: true,
    updatedAt: Date.now(),
  };
  saveScreenLockConfig(next);
  return next;
}

export async function verifyScreenLockPin(
  pin: string,
  cfg?: ScreenLockConfig
): Promise<boolean> {
  const clean = pin.replace(/\D/g, '').slice(0, 4);
  if (clean.length !== 4) return false;
  const active = cfg || loadScreenLockConfig();
  if (!active.enabled || !active.pinHash || !active.salt) return false;
  const candidate = await hashPinWithSalt(clean, active.salt);
  return candidate === active.pinHash;
}

export function disableScreenLock(prev?: ScreenLockConfig): ScreenLockConfig {
  const base = prev || loadScreenLockConfig();
  const next: ScreenLockConfig = {
    ...base,
    enabled: false,
    pinHash: null,
    salt: null,
    setupDismissed: true,
    updatedAt: Date.now(),
  };
  saveScreenLockConfig(next);
  return next;
}

export function dismissFirstRunLockPrompt(
  prev?: ScreenLockConfig
): ScreenLockConfig {
  const base = prev || loadScreenLockConfig();
  const next: ScreenLockConfig = {
    ...base,
    setupDismissed: true,
  };
  saveScreenLockConfig(next);
  return next;
}

export function updateAutoLockDelay(
  delay: AutoLockDelay,
  prev?: ScreenLockConfig
): ScreenLockConfig {
  const base = prev || loadScreenLockConfig();
  const next: ScreenLockConfig = {
    ...base,
    autoLockDelay: delay,
  };
  saveScreenLockConfig(next);
  return next;
}

export function getAutoLockTimeoutMs(delay: AutoLockDelay): number | null {
  if (delay === 'immediate') return 0;
  if (delay === '60s') return 60_000;
  if (delay === '300s') return 300_000;
  return null;
}
