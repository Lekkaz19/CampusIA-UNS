import { Ionicons } from '@expo/vector-icons';
import type { PropsWithChildren } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, Tile, type IconName } from './CampusUI';

export function WorkspaceHeading({ title, detail, icon }: { title: string; detail: string; icon: IconName }) {
  return <View style={styles.heading}>
    <Tile icon={icon} tone="navy" />
    <View style={styles.fill}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      <Text style={styles.detail}>{detail}</Text>
    </View>
  </View>;
}

export function Surface({ title, children }: PropsWithChildren<{ title?: string }>) {
  return <View style={styles.surface}>
    {title && <Text accessibilityRole="header" style={styles.label}>{title}</Text>}
    {children}
  </View>;
}

export function FieldLabel({ children }: PropsWithChildren) {
  return <Text style={styles.label}>{children}</Text>;
}

export function TextAction({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.textAction, (pressed || disabled) && { opacity: 0.55 }]}>
    <Text style={styles.link}>{label}</Text>
  </Pressable>;
}

export function ModuleCard({ title, detail, icon, tone, onPress }: {
  title: string; detail: string; icon: IconName; tone: NonNullable<Parameters<typeof Tile>[0]['tone']>; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" onPress={onPress}
    style={({ pressed }) => [styles.module, pressed && { backgroundColor: '#EDF2F8' }]}>
    <View style={styles.moduleTop}>
      <Tile icon={icon} tone={tone} />
      <Ionicons name="chevron-forward" size={17} color={colors.muted} />
    </View>
    <Text style={styles.label}>{title}</Text>
    <Text style={styles.detail}>{detail}</Text>
  </Pressable>;
}

export const workspace = {
  fieldRow: { flexDirection: 'row', columnGap: 10 },
  field: { flex: 1, minWidth: 0, gap: 6 },
  label: { color: colors.navy, fontSize: 14, fontWeight: '700' },
} as const;

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', gap: 13, backgroundColor: '#E8EFF7', borderRadius: 18, padding: 14 },
  fill: { flex: 1 },
  title: { color: colors.navy, fontSize: 22, fontWeight: '800' },
  detail: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  label: workspace.label,
  surface: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, borderRadius: 17, padding: 14, gap: 12 },
  module: { flex: 1, minWidth: 0, padding: 12, gap: 6, backgroundColor: colors.white, borderRadius: 16, borderWidth: 1, borderColor: colors.border },
  moduleTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 },
  textAction: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  link: { color: colors.navy, fontSize: 14, fontWeight: '700', textAlign: 'center' },
});
