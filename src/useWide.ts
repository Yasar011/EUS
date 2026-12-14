import { useEffect, useState } from 'react';

/** True when there is room for the preview beside the steps (iPad landscape, laptop). */
const QUERY = '(min-width: 900px) and (orientation: landscape)';
export function useWide() {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(QUERY).matches);
  useEffect(() => {
    const m = window.matchMedia(QUERY);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}
