import type { GpsMeasurement, GpsRoute, GpsValidation } from '../data/gpsModel';
import type { SearchGroup } from '../data/campusCategories';
import { cachedRequest, invalidateCachedRequest } from './requestCache.ts';

const CATALOG_TTL = 5 * 60 * 1000;

export type Position = [longitude: number, latitude: number];
export type Point = { type: 'Point'; coordinates: Position };
export type LineString = { type: 'LineString'; coordinates: Position[] };
export type Category = { id: number; nombre: string };
export type Location = {
  fid: number;
  nombre: string | null;
  descripcion: string | null;
  referencia: string | null;
  categoria_id: number | null;
  categoria: string | null;
  aliases: string[];
  edificios_ids: number[];
  geometria: Point | null;
  precision_llegada: 'aproximada';
  ruta_disponible: boolean;
};
export type NearbyQuery = {
  gps?: GpsMeasurement; referencia?: number; radio: 50 | 70 | 100 | 200 | 300;
  categoria?: number; servicio?: 'sanitarios' | 'bibliotecas' | 'laboratorios' | 'comedor';
  tipo_aviso?: 'evento' | 'mantenimiento' | 'comunicado' | 'importante'; importancia_alta?: boolean; incluir_pruebas?: boolean;
};
export type NearbyPlace = Location & { distancia_m: number; avisos_vigentes: number };
export type NearbyNotice = { id: string; fid: number; lugar_nombre: string | null; titulo: string; descripcion: string;
  categoria: NonNullable<NearbyQuery['tipo_aviso']>; importancia: number; distancia_m: number; inicio: string; vence: string | null; revision: string; prueba: boolean };
export type NearbyReply<T> = { estado: string; mensaje?: string; origen: 'gps' | 'referencia'; resultados: T[] };
export type Building = { id: number; nombre: string; ubicaciones_fid: number[] };
export type Room = {
  id: number;
  nombre: string;
  tipo: string | null;
  estado: string | null;
  capacidad: number | null;
  piso: number;
  piso_simulado: boolean | null;
};
export type BuildingDetail = { edificio: Building; pisos?: number[]; ambientes: Room[] };
export type EntityType = 'ubicacion' | 'edificio' | 'ambiente';
export type SearchResult = {
  tipo: EntityType;
  id: number;
  nombre: string | null;
  ubicaciones_fid: number[];
  edificio_id: number | null;
  edificio_nombre: string | null;
  categoria: string | null;
  piso: number | null;
  piso_simulado: boolean | null;
  estado: string | null;
};
export type CampusFeature =
  | { type: 'Feature'; id: string; geometry: Point; properties: Omit<Location, 'geometria'> & { tipo_entidad: 'ubicacion' } }
  | { type: 'Feature'; id: string; geometry: LineString; properties: { tipo_entidad: 'camino'; id: number; nombre: string | null; tipo: string | null } };
export type CampusGeoJSON = { type: 'FeatureCollection'; features: CampusFeature[] };
export type WalkingRoute = {
  origen: number;
  destino: number;
  estado: 'ok' | 'mismo_destino' | 'nodo_compartido';
  distancia_m: number;
  tramos: number;
  tramos_detalle: { paso: number; distancia_m: number }[];
  precision_llegada: 'aproximada';
  geometria: LineString | null;
};

export type AssistantContext = {
  origen?: number | null;
  destino?: number | null;
  edificio?: number | null;
  referencia?: number | null;
  cercano?: number | null;
  origen_cercano?: number | null;
  categoria?: number | null;
  radio?: 50 | 100 | 200 | 300 | null;
  herramienta?: 'catalogo' | 'inventario' | 'ruta' | 'proximidad' | 'avisos' | 'conocimiento' | null;
  consulta_pendiente?: string | null;
  parada?: number | null;
  pendiente?: 'origen_ruta' | 'destino_ruta' | 'origen_cercania' | 'edificio_inventario' | 'origen_itinerario' | null;
};
export type AssistantAction = {
  tipo: 'ficha' | 'ruta' | 'elegir' | 'avisos' | 'cercanos' | 'aviso';
  aviso?: string | null;
  etiqueta: string;
  ficha?: string | null;
  origen?: number | null;
  destino?: number | null;
  mensaje?: string | null;
  origen_gps?: boolean;
};
export type AssistantReply = {
  texto: string;
  contexto: AssistantContext;
  acciones: AssistantAction[];
  distancia_m: number | null;
  fuentes?: { ficha: string; titulo: string; tipo: EntityType; revision: string }[];
  prueba?: { caso: number; modo: 'A' | 'hibrido'; servidor_ms: number; hibrido_ms: number;
    interpretacion_externa_ms: number; recuperacion_ms: number; validacion_y_herramientas_ms: number;
    solicitud_ms?: number };
};

export class CampusApiError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
    this.name = 'CampusApiError';
  }
}

export function apiBase(): string | undefined {
  return process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
}

export function invalidateLocationCatalog(fid: number) {
  const base = apiBase();
  if (!base) return;
  invalidateCachedRequest(base + '/ubicaciones');
  invalidateCachedRequest(base + '/ubicaciones/' + fid);
  invalidateCachedRequest(base + '/mapa');
  invalidateCachedRequest(base + '/mapa?caminos=false');
}

