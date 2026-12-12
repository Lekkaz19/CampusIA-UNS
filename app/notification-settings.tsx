import { router } from 'expo-router';
import { Switch, Text } from 'react-native';
import { Button, Page, RadiusSelector, Row, Section, useCampusStyles } from '../src/shared/components/CampusUI';
import { Surface } from '../src/shared/components/WorkspaceUI';
import { useAppearance } from '../src/shared/theme/AppearanceProvider';
import { useProximityPreferences } from '../src/features/notices/ProximityAlerts';

const categories = [['high', 'Importantes o de prioridad alta'], ['event', 'Eventos'],
  ['maintenance', 'Mantenimiento'], ['statement', 'Comunicados']] as const;
const radii = [50, 100, 200] as const;

export default function NotificationSettings() {
  const { prefs, loaded, save } = useProximityPreferences();
  const { colors } = useAppearance();
  const ui = useCampusStyles();
  return <Page header>
    <Row title="Alertas por proximidad" detail={prefs.enabled ? 'Activadas mientras utilizas CampusIA' : 'Desactivadas. Tus preferencias se conservan.'}
      icon="notifications-outline" tone="navy"
      end={<Switch accessibilityLabel="Alertas por proximidad" disabled={!loaded}
        thumbColor={colors.onAccent} trackColor={{ false: colors.muted, true: colors.accent }} value={prefs.enabled}
        onValueChange={enabled => save({ ...prefs, enabled })} />} />
    {!loaded && <Text style={ui.meta} accessibilityLiveRegion="polite">Cargando preferencias…</Text>}
    <Section>Categorías</Section>
    <Surface grouped>{categories.map(([key, label]) => <Row grouped compact key={key} title={label} icon="notifications-outline" tone="navy"
      end={<Switch accessibilityLabel={label} disabled={!loaded} thumbColor={colors.onAccent} trackColor={{ false: colors.muted, true: colors.accent }}
        value={prefs[key]} onValueChange={value => save({ ...prefs, [key]: value })} />} />)}</Surface>
    <Section>Distancia de alerta</Section>
    {loaded && <RadiusSelector options={radii} value={prefs.radio} onChange={radio => save({ ...prefs, radio })} />}
    <Button label="Listo" onPress={() => router.back()} />
  </Page>;
}
