import { CampusApiError } from './http.ts';

export type Availability = 'checking' | 'preparing' | 'slowChecking' | 'slow' | 'available' | 'recovered' |
  'offline' | 'network' | 'server' | 'database' | 'configuration';
type Health = { estado: string; base_de_datos?: string };

function delay(ms: number, signal: AbortSignal) {
  return new Promise<void>(resolve => {
    const done = () => { clearTimeout(timer); signal.removeEventListener('abort', done); resolve(); };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
    if (signal.aborted) done();
  });
}

export function createAvailability({ render, probe, publish, offline = () => false, wait = delay, slowAfter = 3500 }: {
  render: boolean; probe: (signal: AbortSignal, timeout: number) => Promise<Health>;
  publish: (state: Availability) => void; offline?: () => boolean; wait?: typeof delay; slowAfter?: number;
}) {
  const deadlines = render ? [55000, 12000, 12000] : [4500, 4500, 4500];
  const backoff = render ? [2000, 5000] : [1000, 2500];
  let pending: { controller: AbortController; task: Promise<boolean> } | undefined;
  let readyAt = -Infinity;
  let interrupted = false;

  function check(force = false): Promise<boolean> {
    if (pending) return pending.task;
    if (!force && Date.now() - readyAt < 60000) return Promise.resolve(true);
    const controller = new AbortController();
    const { signal } = controller;
    publish('checking');
    const slow = setTimeout(() => { if (!signal.aborted) publish(render ? 'preparing' : 'slowChecking'); }, slowAfter);
    const task = Promise.resolve().then(async () => {
      let last: Availability = 'server';
      try {
        for (const [index, timeout] of deadlines.entries()) {
          if (signal.aborted) return false;
          if (offline()) { last = 'offline'; break; }
          try {
            const response = await probe(signal, timeout);
            if (signal.aborted) return false;
            if (response.estado !== 'ok' || response.base_de_datos !== 'disponible') {
              throw new CampusApiError('Respuesta de salud incompleta.', 503);
            }
            readyAt = Date.now();
            publish(interrupted ? 'recovered' : 'available');
            interrupted = false;
            return true;
          } catch (error) {
            if (signal.aborted) return false;
            const failure = error instanceof CampusApiError ? error : undefined;
            last = failure?.kind === 'database' ? 'database' : failure?.kind === 'configuration' ? 'configuration' :
              offline() ? 'offline' : failure?.kind === 'timeout' ? 'slow' : failure?.status ? 'server' : 'network';
            if (last === 'database') { clearTimeout(slow); break; }
            if (last === 'configuration' || last === 'offline' ||
              (failure?.status !== undefined && failure.status < 500 && failure.status !== 429)) break;
            if (index < backoff.length) await wait(backoff[index], signal);
          }
        }
        if (!signal.aborted) {
          readyAt = -Infinity;
          interrupted = true;
          publish(last);
        }
        return false;
      } finally {
        clearTimeout(slow);
        if (pending?.controller === controller) pending = undefined;
      }
    });
    pending = { controller, task };
    return task;
  }

  return { check, cancel: () => { const previous = pending; pending = undefined; previous?.controller.abort(); } };
}
