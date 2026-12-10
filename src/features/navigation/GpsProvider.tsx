import { useCampusDialog } from '../../shared/components/CampusDialog';
import { useFocusEffect } from 'expo-router';
import * as Location from 'expo-location';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AppState, Linking } from 'react-native';
import { runGpsObserver, type State, type Status } from './gpsObserver';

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
  const showDialog = useCampusDialog();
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

  const run = useCallback((prompt: boolean, navigation = false) => {
    control.current?.stop();
    return runGpsObserver({ prompt, navigation, current: () => stateRef.current, publish,
      diagnostic: setDiagnostic, install: cleanup => { control.current = cleanup; } });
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
      showDialog('Usar ubicación durante el uso', 'CampusIA usa tu ubicación para orientarte y calcular rutas dentro del campus.', [
        { text: 'Elegir más tarde', style: 'cancel' },
        { text: 'Continuar', onPress: () => { void run(true, navigating); } },
      ]);
    } else refresh();
  }, [refresh, navigating, run, showDialog]);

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
