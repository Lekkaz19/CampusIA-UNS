import type { Location } from './catalogService.ts';
import type { GpsMeasurement } from '../navigation/gpsModel.ts';
import { request } from '../../shared/services/http.ts';

export type NearbyQuery = {
  gps?: GpsMeasurement; referencia?: number; radio: 50 | 70 | 100 | 200 | 300;
  categoria?: number; servicio?: 'sanitarios' | 'bibliotecas' | 'laboratorios' | 'comedor';
  tipo_aviso?: 'evento' | 'mantenimiento' | 'comunicado' | 'importante'; importancia_alta?: boolean; incluir_pruebas?: boolean;
};
export type NearbyPlace = Location & { distancia_m: number; avisos_vigentes: number };
export type NearbyNotice = { id: string; fid: number; lugar_nombre: string | null; titulo: string; descripcion: string;
  categoria: NonNullable<NearbyQuery['tipo_aviso']>; importancia: number; distancia_m: number; inicio: string; vence: string | null; revision: string; prueba: boolean };
export type NearbyReply<T> = { estado: string; mensaje?: string; origen: 'gps' | 'referencia'; resultados: T[] };
export const proximityApi = {
  nearbyPlaces: (data: NearbyQuery, signal: AbortSignal) =>
    request<NearbyReply<NearbyPlace>>('/ubicaciones/cercanas', signal, 0, data),
  nearbyNotices: (data: NearbyQuery, signal: AbortSignal) =>
    request<NearbyReply<NearbyNotice>>('/avisos/cercanos', signal, 0, data),
};
