import { useAppearance } from '../../shared/theme/AppearanceProvider';
import { ActivityIndicator, Text, View } from 'react-native';
import type { ReactNode } from 'react';
import type { ResourceState } from '../../shared/hooks/useCampusResource';
import type { CatalogEntry } from './catalogEntry';
import { entryAppearance } from './catalogEntry';
import { campusIcon } from './campusCategories';
import { Button, Empty, Row, useCampusStyles } from '../../shared/components/CampusUI';


export function RequestFeedback({ resource, label, retryable = true }: { resource: ResourceState<unknown>; label: string; retryable?: boolean }) {
  const { colors } = useAppearance();
  const styles = useCampusStyles();
  if (resource.status === 'loading') {
    return <View accessibilityRole="progressbar" style={styles.empty}>
      <ActivityIndicator color={colors.accent} />
      <Text style={styles.meta}>{label}</Text>
    </View>;
  }
  if (resource.status !== 'error') return null;
  return <Empty title={resource.error.status === 404 ? 'Información no disponible' : 'No se pudo cargar'}
    detail={resource.error.message} icon="alert-circle-outline">
    {retryable && resource.error.status !== 404 && <Button label="Reintentar" icon="refresh-outline" secondary onPress={resource.retry} />}
  </Empty>;
}

export function CatalogCard({ entry, onPress, detail, action }: {
  entry: CatalogEntry; onPress: () => void; detail?: string; action?: ReactNode;
}) {
  const appearance = entryAppearance(entry.type, entry.category);
  const icon = entry.type === 'ubicacion' ? campusIcon(entry.name, entry.category ?? '') : appearance.icon;
  const { colors } = useAppearance();
  const row = <Row grouped={!!action} title={entry.name} detail={detail ?? entry.detail} tone={appearance.tone} icon={icon} onPress={onPress} />;
  return action ? <View style={{ backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, borderRadius: 13, overflow: 'hidden' }}>
    {row}
    <View style={{ alignSelf: 'flex-end', margin: 7 }}>{action}</View>
  </View> : row;
}
