import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { useActivity } from '../profile/activity';
import type { ActivityRoute } from '../profile/activityService';
import { catalogApi } from '../catalog/catalogService';
import { useAuthState } from './useAuthState';
export { canManagePlaces, canManageNotices, type Role } from './useAuthState';
import type { AssistantContext, AssistantReply } from '../../shared/services/campus';
import { buildingEntry, buildingIds, locationEntry, locationId, roomEntry } from '../catalog/catalogEntry';
import type { CatalogEntry } from '../catalog/catalogEntry';

type AssistantTurn = { id: number; question: string; reply?: AssistantReply; error?: string };
type AssistantThread = { input: string; turns: AssistantTurn[]; context: AssistantContext; nextId: number; updatedAt?: number };

export async function resolveEntry(key: string, signal: AbortSignal) {
  const fid = locationId(key);
  if (fid) return locationEntry(await catalogApi.location(fid, signal));
  const ids = buildingIds(key);
  if (!ids) return undefined;
  const detail = await catalogApi.building(ids.building, signal);
  if (ids.room === undefined) return buildingEntry(detail.edificio);
  const room = detail.ambientes.find(item => item.id === ids.room);
  return room ? roomEntry(detail.edificio, room) : undefined;
}

function useSessionState() {
  const assistantThread = useRef<AssistantThread | undefined>(undefined);
  const [manualOrigin, setManualOrigin] = useState<number>();
  const [recentOrigins, setRecentOrigins] = useState<number[]>([]);
  const [recentQueries, setRecentQueries] = useState<string[]>([]);
  const [catalogEntries, setCatalogEntries] = useState<Record<string, CatalogEntry>>({});

  const clearPrivate = useCallback(() => {
    setCatalogEntries({});
    setManualOrigin(undefined); setRecentOrigins([]); setRecentQueries([]);
    assistantThread.current = undefined;
  }, []);

  const { identity, ...auth } = useAuthState(clearPrivate);
  const activity = useActivity(auth.token, auth.authPhase === 'authenticated' || auth.authPhase === 'guest');
  const { favorites, recent: recentEntries, routes: routeEntries, navigations: navigationEntries } = activity.data;

  useEffect(() => {
    const keys = favorites.slice(0, 4);
    if (!keys.length) return;
    const owner = identity.current;
    const controller = new AbortController();
    void Promise.allSettled(keys.map(key => resolveEntry(key, controller.signal))).then(records => {
      if (controller.signal.aborted || identity.current !== owner) return;
      const entries: Record<string, CatalogEntry> = {};
      records.forEach((record, index) => {
        if (record.status === 'fulfilled' && record.value) entries[keys[index]] = record.value;
      });
      setCatalogEntries(items => ({ ...items, ...entries }));
    });
    return () => controller.abort();
  }, [favorites]);

  const chooseOrigin = useCallback((id: number) => {
    setManualOrigin(id);
    setRecentOrigins(items => [id, ...items.filter(item => item !== id)].slice(0, 6));
  }, []);

  const useAutomaticOrigin = useCallback(() => setManualOrigin(undefined), []);

  const rememberQuery = useCallback((value: string) => {
    const query = value.trim();
    if (query) setRecentQueries(items => [query, ...items.filter(item =>
      item.toLowerCase() !== query.toLowerCase())].slice(0, 6));
  }, []);

  const rememberCatalogPlace = useCallback((entry: CatalogEntry) => {
    setCatalogEntries(entries => ({ ...entries, [entry.key]: entry }));
    activity.rememberPlace(entry);
  }, [activity.rememberPlace]);

  const rememberCatalogRoute = useCallback((entry: CatalogEntry, originId: number, originName: string, distance: number) => {
    const fid = locationId(entry.key);
    if (!fid) return;
    const route: ActivityRoute = { origen: originId, destino: fid, nombre: entry.name, origen_nombre: originName,
      usado: new Date().toISOString(), distancia_m: distance, tipo: 'vista_previa' };
    activity.rememberRoute(route);
  }, [activity.rememberRoute]);

  const rememberGpsRoute = useCallback((destination: CatalogEntry, distance: number) => {
    const fid = locationId(destination.key);
    if (!fid) return;
    activity.rememberRoute({ origen: null, modo: 'gps', destino: fid, nombre: destination.name,
      origen_nombre: null, usado: new Date().toISOString(), distancia_m: Math.round(distance / 10) * 10, tipo: 'vista_previa' });
  }, [activity.rememberRoute]);

  const toggleFavorite = (id: string) => activity.toggleFavorite(id, !favorites.includes(id));
  return { ...auth,
    favorites, recent: recentEntries.map(item => item.ficha), routes: routeEntries.map(item => 'u-' + item.destino),
    recentEntries, routeEntries, navigationEntries, activity, manualOrigin, chooseOrigin, useAutomaticOrigin, recentOrigins, recentQueries, rememberQuery,
    catalogEntries, assistantThread, rememberCatalogPlace, rememberCatalogRoute, rememberGpsRoute, toggleFavorite };

}

const SessionContext = createContext<ReturnType<typeof useSessionState> | null>(null);

export function CampusSession({ children }: PropsWithChildren) {
  return <SessionContext.Provider value={useSessionState()}>{children}</SessionContext.Provider>;
}

export function useCampus() {
  const session = useContext(SessionContext);
  if (!session) throw new Error('CampusSession no está disponible');
  return session;
}
