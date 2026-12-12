import { themed, useAppearance } from '../../shared/theme/AppearanceProvider';
import type { Tone } from '../../shared/theme/palette';
import { Ionicons } from '@expo/vector-icons';
import { useState, type ReactNode } from 'react';
import { Keyboard, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { BottomSheet, IconAction } from '../../shared/components/OverlayControls';
import { Button, Chip, useCampusStyles, type IconName } from '../../shared/components/CampusUI';


export function FilterSheet<T>({ value, defaults, summary, onApply, children, title = 'Filtros', triggerLabel, triggerIcon, showSummary = true, iconOnly = false, wrapLabel = false }: {
  value: T; defaults: T; summary: string[]; title?: string; triggerLabel?: string; triggerIcon?: IconName;
  showSummary?: boolean; iconOnly?: boolean; wrapLabel?: boolean;
  onApply: (value: T) => void;
  children: (draft: T, setDraft: (value: T) => void) => ReactNode;
}) {
  const theme = useAppearance();
  const local = localFor(theme);
  const styles = useCampusStyles();
  const [draft, setDraft] = useState(value);
  const [open, setOpen] = useState(false);
  return <>
    {iconOnly
      ? <IconAction label={summary.length ? 'Filtros activos: ' + summary.length : 'Filtros'} icon="options-outline"
          selected={summary.length > 0} onPress={() => { Keyboard.dismiss(); setDraft(value); setOpen(true); }} />
      : <Chip wrapLabel={wrapLabel} label={triggerLabel ?? (summary.length ? 'Filtros (' + summary.length + ')' : 'Filtros')} icon={triggerIcon ?? (triggerLabel ? 'chevron-down-outline' : 'options-outline')}
          selected={summary.length > 0} onPress={() => { Keyboard.dismiss(); setDraft(value); setOpen(true); }} />}
    {showSummary && !!summary.length && <Text style={styles.meta} numberOfLines={1}>{summary.join(' · ')}</Text>}
    <BottomSheet visible={open} title={title} onClose={() => setOpen(false)} footer={
      <View style={local.footer}>
        <View style={styles.fill}><Button label="Limpiar filtros" compact secondary onPress={() => setDraft(defaults)} /></View>
        <View style={styles.fill}><Button label="Aplicar filtros" compact onPress={() => { onApply(draft); setOpen(false); }} /></View>
      </View>
    }>
      {open && children(draft, setDraft)}
    </BottomSheet>
  </>;
}

export function FilterOptions<T>({ options, value, onChange, label, appearance }: {
  options: readonly T[]; value: T; onChange: (value: T) => void;
  label?: (item: T) => string; appearance: (item: T) => SelectionVisual;
}) {
  const theme = useAppearance();
  const local = localFor(theme);
  return <View accessibilityRole="radiogroup" style={local.group}>
    {options.map((item, index) => <SelectionOption key={index} label={label?.(item) ?? String(item)}
      appearance={appearance(item)} selected={Object.is(item, value)} onPress={() => onChange(item)} />)}
  </View>;
}

export type SelectionVisual = { icon: IconName; tone?: Tone };

function OptionIcon({ appearance }: { appearance: SelectionVisual }) {
  const theme = useAppearance();
  const { tones } = theme;
  const local = localFor(theme);
  const [ink, tint] = tones[appearance.tone ?? 'navy'];
  return <View style={[local.tile, { backgroundColor: tint }]}>
    <Ionicons name={appearance.icon} size={17} color={ink} />
  </View>;
}

export function SelectionOption({ label, description, appearance, selected, onPress }: {
  label: string; description?: string; appearance?: SelectionVisual; selected: boolean; onPress: () => void;
}) {
  const theme = useAppearance();
  const { colors } = theme;
  const local = localFor(theme);
  const styles = useCampusStyles();
  return <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={onPress}
    style={({ pressed }) => [local.option, selected && local.selected, pressed && styles.pressed]}>
    {appearance && <OptionIcon appearance={appearance} />}
    <View style={styles.fill}>
      <Text style={local.label}>{label}</Text>
      {!!description && <Text style={styles.meta}>{description}</Text>}
    </View>
    <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={21}
      color={selected ? colors.navy : colors.muted} />
  </Pressable>;
}

export function FilterToggle({ label, detail, appearance, value, onChange }: {
  label: string; detail?: string; appearance?: SelectionVisual; value: boolean; onChange: (value: boolean) => void;
}) {
  const theme = useAppearance();
  const local = localFor(theme);
  const styles = useCampusStyles();
  return <View style={local.option}>
    {appearance && <OptionIcon appearance={appearance} />}
    <View style={styles.fill}><Text style={local.label}>{label}</Text>{detail && <Text style={styles.meta}>{detail}</Text>}</View>
    <Switch accessibilityLabel={label} value={value} onValueChange={onChange} />
  </View>;
}

const localFor = themed(({ colors }) => StyleSheet.create({
  footer: { flexDirection: 'row', gap: 8 },
  group: { borderWidth: 1, borderColor: colors.border, borderRadius: 13, overflow: 'hidden' },
  option: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 46, paddingHorizontal: 11, paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.white },
  tile: { width: 31, height: 31, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  selected: { backgroundColor: colors.elevated },
  label: { color: colors.text, fontWeight: '600', fontSize: 14 },
}));
