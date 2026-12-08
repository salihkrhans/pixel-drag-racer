import { useEffect, useState } from 'react';

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const touchPoints = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
  return coarse || touchPoints || window.innerWidth <= 900;
}

/**
 * Detects touch-capable or mobile/tablet viewports so on-screen edge pedals
 * are rendered only when needed without cluttering desktop Chrome.
 */
export function useIsTouchDevice(): boolean {
  const [isTouch, setIsTouch] = useState<boolean>(() => detectTouchDevice());

  useEffect(() => {
    const mq = window.matchMedia?.('(pointer: coarse)');
    const update = () => setIsTouch(detectTouchDevice());
    update();

    window.addEventListener('resize', update);
    if (mq?.addEventListener) {
      mq.addEventListener('change', update);
    }
    return () => {
      window.removeEventListener('resize', update);
      if (mq?.removeEventListener) {
        mq.removeEventListener('change', update);
      }
    };
  }, []);

  return isTouch;
}
