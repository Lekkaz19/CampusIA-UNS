import { useEffect, useState } from 'react';
import { CampusApiError } from '../services/campus';

type State<T> =
  | { status: 'idle' | 'loading' }
  | { status: 'success'; data: T }
  | { status: 'error'; error: CampusApiError };

export function useCampusResource<K, T>(
  key: K | undefined,
  load: (key: K, signal: AbortSignal) => Promise<T>,
  delay = 0,
  retainOnRetry = false,
  enabled = true,
): State<T> & { retry: () => void; refreshing?: boolean } {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: K; attempt: number; state: State<T> }>();

  useEffect(() => {
    if (key === undefined || !enabled) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      load(key, controller.signal).then(data => {
        if (!controller.signal.aborted) setResult({ key, attempt, state: { status: 'success', data } });
      }, error => {
        if (!controller.signal.aborted) {
          setResult({ key, attempt, state: { status: 'error', error } });
        }
      });
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, load, delay, attempt, enabled]);

  let state: State<T> = { status: key === undefined ? 'idle' : 'loading' };
  if (result && Object.is(result.key, key) && (result.attempt === attempt || (retainOnRetry && result.state.status === 'success'))) state = result.state;
  const refreshing = enabled && state.status === 'success' && result?.attempt !== attempt;
  return { ...state, refreshing, retry: () => setAttempt(value => value + 1) };
}

export type ResourceState<T> = ReturnType<typeof useCampusResource<unknown, T>>;
