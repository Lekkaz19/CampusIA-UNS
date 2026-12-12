import { themed, useAppearance } from '../../shared/theme/AppearanceProvider';
import type { Tone } from '../../shared/theme/palette';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Notice } from './types';
import { limaLabel } from '../../shared/utils/limaTime';
import { noticeLabels, noticeStatusVisual, noticeVisual, type NoticeVisibleState } from './noticePresentation';
import { IconAction } from '../../shared/components/OverlayControls';
import { useCampusStyles, Tile, type IconName } from '../../shared/components/CampusUI';


type NoticeIdentity = Pick<Notice, 'titulo' | 'categoria' | 'importancia' | 'prueba'>;
type NoticeContent = NoticeIdentity & Partial<Pick<Notice, 'descripcion' | 'vence' | 'publicado' | 'inicio' | 'creado' | 'fid' | 'lugar_nombre'>>;
const priority = (item: NoticeIdentity) => item.categoria === 'importante' || item.importancia === 2;
const appearanceFor = (item: NoticeIdentity) => ({ ...noticeVisual[item.categoria], tone: priority(item) ? 'red' as const : noticeVisual[item.categoria].tone });

export function NoticeTag({ label, icon, tone = 'navy' }: { label: string; icon: IconName; tone?: Tone }) {
  const theme = useAppearance();
  const { tones } = theme;
  const styles = stylesFor(theme);
  const [ink, tint] = tones[tone];
  return <View style={[styles.tag, { backgroundColor: tint }]}>
    <Ionicons name={icon} size={13} color={ink} />
    <Text style={[styles.tagLabel, { color: ink }]}>{label}</Text>
  </View>;
}

export function NoticeTestLabel({ plural = false }: { plural?: boolean }) {
  return <NoticeTag label={plural ? 'Solo avisos de prueba' : 'Aviso de prueba'} icon="flask-outline" />;
}

export function NoticeIndicators({ notice, active, showTest = true }: { notice: NoticeIdentity; active?: boolean; showTest?: boolean }) {
  const theme = useAppearance();
  const styles = stylesFor(theme);
  const mark = notice.categoria !== 'importante' && (notice.importancia === 2 || notice.importancia === 1);
  if (!active && !mark && !(notice.prueba && showTest)) return null;
  return <View style={styles.tags}>
    {active && <NoticeTag label="Vigente" icon="checkmark-circle-outline" tone="green" />}
    {mark && <NoticeTag label={notice.importancia === 2 ? 'Prioridad alta' : 'Destacado'}
      icon={notice.importancia === 2 ? 'flag-outline' : 'star-outline'} tone={notice.importancia === 2 ? 'red' : 'amber'} />}
    {notice.prueba && showTest && <NoticeTestLabel />}
  </View>;
}

export function NoticeHeading({ notice, visibleState, detailed = false, categoryColors = false }: {
  notice: NoticeContent; visibleState?: NoticeVisibleState; detailed?: boolean; categoryColors?: boolean;
}) {
  const theme = useAppearance();
  const { tones } = theme;
  const styles = stylesFor(theme);
  const ui = useCampusStyles();
  const appearance = categoryColors ? noticeVisual[notice.categoria] : appearanceFor(notice);
  const [ink, tint] = tones[appearance.tone];
  return <View style={[styles.heading, detailed && styles.detailed, detailed ? { backgroundColor: tint } : { borderLeftColor: ink, borderLeftWidth: 3 }]}>
    {detailed ? <Tile icon={appearance.icon} tone={appearance.tone} solid /> :
      <Ionicons name={appearance.icon} size={17} color={ink} />}
    <View style={ui.fill}>
      <Text style={[styles.category, { color: ink }]}>{noticeLabels[notice.categoria]}</Text>
      <Text accessibilityRole={detailed ? 'header' : undefined} style={detailed ? styles.detailTitle : ui.rowTitle}>{notice.titulo}</Text>
      {detailed && !!notice.publicado && <Text style={styles.published}>Publicado el {limaLabel(new Date(notice.publicado))}</Text>}
    </View>
    {visibleState && <NoticeTag label={noticeLabels[visibleState]} {...noticeStatusVisual[visibleState]} />}
  </View>;
}

export function NoticeMeta({ icon, label, children }: { icon: IconName; label?: string; children: string }) {
  const theme = useAppearance();
  const { colors } = theme;
  const styles = stylesFor(theme);
  const ui = useCampusStyles();
  return <View style={[styles.meta, label && styles.info]}>
    <Ionicons name={icon} size={label ? 19 : 15} color={label ? colors.navy : colors.muted} />
    <View style={ui.fill}>
      {label && <Text style={styles.infoLabel}>{label}</Text>}
      <Text style={ui.meta}>{children}</Text>
    </View>
  </View>;
}

