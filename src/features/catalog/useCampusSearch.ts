import { campusApi } from '../../shared/services/campus';
import { useCampusResource } from '../../shared/hooks/useCampusResource';
import type { SearchGroup } from './campusCategories';

function load(key: string, signal: AbortSignal) {
  const [term, group, limit]: [string, SearchGroup | null, number] = JSON.parse(key);
  return campusApi.search(term, undefined, signal, group ?? undefined, limit);
}

export function useCampusSearch(query: string, group?: SearchGroup, limit = 18, enabled = true) {
  const term = query.trim();
  return useCampusResource(enabled && (term || group) ? JSON.stringify([term, group ?? null, limit]) : undefined,
    load, term ? 250 : 0);
}

