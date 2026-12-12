import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Chip, Page, Row, Section, useCampusStyles } from '../src/shared/components/CampusUI';
import { Surface } from '../src/shared/components/WorkspaceUI';
import { useAppearance } from '../src/shared/theme/AppearanceProvider';
import { accents, defaultAppearance, type Accent, type AppearanceSettings } from '../src/shared/theme/palette';

const modes = { system: 'Automático', light: 'Claro', dark: 'Oscuro' } as const;

export default function AppearanceScreen() {
  const { colors, dark, settings, save } = useAppearance();
  const ui = useCampusStyles();
  const [error, setError] = useState('');
  function apply(value: AppearanceSettings) {
    setError('');
    void save(value).catch(() => setError('El cambio se aplicó para esta sesión. Intenta guardarlo nuevamente.'));
  }
  return <Page header>
    <Section>Tema</Section>
    <View style={ui.wrap}>{(Object.keys(modes) as (keyof typeof modes)[]).map(mode =>
      <Chip key={mode} label={modes[mode]} selected={mode === settings.mode} onPress={() => apply({ ...settings, mode })} />)}</View>
    <Section>Color de personalización</Section>
    <View style={local.swatches}>{(Object.keys(accents) as Accent[]).map(accent => {
      const [name, light, night] = accents[accent];
      const selected = settings.accent === accent;
      return <Pressable key={accent} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected }}
        onPress={() => apply({ ...settings, accent })} style={[local.swatch, { borderColor: selected ? colors.accent : colors.border }]}>
        <View style={[local.dot, { backgroundColor: dark ? night : light }]}>
          {selected && <Ionicons name="checkmark" size={19} color={colors.onAccent} />}
        </View>
        <Text style={ui.meta}>{name}</Text>
      </Pressable>;
    })}</View>
    <Surface title="Vista previa">
      <Row title="Biblioteca" detail="Servicio universitario" icon="book-outline" tone="navy" />
      <View accessible accessibilityLabel="Ejemplo de botón principal" style={[local.preview, { backgroundColor: colors.accent }]}>
        <Text style={[ui.buttonText, { color: colors.onAccent }]}>Cómo llegar</Text>
      </View>
    </Surface>
    <Button label="Restablecer apariencia" compact secondary onPress={() => apply(defaultAppearance)} />
    {!!error && <Text accessibilityLiveRegion="polite" style={{ color: colors.red }}>{error}</Text>}
  </Page>;
}

const local = StyleSheet.create({
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  swatch: { flexBasis: '22%', flexGrow: 1, alignItems: 'center', paddingVertical: 7, borderWidth: 1, borderRadius: 12 },
  dot: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  preview: { minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
