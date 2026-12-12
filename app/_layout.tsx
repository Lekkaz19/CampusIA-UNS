import { AppearanceProvider, useAppearance } from '../src/shared/theme/AppearanceProvider';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { CampusNotices } from '../src/features/notices/CampusNotices';
import { GpsProvider } from '../src/features/navigation/GpsProvider';
import { NavigationProvider } from '../src/features/navigation/NavigationProvider';
import { ProximityAlerts } from '../src/features/notices/ProximityAlerts';
import { CampusSession, canManageNotices, canManagePlaces, useCampus } from '../src/features/auth/session';

import { CampusDialogs } from '../src/shared/components/CampusDialog';
import { BackendConnection } from '../src/shared/components/BackendConnection';

export const unstable_settings = { anchor: 'index' };

export default function RootLayout() {
  return (
    <AppearanceProvider>
    <BackendConnection>
    <CampusSession>
      <CampusDialogs>
      <GpsProvider>
        <NavigationProvider>
        <CampusNotices>
        <ProximityAlerts>
          <SessionStack />
        </ProximityAlerts>
        </CampusNotices>
        </NavigationProvider>
      </GpsProvider>
      </CampusDialogs>
    </CampusSession>
    </BackendConnection>
    </AppearanceProvider>
  );
}

function SessionStack() {
  const { colors, dark } = useAppearance();
  const { authPhase, role } = useCampus();
  const entered = authPhase === 'guest' || authPhase === 'authenticated';
  return <>
          <StatusBar style={dark ? 'light' : 'dark'} />
          <Stack screenOptions={{
            headerStyle: { backgroundColor: colors.white }, headerTintColor: colors.accent,
            headerTitleStyle: { fontWeight: '700', color: colors.text }, contentStyle: { backgroundColor: colors.background },
          }}>
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="access" options={{ title: 'Cuenta' }} />
            <Stack.Screen name="login/[role]" options={{ title: 'Iniciar sesión' }} />
            <Stack.Protected guard={entered}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="chat" options={{ title: 'Mimi' }} />
            <Stack.Screen name="nearby" options={{ title: 'Cerca de mí' }} />
            <Stack.Screen name="place/[id]" options={{ title: 'Detalle del lugar' }} />
            <Stack.Screen name="route/[id]" options={{ title: 'Ruta peatonal' }} />
          <Stack.Screen name="navigation" options={{ title: 'Navegación peatonal' }} />
            <Stack.Screen name="activity/[section]" options={{ title: 'Actividad' }} />
            <Stack.Screen name="appearance" options={{ title: 'Apariencia' }} />
            <Stack.Screen name="notification-settings" options={{ title: 'Notificaciones' }} />
            </Stack.Protected>
            <Stack.Protected guard={authPhase === 'authenticated'}>
            <Stack.Screen name="password" options={{ title: 'Seguridad' }} />
            </Stack.Protected>
            <Stack.Protected guard={authPhase === 'authenticated' && canManagePlaces(role)}>
            <Stack.Screen name="admin" options={{ title: 'Panel de administración' }} />
            <Stack.Screen name="admin-module/[section]" options={{ title: 'Administración' }} />
            </Stack.Protected>
            <Stack.Protected guard={authPhase === 'authenticated' && canManageNotices(role)}>
            <Stack.Screen name="manage-notices" options={{ title: 'Gestión de avisos' }} />
            <Stack.Screen name="notice-editor" options={{ title: 'Editor de avisos' }} />
            </Stack.Protected>
          </Stack>
  </>;
}
