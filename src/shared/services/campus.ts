// Fachada compatible con los consumidores históricos.
import { catalogApi } from '../../features/catalog/catalogService.ts';
import { proximityApi } from '../../features/catalog/proximityService.ts';
import { navigationApi } from '../../features/navigation/navigationService.ts';
import { mimiApi } from '../../features/mimi/mimiService.ts';
import { request } from './http.ts';

export { CampusApiError, apiBase } from './http.ts';
export { accountRequest, bindPrivateSession } from './privateSession.ts';
export { invalidateLocationCatalog } from '../../features/catalog/catalogService.ts';
export { assistantValidationCase } from '../../features/mimi/mimiService.ts';
export type { Category, Location, Building, Room, BuildingDetail, EntityType, SearchResult,
  CampusFeature, CampusGeoJSON } from '../../features/catalog/catalogService.ts';
export type { NearbyQuery, NearbyPlace, NearbyNotice, NearbyReply } from '../../features/catalog/proximityService.ts';
export type { WalkingRoute } from '../../features/navigation/navigationService.ts';
export type { AssistantContext, AssistantAction, AssistantReply } from '../../features/mimi/mimiService.ts';
export type { LineString, Point, Position } from '../types/geography.ts';

export const campusApi = {
  ...catalogApi, ...proximityApi, ...navigationApi, ...mimiApi,
  health: (signal: AbortSignal) => request<{ estado: 'ok'; base_de_datos: 'disponible' }>('/health', signal),
};
