import { Stack, useLocalSearchParams } from 'expo-router';
import { AuditModule, BuildingsModule, LocationsModule, UsersModule } from '../../src/features/admin/AdminModules';
import { Empty, Page } from '../../src/shared/components/CampusUI';

import { useCampus } from '../../src/features/auth/session';

export default function AdminModule() {
  const { section } = useLocalSearchParams<{section: string}>();
  const { account, token } = useCampus();
  if (account?.rol !== 'administrador' || !token) return <Page header>
    <Empty title="Acceso restringido" detail="Se requiere una cuenta administradora." />
  </Page>;
  const modules = {
    users: { title: 'Usuarios', content: <UsersModule token={token} self={account.id} /> },
    locations: { title: 'Ubicaciones', content: <LocationsModule token={token} /> },
    buildings: { title: 'Edificios y ambientes', content: <BuildingsModule /> },
    audit: { title: 'Auditoría', content: <AuditModule token={token} /> },
  };
  const current = Object.hasOwn(modules, section) ? modules[section as keyof typeof modules] : undefined;
  if (!current) return <Page header><Empty title="Módulo no disponible" detail="Vuelve al panel de administración." /></Page>;
  return <><Stack.Screen options={{ title: current.title }} />{current.content}</>;
}
