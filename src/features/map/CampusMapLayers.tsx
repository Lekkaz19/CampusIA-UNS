import { cloneElement, useId, type ReactElement } from 'react';
import { Image, View, type ImageSourcePropType } from 'react-native';
import { GeoJSONSource, Layer, Marker as NativeMarker, ViewAnnotation, Callout, type StyleSpecification } from '@maplibre/maplibre-react-native';
import type { FeatureCollection, LineString, Point, Polygon } from 'geojson';
import paths from '../../../assets/cartografia/caminos-campus.json';
import context from '../../../assets/cartografia/entorno-osm.json';
import clippedStreets from '../../../assets/cartografia/calles-entorno-recortadas.json';
import { cartographyPreview, proposedContext, proposedPaths } from './cartographyPreview';
import { geodesicRing, type LatLng } from './mapGeometry';
import type { Position } from '../../shared/services/campus';

const palette = {
  light: { background: '#E9E6DD', campus: '#F5F0E4', boundary: '#788C76', street: '#D7D2C6', streetEdge: '#B5ACA0',
    building: '#C5A98B', buildingQuiet: '#D7C9B5', buildingEdge: '#8E745D', green: '#A9C799', garden: '#BDCE9C',
    sport: '#9BC6B0', square: '#E1CEAC', surface: '#DEDBD1', tree: '#58834D', access: '#745323',
    path: '#FFFFFF', pathEdge: '#C0B6A6', walking: '#F8DA9A', walkingEdge: '#A88B56' },
  dark: { background: '#22282B', campus: '#2C3232', boundary: '#8BA28B', street: '#3E4549', streetEdge: '#687477',
    building: '#866B55', buildingQuiet: '#64584B', buildingEdge: '#C3A78D', green: '#385C48', garden: '#47634A',
    sport: '#355D5A', square: '#635948', surface: '#4B514E', tree: '#85B87D', access: '#F6D48D',
    path: '#515D61', pathEdge: '#879092', walking: '#D7B275', walkingEdge: '#776345' },
};

export type MapTone = keyof typeof palette;
const styleFor = (tone: MapTone): StyleSpecification => ({
  version: 8, sources: {},
  layers: [{ id: 'fondo-campus', type: 'background', paint: { 'background-color': palette[tone].background } }],
});
export const campusStyles = { light: styleFor('light'), dark: styleFor('dark') };

const campusPaths: FeatureCollection<LineString> = {
  type: 'FeatureCollection',
  // El inventario local caminos_uns identifica el tramo 103 como vehicular/peatonal.
  features: (cartographyPreview ? proposedPaths as FeatureCollection<LineString>['features'] :
    (paths as FeatureCollection<LineString>).features).map(path => ({
    ...path, properties: { mixed: path.id === 'camino:103' },
  })),
};
export const campusPathPositions = campusPaths.features.flatMap(path => path.geometry.coordinates);

const osmContext = { ...context, features: cartographyPreview ? proposedContext : [
  ...context.features.filter(feature => feature.properties.kind !== 'street'), ...clippedStreets.features,
] } as FeatureCollection<LineString | Polygon | Point, { kind: string }>;
export const osmBuildingLabels = context.features.flatMap(feature => {
  const { kind, name, labelPosition } = feature.properties;
  return kind === 'building' && name && labelPosition?.length === 2
    ? [{ id: feature.id, name, position: labelPosition as Position }] : [];
});

