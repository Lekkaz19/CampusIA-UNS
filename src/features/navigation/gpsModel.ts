import type { LineString, Point, Position } from '../../shared/types/geography.ts';

export function validationStatus(state: GpsValidation['estado']) {
  return { apto: 'ready', fuera: 'outside', sin_conexion: 'disconnected', ambigua: 'ambiguous',
    imprecisa: 'imprecise', desactualizada: 'stale', fecha_futura: 'stale' }[state] as
    'ready' | 'outside' | 'disconnected' | 'ambiguous' | 'imprecise' | 'stale';
}

export function shouldReuseValidation(previous: { fix: GpsFix; time: number } | undefined, fix: GpsFix, now: number) {
  return !!previous && (now - previous.time < GPS.minInterval ||
    (now - previous.time < GPS.refresh && separation(previous.fix.position, fix.position) < GPS.displacement));
}

export type GpsMeasurement = { latitud: number; longitud: number; precision_m: number; medido: string };
export type GpsFix = {
  position: Position; accuracy: number | null; timestamp: number;
  altitude: number | null; altitudeAccuracy: number | null; speed: number | null; heading: number | null;
};
export type GpsValidation = {
  estado: 'apto' | 'imprecisa' | 'desactualizada' | 'fecha_futura' | 'fuera' | 'sin_conexion' | 'ambigua';
  cobertura: 'pendiente' | 'fuera' | 'cerca_acceso' | 'red_referencial';
  calidad: string; navegable: boolean; mensaje: string; cobertura_referencial: true;
  acceso: { fid: number; nombre: string | null; distancia_m: number } | null;
  conexion: { arista: number; fraccion: number; punto: Point; separacion_m: number; aproximada: true } | null;
};
export type GpsRoute = {
  estado: 'ok' | 'mismo_nodo'; validacion: GpsValidation;
  tipo_origen: 'gps'; origen_gps: Point; destino: number; llegada: Point;
  precision_llegada: 'aproximada'; geometria: LineString | null;
  distancia_red_m: number; distancia_conexion_m: number; distancia_total_aprox_m: number;
  tiempo_estimado_min: number; tramos: number;
} | { estado: 'origen_no_apto' | 'sin_ruta'; validacion: GpsValidation; destino: number };

export function nextRouteMeasurement(approved: GpsMeasurement | undefined, current: GpsMeasurement | undefined,
  result: GpsRoute | undefined, now = Date.now()) {
  if (!approved) return;
  const timestamp = Date.parse(approved.medido);
  if (!Number.isFinite(timestamp) || now - timestamp > GPS.maxAge) return;
  if (!current) return approved;
  // Preserve the displayed route and wait for an actual new validation after a spatial rejection.
  if ((result?.estado === 'origen_no_apto' || result?.estado === 'sin_ruta') &&
    timestamp > Date.parse(current.medido)) return approved;
}

export const GPS = { accuracy: 20, maxAge: 45_000, refresh: 18_000, minInterval: 5_000, watchInterval: 7000,
  watchDistance: 5, displacement: 10, timeout: 16_000 } as const;

export function permissionStage(status: string, granted: boolean, canAskAgain: boolean) {
  if (granted) return 'granted';
  if (!canAskAgain) return 'blocked';
  return status === 'undetermined' ? 'unknown' : 'denied';
}

export function initialManualOrigin(explicit?: number, saved?: number, automatic = false) {
  return explicit ?? (automatic ? undefined : saved);
}

export function quality(fix: GpsFix, now = Date.now()) {
  if (!Number.isFinite(fix.timestamp) || now - fix.timestamp > GPS.maxAge || fix.timestamp - now > 8000) return 'stale';
  if (!fix.accuracy || !Number.isFinite(fix.accuracy) || fix.accuracy < 0 || fix.accuracy > GPS.accuracy) return 'imprecise';
  return 'fresh';
}

export function toMeasurement(fix: GpsFix, now = Date.now()): GpsMeasurement | undefined {
  if (quality(fix, now) !== 'fresh' || fix.accuracy === null ||
    !fix.position.every(Number.isFinite) || Math.abs(fix.position[0]) > 180 || Math.abs(fix.position[1]) > 90) return;
  return { longitud: fix.position[0], latitud: fix.position[1], precision_m: fix.accuracy,
    medido: new Date(fix.timestamp).toISOString() };
}

export function separation(a: Position, b: Position) {
  const radians = Math.PI / 180;
  const lat = (b[1] - a[1]) * radians / 2;
  const lon = (b[0] - a[0]) * radians / 2;
  const h = Math.sin(lat) ** 2 + Math.cos(a[1] * radians) * Math.cos(b[1] * radians) * Math.sin(lon) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}
