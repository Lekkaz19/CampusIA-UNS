import type { Position } from '../../shared/types/geography.ts';

export const GPS_DOT_SIZE = 18;
const METRES_PER_DEGREE = 111_320;
const MIN_FRAME_M = 105;
const FOLLOW_CONTEXT_M = 65;

export function routeViewport(points: readonly Position[], size: { width: number; height: number }) {
  if (!points.length || size.width <= 0 || size.height <= 0) return;
  const west = Math.min(...points.map(point => point[0]));
  const east = Math.max(...points.map(point => point[0]));
  const south = Math.min(...points.map(point => point[1]));
  const north = Math.max(...points.map(point => point[1]));
  const latitude = (south + north) / 2;
  const longitudeMetres = METRES_PER_DEGREE * Math.max(.01, Math.cos(latitude * Math.PI / 180));
  const horizontal = (east - west) * longitudeMetres;
  const vertical = (north - south) * METRES_PER_DEGREE;
  const side = Math.min(28, size.width * .12);
  const top = Math.min(62, size.height * .25);
  const bottom = Math.min(28, size.height * .12);
  const metresPerUnit = Math.max(horizontal / (size.width - 2 * side), vertical / (size.height - top - bottom),
    MIN_FRAME_M / Math.min(size.width, size.height));
  return {
    latitude: latitude + (top - bottom) * metresPerUnit / (2 * METRES_PER_DEGREE),
    longitude: (west + east) / 2,
    latitudeDelta: size.height * metresPerUnit / METRES_PER_DEGREE,
    longitudeDelta: size.width * metresPerUnit / longitudeMetres,
  };
}

export function walkingViewport(points: readonly Position[], position: Position, ahead: Position | undefined,
  size: { width: number; height: number }) {
  const full = routeViewport([...points, position], size);
  if (!full || full.latitudeDelta * METRES_PER_DEGREE <= 260 && full.longitudeDelta * METRES_PER_DEGREE <= 260) return full;
  if (!ahead) return routeViewport([position], size);
  const dx = ahead[0] - position[0];
  const dy = ahead[1] - position[1];
  const metres = METRES_PER_DEGREE * Math.hypot(dx * Math.cos(position[1] * Math.PI / 180), dy);
  const factor = Math.min(1, FOLLOW_CONTEXT_M / Math.max(metres, 1));
  return routeViewport([position, [position[0] + dx * factor, position[1] + dy * factor]], size);
}

export function visibleGpsAccuracy(accuracy: number | null) {
  return accuracy !== null && Number.isFinite(accuracy) && accuracy > 0 && accuracy <= 30 ? accuracy : undefined;
}
