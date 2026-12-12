import { themed, useAppearance } from '../theme/AppearanceProvider';
import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { ActivityIndicator, AppState, Platform, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { apiBase, request } from '../services/http';
import { createAvailability, type Availability } from '../services/availability';
import { Button, useCampusStyles } from './CampusUI';


const Context = createContext<{ state: Availability; check: (force?: boolean) => Promise<boolean> } | null>(null);

export function BackendConnection({ children }: PropsWithChildren) {
  const [state, setState] = useState<Availability>('checking');
  const [service] = useState(() => createAvailability({
    render: /^https:\/\/[^/]+\.onrender\.com(?:\/|$)/i.test(apiBase() ?? ''),
    probe: (signal, timeout) => request('/health', signal, 0, undefined, 'GET', undefined, timeout),
    offline: () => Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.onLine === false,
    publish: setState,
  }));
  useEffect(() => {
    let previous = AppState.currentState;
    if (!previous || previous === 'active') void service.check();
    const listener = AppState.addEventListener('change', next => {
      if (next === 'active' && previous !== 'active') void service.check();
      if (next !== 'active' && previous === 'active') service.cancel();
      previous = next;
    });
    return () => { listener.remove(); service.cancel(); };
  }, [service]);
  return <Context.Provider value={{ state, check: service.check }}>{children}</Context.Provider>;
}

export function useBackendConnection() {
  const value = useContext(Context);
  if (!value) throw new Error('BackendConnection no disponible');
  return value;
}

const copy: Record<Availability, readonly [string, string]> = {
  checking: ['Comprobando conexión', 'Estamos verificando los servicios del campus.'],
  preparing: ['Preparando los servicios del campus', 'El primer acceso puede tardar un poco más.'],
  slowChecking: ['Conexión lenta', 'Seguimos comprobando los servicios del campus.'],
  slow: ['La conexión está tardando', 'Puedes continuar o comprobar la conexión nuevamente.'],
  available: ['Servicios disponibles', 'La conexión se estableció correctamente.'],
  recovered: ['Conexión recuperada', 'Los servicios del campus vuelven a estar disponibles.'],
  offline: ['Sin conexión a Internet', 'Conéctate a una red y vuelve a intentarlo.'],
  network: ['No pudimos conectar', 'Comprueba tu conexión a Internet o vuelve a intentarlo.'],
  server: ['Servidor temporalmente no disponible', 'Vuelve a intentarlo en unos segundos.'],
  database: ['Base de datos temporalmente no disponible', 'Tu sesión guardada se conserva.'],
  configuration: ['Falta configurar la conexión', 'Comprueba la dirección de la API de CampusIA.'],
};

export function ConnectionStatus({ compact = false }: { compact?: boolean }) {
  const theme = useAppearance();
  const { colors } = theme;
  const styles = stylesFor(theme);
  const ui = useCampusStyles();
  const { state, check } = useBackendConnection();
  const ready = state === 'available' || state === 'recovered';
  const pending = state === 'checking' || state === 'preparing' || state === 'slowChecking';
  const [title, detail] = copy[state];
  if (compact && state === 'available') return null;
  return <View style={styles.card}>
    <View style={styles.status}>
      {pending ? <ActivityIndicator color={colors.navy} /> :
        <Ionicons name={ready ? 'checkmark-circle-outline' : 'cloud-offline-outline'} color={ready ? colors.green : colors.navy} size={21} />}
      <View style={ui.fill} accessibilityLiveRegion="polite">
        <Text style={ui.rowTitle}>{title}</Text>
        <Text style={ui.meta}>{detail}</Text>
      </View>
    </View>
    {!ready && !pending && <Button label="Reintentar conexión" compact secondary onPress={() => { void check(true); }} />}
  </View>;
}

const stylesFor = themed(({ colors }) => StyleSheet.create({
  card: { backgroundColor: colors.white, padding: 12, borderRadius: 15, borderColor: colors.border, borderWidth: 1, gap: 7 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 9 },
}));
