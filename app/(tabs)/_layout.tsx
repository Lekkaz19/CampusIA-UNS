import { useAppearance } from '../../src/shared/theme/AppearanceProvider';
import { Ionicons } from '@expo/vector-icons';
import { router, Tabs } from 'expo-router';
import { IconName } from '../../src/shared/components/CampusUI';



const tabs: { name: string; title: string; icon: IconName }[] = [
  { name: 'map', title: 'Mapa', icon: 'map-outline' },
  { name: 'search', title: 'Buscar', icon: 'search-outline' },
  { name: 'notices', title: 'Avisos', icon: 'notifications-outline' },
  { name: 'assistant', title: 'Mimi', icon: 'paw-outline' },
  { name: 'profile', title: 'Perfil', icon: 'person-outline' },
];

export default function TabsLayout() {
  const { colors } = useAppearance();
  return (
    <Tabs backBehavior="history" screenOptions={{
      headerShown: false, tabBarActiveTintColor: colors.accent, tabBarInactiveTintColor: colors.muted,
      tabBarHideOnKeyboard: true, tabBarLabelStyle: { fontSize: 11, fontWeight: '700' },
      tabBarStyle: { backgroundColor: colors.white, borderTopColor: colors.border },
    }}>
      {tabs.map(({ name, title, icon }) => (
        <Tabs.Screen key={name} name={name} listeners={name === 'assistant' ? { tabPress: event => {
          event.preventDefault(); router.navigate('/chat');
        } } : undefined} options={{
          title, tabBarIcon: ({ color, size }) => <Ionicons name={icon} color={typeof color === 'string' ? color : colors.muted} size={size} />,
        }} />
      ))}
    </Tabs>
  );
}
