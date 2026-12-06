import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps, PropsWithChildren, ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { KeyboardViewport } from './KeyboardViewport';

export const colors = { red:'#B3132B', darkRed:'#8A0F21', navy:'#183B63', green:'#21856A', background:'#F5F6F9', white:'#FFFFFF', text:'#1B2733', muted:'#657386', border:'#E3E7EE' };

export type IconName = ComponentProps<typeof Ionicons>['name'];
export const tones = {
  red: [colors.red, '#FBE9EC'],
  green: [colors.green, '#E0F2EC'],
  navy: [colors.navy, '#E4ECF5'],
  amber: ['#9A5C0A', '#FCF0DC'],
} as const;
type Tone = keyof typeof tones;

export function Page({ title, subtitle, children, header = false, scrollEnabled = true, keyboardAware = true }: PropsWithChildren<{
  title?: string;
  subtitle?: string;
  header?: boolean;
  scrollEnabled?: boolean;
  keyboardAware?: boolean;
}>) {
  const content = <ScrollView style={styles.fill} scrollEnabled={scrollEnabled}
    keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
    {title && <Text accessibilityRole="header" style={styles.title}>{title}</Text>}
    {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
    {children}
  </ScrollView>;

  return (
    <SafeAreaView style={styles.page} edges={header ? ['left', 'right', 'bottom'] : ['top', 'left', 'right']}>
      {keyboardAware ? <KeyboardViewport>{content}</KeyboardViewport> : content}
    </SafeAreaView>
  );
}

export function Section({ children }: PropsWithChildren) {
  return <Text accessibilityRole="header" style={styles.section}>{children}</Text>;
}

export function Tile({ icon, tone = 'red', solid = false }: { icon: IconName; tone?: Tone; solid?: boolean }) {
  const [ink, tint] = tones[tone];
  return (
    <View style={[styles.tile, { backgroundColor: solid ? ink : tint }]}>
      <Ionicons name={icon} size={23} color={solid ? colors.white : ink} />
    </View>
  );
}

export function Row({ title, detail, icon, tone, onPress, end }: {
  title: string;
  detail?: string;
  icon: IconName;
  tone?: Tone;
  onPress?: () => void;
  end?: ReactNode;
}) {
  const content = <>
    <Tile icon={icon} tone={tone} />
    <View style={styles.fill}>
      <Text style={styles.rowTitle}>{title}</Text>
      {detail && <Text style={styles.meta}>{detail}</Text>}
    </View>
    {end ?? (onPress && <Ionicons name="chevron-forward" size={17} color={colors.muted} />)}
  </>;
  return onPress
    ? <Pressable accessibilityRole="button" onPress={onPress}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}>{content}</Pressable>
    : <View style={styles.row}>{content}</View>;
}

export function Button({ label, icon, onPress, secondary = false, disabled = false, compact = false,
  busy = false, destructive = false }: {
  label: string;
  icon?: IconName;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
  compact?: boolean;
  busy?: boolean;
  destructive?: boolean;
}) {
  const ink = disabled && !busy ? colors.muted : destructive ? colors.darkRed : secondary ? colors.navy : colors.white;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: disabled || busy, busy }} onPress={onPress} disabled={disabled || busy}
      style={({ pressed }) => [styles.button, compact && styles.compactButton, secondary && styles.secondary,
        destructive && { backgroundColor: tones.red[1], borderColor: tones.red[1] },
        pressed && styles.pressed, disabled && !busy && { backgroundColor: colors.border, borderColor: colors.border }]}>
      {busy ? <ActivityIndicator size="small" color={ink} /> : icon && <Ionicons name={icon} size={19} color={ink} />}
      <Text style={[styles.buttonText, { color: ink }]}>{label}</Text>
    </Pressable>
  );
}

export function Chip({ label, onPress, selected, icon }: {
  label: string;
  onPress: () => void;
  selected?: boolean;
  icon?: IconName;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress} style={[styles.chip, selected && styles.selectedChip]}>
      {icon && <Ionicons name={icon} size={15} color={selected ? colors.white : colors.navy} />}
      <Text style={[styles.chipText, selected && { color: colors.white }]}>{label}</Text>
    </Pressable>
  );
}

export function Filters<T extends string>({ options, value, onChange, label, icon }: {
  options: readonly T[];
  value: T;
  onChange: (option: T) => void;
  label?: (option: T) => string;
  icon?: (option: T) => IconName;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.chips}>
      {options.map(option => <Chip key={option} label={label?.(option) ?? option}
        selected={option === value} icon={icon?.(option)} onPress={() => onChange(option)} />)}
    </ScrollView>
  );
}

export function Empty({ title, detail, icon = 'information-circle-outline', children }: PropsWithChildren<{
  title: string;
  detail: string;
  icon?: IconName;
}>) {
  return (
    <View style={styles.empty}>
      <Tile icon={icon} tone="navy" />
      <Text style={styles.rowTitle}>{title}</Text>
      <Text style={styles.emptyText}>{detail}</Text>
      {children}
    </View>
  );
}

export const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { padding: 18, gap: 12 },
  title: { fontSize: 27, fontWeight: '900', letterSpacing: -0.5, color: colors.text },
  subtitle: { marginTop: -6, color: colors.muted, fontSize: 14, lineHeight: 21 },
  section: { color: colors.muted, textTransform: 'uppercase', letterSpacing: 1, fontSize: 12, fontWeight: '800', marginTop: 5 },
  row: { backgroundColor: colors.white, borderColor: colors.border, borderWidth: 1,
    borderRadius: 18, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 11 },
  fill: { flex: 1 },
  tile: { height: 44, width: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 15, fontWeight: '800', color: colors.text },
  meta: { marginTop: 3, color: colors.muted, fontSize: 13, lineHeight: 18 },
  button: { backgroundColor: colors.red, borderRadius: 14, minHeight: 48, padding: 12,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  compactButton: { minHeight: 44, paddingVertical: 7, paddingHorizontal: 12 },
  secondary: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  buttonText: { color: colors.white, fontSize: 14, fontWeight: '800', flexShrink: 1, textAlign: 'center' },
  pressed: { opacity: 0.6 },
  chips: { gap: 7, paddingVertical: 2, alignItems: 'center' },
  chip: { minHeight: 39, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 5,
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 24, borderWidth: 1,
    backgroundColor: colors.white, borderColor: colors.border },
  selectedChip: { backgroundColor: colors.navy, borderColor: colors.navy },
  chipText: { color: colors.text, fontSize: 13, fontWeight: '700' },
  empty: { alignItems: 'center', padding: 18, gap: 8, backgroundColor: colors.white, borderRadius: 18 },
  emptyText: { color: colors.muted, textAlign: 'center', lineHeight: 20 },
  input: { minHeight: 48, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border,
    borderRadius: 14, paddingHorizontal: 13, color: colors.text, fontSize: 15 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
});
