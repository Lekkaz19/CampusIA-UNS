import { accountRequest } from '../../shared/services/privateSession.ts';
import type { Account } from '../auth/authService.ts';

export type ActivityRoute = { origen: number | null; modo?: 'manual' | 'gps'; destino: number; nombre: string | null; origen_nombre: string | null;
  usado: string; distancia_m: number | null; tipo: 'consulta' | 'vista_previa' };

export type NavigationEnd = 'llegada_aproximada' | 'finalizada' | 'cancelada';
export type NavigationHistory = {
  id: string; destino: number; nombre: string | null; inicio: string; fin: string | null;
  estado: 'iniciada' | NavigationEnd; segundos_activos: number | null; distancia_aprox_m: number | null; recalculos: number | null;
};

export const activityApi = {
  favorites: (token: string, signal?: AbortSignal) => accountRequest<{ ficha: string }[]>('/auth/favoritos', 'GET', undefined, token, signal),
  favorite: (token: string, key: string, present: boolean) =>
    accountRequest<void>('/auth/favoritos/' + key, present ? 'PUT' : 'DELETE', undefined, token),
  history: (token: string, signal?: AbortSignal) => accountRequest<ActivityRoute[]>('/auth/recorridos', 'GET', undefined, token, signal),
  remember: (token: string, origen: number, destino: number, tipo: ActivityRoute['tipo'] = 'consulta') =>
    accountRequest<void>('/auth/recorridos', 'PUT', { origen, destino, tipo }, token),
  navigationHistory: (token: string) => accountRequest<NavigationHistory[]>('/auth/navegaciones', 'GET', undefined, token),
  startNavigation: (token: string, item: NavigationHistory) =>
    accountRequest<void>('/auth/navegaciones/' + item.id, 'PUT', { destino: item.destino }, token),
  finishNavigation: (token: string, item: NavigationHistory) =>
    accountRequest<void>('/auth/navegaciones/' + item.id + '/fin', 'PUT', {
      estado: item.estado, segundos_activos: item.segundos_activos, distancia_aprox_m: item.distancia_aprox_m,
      recalculos: item.recalculos,
    }, token),
  rememberGps: (token: string, destino: number, distancia_m: number) =>
    accountRequest<void>('/auth/recorridos-gps', 'PUT', { destino, distancia_m }, token),
  deleteGpsRoute: (token: string, destino: number) =>
    accountRequest<void>('/auth/recorridos-gps/' + destino, 'DELETE', undefined, token),
  deleteRoute: (token: string, origen: number, destino: number) =>
    accountRequest<void>('/auth/recorridos/' + origen + '/' + destino, 'DELETE', undefined, token),
  recents: (token: string, signal?: AbortSignal) =>
    accountRequest<{ ficha: string; consultado: string }[]>('/auth/recientes', 'GET', undefined, token, signal),
  rememberPlace: (token: string, ficha: string) => accountRequest<void>('/auth/recientes/' + ficha, 'PUT', undefined, token),
  deleteRecent: (token: string, ficha?: string) =>
    accountRequest<void>('/auth/recientes' + (ficha ? '/' + ficha : ''), 'DELETE', undefined, token),
  preferences: (token: string, value: boolean) =>
    accountRequest<Account['preferencias']>('/auth/preferencias', 'PUT', { mapa_satelital: value }, token),
};
