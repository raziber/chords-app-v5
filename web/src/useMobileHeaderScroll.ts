/** Tracks scroll direction for the mobile header without reacting to small movements. */
import { useEffect, useState } from 'react';

const SCROLL_THRESHOLD = 12;
const TOP_THRESHOLD = 80;

export function headerScrollState(position: number, anchor: number, hidden: boolean) {
  if (position <= TOP_THRESHOLD) return { anchor: position, hidden: false };
  if (Math.abs(position - anchor) < SCROLL_THRESHOLD) return { anchor, hidden };
  return { anchor: position, hidden: position > anchor };
}

export function useMobileHeaderScroll(enabled: boolean) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    setHidden(false);
    if (!enabled) return;
    const mobile = window.matchMedia('(max-width: 759px)');
    let state = { anchor: Math.max(0, window.scrollY), hidden: false };
    const reset = () => { state = { anchor: Math.max(0, window.scrollY), hidden: false }; setHidden(false); };
    const onScroll = () => {
      if (!mobile.matches) return;
      const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      state = headerScrollState(Math.min(max, Math.max(0, window.scrollY)), state.anchor, state.hidden);
      setHidden(state.hidden);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    mobile.addEventListener('change', reset);
    return () => { window.removeEventListener('scroll', onScroll); mobile.removeEventListener('change', reset); };
  }, [enabled]);
  return enabled && hidden;
}
