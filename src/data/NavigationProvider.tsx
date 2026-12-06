import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import type { NavigationEnd, NavigationHistory } from '../api/account';
import { campusApi } from '../api/campus';
import type { Position } from '../api/campus';
import { useGps } from './GpsProvider';
import { toMeasurement, type GpsFix, type GpsRoute } from './gpsModel';
import { advance, buildTrack, currentNavigationReply, emptyProgress, NAV, project, recalculationAvailable,
  usableFix, type Progress, type Track } from './navigationModel';
import { useCampus } from './session';

export type NavigationTarget = { fid: number; name: string; ficha?: string };
type Route = Extract<GpsRoute, { estado: 'ok' | 'mismo_nodo' }>;
export type Stage = 'preparing' | 'resuming' | 'active' | 'paused' | 'signal' | 'checking' | 'recalculating'
  | 'retry' | 'outside' | 'near' | 'arrived' | 'ended' | 'blocked';
export type NavigationSession = {
  id: string; owner: string; target: NavigationTarget; route?: Route; track?: Track; progress: Progress;
  stage: Stage; version: number; recalculations: number; committedDistance: number; startedAt?: number;
  activeFrom?: number; activeMs: number; minReading: number; lastRequest?: number; follow: boolean;
  message?: string; suspended?: boolean; end?: NavigationEnd;
};
type Context = {
  session?: NavigationSession; start: (target: NavigationTarget, prepared?: Route) => boolean; pause: () => void; resume: () => void;
  end: (reason?: NavigationEnd) => void; retry: () => void; setFollow: (enabled: boolean) => void;
};
const NavigationContext = createContext<Context | null>(null);
const stopped = (stage: Stage) => stage === 'paused' || stage === 'ended' || stage === 'arrived' || stage === 'blocked';
const activelyTracking = (stage: Stage) => ['active','signal','checking','near','retry','outside'].includes(stage);

function sessionId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, mark => {
    const bit = Math.floor(Math.random()*16);
    return (mark === 'x' ? bit : (bit & 3) | 8).toString(16);
  });
}

export function activeDuration(session: NavigationSession, now = Date.now()) {
  return Math.max(0, session.activeMs + (session.activeFrom === undefined ? 0 : now-session.activeFrom));
}

function record(session: NavigationSession): NavigationHistory {
  const measured = session.committedDistance + session.progress.travelled;
  return { id: session.id, destino: session.target.fid, nombre: session.target.name,
    inicio: new Date(session.startedAt ?? Date.now()).toISOString(), fin: session.end ? new Date().toISOString() : null,
    estado: session.end ?? 'iniciada',
    segundos_activos: session.end ? Math.min(43200, Math.round(session.activeMs/1000)) : null,
    distancia_aprox_m: session.end && measured >= 3 ? Math.min(60000, Math.round(measured/10)*10) : null,
    recalculos: session.end ? Math.min(3600, session.recalculations) : null };
}

