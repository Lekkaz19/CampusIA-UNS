import { useFocusEffect } from 'expo-router';
import * as Location from 'expo-location';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { Alert, AppState, Linking } from 'react-native';
import { campusApi } from '../../shared/services/campus';
import { NAV } from './navigationModel';
import { GPS, permissionStage, quality, separation, toMeasurement, type GpsFix, type GpsMeasurement, type GpsValidation } from './gpsModel';

type Status = 'unknown' | 'denied' | 'blocked' | 'disabled' | 'acquiring' | 'imprecise' | 'stale'
  | 'validating' | 'tracking' | 'ready' | 'outside' | 'disconnected' | 'ambiguous' | 'locationError' | 'backendError';
type State = { status: Status; fix?: GpsFix; approved?: GpsMeasurement; validation?: GpsValidation;
  permission?: Location.PermissionStatus; services?: boolean };
const messages: Record<Status, string> = {
  unknown: 'Usa tu ubicación para calcular rutas dentro del campus.', denied: 'Permiso denegado. Puedes elegir un origen manual.',
  blocked: 'Permiso bloqueado. Puedes habilitarlo en Ajustes o usar un origen manual.',
  disabled: 'Los servicios de ubicación están desactivados.', acquiring: 'Obteniendo ubicación…',
  imprecise: 'La señal aún no es suficientemente precisa.', stale: 'La ubicación se desactualizó. Vuelve a intentarlo.',
  tracking: 'Ubicación disponible', validating: 'Verificando conexión con la red peatonal…', ready: 'Ubicación apta · Cobertura referencial',
  outside: 'Estás fuera del área de navegación del Campus I.', disconnected: 'Acércate a un camino del campus o usa un origen manual.',
  ambiguous: 'Hay varios caminos posibles. Acércate a uno o usa un origen manual.',
  locationError: 'No se pudo obtener la ubicación. Puedes reintentar.',
  backendError: 'No se pudo conectar con FastAPI para validar la ubicación.',
};

type Context = State & { samples?: number; sampleInterval?: number; message: string; watch: (mode?: 'navigation') => () => void; request: () => void; refresh: () => void };
const GpsContext = createContext<Context | null>(null);

