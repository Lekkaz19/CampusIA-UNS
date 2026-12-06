import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import * as SecureStore from 'expo-secure-store';
import { accountRoleLabels } from './accountLabels';
import { useActivity } from '../profile/activity';
import { accountApi, type ActivityRoute } from '../../shared/services/account';
import type { Account } from '../../shared/services/account';
import { apiBase, bindPrivateSession, campusApi } from '../../shared/services/campus';
import { createAuthSession, type SessionState } from './authSession';
import type { AssistantContext, AssistantReply } from '../../shared/services/campus';
import { buildingEntry, buildingIds, locationEntry, locationId, roomEntry } from '../catalog/catalogEntry';
import type { CatalogEntry } from '../catalog/catalogEntry';

type AssistantTurn = { id: number; question: string; reply?: AssistantReply; error?: string };
type AssistantThread = { input: string; turns: AssistantTurn[]; context: AssistantContext; nextId: number; updatedAt?: number };

const base = apiBase();
const STORE = base?.startsWith('https://')
  ? 'uns.campusia.session.' + Array.from(base, char => char.charCodeAt(0).toString(16).padStart(2, '0')).join('')
  : 'uns.campusia.session';
const roles = { ...accountRoleLabels, miembro: 'Miembro UNS' } as const;
export type Role = 'Visitante' | typeof roles[Account['rol']];
export const canManagePlaces = (role: Role) => role === 'Administrador';
export const canManageNotices = (role: Role) => role === 'Empleado' || canManagePlaces(role);

export async function resolveEntry(key: string, signal: AbortSignal) {
  const fid = locationId(key);
  if (fid) return locationEntry(await campusApi.location(fid, signal));
  const ids = buildingIds(key);
  if (!ids) return undefined;
  const detail = await campusApi.building(ids.building, signal);
  if (ids.room === undefined) return buildingEntry(detail.edificio);
  const room = detail.ambientes.find(item => item.id === ids.room);
  return room ? roomEntry(detail.edificio, room) : undefined;
}

function useSessionState() {
  const [session, setSession] = useState<SessionState>({ phase: 'initializing' });
  const account = session.phase === 'authenticated' ? session.credentials.perfil : undefined;
  const token = session.phase === 'authenticated' ? session.credentials.token : undefined;
  const assistantThread = useRef<AssistantThread | undefined>(undefined);
  const ready = session.phase !== 'initializing' && session.phase !== 'closing';
  const sessionError = 'notice' in session ? session.notice : undefined;
  const activity = useActivity(token, session.phase === 'authenticated' || session.phase === 'guest');
  const { favorites, recent: recentEntries, routes: routeEntries, navigations: navigationEntries } = activity.data;
  const [manualOrigin, setManualOrigin] = useState<number>();
  const [recentOrigins, setRecentOrigins] = useState<number[]>([]);
  const [recentQueries, setRecentQueries] = useState<string[]>([]);
  const [catalogEntries, setCatalogEntries] = useState<Record<string, CatalogEntry>>({});
  const role: Role = account ? roles[account.rol] : 'Visitante';

  const clearPrivate = useCallback(() => {
    setCatalogEntries({});
    setManualOrigin(undefined); setRecentOrigins([]); setRecentQueries([]);
    assistantThread.current = undefined;
  }, []);

  const identity = useRef<string | undefined>(undefined);
  const [auth] = useState(() => {
    const coordinator = createAuthSession({
      read: () => SecureStore.getItemAsync(STORE),
      write: value => SecureStore.setItemAsync(STORE, value),
      erase: () => SecureStore.deleteItemAsync(STORE),
      renew: accountApi.renew, revoke: accountApi.logout,
      publish: value => {
        const credentials = value.phase === 'authenticated' ? value.credentials : undefined;
        const owner = credentials?.perfil.id ?? (value.phase === 'guest' ? 'guest' : undefined);
        if (identity.current !== owner || !owner) clearPrivate();
        identity.current = owner;
        bindPrivateSession(credentials?.token, coordinator.expire);
        setSession(value);
      },
    });
    return coordinator;
  });

  useEffect(() => {
    bindPrivateSession(undefined, auth.expire);
    void auth.restore();
    return () => { auth.invalidate(); bindPrivateSession(undefined, auth.expire); };
  }, [auth]);

  const expiry = session.phase === 'authenticated' ? session.credentials.vence : undefined;
  useEffect(() => {
    if (!token || !expiry) return;
    const remaining = Date.parse(expiry) - Date.now();
    if (!Number.isFinite(remaining)) return;
    const timer = setTimeout(() => auth.expire(token), Math.max(0, remaining));
    return () => clearTimeout(timer);
  }, [token, expiry, auth]);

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

  async function signIn(email: string, password: string, name?: string) {
    return auth.login(() => accountApi.login(email, password, name));
  }

  const signOut = () => auth.exit('signedOut');
  const enterGuest = () => auth.exit('guest');
  const retrySession = () => { setSession({ phase: 'initializing' }); void auth.restore(); };

  async function changePassword(current: string, next: string) {
    if (!token) return;
    await auth.replace(() => accountApi.password(token, current, next));
  }

  async function savePreference(satellite: boolean) {
    if (!token) return;
    const prefs = await accountApi.preferences(token, satellite);
    if (auth.current() === token) setSession(value => value.phase === 'authenticated' ?
      { ...value, credentials: { ...value.credentials, perfil: { ...value.credentials.perfil, preferencias: prefs } } } : value);
  }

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
  return { role, account, token, ready, authPhase: session.phase, sessionError, signIn, signOut, enterGuest, retrySession, changePassword, savePreference,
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
