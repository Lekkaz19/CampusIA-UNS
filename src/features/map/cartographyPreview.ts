import type { FeatureCollection, LineString, Point, Polygon } from 'geojson';
import type { Location } from '../../shared/services/campus';

type ProposalProperties = { kind: string; name?: string; labelPosition?: [number, number]; pathType?: string };
export const cartographyPreview = __DEV__ && process.env.EXPO_PUBLIC_CARTOGRAPHY_PREVIEW === '1';
const features = cartographyPreview
  ? (require('../../../assets/cartografia/revision-i423/propuesta.json') as FeatureCollection<LineString | Point | Polygon, ProposalProperties>).features
  : [];
export const proposedPaths = features.filter(feature => feature.properties.kind === 'path');
export const proposedContext = features.filter(feature =>
  feature.properties.kind !== 'path' && feature.properties.kind !== 'reference');

const references = new Map(features.flatMap(feature => feature.properties.kind === 'reference' && feature.geometry.type === 'Point'
  ? [[feature.id, feature.geometry] as const] : []));

export function previewLocation(place: Location): Location {
  const geometry = references.get('ubicacion:' + place.fid);
  return geometry ? { ...place, geometria: { type: 'Point', coordinates: [geometry.coordinates[0], geometry.coordinates[1]] } } : place;
}
