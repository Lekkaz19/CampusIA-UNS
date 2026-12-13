import { cloneElement, useId, type ReactElement } from 'react';
import { Image, View, type ImageSourcePropType } from 'react-native';
import { GeoJSONSource, Layer, Marker as NativeMarker, ViewAnnotation, Callout, type FilterSpecification, type StyleSpecification } from '@maplibre/maplibre-react-native';
import type { FeatureCollection, LineString, Point, Polygon } from 'geojson';
import paths from '../../../assets/cartografia/caminos-campus.json';
import context from '../../../assets/cartografia/entorno-osm.json';
import interior from '../../../assets/cartografia/contexto-interior-osm.json';
import microsoftFootprints from '../../../assets/cartografia/huellas-campus-ms.json';
import googleFootprints from '../../../assets/cartografia/huellas-campus-google.json';
import clippedStreets from '../../../assets/cartografia/calles-entorno-recortadas.json';
import { cartographyPreview, cartographyRevision, proposedMap } from './cartographyPreview';
import { geodesicRing, type LatLng } from './mapGeometry';
import type { Position } from '../../shared/services/campus';

const palette = {
  light: { background: '#E9E6DD', campus: '#F5F0E4', boundary: '#788C76', street: '#D7D2C6', streetEdge: '#B5ACA0', pavement: '#FBF6E9', paving: '#EBDABE', courtEdge: '#658F7E',
    building: '#E4D7C7', buildingNamed: '#DCC5AA', buildingEdge: '#A18B75', buildingDepth: '#8B7157', green: '#A9C799', garden: '#BDCE9C',
    sport: '#9BC6B0', square: '#E1CEAC', surface: '#DEDBD1', tree: '#58834D', access: '#745323',
    path: '#FFFFFF', pathEdge: '#C0B6A6', walking: '#F8DA9A', walkingEdge: '#A88B56' },
  dark: { background: '#22282B', campus: '#2C3232', boundary: '#8BA28B', street: '#3E4549', streetEdge: '#687477', pavement: '#585853', paving: '#665947', courtEdge: '#64897E',
    building: '#50453E', buildingNamed: '#66564A', buildingEdge: '#98826E', buildingDepth: '#17191C', green: '#385C48', garden: '#47634A',
    sport: '#355D5A', square: '#635948', surface: '#4B514E', tree: '#85B87D', access: '#F6D48D',
    path: '#515D61', pathEdge: '#879092', walking: '#D7B275', walkingEdge: '#776345' },
};

export type MapTone = keyof typeof palette;
const styleFor = (tone: MapTone): StyleSpecification => ({
  version: 8, sources: {},
  layers: [{ id: 'fondo-campus', type: 'background', paint: { 'background-color': palette[tone].background } }],
});
export const campusStyles = { light: styleFor('light'), dark: styleFor('dark') };

const campusPaths = cartographyPreview ? proposedMap.features.filter(feature => feature.geometry.type === 'LineString' &&
  feature.properties.kind === 'path') : (paths as FeatureCollection<LineString>).features;
export const campusPathPositions = campusPaths.flatMap(path => path.geometry.type === 'LineString' ? path.geometry.coordinates : []);

// Ejes ya levantados en la propuesta. El ancho de los trazos es simbología de pantalla.
const visualWalks = new Map([
  ['camino:37', -3], ['camino:38', -2], ['camino:56', -2], ['camino:57', 0], ['camino:58', 0],
]);
const plazaLines = new Set(['way/1199260837', 'way/1199260838']);
const nursingFootprint = 'google-ob:8c181891fbabdfb5';
const localDetails = proposedMap.features.flatMap(feature => {
  if (feature.id === 'ubicacion:7' && feature.geometry.type === 'Point') {
    return [{ ...feature, id: 'detalle:fuente-plaza-central', properties: { kind: 'fountain_symbol' } }];
  }
  const from = visualWalks.get(String(feature.id));
  if (from === undefined || feature.geometry.type !== 'LineString') return [];
  return [{ ...feature, id: 'detalle:' + feature.id,
    geometry: { ...feature.geometry, coordinates: feature.geometry.coordinates.slice(from) },
    properties: { kind: 'walk_surface', campusPaving: true,
      nursingWalk: feature.id === 'camino:37' || feature.id === 'camino:38' } }];
});

