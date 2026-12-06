import { useEffect, useRef } from 'react';

export function useScreenTiming(screen: string, ready: boolean, key: string | null = screen) {
  const measurement = useRef({ key, start: performance.now(), recorded: false });
  useEffect(() => {
    if (!__DEV__ || key === null) return;
    if (measurement.current.key !== key) {
      measurement.current = { key, start: performance.now(), recorded: false };
    }
    if (!ready || measurement.current.recorded) return;
    measurement.current.recorded = true;
    console.info('[CampusIA] ' + screen + ': ' + Math.round(performance.now() - measurement.current.start) + ' ms');
  }, [screen, ready, key]);
}
