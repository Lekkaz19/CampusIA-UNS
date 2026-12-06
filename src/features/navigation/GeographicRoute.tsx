import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { campusApi } from '../../shared/services/campus';
import type { Location, Position, WalkingRoute } from '../../shared/services/campus';
import { useCampusResource } from '../../shared/hooks/useCampusResource';
import { useScreenTiming } from '../../shared/hooks/useScreenTiming';
import { buildingIds, locationEntry, locationName } from '../catalog/catalogEntry';
import { useGps, useGpsWhileFocused } from './GpsProvider';
import { GPS, initialManualOrigin, quality, separation as distanceBetween, toMeasurement, type GpsFix, type GpsMeasurement } from './gpsModel';
import { canStartNavigation, usableFix } from './navigationModel';
import { useNavigationSession } from './NavigationProvider';
import { useCampus } from '../auth/session';
import { ActivityFeedback } from '../profile/ActivityFeedback';
import { RequestFeedback } from '../catalog/CatalogUI';
import { Button, colors, Empty, styles as ui } from '../../shared/components/CampusUI';
import { GeographicMap } from '../map/GeographicMap';
import { OriginPicker } from './OriginPicker';

const locationsRequest = (_key: string, signal: AbortSignal) => campusApi.locations(signal);
const METERS_PER_MINUTE = 78;
const PREVIEW_FRAMES = 32;
const NO_LOCATIONS: Location[] = [];

function routeRequest(key: string, signal: AbortSignal) {
  const [origin, destination] = key.split(':').map(Number);
  return campusApi.route(origin, destination, signal);
}

function coordinateRequest(key: string, signal: AbortSignal) {
  const { measurement, destination } = JSON.parse(key) as { measurement: GpsMeasurement; destination: number };
  return campusApi.coordinateRoute(measurement, destination, signal);
}

