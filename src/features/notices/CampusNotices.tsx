import { useFocusEffect } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import { useCampusResource } from '../../shared/hooks/useCampusResource';
import { noticeApi } from './noticeService';
import { onNoticeChange } from './noticeEvents';
import type { NoticeMap } from './mapNotices';
import { createNoticeRefresh } from './noticeRefresh';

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
    const poll = createNoticeRefresh({
      foreground: AppState.currentState !== 'background',
      load: noticeApi.mapNotices,
      onRequest: () => setRevision(value => value + 1),
      setResult: value => { setResult(value); setFailed(!value); },
    });
    run.current = poll.refresh;
    const unsubscribe = onNoticeChange(() => poll.refresh(true));
    const subscription = AppState.addEventListener('change', state => poll.foreground(state === 'active'));
    poll.refresh(true);
    return () => {
      poll.dispose();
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
