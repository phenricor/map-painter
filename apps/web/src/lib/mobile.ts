// Phone layout switch: one breakpoint shared by components that render differently on small touch screens.
import { useEffect, useState } from 'react';

export const MOBILE_QUERY = '(max-width: 760px)';

export function isMobileNow(): boolean {
  return typeof matchMedia !== 'undefined' && matchMedia(MOBILE_QUERY).matches;
}

export function useIsMobile(): boolean {
  const [m, setM] = useState(isMobileNow);
  useEffect(() => {
    if (typeof matchMedia === 'undefined') return;
    const mq = matchMedia(MOBILE_QUERY);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    on();
    return () => mq.removeEventListener('change', on);
  }, []);
  return m;
}
