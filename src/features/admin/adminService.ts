import { accountRequest } from '../../shared/services/privateSession.ts';
import type { Account, AccountRole } from '../auth/authService.ts';
import { invalidateLocationCatalog, type Location } from '../catalog/catalogService.ts';

export type CatalogText = Pick<Location, 'descripcion' | 'referencia'>;

export const administrationApi = {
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
};
