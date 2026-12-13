import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import { CampusApiError } from '../../shared/services/http';
import { navigationApi } from './navigationService';
import { useGps } from './GpsProvider';
import { toMeasurement, type GpsFix } from './gpsModel';
import { acquisition, activeNavigationFix, advance, collectInitialFix, currentNavigationReply, emptyProgress, meters, NAV, project,
  recalculationAvailable, stableInitialFix, usableFix } from './navigationModel';
import { useCampus } from '../auth/session';
import { activeDuration, activelyTracking, exitNavigation, finishNavigation, prepareNavigation, preparedTrack, record, reusePreparedNavigation, stopped,
  type NavigationSession, type NavigationTarget, type PreparedStart } from './navigationSessionModel';

export { activeDuration, type NavigationSession, type NavigationTarget, type Stage } from './navigationSessionModel';

type Context = {
  session?: NavigationSession; start: (target: NavigationTarget, prepared?: PreparedStart) => boolean; pause: () => void; resume: () => void;
  end: (reason?: 'finalizada' | 'cancelada') => void; confirmArrival: () => void; dismiss: () => void;
  retry: () => void; setFollow: (enabled: boolean) => void; leaveScreen: (id: string) => void;
  updateOrigin: () => 'started' | 'waiting' | 'paused' | 'unavailable';
};
const NavigationContext = createContext<Context | null>(null);
export function NavigationProvider({ children }: PropsWithChildren) {
  const { account, activity, authPhase } = useCampus();
  const owner = account?.id ?? (authPhase === 'guest' ? 'guest' : 'closed');
  const scope = useRef(owner);
  scope.current = owner;
  const gps = useGps();
  const [session, setSession] = useState<NavigationSession>();
  const current = useRef<NavigationSession | undefined>(undefined);
  const flight = useRef<AbortController | undefined>(undefined);
  const acquisitionWindow = useRef<{ epoch: number; id: string; samples: (GpsFix & { accuracy: number })[]; attempts: number }>(undefined);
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
  const preparing = session?.stage === 'preparing' ? session : undefined;
  const preparingId = preparing?.id;
  const preparingSince = preparing?.minReading;
  useEffect(() => {
    if (preparingId === undefined || preparingSince === undefined) return;
    const timer = setTimeout(() => {
      const active = current.current;
      if (!active || active.id !== preparingId || active.stage !== 'preparing' || active.minReading !== preparingSince) return;
      cancelRequest();
      update({ ...active, stage:'blocked', message: active.message ??
        'No se obtuvo una posición estable. Acércate a un camino o elige un origen en el mapa.' });
    }, Math.max(0, preparingSince + acquisition.windowMs - Date.now()));
    return () => clearTimeout(timer);
  }, [preparingId, preparingSince, cancelRequest, update]);

  const terminate = useCallback((action: 'confirmArrival' | 'finish' | 'cancel', keep: boolean) => {
    const currentSession = current.current;
    if (!currentSession || currentSession.owner !== scope.current || currentSession.end) return;
    cancelRequest();
    const ended = finishNavigation(currentSession, action);
    if (!ended) {
      update();
      return;
    }
    update(keep ? ended : undefined);
    actions.current.save(record(ended));
  }, [cancelRequest, update]);

  const start = useCallback((target: NavigationTarget, prepared?: PreparedStart) => {
    if (owner === 'closed') return false;
    if (current.current && !current.current.end) terminate('cancel', false);
    cancelRequest();
    const initial = prepareNavigation(scope.current, target);
    const currentGps = actions.current.gps;
    const seeded = currentGps.status === 'ready' ? reusePreparedNavigation(initial, prepared, currentGps.fix) : undefined;
    const previewRoute = prepared && preparedTrack(target, prepared.route) ? prepared.route : undefined;
    update(seeded ?? { ...initial, previewRoute });
    if (seeded) actions.current.save(record(seeded));
    return true;
  }, [owner, terminate, cancelRequest, update]);

  const leaveScreen = useCallback((id: string) => {
    const result = exitNavigation(current.current, id, scope.current);
    if (!result) return;
    cancelRequest();
    update();
    if (result.history) actions.current.save(result.history);
  }, [cancelRequest, update]);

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
    update({ ...value, minReading:Date.now(), stage:value.route ? 'resuming' : 'preparing', suspended:false, message:undefined });
    if (!value.suspended) actions.current.gps.refresh();
  }, [cancelRequest, update]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') pauseSession(true);
      else if (current.current?.suspended) resume();
    });
    return () => subscription.remove();
  }, [pauseSession, resume]);

  const calculate = useCallback(async (session: NavigationSession, fix: GpsFix, kind: 'start' | 'resume' | 'reroute',
    recoveringConnection = false) => {
    if (flight.current || session.owner !== scope.current || !usableFix(fix) || fix.timestamp < session.minReading) return;
    const measurement = toMeasurement(fix);
    if (!measurement) return;
    const controller = new AbortController();
    flight.current = controller;
    const fresh = () => flight.current === controller && currentNavigationReply(current.current,session,scope.current,controller.signal);
    update({ ...session, stage:kind === 'reroute' ? 'recalculating' : session.stage, lastRequest:Date.now(),
      message:undefined, retryConnection:undefined });
    const previousTrack = session.track;
    const matched = previousTrack && kind === 'resume' ? project(previousTrack,fix.position,session.progress.at,18) : undefined;

    try {
      if (kind === 'resume' && matched?.nearby && matched.nearby.separation <= NAV.onRouteM && !matched.ambiguous) {
        const validation = await navigationApi.validatePosition(measurement,controller.signal);
        if (!fresh()) return;
        if (!validation.navegable) {
          const value = current.current!;
          update({ ...value, stage:validation.estado === 'fuera' ? 'outside' : 'retry',
            activeMs:activeDuration(value), activeFrom:undefined, message:validation.mensaje });
          return;
        }
        update({ ...current.current!, stage:'active', activeFrom:session.activeFrom ?? Date.now(),
          progress:{ ...session.progress, sample:fix, anchor:fix, deviation:undefined,
            arrival:undefined, reverse:0, next:undefined, motion:undefined, smoothed:fix.position } });
        return;
      }

      const route = await navigationApi.coordinateRoute(measurement,session.target.fid,controller.signal);
      if (!fresh()) return;
      const value = current.current!;
      const latest = actions.current.gps.fix;
      if (kind === 'start' && usableFix(latest) && meters(fix.position, latest.position) > Math.max(10, fix.accuracy)) {
        update({ ...value, message:'La posición cambió durante el cálculo. Estamos comprobando nuevas lecturas.' });
        return;
      }
      if (!('llegada' in route)) {
        if (kind === 'start' && route.validacion.estado === 'ambigua' &&
          (acquisitionWindow.current?.attempts ?? acquisition.attempts) < acquisition.attempts) {
          update({ ...value, message:'Hay varios caminos posibles. Estamos comprobando nuevas lecturas.' });
          return;
        }
        const stage = !session.route ? 'blocked' : route.validacion.estado === 'fuera' ? 'outside' : 'retry';
        update({ ...value, stage, message:route.estado === 'sin_ruta' ? 'La red no devuelve un recorrido para este destino.' : route.validacion.mensaje });
        return;
      }
      if (route.destino !== session.target.fid || (route.estado === 'ok' && !route.geometria?.coordinates.length)) {
        update({ ...value, stage:session.route ? 'retry' : 'blocked', message:'FastAPI devolvió un trazado incompleto.' });
        return;
      }
      const track = preparedTrack(session.target, route);
      if (!track) {
        update({ ...value, stage:session.route ? 'retry' : 'blocked', message:'El trazado no supera la validación geométrica.' });
        return;
      }
      const startedAt = value.startedAt ?? Date.now();
      const joining = route.distancia_conexion_m > NAV.onRouteM;
      const next: NavigationSession = { ...value, stage:'active', route, previewRoute:undefined, track, version:value.version+1, startedAt,
        activeFrom:value.activeFrom ?? Date.now(), committedDistance:value.committedDistance+value.progress.travelled,
        recalculations:value.recalculations+(value.route ? 1 : 0),
        progress:{ ...emptyProgress(), sample:fix, smoothed:fix.position,
          anchor:joining ? undefined : fix, joiningFrom:joining ? fix.position : undefined }, minReading:fix.timestamp };
      update(next);
      if (!value.startedAt) actions.current.save(record(next));
    } catch (error) {
      if (!fresh()) return;
      const temporary = error instanceof CampusApiError && (error.kind === 'network' || error.kind === 'timeout' ||
        error.kind === 'database' || [502, 503, 504].includes(error.status ?? 0));
      update({ ...current.current!, stage:session.route ? 'retry' : 'blocked',
        retryConnection: !!session.route && kind === 'reroute' && temporary && !recoveringConnection,
        message:session.route ? 'No pudimos actualizar la ruta. Puedes continuar con el trazado actual y reintentar al recuperar la conexión.' :
          'No se pudo calcular el recorrido. Comprueba la conexión y vuelve a intentarlo.' });
    } finally {
      if (flight.current === controller) flight.current = undefined;
    }
  }, [update]);

  const fix = gps.fix;
  useEffect(() => {
    const value = current.current;
    if (!value || value.owner !== scope.current || value.end) return;
    if (value.stage === 'preparing') {
      if (!activeNavigationFix(gps.status, fix, value.minReading)) return;
      let window = acquisitionWindow.current;
      if (!window || window.epoch !== value.minReading || window.id !== value.id) {
        window = { epoch: value.minReading, id: value.id, samples: [], attempts: 0 };
        acquisitionWindow.current = window;
      }
      const samples = collectInitialFix(window.samples, fix);
      if (samples === window.samples) return;
      window.samples = samples;
      const stable = stableInitialFix(samples);
      if (stable && !flight.current && window.attempts < acquisition.attempts &&
        (value.lastRequest === undefined || Date.now() - value.lastRequest >= acquisition.retryMs)) {
        window.attempts++;
        void calculate(value,stable,'start');
      }
      return;
    }
    if (value.stage === 'resuming') {
      if (activeNavigationFix(gps.status, fix, value.minReading)) void calculate(value,fix,'resume');
      return;
    }
    if (!value.route || !value.track || !activelyTracking(value.stage) || flight.current) return;
    if (gps.status !== 'tracking' || !usableFix(fix)) {
      if (value.stage !== 'signal' && value.stage !== 'retry' && value.stage !== 'outside') {
        update({ ...value, stage:'signal', progress:{ ...value.progress, deviation:undefined, arrival:undefined, motion:undefined } });
      }
      return;
    }
    if (fix.timestamp < value.minReading) return;
    const next = advance(value.track,value.progress,fix,value.route.llegada.coordinates);
    if (next.status === 'unchanged') return;
    const nearRoute = next.progress.projection && next.progress.projection.separation <= NAV.onRouteM;
    if ((value.stage === 'retry' || value.stage === 'outside') && !nearRoute) {
      const pending = { ...value, progress:next.progress };
      if (value.stage === 'retry' && value.retryConnection && next.status === 'deviated' &&
          recalculationAvailable(!!flight.current, value.lastRequest)) {
        void calculate(pending, fix, 'reroute', true);
      } else update(pending);
      return;
    }
    const stage = next.status === 'checking' || next.status === 'deviated' ? 'checking' :
      next.status === 'unstable' || next.status === 'ambiguous' ? 'signal' : next.status === 'near' ? 'near' : 'active';
    const updateValue: NavigationSession = { ...value, stage, activeFrom:value.activeFrom ?? Date.now(), message: next.status === 'ambiguous' ?
      'La posición es incierta entre tramos próximos.' : next.status === 'unstable' ? 'Se descartó un salto de posición.' : undefined,
      progress:next.progress, retryConnection:undefined };
    if (next.status === 'deviated' && recalculationAvailable(!!flight.current,value.lastRequest)) {
      void calculate(updateValue,fix,'reroute');
    } else update(updateValue);
  }, [fix, gps.status, session?.stage, calculate, update]);

  const retry = useCallback(() => {
    const value = current.current;
    if (!value || value.owner !== scope.current || value.end) return;
    if (!value.route) {
      update({ ...value, stage:'preparing', minReading:Date.now(), lastRequest:undefined, message:undefined });
      actions.current.gps.request();
      return;
    }
    const { fix: reading, status } = actions.current.gps;
    if (!activeNavigationFix(status, reading, value.minReading)) resume();
    else if (recalculationAvailable(!!flight.current,value.lastRequest)) void calculate(value,reading,'reroute');
    else update({ ...value, message:'Espera unos segundos antes de solicitar otro trazado.' });
  }, [calculate, resume, update]);

  const updateOrigin = useCallback(() => {
    const value = current.current;
    if (!value?.route || value.end || value.owner !== scope.current) return 'unavailable';
    if (value.stage === 'paused') return 'paused';
    if (!activelyTracking(value.stage) || !recalculationAvailable(!!flight.current, value.lastRequest)) return 'waiting';
    const { fix: reading, status } = actions.current.gps;
    if (!activeNavigationFix(status, reading, value.minReading)) return 'unavailable';
    void calculate(value, reading, 'reroute');
    return 'started';
  }, [calculate]);

  const setFollow = useCallback((follow: boolean) => {
    const value = current.current;
    if (value && value.owner === scope.current && value.follow!==follow) update({ ...value, follow });
  }, [update]);

  return <NavigationContext.Provider value={{ session:session?.owner === owner ? session : undefined, start,
    pause:() => pauseSession(), resume, end:reason => terminate(reason === 'cancelada' ? 'cancel' : 'finish',true),
    confirmArrival:() => terminate('confirmArrival',true),
    dismiss:() => { if (current.current?.owner === scope.current && current.current.end) update(); },
    retry, setFollow, leaveScreen, updateOrigin }}>
    {children}
  </NavigationContext.Provider>;
}

export function useNavigationSession() {
  const context = useContext(NavigationContext);
  if (!context) throw new Error('NavigationProvider no disponible');
  return context;
}
