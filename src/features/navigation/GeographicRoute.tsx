import { themed, useAppearance } from '../../shared/theme/AppearanceProvider';
import { useCampusDialog } from '../../shared/components/CampusDialog';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { campusApi } from '../../shared/services/campus';
import type { Location, Position, WalkingRoute } from '../../shared/services/campus';
import { useCampusResource } from '../../shared/hooks/useCampusResource';
import { useScreenTiming } from '../../shared/hooks/useScreenTiming';
import { buildingIds, locationName } from '../catalog/catalogEntry';
import { useGps, useGpsWhileFocused } from './GpsProvider';
import { initialManualOrigin, nextRouteMeasurement, quality, separation as distanceBetween, type GpsFix, type GpsMeasurement } from './gpsModel';
import { canStartNavigation } from './navigationModel';
import { useNavigationSession } from './NavigationProvider';
import { useCampus } from '../auth/session';
import { ActivityFeedback } from '../profile/ActivityFeedback';
import { RequestFeedback } from '../catalog/CatalogUI';
import { Button, Chip, Empty, useCampusStyles } from '../../shared/components/CampusUI';

import { GeographicMap } from '../map/GeographicMap';
import { OriginPicker } from './OriginPicker';
import { BottomSheet } from '../../shared/components/OverlayControls';
import { NavigationOption } from './NavigationOption';
import { TextAction } from '../../shared/components/WorkspaceUI';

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

