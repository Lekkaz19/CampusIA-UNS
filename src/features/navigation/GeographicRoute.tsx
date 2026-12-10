import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { campusApi } from '../../shared/services/campus';
import type { Location, Position, WalkingRoute } from '../../shared/services/campus';
import { useCampusResource } from '../../shared/hooks/useCampusResource';
import { useScreenTiming } from '../../shared/hooks/useScreenTiming';
import { buildingIds, locationName } from '../catalog/catalogEntry';
import { useGps, useGpsWhileFocused } from './GpsProvider';
import { GPS, initialManualOrigin, quality, separation as distanceBetween, type GpsFix, type GpsMeasurement } from './gpsModel';
import { canStartNavigation } from './navigationModel';
import { useNavigationSession } from './NavigationProvider';
import { useCampus } from '../auth/session';
import { ActivityFeedback } from '../profile/ActivityFeedback';
import { RequestFeedback } from '../catalog/CatalogUI';
import { Button, colors, Empty, styles as ui } from '../../shared/components/CampusUI';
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
  const [options, setOptions] = useState(false);
  const [chooseOnMap, setChooseOnMap] = useState(selectMapOrigin);
  const locations = useCampusResource('locations', locationsRequest);
  const entries = locations.status === 'success' ? locations.data : NO_LOCATIONS;
  const destination = entries.find(location => location.fid === destinationFid);
  const live = canStartNavigation(gps.status, gps.fix, !!destination?.ruta_disponible);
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
    if (!live || starting.current || !destination) return;
    starting.current = true;
    const target = { fid: destination.fid, name: roomName ?? locationName(destination), ficha: roomName ? ficha : undefined };
    function begin() {
      if (navigation.start(target)) router.push('/navigation');
      else starting.current = false;
    }
    const different = origin && gps.fix && origin.geometria &&
      distanceBetween(origin.geometria.coordinates, gps.fix.position) > Math.max(12, gps.fix.accuracy ?? 0);
    if (different || (navigation.session && !navigation.session.end)) {
      Alert.alert('¿Iniciar desde tu ubicación?', [
        origin ? 'Origen seleccionado: ' + locationName(origin) : undefined,
        'Nuevo origen: Mi ubicación actual', 'Destino: ' + target.name,
      ].filter(Boolean).join('\n'), [
        { text: 'Conservar vista previa', style: 'cancel', onPress: () => { starting.current = false; } },
        { text: 'Iniciar desde mi ubicación', onPress: begin },
      ], { onDismiss: () => { starting.current = false; } });
    } else begin();
  }
  const status = live ? 'El recorrido activo se calculará desde una lectura GPS nueva.' :
    gps.status === 'ready' ? 'Necesitamos una medición GPS reciente para iniciar.' : gps.message;
  const navigationButton = <Button label="Iniciar navegación" icon="navigate-outline"
    disabled={!live} compact onPress={startNavigation} />;
  const retryGps = gps.status !== 'outside' && !live ? <Button
    label={gps.status === 'blocked' ? 'Abrir Ajustes' : gps.status === 'backendError' ? 'Reintentar conexión' :
      ['unknown', 'disabled', 'denied'].includes(gps.status) ? 'Activar ubicación' : 'Reintentar GPS'}
    compact secondary onPress={() => {
      if (!selectedOrigin) setCapture(undefined);
      gps.request();
    }} /> : null;
  const result = route.status === 'success' ? route.data : undefined;
  useScreenTiming('Ruta · desde elegir origen hasta recibir trazado', !!result, routeKey ?? null);

  function useGpsOrigin() {
    useAutomaticOrigin();
    setSelectedOrigin(undefined);
    setCapture(undefined);
    if (gps.status !== 'ready') gps.request();
  }

  function pickOrigin(id: number) {
    setChooseOnMap(false);
    setCapture(undefined);
    setSelectedOrigin(id);
    chooseOrigin(id);
  }
  const picker = destination?.ruta_disponible ? <OriginPicker locations={entries} origin={origin}
    open={selector === 'origin'} onOpenChange={open => setSelector(open ? 'origin' : undefined)}
    onGps={useGpsOrigin} onSelect={pickOrigin} /> : null;

  const destinationPicker = entries.length ? <OriginPicker locations={entries} mode="destination" origin={destination}
    open={selector === 'destination'} onOpenChange={open => setSelector(open ? 'destination' : undefined)}
    onSelect={id => { setCapture(undefined); setDestinationFid(id); }} /> : null;
  const openOrigin = () => { setOptions(false); setSelector('origin'); };
  const openDestination = () => { setOptions(false); setSelector('destination'); };
  const openMap = () => { setOptions(false); setChooseOnMap(true); };
  const mapOrigins = chooseOnMap ? entries.filter(place => place.ruta_disponible && place.fid !== destinationFid) : NO_LOCATIONS;
  const optionsSheet = <BottomSheet compact visible={options} title="Opciones de ruta" onClose={() => setOptions(false)}>
    <NavigationOption icon="locate-outline" title="Cambiar origen" detail="Elegir otro punto de partida" onPress={openOrigin} />
    <NavigationOption icon="map-outline" title="Elegir origen en el mapa" detail="Usar un punto del catálogo" onPress={openMap} />
    <NavigationOption icon="flag-outline" title="Cambiar destino" onPress={openDestination} />
  </BottomSheet>;

  if (chooseOnMap && destination?.geometria) return <SafeAreaView edges={['left','right','bottom']} style={local.screen}>
    <GeographicMap locations={mapOrigins} destination={destination} onSelect={place => pickOrigin(place.fid)} onGroup={() => { setChooseOnMap(false); setSelector('origin'); }} />
    <View style={local.information}>
      <Text style={ui.rowTitle}>Elige un punto de partida</Text>
      <Text style={ui.meta}>Toca una ubicación del campus. Se usará como origen manual.</Text>
      <TextAction label="Cancelar selección" onPress={() => setChooseOnMap(false)} />
    </View>
  </SafeAreaView>;

  if (result?.estado === 'ok' && destination && origin) {
    return <><RoutePreview key={routeKey} result={result} origin={origin} destination={destination}
      onOrigin={openOrigin} onDestination={openDestination} onMapOrigin={openMap} roomName={roomName}
      navigationButton={navigationButton} gpsMessage={status} device={live ? device : undefined} canNavigate={live} retryGps={retryGps} />{picker}{destinationPicker}</>;
  }

  if (gpsRoute?.estado === 'ok' && destination) {
    return <><RoutePreview key={gpsKey} result={{ geometria: gpsRoute.geometria, distancia_m: gpsRoute.distancia_red_m }}
      device={device} gpsStart={gpsRoute.origen_gps.coordinates} networkPoint={gpsRoute.validacion.conexion?.punto.coordinates}
      separation={gpsRoute.distancia_conexion_m} duration={gpsRoute.tiempo_estimado_min}
      gpsMessage={status} destination={destination} navigationButton={navigationButton} canNavigate={live} retryGps={retryGps}
      onOrigin={openOrigin} onDestination={openDestination} onMapOrigin={openMap} roomName={roomName} />{picker}{destinationPicker}</>;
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
      {destination?.ruta_disponible && <><Text accessibilityLiveRegion="polite" style={ui.meta}>{status}</Text>{navigationButton}{retryGps}</>}
      {destination?.ruta_disponible && !live && !origin && <TextAction label="Elegir origen manual" onPress={openOrigin} />}
      {!!entries.length && <Button label="Opciones de ruta" icon="ellipsis-horizontal" secondary compact onPress={() => setOptions(true)} />}
      <RequestFeedback resource={locations} label="Cargando posibles puntos de partida…" />
      <RequestFeedback resource={route} label="Calculando el recorrido…" />
      {locations.status === 'success' && !destination && <Empty title="Destino inexistente"
        detail="El catálogo del campus no contiene esa ubicación." />}
      {destination && !destination.ruta_disponible &&
        <Empty title="Ruta no disponible" detail="Todavía no hay un recorrido peatonal para este destino." />}
      <RequestFeedback resource={coordinate} label="Calculando desde tu ubicación…" />
      {gpsRoute?.estado === 'origen_no_apto' && live && <Text style={ui.meta}>{gpsRoute.validacion.mensaje}</Text>}
      {gpsRoute?.estado === 'mismo_nodo' && <Empty title="El recorrido conecta con el punto exterior"
        detail="La red marca 0 m desde la proyección. Puedes confirmar la llegada al alcanzar el punto exterior." />}
      {gpsRoute?.estado === 'sin_ruta' && <Empty title="Sin recorrido disponible"
        detail="Acércate a otro camino o usa un origen manual." />}
      {result?.estado === 'nodo_compartido' && <Empty title="Mismo punto de llegada"
        detail="Las dos ubicaciones comparten un punto de llegada aproximado. El recorrido peatonal es de 0 m." />}
      {result?.estado === 'mismo_destino' && <Empty title="El origen coincide con el destino"
        detail="Selecciona un punto de partida distinto." />}
    </ScrollView>
    {picker}{destinationPicker}{optionsSheet}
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

function RoutePreview({ result, origin, destination, onOrigin, onDestination, onMapOrigin, roomName, navigationButton, canNavigate, retryGps,
  device, gpsStart, networkPoint, separation, duration, gpsMessage }: {
  result: Pick<WalkingRoute, 'geometria' | 'distancia_m'>; origin?: Location; destination: Location;
  onOrigin: () => void; onDestination: () => void; onMapOrigin: () => void; roomName?: string;
  navigationButton: React.ReactNode; retryGps: React.ReactNode; canNavigate: boolean;
  device?: GpsFix; gpsStart?: Position; networkPoint?: Position; separation?: number; duration?: number; gpsMessage?: string;
}) {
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
    if (finished) {
      setFrame(0);
      setPlaying(true);
      return;
    }
    setStarted(true);
    setPlaying(value => !value);
  }

  const preview = started && path ? interpolate(path, prefix, frame / PREVIEW_FRAMES) : undefined;
  const distance = result.distancia_m.toLocaleString('es-PE', { maximumFractionDigits: 2 });
  const minutes = Math.max(1, Math.round(duration ?? result.distancia_m / METERS_PER_MINUTE));

  return <SafeAreaView edges={['left', 'right', 'bottom']} style={local.screen}>
    <GeographicMap routeMode locations={NO_LOCATIONS} origin={origin} destination={destination} route={result.geometria} preview={preview}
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
        {retryGps}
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
      <NavigationOption icon="map-outline" title="Elegir origen en el mapa" onPress={() => { setOptions(false); onMapOrigin(); }} />
    </BottomSheet>
  </SafeAreaView>;
}

const local = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  fallback: { padding: 16, gap: 9 },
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
});
