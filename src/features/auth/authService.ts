import { accountRequest } from '../../shared/services/privateSession.ts';

export type AccountRole = 'miembro' | 'empleado' | 'administrador';
export type Account = { id: string; nombre: string; correo: string; rol: AccountRole; activo: boolean;
  verificado: boolean; preferencias: { mapa_satelital?: boolean } };
export type Credentials = { token: string; vence: string; perfil: Account };
export const authApi = {
  capabilities: (signal: AbortSignal) =>
    accountRequest<{ registro_publico: boolean }>('/auth/capacidades', 'GET', undefined, undefined, signal),
  login: (correo: string, clave: string, nombre?: string) => accountRequest<Credentials>(
    nombre ? '/auth/registro' : '/auth/login', 'POST', { correo, clave, ...(nombre ? { nombre } : {}) }),
  renew: (token: string) => accountRequest<Credentials>('/auth/renovar', 'POST', undefined, token),
  logout: (token: string) => accountRequest<void>('/auth/salir', 'POST', undefined, token),
  password: (token: string, actual: string, nueva: string) =>
    accountRequest<Credentials>('/auth/clave', 'PUT', { actual, nueva }, token),
};
