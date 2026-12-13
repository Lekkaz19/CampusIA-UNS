import type { FeatureCollection, LineString, Point, Polygon } from 'geojson';
import type { Location } from '../../shared/services/campus';

type ProposalProperties = { kind: string; name?: string; labelPosition?: [number, number]; pathType?: string };
export const cartographyRevision = 'a299dde54113';
export const cartographySynchronized = __DEV__ && process.env.EXPO_PUBLIC_CARTOGRAPHY_NETWORK === cartographyRevision;
export const cartographyPreview = cartographySynchronized || __DEV__ && process.env.EXPO_PUBLIC_CARTOGRAPHY_PREVIEW === '1';
export const proposedMap: FeatureCollection<LineString | Point | Polygon, ProposalProperties> = cartographyPreview
  ? require('../../../assets/cartografia/revision-i423-213/propuesta.json')
  : { type: 'FeatureCollection', features: [] };
const { features } = proposedMap;
export const cartographyBuild = __DEV__ ? process.env.EXPO_PUBLIC_CARTOGRAPHY_BUILD ?? 'commit sin declarar' : '';
const references = new Map(features.flatMap(feature => feature.properties.kind === 'reference' && feature.geometry.type === 'Point'
  ? [[feature.id, feature.geometry] as const] : []));

export const cartographyCounts = { paths: features.filter(feature => feature.properties.kind === 'path').length, references: references.size };

export function previewLocation(place: Location): Location {
  const geometry = references.get('ubicacion:' + place.fid);
  return geometry ? { ...place, geometria: { type: 'Point', coordinates: [geometry.coordinates[0], geometry.coordinates[1]] } } : place;
}
