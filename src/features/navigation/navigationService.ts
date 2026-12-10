import type { GpsMeasurement, GpsRoute, GpsValidation } from './gpsModel.ts';
import type { LineString } from '../../shared/types/geography.ts';
import { request } from '../../shared/services/http.ts';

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

export const navigationApi = {
  validatePosition: (data: GpsMeasurement, signal: AbortSignal) =>
    request<GpsValidation>('/geolocalizacion/validar', signal, 0, data, 'POST'),
  coordinateRoute: (data: GpsMeasurement, destino: number, signal: AbortSignal) =>
    request<GpsRoute>('/rutas/coordenadas', signal, 0, { ...data, destino }, 'POST'),
  route: (origin: number, destination: number, signal: AbortSignal) =>
    request<WalkingRoute>('/rutas?origen=' + origin + '&destino=' + destination, signal, 60_000),
};
