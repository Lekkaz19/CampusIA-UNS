import { useFocusEffect } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import { useCampusResource } from '../../shared/hooks/useCampusResource';
import { accountApi } from '../../shared/services/account';
import { onNoticeChange } from './noticeEvents';
import { noticeRefreshDelay, type NoticeMap } from './mapNotices';

const NO_NOTICES: NoticeMap['ubicaciones'] = {};
const NoticeContext = createContext({
  refresh: () => {}, locations: NO_NOTICES, revision: 0, failed: false, loaded: false,
});

export function CampusNotices({ children }: PropsWithChildren) {
  const [result, setResult] = useState<NoticeMap>();
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const run = useRef<(force?: boolean) => void>(() => {});

  useEffect(() => {
    let flight: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let active = AppState.currentState !== 'background';
    let queued = false;
    let lastFetch = 0;
    let mounted = true;

    function refresh(force = false) {
      if (!mounted || !active) return;
      if (flight) { queued ||= force; return; }
      if (!force && Date.now() - lastFetch < 2000) return;
      clearTimeout(timer);
      const controller = new AbortController();
      flight = controller;
      lastFetch = Date.now();
      setRevision(value => value + 1);
      let delay = 15_000;
      void accountApi.mapNotices(controller.signal).then(value => {
        if (!mounted || controller.signal.aborted) return;
        setResult(value);
        setFailed(false);
        delay = noticeRefreshDelay(value);
      }).catch(() => {
        if (!mounted || controller.signal.aborted) return;
        setFailed(true);
        setResult(undefined);
      }).finally(() => {
        if (!mounted) return;
        flight = undefined;
        if (!active) return;
        if (queued) { queued = false; refresh(true); }
        else timer = setTimeout(() => refresh(true), delay);
      });
    }

    run.current = refresh;
    const unsubscribe = onNoticeChange(() => refresh(true));
    const subscription = AppState.addEventListener('change', state => {
      const foreground = state === 'active';
      if (foreground && !active) { active = true; refresh(true); }
      else if (!foreground) { active = false; clearTimeout(timer); }
    });
    refresh(true);
    return () => {
      mounted = false;
      clearTimeout(timer);
      flight?.abort();
      unsubscribe();
      subscription.remove();
    };
  }, []);

  const refresh = useCallback(() => run.current(), []);
  return <NoticeContext.Provider value={{ refresh, locations: result?.ubicaciones ?? NO_NOTICES, revision, failed, loaded: !!result }}>
    {children}
  </NoticeContext.Provider>;
}

export function useCampusNotices() {
  const state = useContext(NoticeContext);
  useFocusEffect(useCallback(() => { state.refresh(); }, [state.refresh]));
  return state;
}

export function useNoticeResource<K, T>(key: K | undefined, load: (key: K, signal: AbortSignal) => Promise<T>, enabled = true) {
  const { revision } = useCampusNotices();
  const resource = useCampusResource(key, load, 0, true, enabled);
  const previousRevision = useRef(revision);
  const retry = useRef(resource.retry);
  retry.current = resource.retry;
  useEffect(() => {
    if (enabled && previousRevision.current !== revision && key !== undefined) retry.current();
    previousRevision.current = revision;
  }, [revision, key, enabled]);
  return resource;
}
