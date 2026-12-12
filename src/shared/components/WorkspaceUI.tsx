import { themed, useAppearance } from '../theme/AppearanceProvider';
import { Ionicons } from '@expo/vector-icons';
import type { PropsWithChildren } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Tile, type IconName } from './CampusUI';


export function WorkspaceHeading({ title, detail, icon }: { title: string; detail: string; icon: IconName }) {
  const theme = useAppearance();
  const styles = stylesFor(theme);
  return <View style={styles.heading}>
    <Tile icon={icon} tone="navy" />
    <View style={styles.fill}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      <Text style={styles.detail}>{detail}</Text>
    </View>
  </View>;
}

export function Surface({ title, children, grouped = false }: PropsWithChildren<{ title?: string; grouped?: boolean }>) {
  const theme = useAppearance();
  const styles = stylesFor(theme);
  return <View style={[styles.surface, grouped && styles.grouped]}>
    {title && <Text accessibilityRole="header" style={styles.label}>{title}</Text>}
    {children}
  </View>;
}

export function FieldLabel({ children }: PropsWithChildren) {
  const theme = useAppearance();
  const styles = stylesFor(theme);
  return <Text style={styles.label}>{children}</Text>;
}

export function TextAction({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const theme = useAppearance();
  const styles = stylesFor(theme);
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.textAction, (pressed || disabled) && { opacity: 0.55 }]}>
    <Text style={styles.link}>{label}</Text>
  </Pressable>;
}

export function ModuleCard({ title, detail, icon, tone, onPress }: {
  title: string; detail?: string; icon: IconName; tone: NonNullable<Parameters<typeof Tile>[0]['tone']>; onPress: () => void;
}) {
  const theme = useAppearance();
  const { colors } = theme;
  const styles = stylesFor(theme);
  return <Pressable accessibilityRole="button" onPress={onPress}
    style={({ pressed }) => [styles.module, pressed && { backgroundColor: colors.elevated }]}>
    <View style={styles.moduleTop}>
      <Tile icon={icon} tone={tone} />
      <Ionicons name="chevron-forward" size={17} color={colors.muted} />
    </View>
    <Text style={styles.label}>{title}</Text>
    {!!detail && <Text style={styles.detail}>{detail}</Text>}
  </Pressable>;
}

export const workspace = {
  fieldRow: { flexDirection: 'row', columnGap: 10 },
  field: { flex: 1, minWidth: 0, gap: 6 },
} as const;

const stylesFor = themed(({ colors }) => StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.elevated, borderRadius: 13, padding: 10 },
  fill: { flex: 1 },
  title: { color: colors.text, fontSize: 18, fontWeight: '800' },
  detail: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  label: { color: colors.text, fontSize: 14, fontWeight: '700' },
  grouped: { padding: 0, gap: 0, overflow: 'hidden' },
  surface: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, borderRadius: 13, padding: 10, gap: 8 },
  module: { flex: 1, minWidth: 0, padding: 9, gap: 4, backgroundColor: colors.white, borderRadius: 13, borderWidth: 1, borderColor: colors.border },
  moduleTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 },
  textAction: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  link: { color: colors.navy, fontSize: 14, fontWeight: '700', textAlign: 'center' },
}));
