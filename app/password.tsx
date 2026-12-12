import { useAppearance } from '../src/shared/theme/AppearanceProvider';
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { Button, Chip, Empty, Page, useCampusStyles } from '../src/shared/components/CampusUI';

import { useCampus } from '../src/features/auth/session';

export default function PasswordScreen() {
  const { colors } = useAppearance();
  const styles = useCampusStyles();
  const { account, changePassword } = useCampus();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit() {
    setBusy(true); setError('');
    try { await changePassword(current, next); setCurrent(''); setNext(''); router.back(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'No se pudo cambiar la contraseña.'); }
    finally { setBusy(false); }
  }
  return <Page header title="Cambiar contraseña">
    {account ? <>
      <TextInput secureTextEntry={!show} autoComplete="current-password" value={current} onChangeText={setCurrent}
        accessibilityLabel="Contraseña actual" placeholder="Contraseña actual" maxLength={128} style={styles.input} />
      <TextInput secureTextEntry={!show} autoComplete="new-password" value={next} onChangeText={setNext}
        accessibilityLabel="Nueva contraseña" placeholder="Nueva contraseña" maxLength={128} style={styles.input} />
      <View style={styles.wrap}><Chip label={show ? 'Ocultar contraseñas' : 'Mostrar contraseñas'}
        onPress={() => setShow(value => !value)} /></View>
      {!!error && <Text accessibilityLiveRegion="polite" style={{ color: colors.red }}>{error}</Text>}
      <Button label={busy ? 'Guardando…' : 'Guardar contraseña'} disabled={busy || !current || next.length < 12}
        onPress={() => { void submit(); }} />
    </> : <Empty title="Inicia sesión" detail="Abre Perfil para acceder a tu cuenta." />}
  </Page>;
}
