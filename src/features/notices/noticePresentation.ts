import { allOptionsVisual } from '../catalog/campusCategories.ts';
import type { NoticeCategory } from '../../shared/services/account';

export const noticeCategories: NoticeCategory[] = ['comunicado', 'evento', 'mantenimiento', 'importante'];
export const noticeVisual = {
  evento: { icon: 'calendar-outline', tone: 'navy', description: 'Actividades y encuentros universitarios' },
  mantenimiento: { icon: 'construct-outline', tone: 'amber', description: 'Trabajos e interrupciones de servicio' },
  comunicado: { icon: 'megaphone-outline', tone: 'green', description: 'Información general para el campus' },
  importante: { icon: 'alert-circle-outline', tone: 'red', description: 'Información que requiere atención' },
} as const;
export const noticeStatusVisual = {
  publicado: { icon: 'checkmark-circle-outline', tone: 'green' },
  programado: { icon: 'calendar-outline', tone: 'navy' },
  borrador: { icon: 'document-text-outline', tone: 'navy' },
  vencido: { icon: 'time-outline', tone: 'amber' },
  retirado: { icon: 'archive-outline', tone: 'red' },
} as const;
export type NoticeVisibleState = keyof typeof noticeStatusVisual;

export function noticeCategoryOption(value: string) {
  return noticeVisual[value as NoticeCategory] ?? allOptionsVisual;
}

export function noticeStateOption(value: string) {
  return noticeStatusVisual[value as NoticeVisibleState] ?? allOptionsVisual;
}

export const noticeStates = ['Todos', 'publicado', 'programado', 'borrador', 'vencido', 'retirado'];
export const noticeLabels: Record<string, string> = {
  Todos: 'Todos', publicado: 'Publicado', programado: 'Programado', borrador: 'Borrador',
  vencido: 'Vencido', retirado: 'Retirado', comunicado: 'Comunicado', evento: 'Evento',
  mantenimiento: 'Mantenimiento', importante: 'Importante',
};