export function OSMContext({ tone, walking }: { tone: MapTone; walking: boolean }) {
  const ink = palette[tone];
  return <GeoJSONSource id="entorno-osm" data={osmContext}>
    <Layer id="area-referencial-campus" type="fill" filter={['==', ['get', 'kind'], 'campus']}
      paint={{ 'fill-color': ink.campus }} />
    <Layer id="limite-referencial-campus" type="line" filter={['==', ['get', 'kind'], 'campus']}
      paint={{ 'line-color': ink.boundary, 'line-width': 1.2, 'line-dasharray': [4, 3] }} />
    <Layer id="borde-calles-entorno" type="line" filter={['==', ['get', 'kind'], 'street']}
      layout={{ 'line-cap': 'round', 'line-join': 'round' }}
      paint={{ 'line-color': ink.streetEdge, 'line-opacity': walking ? .22 : .52, 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 2, 21, 22] }} />
    <Layer id="calles-entorno" type="line" filter={['==', ['get', 'kind'], 'street']}
      layout={{ 'line-cap': 'round', 'line-join': 'round' }}
      paint={{ 'line-color': ink.street, 'line-opacity': walking ? .40 : .68, 'line-width': ['interpolate', ['linear'], ['zoom'], 15, 1, 21, 14] }} />
    <Layer id="areas-uso-osm" type="fill" filter={['in', ['get', 'kind'], ['literal', ['sport', 'green', 'garden', 'square', 'surface']]]}
      paint={{ 'fill-color': ['match', ['get', 'kind'], 'sport', ink.sport, 'green', ink.green, 'garden', ink.garden, 'square', ink.square,
        ['match', ['get', 'surface'], ['grass', 'artificial_turf'], ink.sport, ['concrete', 'paving_stones', 'paved'], ink.square, ink.surface]],
        'fill-opacity': walking ? .57 : .9 }} />
    <Layer id="borde-edificios-osm" type="line" minzoom={16} filter={['==', ['get', 'kind'], 'building']}
      paint={{ 'line-color': ink.buildingEdge, 'line-opacity': .24, 'line-width': ['interpolate', ['linear'], ['zoom'], 16, 1, 21, 4] }} />
    <Layer id="edificios-osm" type="fill" filter={['==', ['get', 'kind'], 'building']}
      paint={{ 'fill-color': walking ? ink.buildingQuiet : ink.building, 'fill-outline-color': ink.buildingEdge }} />
    <Layer id="superficie-senderos-osm" type="line" minzoom={18} filter={['==', ['get', 'kind'], 'walk_surface']}
      layout={{ 'line-cap': 'round', 'line-join': 'round' }}
      paint={{ 'line-color': ink.streetEdge, 'line-width': 2, 'line-dasharray': [1, 2] }} />
    <Layer id="alineaciones-arbolado-osm" type="line" minzoom={17} filter={['==', ['get', 'kind'], 'tree_row']}
      paint={{ 'line-color': ink.tree, 'line-width': 2, 'line-dasharray': [1, 2] }} />
    <Layer id="arbolado-osm" type="circle" minzoom={17} filter={['==', ['get', 'kind'], 'tree']}
      paint={{ 'circle-radius': ['interpolate', ['linear'], ['zoom'], 17, 2, 21, 6],
        'circle-color': ink.tree, 'circle-opacity': walking ? .62 : .88 }} />
    <Layer id="accesos-osm" type="circle" minzoom={walking ? 16 : 18} filter={['==', ['get', 'kind'], 'access']}
      paint={{ 'circle-radius': walking ? 5 : 3, 'circle-color': ink.access, 'circle-stroke-color': ink.path,
        'circle-stroke-width': 1.5 }} />
  </GeoJSONSource>;
}

// Referencia discreta mientras falten superficies verificadas de veredas interiores.
export function CampusPaths({ tone, walking, contextOnly = false }: { tone: MapTone; walking: boolean; contextOnly?: boolean }) {
  const ink = palette[tone];
  return <GeoJSONSource id="caminos-campus" data={campusPaths}>
    {cartographyPreview && <Layer id="caminos-propuesta" type="line"
      layout={{ 'line-cap': 'round', 'line-join': 'round' }}
      paint={{ 'line-color': tone === 'dark' ? '#9DDFD7' : '#12695B', 'line-opacity': .93,
        'line-width': ['interpolate', ['linear'], ['zoom'], 14, 1.5, 20, 4] }} />}
    {!cartographyPreview && <Layer id="pista-mixta-referencial" type="line" minzoom={15} filter={['==', ['get', 'mixed'], true]}
      layout={{ 'line-cap': 'round', 'line-join': 'round' }}
      paint={{ 'line-color': ink.streetEdge, 'line-opacity': .62,
        'line-width': ['interpolate', ['linear'], ['zoom'], 15, 1.5, 21, 8] }} />}
    {!cartographyPreview && !contextOnly && <Layer id="senderos-referenciales" type="line" minzoom={walking ? 16 : 17.5} filter={['==', ['get', 'mixed'], false]}
      layout={{ 'line-cap': 'round', 'line-join': 'round' }}
      paint={{ 'line-color': walking ? ink.walkingEdge : ink.pathEdge, 'line-opacity': walking ? .62 : .5,
        'line-width': ['interpolate', ['linear'], ['zoom'], 16, 1, 21, walking ? 3.5 : 2.3] }} />}
  </GeoJSONSource>;
}

export function Polyline({ coordinates, strokeColor, strokeWidth, lineDashPattern }: {
  coordinates: LatLng[]; strokeColor: string; strokeWidth: number; lineDashPattern?: number[];
}) {
  const id = useId();
  if (coordinates.length < 2) return null;
  return <GeoJSONSource id={id} data={{ type: 'LineString', coordinates: coordinates.map(p => [p.longitude, p.latitude]) }}>
    <Layer id={id + '-line'} type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }}
      paint={{ 'line-color': strokeColor, 'line-width': strokeWidth,
        ...(lineDashPattern ? { 'line-dasharray': lineDashPattern.map(length => length / strokeWidth) } : {}) }} />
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
