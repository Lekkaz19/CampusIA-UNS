import { themed, useAppearance } from '../theme/AppearanceProvider';
import type { Tone } from '../theme/palette';
import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps, PropsWithChildren, ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { KeyboardViewport } from './KeyboardViewport';


export { colors, tones } from '../theme/palette';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function ScreenHeading({ title, children }: PropsWithChildren<{ title: string }>) {
  const ui = useCampusStyles();
  return <View style={ui.heading}>
    <Text accessibilityRole="header" style={[ui.title, ui.fill]}>{title}</Text>
    {children}
  </View>;
}

export function Page({ title, subtitle, children, header = false, scrollEnabled = true, keyboardAware = true }: PropsWithChildren<{
  title?: string;
  subtitle?: string;
  header?: boolean;
  scrollEnabled?: boolean;
  keyboardAware?: boolean;
}>) {
  const theme = useAppearance();
  const styles = stylesFor(theme);
  const content = <ScrollView style={styles.fill} scrollEnabled={scrollEnabled}
    keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
    {title && <ScreenHeading title={title} />}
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
  const styles = useCampusStyles();
  return <Text accessibilityRole="header" style={styles.section}>{children}</Text>;
}

export function Tile({ icon, tone = 'red', solid = false }: { icon: IconName; tone?: Tone; solid?: boolean }) {
  const theme = useAppearance();
  const { tones, colors } = theme;
  const styles = stylesFor(theme);
  const [ink, tint] = tones[tone];
  return (
    <View style={[styles.tile, { backgroundColor: solid ? ink : tint }]}>
      <Ionicons name={icon} size={19} color={solid ? colors.onAccent : ink} />
    </View>
  );
}

export function Row({ title, detail, icon, tone, onPress, end, compact = false, grouped = false }: {
  title: string;
  detail?: string;
  icon: IconName;
  tone?: Tone;
  onPress?: () => void;
  end?: ReactNode;
  compact?: boolean;
  grouped?: boolean;
}) {
  const theme = useAppearance();
  const { colors } = theme;
  const styles = stylesFor(theme);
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
        style={({ pressed }) => [styles.row, compact && styles.compactRow, grouped && styles.groupedRow, pressed && styles.pressed]}>{content}</Pressable>
    : <View style={[styles.row, compact && styles.compactRow, grouped && styles.groupedRow]}>{content}</View>;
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
  const theme = useAppearance();
  const { colors, tones } = theme;
  const styles = stylesFor(theme);
  const ink = disabled && !busy ? colors.muted : destructive ? colors.darkRed : secondary ? colors.accent : colors.onAccent;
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

export function Chip({ label, onPress, selected, icon, floating = false, wrapLabel = false }: {
  label: string;
  onPress: () => void;
  selected?: boolean;
  icon?: IconName;
  floating?: boolean;
  wrapLabel?: boolean;
}) {
  const theme = useAppearance();
  const { colors } = theme;
  const styles = stylesFor(theme);
  return (
    <Pressable accessibilityRole="button" accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress} style={[styles.chip, floating && styles.floatingChip, selected && styles.selectedChip]}>
      {icon && <Ionicons name={icon} size={15} color={selected ? colors.onAccent : colors.accent} />}
      <Text numberOfLines={floating ? 1 : undefined} style={[styles.chipText, (floating || wrapLabel) && { flexShrink: 1 }, selected && { color: colors.onAccent }]}>{label}</Text>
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
  const theme = useAppearance();
  const styles = stylesFor(theme);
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
  const theme = useAppearance();
  const styles = stylesFor(theme);
  return (
    <View style={styles.empty}>
      <Tile icon={icon} tone="navy" />
      <Text style={styles.rowTitle}>{title}</Text>
      <Text style={styles.emptyText}>{detail}</Text>
      {children}
    </View>
  );
}

export function RadiusSelector<T extends number>({ options, value, onChange }: {
  options: readonly T[]; value: T; onChange: (radius: T) => void;
}) {
  const ui = useCampusStyles();
  return <View style={ui.wrap}>{options.map(radius => <Chip key={radius} label={radius + ' m'}
    selected={radius === value} onPress={() => onChange(radius)} />)}</View>;
}

 const stylesFor = themed(({ colors }) => StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { padding: 14, gap: 10 },
  title: { fontSize: 22, fontWeight: '800', letterSpacing: -0.35, color: colors.text },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  subtitle: { marginTop: -6, color: colors.muted, fontSize: 14, lineHeight: 21 },
  section: { color: colors.muted, textTransform: 'uppercase', letterSpacing: 1, fontSize: 12, fontWeight: '800', marginTop: 5 },
  groupedRow: { borderRadius: 0, borderWidth: 0, borderBottomWidth: StyleSheet.hairlineWidth },
  row: { backgroundColor: colors.white, borderColor: colors.border, borderWidth: 1,
    borderRadius: 13, padding: 9, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10 },
  compactRow: { paddingVertical: 5, paddingHorizontal: 8, minHeight: 44, gap: 7 },
  fill: { flex: 1 },
  tile: { height: 35, width: 35, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 15, fontWeight: '800', color: colors.text },
  meta: { marginTop: 3, color: colors.muted, fontSize: 13, lineHeight: 18 },
  button: { backgroundColor: colors.accent, borderRadius: 12, minHeight: 46, padding: 10,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  compactButton: { minHeight: 44, paddingVertical: 7, paddingHorizontal: 12 },
  secondary: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  buttonText: { color: colors.white, fontSize: 14, fontWeight: '800', flexShrink: 1, textAlign: 'center' },
  pressed: { opacity: 0.6 },
  chips: { gap: 7, paddingVertical: 2, alignItems: 'center' },
  chip: { minHeight: 36, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 5,
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 24, borderWidth: 1,
    backgroundColor: colors.white, borderColor: colors.border },
  floatingChip: { minHeight: 44 },
  selectedChip: { backgroundColor: colors.navy, borderColor: colors.navy },
  chipText: { color: colors.text, fontSize: 13, fontWeight: '700' },
  empty: { alignItems: 'center', padding: 18, gap: 8, backgroundColor: colors.white, borderRadius: 18 },
  emptyText: { color: colors.muted, textAlign: 'center', lineHeight: 20 },
  input: { minHeight: 48, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border,
    borderRadius: 14, paddingHorizontal: 13, color: colors.text, fontSize: 15 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
}));
export function useCampusStyles() {
  return stylesFor(useAppearance());
}