export function NavigationProvider({ children }: PropsWithChildren) {
  const { account, activity, authPhase } = useCampus();
  const owner = account?.id ?? (authPhase === 'guest' ? 'guest' : 'closed');
  const scope = useRef(owner);
  scope.current = owner;
  const gps = useGps();
  const [session, setSession] = useState<NavigationSession>();
  const current = useRef<NavigationSession | undefined>(undefined);
  const flight = useRef<AbortController | undefined>(undefined);
  const actions = useRef({ gps, save: activity.saveNavigation });
  actions.current = { gps, save: activity.saveNavigation };
  const update = useCallback((value?: NavigationSession) => {
    current.current = value;
    setSession(value);
  }, []);
  const cancelRequest = useCallback(() => {
    const previous = flight.current;
    flight.current = undefined;
    previous?.abort();
  }, []);

  useEffect(() => {
    if (current.current && current.current.owner !== owner) {
      cancelRequest();
      update();
    }
  }, [owner, cancelRequest, update]);
  useEffect(() => cancelRequest, [cancelRequest]);

  const watch = gps.watch;
  const needsFix = !!session && session.owner === owner && !stopped(session.stage);
  useEffect(() => needsFix ? watch('navigation') : undefined, [needsFix, watch]);

  const terminate = useCallback((reason: NavigationEnd, keep: boolean) => {
    const currentSession = current.current;
    if (!currentSession || currentSession.owner !== scope.current) return;
    cancelRequest();
    if (currentSession.end || !currentSession.startedAt) {
      update();
      return;
    }
    const ended: NavigationSession = { ...currentSession, stage: reason === 'llegada_aproximada' ? 'arrived' : 'ended',
      end: reason, activeMs: activeDuration(currentSession), activeFrom: undefined, follow: false };
    actions.current.save(record(ended));
    update(keep ? ended : undefined);
  }, [cancelRequest, update]);

  const start = useCallback((target: NavigationTarget, prepared?: Route) => {
    if (owner === 'closed' || (prepared && prepared.destino !== target.fid)) return false;
    const track = prepared && buildTrack(prepared.geometria?.coordinates ?? [prepared.llegada.coordinates]);
    if (prepared && (!track || !track.points.every(point => point.length===2 && point.every(Number.isFinite)) ||
      (prepared.estado === 'ok' && (track.total <= 0 ||
        Math.abs(track.total-prepared.distancia_red_m)>Math.max(1,prepared.distancia_red_m*.02))))) return false;
    if (current.current && !current.current.end) terminate('cancelada', false);
    cancelRequest();
    const now = Date.now();
    const next: NavigationSession = { id:sessionId(), owner:scope.current, target, progress:emptyProgress(),
      stage:prepared ? 'active' : 'preparing', version:prepared ? 1 : 0, recalculations:0, committedDistance:0,
      activeMs:0, minReading:now-NAV.maxAgeMs, follow:true, route:prepared, track,
      startedAt:prepared ? now : undefined, activeFrom:prepared ? now : undefined };
    update(next);
    if (prepared) actions.current.save(record(next));
    return true;
  }, [owner, terminate, cancelRequest, update]);

  const pauseSession = useCallback((suspended = false) => {
    const value = current.current;
    if (!value || value.owner !== scope.current || value.end || value.stage === 'paused') return;
    cancelRequest();
    update({ ...value, stage:'paused', activeMs:activeDuration(value), activeFrom:undefined, suspended,
      message:suspended ? 'Seguimiento interrumpido al salir de primer plano.' : undefined });
  }, [cancelRequest, update]);

  const resume = useCallback(() => {
    const value = current.current;
    if (!value || value.owner !== scope.current || value.end) return;
    cancelRequest();
    update({ ...value, minReading:Date.now()-1000, stage:value.route ? 'resuming' : 'preparing', suspended:false, message:undefined });
    actions.current.gps.refresh();
  }, [cancelRequest, update]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') pauseSession(true);
      else if (current.current?.suspended) resume();
    });
    return () => subscription.remove();
  }, [pauseSession, resume]);

  const calculate = useCallback(async (session: NavigationSession, fix: GpsFix, kind: 'start' | 'resume' | 'reroute') => {
    if (flight.current || session.owner !== scope.current || !usableFix(fix) || fix.timestamp < session.minReading) return;
    const measurement = toMeasurement(fix);
    if (!measurement) return;
    const controller = new AbortController();
    flight.current = controller;
    const fresh = () => flight.current === controller && currentNavigationReply(current.current,session,scope.current,controller.signal);
    update({ ...session, stage:kind === 'reroute' ? 'recalculating' : session.stage, lastRequest:Date.now(), message:undefined });
    const previousTrack = session.track;
    const matched = previousTrack && kind === 'resume' ? project(previousTrack,fix.position,session.progress.at,18) : undefined;

    try {
      if (kind === 'resume' && matched?.nearby && matched.nearby.separation <= NAV.onRouteM && !matched.ambiguous) {
        const validation = await campusApi.validatePosition(measurement,controller.signal);
        if (!fresh()) return;
        if (!validation.navegable) {
          const value = current.current!;
          update({ ...value, stage:validation.estado === 'fuera' ? 'outside' : 'retry',
            activeMs:activeDuration(value), activeFrom:undefined, message:validation.mensaje });
          return;
        }
        update({ ...current.current!, stage:'active', activeFrom:session.activeFrom ?? Date.now(),
          progress:{ ...session.progress, at:matched.nearby.at, sample:undefined, anchor:fix, deviation:undefined,
            arrival:undefined, reverse:0, next:undefined } });
        return;
      }

      const route = await campusApi.coordinateRoute(measurement,session.target.fid,controller.signal);
      if (!fresh()) return;
      const value = current.current!;
      if (!('llegada' in route)) {
        const stage = !session.route ? 'blocked' : route.validacion.estado === 'fuera' ? 'outside' : 'retry';
        update({ ...value, stage, message:route.estado === 'sin_ruta' ? 'La red no devuelve un recorrido para este destino.' : route.validacion.mensaje });
        return;
      }
      if (route.destino !== session.target.fid || (route.estado === 'ok' && !route.geometria?.coordinates.length)) {
        update({ ...value, stage:session.route ? 'retry' : 'blocked', message:'FastAPI devolvió un trazado incompleto.' });
        return;
      }
      const track = buildTrack(route.geometria?.coordinates ?? [route.llegada.coordinates]);
      if (!track.points.every(point => point.length===2 && point.every(Number.isFinite)) ||
        (route.estado === 'ok' && (track.total <= 0 || Math.abs(track.total-route.distancia_red_m)>Math.max(1,route.distancia_red_m*.02)))) {
        update({ ...value, stage:session.route ? 'retry' : 'blocked', message:'El trazado no supera la validación geométrica.' });
        return;
      }
      const startedAt = value.startedAt ?? Date.now();
      const next: NavigationSession = { ...value, stage:'active', route, track, version:value.version+1, startedAt,
        activeFrom:value.activeFrom ?? Date.now(), committedDistance:value.committedDistance+value.progress.travelled,
        recalculations:value.recalculations+(value.route ? 1 : 0), progress:emptyProgress(), minReading:fix.timestamp };
      update(next);
      if (!value.startedAt) actions.current.save(record(next));
    } catch {
      if (!fresh()) return;
      update({ ...current.current!, stage:session.route ? 'retry' : 'blocked',
        message:'No se pudo obtener una ruta de FastAPI. Puedes reintentar.' });
    } finally {
      if (flight.current === controller) flight.current = undefined;
    }
  }, [update]);

  const fix = gps.fix;
  useEffect(() => {
    const value = current.current;
    if (!value || value.owner !== scope.current || value.end) return;
    if (value.stage === 'preparing' || value.stage === 'resuming') {
      if (usableFix(fix)) void calculate(value,fix,value.stage === 'preparing' ? 'start' : 'resume');
      return;
    }
    if (!value.route || !value.track || !activelyTracking(value.stage) || flight.current) return;
    if (!usableFix(fix)) {
      if (value.stage !== 'signal' && value.stage !== 'retry' && value.stage !== 'outside') {
        update({ ...value, stage:'signal', progress:{ ...value.progress, deviation:undefined, arrival:undefined } });
      }
      return;
    }
    if (fix.timestamp < value.minReading) return;
    if (value.stage === 'signal' && value.progress.sample && fix.timestamp-value.progress.sample.timestamp > NAV.maxAgeMs &&
      recalculationAvailable(!!flight.current,value.lastRequest)) {
      void calculate({ ...value, stage:'resuming' },fix,'resume');
      return;
    }
    const next = advance(value.track,value.progress,fix,value.route.llegada.coordinates);
    if (next.status === 'unchanged') return;
    const nearRoute = next.progress.projection && next.progress.projection.separation <= NAV.onRouteM;
    if ((value.stage === 'retry' || value.stage === 'outside') && !nearRoute) {
      update({ ...value, progress:next.progress });
      return;
    }
    if (next.status === 'arrived') {
      current.current = { ...value, progress:next.progress };
      terminate('llegada_aproximada',true);
      return;
    }
    const stage = next.status === 'checking' || next.status === 'deviated' ? 'checking' :
      next.status === 'unstable' || next.status === 'ambiguous' ? 'signal' : next.status === 'near' ? 'near' : 'active';
    const updateValue: NavigationSession = { ...value, stage, activeFrom:value.activeFrom ?? Date.now(), message: next.status === 'ambiguous' ?
      'La posición es incierta entre tramos próximos.' : next.status === 'unstable' ? 'Se descartó un salto de posición.' : undefined,
      progress:next.progress };
    if (next.status === 'deviated' && recalculationAvailable(!!flight.current,value.lastRequest)) {
      void calculate(updateValue,fix,'reroute');
    } else update(updateValue);
  }, [fix, session?.stage, calculate, terminate, update]);

  const retry = useCallback(() => {
    const value = current.current;
    if (!value || value.owner !== scope.current || value.end) return;
    if (!value.route) {
      update({ ...value, stage:'preparing', minReading:Date.now()-NAV.maxAgeMs, message:undefined });
      actions.current.gps.request();
      return;
    }
    const reading = actions.current.gps.fix;
    if (usableFix(reading) && recalculationAvailable(!!flight.current,value.lastRequest)) void calculate(value,reading,'reroute');
    else if (!usableFix(reading)) resume();
    else update({ ...value, message:'Espera unos segundos antes de solicitar otro trazado.' });
  }, [calculate, resume, update]);

  const setFollow = useCallback((follow: boolean) => {
    const value = current.current;
    if (value && value.owner === scope.current && value.follow!==follow) update({ ...value, follow });
  }, [update]);

  return <NavigationContext.Provider value={{ session:session?.owner === owner ? session : undefined, start,
    pause:() => pauseSession(), resume, end:reason => terminate(reason ?? 'finalizada',true), retry, setFollow }}>
    {children}
  </NavigationContext.Provider>;
}

export function useNavigationSession() {
  const context = useContext(NavigationContext);
  if (!context) throw new Error('NavigationProvider no disponible');
  return context;
}
