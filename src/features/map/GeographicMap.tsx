import { apiBase } from '../../shared/services/http';
import { themed, useAppearance } from '../../shared/theme/AppearanceProvider';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Linking, StyleSheet, Text, View } from 'react-native';
import { Camera, Map, type CameraRef, type MapRef, type ViewPadding } from '@maplibre/maplibre-react-native';
import { cartographyLayerIds, cartographySourceId, campusPathPositions, campusStyles, Circle, Marker, osmBuildingLabels, OSMContext, Polyline } from './CampusMapLayers';
import { boundsRegion, mapCoordinates, regionBounds, type LatLng, type Region } from './mapGeometry';
import { quality, separation, type GpsFix } from '../navigation/gpsModel';
import type { LineString, Location, Position } from '../../shared/services/campus';
import { useScreenTiming } from '../../shared/hooks/useScreenTiming';
import { locationName } from '../catalog/catalogEntry';
import { clusterLocations, mapLabelIds } from './markerClusters';
import { groupNoticeBadge, type NoticeMap } from '../notices/mapNotices';


import { IconAction } from '../../shared/components/OverlayControls';
import { cartographyBuild, cartographyCounts, cartographyPreview, cartographyRevision, cartographySynchronized, previewLocation } from './cartographyPreview';
import { GPS_DOT_SIZE, routeViewport, visibleGpsAccuracy, walkingViewport } from './routeViewport';
import { clusterImage, locationImage, originMarkerImage, pedestrianImage } from './markerImages';

const ROUTE_BLUE = '#1769D2';
const MIN_ZOOM_DELTA = 0.00018;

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
const LOCAL_REGION = bounds(campusPathPositions.map(([longitude, latitude]) => ({ longitude, latitude })));
const campusExplorationBounds = LOCAL_REGION && regionBounds({ ...LOCAL_REGION,
  longitudeDelta: LOCAL_REGION.longitudeDelta + 0.014, latitudeDelta: LOCAL_REGION.latitudeDelta + 0.014 });

