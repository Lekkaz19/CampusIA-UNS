import type { NoticeBadge, NoticeMap } from '../features/notices/types.ts';
export type { NoticeBadge, NoticeHighlight, NoticeLocation, NoticeMap } from '../features/notices/types.ts';

export function groupNoticeBadge(places: { fid: number }[], notices: NoticeMap['ubicaciones']): NoticeBadge | undefined {
  const groups = places.map(place => notices[place.fid]);
  if (groups.some(group => group?.alta)) return 'high';
  return groups.some(group => group?.total) ? 'normal' : undefined;
}

export function noticeRefreshDelay(result: NoticeMap) {
  const seconds = result.proximo_cambio ? Date.parse(result.proximo_cambio) - Date.parse(result.generado) : Infinity;
  return Math.max(300, Math.min(30_000, seconds + 120));
}

