import type { Position } from '../../shared/types/geography.ts';

export type LatLng = { latitude: number; longitude: number };
export type Region = LatLng & { latitudeDelta: number; longitudeDelta: number };
export type Bounds = [west: number, south: number, east: number, north: number];

export function regionBounds(region: Region): Bounds {
  return [region.longitude - region.longitudeDelta / 2, region.latitude - region.latitudeDelta / 2,
    region.longitude + region.longitudeDelta / 2, region.latitude + region.latitudeDelta / 2];
}

export function boundsRegion([west, south, east, north]: Bounds): Region {
  return { longitude: (west + east) / 2, latitude: (south + north) / 2,
    longitudeDelta: east - west, latitudeDelta: north - south };
}

export function mapCoordinates([longitude, latitude]: Position): LatLng {
  return { longitude, latitude };
}

export function geodesicRing(center: LatLng, radius: number): Position[] {
  const radians = Math.PI / 180;
  const latitude = center.latitude * radians;
  const longitude = center.longitude * radians;
  const angularRadius = radius / 6_371_000;
  const ring = Array.from({ length: 48 }, (_, index): Position => {
    const angle = -index * 2 * Math.PI / 48;
    const lat = Math.asin(Math.sin(latitude) * Math.cos(angularRadius) +
      Math.cos(latitude) * Math.sin(angularRadius) * Math.cos(angle));
    const lon = longitude + Math.atan2(Math.sin(angle) * Math.sin(angularRadius) * Math.cos(latitude),
      Math.cos(angularRadius) - Math.sin(latitude) * Math.sin(lat));
    return [((lon / radians + 540) % 360) - 180, lat / radians];
  });
  return [...ring, ring[0]];
}
