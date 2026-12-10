import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Circle, Marker, Polyline } from 'react-native-maps';
import type { LatLng, Region } from 'react-native-maps';
import type { GpsFix } from '../navigation/gpsModel';
import type { LineString, Location, Position } from '../../shared/services/campus';
import { useScreenTiming } from '../../shared/hooks/useScreenTiming';
import { locationName } from '../catalog/catalogEntry';
import { clusterLocations } from './markerClusters';
import { groupNoticeBadge, type NoticeMap } from '../notices/mapNotices';
import { colors } from '../../shared/components/CampusUI';
import { Chip } from '../../shared/components/CampusUI';
import { IconAction } from '../../shared/components/OverlayControls';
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
  showSatellite = false, device, networkPoint, gpsStart, arrival, onLocate, locateLabel = "Mi ubicación", onCameraInteraction, reveal, trackingCenter, travelled, pendingPath, lastKnown, showCampusControl = false, preferredSatellite = false, searchRadius, navigationMode = false, cameraAction,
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
  cameraAction?: { kind: 'route' | 'campus' | 'layers' };
}) {
  const map = useRef<MapView>(null);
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
  const region = useMemo(() => coordinates ? bounds(coordinates, 0.0007) : resultBounds ? bounds(resultBounds, 0.0007) :
    points.length ? bounds(points) : arrival ? bounds([mapCoordinates(arrival)], 0.0007) : undefined,
  [points, coordinates, arrival, resultBounds]);
  const [laidOut, setLaidOut] = useState(false);
  const initialized = useRef(false);
  useEffect(() => {
    if (nativeReady && laidOut && !coordinates && !resultBounds && !reveal && !initialized.current && points.length > 1) {
      initialized.current = true;
      map.current?.fitToCoordinates(points, { edgePadding: { top: 72, right: 34, bottom: 34, left: 34 }, animated: false });
    }
  }, [nativeReady, laidOut, coordinates, reveal, points, resultBounds]);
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
  useEffect(() => {
    if (nativeReady && trackingCenter) map.current?.animateCamera({ center: mapCoordinates(trackingCenter) }, { duration: 420 });
  }, [nativeReady, trackingCenter]);
  useEffect(() => {
    if (!nativeReady || !cameraAction) return;
    if (cameraAction.kind === 'layers') setSatellite(value => !value);
    else if (cameraAction.kind === 'campus' && points.length > 1) {
      map.current?.fitToCoordinates(points, { edgePadding: { top: 62, right: 34, bottom: 34, left: 34 }, animated: true });
    } else if (region) map.current?.animateToRegion(region, 250);
  // El comando se ejecuta una vez. Los cambios de región no lo repiten.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraAction, nativeReady]);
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
  const start = coordinates?.[0] ?? (origin?.geometria && mapCoordinates(origin.geometria.coordinates));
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
      onPanDrag={onCameraInteraction}
      onMapReady={() => setNativeReady(true)} onRegionChangeComplete={(frame, details) => {
        if (!coordinates) setCamera(frame);
        if (details?.isGesture) onCameraInteraction?.();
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
      {networkPoint && <Circle center={mapCoordinates(networkPoint)} radius={3.5} fillColor="#FFFFFF" strokeColor="#9A5C0A" strokeWidth={2} zIndex={4} />}
      {gpsStart && !navigationMode && <Circle center={mapCoordinates(gpsStart)} radius={2.8} fillColor="#E4ECF5" strokeColor="#1769D2" strokeWidth={2} zIndex={4} />}
      {!device && lastKnown && !navigationMode && <Circle center={mapCoordinates(lastKnown)} radius={3.5} fillColor="#A5B0BD" strokeColor="#FFFFFF" strokeWidth={2} />}
      {searchRadius && <Circle center={mapCoordinates(searchRadius.center)} radius={searchRadius.meters}
        fillColor="#21856A15" strokeColor="#21856A" strokeWidth={1} />}
      {device && <>
        {device.accuracy !== null && device.accuracy > 0 && <Circle center={mapCoordinates(device.position)}
          radius={device.accuracy} fillColor={navigationMode ? '#1769D217' : '#1769D226'}
          strokeColor={navigationMode ? '#1769D249' : '#1769D26B'} strokeWidth={1} zIndex={2} />}
        {!navigationMode && <Circle center={mapCoordinates(device.position)} radius={3.5} fillColor="#1769D2" strokeColor="#FFFFFF" strokeWidth={2} zIndex={5} />}
      </>}
      {navigationMode && (device || lastKnown) && <Marker key={device ? 'gps' : 'gps-stale'} coordinate={mapCoordinates(device?.position ?? lastKnown!)}
        anchor={{ x: .5, y: .5 }} accessibilityLabel={device ? 'Mi ubicación GPS' : 'Última posición aceptada'}
        title={device ? 'Mi ubicación GPS' : 'Última posición aceptada'} tracksViewChanges={false} zIndex={6}>
        <View style={[styles.liveDot, !device && styles.staleDot]} />
      </Marker>}
      {preview && <Marker key="peaton" coordinate={mapCoordinates(preview)} zIndex={7} image={pedestrianImage}
        anchor={{ x: 0.5, y: 0.5 }} title="Persona caminando · Vista previa" />}
    </MapView>
    <View style={styles.controls}>
      {showSatellite && <IconAction label={satellite ? 'Mapa normal' : 'Mapa satelital'} icon="layers-outline"
        selected={satellite} onPress={() => setSatellite(value => !value)} />}
      {route && !navigationMode && <IconAction label="Centrar recorrido" icon="scan-outline"
        onPress={() => { onCameraInteraction?.(); map.current?.animateToRegion(region, 250); }} />}
      {(!navigationMode && (!route || showCampusControl)) && <Chip label={resultBounds ? 'Centrar resultados' : 'Centrar campus'} icon="scan-outline" onPress={() => {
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
  liveDot: { width: 18, height: 18, borderRadius: 9, borderWidth: 3, borderColor: '#FFFFFF', backgroundColor: '#1769D2' },
  staleDot: { backgroundColor: '#657386' },
  container: { flex: 1, overflow: 'hidden', backgroundColor: '#DCEBDA' },
  controls: { position: 'absolute', top: 10, right: 10, flexDirection: 'row', gap: 7 },
});
