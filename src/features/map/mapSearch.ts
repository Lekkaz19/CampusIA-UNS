import type { Location, SearchResult } from '../../shared/services/campus';

export function distinctCatalogResults(results: SearchResult[]) {
  const locations = new Set<number>();
  const linked = new Set<number>();
  return results.filter(item => {
    if (item.tipo === 'ubicacion') {
      locations.add(item.id);
      return !linked.has(item.id);
    }
    if (item.tipo === 'edificio') {
      item.ubicaciones_fid.forEach(fid => linked.add(fid));
      return !item.ubicaciones_fid.some(fid => locations.has(fid));
    }
    return true;
  });
}

export function linkedSearchLocations(catalog: Location[], result: SearchResult) {
  const ids = new Set(result.ubicaciones_fid);
  return catalog.filter(place => ids.has(place.fid) && !!place.geometria);
}
