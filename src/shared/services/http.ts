import { cachedRequest } from './requestCache.ts';

export class CampusApiError extends Error {
  readonly status?: number;
  readonly kind?: 'database' | 'timeout' | 'network' | 'configuration';

  constructor(message: string, status?: number, kind?: CampusApiError['kind']) {
    super(message);
    this.status = status;
    this.kind = kind;
    this.name = 'CampusApiError';
  }
}

export function apiBase(): string | undefined {
  return process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
}

export async function request<T>(pathname: string, signal: AbortSignal, ttl = 0, body?: unknown,
  method?: string, token?: string, timeoutMs?: number): Promise<T> {
  const base = apiBase();
  if (!base || !/^https?:\/\/[a-z0-9.-]+(?::\d{1,5})?(?:\/[a-z0-9_./-]*)?$/i.test(base)) {
    throw new CampusApiError('Configura EXPO_PUBLIC_API_URL con la IP de tu computadora o la URL HTTPS de la API.', undefined, 'configuration');
  }
  if (typeof __DEV__ !== 'undefined' && !__DEV__ && !base.startsWith('https://')) {
    throw new CampusApiError('Esta versión de CampusIA requiere una dirección HTTPS.', undefined, 'configuration');
  }

  const revision = process.env.EXPO_PUBLIC_CARTOGRAPHY_NETWORK ?? '';
  return cachedRequest(base + revision + pathname, signal, token ? 0 : ttl,
    requestSignal => fetchJson<T>(base + '/api/v1' + pathname, requestSignal, body, method, token, timeoutMs));
}

export async function fetchJson<T>(url: string, signal: AbortSignal, body?: unknown, method?: string,
  token?: string, timeoutMs?: number): Promise<T> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal.addEventListener('abort', cancel, { once: true });
  if (signal.aborted) cancel();
  const hosted = url.startsWith('https://');
  const expected = process.env.EXPO_PUBLIC_CARTOGRAPHY_NETWORK ?? '';
  const timeout = setTimeout(cancel, timeoutMs ?? (hosted ? 65000 : 12000));
  try {
    const response = await fetch(url, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(expected && url.includes('/api/v1/') ? { 'X-CampusIA-Cartography': expected } : {}),
        ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const actual = response.headers.get('X-CampusIA-Cartography') ?? '';
    if (response.ok && url.includes('/api/v1/') && actual !== expected) {
      throw new CampusApiError('La red del servidor no coincide con la cartografía de esta aplicación.', 409, 'configuration');
    }
    if (!response.ok) {
      const body = await response.json().catch(() => undefined);
      if (response.status === 503 && body?.detail === 'Base de datos no disponible') {
        throw new CampusApiError(body.detail, response.status, 'database');
      }
      const detail = response.status < 500 && typeof body?.detail === 'string' ? body.detail : undefined;
      const temporary = hosted && [502, 503, 504].includes(response.status);
      throw new CampusApiError(detail ?? (temporary ? 'El servidor no está disponible temporalmente. Reintenta en unos segundos.'
        : 'La API no pudo completar la consulta.'), response.status);
    }
    if (hosted && response.status !== 204 && !response.headers.get('content-type')?.includes('application/json')) {
      throw new CampusApiError('El servidor aún no entregó datos. Espera unos segundos y reintenta.', 503);
    }
    return response.status === 204 ? undefined as T : await response.json() as T;
  } catch (error) {
    if (error instanceof CampusApiError) throw error;
    throw new CampusApiError(controller.signal.aborted
      ? hosted ? 'El servidor está tardando en responder. Intenta nuevamente.' : 'La consulta superó el tiempo de espera. Intenta nuevamente.'
      : 'No se pudo conectar con FastAPI. Comprueba la red y la dirección configurada.',
      undefined, controller.signal.aborted ? 'timeout' : 'network');
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
  }
}
