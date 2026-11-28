import React, { useEffect, useState } from 'react';

interface LogoScreenProps {
  onComplete: () => void;
}

export const LogoScreen: React.FC<LogoScreenProps> = ({ onComplete }) => {
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const holdMs = prefersReduced ? 650 : 1450;
    const fadeMs = prefersReduced ? 150 : 320;

    const fadeTimer = window.setTimeout(() => {
      setFadingOut(true);
    }, holdMs);

    const doneTimer = window.setTimeout(() => {
      onComplete();
    }, holdMs + fadeMs);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onComplete]);

  const handleSkip = () => {
    if (fadingOut) return;
    setFadingOut(true);
    window.setTimeout(onComplete, 200);
  };

  return (
    <div
      role="presentation"
      onClick={handleSkip}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center px-6 select-none cursor-pointer bg-[var(--md-surface)] glass-lock-backdrop text-[var(--md-on-surface)] transition-opacity duration-300 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Subtle Ambient Radial Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-60 dark:opacity-45"
        style={{
          background:
            'radial-gradient(circle at 50% 44%, rgba(217, 0, 38, 0.16) 0%, rgba(217, 0, 38, 0.04) 36%, transparent 68%)',
        }}
      />

      <div className="relative z-10 flex flex-col items-center text-center">
        {/* Expressive GeoTv Ultra Geometric Brand Mark */}
        <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-[32px] bg-[var(--md-primary)] flex items-center justify-center shadow-[0_20px_52px_rgba(217,0,38,0.36)]">
          <svg
            viewBox="0 0 64 64"
            className="w-14 h-14 sm:w-16 sm:h-16"
            aria-hidden="true"
          >
            {/* Broadcast Signal Arcs */}
            <path
              d="M15 21C11.5 26 11.5 38 15 43"
              fill="none"
              stroke="rgba(255,255,255,0.55)"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <path
              d="M49 21C52.5 26 52.5 38 49 43"
              fill="none"
              stroke="rgba(255,255,255,0.55)"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            {/* Play Prism */}
            <path
              d="M25 19.5L45.5 32L25 44.5V19.5Z"
              fill="#FFFFFF"
            />
          </svg>
        </div>

        {/* Brand Wordmark */}
        <h1 className="mt-6 font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[var(--md-on-surface)]">
          GeoTv <span className="text-[var(--md-primary)]">Ultra</span>
        </h1>

        <p className="mt-2 text-xs sm:text-sm font-medium text-[var(--md-on-surface-variant)]">
          Live Indian TV · Music · 144p Data Saver
        </p>

        {/* Minimal Loading Hairline */}
        <div className="mt-8 w-36 h-1 rounded-full bg-[var(--md-surface-container-highest)] overflow-hidden">
          <div
            className="h-full rounded-full bg-[var(--md-primary)] transition-transform duration-[1350ms] ease-out origin-left"
            style={{
              transform: fadingOut ? 'scaleX(1)' : 'scaleX(0.92)',
            }}
          />
        </div>
      </div>

      <span className="absolute bottom-8 text-[11px] font-medium text-[var(--md-on-surface-variant)]/75">
        Tap anywhere to continue
      </span>
    </div>
  );
};
