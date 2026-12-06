import type { NoticeMap } from '../notices/mapNotices.ts';
import type { Location, Position } from '../../shared/services/campus';

export function filterMapLocations(locations: Location[], category?: number, notices?: NoticeMap['ubicaciones']) {
  if (category === undefined && !notices) return locations;
  return locations.filter(place => (category === undefined || place.categoria_id === category) && (!notices || !!notices[place.fid]?.total));
}

type Cluster = { locations: Location[]; position: Position };
type Viewport = { width: number; height: number; longitudeDelta: number; latitudeDelta: number };

export function clusterLocations(locations: Location[], viewport: Viewport, radius = 29): Cluster[] {
  const scaleX = viewport.width / Math.max(viewport.longitudeDelta, 0.000001);
  const scaleY = viewport.height / Math.max(viewport.latitudeDelta, 0.000001);
  const clusters: Cluster[] = [];
  for (const location of locations) {
    if (!location.geometria) continue;
    const [lng, lat] = location.geometria.coordinates;
    const group = clusters.find(({ position }) =>
      Math.hypot((lng - position[0]) * scaleX, (lat - position[1]) * scaleY) <= radius);
    if (!group) {
      clusters.push({ locations: [location], position: [lng, lat] });
      continue;
    }
    const length = group.locations.length;
    group.position = [(group.position[0] * length + lng) / (length + 1),
      (group.position[1] * length + lat) / (length + 1)];
    group.locations.push(location);
  }
  return clusters;
}