// Detecciones retiradas de la visualización después de revisar el baño y la plaza.
const hiddenFootprints = new Set([
  'google-ob:9372e1f498e1e5ed',
  'google-ob:bda5ea6737f941d6',
  'google-ob:31972acf320d4939',
]);

const osmContext = { type: 'FeatureCollection', features: [
  ...(cartographyPreview ? proposedMap.features : [
    ...context.features.filter(feature => feature.properties.kind !== 'street'), ...clippedStreets.features,
  ]),
  ...interior.features.filter(feature => !plazaLines.has(feature.id)).map(feature => feature.id === 'way/607820007'
    ? { ...feature, properties: { ...feature.properties, kind: 'pedestrian_area' } } : feature),
  ...localDetails,
  ...microsoftFootprints.features,
  ...googleFootprints.features.filter(feature => !hiddenFootprints.has(feature.id)).map(feature =>
    feature.id === nursingFootprint
      ? { ...feature, properties: { ...feature.properties, nursingFootprint: true } }
      : feature),
] } as FeatureCollection<LineString | Polygon | Point, { kind: string; name?: string; labelPosition?: Position }>;
export const cartographySourceId = cartographyPreview ? 'campus-propuesta-' + cartographyRevision : 'entorno-osm';
export const cartographyLayerIds = ['caminos-propuesta', 'referencias-propuesta', 'calles-entorno', 'superficie-senderos-osm'];
export const osmBuildingLabels = osmContext.features.flatMap(feature => {
  const { kind, name, labelPosition } = feature.properties;
  return kind === 'building' && name && labelPosition?.length === 2
    ? [{ id: feature.id, name, position: labelPosition as Position }] : [];
});