export function GeographicRoute({ fid, initialOrigin, ficha, forceGps = false, selectMapOrigin = false }: { fid: number; initialOrigin?: number; ficha?: string; forceGps?: boolean; selectMapOrigin?: boolean }) {
  const theme = useAppearance();
  const local = localFor(theme);
  const ui = useCampusStyles();
  const showDialog = useCampusDialog();
  const { manualOrigin, chooseOrigin, useAutomaticOrigin } = useCampus();
  const gps = useGps();
  const starting = useRef(false);
  useFocusEffect(useCallback(() => { starting.current = false; }, []));
  const navigation = useNavigationSession();
  useGpsWhileFocused();
  const device = gps.fix && quality(gps.fix) !== 'stale' ? gps.fix : undefined;
  const [capture, setCapture] = useState<{ measurement: GpsMeasurement; destination: number }>();
  const [destinationFid, setDestinationFid] = useState(fid);
  const [selectedOrigin, setSelectedOrigin] = useState(initialManualOrigin(initialOrigin, manualOrigin, forceGps));
  const [selector, setSelector] = useState<'origin' | 'destination'>();
  const [chooseOnMap, setChooseOnMap] = useState(selectMapOrigin);
  const locations = useCampusResource('locations', locationsRequest);
  const entries = locations.status === 'success' ? locations.data : NO_LOCATIONS;
  const destination = entries.find(location => location.fid === destinationFid);
  const live = canStartNavigation(gps.status, gps.fix, !!destination?.ruta_disponible);
  const origin = entries.find(location => location.fid === selectedOrigin && location.ruta_disponible);
  const sameOrigin = !!destination && selectedOrigin === destinationFid;
  const routeKey = origin && destination?.ruta_disponible && !sameOrigin ? origin.fid + ':' + destinationFid : undefined;
  const route = useCampusResource(routeKey, routeRequest);
  const gpsKey = !selectedOrigin && capture && capture.destination === destinationFid ? JSON.stringify(capture) : undefined;
  const coordinate = useCampusResource(gpsKey, coordinateRequest);
  const gpsRoute = coordinate.status === 'success' ? coordinate.data : undefined;
  const captured = capture?.destination === destinationFid ? capture.measurement : undefined;
  useEffect(() => {
    if (selectedOrigin !== undefined || !destination?.ruta_disponible || gps.status !== 'ready') return;
    const measurement = nextRouteMeasurement(gps.approved, captured, gpsRoute);
    if (measurement) setCapture({ measurement, destination: destinationFid });
  }, [selectedOrigin, destination?.ruta_disponible, destinationFid, gps.approved, gps.status, captured, gpsRoute]);
  const gpsRejected = gpsRoute?.estado === 'origen_no_apto' || gpsRoute?.estado === 'sin_ruta';
  const canNavigate = !sameOrigin && live && (selectedOrigin !== undefined ||
    (!gpsRejected && coordinate.status !== 'error' &&
      (gps.status !== 'ready' || gpsRoute?.estado === 'ok' || gpsRoute?.estado === 'mismo_nodo')));
  const room = buildingIds(ficha);
  const detail = useCampusResource(room?.building, campusApi.building);
  const roomName = destinationFid === fid && detail.status === 'success'
    && detail.data.edificio.ubicaciones_fid.includes(fid)
    ? detail.data.ambientes.find(item => item.id === room?.room)?.nombre : undefined;
  function startNavigation() {
    if (!canNavigate || starting.current || !destination) return;
    starting.current = true;
    const target = { fid: destination.fid, name: roomName ?? locationName(destination), ficha: roomName ? ficha : undefined };
    function begin() {
      const prepared = !origin && captured && (gpsRoute?.estado === 'ok' || gpsRoute?.estado === 'mismo_nodo')
        ? { route: gpsRoute, reading: captured } : undefined;
      if (navigation.start(target, prepared)) router.push('/navigation');
      else starting.current = false;
    }
    const different = origin && gps.fix && origin.geometria &&
      distanceBetween(origin.geometria.coordinates, gps.fix.position) > Math.max(12, gps.fix.accuracy ?? 0);
    if (different || (navigation.session && !navigation.session.end)) {
      showDialog('¿Iniciar desde tu ubicación?', [
        origin ? 'Origen seleccionado: ' + locationName(origin) : undefined,
        'Nuevo origen: Mi ubicación actual', 'Destino: ' + target.name,
      ].filter(Boolean).join('\n'), [
        { text: 'Conservar vista previa', style: 'cancel', onPress: () => { starting.current = false; } },
        { text: 'Iniciar desde mi ubicación', onPress: begin },
      ], { onDismiss: () => { starting.current = false; } });
    } else begin();
  }
  const status = gps.status === 'ready' && gpsRejected
    ? gpsRoute.estado === 'sin_ruta' ? 'No hay un camino conectado desde esta posición.' : gpsRoute.validacion.mensaje
    : gps.status === 'ready' && !live ? 'La lectura GPS perdió vigencia. Esperando una nueva posición.'
    : selectedOrigin === undefined && gps.status === 'ready'
      ? gpsRoute ? 'Posición apta para iniciar.' : 'Comprobando si esta posición permite calcular el recorrido…'
      : selectedOrigin === undefined && gps.status === 'validating' ? 'Comprobando la conexión con la red peatonal…'
      : gps.message;
  const navigationButton = <Button label="Iniciar navegación" icon="navigate-outline"
    disabled={!canNavigate} compact onPress={startNavigation} />;
  const gpsAction = gps.status === 'blocked' ? 'Abrir Ajustes' :
    gps.status === 'backendError' ? 'Reintentar conexión' :
    gps.status === 'locationError' ? 'Actualizar ubicación' :
    ['unknown', 'disabled', 'denied'].includes(gps.status) ? 'Activar ubicación' : undefined;
  const retryGps = gpsAction && !canNavigate ? <Chip label={gpsAction} icon="locate-outline" onPress={gps.request} /> : null;
  const result = route.status === 'success' ? route.data : undefined;
  useScreenTiming('Ruta · desde elegir origen hasta recibir trazado', !!result, routeKey ?? null);

  function useGpsOrigin() {
    useAutomaticOrigin();
    setSelectedOrigin(undefined);
    setCapture(undefined);
    if (gpsAction) gps.request();
  }

  function pickOrigin(id: number) {
    setChooseOnMap(false);
    setCapture(undefined);
    setSelectedOrigin(id);
    chooseOrigin(id);
  }
  const picker = destination?.ruta_disponible ? <OriginPicker locations={entries} origin={origin}
    open={selector === 'origin'} onOpenChange={open => setSelector(open ? 'origin' : undefined)}
    onGps={useGpsOrigin} onMap={destination.geometria ? () => setChooseOnMap(true) : undefined} onSelect={pickOrigin} /> : null;

  const destinationPicker = entries.length ? <OriginPicker locations={entries} mode="destination" origin={destination}
    open={selector === 'destination'} onOpenChange={open => setSelector(open ? 'destination' : undefined)}
    onSelect={id => { setCapture(undefined); setDestinationFid(id); }} /> : null;
  const openOrigin = () => setSelector('origin');
  const openDestination = () => setSelector('destination');
  const mapOrigins = chooseOnMap ? entries.filter(place => place.ruta_disponible && place.fid !== destinationFid) : NO_LOCATIONS;

  if (chooseOnMap && destination?.geometria) return <SafeAreaView edges={['left','right','bottom']} style={local.screen}>
    <GeographicMap locations={mapOrigins} destination={destination} onSelect={place => pickOrigin(place.fid)} onGroup={() => { setChooseOnMap(false); setSelector('origin'); }} />
    <View style={local.information}>
      <Text style={ui.rowTitle}>Elige un punto de partida</Text>
      <Text style={ui.meta}>Toca una ubicación del campus. Se usará como origen manual.</Text>
      <TextAction label="Cancelar selección" onPress={() => setChooseOnMap(false)} />
    </View>
  </SafeAreaView>;

  if (result?.estado === 'ok' && destination && origin) {
    return <><RoutePreview campus={entries} key={routeKey} result={result} origin={origin} destination={destination}
      onOrigin={openOrigin} onDestination={openDestination} roomName={roomName}
      navigationButton={navigationButton} gpsMessage={status} device={live ? device : undefined} canNavigate={canNavigate} retryGps={retryGps} />{picker}{destinationPicker}</>;
  }

  if (gpsRoute?.estado === 'ok' && destination) {
    return <><RoutePreview campus={entries} key={gpsKey} result={{ geometria: gpsRoute.geometria, distancia_m: gpsRoute.distancia_red_m }}
      device={device} gpsStart={gpsRoute.origen_gps.coordinates} networkPoint={gpsRoute.validacion.conexion?.punto.coordinates}
      separation={gpsRoute.distancia_conexion_m} duration={gpsRoute.tiempo_estimado_min}
      gpsMessage={status} destination={destination} navigationButton={navigationButton} canNavigate={canNavigate} retryGps={retryGps}
      onOrigin={openOrigin} onDestination={openDestination} roomName={roomName} />{picker}{destinationPicker}</>;
  }

  return <SafeAreaView edges={['left', 'right', 'bottom']} style={local.screen}>
    {destination?.geometria && <GeographicMap key={destination.fid} locations={NO_LOCATIONS}
      routeMode destination={destination} device={device}
      arrival={gpsRoute?.estado === 'mismo_nodo' ? gpsRoute.llegada.coordinates : undefined}
      gpsStart={gpsRoute?.estado === 'mismo_nodo' ? gpsRoute.origen_gps.coordinates : undefined}
      networkPoint={gpsRoute?.estado === 'mismo_nodo' ? gpsRoute.validacion.conexion?.punto.coordinates : undefined} />}
    <ScrollView style={destination?.geometria ? local.card : undefined} contentContainerStyle={local.fallback} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={local.title}>{roomName ?? (destination ? locationName(destination) : 'Ruta peatonal')}</Text>
      {roomName && destination && <Text style={ui.meta}>Llegada exterior aproximada · {locationName(destination)}</Text>}
      {!roomName && destination?.categoria && <Text style={ui.meta}>{destination.categoria}</Text>}
      {origin && <Text style={ui.meta}>Origen manual · {locationName(origin)}</Text>}
      {sameOrigin ? <View style={local.routeStatus}>
        <Text style={ui.rowTitle}>El origen coincide con el destino</Text>
        <Text style={ui.meta}>Cambia uno de los dos puntos para calcular el recorrido.</Text>
      </View> : destination?.ruta_disponible && <>
        <View style={local.routeStatus}>
          {device && <Text style={ui.rowTitle}>Ubicación GPS disponible</Text>}
          <Text accessibilityLiveRegion="polite" style={ui.meta}>
            {coordinate.status === 'loading' ? 'Calculando desde tu ubicación…' :
              coordinate.status === 'error' ? 'No se pudo calcular desde esta posición.' : status}
          </Text>
        </View>
        {navigationButton}
      </>}
      <View style={local.fallbackActions}>
        {!sameOrigin && destination?.ruta_disponible && retryGps}
        {coordinate.status === 'error' && <Chip label="Reintentar recorrido" icon="refresh-outline" onPress={coordinate.retry} />}
        {destination?.ruta_disponible && <Chip label="Cambiar origen" icon="locate-outline" onPress={openOrigin} />}
        {!!entries.length && <Chip label="Cambiar destino" icon="flag-outline" onPress={openDestination} />}
      </View>
      <RequestFeedback resource={locations} label="Cargando posibles puntos de partida…" />
      <RequestFeedback resource={route} label="Calculando el recorrido…" />
      {locations.status === 'success' && !destination && <Empty title="Destino inexistente"
        detail="El catálogo del campus no contiene esa ubicación." />}
      {destination && !destination.ruta_disponible &&
        <Empty title="Ruta no disponible" detail="Todavía no hay un recorrido peatonal para este destino." />}
      {gpsRoute?.estado === 'origen_no_apto' && live && <Text style={ui.meta}>{gpsRoute.validacion.mensaje}</Text>}
      {gpsRoute?.estado === 'mismo_nodo' && <Empty title="El recorrido conecta con el punto exterior"
        detail="La red marca 0 m desde la proyección. Puedes confirmar la llegada al alcanzar el punto exterior." />}
      {gpsRoute?.estado === 'sin_ruta' && <Empty title="Sin recorrido disponible"
        detail="Acércate a otro camino o usa un origen manual." />}
      {result?.estado === 'nodo_compartido' && <Empty title="Mismo punto de llegada"
        detail="Las dos ubicaciones comparten un punto de llegada aproximado. El recorrido peatonal es de 0 m." />}
    </ScrollView>
    {picker}{destinationPicker}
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

function RoutePreview({ campus, result, origin, destination, onOrigin, onDestination, roomName, navigationButton, canNavigate, retryGps,
  device, gpsStart, networkPoint, separation, duration, gpsMessage }: {
  campus: Location[];
  result: Pick<WalkingRoute, 'geometria' | 'distancia_m'>; origin?: Location; destination: Location;
  onOrigin: () => void; onDestination: () => void; roomName?: string;
  navigationButton: React.ReactNode; retryGps: React.ReactNode; canNavigate: boolean;
  device?: GpsFix; gpsStart?: Position; networkPoint?: Position; separation?: number; duration?: number; gpsMessage?: string;
}) {
  const theme = useAppearance();
  const local = localFor(theme);
  const ui = useCampusStyles();
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [options, setOptions] = useState(false);
  const [cameraAction, setCameraAction] = useState<{ kind: 'route' | 'layers' }>();
  useFocusEffect(useCallback(() => () => { setPlaying(false); setStarted(false); setFrame(0); }, []));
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
    if (!started || finished) setCameraAction({ kind: 'route' });
    if (finished) {
      setFrame(0);
      setPlaying(true);
      return;
    }
    setStarted(true);
    setPlaying(value => !value);
  }

  const preview = started && path ? interpolate(path, prefix, frame / PREVIEW_FRAMES) : undefined;
  const distance = result.distancia_m.toLocaleString('es-PE', { maximumFractionDigits: 0 });
  const minutes = Math.max(1, Math.round(duration ?? result.distancia_m / METERS_PER_MINUTE));

  return <SafeAreaView edges={['left', 'right', 'bottom']} style={local.screen}>
    <GeographicMap routeMode locations={NO_LOCATIONS} campusLocations={campus} origin={origin} destination={destination} route={result.geometria} preview={preview}
      device={device} gpsStart={gpsStart} networkPoint={separation !== undefined && separation > 3 ? networkPoint : undefined} cameraAction={cameraAction} />
    <ScrollView style={local.card} contentContainerStyle={local.information} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={local.destination}>{roomName ?? locationName(destination)}</Text>
        <View style={local.totals}>
          <Text style={local.duration}>{minutes} min a pie</Text>
          <Text style={local.distance}>{distance} m</Text>
        </View>
        {roomName && <Text style={ui.meta}>Llegada exterior · {locationName(destination)}</Text>}
        <Text style={ui.meta}>{origin ? 'Origen manual · ' + locationName(origin) : 'Origen · Mi ubicación'} · Llegada aproximada</Text>
        {separation !== undefined && separation > 3 && <Text style={ui.meta}>
          A unos {Math.round(separation).toLocaleString('es-PE')} m de la red. La conexión punteada es referencial.
        </Text>}
        {!canNavigate && gpsMessage && <Text accessibilityLiveRegion="polite" style={ui.meta}>{gpsMessage}</Text>}
        {navigationButton}
        {started && <View style={local.previewControls}>
          <Text style={ui.rowTitle}>{finished ? 'Vista previa completada' : 'Vista previa animada'}</Text>
          <View style={local.actions}>
            <View style={local.action}><Button compact secondary
              label={finished ? 'Repetir' : playing ? 'Pausar' : 'Reanudar'}
              icon={finished ? 'refresh-outline' : playing ? 'pause-outline' : 'play-outline'} onPress={toggle} /></View>
            <View style={local.action}><Button compact secondary label="Cerrar vista previa" icon="close-outline" onPress={() => {
              setPlaying(false);
              setStarted(false);
              setFrame(0);
            }} /></View>
          </View>
        </View>}
        {retryGps && <View style={local.fallbackActions}>{retryGps}</View>}
        <Button label="Opciones de ruta" icon="ellipsis-horizontal" secondary compact onPress={() => setOptions(true)} />
        <ActivityFeedback />
    </ScrollView>
    <BottomSheet compact visible={options} title="Opciones de ruta" onClose={() => setOptions(false)}>
      <NavigationOption icon="locate-outline" title="Cambiar origen" detail="Elegir otro punto de partida"
        onPress={() => { setOptions(false); onOrigin(); }} />
      <NavigationOption icon="flag-outline" title="Cambiar destino" onPress={() => { setOptions(false); onDestination(); }} />
      <NavigationOption icon="walk-outline" title="Ver vista previa" detail="Recorrido animado"
        onPress={() => { setOptions(false); if (!playing || finished) toggle(); }} />
      <NavigationOption icon="scan-outline" title="Centrar recorrido" onPress={() => { setOptions(false); setCameraAction({ kind: 'route' }); }} />
      <NavigationOption icon="layers-outline" title="Cambiar capa del mapa" onPress={() => { setOptions(false); setCameraAction({ kind: 'layers' }); }} />
    </BottomSheet>
  </SafeAreaView>;
}

const localFor = themed(({ colors }) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  fallback: { paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  routeStatus: { backgroundColor: colors.background, borderRadius: 12, padding: 9, gap: 3 },
  fallbackActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  card: { flexGrow: 0, flexShrink: 1, maxHeight: '52%', backgroundColor: colors.white, borderTopColor: colors.border, borderTopWidth: 1 },
  information: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, gap: 7 },
  totals: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  title: { fontSize: 23, color: colors.text, fontWeight: '900' },
  duration: { fontSize: 23, color: colors.navy, fontWeight: '900' },
  distance: { fontSize: 15, color: colors.muted, fontWeight: '700' },
  destination: { color: colors.text, fontWeight: '800', fontSize: 18 },
  previewControls: { padding: 9, gap: 7, alignItems: 'center', backgroundColor: colors.background, borderRadius: 14 },
  actions: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  action: { flex: 1, minWidth: 124 },
}));