export const GeographicMap = memo(function GeographicMap({
  locations: suppliedLocations, campusLocations: suppliedCampus = suppliedLocations, notices = NO_NOTICES, origin: suppliedOrigin, destination: suppliedDestination, selected, route, preview, onSelect, onGroup,
  showPathContrast = false, showControls = true, controlTop, selectGroupsDirectly = false, device: reading, networkPoint, gpsStart, arrival, onLocate, locateLabel = "Mi ubicación", onCameraInteraction, reveal, trackingCenter, trackingBearing, travelled, pendingPath, lastKnown, showCampusControl = false, preferredPathContrast = false, contextual = false, proximityGps, searchRadius, navigationMode = false, routeMode = false, finalOverview = false, ahead, cameraAction,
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
  showPathContrast?: boolean;
  showControls?: boolean;
  controlTop?: number;
  selectGroupsDirectly?: boolean;
  device?: GpsFix;
  networkPoint?: Position;
  gpsStart?: Position;
  arrival?: Position;
  onLocate?: () => void;
  locateLabel?: string;
  onCameraInteraction?: () => void;
  trackingCenter?: Position;
  trackingBearing?: number;
  travelled?: Position[];
  pendingPath?: Position[];
  lastKnown?: Position;
  searchRadius?: { center: Position; meters: number };
  showCampusControl?: boolean;
  reveal?: { position: Position };
  preferredPathContrast?: boolean;
  navigationMode?: boolean;
  routeMode?: boolean;
  finalOverview?: boolean;
  ahead?: Position;
  contextual?: boolean;
  proximityGps?: Position;
  cameraAction?: { kind: 'route' | 'campus' | 'layers' | 'follow' };
}) {
  const theme = useAppearance();
  const locations = useMemo(() => cartographyPreview ? suppliedLocations.map(previewLocation) : suppliedLocations, [suppliedLocations]);
  const campusLocations = useMemo(() => cartographyPreview ? suppliedCampus.map(previewLocation) : suppliedCampus, [suppliedCampus]);
  const origin = suppliedOrigin ? previewLocation(suppliedOrigin) : undefined;
  const destination = suppliedDestination ? previewLocation(suppliedDestination) : undefined;
  const mapRef = useRef<MapRef>(null);
  const diagnosticsLogged = useRef(false);
  const [showProposalPaths, setShowProposalPaths] = useState(false);
  const [networkStatus, setNetworkStatus] = useState('Comprobando red');
  useEffect(() => {
    if (!__DEV__ || !cartographySynchronized) return;
    const endpoint = apiBase();
    if (!endpoint) { setNetworkStatus('API sin configurar'); return; }
    const controller = new AbortController();
    void fetch(endpoint + '/api/v1/health', { signal: controller.signal }).then(response => {
      const revision = response.headers.get('X-CampusIA-Cartography');
      const matches = response.ok && revision === cartographyRevision;
      setNetworkStatus(matches ? 'Red ' + revision + ' coincide' : 'Red incompatible (' + (revision ?? 'sin revisi?n') + ')');
      console.info('[CampusIA red]', endpoint, revision, matches);
    }).catch(() => {
      if (!controller.signal.aborted) setNetworkStatus('Red sin conexi?n');
    });
    return () => controller.abort();
  }, []);
  const [sourceState, setSourceState] = useState('Cargando');
  const styles = stylesFor(theme);
  const cameraRef = useRef<CameraRef>(null);
  const device = reading && quality(reading) !== 'stale' && reading.position.every(Number.isFinite) ? reading : undefined;
  const [pathContrast, setPathContrast] = useState(preferredPathContrast || routeMode || navigationMode);
  const scheme = theme.dark;
  const tone = scheme ? 'dark' : 'light';
  const walking = pathContrast;
  useEffect(() => { setPathContrast(preferredPathContrast || routeMode || navigationMode); },
    [preferredPathContrast, routeMode, navigationMode]);
  const [nativeReady, setNativeReady] = useState(false);
  useScreenTiming('Mapa · inicialización nativa', nativeReady);
  const [size, setSize] = useState({ width: 360, height: 320 });
  const [camera, setCamera] = useState<Region>();
  const travelledCoordinates = useMemo(() => travelled?.map(mapCoordinates),[travelled]);
  const pendingCoordinates = useMemo(() => pendingPath?.map(mapCoordinates),[pendingPath]);
  const coordinates = useMemo(() => cartographyPreview && !cartographySynchronized ? undefined : route?.coordinates.map(mapCoordinates), [route]);
  const points = useMemo(() => campusLocations.flatMap(place => place.geometria ?
    [mapCoordinates(place.geometria.coordinates)] : []), [campusLocations]);
  const radius = searchRadius?.meters;
  const circleCenter = cartographyPreview && origin && !proximityGps
    ? origin.geometria?.coordinates ?? searchRadius?.center : searchRadius?.center;
  const [centerLongitude, centerLatitude] = circleCenter ?? [];
  const resultBounds = useMemo(() => {
    if (!radius || centerLongitude === undefined || centerLatitude === undefined) return undefined;
    const lat = radius / 111_320;
    const lon = lat / Math.cos(centerLatitude * Math.PI / 180);
    return [...(contextual ? [] : points), { latitude: centerLatitude - lat, longitude: centerLongitude - lon },
      { latitude: centerLatitude + lat, longitude: centerLongitude + lon }];
  }, [radius, centerLongitude, centerLatitude, points, contextual]);
  const routeContext = routeMode || navigationMode;
  const destinationPoint = destination?.geometria?.coordinates;
  const contextualPoints = useMemo(() => [
    ...(route?.coordinates ?? []), ...(gpsStart ? [gpsStart] : []),
    ...(arrival ? [arrival] : []), ...(destinationPoint ? [destinationPoint] : []),
  ], [route, gpsStart, arrival, destinationPoint]);
  const frame = useMemo(() => routeContext ? routeViewport(contextualPoints, size) : undefined,
    [routeContext, contextualPoints, size]);
  const region = frame ?? (resultBounds ? bounds(resultBounds, 0.0007) : points.length ? bounds(points) : LOCAL_REGION);
  const initial = useRef<ReturnType<typeof regionBounds>>(undefined);
  if (!initial.current && region) initial.current = regionBounds(region);
  function showRegion(frame: Region, duration: number, bearing = 0) {
    cameraRef.current?.fitBounds(regionBounds(frame), { duration, bearing });
  }
  function fitPoints(items: LatLng[], padding: ViewPadding, duration: number) {
    const area = bounds(items, MIN_ZOOM_DELTA);
    if (area) cameraRef.current?.fitBounds(regionBounds(area), { padding, duration, bearing: 0 });
  }
  const [laidOut, setLaidOut] = useState(false);
  const initialized = useRef(false);
  useEffect(() => {
    if (nativeReady && laidOut && !routeContext && !coordinates && !resultBounds && !reveal && !initialized.current && points.length > 1) {
      initialized.current = true;
      fitPoints(points, { top: 72, right: 34, bottom: 34, left: 34 }, 0);
    }
  }, [nativeReady, laidOut, routeContext, coordinates, reveal, points, resultBounds]);
  useEffect(() => {
    if (nativeReady && laidOut && resultBounds && !reveal) fitPoints(resultBounds, { top: 60, right: 22, bottom: contextual ? Math.min(size.height * 0.42, 230) : 22, left: 22 }, 0);
  }, [nativeReady, laidOut, resultBounds, reveal, contextual, size.height]);
  const markers = useMemo(() => locations.filter(place => place.fid !== origin?.fid && place.fid !== selected &&
    (!proximityGps || !place.geometria || separation(proximityGps, place.geometria.coordinates) > 3)),
    [locations, origin?.fid, selected, proximityGps]);
  const clusters = useMemo(() => {
    const frame = camera ?? region;
    return frame && !coordinates ? clusterLocations(markers, { ...size, ...frame }) : [];
  }, [camera, region, coordinates, size, markers]);
  const labels = useMemo(() => {
    const viewport = camera ?? region;
    if (!viewport) return undefined;
    const screen = { ...size, ...viewport };
    return mapLabelIds(clusterLocations(campusLocations, screen), screen);
  }, [camera, region, size, campusLocations]);
  const contextLabels = useMemo(() => {
    if (!labels) return [];
    const drawn = new Set(clusters.flatMap(cluster => cluster.locations.map(place => place.fid)));
    return campusLocations.filter(place => labels.has(place.fid) && !drawn.has(place.fid) &&
      place.fid !== origin?.fid && place.fid !== selected && place.fid !== destination?.fid);
  }, [labels, campusLocations, clusters, origin?.fid, selected, destination?.fid]);
  const buildingLabels = useMemo(() => {
    const viewport = camera ?? region;
    if (!viewport || viewport.longitudeDelta > .0017 || viewport.latitudeDelta > .0017) return [];
    const represented = campusLocations.filter(place => labels?.has(place.fid) ||
      place.fid === selected || place.fid === origin?.fid || place.fid === destination?.fid);
    const labelKey = (name: string) => name.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
    const names = new Set(represented.map(place => labelKey(locationName(place))));
    const occupied = represented.flatMap(place => place.geometria ? [place.geometria.coordinates] : []);
    const visible = [];
    for (const label of osmBuildingLabels) {
      const key = labelKey(label.name);
      if (names.has(key)) continue;
      const [lon, lat] = label.position;
      if (occupied.some(([x, y]) => Math.abs(x-lon) * size.width / viewport.longitudeDelta < 112 &&
          Math.abs(y-lat) * size.height / viewport.latitudeDelta < 32)) continue;
      names.add(key);
      occupied.push(label.position);
      visible.push(label);
    }
    return visible;
  }, [camera, region, size, campusLocations, labels, selected, origin?.fid, destination?.fid]);
  useEffect(() => {
    if (!nativeReady || !reveal) return;
    showRegion({ ...mapCoordinates(reveal.position), latitudeDelta: 0.001, longitudeDelta: 0.001 }, 260);
  }, [nativeReady, reveal]);
  const originalViewport = useRef<Region | undefined>(undefined);
  const viewportBeforeContext = useRef(false);
  useEffect(() => {
    if (contextual === viewportBeforeContext.current) return;
    viewportBeforeContext.current = contextual;
    if (contextual) originalViewport.current = camera ?? region;
    else if (originalViewport.current) showRegion(originalViewport.current, 250);
  }, [contextual, camera, region]);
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
    if (command?.kind === 'layers') setPathContrast(value => !value);
    if (command?.kind === 'campus' && points.length > 1) {
      explored.current = true;
      fitPoints(points, { top: 62, right: 34, bottom: 34, left: 34 }, 300);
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
        showRegion(next, previous ? 300 : 230, follow ? trackingBearing : 0);
        lastFollow.current = follow;
        return;
      }
    }
    if (!explored.current && trackingCenter && lastFollow.current !== trackingCenter && navigationMode) {
      lastFollow.current = trackingCenter;
      cameraRef.current?.easeTo({ center: trackingCenter, bearing: trackingBearing, duration: 650 });
    }
  }, [nativeReady, laidOut, cameraAction, points, frame, route, destination?.fid, arrival,
    navigationMode, finalOverview, trackingCenter, trackingBearing, contextualPoints, ahead, size]);
  if (!region) return null;

  function chooseGroup(group: Location[]) {
    if (selectGroupsDirectly) { onGroup?.(group); return; }
    const next = bounds(group.flatMap(place => place.geometria ? [mapCoordinates(place.geometria.coordinates)] : []),
      MIN_ZOOM_DELTA);
    if (!next || (camera ?? region)!.longitudeDelta <= MIN_ZOOM_DELTA * 1.4 ||
        (next.longitudeDelta <= MIN_ZOOM_DELTA && next.latitudeDelta <= MIN_ZOOM_DELTA &&
          group.every(place => place.geometria?.coordinates.join() === group[0]?.geometria?.coordinates.join()))) {
      onGroup?.(group);
      return;
    }
    showRegion(next, 260);
  }

  function renderPlace(place: Location, active = false) {
    if (!place.geometria) return null;
    const notice = notices[place.fid];
    const badge = notice ? notice.alta ? 'high' : 'normal' : undefined;
    const status = notice ? notice.total + (notice.total === 1 ? ' aviso vigente' : ' avisos vigentes') : undefined;
    const name = locationName(place);
    const plazaFountain = cartographyPreview && place.fid === 7 && !notice;
    const image = locationImage(name, place.categoria ?? '', place.edificios_ids.length > 0, badge);
    const label = labels?.has(place.fid);
    const icon = plazaFountain ? <View style={styles.fountainMarker}><View style={styles.fountainWater} /></View>
      : <Image source={image} style={routeContext && !active ? styles.routePlaceIcon : styles.placeIcon} resizeMode="contain" />;
    return <Marker key={place.fid} coordinate={mapCoordinates(place.geometria.coordinates)}
      accessibilityLabel={status ? name + '. ' + status : name}
      title={onSelect ? undefined : name} description={onSelect ? undefined : status}
      native={label || plazaFountain} image={image} zIndex={active ? 5 : 1}
      onPress={onSelect ? () => onSelect(place) : undefined}>
      {label ? <View style={styles.labeledPlace}>
        {icon}
        <Text numberOfLines={1} style={[styles.placeLabel, tone === 'dark' && styles.darkLabel]}>
          {plazaFountain ? 'Plaza Central' : name.replace(/^Escuela Profesional de /i, '')}
        </Text>
      </View> : plazaFountain ? icon : undefined}
    </Marker>;
  }

  const selectedPlace = locations.find(place => place.fid === selected && place.fid !== origin?.fid &&
    (!proximityGps || !place.geometria || separation(proximityGps, place.geometria.coordinates) > 3));
  const originPoint = origin?.geometria?.coordinates ?? route?.coordinates[0];
  const gpsOverlapsStart = originPoint && !origin && device && separation(device.position, originPoint) <= 5;
  const showOrigin = originPoint && !gpsOverlapsStart &&
    (coordinates || (origin && (searchRadius || !device || separation(device.position, originPoint) > 5)));
  const showDevice = device && !proximityGps && !(searchRadius && originPoint && separation(device.position, originPoint) <= 5);
  const start = showOrigin ? mapCoordinates(originPoint) : undefined;
  const accuracy = device ? visibleGpsAccuracy(device.accuracy) : undefined;
  const end = (destination?.geometria && mapCoordinates(destination.geometria.coordinates)) ??
    (arrival && mapCoordinates(arrival)) ?? coordinates?.at(-1);
  return <View style={styles.container}
    onLayout={event => {
      const { width, height } = event.nativeEvent.layout;
      if (width > 0 && height > 0) { setLaidOut(true); setSize(current =>
        current.width === width && current.height === height ? current : { width, height }); }
    }}>
    <Map key="campus-plano" ref={mapRef} style={StyleSheet.absoluteFill} mapStyle={campusStyles[tone]} androidView="texture" logo={false} attribution={false}
      accessibilityLabel={route ? 'Mapa del recorrido' : destination ? 'Mapa del destino' : 'Mapa del Campus I'}
      touchRotate={false} touchPitch={false} compass={false}
      onDidFinishLoadingStyle={() => { setNativeReady(true); if (__DEV__) setSourceState('Estilo listo'); }}
      onDidFailLoadingMap={() => { if (__DEV__) setSourceState('Error de mapa'); }}
      onDidFinishRenderingMapFully={() => {
        if (!__DEV__ || diagnosticsLogged.current) return;
        diagnosticsLogged.current = true;
        setSourceState('Mapa dibujado');
        console.info('[CampusIA cartografia]', cartographySourceId, cartographyBuild, cartographyRevision, cartographyCounts);
        if (cartographyPreview) void mapRef.current?.queryRenderedFeatures({ layers: cartographyLayerIds })
          .then(features => console.info('[CampusIA MapLibre]', JSON.stringify(features.map(feature =>
            [feature.id, feature.properties?.kind, feature.geometry.type]))))
          .catch(() => console.info('[CampusIA MapLibre] Consulta de superficies visible no disponible'));
      }}
      onRegionWillChange={({ nativeEvent }) => { if (nativeEvent.userInteraction) userGesture(); }}
      onRegionDidChange={({ nativeEvent }) => {
        setCamera(boundsRegion(nativeEvent.bounds));
      }}>
      <Camera ref={cameraRef} initialViewState={initial.current ? { bounds: initial.current } : undefined} minZoom={routeContext || resultBounds ? 13 : 15} maxZoom={21}
        maxBounds={!routeContext && !resultBounds && !reading ? campusExplorationBounds : undefined} />
      <OSMContext tone={tone} walking={walking} showProposalPaths={showProposalPaths}
        nursingSelected={selectedPlace?.fid === 17} />
      {buildingLabels.map(label => <Marker key={'edificio:' + label.id} native
        coordinate={mapCoordinates(label.position)} accessibilityLabel={label.name}>
        <View style={styles.labeledPlace}>
          <Image source={locationImage(label.name, '', true)} style={styles.buildingIcon} resizeMode="contain" />
          <Text numberOfLines={1} style={[styles.placeLabel, tone === 'dark' && styles.darkLabel]}>{label.name}</Text>
        </View>
      </Marker>)}
      {contextLabels.map(place => renderPlace(place))}
      {clusters.map(cluster => {
        if (cluster.locations.length === 1) return renderPlace(cluster.locations[0]);
        const badge = groupNoticeBadge(cluster.locations, notices);
        return <Marker key={'grupo:' + cluster.locations.map(place => place.fid).join(',')}
          coordinate={mapCoordinates(cluster.position)} accessibilityLabel={cluster.locations.length + ' ubicaciones' + (badge ? '. Incluye avisos vigentes' : '')}
          title={onGroup ? undefined : cluster.locations.length + ' ubicaciones'}
          onPress={() => chooseGroup(cluster.locations)} image={clusterImage(cluster.locations.length, badge)}
          description={!onGroup && badge ? 'Incluye ubicaciones con avisos vigentes' : undefined} />;
      })}
      {!coordinates && selectedPlace && renderPlace(selectedPlace, true)}
      {!coordinates && selected !== undefined && selectedPlace?.fid !== 17 &&
        (selectedPlace?.geometria || selected === origin?.fid && origin.geometria) &&
        <Circle center={mapCoordinates((selectedPlace?.geometria ?? origin!.geometria!).coordinates)} radius={10}
          fillColor="rgba(23,105,210,0.16)" strokeColor="#1769D2" strokeWidth={2} />}
      {coordinates && <Polyline coordinates={coordinates} strokeColor="#FFFFFF" strokeWidth={12} />}
      {travelledCoordinates && travelledCoordinates.length > 1 && <Polyline coordinates={travelledCoordinates} strokeColor="#93AFCB" strokeWidth={6} />}
      {pendingCoordinates ? pendingCoordinates.length > 1 && <Polyline coordinates={pendingCoordinates} strokeColor={ROUTE_BLUE} strokeWidth={6} />
        : coordinates && <Polyline coordinates={coordinates} strokeColor={ROUTE_BLUE} strokeWidth={6} />}
      {start && !navigationMode && <Marker key="origen" native coordinate={start} zIndex={3} image={originMarkerImage(origin ? groupNoticeBadge([origin], notices) : undefined)} title={origin && onSelect ? undefined : origin ? 'Origen · ' + locationName(origin) : 'Origen del recorrido'}
        accessibilityLabel={origin ? 'Origen · ' + locationName(origin) : 'Origen del recorrido'}
        onPress={origin && onSelect ? () => onSelect(origin) : undefined}>
        {coordinates || searchRadius ? <View style={styles.startDot} /> : undefined}
      </Marker>}
      {end && <Marker key="destino" native anchor="bottom" coordinate={end} zIndex={4} title={destination ? 'Destino · ' + locationName(destination) : 'Llegada aproximada'}>
        <View style={styles.destinationMarker}>
          <Text style={styles.destinationLabel}>Destino</Text>
          <View style={styles.destinationPin}><View style={styles.pinCenter} /></View>
        </View>
      </Marker>}
      {gpsStart && networkPoint && <Polyline coordinates={[mapCoordinates(gpsStart), mapCoordinates(networkPoint)]}
        strokeColor="#9A5C0A" strokeWidth={3} />}
      {gpsStart && networkPoint && <Marker coordinate={mapCoordinates(networkPoint)} title="Conexión aproximada a la red" zIndex={4}>
        <View style={styles.networkDot} />
      </Marker>}
      {searchRadius && circleCenter && <Circle center={mapCoordinates(circleCenter)} radius={searchRadius.meters}
        fillColor="rgba(33,133,106,0.08)" strokeColor="#21856A" strokeWidth={1} />}
      {showDevice && accuracy !== undefined && <Circle center={mapCoordinates(device.position)}
        radius={accuracy} fillColor="rgba(23,105,210,0.07)" strokeColor="rgba(23,105,210,0.23)" strokeWidth={1} />}
      {proximityGps && <Marker native coordinate={mapCoordinates(proximityGps)} zIndex={6}
        accessibilityLabel="GPS usado para buscar" title="GPS usado para buscar">
        <View style={styles.liveDot} />
      </Marker>}
      {(showDevice || (!device && lastKnown)) && <Marker key="gps" moving coordinate={mapCoordinates(device?.position ?? lastKnown!)} accessibilityLabel={device ? 'Mi ubicación GPS' : 'Última posición aceptada'}
        title={device ? 'Mi ubicación GPS' : 'Última posición aceptada'} zIndex={6}>
        <View style={[styles.liveDot, !device && styles.staleDot]} />
      </Marker>}
      {preview && <Marker key="peaton" moving coordinate={mapCoordinates(preview)} zIndex={8} image={pedestrianImage} title="Persona caminando · Vista previa" />}
    </Map>
    {__DEV__ && <Text style={styles.reviewBadge} accessibilityRole={cartographyPreview ? "button" : undefined}
      onPress={cartographyPreview ? () => setShowProposalPaths(current => !current) : undefined}>{cartographyPreview
      ? 'Propuesta \u00b7 ' + (cartographySynchronized ? networkStatus : 'Rutas desactivadas') + ' \u00b7 ' + cartographyRevision + ' \u00b7 ' + cartographyCounts.paths + ' caminos \u00b7 ' + cartographyCounts.references + ' referencias \u00b7 ' + (showProposalPaths ? 'Ocultar red' : 'Mostrar red')
      : 'Cartograf\u00eda vigente'}{' \u00b7 ' + cartographyBuild + ' \u00b7 ' + sourceState}</Text>}
    <Text style={styles.credit}>
      <Text accessibilityRole="link" onPress={() => {
        void Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => undefined);
      }}>UNS · © OpenStreetMap</Text>
      {' · '}
      <Text accessibilityRole="link" onPress={() => {
        void Linking.openURL('https://research.google/open-buildings/').catch(() => undefined);
      }}>Google Open Buildings</Text>
      {' · '}
      <Text accessibilityRole="link" onPress={() => {
        void Linking.openURL('https://github.com/microsoft/GlobalMLBuildingFootprints').catch(() => undefined);
      }}>Microsoft</Text>
    </Text>
    {device && accuracy === undefined && <View pointerEvents="none" style={styles.uncertainty}>
      <Text style={styles.uncertaintyText}>Ubicación imprecisa</Text>
    </View>}
    {showControls && <View style={[styles.controls, controlTop !== undefined && { top: controlTop }]}>
      {showPathContrast && <IconAction label={walking ? 'Cambiar a mapa general' : 'Cambiar a mapa peatonal'} icon="layers-outline"
        selected={walking} onPress={() => setPathContrast(value => !value)} />}
      {route && !routeContext && <IconAction label="Centrar recorrido" icon="scan-outline"
        onPress={() => { onCameraInteraction?.(); showRegion(region, 250); }} />}
      {(!routeContext && (!route || showCampusControl)) && <IconAction label={resultBounds ? 'Centrar resultados' : 'Centrar campus'} icon="scan-outline" onPress={() => {
          onCameraInteraction?.();
          const frame = resultBounds ?? points;
          if (nativeReady && laidOut && frame.length > 1) fitPoints(frame, { top: 72, right: 34, bottom: 34, left: 34 }, 300);
          else showRegion(region, 250);
        }} />}
      {onLocate && <IconAction label={locateLabel} icon="locate-outline" onPress={onLocate} />}
    </View>}
  </View>;
});

