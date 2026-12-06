import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';
import { adminApi } from '../src/features/admin/admin';
import { useCampusResource } from '../src/shared/hooks/useCampusResource';
import { RequestFeedback } from '../src/features/catalog/CatalogUI';
import { Text, View } from 'react-native';
import { ModuleCard, Surface, WorkspaceHeading, workspace } from '../src/shared/components/WorkspaceUI';
import { colors, Empty, Page, Section, styles } from '../src/shared/components/CampusUI';
import { AuditRow } from '../src/features/admin/AdminModules';
import { useCampus } from '../src/features/auth/session';

export default function Admin() {
  const { token, account } = useCampus();
  const allowed = account?.rol === 'administrador' ? token : undefined;
  const summary = useCampusResource(allowed, adminApi.summary);
  const refresh = useRef(summary.retry);
  refresh.current = summary.retry;
  const opened = useRef(false);
  useFocusEffect(useCallback(() => { if (opened.current) refresh.current(); opened.current = true; }, []));
  if (!allowed) return <Page header><Empty title="Administración" detail="Se requiere una cuenta administradora." /></Page>;
  const data = summary.status === 'success' ? summary.data : undefined;
  return <Page header>
    <WorkspaceHeading title="Administración" detail={'Hola, ' + account?.nombre} icon="shield-checkmark-outline" />
    <RequestFeedback resource={summary} label="Cargando resumen…" />
    {data && <>
      <Surface title="Resumen">
        <View style={workspace.fieldRow}>
          <View style={workspace.field}>
            <Text style={[styles.title, { color: colors.navy }]}>{data.usuarios.activos}</Text>
            <Text style={workspace.label}>Usuarios activos</Text>
            <Text style={styles.meta}>{data.usuarios.miembros} miembros · {data.usuarios.empleados} empleados · {data.usuarios.administradores} administradores</Text>
          </View>
          <View style={workspace.field}>
            <Text style={[styles.title, { color: colors.red }]}>{data.avisos.publicados}</Text>
            <Text style={workspace.label}>Avisos vigentes</Text>
            <Text style={styles.meta}>{data.avisos.programados} programados · {data.avisos.borradores} borradores</Text>
          </View>
        </View>
      </Surface>
    </>}
    <Section>Módulos</Section>
    <View style={workspace.fieldRow}>
      <ModuleCard icon="people-outline" tone="navy" title="Usuarios" detail="Cuentas y permisos"
        onPress={() => router.push('/admin-module/users')} />
      <ModuleCard icon="notifications-outline" tone="amber" title="Avisos" detail="Borradores y publicaciones"
        onPress={() => router.push('/manage-notices')} />
    </View>
    <View style={workspace.fieldRow}>
      <ModuleCard icon="location-outline" tone="green" title="Ubicaciones" detail="Catálogo del campus"
        onPress={() => router.push('/admin-module/locations')} />
      <ModuleCard icon="business-outline" tone="red" title="Edificios" detail="Pisos y ambientes"
        onPress={() => router.push('/admin-module/buildings')} />
    </View>
    <ModuleCard icon="time-outline" tone="navy" title="Auditoría" detail="Registro de actividad administrativa"
      onPress={() => router.push('/admin-module/audit')} />
    {data && <>
      <Section>Actividad reciente</Section>
      {data.actividad.length ? data.actividad.map(item => <AuditRow key={item.id} item={item} />)
        : <Empty title="Sin actividad" detail="Las operaciones administrativas aparecerán aquí." />}
    </>}
  </Page>;
}
