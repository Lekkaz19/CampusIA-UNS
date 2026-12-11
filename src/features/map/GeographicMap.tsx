import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Circle, Marker, Polyline } from 'react-native-maps';
import type { LatLng, Region } from 'react-native-maps';
import { quality, separation, type GpsFix } from '../navigation/gpsModel';
import type { LineString, Location, Position } from '../../shared/services/campus';
import { useScreenTiming } from '../../shared/hooks/useScreenTiming';
import { locationName } from '../catalog/catalogEntry';
import { clusterLocations } from './markerClusters';
import { groupNoticeBadge, type NoticeMap } from '../notices/mapNotices';
import { colors } from '../../shared/components/CampusUI';
import { Chip } from '../../shared/components/CampusUI';
import { IconAction } from '../../shared/components/OverlayControls';
import { GPS_DOT_SIZE, routeViewport, visibleGpsAccuracy, walkingViewport } from './routeViewport';
import { clusterImage, destinationImage, locationImage, originMarkerImage, pedestrianImage } from './markerImages';

const ROUTE_BLUE = '#1769D2';
const MIN_ZOOM_DELTA = 0.00018;

export function mapCoordinates([longitude, latitude]: Position): LatLng {
  return { longitude, latitude };
}

function bounds(points: LatLng[], minDelta = 0.0015): Region | undefined {
  if (!points.length) return undefined;
  const latitudes = points.map(point => point.latitude);
  const longitudes = points.map(point => point.longitude);
  const south = Math.min(...latitudes);
  const north = Math.max(...latitudes);
  const west = Math.min(...longitudes);
  const east = Math.max(...longitudes);
  return {
    latitude: (south + north) / 2, longitude: (west + east) / 2,
    latitudeDelta: Math.max((north - south) * 1.35, minDelta),
    longitudeDelta: Math.max((east - west) * 1.35, minDelta),
  };
}

const NO_NOTICES: NoticeMap['ubicaciones'] = {};

