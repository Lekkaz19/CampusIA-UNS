type Cached = { value: unknown; expires: number };
type InFlight = { promise: Promise<unknown>; controller: AbortController; consumers: number };

const MAX_ENTRIES = 96;
const entries = new Map<string, Cached>();
const inFlight = new Map<string, InFlight>();

export function invalidateCachedRequest(key: string) {
  entries.delete(key);
  inFlight.delete(key);
}

function aborted() {
  const error = new Error('Consulta cancelada');
  error.name = 'AbortError';
  return error;
}

export async function cachedRequest<T>(key: string, signal: AbortSignal, ttl: number,
  load: (signal: AbortSignal) => Promise<T>): Promise<T> {
  if (signal.aborted) throw aborted();
  if (ttl <= 0) return load(signal);
  const cached = entries.get(key);
  if (cached && cached.expires > Date.now()) return cached.value as T;
  entries.delete(key);

  let pending = inFlight.get(key);
  if (!pending || pending.controller.signal.aborted) {
    const controller = new AbortController();
    const promise: Promise<T> = load(controller.signal).then(value => {
      if (!controller.signal.aborted && inFlight.get(key)?.controller === controller) {
        entries.set(key, { value, expires: Date.now() + ttl });
        if (entries.size > MAX_ENTRIES) {
          const oldest = entries.keys().next().value;
          if (oldest !== undefined) entries.delete(oldest);
        }
      }
      return value;
    }).finally(() => {
      if (inFlight.get(key)?.controller === controller) inFlight.delete(key);
    });
    pending = { promise, controller, consumers: 0 };
    inFlight.set(key, pending);
  }

  const request = pending;
  request.consumers++;
  try {
    return await new Promise<T>((resolve, reject) => {
      const cancel = () => reject(aborted());
      signal.addEventListener('abort', cancel, { once: true });
      request.promise.then(value => {
        signal.removeEventListener('abort', cancel);
        resolve(value as T);
      }, error => {
        signal.removeEventListener('abort', cancel);
        reject(error);
      });
      if (signal.aborted) cancel();
    });
  } finally {
    if (--request.consumers === 0) request.controller.abort();
  }
}
