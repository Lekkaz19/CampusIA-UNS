import { themed, useAppearance } from '../../shared/theme/AppearanceProvider';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useCampusStyles, type IconName } from '../../shared/components/CampusUI';


export function NavigationOption({ icon, title, detail, onPress }: {
  icon: IconName; title: string; detail?: string; onPress: () => void;
}) {
  const theme = useAppearance();
  const { colors } = theme;
  const styles = stylesFor(theme);
  const ui = useCampusStyles();
  return <Pressable accessibilityRole="button" onPress={onPress}
    style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
    <View style={styles.icon}><Ionicons name={icon} size={19} color={colors.navy} /></View>
    <View style={ui.fill}>
      <Text style={ui.rowTitle}>{title}</Text>
      {detail && <Text style={ui.meta}>{detail}</Text>}
    </View>
    <Ionicons name="chevron-forward" size={16} color={colors.muted} />
  </Pressable>;
}

const stylesFor = themed(({ colors }) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingVertical: 7, gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  icon: { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: .68 },
}));
