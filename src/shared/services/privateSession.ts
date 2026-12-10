import { CampusApiError, request } from './http.ts';

let privateSession: { token?: string; controller: AbortController; expired: (token: string) => void } | undefined;

export function bindPrivateSession(token: string | undefined, expired: (token: string) => void) {
  privateSession?.controller.abort();
  privateSession = { token, expired, controller: new AbortController() };
}

export async function accountRequest<T>(pathname: string, method = 'GET', body?: unknown, token?: string, signal = new AbortController().signal) {
  const session = privateSession;
  const transport = pathname === '/auth/renovar' || pathname === '/auth/salir';
  if (!session || !token || transport) return request<T>(pathname, signal, 0, body, method, token);
  if (session.token !== token) throw new CampusApiError('La sesión cambió. Vuelve a abrir esta pantalla.', 401);
  const pending = new AbortController();
  const cancel = () => pending.abort();
  signal.addEventListener('abort', cancel, { once: true });
  session.controller.signal.addEventListener('abort', cancel, { once: true });
  if (signal.aborted || session.controller.signal.aborted) cancel();
  try {
    const result = await request<T>(pathname, pending.signal, 0, body, method, token);
    if (pending.signal.aborted || privateSession !== session) throw new CampusApiError('La sesión cambió.', 401);
    return result;
  } catch (error) {
    if (!pending.signal.aborted && privateSession === session && error instanceof CampusApiError && error.status === 401) {
      session.expired(token);
    }
    throw error;
  } finally {
    signal.removeEventListener('abort', cancel);
    session.controller.signal.removeEventListener('abort', cancel);
  }
}