export function GpsProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<State>({ status: 'unknown' });
  const [diagnostic, setDiagnostic] = useState<{ samples?: number; sampleInterval?: number }>({});
  const [watchers, setWatchers] = useState(0);
  const [navigationWatchers, setNavigationWatchers] = useState(0);
  const navigating = navigationWatchers > 0;
  const [foreground, setForeground] = useState(AppState.currentState === null || AppState.currentState === 'active');
  const control = useRef<{ stop: () => void } | null>(null);
  const stateRef = useRef(state);
  const watch = useCallback((mode?: 'navigation') => {
    const counter = mode === 'navigation' ? setNavigationWatchers : setWatchers;
    counter(count => count + 1);
    return () => counter(count => Math.max(0, count - 1));
  }, []);
  const publish = useCallback((next: State) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const run = useCallback(async (prompt: boolean, navigation = false) => {
    control.current?.stop();
    let cancelled = false;
    let subscription: Location.LocationSubscription | undefined;
    let request: AbortController | undefined;
    let expiration: ReturnType<typeof setTimeout> | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let lastSent: { fix: GpsFix; time: number } | undefined;
    let newest = 0;
    let samples = 0;
    let previousFix: GpsFix | undefined;
    const maximumAge = navigation ? NAV.maxAgeMs : GPS.maxAge;
    const initial: State = { status: 'acquiring' };
    const cleanup = { stop: () => {
      cancelled = true;
      subscription?.remove();
      request?.abort();
      clearTimeout(expiration);
      clearTimeout(timeout);
    } };
    control.current = cleanup;
    publish(initial);
    setDiagnostic({});

    async function receive(location: Location.LocationObject, fromWatch = false) {
      if (cancelled || location.timestamp <= newest) return;
      const { latitude, longitude, accuracy, altitude, altitudeAccuracy, speed, heading } = location.coords;
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
      if (location.timestamp > Date.now() + 8000) return;
      const fix: GpsFix = { position: [longitude, latitude], timestamp: location.timestamp, accuracy, altitude,
        altitudeAccuracy, speed, heading };
      if (navigation && previousFix && fix.timestamp - previousFix.timestamp < 1200 &&
        separation(fix.position, previousFix.position) < NAV.distanceIntervalM) return;
      if (navigation && fromWatch && __DEV__) {
        samples += 1;
        setDiagnostic({ samples, sampleInterval: samples > 1 && previousFix ? fix.timestamp - previousFix.timestamp : undefined });
      }
      previousFix = fix;
      newest = location.timestamp;
      clearTimeout(timeout);
      clearTimeout(expiration);
      const facts = { fix, permission: initial.permission, services: true };
      const signalQuality = Date.now() - fix.timestamp > maximumAge ? 'stale' : quality(fix);
      if (signalQuality !== 'fresh') {
        request?.abort();
        lastSent = undefined;
        publish({ ...facts, status: signalQuality });
        return;
      }
      expiration = setTimeout(() => {
        if (cancelled) return;
        request?.abort();
        lastSent = undefined;
        publish({ ...facts, status: 'stale' });
        // Si el usuario sigue quieto, el umbral de movimiento puede evitar nuevas entregas del observador.
        if (!navigation) void Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).then(receive).catch(() => undefined);
      }, Math.max(0, maximumAge - (Date.now() - fix.timestamp)));
      if (navigation) { publish({ ...facts, status: 'tracking' }); return; }
      const now = Date.now();
      if (lastSent && (now - lastSent.time < GPS.minInterval ||
        (now - lastSent.time < GPS.refresh && separation(lastSent.fix.position, fix.position) < GPS.displacement))) {
        publish({ ...stateRef.current, ...facts });
        return;
      }
      const measurement = toMeasurement(fix);
      if (!measurement) return;
      lastSent = { fix, time: now };
      request?.abort();
      const pending = new AbortController();
      request = pending;
      publish({ ...facts, status: 'validating' });
      try {
        const validation = await campusApi.validatePosition(measurement, pending.signal);
        if (cancelled || pending.signal.aborted) return;
        const status: Status = { apto: 'ready', fuera: 'outside', sin_conexion: 'disconnected', ambigua: 'ambiguous',
          imprecisa: 'imprecise', desactualizada: 'stale', fecha_futura: 'stale' }[validation.estado] as Status;
        publish({ ...stateRef.current, status, validation, approved: validation.navegable ? measurement : undefined });
      } catch {
        if (!cancelled && !pending.signal.aborted) publish({ ...stateRef.current, status: 'backendError', approved: undefined });
      }
    }

    try {
      let permission = await Location.getForegroundPermissionsAsync();
      if (cancelled) return;
      if (prompt && !permission.granted && permission.canAskAgain) permission = await Location.requestForegroundPermissionsAsync();
      if (cancelled) return;
      const status = permissionStage(permission.status, permission.granted, permission.canAskAgain);
      if (status !== 'granted') {
        publish({ status, permission: permission.status });
        return;
      }
      initial.permission = permission.status;
      const services = await Location.hasServicesEnabledAsync();
      if (cancelled) return;
      if (!services) {
        publish({ status: 'disabled', permission: permission.status, services });
        return;
      }
      publish({ status: 'acquiring', permission: permission.status, services });
      timeout = setTimeout(() => {
        if (!cancelled && !newest) publish({ status: 'locationError', permission: permission.status, services });
      }, GPS.timeout);
      const last = await Location.getLastKnownPositionAsync({ maxAge: maximumAge, requiredAccuracy: GPS.accuracy }).catch(() => null);
      if (cancelled) return;
      if (last) void receive(last);
      const active = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High,
        timeInterval: navigation ? NAV.intervalMs : GPS.watchInterval, distanceInterval: navigation ? 0 : GPS.watchDistance }, location => { void receive(location, true); }, () => {
        if (cancelled) return;
        request?.abort();
        publish({ status: 'locationError', permission: permission.status, services });
      });
      if (cancelled) active.remove();
      else subscription = active;
    } catch {
      if (!cancelled) publish({ status: 'locationError', permission: initial.permission });
    }
  }, [publish]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', value => {
      const active = value === 'active';
      if (!active) {
        control.current?.stop();
        const previous = stateRef.current;
        if (previous.fix || previous.approved) publish({ status: 'stale', permission: previous.permission, services: previous.services });
      }
      setForeground(active);
    });
    return () => sub.remove();
  }, [publish]);
  const needed = foreground && (watchers > 0 || navigating);
  useEffect(() => {
    if (!needed) return;
    void run(false, navigating);
    return () => control.current?.stop();
  }, [needed, navigating, run]);

  const refresh = useCallback(() => { if (foreground) void run(false, navigating); }, [foreground, navigating, run]);
  const request = useCallback(() => {
    if (stateRef.current.status === 'blocked') { void Linking.openSettings().catch(() => undefined); return; }
    if (stateRef.current.status === 'disabled') {
      void Location.enableNetworkProviderAsync().then(() => run(false, navigating)).catch(() => Linking.openSettings().catch(() => undefined));
      return;
    }
    if (stateRef.current.status === 'unknown' || stateRef.current.status === 'denied') {
      Alert.alert('Usar ubicación durante el uso', 'CampusIA usa tu ubicación para orientarte y calcular rutas dentro del campus.', [
        { text: 'Elegir más tarde', style: 'cancel' },
        { text: 'Continuar', onPress: () => { void run(true, navigating); } },
      ]);
    } else refresh();
  }, [refresh, navigating, run]);

  const access = state.status === 'ready' && state.validation?.acceso?.nombre;
  const message = access ? 'Cerca de ' + access + ' · Cobertura referencial' : messages[state.status];
  return <GpsContext.Provider value={{ ...state, ...diagnostic, message, watch, request, refresh }}>{children}</GpsContext.Provider>;
}

export function useGps() {
  const gps = useContext(GpsContext);
  if (!gps) throw new Error('GpsProvider no disponible');
  return gps;
}

export function useGpsWhileFocused(enabled = true) {
  const { watch } = useGps();
  useFocusEffect(useCallback(() => enabled ? watch() : undefined, [enabled, watch]));
}
