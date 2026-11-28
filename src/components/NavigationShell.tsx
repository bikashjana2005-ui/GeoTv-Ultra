import {
  Home,
  Search,
  Settings,
  Tv,
  WifiOff,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type { NavTab } from '../types/tv';

interface NavigationShellProps {
  activeTab: NavTab;
  watchlistCount: number;
  onSelectTab: (tab: NavTab) => void;
}

const DOCK_TABS: Array<{
  id: NavTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'livetv', label: 'Live TV', icon: Tv },
  { id: 'search', label: 'Search, Free & Music', icon: Search },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const NavigationShell: React.FC<NavigationShellProps> = ({
  activeTab,
  watchlistCount,
  onSelectTab,
}) => {
  const isOnline = useOnlineStatus();
  const [navSize, setNavSize] = useState<'expanded' | 'compact'>('expanded');

  const lastWindowYRef = useRef(0);
  const scrollTargetYMap = useRef<WeakMap<EventTarget, number>>(new WeakMap());
  const touchStartYRef = useRef<number | null>(null);
  const rafRef = useRef<number>(0);

  // Always expand bottom nav cleanly when switching tabs
  useEffect(() => {
    setNavSize('expanded');
    lastWindowYRef.current = window.scrollY || 0;
  }, [activeTab]);

  // Smart Scroll-Direction Detection:
  // Works on window scroll, nested vertical scrollers (EPG grid), mouse wheel, and touch swipe.
  // Scrolling down shrinks dock into a compact icon capsule; scrolling up, reaching top,
  // or reaching the bottom edge expands it back to full Material 3 Expressive size.
  useEffect(() => {
    const SCROLL_DOWN_THRESHOLD = 10;
    const SCROLL_UP_THRESHOLD = 8;

    const handleScroll = (e: Event) => {
      if (rafRef.current) return;
      const target = e.target;

      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = 0;

        let currentY = 0;
        let prevY = 0;
        let nearBottom = false;

        if (
          target === document ||
          target === window ||
          target === document.documentElement ||
          target === document.body
        ) {
          currentY = window.scrollY || document.documentElement.scrollTop || 0;
          prevY = lastWindowYRef.current;
          const maxScroll =
            document.documentElement.scrollHeight - window.innerHeight;
          nearBottom = maxScroll > 120 && currentY >= maxScroll - 24;
          const delta = currentY - prevY;
          if (Math.abs(delta) < SCROLL_UP_THRESHOLD) {
            if (currentY <= 24 || nearBottom) setNavSize('expanded');
            return;
          }
          lastWindowYRef.current = currentY;
        } else if (target instanceof HTMLElement) {
          // Ignore horizontal-only carousels so swiping horizontally never shrinks the dock
          if (target.scrollHeight <= target.clientHeight + 24) return;
          currentY = target.scrollTop;
          prevY = scrollTargetYMap.current.get(target) ?? currentY;
          const maxScroll = target.scrollHeight - target.clientHeight;
          nearBottom = maxScroll > 120 && currentY >= maxScroll - 24;
          const delta = currentY - prevY;
          if (Math.abs(delta) < SCROLL_UP_THRESHOLD) {
            if (currentY <= 20 || nearBottom) setNavSize('expanded');
            return;
          }
          scrollTargetYMap.current.set(target, currentY);
        } else {
          return;
        }

        const delta = currentY - prevY;
        if (currentY <= 24 || nearBottom) {
          setNavSize('expanded');
        } else if (delta >= SCROLL_DOWN_THRESHOLD && currentY > 40) {
          setNavSize('compact');
        } else if (delta <= -SCROLL_UP_THRESHOLD) {
          setNavSize('expanded');
        }
      });
    };

    const handleWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 12 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        return;
      }
      if (e.deltaY > 18 && (window.scrollY || 0) > 20) {
        setNavSize('compact');
      } else if (e.deltaY < -14) {
        setNavSize('expanded');
      }
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        touchStartYRef.current = e.touches[0].clientY;
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (touchStartYRef.current === null || e.touches.length !== 1) return;
      const dy = touchStartYRef.current - e.touches[0].clientY;
      if (dy > 28) {
        setNavSize('compact');
        touchStartYRef.current = e.touches[0].clientY;
      } else if (dy < -24) {
        setNavSize('expanded');
        touchStartYRef.current = e.touches[0].clientY;
      }
    };

    const handleTouchEnd = () => {
      touchStartYRef.current = null;
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    document.addEventListener('scroll', handleScroll, {
      passive: true,
      capture: true,
    });
    window.addEventListener('wheel', handleWheel, { passive: true });
    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });

    return () => {
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
      window.removeEventListener('scroll', handleScroll);
      document.removeEventListener('scroll', handleScroll, { capture: true });
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
    };
  }, []);

  const isCompactNav = navSize === 'compact';

  // Only Home renders the top brand bar; Live TV, Search/Free/Music, and Settings sit flush at the top
  const showTopHeader = activeTab === 'home';

  return (
    <>
      {showTopHeader && (
        <header className="fixed top-0 inset-x-0 z-40 h-14 sm:h-16 pointer-events-none">
          <div className="w-full h-full px-4 sm:px-8 flex items-center justify-between gap-4 bg-[var(--md-surface)]/92 glass-toolbar backdrop-blur-xl border-b border-[var(--md-outline-variant)] transition-colors">
            {/* Left: GeoTv Ultra Expressive Brand Mark */}
            <button
              type="button"
              onClick={() => onSelectTab('home')}
              className="pointer-events-auto inline-flex items-center gap-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--md-primary)] rounded-full pr-2 whitespace-nowrap shrink-0 m3-pressable"
            >
              <span className="w-9 h-9 rounded-[14px] bg-[var(--md-primary)] flex items-center justify-center shadow-[0_6px_18px_rgba(217,0,38,0.34)] shrink-0">
                <svg
                  viewBox="0 0 24 24"
                  className="w-4 h-4 fill-white translate-x-[1px]"
                  aria-hidden="true"
                >
                  <path d="M6 4.5L19 12L6 19.5V4.5Z" />
                </svg>
              </span>
              <span className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-[var(--md-on-surface)]">
                GeoTv <span className="text-[var(--md-primary)]">Ultra</span>
              </span>
            </button>

            {/* Right: Single Primary Action */}
            <button
              type="button"
              onClick={() => onSelectTab('livetv')}
              className="pointer-events-auto h-10 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 m3-pressable bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]"
            >
              <Tv className="w-3.5 h-3.5" />
              <span>Live Guide</span>
            </button>
          </div>
        </header>
      )}

      {/* Offline Banner */}
      {!isOnline && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-40 liquid-glass px-4 py-1.5 rounded-full inline-flex items-center gap-2 text-xs font-semibold text-amber-600 dark:text-amber-300 whitespace-nowrap ${
            showTopHeader ? 'top-16' : 'top-2.5'
          }`}
        >
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>Offline Mode · Cached EPG &amp; 144p Engine</span>
        </div>
      )}

      {/* Wide & Slim Scroll-Direction-Aware Floating Icon Navigation Bar */}
      <nav
        aria-label="Primary navigation"
        className={`fixed left-1/2 -translate-x-1/2 z-40 pb-safe pointer-events-none transition-all duration-200 ease-[cubic-bezier(0.2,0,0,1)] ${
          isCompactNav
            ? 'bottom-1.5 w-[calc(100%-64px)] max-w-[310px]'
            : 'bottom-2 w-[calc(100%-36px)] max-w-[380px]'
        }`}
      >
        <div
          className={`pointer-events-auto m3-nav-bar flex items-center justify-center rounded-full transition-all duration-200 ease-[cubic-bezier(0.2,0,0,1)] ${
            isCompactNav
              ? 'px-3 py-0.5 gap-2.5 sm:gap-3.5 scale-[0.98]'
              : 'px-4 py-0.5 gap-3 sm:gap-5 scale-100'
          }`}
        >
          {DOCK_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setNavSize('expanded');
                  onSelectTab(tab.id);
                }}
                aria-label={tab.label}
                title={tab.label}
                aria-current={active ? 'page' : undefined}
                className={`group rounded-full flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--md-primary)] m3-pressable transition-all duration-200 ${
                  isCompactNav ? 'w-12 min-h-[30px]' : 'w-14 sm:w-16 min-h-[34px]'
                }`}
              >
                {/* Slim Active Tonal Pill Indicator */}
                <span
                  className={`m3-nav-indicator relative rounded-full flex items-center justify-center transition-all duration-200 ${
                    isCompactNav ? 'w-11 h-6' : 'w-12 sm:w-14 h-7'
                  } ${
                    active
                      ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] glass-active-lens scale-100'
                      : 'bg-transparent text-[var(--md-on-surface-variant)] group-hover:bg-[var(--md-surface-container-high)]/60 scale-95'
                  }`}
                >
                  <Icon
                    className={`transition-all duration-200 ${
                      isCompactNav ? 'w-[16px] h-[16px]' : 'w-[18px] h-[18px]'
                    } ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`}
                  />
                  {tab.id === 'settings' && watchlistCount > 0 && (
                    <span
                      className={`absolute -top-0.5 min-w-[13px] h-[13px] px-0.5 rounded-full bg-[var(--md-primary)] text-[8px] font-bold text-white flex items-center justify-center border border-[var(--md-surface)] transition-all ${
                        isCompactNav ? 'right-1' : 'right-1.5'
                      }`}
                    >
                      {watchlistCount > 9 ? '9+' : watchlistCount}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
