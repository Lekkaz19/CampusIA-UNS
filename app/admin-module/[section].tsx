import { useLocalSearchParams } from 'expo-router';
import { AuditModule, BuildingsModule, LocationsModule, UsersModule } from '../../src/features/admin/AdminModules';
import { Empty, Page } from '../../src/shared/components/CampusUI';
import { useCampus } from '../../src/features/auth/session';

export default function AdminModule() {
  const { section } = useLocalSearchParams<{section: string}>();
  const { account, token } = useCampus();
  if (account?.rol !== 'administrador' || !token) return <Page header>
    <Empty title="Acceso restringido" detail="Se requiere una cuenta administradora." />
  </Page>;
  if (section === 'users') return <UsersModule token={token} self={account.id} />;
  if (section === 'locations') return <LocationsModule token={token} />;
  if (section === 'buildings') return <BuildingsModule />;
  if (section === 'audit') return <AuditModule token={token} />;
  return <Page header><Empty title="Módulo no disponible" detail="Vuelve al panel de administración." /></Page>;
}
