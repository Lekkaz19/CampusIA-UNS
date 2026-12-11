import { useCampusDialog } from '../../shared/components/CampusDialog';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { ActivityFeedback } from './ActivityFeedback';
import { Button, Chip, colors, Page, Row, Section, styles } from '../../shared/components/CampusUI';
import { useProximityPreferences } from '../notices/ProximityAlerts';
import { BottomSheet } from '../../shared/components/OverlayControls';
import { ModuleCard, WorkspaceHeading, workspace } from '../../shared/components/WorkspaceUI';
import { useCampus } from '../auth/session';

const alertOptions = [['high','Importancia alta'],['event','Eventos'],
  ['maintenance','Mantenimiento'],['statement','Comunicados']] as const;

export default function Profile() {
  const showDialog = useCampusDialog();
  const { prefs, loaded: alertPrefsLoaded, save } = useProximityPreferences();
  const { role, account, signOut, savePreference, sessionError, favorites, recent, routeEntries, navigationEntries, activity } = useCampus();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [alertSettings, setAlertSettings] = useState(false);
  useEffect(() => setAlertSettings(false), [account?.id]);
  const enabledCategories = alertOptions.filter(([key]) => prefs[key]).length;
  const report = (failure: unknown) => setError(failure instanceof Error ? failure.message : 'No se pudo completar la acción.');

  return <Page title="Mi perfil" keyboardAware={false}>
    <WorkspaceHeading title={account?.nombre ?? 'Visitante'} detail={account ? account.correo + ' · ' + role : 'Actividad guardada en este dispositivo'}
      icon="person-outline" />
    <ActivityFeedback />
    {(error || sessionError) && <Text accessibilityLiveRegion="polite" style={{ color: colors.red }}>{error || sessionError}</Text>}
    <View style={workspace.fieldRow}>
      <ModuleCard title="Recientes" detail={activity.loaded ? String(recent.length) : 'Consultas'} icon="time-outline" tone="navy"
        onPress={() => router.push('/activity/recent')} />
      <ModuleCard title="Favoritos" detail={activity.loaded ? String(favorites.length) : 'Guardados'} icon="star-outline" tone="amber"
        onPress={() => router.push('/activity/favorites')} />
      <ModuleCard title="Mis rutas" detail={activity.loaded ? String(routeEntries.length + navigationEntries.length) : 'Historial'} icon="navigate-outline" tone="green"
        onPress={() => router.push('/activity/routes')} />
    </View>
    {(role === 'Administrador' || role === 'Empleado') && <Section>Herramientas de gestión</Section>}
    {role === 'Administrador' && <Row title="Panel de administración" detail="Usuarios, avisos y catálogo"
      icon="shield-checkmark-outline" tone="navy" onPress={() => router.push('/admin')} />}
    {role === 'Empleado' && <Row title="Gestión de avisos" detail="Publicaciones y borradores"
      icon="notifications-outline" tone="amber" onPress={() => router.push('/manage-notices')} />}
    <Section>Ubicación y avisos cercanos</Section>
    <View style={local.alertCard}>
      <Row title="Alertas por proximidad" detail="Recibe avisos mientras utilizas CampusIA."
        icon="notifications-outline" tone="navy" end={<Switch accessibilityLabel="Alertas por proximidad"
          disabled={!alertPrefsLoaded} value={prefs.enabled} onValueChange={enabled => save({ ...prefs, enabled })} />} />
      <Row title="Configurar alertas" detail={alertPrefsLoaded ? enabledCategories + ' preferencias activas · ' + prefs.radio + ' m' : 'Cargando preferencias…'}
        icon="options-outline" tone="navy" onPress={alertPrefsLoaded ? () => setAlertSettings(true) : undefined} />
    </View>
    <BottomSheet visible={alertSettings} title="Configurar alertas" onClose={() => setAlertSettings(false)}
      footer={<Button label="Listo" onPress={() => setAlertSettings(false)} />}>
      <Text style={styles.meta}>Las alertas utilizan el GPS con permiso mientras CampusIA está en primer plano.</Text>
      {alertOptions.map(([key, label]) => <Row key={key} title={label} icon="notifications-outline" tone="navy"
        end={<Switch accessibilityLabel={label} value={prefs[key]}
          onValueChange={enabled => save({ ...prefs, [key]: enabled })} />} />)}
      <Section>Radio de alertas</Section>
      <View style={styles.wrap}>{([50,100,200] as const).map(radio => <Chip key={radio} label={radio + ' m'}
        selected={prefs.radio === radio} onPress={() => save({ ...prefs, radio })} />)}</View>
    </BottomSheet>
    {account ? <>
      <Section>Configuración</Section>
      <Row title="Resaltar caminos" icon="map-outline" tone="navy" end={<Switch accessibilityLabel="Resaltar caminos"
        disabled={saving} value={!!account.preferencias.mapa_satelital} onValueChange={value => {
          setSaving(true); setError('');
          void savePreference(value).catch(report).finally(() => setSaving(false));
        }} />} />
      <Row title="Cambiar contraseña" icon="lock-closed-outline" tone="navy" onPress={() => router.push('/password')} />
      <Row title="Cerrar sesión" icon="log-out-outline" onPress={() => showDialog('Cerrar sesión', 'Podrás recuperar tu actividad al ingresar nuevamente.', [
        { text: 'Cancelar', style: 'cancel' }, { text: 'Cerrar sesión', onPress: () => { void signOut().catch(report); } },
      ])} />
    </> : <Button label="Iniciar sesión o crear cuenta" onPress={() => router.push('/access')} />}
  </Page>;
}

const local = StyleSheet.create({
  alertCard: { overflow: 'hidden', backgroundColor: colors.white, borderRadius: 16,
    borderColor: colors.border, borderWidth: 1, gap: 1 },
});
