import { cloneElement, useId, type ReactElement } from 'react';
import { Image, View, type ImageSourcePropType } from 'react-native';
import { GeoJSONSource, Layer, Marker as NativeMarker, ViewAnnotation, Callout, type StyleSpecification } from '@maplibre/maplibre-react-native';
import type { FeatureCollection, LineString, Polygon } from 'geojson';
import paths from '../../../assets/cartografia/caminos-campus.json';
import context from '../../../assets/cartografia/entorno-osm.json';
import { geodesicRing, type LatLng } from './mapGeometry';

export const campusStyle: StyleSpecification = {
  version: 8, sources: {},
  layers: [{ id: 'fondo-campus', type: 'background', paint: { 'background-color': '#EDF1EB' } }],
};

const campusPaths = paths as FeatureCollection<LineString>;
export const campusPathPositions = campusPaths.features.flatMap(path => path.geometry.coordinates);

const osmContext = context as FeatureCollection<LineString | Polygon, { kind: string }>;

export function OSMContext() {
  return <GeoJSONSource id="entorno-osm" data={osmContext}>
    <Layer id="area-referencial-campus" type="fill" filter={['==', ['get', 'kind'], 'campus']}
      paint={{ 'fill-color': '#F4F6F2' }} />
    <Layer id="limite-referencial-campus" type="line" filter={['==', ['get', 'kind'], 'campus']}
      paint={{ 'line-color': '#A0B4AA', 'line-width': 1, 'line-dasharray': [4, 3] }} />
    <Layer id="calles-entorno" type="line" filter={['==', ['get', 'kind'], 'street']}
      layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#CFD6DD', 'line-width': 4 }} />
    <Layer id="areas-uso-osm" type="fill" filter={['in', ['get', 'kind'], ['literal', ['building', 'sport', 'green', 'square']]]}
      paint={{ 'fill-color': ['match', ['get', 'kind'], 'building', '#D4DBDF', 'sport', '#CFE3D3', 'green', '#CDE3CA', '#E7E1D3'],
        'fill-outline-color': '#AEBAB7' }} />
  </GeoJSONSource>;
}

export function CampusPaths({ contrast }: { contrast: boolean }) {
  return <GeoJSONSource id="caminos-campus" data={campusPaths}>
    <Layer id="borde-caminos" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }}
      paint={{ 'line-color': '#FFFFFF', 'line-width': contrast ? 6 : 4 }} />
    <Layer id="trazos-caminos" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }}
      paint={{ 'line-color': contrast ? '#687F77' : '#B2C0B8', 'line-width': contrast ? 3 : 1.5 }} />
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
