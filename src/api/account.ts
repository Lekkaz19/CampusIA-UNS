import { announceNoticeChange } from './noticeEvents.ts';
import type { NoticeMap } from '../data/mapNotices.ts';
import { accountRequest, invalidateLocationCatalog, type Location } from './campus.ts';
export type AccountRole = 'miembro' | 'empleado' | 'administrador';
export type Account = { id: string; nombre: string; correo: string; rol: AccountRole; activo: boolean;
  verificado: boolean; preferencias: { mapa_satelital?: boolean } };
export type Credentials = { token: string; vence: string; perfil: Account };
export type NoticeCategory = 'evento' | 'mantenimiento' | 'comunicado' | 'importante';
export type NoticeDraft = { titulo: string; descripcion: string; categoria: NoticeCategory; fid?: number | null;
  inicio?: string; vence?: string | null; importancia?: number; inicio_al_publicar?: boolean;
  duracion?: 'hour' | 'end' | 'day' | 'week' | null };
export type Notice = NoticeDraft & { id: string; autor: string; publicado: string | null;
  estado: 'borrador' | 'publicado' | 'retirado'; prueba: boolean; creado: string; lugar_nombre?: string | null };

export type ActivityRoute = { origen: number | null; modo?: 'manual' | 'gps'; destino: number; nombre: string | null; origen_nombre: string | null;
  usado: string; distancia_m: number | null; tipo: 'consulta' | 'vista_previa' };

export type NavigationEnd = 'llegada_aproximada' | 'finalizada' | 'cancelada';
export type NavigationHistory = {
  id: string; destino: number; nombre: string | null; inicio: string; fin: string | null;
  estado: 'iniciada' | NavigationEnd; segundos_activos: number | null; distancia_aprox_m: number | null; recalculos: number | null;
};

export type CatalogText = Pick<Location, 'descripcion' | 'referencia'>;

export const accountApi = {
  capabilities: (signal: AbortSignal) =>
    accountRequest<{ registro_publico: boolean }>('/auth/capacidades', 'GET', undefined, undefined, signal),
  login: (correo: string, clave: string, nombre?: string) => accountRequest<Credentials>(
    nombre ? '/auth/registro' : '/auth/login', 'POST', { correo, clave, ...(nombre ? { nombre } : {}) }),
  renew: (token: string) => accountRequest<Credentials>('/auth/renovar', 'POST', undefined, token),
  logout: (token: string) => accountRequest<void>('/auth/salir', 'POST', undefined, token),
  password: (token: string, actual: string, nueva: string) =>
    accountRequest<Credentials>('/auth/clave', 'PUT', { actual, nueva }, token),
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
  users: (token: string) => accountRequest<Account[]>('/admin/usuarios', 'GET', undefined, token),
  updateUser: (token: string, id: string, rol: AccountRole, activo: boolean) =>
    accountRequest<Account>('/admin/usuarios/' + id, 'PUT', { rol, activo }, token),
  updateCatalogText: async (token: string, fid: number, changes: Partial<CatalogText>) => {
    const saved = await accountRequest<CatalogText & { fid: number }>('/admin/ubicaciones/' + fid, 'PATCH', changes, token);
    invalidateLocationCatalog(fid);
    return saved;
  },
  audit: (token: string) => accountRequest<{ autor: string; operacion: string; objeto: string; fecha: string }[]>(
    '/admin/auditoria', 'GET', undefined, token),
  mapNotices: (signal?: AbortSignal) => accountRequest<NoticeMap>('/avisos/mapa', 'GET', undefined, undefined, signal),
  notice: (id: string, signal?: AbortSignal) => accountRequest<Notice>('/avisos/' + id, 'GET', undefined, undefined, signal),
  noticesAt: (fid: number, signal?: AbortSignal) => accountRequest<Notice[]>('/avisos?fid=' + fid, 'GET', undefined, undefined, signal),
  notices: (token?: string, signal?: AbortSignal) =>
    accountRequest<Notice[]>(token ? '/gestion/avisos' : '/avisos', 'GET', undefined, token, signal),
  saveNotice: (token: string, data: NoticeDraft, id?: string) =>
    accountRequest<Notice>('/gestion/avisos' + (id ? '/' + id : ''), id ? 'PUT' : 'POST', data, token).then(announceNoticeChange),
  noticeStatus: (token: string, id: string, estado: 'publicado' | 'retirado') =>
    accountRequest<Notice>('/gestion/avisos/' + id + '/estado', 'PUT', { estado }, token).then(announceNoticeChange),
};