export function OSMContext({ tone, walking, showProposalPaths, nursingSelected }: {
  tone: MapTone; walking: boolean; showProposalPaths: boolean; nursingSelected: boolean;
}) {
  const ink = palette[tone];
  const serviceRoad: FilterSpecification =
    ['any', ['==', ['get', 'kind'], 'service_road'], ['==', ['get', 'pathType'], 'vehicular/peatonal']];
  return <GeoJSONSource key={cartographySourceId} id={cartographySourceId} data={osmContext} tolerance={cartographyPreview ? 0 : undefined}>
    <Layer key="area-referencial-campus" id="area-referencial-campus" type="fill" filter={['==', ['get', 'kind'], 'campus']}
      paint={{ 'fill-color': ink.campus }} />
    <Layer key="limite-referencial-campus" id="limite-referencial-campus" type="line" filter={['==', ['get', 'kind'], 'campus']}
      paint={{ 'line-color': ink.boundary, 'line-width': .8, 'line-opacity': .36 }} />
    <Layer key="borde-calles-entorno" id="borde-calles-entorno" type="line" filter={['==', ['get', 'kind'], 'street']}
      layout={{ 'line-cap': 'round', 'line-join': 'round' }}
      paint={{ 'line-color': ink.streetEdge, 'line-opacity': walking ? .22 : .52, 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 2, 21, 22] }} />
    <Layer key="calles-entorno" id="calles-entorno" type="line" filter={['==', ['get', 'kind'], 'street']}
      layout={{ 'line-cap': 'round', 'line-join': 'round' }}
      paint={{ 'line-color': ink.street, 'line-opacity': walking ? .40 : .68, 'line-width': ['interpolate', ['linear'], ['zoom'], 15, 1, 21, 14] }} />
    <Layer key="areas-uso-osm" id="areas-uso-osm" type="fill" filter={['in', ['get', 'kind'], ['literal', ['sport', 'green', 'garden', 'square', 'surface', 'parking', 'pedestrian_area']]]}
      paint={{ 'fill-color': ['match', ['get', 'kind'], 'sport', ink.sport, 'green', ink.green, 'garden', ink.garden, 'square', ink.square, 'parking', ink.street,
        'pedestrian_area', ink.paving,
        ['match', ['get', 'surface'], ['grass', 'artificial_turf'], ink.sport, ['concrete', 'paving_stones', 'paved'], ink.square, ink.surface]],
        'fill-opacity': walking ? .72 : .91 }} />
    <Layer key="contorno-explanada-campus" id="contorno-explanada-campus" type="line" minzoom={16}
      filter={['==', ['get', 'kind'], 'pedestrian_area']}
      paint={{ 'line-color': ink.streetEdge, 'line-width': 1, 'line-opacity': .75 }} />
    <Layer key="borde-corredores-campus" id="borde-corredores-campus" type="line" minzoom={16} filter={serviceRoad}
      layout={{ 'line-cap': 'round', 'line-join': 'round' }}
      paint={{ 'line-color': ink.streetEdge, 'line-opacity': .75,
        'line-width': ['interpolate', ['linear'], ['zoom'], 16, 1.5, 19, 6.5, 21, 12] }} />
    <Layer key="corredores-campus" id="corredores-campus" type="line" minzoom={16} filter={serviceRoad}
      layout={{ 'line-cap': 'round', 'line-join': 'round' }}
      paint={{ 'line-color': ['case', ['has', 'pathType'], ink.paving, ink.street],
        'line-width': ['interpolate', ['linear'], ['zoom'], 16, 1, 19, 5, 21, 10] }} />
    <Layer key="contorno-canchas-osm" id="contorno-canchas-osm" type="line" minzoom={16}
      filter={['==', ['get', 'kind'], 'sport']}
      paint={{ 'line-color': ink.courtEdge, 'line-width': 1, 'line-opacity': .8 }} />
    <Layer key="borde-superficie-senderos-osm" id="borde-superficie-senderos-osm" type="line" minzoom={16}
      filter={['==', ['get', 'kind'], 'walk_surface']}
      layout={{ 'line-cap': 'round', 'line-join': 'round' }}
      paint={{ 'line-color': ink.streetEdge, 'line-opacity': walking ? .64 : .48,
        'line-width': ['interpolate', ['linear'], ['zoom'], 16, 1.4, 19, 5, 21, 10] }} />
    <Layer key="superficie-senderos-osm" id="superficie-senderos-osm" type="line" minzoom={16} filter={['==', ['get', 'kind'], 'walk_surface']}
      layout={{ 'line-cap': 'round', 'line-join': 'round' }}
      paint={{ 'line-color': ['case', ['==', ['get', 'nursingWalk'], true], tone === 'dark' ? '#988464' : '#C9B090',
          ['==', ['get', 'campusPaving'], true], ink.paving,
          ['match', ['get', 'surface'], ['paving_stones', 'sett', 'brick'], ink.paving, ink.pavement]],
        'line-opacity': .92, 'line-width': ['interpolate', ['linear'], ['zoom'], 16, .7, 19, 3.5, 21, 8] }} />
    <Layer key="explanada-simbolica-plaza-central" id="explanada-simbolica-plaza-central" type="circle" minzoom={17}
      filter={['==', ['get', 'kind'], 'fountain_symbol']}
      paint={{ 'circle-color': ink.paving, 'circle-opacity': .93,
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 17, 9, 19, 22, 21, 34],
        'circle-stroke-color': ink.streetEdge, 'circle-stroke-width': 1 }} />
    <Layer key="fuente-plaza-central" id="fuente-plaza-central" type="circle" minzoom={17}
      filter={['==', ['get', 'kind'], 'fountain_symbol']}
      paint={{ 'circle-color': tone === 'dark' ? '#679DAC' : '#8BBFCC',
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 17, 4, 20, 13, 21, 17],
        'circle-stroke-color': ink.pavement, 'circle-stroke-width': 2 }} />
    <Layer key="relieve-edificios-osm" id="relieve-edificios-osm" type="fill" minzoom={16} filter={['==', ['get', 'kind'], 'building']}
      paint={{ 'fill-color': ink.buildingDepth, 'fill-translate': [2, 3], 'fill-translate-anchor': 'viewport',
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 16, .08, 19, .5] }} />
    <Layer key="edificios-osm" id="edificios-osm" type="fill" filter={['==', ['get', 'kind'], 'building']}
      paint={{ 'fill-color': ['case', ['has', 'name'], ink.buildingNamed, ink.building], 'fill-outline-color': ink.buildingEdge }} />
    <Layer key="contorno-enfermeria" id="contorno-enfermeria" type="line" minzoom={16}
      filter={['==', ['get', 'nursingFootprint'], true]}
      paint={{ 'line-color': nursingSelected ? (tone === 'dark' ? '#82B5F5' : '#1769D2') : ink.buildingEdge,
        'line-width': nursingSelected ? 2 : 1.2 }} />
    <Layer key="alineaciones-arbolado-osm" id="alineaciones-arbolado-osm" type="line" minzoom={17} filter={['==', ['get', 'kind'], 'tree_row']}
      paint={{ 'line-color': ink.tree, 'line-width': 2, 'line-opacity': .42 }} />
    <Layer key="arbolado-osm" id="arbolado-osm" type="circle" minzoom={16} filter={['==', ['get', 'kind'], 'tree']}
      paint={{ 'circle-radius': ['interpolate', ['linear'], ['zoom'], 17, 2, 21, 6],
        'circle-color': ink.tree, 'circle-stroke-color': ink.campus, 'circle-stroke-width': .65,
        'circle-opacity': walking ? .72 : .9 }} />
    <Layer key="accesos-osm" id="accesos-osm" type="circle" minzoom={walking ? 16 : 18} filter={['==', ['get', 'kind'], 'access']}
      paint={{ 'circle-radius': walking ? 5 : 3, 'circle-color': ink.access, 'circle-stroke-color': ink.path,
        'circle-stroke-width': 1.5 }} />
    <Layer key="referencias-propuesta" id="referencias-propuesta" type="circle" filter={['==', ['get', 'kind'], 'reference']}
      layout={{ visibility: cartographyPreview && showProposalPaths ? 'visible' : 'none' }}
      paint={{ 'circle-radius': 2, 'circle-color': ink.access }} />
    <Layer key="caminos-propuesta" id="caminos-propuesta" type="line" filter={['==', ['get', 'kind'], 'path']}
      layout={{ 'line-cap': 'round', 'line-join': 'round', visibility: cartographyPreview && showProposalPaths ? 'visible' : 'none' }}
      paint={{ 'line-color': tone === 'dark' ? '#9DDFD7' : '#12695B', 'line-opacity': .93,
        'line-width': ['interpolate', ['linear'], ['zoom'], 14, 1.5, 20, 4] }} />
  </GeoJSONSource>;
}

