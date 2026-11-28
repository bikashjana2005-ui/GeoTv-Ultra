import {
  CheckCircle2,
  Delete,
  KeyRound,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import {
  type ScreenLockConfig,
  disableScreenLock,
  dismissFirstRunLockPrompt,
  setScreenLockPin,
  verifyScreenLockPin,
} from '../utils/screenLock';

export type LockScreenMode =
  | 'unlock'
  | 'onboarding'
  | 'setup'
  | 'change'
  | 'verify-disable';

interface LockScreenProps {
  mode: LockScreenMode;
  config: ScreenLockConfig;
  onUnlocked: () => void;
  onConfigUpdated: (next: ScreenLockConfig, message?: string) => void;
  onCancel?: () => void;
}

type FlowStep = 'verify-current' | 'enter-new' | 'confirm-new';

const KEYPAD_ROWS: Array<Array<string>> = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['action', '0', 'backspace'],
];

const MAX_ATTEMPTS = 5;
const COOLDOWN_SECONDS = 15;

export const LockScreen: React.FC<LockScreenProps> = ({
  mode,
  config,
  onUnlocked,
  onConfigUpdated,
  onCancel,
}) => {
  const initialStep: FlowStep =
    mode === 'unlock' || mode === 'change' || mode === 'verify-disable'
      ? 'verify-current'
      : 'enter-new';

  const [step, setStep] = useState<FlowStep>(initialStep);
  const [digits, setDigits] = useState<string>('');
  const [draftPin, setDraftPin] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [now, setNow] = useState<Date>(() => new Date());

  // Live clock on the Lock Screen (updated cleanly every 15s)
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(id);
  }, []);

  // Countdown timer if user exceeds 5 failed PIN attempts
  useEffect(() => {
    if (cooldownSec <= 0) return;
    const id = window.setTimeout(() => {
      setCooldownSec((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearTimeout(id);
  }, [cooldownSec]);

  const triggerError = useCallback((msg: string) => {
    setErrorMsg(msg);
    setShaking(true);
    window.setTimeout(() => {
      setShaking(false);
      setDigits('');
    }, 420);
  }, []);

  const handleFourDigits = useCallback(
    async (entered: string) => {
      if (busy || cooldownSec > 0) return;
      setBusy(true);
      setErrorMsg(null);

      try {
        if (step === 'verify-current') {
          const ok = await verifyScreenLockPin(entered, config);
          if (!ok) {
            const nextFails = failedAttempts + 1;
            setFailedAttempts(nextFails);
            if (nextFails >= MAX_ATTEMPTS) {
              setFailedAttempts(0);
              setCooldownSec(COOLDOWN_SECONDS);
              triggerError(
                `Too many attempts. Wait ${COOLDOWN_SECONDS}s to try again.`
              );
            } else {
              triggerError('Incorrect 4-digit PIN. Try again.');
            }
            return;
          }

          setFailedAttempts(0);

          if (mode === 'unlock') {
            setSuccessMsg('Unlocked');
            window.setTimeout(() => {
              onUnlocked();
            }, 180);
            return;
          }

          if (mode === 'verify-disable') {
            const nextCfg = disableScreenLock(config);
            setSuccessMsg('Screen lock turned off');
            window.setTimeout(() => {
              onConfigUpdated(nextCfg, 'Screen lock disabled');
            }, 220);
            return;
          }

          if (mode === 'change') {
            setDigits('');
            setStep('enter-new');
            return;
          }
        }

        if (step === 'enter-new') {
          setDraftPin(entered);
          setDigits('');
          setStep('confirm-new');
          return;
        }

        if (step === 'confirm-new') {
          if (entered !== draftPin) {
            setDraftPin('');
            setStep('enter-new');
            triggerError("PINs didn't match. Enter your new 4-digit PIN again.");
            return;
          }

          const nextCfg = await setScreenLockPin(entered, config);
          setSuccessMsg(
            mode === 'change' ? '4-digit PIN updated' : '4-digit lock screen enabled'
          );
          window.setTimeout(() => {
            onConfigUpdated(
              nextCfg,
              mode === 'change'
                ? '4-digit screen lock PIN updated'
                : '4-digit lock screen enabled'
            );
          }, 260);
        }
      } finally {
        setBusy(false);
      }
    },
    [
      busy,
      cooldownSec,
      step,
      config,
      failedAttempts,
      mode,
      draftPin,
      onUnlocked,
      onConfigUpdated,
      triggerError,
    ]
  );

  const appendDigit = useCallback(
    (d: string) => {
      if (busy || cooldownSec > 0 || successMsg || showResetConfirm) return;
      if (digits.length >= 4) return;
      setErrorMsg(null);
      const next = `${digits}${d}`;
      setDigits(next);
      if (next.length === 4) {
        window.setTimeout(() => {
          void handleFourDigits(next);
        }, 90);
      }
    },
    [busy, cooldownSec, successMsg, showResetConfirm, digits, handleFourDigits]
  );

  const removeDigit = useCallback(() => {
    if (busy || cooldownSec > 0 || successMsg || showResetConfirm) return;
    setErrorMsg(null);
    setDigits((prev) => prev.slice(0, -1));
  }, [busy, cooldownSec, successMsg, showResetConfirm]);

  const handleSkipOnboarding = () => {
    const nextCfg = dismissFirstRunLockPrompt(config);
    onConfigUpdated(nextCfg);
  };

  const handleConfirmResetPin = () => {
    const nextCfg = disableScreenLock(config);
    setShowResetConfirm(false);
    onConfigUpdated(nextCfg, 'Screen lock PIN reset');
  };

  // Physical keyboard support (0-9, Backspace, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showResetConfirm) {
        if (e.key === 'Escape') setShowResetConfirm(false);
        return;
      }
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        appendDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        removeDigit();
      } else if (e.key === 'Escape' && onCancel && mode !== 'unlock') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appendDigit, removeDigit, onCancel, mode, showResetConfirm]);

  const timeString = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  const dateString = now.toLocaleDateString([], {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  });

  const heading = (() => {
    if (successMsg) return successMsg;
    if (mode === 'unlock') return 'Enter 4-Digit PIN';
    if (mode === 'verify-disable') return 'Verify PIN to Turn Off Lock';
    if (mode === 'change') {
      if (step === 'verify-current') return 'Enter Current 4-Digit PIN';
      if (step === 'enter-new') return 'Create New 4-Digit PIN';
      return 'Confirm New 4-Digit PIN';
    }
    // onboarding or setup
    if (step === 'enter-new') return 'Set Your 4-Digit Lock PIN';
    return 'Confirm Your 4-Digit PIN';
  })();

  const subtitle = (() => {
    if (cooldownSec > 0) {
      return `Keypad locked for ${cooldownSec}s for your security.`;
    }
    if (errorMsg) return errorMsg;
    if (mode === 'unlock') {
      return 'GeoTv Ultra is locked. Enter your 4-digit PIN to continue.';
    }
    if (mode === 'onboarding') {
      return step === 'enter-new'
        ? 'Add a 4-digit numerical lock screen after launch, or skip to set it later in Settings.'
        : 'Re-enter the same 4 digits to confirm your lock screen PIN.';
    }
    if (mode === 'verify-disable') {
      return 'Enter your current 4-digit PIN to disable the lock screen.';
    }
    if (mode === 'change') {
      if (step === 'verify-current') {
        return 'Verify your existing PIN before choosing a new one.';
      }
      if (step === 'enter-new') {
        return 'Choose any 4 numerical digits (0–9).';
      }
      return 'Re-enter your new 4 digits to confirm.';
    }
    return step === 'enter-new'
      ? 'Choose any 4 numerical digits (0–9) to protect GeoTv Ultra.'
      : 'Re-enter the same 4 digits to confirm.';
  })();

  const showCancelButton = mode !== 'unlock' && mode !== 'onboarding' && Boolean(onCancel);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="GeoTv Ultra 4-digit lock screen"
      className="fixed inset-0 z-[95] flex flex-col items-center justify-between px-5 py-6 sm:py-10 bg-[var(--md-surface)] glass-lock-backdrop text-[var(--md-on-surface)] overflow-y-auto select-none"
    >
      {/* Subtle Crimson Ambient Glow matching LogoScreen */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-60 dark:opacity-45"
        style={{
          background:
            'radial-gradient(circle at 50% 24%, rgba(217, 0, 38, 0.14) 0%, rgba(217, 0, 38, 0.03) 38%, transparent 70%)',
        }}
      />

      {/* Top Bar: Brand + Cancel/Skip Control */}
      <div className="relative z-10 w-full max-w-md flex items-center justify-between min-h-[44px]">
        <div className="inline-flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-[12px] bg-[var(--md-primary)] flex items-center justify-center shadow-[0_6px_16px_rgba(217,0,38,0.34)] shrink-0">
            <svg
              viewBox="0 0 24 24"
              className="w-3.5 h-3.5 fill-white translate-x-[0.5px]"
              aria-hidden="true"
            >
              <path d="M6 4.5L19 12L6 19.5V4.5Z" />
            </svg>
          </span>
          <span className="font-display text-base font-extrabold tracking-tight">
            GeoTv <span className="text-[var(--md-primary)]">Ultra</span>
          </span>
        </div>

        {showCancelButton && (
          <button
            type="button"
            onClick={onCancel}
            className="m3-pressable min-h-[40px] px-3.5 rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <X className="w-3.5 h-3.5" />
            <span>Cancel</span>
          </button>
        )}

        {mode === 'onboarding' && (
          <button
            type="button"
            onClick={handleSkipOnboarding}
            className="m3-pressable min-h-[40px] px-4 rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)] text-xs font-semibold whitespace-nowrap"
          >
            Skip for now
          </button>
        )}
      </div>

      {/* Center Status & 4-Digit PIN Indicators */}
      <div className="relative z-10 w-full max-w-sm flex flex-col items-center text-center my-auto py-4">
        {mode === 'unlock' && (
          <div className="mb-4">
            <p className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight font-mono-tabular text-[var(--md-on-surface)] leading-none">
              {timeString}
            </p>
            <p className="text-xs font-medium text-[var(--md-on-surface-variant)] mt-1.5">
              {dateString}
            </p>
          </div>
        )}

        {/* Expressive Lock Emblem */}
        <div
          className={`w-14 h-14 rounded-[20px] flex items-center justify-center transition-colors duration-200 ${
            successMsg
              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
              : errorMsg
                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                : 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
          }`}
        >
          {successMsg ? (
            <CheckCircle2 className="w-7 h-7" />
          ) : mode === 'onboarding' || mode === 'setup' ? (
            <ShieldCheck className="w-7 h-7" />
          ) : mode === 'change' ? (
            <KeyRound className="w-7 h-7" />
          ) : (
            <Lock className="w-7 h-7" />
          )}
        </div>

        <h1 className="mt-4 font-display text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--md-on-surface)]">
          {heading}
        </h1>

        <p
          role={errorMsg ? 'alert' : 'status'}
          aria-live="polite"
          className={`mt-1.5 text-xs sm:text-sm max-w-[300px] leading-relaxed min-h-[38px] ${
            errorMsg
              ? 'text-rose-600 dark:text-rose-400 font-semibold'
              : successMsg
                ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                : 'text-[var(--md-on-surface-variant)]'
          }`}
        >
          {subtitle}
        </p>

        {/* Step Indicator for Multi-Step PIN Setup / Change */}
        {(mode === 'onboarding' || mode === 'setup' || mode === 'change') && (
          <p className="text-[11px] font-medium text-[var(--md-on-surface-variant)] mt-1">
            {mode === 'change'
              ? step === 'verify-current'
                ? 'Step 1 of 3'
                : step === 'enter-new'
                  ? 'Step 2 of 3'
                  : 'Step 3 of 3'
              : step === 'enter-new'
                ? 'Step 1 of 2'
                : 'Step 2 of 2'}
          </p>
        )}

        {/* 4 Circular PIN Slots */}
        <div
          aria-label={`${digits.length} of 4 digits entered`}
          className={`mt-5 flex items-center justify-center gap-4 sm:gap-5 ${
            shaking ? 'pin-shake' : ''
          }`}
        >
          {[0, 1, 2, 3].map((idx) => {
            const filled = idx < digits.length;
            const activeSlot = idx === digits.length && !successMsg;
            return (
              <div
                key={idx}
                className={`glass-key w-12 h-14 sm:w-14 sm:h-16 rounded-[18px] border-2 flex items-center justify-center transition-all duration-150 ${
                  successMsg
                    ? 'border-emerald-500 bg-emerald-500/12'
                    : errorMsg
                      ? 'border-rose-500 bg-rose-500/10'
                      : filled
                        ? 'border-[var(--md-primary)] bg-[var(--md-primary-container)]/55'
                        : activeSlot
                          ? 'border-[var(--md-primary)]/70 bg-[var(--md-surface-container)]'
                          : 'border-[var(--md-outline-variant)] bg-[var(--md-surface-container-low)]'
                }`}
              >
                <span
                  className={`rounded-full transition-transform duration-150 ${
                    filled
                      ? 'w-3.5 h-3.5 scale-100 bg-[var(--md-primary)]'
                      : 'w-2 h-2 scale-75 bg-[var(--md-outline)]/35'
                  } ${successMsg ? '!bg-emerald-500' : ''} ${
                    errorMsg && filled ? '!bg-rose-500' : ''
                  }`}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Ergonomic 3x4 Numeric Keypad in Thumb Reach Zone */}
      <div className="relative z-10 w-full max-w-[304px] pb-safe">
        <div className="grid grid-cols-3 gap-3 sm:gap-3.5">
          {KEYPAD_ROWS.flat().map((key) => {
            if (key === 'action') {
              if (mode === 'unlock') {
                return (
                  <button
                    key="forgot"
                    type="button"
                    onClick={() => setShowResetConfirm(true)}
                    className="m3-pressable h-16 sm:h-[68px] rounded-[24px] flex items-center justify-center text-xs font-bold text-[var(--md-on-surface-variant)] hover:text-[var(--md-primary)] hover:bg-[var(--md-surface-container)] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--md-primary)]"
                  >
                    Forgot?
                  </button>
                );
              }
              if (step === 'confirm-new') {
                return (
                  <button
                    key="back-step"
                    type="button"
                    onClick={() => {
                      setDraftPin('');
                      setDigits('');
                      setErrorMsg(null);
                      setStep('enter-new');
                    }}
                    className="m3-pressable h-16 sm:h-[68px] rounded-[24px] flex items-center justify-center text-xs font-bold text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container)] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--md-primary)]"
                  >
                    Reset
                  </button>
                );
              }
              return (
                <button
                  key="clear"
                  type="button"
                  disabled={digits.length === 0}
                  onClick={() => {
                    setDigits('');
                    setErrorMsg(null);
                  }}
                  className="m3-pressable h-16 sm:h-[68px] rounded-[24px] flex items-center justify-center text-xs font-bold text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container)] disabled:opacity-35 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--md-primary)]"
                >
                  Clear
                </button>
              );
            }

            if (key === 'backspace') {
              return (
                <button
                  key="backspace"
                  type="button"
                  aria-label="Delete last digit"
                  disabled={digits.length === 0 || cooldownSec > 0}
                  onClick={removeDigit}
                  className="m3-pressable h-16 sm:h-[68px] rounded-[24px] bg-[var(--md-surface-container)] hover:bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)] disabled:opacity-35 flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--md-primary)]"
                >
                  <Delete className="w-6 h-6" />
                </button>
              );
            }

            return (
              <button
                key={key}
                type="button"
                disabled={cooldownSec > 0 || busy || Boolean(successMsg)}
                onClick={() => appendDigit(key)}
                className="m3-pressable glass-key h-16 sm:h-[68px] rounded-[24px] bg-[var(--md-surface-container)] hover:bg-[var(--md-surface-container-high)] active:bg-[var(--md-primary-container)] active:text-[var(--md-on-primary-container)] border border-[var(--md-outline-variant)] text-2xl sm:text-[26px] font-display font-bold font-mono-tabular text-[var(--md-on-surface)] disabled:opacity-40 flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--md-primary)]"
              >
                {key}
              </button>
            );
          })}
        </div>
      </div>

      {/* Inline Forgot PIN Confirmation Sheet (No window.confirm!) */}
      {showResetConfirm && (
        <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="liquid-glass-sheet w-full max-w-sm rounded-[28px] p-6 shadow-2xl space-y-4">
            <div className="space-y-1.5">
              <h2 className="font-display text-lg font-extrabold text-[var(--md-on-surface)]">
                Reset 4-Digit Lock PIN?
              </h2>
              <p className="text-xs sm:text-sm text-[var(--md-on-surface-variant)] leading-relaxed">
                This will remove your current 4-digit lock screen PIN and unlock GeoTv Ultra. You can set a new 4-digit PIN anytime in Settings.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowResetConfirm(false)}
                className="m3-pressable min-h-[42px] px-4 rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)] text-xs font-semibold"
              >
                Keep Lock
              </button>
              <button
                type="button"
                onClick={handleConfirmResetPin}
                className="m3-pressable min-h-[42px] px-5 rounded-full bg-[var(--md-primary)] text-white text-xs font-bold"
              >
                Reset PIN
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