const stylesFor = themed(({ colors }) => StyleSheet.create({
  darkLabel: { backgroundColor: '#252E35', color: '#F7F1E4' },
  labeledPlace: { paddingTop: 19, width: 112, alignItems: 'center' },
  buildingIcon: { width: 21, height: 21 },
  routePlaceIcon: { width: 28, height: 28 },
  placeIcon: { width: 36, height: 36 },
  fountainMarker: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: '#EAF4F7',
    backgroundColor: '#397789', alignItems: 'center', justifyContent: 'center' },
  fountainWater: { width: 14, height: 14, borderRadius: 7, borderWidth: 2,
    borderColor: '#D3EDF2', backgroundColor: '#8BBFCC' },
  placeLabel: { maxWidth: 112, height: 19, fontSize: 11, fontWeight: '700', color: '#243649',
    backgroundColor: '#FFFFFFF4', borderRadius: 6, paddingHorizontal: 6, textAlignVertical: 'center' },
  startDot: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#228457', borderColor: '#FFFFFF', borderWidth: 3 },
  destinationMarker: { alignItems: 'center', gap: 4, paddingBottom: 4 },
  destinationLabel: { backgroundColor: colors.white, color: colors.darkRed, fontSize: 11, fontWeight: '800',
    paddingHorizontal: 7, paddingVertical: 2, borderRadius: 7 },
  destinationPin: { width: 25, height: 25, borderRadius: 14, borderBottomRightRadius: 2, borderWidth: 2,
    borderColor: '#FFFFFF', backgroundColor: '#B3132B', transform: [{ rotate: '45deg' }], alignItems: 'center', justifyContent: 'center' },
  pinCenter: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#FFFFFF' },
  liveDot: { width: GPS_DOT_SIZE, height: GPS_DOT_SIZE, borderRadius: GPS_DOT_SIZE / 2, borderWidth: 3, borderColor: '#FFFFFF', backgroundColor: '#1769D2' },
  networkDot: { width: 9, height: 9, borderRadius: 5, borderWidth: 2, borderColor: '#9A5C0A', backgroundColor: '#FFFFFF' },
  reviewBadge: { position: 'absolute', left: 6, bottom: 19, borderRadius: 5, backgroundColor: colors.white,
    color: colors.text, fontWeight: '700', fontSize: 11, paddingHorizontal: 5, paddingVertical: 3 },
  credit: { position: 'absolute', bottom: 4, right: 6, maxWidth: '96%', color: colors.navy, backgroundColor: colors.white, fontSize: 10, paddingHorizontal: 5 },
  uncertainty: { position: 'absolute', left: 10, bottom: 10, maxWidth: '70%', borderRadius: 10,
    backgroundColor: colors.white, paddingVertical: 5, paddingHorizontal: 9 },
  uncertaintyText: { color: colors.navy, fontSize: 12, fontWeight: '600' },
  staleDot: { backgroundColor: '#657386' },
  container: { flex: 1, overflow: 'hidden', backgroundColor: colors.background },
  controls: { position: 'absolute', top: 10, right: 10, gap: 7 },
}));