export function Polyline({ coordinates, strokeColor, strokeWidth }: {
  coordinates: LatLng[]; strokeColor: string; strokeWidth: number;
}) {
  const id = useId();
  if (coordinates.length < 2) return null;
  return <GeoJSONSource id={id} data={{ type: 'LineString', coordinates: coordinates.map(p => [p.longitude, p.latitude]) }}>
    <Layer id={id + '-line'} type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }}
      paint={{ 'line-color': strokeColor, 'line-width': strokeWidth }} />
  </GeoJSONSource>;
}

export function Circle({ center, radius, fillColor, strokeColor, strokeWidth }: {
  center: LatLng; radius: number; fillColor: string; strokeColor: string; strokeWidth: number;
}) {
  const id = useId();
  return <GeoJSONSource id={id} data={{ type: 'Polygon', coordinates: [geodesicRing(center, radius)] }}>
    <Layer id={id + '-fill'} type="fill" paint={{ 'fill-color': fillColor }} />
    <Layer id={id + '-edge'} type="line" paint={{ 'line-color': strokeColor, 'line-width': strokeWidth }} />
  </GeoJSONSource>;
}

export function Marker({ coordinate, image, children, onPress, title, description, accessibilityLabel, zIndex, moving, native, anchor }: {
  coordinate: LatLng; image?: ImageSourcePropType; children?: ReactElement; onPress?: () => void;
  title?: string; description?: string; accessibilityLabel?: string; zIndex?: number; moving?: boolean;
  native?: boolean; anchor?: 'center' | 'bottom';
}) {
  const id = useId();
  const point = [coordinate.longitude, coordinate.latitude] as [number, number];
  const picture = children ?? <Image source={image} accessibilityLabel={accessibilityLabel ?? title}
    resizeMode="contain" style={{ width: 36, height: 36 }} />;
  if (onPress || moving || native) return <NativeMarker id={id} lngLat={point} anchor={anchor} onPress={onPress} accessibilityRole={onPress ? 'button' : 'image'}
    accessibilityLabel={accessibilityLabel ?? title} style={{ zIndex }}>
    {moving ? <View collapsable={false} pointerEvents="none">{picture}</View> : picture}
  </NativeMarker>;
  return <ViewAnnotation id={id} lngLat={point} title={title} snippet={description}
    children={title ? [cloneElement(picture, { key: 'picture' }), <Callout key="title" title={title} />] : picture} />;
}
