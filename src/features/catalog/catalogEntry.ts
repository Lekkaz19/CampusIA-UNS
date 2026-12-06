import type { Building, EntityType, Location, Room, SearchResult } from '../../shared/services/campus';
import type { IconName } from '../../shared/components/CampusUI';

export type CatalogEntry = {
  key: string;
  type: EntityType;
  name: string;
  detail: string;
  category?: string | null;
};

export function locationName(location: Pick<Location, 'nombre' | 'fid'>) {
  return location.nombre ?? 'Ubicación FID ' + location.fid;
}

export function locationEntry(location: Location): CatalogEntry {
  return {
    key: 'u-' + location.fid, type: 'ubicacion', name: locationName(location),
    detail: location.categoria ?? 'Ubicación', category: location.categoria,
  };
}

export function buildingEntry(building: Building): CatalogEntry {
  return {
    key: 'e-' + building.id, type: 'edificio', name: building.nombre,
    detail: building.ubicaciones_fid.length ? 'Edificio' : 'Edificio · Sin ubicación asociada',
  };
}

export function floorLabel(room: { piso: number | null; piso_simulado: boolean | null }) {
  if (room.piso === null) return undefined;
  return 'Piso ' + room.piso;
}

export function roomEntry(building: Building, room: Room): CatalogEntry {
  return {
    key: 'e-' + building.id + '-a-' + room.id, type: 'ambiente', name: room.nombre,
    detail: building.nombre,
  };
}

export function searchEntry(result: SearchResult): CatalogEntry {
  if (result.tipo === 'ubicacion') {
    return { key: 'u-' + result.id, type: result.tipo, name: locationName({ fid: result.id, nombre: result.nombre }), detail: result.categoria ?? 'Ubicación', category: result.categoria };
  }
  if (result.tipo === 'edificio') {
    return buildingEntry({ id: result.id, nombre: result.nombre ?? 'Edificio', ubicaciones_fid: result.ubicaciones_fid });
  }
  return {
    key: 'e-' + result.edificio_id + '-a-' + result.id, type: result.tipo,
    name: result.nombre ?? 'Ambiente',
    detail: result.edificio_nombre ?? 'Ambiente',
  };
}

export function locationId(key: string | undefined) {
  const match = key?.match(/^u-([1-9]\d*)$/);
  const id = match ? Number(match[1]) : undefined;
  return Number.isSafeInteger(id) ? id : undefined;
}

export function buildingIds(key: string | undefined) {
  const match = key?.match(/^e-([1-9]\d*)(?:-a-([1-9]\d*))?$/);
  if (!match) return undefined;
  const building = Number(match[1]);
  const room = match[2] ? Number(match[2]) : undefined;
  return Number.isSafeInteger(building) && (room === undefined || Number.isSafeInteger(room))
    ? { building, room } : undefined;
}

export function entryAppearance(type: EntityType, category?: string | null): {
  tone: 'red' | 'green' | 'navy'; icon: IconName;
} {
  if (type === 'ambiente') return { tone: 'red', icon: 'enter-outline' };
  if (type === 'edificio') return { tone: 'red', icon: 'business-outline' };
  const label = category?.toLowerCase() ?? '';
  if (label.includes('acceso')) return { tone: 'navy', icon: 'log-in-outline' };
  if (label.includes('academ')) return { tone: 'red', icon: 'school-outline' };
  return { tone: 'green', icon: 'location-outline' };
}