export function GeographicRoute({ fid, initialOrigin, ficha, forceGps = false }: { fid: number; initialOrigin?: number; ficha?: string; forceGps?: boolean }) {
  const { manualOrigin, chooseOrigin, useAutomaticOrigin, rememberCatalogRoute, rememberGpsRoute } = useCampus();
  const gps = useGps();
  const latestGps = useRef(gps);
  latestGps.current = gps;
  const flight = useRef<AbortController | undefined>(undefined);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string>();
  const navigation = useNavigationSession();
  useGpsWhileFocused();
  const device = gps.fix && quality(gps.fix) !== 'stale' ? gps.fix : undefined;
  const [capture, setCapture] = useState<{ measurement: GpsMeasurement; destination: number }>();
  const [destinationFid, setDestinationFid] = useState(fid);
  const [selectedOrigin, setSelectedOrigin] = useState(initialManualOrigin(initialOrigin, manualOrigin, forceGps));
  const locations = useCampusResource('locations', locationsRequest);
  const entries = locations.status === 'success' ? locations.data : NO_LOCATIONS;
  const destination = entries.find(location => location.fid === destinationFid);
  useEffect(() => () => { flight.current?.abort(); flight.current = undefined; }, [destinationFid, selectedOrigin]);
  useEffect(() => { setStarting(false); setStartError(undefined); }, [destinationFid, selectedOrigin]);
  const live = canStartNavigation(gps.status, gps.fix, !!destination?.ruta_disponible) && !startError;
  const origin = entries.find(location => location.fid === selectedOrigin && location.ruta_disponible);
  const routeKey = origin && destination?.ruta_disponible ? origin.fid + ':' + destinationFid : undefined;
  const route = useCampusResource(routeKey, routeRequest);
  useEffect(() => {
    if (selectedOrigin || !destination?.ruta_disponible || capture?.destination === destinationFid || !gps.approved || gps.status !== 'ready') return;
    if (Date.now() - Date.parse(gps.approved.medido) <= GPS.maxAge) {
      setCapture({ measurement: gps.approved, destination: destinationFid });
    }
  }, [selectedOrigin, destination?.ruta_disponible, destinationFid, gps.approved, gps.status, capture?.destination]);
  const gpsKey = !selectedOrigin && capture && capture.destination === destinationFid ? JSON.stringify(capture) : undefined;
  const coordinate = useCampusResource(gpsKey, coordinateRequest);
  const gpsRoute = coordinate.status === 'success' ? coordinate.data : undefined;
  const room = buildingIds(ficha);
  const detail = useCampusResource(room?.building, campusApi.building);
  const roomName = destinationFid === fid && detail.status === 'success'
    && detail.data.edificio.ubicaciones_fid.includes(fid)
    ? detail.data.ambientes.find(item => item.id === room?.room)?.nombre : undefined;
  function startNavigation() {
    if (!live || starting || !destination) return;
    const target = { fid: destination.fid, name: roomName ?? locationName(destination), ficha: roomName ? ficha : undefined };
    async function begin() {
      const current = latestGps.current;
      const fix = current.fix;
      const measurement = usableFix(fix) && toMeasurement(fix);
      if (!measurement || current.status !== 'ready') {
        setStartError('Actualiza tu ubicación antes de iniciar la navegación.');
        return;
      }
      if (flight.current) return;
      const controller = new AbortController();
      flight.current = controller;
      setStarting(true);
      setStartError(undefined);
      try {
        const reply = await campusApi.coordinateRoute(measurement, target.fid, controller.signal);
        if (controller.signal.aborted) return;
        if (!('llegada' in reply)) {
          setStartError(reply.estado === 'sin_ruta' ? 'No hay recorrido desde tu posición actual.' : reply.validacion.mensaje);
          return;
        }
        const latest = latestGps.current.fix;
        if (!usableFix(latest) || !['ready', 'validating'].includes(latestGps.current.status) ||
          distanceBetween([measurement.longitud, measurement.latitud], latest.position) > 15) {
          setStartError('Tu posición cambió durante el cálculo. Vuelve a intentarlo.');
          return;
        }
        if (navigation.start(target, reply)) router.push('/navigation');
        else setStartError('No se pudo iniciar con el trazado recibido. Vuelve a intentarlo.');
      } catch (error) {
        if (!controller.signal.aborted) setStartError(error instanceof Error ? error.message : 'Error al consultar FastAPI.');
      } finally {
        if (flight.current === controller) { flight.current = undefined; setStarting(false); }
      }
    }
    const different = origin && gps.fix && origin.geometria &&
      distanceBetween(origin.geometria.coordinates, gps.fix.position) > Math.max(12, gps.fix.accuracy ?? 0);
    if (different || (navigation.session && !navigation.session.end)) {
      Alert.alert('¿Iniciar desde tu ubicación?', [
        origin ? 'Origen seleccionado: ' + locationName(origin) : undefined,
        'Nuevo origen: Mi ubicación actual', 'Destino: ' + target.name,
      ].filter(Boolean).join('\n'), [
        { text: 'Conservar vista previa', style: 'cancel' },
        { text: 'Iniciar desde mi ubicación', onPress: () => { void begin(); } },
      ]);
    } else void begin();
  }
  const status = startError ?? (live ? 'Ubicación disponible. Puedes navegar desde tu posición actual.' :
    gps.status === 'ready' ? 'Necesitamos una medición GPS reciente para iniciar.' : gps.message);
  const navigationButton = <Button label={starting ? 'Verificando recorrido…' : 'Iniciar navegación'} icon="navigate-outline"
    disabled={!live || starting} compact onPress={startNavigation} />;
  const retryGps = gps.status !== 'outside' && (!live || startError) ? <Button
    label={gps.status === 'blocked' ? 'Abrir Ajustes' : gps.status === 'backendError' ? 'Reintentar conexión' :
      ['unknown', 'disabled', 'denied'].includes(gps.status) ? 'Activar ubicación' : 'Reintentar GPS'}
    compact secondary onPress={() => { setStartError(undefined); gps.request(); }} /> : null;
  const result = route.status === 'success' ? route.data : undefined;
  useScreenTiming('Ruta · desde elegir origen hasta recibir trazado', !!result, routeKey ?? null);

  function useGpsOrigin() {
    useAutomaticOrigin();
    setSelectedOrigin(undefined);
    setCapture(undefined);
    if (gps.status !== 'ready') gps.request();
  }

  const picker = destination?.ruta_disponible ? <OriginPicker locations={entries} origin={origin} label={origin || gpsRoute?.estado === 'ok' ? 'Cambiar origen' : undefined}
    onGps={useGpsOrigin} onSelect={id => {
      setCapture(undefined);
      setSelectedOrigin(id);
      chooseOrigin(id);
    }} /> : null;

  const destinationPicker = entries.length ? <OriginPicker locations={entries} mode="destination" origin={destination}
    onSelect={id => { setCapture(undefined); setDestinationFid(id); }} /> : null;

  if (result?.estado === 'ok' && destination && origin) {
    return <RoutePreview key={routeKey} result={result} origin={origin} destination={destination} originPicker={picker} destinationPicker={destinationPicker} roomName={roomName} navigationButton={navigationButton} gpsMessage={status} device={live ? device : undefined} canNavigate={live} retryGps={retryGps} onStart={() =>
      rememberCatalogRoute(locationEntry(destination), origin.fid, locationName(origin), result.distancia_m)} />;
  }

  if (gpsRoute?.estado === 'ok' && destination) {
    return <RoutePreview key={gpsKey} result={{ geometria: gpsRoute.geometria, distancia_m: gpsRoute.distancia_red_m }}
      device={device} gpsStart={gpsRoute.origen_gps.coordinates} networkPoint={gpsRoute.validacion.conexion?.punto.coordinates}
      separation={gpsRoute.distancia_conexion_m} duration={gpsRoute.tiempo_estimado_min}
      gpsMessage={status} destination={destination} navigationButton={navigationButton} canNavigate={live} retryGps={retryGps}
      originPicker={picker} destinationPicker={destinationPicker} roomName={roomName}
      onStart={() => rememberGpsRoute(locationEntry(destination), gpsRoute.distancia_red_m)} />;
  }

  return <SafeAreaView edges={['left', 'right', 'bottom']} style={local.screen}>
    {destination?.geometria && <GeographicMap key={destination.fid} locations={NO_LOCATIONS}
      campusLocations={[destination]} destination={destination} device={device}
      arrival={gpsRoute?.estado === 'mismo_nodo' ? gpsRoute.llegada.coordinates : undefined}
      gpsStart={gpsRoute?.estado === 'mismo_nodo' ? gpsRoute.origen_gps.coordinates : undefined}
      networkPoint={gpsRoute?.estado === 'mismo_nodo' ? gpsRoute.validacion.conexion?.punto.coordinates : undefined} />}
    <ScrollView style={destination?.geometria ? local.card : undefined} contentContainerStyle={local.fallback} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={local.title}>{roomName ?? (destination ? locationName(destination) : 'Ruta peatonal')}</Text>
      {roomName && destination && <Text style={ui.meta}>Llegada exterior aproximada · {locationName(destination)}</Text>}
      {!roomName && destination?.categoria && <Text style={ui.meta}>{destination.categoria}</Text>}
      {origin && <Text style={ui.meta}>Origen manual · {locationName(origin)}</Text>}
      <View style={local.actions}>{picker}{destinationPicker}</View>
      {destination?.ruta_disponible && <><Text accessibilityLiveRegion="polite" style={ui.meta}>{status}</Text>{navigationButton}{retryGps}</>}
      <RequestFeedback resource={locations} label="Cargando posibles puntos de partida…" />
      <RequestFeedback resource={route} label="Calculando el recorrido…" />
      {locations.status === 'success' && !destination && <Empty title="Destino inexistente"
        detail="El catálogo del campus no contiene esa ubicación." />}
      {destination && !destination.ruta_disponible &&
        <Empty title="Ruta no disponible" detail="Todavía no hay un recorrido peatonal para este destino." />}
      <RequestFeedback resource={coordinate} label="Calculando desde tu ubicación…" />
      {destination?.ruta_disponible && !origin && <>
        <Text style={ui.meta}>{gpsRoute?.estado === 'origen_no_apto' ? gpsRoute.validacion.mensaje : gps.message}</Text>
        <Button label={gps.status === 'blocked' ? 'Abrir Ajustes' : gps.status === 'disabled' ? 'Activar ubicación' :
          gps.status === 'unknown' || gps.status === 'denied' ? 'Usar mi ubicación' : 'Reintentar ubicación'}
          icon="locate-outline" compact secondary onPress={() => {
            if (gps.status === 'ready') { setCapture(undefined); gps.refresh(); }
            else useGpsOrigin();
          }} />
      </>}
      {gpsRoute?.estado === 'mismo_nodo' && <Empty title="Estás en el punto de llegada exterior"
        detail="La distancia sobre la red es 0 m. La llegada al lugar sigue siendo aproximada." />}
      {gpsRoute?.estado === 'sin_ruta' && <Empty title="Sin recorrido disponible"
        detail="Acércate a otro camino o usa un origen manual." />}
      {result?.estado === 'nodo_compartido' && <Empty title="Mismo punto de llegada"
        detail="Las dos ubicaciones comparten un punto de llegada aproximado. El recorrido peatonal es de 0 m." />}
      {result?.estado === 'mismo_destino' && <Empty title="El origen coincide con el destino"
        detail="Selecciona un punto de partida distinto." />}
    </ScrollView>
  </SafeAreaView>;
}

