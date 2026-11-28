import React, { useEffect, useState } from 'react';
import type { Channel } from '../types/tv';

interface ChannelLogoTileProps {
  channel: Channel;
  isActive?: boolean;
  onClick?: () => void;
  size?: 'sm' | 'md' | 'lg';
  showName?: boolean;
  /** When true, fills parent grid cell width cleanly with a locked 1:1 aspect ratio */
  fluid?: boolean;
  /** Hint eager loading for above-the-fold priority tiles */
  priority?: boolean;
}

export const ChannelLogoTile: React.FC<ChannelLogoTileProps> = React.memo(
  ({
    channel,
    isActive = false,
    onClick,
    size = 'md',
    showName = true,
    fluid = false,
    priority = false,
  }) => {
    const [imgFailed, setImgFailed] = useState(false);
    const [imgLoaded, setImgLoaded] = useState(false);

    useEffect(() => {
      setImgFailed(false);
      setImgLoaded(false);
    }, [channel.logoUrl]);

    const intrinsicPx = size === 'sm' ? 56 : size === 'lg' ? 128 : 96;

    const sizeClasses = fluid
      ? 'w-full aspect-square rounded-[20px] sm:rounded-[22px]'
      : size === 'sm'
        ? 'w-14 h-14 aspect-square rounded-[16px]'
        : size === 'lg'
          ? 'w-28 h-28 sm:w-32 sm:h-32 aspect-square rounded-[26px]'
          : 'w-24 h-24 sm:w-28 sm:h-28 aspect-square rounded-[22px]';

    const textClasses =
      size === 'sm'
        ? 'text-[11px] leading-none'
        : size === 'lg'
          ? 'text-base sm:text-lg leading-tight'
          : 'text-xs sm:text-sm leading-tight';

    const subClasses =
      size === 'sm' ? 'text-[8px] mt-0.5' : 'text-[10px] mt-0.5 tracking-wider';

    const showRealLogo = Boolean(channel.logoUrl) && !imgFailed;

    const innerContent = (
      <>
        <div
          className={`relative ${sizeClasses} overflow-hidden bg-[var(--md-surface-container-highest)] flex flex-col items-center justify-center transition-transform duration-150 will-change-transform [contain:layout_paint] group-hover:scale-[1.03] group-active:scale-[0.97] ${
            isActive
              ? 'ring-2 ring-[var(--md-primary)]'
              : 'border border-[var(--md-outline-variant)]'
          }`}
        >
          {/* Subtle channel-tinted ambient backdrop (always present, prevents blank flash) */}
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-24 dark:opacity-28 group-hover:opacity-38 transition-opacity duration-150"
            style={{
              background: `radial-gradient(circle at 30% 20%, ${channel.accentFrom}, transparent 72%), linear-gradient(155deg, ${channel.accentFrom}28 0%, ${channel.accentTo}18 100%)`,
            }}
          />

          {/* Zero-CLS Monogram Placeholder (shown immediately while logo decodes or on fallback) */}
          {(!showRealLogo || !imgLoaded) && (
            <div
              aria-hidden={showRealLogo ? 'true' : undefined}
              className="relative z-10 flex flex-col items-center justify-center px-2 text-center"
            >
              <span
                className={`font-display font-extrabold tracking-tight text-[var(--md-on-surface)] ${textClasses}`}
              >
                {channel.logoText}
              </span>
              {channel.logoSub && (
                <span
                  className={`font-bold uppercase text-white px-1.5 py-0.5 rounded bg-black/55 ${subClasses}`}
                >
                  {channel.logoSub}
                </span>
              )}
            </div>
          )}

          {/* Official Channel Logo with Fixed Aspect Box & Smooth Opacity Reveal */}
          {showRealLogo && (
            <div className="absolute inset-0 z-10 p-2 sm:p-2.5 flex items-center justify-center">
              <img
                src={channel.logoUrl}
                alt={`${channel.name} logo`}
                width={intrinsicPx}
                height={intrinsicPx}
                loading={priority ? 'eager' : 'lazy'}
                decoding="async"
                referrerPolicy="no-referrer"
                onLoad={() => setImgLoaded(true)}
                onError={() => setImgFailed(true)}
                className={`max-w-full max-h-full object-contain drop-shadow-[0_2px_5px_rgba(0,0,0,0.3)] transition-opacity duration-200 ${
                  imgLoaded ? 'opacity-100' : 'opacity-0'
                }`}
              />
            </div>
          )}

          {isActive && (
            <span
              aria-hidden="true"
              className="absolute bottom-0 inset-x-3 h-1 rounded-full bg-[var(--md-primary)] z-20"
            />
          )}
        </div>

        {showName && (
          <span
            className={`mt-1.5 text-center text-xs font-semibold text-[var(--md-on-surface)] truncate leading-tight ${
              fluid ? 'w-full px-0.5' : 'w-24 sm:w-28'
            }`}
          >
            {channel.name}
          </span>
        )}
      </>
    );

    const wrapperClass = fluid
      ? 'group flex flex-col items-center w-full min-w-0'
      : 'group flex flex-col items-center shrink-0';

    if (!onClick) {
      return <div className={`${wrapperClass} rounded-[22px]`}>{innerContent}</div>;
    }

    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={`Watch ${channel.name}`}
        className={`${wrapperClass} focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--md-primary)] rounded-[22px] m3-pressable`}
      >
        {innerContent}
      </button>
    );
  }
);

ChannelLogoTile.displayName = 'ChannelLogoTile';