export const GeographicMap = memo(function GeographicMap({
  locations, campusLocations = locations, notices = NO_NOTICES, origin, destination, selected, route, preview, onSelect, onGroup,
  showSatellite = false, device: reading, networkPoint, gpsStart, arrival, onLocate, locateLabel = "Mi ubicación", onCameraInteraction, reveal, trackingCenter, travelled, pendingPath, lastKnown, showCampusControl = false, preferredSatellite = false, searchRadius, navigationMode = false, routeMode = false, finalOverview = false, ahead, cameraAction,
}: {
  locations: Location[];
  campusLocations?: Location[];
  origin?: Location;
  destination?: Location;
  notices?: NoticeMap['ubicaciones'];
  selected?: number;
  route?: LineString | null;
  preview?: Position;
  onSelect?: (location: Location) => void;
  onGroup?: (locations: Location[]) => void;
  showSatellite?: boolean;
  device?: GpsFix;
  networkPoint?: Position;
  gpsStart?: Position;
  arrival?: Position;
  onLocate?: () => void;
  locateLabel?: string;
  onCameraInteraction?: () => void;
  trackingCenter?: Position;
  travelled?: Position[];
  pendingPath?: Position[];
  lastKnown?: Position;
  searchRadius?: { center: Position; meters: number };
  showCampusControl?: boolean;
  reveal?: { position: Position };
  preferredSatellite?: boolean;
  navigationMode?: boolean;
  routeMode?: boolean;
  finalOverview?: boolean;
  ahead?: Position;
  cameraAction?: { kind: 'route' | 'campus' | 'layers' | 'follow' };
}) {
  const map = useRef<MapView>(null);
  const device = reading && quality(reading) !== 'stale' && reading.position.every(Number.isFinite) ? reading : undefined;
  const [satellite, setSatellite] = useState(preferredSatellite);
  useEffect(() => { setSatellite(preferredSatellite); }, [preferredSatellite]);
  const [nativeReady, setNativeReady] = useState(false);
  useScreenTiming('Mapa · inicialización nativa', nativeReady);
  const [size, setSize] = useState({ width: 360, height: 320 });
  const [camera, setCamera] = useState<Region>();
  const travelledCoordinates = useMemo(() => travelled?.map(mapCoordinates),[travelled]);
  const pendingCoordinates = useMemo(() => pendingPath?.map(mapCoordinates),[pendingPath]);
  const coordinates = useMemo(() => route?.coordinates.map(mapCoordinates), [route]);
  const points = useMemo(() => campusLocations.flatMap(place => place.geometria ?
    [mapCoordinates(place.geometria.coordinates)] : []), [campusLocations]);
  const radius = searchRadius?.meters;
  const [centerLongitude, centerLatitude] = searchRadius?.center ?? [];
  const resultBounds = useMemo(() => {
    if (!radius || centerLongitude === undefined || centerLatitude === undefined) return undefined;
    const lat = radius / 111_320;
    const lon = lat / Math.cos(centerLatitude * Math.PI / 180);
    return [...points, { latitude: centerLatitude - lat, longitude: centerLongitude - lon },
      { latitude: centerLatitude + lat, longitude: centerLongitude + lon }];
  }, [radius, centerLongitude, centerLatitude, points]);
  const routeContext = routeMode || navigationMode;
  const endPoint = arrival ?? destination?.geometria?.coordinates;
  const contextualPoints = useMemo(() => [
    ...(route?.coordinates ?? []), ...(gpsStart ? [gpsStart] : []),
    ...(endPoint ? [endPoint] : []),
  ], [route, gpsStart, endPoint]);
  const frame = useMemo(() => routeContext ? routeViewport(contextualPoints, size) : undefined,
    [routeContext, contextualPoints, size]);
  const region = frame ?? (resultBounds ? bounds(resultBounds, 0.0007) : points.length ? bounds(points) : undefined);
  const [laidOut, setLaidOut] = useState(false);
  const initialized = useRef(false);
  useEffect(() => {
    if (nativeReady && laidOut && !routeContext && !coordinates && !resultBounds && !reveal && !initialized.current && points.length > 1) {
      initialized.current = true;
      map.current?.fitToCoordinates(points, { edgePadding: { top: 72, right: 34, bottom: 34, left: 34 }, animated: false });
    }
  }, [nativeReady, laidOut, routeContext, coordinates, reveal, points, resultBounds]);
  useEffect(() => {
    if (nativeReady && laidOut && resultBounds && !reveal) map.current?.fitToCoordinates(resultBounds,
      { edgePadding: { top: 60, right: 22, bottom: 22, left: 22 }, animated: false });
  }, [nativeReady, laidOut, resultBounds, reveal]);
  const markers = useMemo(() => locations.filter(place => place.fid !== origin?.fid && place.fid !== selected),
    [locations, origin?.fid, selected]);
  const clusters = useMemo(() => {
    const frame = camera ?? region;
    return frame && !coordinates ? clusterLocations(markers, { ...size, ...frame }) : [];
  }, [camera, region, coordinates, size, markers]);
  useEffect(() => {
    if (!nativeReady || !reveal) return;
    map.current?.animateToRegion({ ...mapCoordinates(reveal.position), latitudeDelta: 0.001, longitudeDelta: 0.001 }, 260);
  }, [nativeReady, reveal]);
  const lastCommand = useRef<typeof cameraAction>(undefined);
  const lastFramed = useRef<{ route: typeof route; destination?: number; arrival?: Position; finalSize?: typeof size }>(undefined);
  const lastFollow = useRef<Position>(undefined);
  const explored = useRef(false);
  function userGesture() {
    explored.current = true;
    onCameraInteraction?.();
  }
  useEffect(() => {
    if (!nativeReady || !laidOut) return;
    const command = cameraAction !== lastCommand.current ? cameraAction : undefined;
    lastCommand.current = cameraAction;
    if (command?.kind === 'layers') setSatellite(value => !value);
    if (command?.kind === 'campus' && points.length > 1) {
      explored.current = true;
      map.current?.fitToCoordinates(points, { edgePadding: { top: 62, right: 34, bottom: 34, left: 34 }, animated: true });
      return;
    }
    const previous = lastFramed.current;
    const newFrame = !!frame && (!previous || previous.route !== route ||
      previous.destination !== destination?.fid || previous.arrival !== arrival ||
      (finalOverview && previous.finalSize !== size));
    if (newFrame || command?.kind === 'route' || command?.kind === 'follow') {
      lastFramed.current = { route, destination: destination?.fid, arrival, finalSize: finalOverview ? size : undefined };
      if (command?.kind === 'route') explored.current = navigationMode && !finalOverview;
      if (command?.kind === 'follow' || newFrame && trackingCenter) explored.current = false;
      if ((!explored.current || command?.kind === 'route') && frame) {
        const follow = navigationMode && command?.kind !== 'route' ? trackingCenter : undefined;
        const next = follow ? walkingViewport(contextualPoints, follow, ahead, size) ?? frame : frame;
        map.current?.animateToRegion(next, previous ? 300 : 230);
        lastFollow.current = follow;
        return;
      }
    }
    if (!explored.current && trackingCenter && lastFollow.current !== trackingCenter && navigationMode) {
      lastFollow.current = trackingCenter;
      map.current?.animateCamera({ center: mapCoordinates(trackingCenter) }, { duration: 400 });
    }
  }, [nativeReady, laidOut, cameraAction, points, frame, route, destination?.fid, arrival,
    navigationMode, finalOverview, trackingCenter, contextualPoints, ahead, size]);
  if (!region) return null;

  function chooseGroup(group: Location[]) {
    const next = bounds(group.flatMap(place => place.geometria ? [mapCoordinates(place.geometria.coordinates)] : []),
      MIN_ZOOM_DELTA);
    if (!next || (camera ?? region)!.longitudeDelta <= MIN_ZOOM_DELTA * 1.4 ||
        (next.longitudeDelta <= MIN_ZOOM_DELTA && next.latitudeDelta <= MIN_ZOOM_DELTA &&
          group.every(place => place.geometria?.coordinates.join() === group[0]?.geometria?.coordinates.join()))) {
      onGroup?.(group);
      return;
    }
    map.current?.animateToRegion(next, 260);
  }

  function renderPlace(place: Location, active = false) {
    if (!place.geometria) return null;
    const notice = notices[place.fid];
    const badge = notice ? notice.alta ? 'high' : 'normal' : undefined;
    const status = notice ? notice.total + (notice.total === 1 ? ' aviso vigente' : ' avisos vigentes') : undefined;
    return <Marker key={place.fid} coordinate={mapCoordinates(place.geometria.coordinates)}
      accessibilityLabel={status ? locationName(place) + '. ' + status : locationName(place)}
      title={onSelect ? undefined : locationName(place)} description={onSelect ? undefined : status}
      image={locationImage(locationName(place), place.categoria ?? '', place.edificios_ids.length > 0, badge)}
      anchor={{ x: 0.5, y: 0.5 }} zIndex={active ? 5 : 1} stopPropagation
      onPress={onSelect ? () => onSelect(place) : undefined} />;
  }

  const selectedPlace = locations.find(place => place.fid === selected && place.fid !== origin?.fid);
  const originPoint = route?.coordinates[0] ?? origin?.geometria?.coordinates;
  const showOrigin = origin && originPoint && (!device || separation(device.position, originPoint) > 5);
  const start = showOrigin ? mapCoordinates(originPoint) : undefined;
  const accuracy = device ? visibleGpsAccuracy(device.accuracy) : undefined;
  const end = coordinates?.at(-1) ?? (arrival && mapCoordinates(arrival)) ?? (destination?.geometria && mapCoordinates(destination.geometria.coordinates));
  return <View style={styles.container}
    onLayout={event => {
      const { width, height } = event.nativeEvent.layout;
      if (width > 0 && height > 0) { setLaidOut(true); setSize(current =>
        current.width === width && current.height === height ? current : { width, height }); }
    }}>
    <MapView ref={map} style={StyleSheet.absoluteFill} initialRegion={region}
      mapType={satellite ? 'satellite' : 'standard'} accessibilityLabel={route ? 'Mapa del recorrido' : destination ? 'Mapa del destino' : 'Mapa del Campus I'}
      toolbarEnabled={false} rotateEnabled={false} pitchEnabled={false} moveOnMarkerPress={false}
      onPanDrag={userGesture}
      onTouchMove={routeContext ? event => { if (event.nativeEvent.touches.length > 1) userGesture(); } : undefined}
      onMapReady={() => setNativeReady(true)} onRegionChangeComplete={(frame, details) => {
        if (!coordinates) setCamera(frame);
        if (details?.isGesture) userGesture();
      }}>
      {clusters.map(cluster => {
        if (cluster.locations.length === 1) return renderPlace(cluster.locations[0]);
        const badge = groupNoticeBadge(cluster.locations, notices);
        return <Marker key={'grupo:' + cluster.locations.map(place => place.fid).join(',')}
          coordinate={mapCoordinates(cluster.position)} accessibilityLabel={cluster.locations.length + ' ubicaciones' + (badge ? '. Incluye avisos vigentes' : '')}
          title={onGroup ? undefined : cluster.locations.length + ' ubicaciones'}
          onPress={() => chooseGroup(cluster.locations)} stopPropagation image={clusterImage(cluster.locations.length, badge)}
          description={!onGroup && badge ? 'Incluye ubicaciones con avisos vigentes' : undefined}
          anchor={{ x: 0.5, y: 0.5 }} />;
      })}
      {!coordinates && selectedPlace && renderPlace(selectedPlace, true)}
      {!coordinates && selected !== undefined && (selectedPlace?.geometria || selected === origin?.fid && origin.geometria) &&
        <Circle center={mapCoordinates((selectedPlace?.geometria ?? origin!.geometria!).coordinates)} radius={10}
          fillColor="#1769D228" strokeColor="#1769D2" strokeWidth={2} zIndex={4} />}
      {coordinates && <Polyline coordinates={coordinates} strokeColor={colors.white} strokeWidth={11} />}
      {travelledCoordinates && travelledCoordinates.length > 1 && <Polyline coordinates={travelledCoordinates} strokeColor="#93AFCB" strokeWidth={6} />}
      {pendingCoordinates ? pendingCoordinates.length > 1 && <Polyline coordinates={pendingCoordinates} strokeColor={ROUTE_BLUE} strokeWidth={6} />
        : coordinates && <Polyline coordinates={coordinates} strokeColor={ROUTE_BLUE} strokeWidth={6} />}
      {start && !navigationMode && <Marker key="origen" coordinate={start} zIndex={3} image={originMarkerImage(origin ? groupNoticeBadge([origin], notices) : undefined)}
        anchor={{ x: 0.5, y: 0.5 }} title={origin && onSelect ? undefined : origin ? 'Origen · ' + locationName(origin) : 'Origen del recorrido'}
        accessibilityLabel={origin ? 'Origen · ' + locationName(origin) : 'Origen del recorrido'}
        stopPropagation onPress={origin && onSelect ? () => onSelect(origin) : undefined} />}
      {end && <Marker key="destino" coordinate={end} zIndex={4} image={destinationImage}
        anchor={{ x: 0.5, y: 0.5 }} title={destination ? locationName(destination) : 'Llegada aproximada'} />}
      {gpsStart && networkPoint && <Polyline coordinates={[mapCoordinates(gpsStart), mapCoordinates(networkPoint)]}
        strokeColor="#9A5C0A" strokeWidth={3} lineDashPattern={[7, 6]} zIndex={3} />}
      {gpsStart && networkPoint && <Marker coordinate={mapCoordinates(networkPoint)}
        anchor={{ x: .5, y: .5 }} title="Conexión aproximada a la red" tracksViewChanges={false} zIndex={4}>
        <View style={styles.networkDot} />
      </Marker>}
      {searchRadius && <Circle center={mapCoordinates(searchRadius.center)} radius={searchRadius.meters}
        fillColor="#21856A15" strokeColor="#21856A" strokeWidth={1} />}
      {device && accuracy !== undefined && <Circle center={mapCoordinates(device.position)}
        radius={accuracy} fillColor="#1769D211" strokeColor="#1769D23B" strokeWidth={1} zIndex={2} />}
      {(device || lastKnown) && <Marker key={device ? 'gps' : 'gps-stale'} coordinate={mapCoordinates(device?.position ?? lastKnown!)}
        anchor={{ x: .5, y: .5 }} accessibilityLabel={device ? 'Mi ubicación GPS' : 'Última posición aceptada'}
        title={device ? 'Mi ubicación GPS' : 'Última posición aceptada'} tracksViewChanges={false} zIndex={6}>
        <View style={[styles.liveDot, !device && styles.staleDot]} />
      </Marker>}
      {preview && <Marker key="peaton" coordinate={mapCoordinates(preview)} zIndex={5} image={pedestrianImage}
        anchor={{ x: 0.5, y: 0.5 }} title="Persona caminando · Vista previa" />}
    </MapView>
    {device && accuracy === undefined && <View pointerEvents="none" style={styles.uncertainty}>
      <Text style={styles.uncertaintyText}>Ubicación imprecisa</Text>
    </View>}
    <View style={styles.controls}>
      {showSatellite && <IconAction label={satellite ? 'Mapa normal' : 'Mapa satelital'} icon="layers-outline"
        selected={satellite} onPress={() => setSatellite(value => !value)} />}
      {route && !routeContext && <IconAction label="Centrar recorrido" icon="scan-outline"
        onPress={() => { onCameraInteraction?.(); map.current?.animateToRegion(region, 250); }} />}
      {(!routeContext && (!route || showCampusControl)) && <Chip label={resultBounds ? 'Centrar resultados' : 'Centrar campus'} icon="scan-outline" onPress={() => {
          onCameraInteraction?.();
          const frame = resultBounds ?? points;
          if (nativeReady && laidOut && frame.length > 1) map.current?.fitToCoordinates(frame,
            { edgePadding: { top: 72, right: 34, bottom: 34, left: 34 }, animated: true });
          else map.current?.animateToRegion(region, 250);
        }} />}
      {onLocate && <IconAction label={locateLabel} icon="locate-outline" onPress={onLocate} />}
    </View>
  </View>;
});

const styles = StyleSheet.create({
  liveDot: { width: GPS_DOT_SIZE, height: GPS_DOT_SIZE, borderRadius: GPS_DOT_SIZE / 2, borderWidth: 3, borderColor: '#FFFFFF', backgroundColor: '#1769D2' },
  networkDot: { width: 9, height: 9, borderRadius: 5, borderWidth: 2, borderColor: '#9A5C0A', backgroundColor: '#FFFFFF' },
  uncertainty: { position: 'absolute', left: 10, bottom: 10, maxWidth: '70%', borderRadius: 10,
    backgroundColor: colors.white, paddingVertical: 5, paddingHorizontal: 9 },
  uncertaintyText: { color: colors.navy, fontSize: 12, fontWeight: '600' },
  staleDot: { backgroundColor: '#657386' },
  container: { flex: 1, overflow: 'hidden', backgroundColor: '#DCEBDA' },
  controls: { position: 'absolute', top: 10, right: 10, flexDirection: 'row', gap: 7 },
});