async function request<T>(pathname: string, signal: AbortSignal, ttl = 0, body?: unknown,
  method?: string, token?: string): Promise<T> {
  const base = apiBase();
  if (!base || !/^https?:\/\/[a-z0-9.-]+(?::\d{1,5})?(?:\/[a-z0-9_./-]*)?$/i.test(base)) {
    throw new CampusApiError('Configura EXPO_PUBLIC_API_URL con la IP de tu computadora o la URL HTTPS de la API.');
  }
  if (typeof __DEV__ !== 'undefined' && !__DEV__ && !base.startsWith('https://')) {
    throw new CampusApiError('Esta versión de CampusIA requiere una dirección HTTPS.');
  }

  return cachedRequest(base + pathname, signal, token ? 0 : ttl,
    requestSignal => fetchJson<T>(base + '/api/v1' + pathname, requestSignal, body, method, token));
}

const get = request;

export function assistantValidationCase(message: string): { caso: number; local: boolean } | undefined {
  if (typeof __DEV__ === 'undefined' || !__DEV__ || !process.env.EXPO_PUBLIC_MIMI_TEST_URL) return;
  const match = /^prueba mimi ([1-5])( local)?$/i.exec(message);
  return match ? { caso: Number(match[1]), local: Boolean(match[2]) } : undefined;
}

async function requestAssistantValidation(test: { caso: number; local: boolean }, signal: AbortSignal): Promise<AssistantReply> {
  const base = process.env.EXPO_PUBLIC_MIMI_TEST_URL?.trim();
  if (!base || !/^http:\/\/100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}:8091$/.test(base)) {
    throw new CampusApiError('Configura la dirección Tailscale del servicio de prueba de Mimi.');
  }
  const started = performance.now();
  const reply = await fetchJson<AssistantReply>(base + (test.local ? '/caso/hibrido' : '/caso'), signal, { caso: test.caso });
  if (reply.prueba) reply.prueba.solicitud_ms = performance.now() - started;
  return reply;
}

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

async function fetchJson<T>(url: string, signal: AbortSignal, body?: unknown, method?: string,
  token?: string): Promise<T> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal.addEventListener('abort', cancel, { once: true });
  if (signal.aborted) cancel();
  const hosted = url.startsWith('https://');
  const timeout = setTimeout(cancel, hosted ? 65000 : 12000);
  try {
    const response = await fetch(url, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      const body = await response.json().catch(() => undefined);
      if (response.status === 404 && /\/asistente$/.test(url)) {
        throw new CampusApiError('El asistente no está disponible en este servidor. Comprueba que FastAPI esté actualizado y reintenta.', 404);
      }
      const detail = response.status < 500 && typeof body?.detail === 'string' ? body.detail : undefined;
      const temporary = hosted && [502, 503, 504].includes(response.status);
      throw new CampusApiError(detail ?? (temporary ? 'El servidor se está iniciando o está temporalmente ocupado. Reintenta en unos segundos.'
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
      : 'No se pudo conectar con FastAPI. Comprueba la red y la dirección configurada.');
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
  }
}

export const campusApi = {
  nearbyPlaces: (data: NearbyQuery, signal: AbortSignal) =>
    request<NearbyReply<NearbyPlace>>('/ubicaciones/cercanas', signal, 0, data),
  nearbyNotices: (data: NearbyQuery, signal: AbortSignal) =>
    request<NearbyReply<NearbyNotice>>('/avisos/cercanos', signal, 0, data),
  validatePosition: (data: GpsMeasurement, signal: AbortSignal) =>
    request<GpsValidation>('/geolocalizacion/validar', signal, 0, data, 'POST'),
  coordinateRoute: (data: GpsMeasurement, destino: number, signal: AbortSignal) =>
    request<GpsRoute>('/rutas/coordenadas', signal, 0, { ...data, destino }, 'POST'),
  assistant: (mensaje: string, contexto: AssistantContext, signal: AbortSignal, origin?: { gps?: GpsMeasurement; origen_preferido?: number }, token?: string) =>
    accountRequest<AssistantReply>('/asistente', 'POST', { mensaje, contexto, ...origin }, token, signal),
  assistantValidation: requestAssistantValidation,
  health: (signal: AbortSignal) => get<{ estado: 'ok'; base_de_datos: 'disponible' }>('/health', signal),
  locations: (signal: AbortSignal) => get<Location[]>('/ubicaciones', signal, CATALOG_TTL),
  freshLocation: (fid: number, signal: AbortSignal) => get<Location>('/ubicaciones/' + fid, signal),
  location: (fid: number, signal: AbortSignal) => get<Location>('/ubicaciones/' + fid, signal, CATALOG_TTL),
  categories: (signal: AbortSignal) => get<Category[]>('/categorias', signal, CATALOG_TTL),
  buildings: (signal: AbortSignal) => get<Building[]>('/edificios', signal, CATALOG_TTL),
  building: (id: number, signal: AbortSignal) => get<BuildingDetail>('/edificios/' + id + '/ambientes', signal, CATALOG_TTL),
  search: (query: string, type: EntityType | undefined, signal: AbortSignal, group?: SearchGroup, limit = 30) =>
    get<SearchResult[]>('/buscar?q=' + encodeURIComponent(query) + '&limite=' + limit +
      (type ? '&tipo=' + type : '') + (group ? '&grupo=' + group : ''), signal, query ? 15_000 : CATALOG_TTL),
  map: (signal: AbortSignal) => get<CampusGeoJSON>('/mapa', signal, CATALOG_TTL),
  route: (origin: number, destination: number, signal: AbortSignal) =>
    get<WalkingRoute>('/rutas?origen=' + origin + '&destino=' + destination, signal, 60_000),
};
