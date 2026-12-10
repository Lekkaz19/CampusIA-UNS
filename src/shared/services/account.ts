// Fachada compatible con los consumidores históricos.
import { authApi } from '../../features/auth/authService.ts';
import { activityApi } from '../../features/profile/activityService.ts';
import { administrationApi } from '../../features/admin/adminService.ts';
import { noticeApi } from '../../features/notices/noticeService.ts';

export type { Account, AccountRole, Credentials } from '../../features/auth/authService.ts';
export type { ActivityRoute, NavigationEnd, NavigationHistory } from '../../features/profile/activityService.ts';
export type { CatalogText } from '../../features/admin/adminService.ts';
export type { Notice, NoticeCategory, NoticeDraft } from '../../features/notices/types.ts';

export const accountApi = { ...authApi, ...activityApi, ...administrationApi, ...noticeApi };