function interpolate(points: Position[], prefix: number[], fraction: number): Position | undefined {
  if (points.length < 2) return points[0];
  const target = prefix[prefix.length - 1] * fraction;
  const index = Math.max(1, prefix.findIndex(distance => distance >= target));
  const start = points[index - 1];
  const end = points[index];
  const weight = (target - prefix[index - 1]) / (prefix[index] - prefix[index - 1] || 1);
  return [start[0] + (end[0] - start[0]) * weight, start[1] + (end[1] - start[1]) * weight];
}

function RoutePreview({ result, origin, destination, originPicker, destinationPicker, roomName, onStart, navigationButton, canNavigate, retryGps,
  device, gpsStart, networkPoint, separation, duration, gpsMessage }: {
  result: Pick<WalkingRoute, 'geometria' | 'distancia_m'>; origin?: Location; destination: Location;
  originPicker: React.ReactNode; destinationPicker: React.ReactNode; roomName?: string; onStart: () => void;
  navigationButton: React.ReactNode; retryGps: React.ReactNode; canNavigate: boolean;
  device?: GpsFix; gpsStart?: Position; networkPoint?: Position; separation?: number; duration?: number; gpsMessage?: string;
}) {
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const finished = frame === PREVIEW_FRAMES;
  const path = result.geometria?.coordinates;
  const prefix = useMemo(() => {
    const sums = [0];
    for (let i = 1; path && i < path.length; i++) {
      const [a, b] = path[i - 1];
      const [c, d] = path[i];
      sums.push(sums[i - 1] + Math.hypot((c - a) * Math.cos(b * Math.PI / 180), d - b));
    }
    return sums;
  }, [path]);

  useEffect(() => {
    if (!playing || finished) return;
    const timer = setTimeout(() => setFrame(value => value + 1), 200);
    return () => clearTimeout(timer);
  }, [playing, finished, frame]);

  function toggle() {
    if (finished) {
      setFrame(0);
      setPlaying(true);
      return;
    }
    if (!started) onStart();
    setStarted(true);
    setPlaying(value => !value);
  }

  const preview = started && path ? interpolate(path, prefix, frame / PREVIEW_FRAMES) : undefined;
  const distance = result.distancia_m.toLocaleString('es-PE', { maximumFractionDigits: 2 });
  const minutes = Math.max(1, Math.round(duration ?? result.distancia_m / METERS_PER_MINUTE));

  return <SafeAreaView edges={['left', 'right', 'bottom']} style={local.screen}>
    <GeographicMap locations={NO_LOCATIONS} origin={origin} destination={destination} route={result.geometria} preview={preview}
      device={device} gpsStart={gpsStart} networkPoint={networkPoint} />
    <View style={local.card}>
      <ScrollView contentContainerStyle={local.information} keyboardShouldPersistTaps="handled">
        <View style={local.totals}>
          <Text accessibilityRole="header" style={local.duration}>{minutes} min a pie</Text>
          <Text style={local.distance}>{distance} m</Text>
        </View>
        <Text style={local.destination}>{roomName ?? locationName(destination)}</Text>
        {roomName && <Text style={ui.meta}>Llegada exterior · {locationName(destination)}</Text>}
        <Text style={ui.meta}>{origin ? 'Origen manual · ' + locationName(origin) : 'Origen · Mi ubicación'} · Llegada aproximada</Text>
        {separation !== undefined && <Text style={ui.meta}>
          Conexión aproximada a la red: {separation.toLocaleString('es-PE')} m. La línea punteada indica cercanía y puede cruzar obstáculos.
        </Text>}
        {!!gpsMessage && <Text accessibilityLiveRegion="polite" style={ui.meta}>{gpsMessage}</Text>}
        {canNavigate && navigationButton}
        <View style={local.actions}>
          <Button label={finished ? 'Repetir vista previa' : playing ? 'Pausar' : started ? 'Reanudar' : 'Iniciar vista previa'}
            icon={playing && !finished ? 'pause-outline' : 'walk-outline'} onPress={toggle} compact secondary={canNavigate} />
          {started && <Button label="Finalizar" icon="stop-outline" secondary compact onPress={() => {
            setPlaying(false);
            setStarted(false);
            setFrame(0);
          }} />}
        </View>
        {!canNavigate && navigationButton}
        {retryGps}
        <View style={local.actions}>{originPicker}{destinationPicker}</View>
        <ActivityFeedback />
        <Text style={ui.meta}>{finished ? 'Vista previa completada.' : 'Vista previa animada del trazado.'}</Text>
      </ScrollView>
    </View>
  </SafeAreaView>;
}

const local = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  fallback: { padding: 16, gap: 9 },
  card: { maxHeight: '48%', backgroundColor: colors.white, borderTopColor: colors.border, borderTopWidth: 1 },
  information: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, gap: 5 },
  totals: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  title: { fontSize: 23, color: colors.text, fontWeight: '900' },
  duration: { fontSize: 23, color: colors.navy, fontWeight: '900' },
  distance: { fontSize: 15, color: colors.muted, fontWeight: '700' },
  destination: { color: colors.text, fontWeight: '800', fontSize: 15 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, paddingTop: 4 },
});
