import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { accountApi, type ActivityRoute, type NavigationHistory } from '../../shared/services/account';
import type { CatalogEntry } from '../catalog/catalogEntry';

const GUEST_KEY = 'uns.campusia.guest.activity.v1';
type Recent = { ficha: string; consultado: string };
type Activity = { favorites: string[]; recent: Recent[]; routes: ActivityRoute[]; navigations: NavigationHistory[] };
const empty: Activity = { favorites: [], recent: [], routes: [], navigations: [] };
const routeMatches = (a: ActivityRoute, b: ActivityRoute) => a.origen === b.origen && a.destino === b.destino;

type Job = (active: string, data: Activity) => Promise<Activity>;

export function useActivity(token: string | undefined, ready: boolean) {
  const scope = ready ? (token ?? 'guest') : undefined;
  const current = useRef(scope);
  current.current = scope;
  const [snapshot, setSnapshot] = useState<{ scope: string; data: Activity }>();
  const [problem, setProblem] = useState<{ scope: string; retry: () => void; message: string }>();
  const favoriteWrites = useRef(new Map<string, Set<string>>());
  const [pendingFavorites, setPendingFavorites] = useState<{ scope: string; ids: string[] }>();
  const guestStorage = useRef<Promise<void>>(Promise.resolve());
  const machine = useRef<{ scope: string; generation: symbol; data?: Activity; queue: Promise<void> } | null>(null);

  const refresh = useCallback(() => {
    if (!scope) return;
    const active = scope;
    const state = { scope: active, generation: Symbol(), data: undefined as Activity | undefined, queue: Promise.resolve() };
    machine.current = state;
    state.queue = (async () => {
      try {
        let data: Activity;
        if (active === 'guest') {
          await guestStorage.current;
          const stored = await AsyncStorage.getItem(GUEST_KEY);
          const decoded = stored ? JSON.parse(stored) : empty;
          if (!decoded || !Array.isArray(decoded.favorites) || !Array.isArray(decoded.recent) || !Array.isArray(decoded.routes)) {
            throw new Error('Actividad local inválida');
          }
          data = { ...decoded, navigations: Array.isArray(decoded.navigations) ? decoded.navigations : [] };
        } else {
          const [favorites, recent, routes, navigations] = await Promise.all([
            accountApi.favorites(active), accountApi.recents(active), accountApi.history(active), accountApi.navigationHistory(active),
          ]);
          data = { favorites: favorites.map(item => item.ficha), recent, routes, navigations };
        }
        if (current.current !== active || machine.current !== state) return;
        state.data = data;
        setSnapshot({ scope: active, data });
        setProblem(undefined);
      } catch {
        if (current.current === active && machine.current === state) {
          setProblem({ scope: active, retry: refresh, message: 'No se pudo cargar la actividad. Vuelve a intentarlo.' });
        }
      }
    })();
  }, [scope]);
  useEffect(refresh, [refresh]);

  const change = useCallback(function enqueue(job: Job, originalRetry?: () => void) {
    const state = machine.current;
    if (!state || current.current !== state.scope) return;
    const active = state.scope;
    state.queue = state.queue.then(async () => {
      if (current.current !== active || machine.current !== state) return;
      if (!state.data) {
        setProblem({ scope: active, retry: () => { refresh(); enqueue(job); }, message: 'Carga la actividad para guardar el cambio.' });
        return;
      }
      try {
        const next = await job(active, state.data);
        if (active === 'guest') {
          const write = guestStorage.current.then(() => AsyncStorage.setItem(GUEST_KEY, JSON.stringify(next)));
          guestStorage.current = write.catch(() => undefined);
          await write;
        }
        if (current.current !== active || machine.current !== state) return;
        state.data = next;
        setSnapshot({ scope: active, data: next });
        setProblem(value => value?.retry === retry ? undefined : value);
      } catch {
        if (current.current === active && machine.current === state) {
          setProblem({ scope: active, retry, message: 'No se confirmó el cambio de actividad. Puedes reintentar.' });
        }
      }
    });
    const retry: () => void = originalRetry ?? (() => enqueue(job, retry));
    return state.queue;
  }, [refresh]);

  const toggleFavorite = useCallback((id: string, present: boolean) => {
    const activeScope = current.current;
    if (!activeScope) return;
    const ids = favoriteWrites.current.get(activeScope) ?? new Set<string>();
    if (ids.has(id)) return;
    ids.add(id);
    favoriteWrites.current.set(activeScope, ids);
    setPendingFavorites({ scope: activeScope, ids: [...ids] });
    const job = change(async (active, data) => {
      if (active !== 'guest') {
        await accountApi.favorite(active, id, present);
        const confirmed = await accountApi.favorites(active);
        return { ...data, favorites: confirmed.map(item => item.ficha) };
      }
      return { ...data, favorites: present ? [id, ...data.favorites.filter(key => key !== id)] : data.favorites.filter(key => key !== id) };
    });
    void Promise.resolve(job).finally(() => {
      ids.delete(id);
      if (!ids.size) favoriteWrites.current.delete(activeScope);
      if (current.current === activeScope) setPendingFavorites({ scope: activeScope, ids: [...ids] });
    });
  }, [change]);

  const rememberPlace = useCallback((entry: CatalogEntry) => change(async (active, data) => {
    if (active !== 'guest') {
      await accountApi.rememberPlace(active, entry.key);
      return { ...data, recent: await accountApi.recents(active) };
    }
    const item = { ficha: entry.key, consultado: new Date().toISOString() };
    return { ...data, recent: [item, ...data.recent.filter(item => item.ficha !== entry.key)] };
  }), [change]);

  const deleteRecent = useCallback((key?: string) => change(async (active, data) => {
    if (active !== 'guest') await accountApi.deleteRecent(active, key);
    return { ...data, recent: key ? data.recent.filter(item => item.ficha !== key) : [] };
  }), [change]);

  const rememberRoute = useCallback((route: ActivityRoute) => change(async (active, data) => {
    if (active !== 'guest') {
      if (route.origen === null) await accountApi.rememberGps(active, route.destino, route.distancia_m ?? 0);
      else await accountApi.remember(active, route.origen, route.destino, route.tipo);
      return { ...data, routes: await accountApi.history(active) };
    }
    return { ...data, routes: [route, ...data.routes.filter(item => !routeMatches(item, route))] };
  }), [change]);

  const saveNavigation = useCallback((item: NavigationHistory) => change(async (active, data) => {
    if (active !== 'guest') {
      await accountApi.startNavigation(active, item);
      if (item.estado !== 'iniciada') await accountApi.finishNavigation(active, item);
      return { ...data, navigations: await accountApi.navigationHistory(active) };
    }
    return { ...data, navigations: [item, ...data.navigations.filter(row => row.id !== item.id)] };
  }), [change]);

  const deleteRoute = useCallback((route: ActivityRoute) => change(async (active, data) => {
    if (active !== 'guest') {
      if (route.origen === null) await accountApi.deleteGpsRoute(active, route.destino);
      else await accountApi.deleteRoute(active, route.origen, route.destino);
    }
    return { ...data, routes: data.routes.filter(item => !routeMatches(item, route)) };
  }), [change]);

  return {
    data: snapshot?.scope === scope && snapshot ? snapshot.data : empty,
    loaded: !!scope && snapshot?.scope === scope,
    problem: problem?.scope === scope ? problem : undefined,
    pendingFavorites: pendingFavorites?.scope === scope ? pendingFavorites?.ids ?? [] : [],
    toggleFavorite, rememberPlace, rememberRoute, deleteRecent, deleteRoute, saveNavigation,
  };
}
