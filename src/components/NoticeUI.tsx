import { Row } from './CampusUI';
import type { IconName } from './CampusUI';
import type { Notice } from '../data/noticeSamples';

export const noticeAppearance = {
  Evento: { icon: 'calendar-outline', tone: 'navy' },
  Mantenimiento: { icon: 'construct-outline', tone: 'amber' },
  Comunicado: { icon: 'megaphone-outline', tone: 'green' },
  Importante: { icon: 'alert-circle-outline', tone: 'red' },
} as const satisfies Record<Notice['type'], { icon: IconName; tone: 'navy' | 'amber' | 'green' | 'red' }>;

export function noticeDate(notice: Notice) {
  return notice.date ? new Date(notice.date).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' }) : undefined;
}

export function NoticeCard({ notice, onPress }: { notice: Notice; onPress: () => void }) {
  return <Row title={notice.title} detail={[notice.type, noticeDate(notice)].filter(Boolean).join(' · ')}
    {...noticeAppearance[notice.type]} onPress={onPress} />;
}
