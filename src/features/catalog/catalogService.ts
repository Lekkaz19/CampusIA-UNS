import type { SearchGroup } from './campusCategories.ts';
import { apiBase, request as get } from '../../shared/services/http.ts';
import { invalidateCachedRequest } from '../../shared/services/requestCache.ts';
import type { LineString, Point } from '../../shared/types/geography.ts';

const CATALOG_TTL = 5 * 60 * 1000;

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
export function invalidateLocationCatalog(fid: number) {
  const base = apiBase();
  if (!base) return;
  invalidateCachedRequest(base + '/ubicaciones');
  invalidateCachedRequest(base + '/ubicaciones/' + fid);
  invalidateCachedRequest(base + '/mapa');
  invalidateCachedRequest(base + '/mapa?caminos=false');
}

export const catalogApi = {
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
};
