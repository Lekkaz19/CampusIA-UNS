import type { Notice } from '../api/account.ts';

export type NoticeHighlight = Pick<Notice, 'id' | 'titulo' | 'categoria' | 'importancia' | 'prueba' | 'vence'> & {
  resumen: string;
};
export type NoticeLocation = { total: number; pruebas: number; alta: boolean; destacados: NoticeHighlight[] };
export type NoticeMap = { generado: string; proximo_cambio: string | null; ubicaciones: Record<string, NoticeLocation> };
export type NoticeBadge = 'normal' | 'high';

export function groupNoticeBadge(places: { fid: number }[], notices: NoticeMap['ubicaciones']): NoticeBadge | undefined {
  const groups = places.map(place => notices[place.fid]);
  if (groups.some(group => group?.alta)) return 'high';
  return groups.some(group => group?.total) ? 'normal' : undefined;
}

export function noticeRefreshDelay(result: NoticeMap) {
  const seconds = result.proximo_cambio ? Date.parse(result.proximo_cambio) - Date.parse(result.generado) : Infinity;
  return Math.max(300, Math.min(30_000, seconds + 120));
}