export function NoticeCard({ notice, visibleState, author, onPress, variant = 'list', count, showTest = true, distance, disabled }: {
  notice: NoticeContent; visibleState?: NoticeVisibleState; author?: string; onPress: () => void;
  variant?: 'list' | 'place' | 'map'; count?: number; showTest?: boolean;
  distance?: number;
  disabled?: boolean;
}) {
  const theme = useAppearance();
  const { tones, colors } = theme;
  const styles = stylesFor(theme);
  const ui = useCampusStyles();
  const appearance = appearanceFor(notice);
  const [ink, tint] = tones[appearance.tone];
  if (variant === 'map') {
    const countLabel = count === 1 ? '1 aviso vigente' : count + ' avisos vigentes';
    const detail = [notice.prueba && showTest ? 'Aviso de prueba' : '', noticeLabels[notice.categoria],
      notice.importancia === 2 && notice.categoria !== 'importante' ? 'Prioridad alta' : ''].filter(Boolean).join(' · ');
    return <Pressable accessibilityRole="button" accessibilityLabel={'Consultar aviso. ' + countLabel + '. ' + notice.titulo + '. ' + detail}
      onPress={onPress} style={({ pressed }) => [styles.compact, { backgroundColor: tint }, pressed && ui.pressed]}>
      <Ionicons name={appearance.icon} size={21} color={ink} />
      <View style={ui.fill}>
        <Text style={[styles.category, { color: ink }]}>{countLabel}</Text>
        <Text style={ui.rowTitle} numberOfLines={1}>{notice.titulo}</Text>
        <Text style={ui.meta} numberOfLines={1}>{detail}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={ink} />
    </Pressable>;
  }

  const eventDate = visibleState ? notice.inicio ?? notice.creado : notice.publicado;
  if (visibleState) return <View style={[styles.card, { borderLeftColor: ink, borderLeftWidth: 3 }]}>
    <View style={styles.heading}>
      <Ionicons name={appearance.icon} size={17} color={ink} />
      <View style={ui.fill}>
        <Text style={[styles.category, { color: ink }]}>{noticeLabels[notice.categoria]}</Text>
        <Text style={ui.rowTitle}>{notice.titulo}</Text>
      </View>
      <NoticeTag label={noticeLabels[visibleState]} {...noticeStatusVisual[visibleState]} />
      <IconAction icon="ellipsis-horizontal" label={'Acciones. ' + notice.titulo} onPress={onPress} disabled={disabled} />
    </View>
    <View style={[styles.body, { paddingBottom: 8 }]}>
      <NoticeIndicators notice={notice} showTest={showTest} />
      {notice.lugar_nombre ? <NoticeMeta icon="location-outline">{notice.lugar_nombre}</NoticeMeta> :
        !!notice.fid && <NoticeMeta icon="location-outline">Ubicación vinculada</NoticeMeta>}
      {eventDate && <NoticeMeta icon="calendar-outline">{limaLabel(new Date(eventDate))}</NoticeMeta>}
      {author && <NoticeMeta icon="person-outline">{author}</NoticeMeta>}
    </View>
  </View>;
  const action = variant === 'place' ? 'Consultar aviso' : 'Ver información';
  return <View style={styles.card}>
    <NoticeHeading notice={notice} categoryColors={variant === 'list'} />
    <View style={styles.body}>
      <NoticeIndicators notice={notice} showTest={showTest} />
      {!!notice.descripcion && <Text style={styles.description} numberOfLines={variant === 'place' ? 2 : 3}>{notice.descripcion}</Text>}
      {notice.lugar_nombre && <NoticeMeta icon="location-outline">{notice.lugar_nombre}</NoticeMeta>}
      {!notice.lugar_nombre && !!notice.fid && <NoticeMeta icon="location-outline">Ubicación vinculada</NoticeMeta>}
      {eventDate && <NoticeMeta icon="calendar-outline">{limaLabel(new Date(eventDate))}</NoticeMeta>}
      {distance !== undefined && <NoticeMeta icon="locate-outline">{distance + ' m en línea recta'}</NoticeMeta>}
      {!!notice.vence && <NoticeMeta icon="time-outline">{'Vigente hasta ' + limaLabel(new Date(notice.vence))}</NoticeMeta>}
      {author && <NoticeMeta icon="person-outline">{author}</NoticeMeta>}
      <Pressable onPress={onPress} disabled={disabled} accessibilityState={{ disabled }}
        accessibilityRole="button" accessibilityLabel={action + '. ' + notice.titulo} style={[styles.action, disabled && { opacity: 0.55 }]}>
        <Text style={styles.link}>{action}</Text>
        <Ionicons name="chevron-forward" size={18} color={colors.navy} />
      </Pressable>
    </View>
  </View>;
}

const stylesFor = themed(({ colors }) => StyleSheet.create({
  card: { overflow: 'hidden', borderWidth: 1, borderColor: colors.border, borderRadius: 15, backgroundColor: colors.white },
  heading: { padding: 8, flexDirection: 'row', alignItems: 'center', gap: 9 },
  detailed: { padding: 14, borderRadius: 15, alignItems: 'flex-start' },
  category: { fontSize: 12, fontWeight: '700', marginBottom: 2 },
  detailTitle: { color: colors.text, fontSize: 21, lineHeight: 26, fontWeight: '800' },
  published: { color: colors.muted, fontSize: 12, marginTop: 4, lineHeight: 17 },
  tags: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  tag: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', paddingHorizontal: 7, paddingVertical: 4, gap: 4, borderRadius: 10 },
  tagLabel: { fontWeight: '700', fontSize: 11 },
  body: { paddingHorizontal: 11, paddingTop: 3, gap: 3 },
  description: { color: colors.text, lineHeight: 20, marginBottom: 2 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  info: { minHeight: 45, paddingVertical: 4 },
  infoLabel: { color: colors.text, fontSize: 13, fontWeight: '700', marginBottom: 2 },
  action: { minHeight: 44, marginTop: 2, borderTopWidth: 1, borderColor: colors.border, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'space-between' },
  link: { fontWeight: '700', color: colors.navy, fontSize: 13 },
  compact: { minHeight: 54, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 6, gap: 8, borderRadius: 12 },
}));
