import { GPS, separation, toMeasurement, type GpsFix, type GpsMeasurement } from '../navigation/gpsModel.ts';
import type { NearbyNotice, NearbyQuery } from './proximityService.ts';

export function nextNearbyMeasurement(previous: GpsMeasurement | undefined, fix: GpsFix, now = Date.now()) {
  const candidate = toMeasurement(fix, now);
  if (!candidate) return previous;
  if (!previous) return candidate;

  const elapsed = fix.timestamp - Date.parse(previous.medido);
  if (elapsed < GPS.watchInterval) return previous;
  const movement = separation([previous.longitud, previous.latitud], fix.position);
  const minimum = Math.max(GPS.displacement, previous.precision_m, candidate.precision_m);
  return movement >= minimum || elapsed >= 35_000 ? candidate : previous;
}

export function nearbyQuery(referenceId: number | undefined, radio: NearbyQuery['radio'], categoria: number | undefined,
  gps: GpsMeasurement | undefined, now = Date.now()): NearbyQuery | undefined {
  if (referenceId !== undefined) return { referencia: referenceId, radio, categoria };
  if (gps && now - Date.parse(gps.medido) < GPS.maxAge) return { gps, radio, categoria };
}

export function isCurrentNearbyNotice(notice: Pick<NearbyNotice, 'inicio' | 'vence'>, now: number) {
  return Date.parse(notice.inicio) <= now && (!notice.vence || Date.parse(notice.vence) > now);
}
