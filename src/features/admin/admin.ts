import { accountRequest } from '../../shared/services/privateSession';
import type { Account } from '../auth/authService';
import type { Notice } from '../notices/types';

export type Audit = { id: string; operacion: string; responsable: string; entidad: string; fecha: string; resultado: string };
export type AdminSummary = {
  usuarios: { activos: number; miembros: number; empleados: number; administradores: number };
  avisos: { publicados: number; programados: number; borradores: number };
  actividad: Audit[];
};
export type ManagedNotice = Notice & {
  estado_visible: 'publicado' | 'borrador' | 'programado' | 'vencido' | 'retirado';
  autor_nombre: string; lugar_nombre: string | null;
};
const read = <T,>(path: string, token: string, signal: AbortSignal) =>
  accountRequest<T>(path, 'GET', undefined, token, signal);

export const adminApi = {
  summary: (token: string, signal: AbortSignal) => read<AdminSummary>('/admin/resumen', token, signal),
  users: (query: URLSearchParams, token: string, signal: AbortSignal) =>
    read<{ total: number; items: (Account & { prueba: boolean; creado: string })[] }>('/admin/usuarios/pagina?' + query, token, signal),
  audit: (query: URLSearchParams, token: string, signal: AbortSignal) =>
    read<Audit[]>('/admin/auditoria?' + query, token, signal),
  notices: (query: URLSearchParams, token: string, signal: AbortSignal) =>
    read<ManagedNotice[]>('/gestion/avisos?' + query, token, signal),
  notice: (id: string, token: string, signal: AbortSignal) => read<Notice>('/gestion/avisos/' + id, token, signal),
};
