import React, { useCallback, useEffect, useState } from 'react';

type ScreenOrientationLike = {
  lock?: (orientation: 'landscape' | 'landscape-primary' | 'any') => Promise<void>;
  unlock?: () => void;
};

export interface OrientationLockState {
  isFullscreen: boolean;
  isCssLandscape: boolean;
  isPortraitMobile: boolean;
  portraitDismissed: boolean;
  dismissPortrait: () => void;
  toggleLandscapeFullscreen: () => Promise<void>;
}

function checkIsPortraitMobile(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerHeight > window.innerWidth && window.innerWidth <= 900;
}

export function useOrientationLock(): OrientationLockState {
  const [isNativeFullscreen, setIsNativeFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );
  const [isCssLandscape, setIsCssLandscape] = useState<boolean>(false);
  const [isPortraitMobile, setIsPortraitMobile] = useState<boolean>(checkIsPortraitMobile);
  const [portraitDismissed, setPortraitDismissed] = useState<boolean>(false);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.cssLandscape = isCssLandscape ? 'true' : 'false';
    }
    // Notify layout/canvas observers cleanly when toggling CSS landscape
    window.dispatchEvent(new Event('resize'));
  }, [isCssLandscape]);

  useEffect(() => {
    const handleResize = () => {
      const portrait = checkIsPortraitMobile();
      setIsPortraitMobile(portrait);
      // Reset dismiss & CSS-rotated fallback if device physically rotates to landscape
      if (!portrait) {
        setPortraitDismissed(false);
        setIsCssLandscape(false);
      }
    };

    const handleFullscreenChange = () => {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    document.addEventListener('fullscreenchange', handleFullscreenChange);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  const dismissPortrait = useCallback(() => {
    setPortraitDismissed(true);
  }, []);

  const toggleLandscapeFullscreen = useCallback(async () => {
    // Exit CSS Force-Landscape mode if active (iPhone/iOS fallback)
    if (isCssLandscape) {
      setIsCssLandscape(false);
      return;
    }

    const orientation =
      typeof screen !== 'undefined'
        ? (screen.orientation as unknown as ScreenOrientationLike | undefined)
        : undefined;

    let lockedNatively = false;

    try {
      if (document.fullscreenElement) {
        try {
          orientation?.unlock?.();
        } catch {
          // Ignore unsupported orientation unlock
        }
        await document.exitFullscreen();
        setIsNativeFullscreen(false);
        return;
      }

      const root = document.documentElement;
      if (typeof root.requestFullscreen === 'function') {
        try {
          await root.requestFullscreen();
          setIsNativeFullscreen(true);
        } catch {
          // iPhone Safari/iOS WebKit blocks requestFullscreen
        }
      }

      if (orientation && typeof orientation.lock === 'function') {
        try {
          await orientation.lock('landscape');
          lockedNatively = true;
        } catch {
          // iPhone Safari & some mobile browsers block screen.orientation.lock
          lockedNatively = false;
        }
      }
    } catch {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
    }

    // If native landscape lock failed/unsupported while in portrait mobile (e.g. iPhone),
    // immediately activate CSS 90deg Force-Landscape so the button ALWAYS rotates the game!
    if (!lockedNatively && checkIsPortraitMobile()) {
      setIsCssLandscape(true);
      setPortraitDismissed(true);
    }
  }, [isCssLandscape]);

  return {
    isFullscreen: isNativeFullscreen || isCssLandscape,
    isCssLandscape,
    isPortraitMobile,
    portraitDismissed,
    dismissPortrait,
    toggleLandscapeFullscreen,
  };
}

interface OrientationOverlayProps {
  visible: boolean;
  onLockLandscape: () => void;
  onContinuePortrait: () => void;
}

export const OrientationOverlay: React.FC<OrientationOverlayProps> = ({
  visible,
  onLockLandscape,
  onContinuePortrait,
}) => {
  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Rotate Device to Landscape"
      data-testid="orientation-overlay"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#07080C]/92 p-5 backdrop-blur-sm"
    >
      <div className="w-full max-w-sm border border-[#2C3140] bg-[#10121A] p-6 text-center shadow-2xl">
        {/* Clean rotating phone illustration */}
        <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center border border-[#2C3140] bg-[#161924]">
          <svg
            viewBox="0 0 64 64"
            className="h-12 w-12 text-[#F8FAFC]"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {/* Landscape target outline */}
            <rect x="10" y="24" width="44" height="26" rx="4" stroke="#38BDF8" strokeDasharray="3 3" />
            {/* Portrait phone tilting right */}
            <g transform="rotate(-14 32 32)">
              <rect x="21" y="10" width="22" height="38" rx="3.5" fill="#10121A" stroke="#F8FAFC" />
              <line x1="29" y1="43" x2="35" y2="43" stroke="#94A3B8" />
            </g>
            {/* Rotation arrow */}
            <path d="M47 12a12 12 0 0 1 7 10" stroke="#EF4444" strokeWidth="2.6" />
            <polyline points="51 19 54 22 57 18" stroke="#EF4444" strokeWidth="2.6" />
          </svg>
        </div>

        <h2 className="font-display italic text-3xl font-extrabold tracking-wider text-white uppercase">
          Rotate to Landscape
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#CBD5E1]">
          Widescreen landscape gives full arena framing and ergonomic dual-thumb combat controls.
        </p>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            data-testid="lock-landscape-btn"
            onClick={onLockLandscape}
            className="w-full bg-[#DC2626] hover:bg-[#EF4444] text-white font-display font-bold text-lg tracking-wider uppercase py-3 px-4 blade-clip-left transition-colors cursor-pointer whitespace-nowrap"
          >
            Fullscreen &amp; Lock Landscape
          </button>
          <button
            type="button"
            data-testid="dismiss-portrait"
            onClick={onContinuePortrait}
            className="w-full border border-[#2E3445] bg-[#181B26] hover:bg-[#222736] text-[#CBD5E1] hover:text-white font-semibold text-sm py-2.5 px-4 transition-colors cursor-pointer whitespace-nowrap"
          >
            Continue in Portrait
          </button>
        </div>
      </div>
    </div>
  );
};
