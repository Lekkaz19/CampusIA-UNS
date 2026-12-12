import { useAppearance } from '../../shared/theme/AppearanceProvider';
import { useCampusDialog } from '../../shared/components/CampusDialog';
import { router } from 'expo-router';
import { useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { ActivityFeedback } from './ActivityFeedback';
import { Button, Page, Row, Section } from '../../shared/components/CampusUI';

import { ModuleCard, WorkspaceHeading, workspace } from '../../shared/components/WorkspaceUI';
import { useCampus } from '../auth/session';

export default function Profile() {
  const { colors } = useAppearance();
  const showDialog = useCampusDialog();
  const { role, account, signOut, savePreference, sessionError, favorites, recent, routeEntries, navigationEntries, activity } = useCampus();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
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
    <Section>Preferencias</Section>
    <Row title="Apariencia" icon="color-palette-outline" tone="navy" onPress={() => router.push('/appearance')} />
    <Row title="Notificaciones" icon="notifications-outline" tone="navy" onPress={() => router.push('/notification-settings')} />
    {account ? <>

      <Row title="Estilo peatonal del mapa" icon="map-outline" tone="navy" end={<Switch accessibilityLabel="Resaltar caminos"
        disabled={saving} value={!!account.preferencias.mapa_satelital} onValueChange={value => {
          setSaving(true); setError('');
          void savePreference(value).catch(report).finally(() => setSaving(false));
        }} />} />
      <Section>Cuenta y seguridad</Section>
      <Row title="Cambiar contraseña" icon="lock-closed-outline" tone="navy" onPress={() => router.push('/password')} />
      <Row title="Cerrar sesión" icon="log-out-outline" onPress={() => showDialog('Cerrar sesión', 'Podrás recuperar tu actividad al ingresar nuevamente.', [
        { text: 'Cancelar', style: 'cancel' }, { text: 'Cerrar sesión', onPress: () => { void signOut().catch(report); } },
      ])} />
    </> : <Button label="Iniciar sesión o crear cuenta" onPress={() => router.push('/access')} />}
  </Page>;
}
