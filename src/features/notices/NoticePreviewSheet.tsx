import { themed, useAppearance } from '../../shared/theme/AppearanceProvider';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import type { NoticeDraft } from './types';
import { limaLabel } from '../../shared/utils/limaTime';
import { Button, useCampusStyles } from '../../shared/components/CampusUI';

import { BottomSheet } from '../../shared/components/OverlayControls';
import { NoticeHeading, NoticeIndicators, NoticeMeta } from './NoticeCard';

type Preview = NoticeDraft & { inicio: string };

export function NoticePreviewSheet({ visible, preview, published, testNotice, location, onClose }: {
  visible: boolean;
  preview?: Preview;
  published: boolean;
  testNotice: boolean;
  location?: string;
  onClose: () => void;
}) {
  const theme = useAppearance();
  const { colors } = theme;
  const styles = stylesFor(theme);
  const ui = useCampusStyles();
  if (!preview) return null;
  const notice = { ...preview, prueba: testNotice };
  const start = new Date(preview.inicio);
  const scheduled = start.getTime() > Date.now();
  const timing = preview.inicio_al_publicar ? 'Inmediatamente' : scheduled ?
    'Programada · ' + limaLabel(start) : limaLabel(start);
  const expiry = preview.vence ? limaLabel(new Date(preview.vence)) : 'Sin vencimiento';
  const expiryLabel = preview.vence && preview.inicio_al_publicar && preview.duracion ? 'Vencimiento estimado' : 'Vencimiento';
  return <BottomSheet compact visible={visible} title="Vista previa" subtitle="Así se mostrará tu aviso a la comunidad."
    closeLabel="Cerrar vista previa" onClose={onClose}
    footer={<Button label="Volver a editar" icon="create-outline" secondary onPress={onClose} />}>
    <View style={styles.card}>
      <NoticeHeading notice={notice} />
      <View style={styles.body}>
        <NoticeIndicators notice={notice} />
        <Text style={styles.description}>{preview.descripcion}</Text>
        {!!preview.fid && <View style={styles.location}>
          <NoticeMeta icon="location-outline">{location ?? 'Ubicación vinculada'}</NoticeMeta>
        </View>}
      </View>
    </View>
    <View style={[styles.card, styles.configuration]}>
      <Text accessibilityRole="header" style={ui.rowTitle}>Configuración de publicación</Text>
      <NoticeMeta icon="calendar-outline" label={published && !scheduled ? 'Inicio de publicación' : 'Publicación'}>
        {timing}
      </NoticeMeta>
      <View style={styles.separator} />
      <NoticeMeta icon="time-outline" label={expiryLabel}>{expiry}</NoticeMeta>
    </View>
    <View style={styles.status}>
      <Ionicons name="information-circle-outline" size={16} color={colors.muted} />
      <Text style={[ui.meta, ui.fill]}>{published ? 'Vista previa de los cambios. Se aplicarán al guardar.' :
        'Este aviso todavía no ha sido publicado.'}</Text>
    </View>
  </BottomSheet>;
}

const stylesFor = themed(({ colors }) => StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: 14, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  body: { padding: 12, gap: 8 },
  description: { color: colors.text, fontSize: 14, lineHeight: 21 },
  location: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: 8 },
  configuration: { backgroundColor: colors.background, paddingHorizontal: 12, paddingVertical: 9, gap: 3 },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  status: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
}));
