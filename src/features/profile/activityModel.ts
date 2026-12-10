import type { ActivityRoute, NavigationHistory } from './activityService.ts';

type Recent = { ficha: string; consultado: string };
export type Activity = { favorites: string[]; recent: Recent[]; routes: ActivityRoute[]; navigations: NavigationHistory[] };
export const empty: Activity = { favorites: [], recent: [], routes: [], navigations: [] };
export const routeMatches = (a: ActivityRoute, b: ActivityRoute) => a.origen === b.origen && a.destino === b.destino;

export function decodeGuestActivity(stored: string | null): Activity {
  const decoded = stored ? JSON.parse(stored) : empty;
  if (!decoded || !Array.isArray(decoded.favorites) || !Array.isArray(decoded.recent) || !Array.isArray(decoded.routes)) {
    throw new Error('Actividad local inválida');
  }
  return { ...decoded, navigations: Array.isArray(decoded.navigations) ? decoded.navigations : [] };
}

export function activityScope(token: string | undefined, ready: boolean) {
  return ready ? (token ?? 'guest') : undefined;
}

export function scopedValue<T>(owner: string | undefined, snapshot: { scope: string; data: T } | undefined) {
  return snapshot?.scope === owner ? snapshot?.data : undefined;
}
