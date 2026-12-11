import type { Credentials } from './authService.ts';

type Stored = { mode: 'authenticated'; token: string } | { mode: 'guest' | 'signedOut' };
export type SessionState = { phase: 'initializing' | 'signedOut' | 'guest' | 'closing' | 'expired'; notice?: string; deferred?: true }
  | { phase: 'authenticated'; credentials: Credentials };
type Services = {
  read: () => Promise<string | null>;
  write: (value: string) => Promise<void>;
  erase: () => Promise<void>;
  renew: (token: string) => Promise<Credentials>;
  available?: () => Promise<boolean>;
  revoke: (token: string) => Promise<void>;
  publish: (state: SessionState) => void;
};

function decode(value: string | null): Stored {
  if (!value) return { mode: 'signedOut' };
  if (/^[A-Za-z0-9_-]{43}$/.test(value)) return { mode: 'authenticated', token: value };
  try {
    const stored: unknown = JSON.parse(value);
    if (stored && typeof stored === 'object' && 'mode' in stored) {
      if (stored.mode === 'guest') return { mode: 'guest' };
      if (stored.mode === 'authenticated' && 'token' in stored && typeof stored.token === 'string' &&
        /^[A-Za-z0-9_-]{43}$/.test(stored.token)) return { mode: 'authenticated', token: stored.token };
    }
  } catch { /* Registro ilegible. */ }
  return { mode: 'signedOut' };
}

export function createAuthSession(services: Services) {
  let generation = 0;
  let active: string | undefined;
  let restoring: string | undefined;
  let transition: Promise<boolean> | undefined;
  let restoration: { generation: number; task: Promise<void> } | undefined;
  let queue = Promise.resolve();
  function persist(value: Stored, operation: number) {
    const pending = queue.then(async () => {
      if (operation !== generation) return false;
      try {
        await services.write(JSON.stringify(value));
      } catch (error) {
        if (value.mode === 'authenticated') throw error;
        await services.erase();
      }
      return operation === generation;
    });
    queue = pending.then(() => undefined, () => undefined);
    return pending;
  }
  function revoke(token: string | undefined) {
    if (token && token !== active) void services.revoke(token).catch(() => undefined);
  }
  async function accept(value: Credentials, operation: number) {
    if (operation !== generation) { revoke(value.token); return false; }
    try {
      if (!await persist({ mode: 'authenticated', token: value.token }, operation)) {
        revoke(value.token);
        return false;
      }
    } catch (error) {
      revoke(value.token);
      throw error;
    }
    active = value.token;
    restoring = undefined;
    services.publish({ phase: 'authenticated', credentials: value });
    return true;
  }
  async function restoreStored(operation: number) {
    try {
      await queue;
      const stored = decode(await services.read());
      if (operation !== generation) {
        if (stored.mode === 'authenticated') revoke(stored.token);
        return;
      }
      if (stored.mode !== 'authenticated') { services.publish({ phase: stored.mode }); return; }
      restoring = stored.token;
      if (services.available) {
        const available = await services.available();
        if (operation !== generation) return;
        if (!available) {
          services.publish({ phase: 'signedOut', deferred: true, notice: 'Tu sesión sigue guardada. La comprobaremos al recuperar la conexión.' });
          return;
        }
      }
      await accept(await services.renew(stored.token), operation);
    } catch (error) {
      if (operation !== generation) return;
      if ((error as { status?: number } | null)?.status === 401) {
        await exit('expired').catch(() => undefined);
      } else {
        services.publish({ phase: 'signedOut', notice: 'No se pudo comprobar la sesión. Puedes reintentar o ingresar como visitante.' });
      }
    }
  }
  function restore() {
    if (restoration?.generation === generation) return restoration.task;
    const operation = ++generation;
    const task = restoreStored(operation).finally(() => {
      if (restoration?.generation === operation) restoration = undefined;
    });
    restoration = { generation: operation, task };
    return task;
  }
  function exit(phase: 'guest' | 'signedOut' | 'expired') {
    if (transition) return transition;
    const operation = ++generation;
    const previous = active ?? restoring;
    active = undefined;
    restoring = undefined;
    services.publish({ phase: 'closing' });
    transition = persist({ mode: phase === 'guest' ? 'guest' : 'signedOut' }, operation).then(committed => {
      if (committed) {
        services.publish(phase === 'expired' ? { phase, notice: 'Tu sesión venció. Inicia sesión nuevamente.' } : { phase });
        revoke(previous);
      }
      return committed;
    }).catch(error => {
      revoke(previous);
      if (operation === generation) services.publish({ phase: 'signedOut', notice: 'No se pudo limpiar el acceso local. Vuelve a intentarlo.' });
      throw error;
    }).finally(() => { transition = undefined; });
    return transition;
  }
  async function login(request: () => Promise<Credentials>) {
    if (transition) return false;
    const operation = ++generation;
    const previous = active ?? restoring;
    active = undefined;
    restoring = undefined;
    services.publish({ phase: 'signedOut' });
    try {
      if (previous) {
        if (!await persist({ mode: 'signedOut' }, operation)) return false;
        revoke(previous);
      }
      return await accept(await request(), operation);
    } catch (error) {
      if (operation !== generation) return false;
      throw error;
    }
  }
  async function replace(request: () => Promise<Credentials>) {
    const operation = generation;
    return accept(await request(), operation);
  }
  return { restore, login, exit, replace, current: () => active,
    expire: (token: string) => { if (active === token) void exit('expired').catch(() => undefined); },
    invalidate: () => { ++generation; active = undefined; restoring = undefined; } };
}
