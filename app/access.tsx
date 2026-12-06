import { Ionicons } from '@expo/vector-icons';
import { Redirect, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, colors, Page, styles } from '../src/shared/components/CampusUI';
import { FieldLabel, Surface, TextAction } from '../src/shared/components/WorkspaceUI';
import { useCampus } from '../src/features/auth/session';
import { accountApi } from '../src/shared/services/account';
import { apiBase, CampusApiError } from '../src/shared/services/campus';
import { useCampusResource } from '../src/shared/hooks/useCampusResource';

async function loadCapabilities(_: string, signal: AbortSignal) {
  try {
    return await accountApi.capabilities(signal);
  } catch (error) {
    if (error instanceof CampusApiError && error.status === 404) return { registro_publico: false };
    throw error;
  }
}

export default function Access() {
  const { signIn, ready, authPhase, enterGuest, retrySession, sessionError } = useCampus();
  const submitting = useRef(false);
  const enteringGuest = useRef(false);
  const [registrationRequested, setRegister] = useState(false);
  const capabilities = useCampusResource(ready && authPhase !== 'authenticated' ? 'capacidades' : undefined, loadCapabilities);
  const canRegister = capabilities.status === 'success' && capabilities.data.registro_publico;
  const register = canRegister && registrationRequested;
  const [show, setShow] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [guestBusy, setGuestBusy] = useState(false);
  const [slowHosted, setSlowHosted] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setSlowHosted(false);
    if (!busy || !/^https:\/\/[^/]+\.onrender\.com(?:\/|$)/i.test(apiBase() ?? '')) return;
    const timer = setTimeout(() => setSlowHosted(true), 3500);
    return () => clearTimeout(timer);
  }, [busy]);

  async function submit() {
    if (!ready || submitting.current || enteringGuest.current) return;
    if (!email.includes('@') || !password || (register && (name.trim().length < 2 || password.length < 12))) {
      setError(register ? 'Completa el nombre y un correo válido. Usa 12 caracteres o más en la contraseña.' :
        'Ingresa tu correo y contraseña.');
      return;
    }
    Keyboard.dismiss();
    submitting.current = true;
    setBusy(true); setError('');
    try {
      if (!await signIn(email.trim(), password, register ? name.trim() : undefined)) return;
      Keyboard.dismiss();
      setPassword('');
      router.replace('/(tabs)/profile');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'No se pudo iniciar sesión.'); }
    finally { submitting.current = false; setBusy(false); }
  }

  async function guest() {
    if (enteringGuest.current || submitting.current) return;
    enteringGuest.current = true;
    setGuestBusy(true);
    Keyboard.dismiss();
    setPassword('');
    setError('');
    try { if (await enterGuest()) router.replace('/(tabs)'); }
    catch { setError('No se pudo limpiar la sesión local. Vuelve a intentarlo.'); }
    finally { enteringGuest.current = false; setGuestBusy(false); }
  }

  if (authPhase === 'authenticated') return <Redirect href="/(tabs)" />;
  if (!ready) return <Page header title={authPhase === 'closing' ? 'Cerrando sesión…' : 'Comprobando sesión…'}>
    <ActivityIndicator accessibilityLabel="Comprobando sesión" color={colors.red} />
    {authPhase === 'initializing' && <TextAction label="Ingresar como visitante" disabled={guestBusy}
      onPress={() => { void guest(); }} />}
  </Page>;

  return <Page header>
    <View style={access.hero}>
      <View style={access.identity}><Ionicons name="compass-outline" size={24} color={colors.white} />
        <Text style={access.brand}>UNS CampusIA</Text></View>
      <Text style={access.title} accessibilityRole="header">{register ? 'Crea tu cuenta' : 'Bienvenido al Campus I'}</Text>
      <Text style={access.subtitle}>{register ? 'Guarda tus lugares y recorridos en tu cuenta.' : 'Inicia sesión para recuperar tu actividad.'}</Text>
    </View>
    <Surface>
      {register && <View style={{ gap: 5 }}><FieldLabel>Nombres</FieldLabel><TextInput autoComplete="name" value={name} onChangeText={setName} maxLength={100} editable={!busy && !guestBusy}
        placeholder="Nombres" accessibilityLabel="Nombres" placeholderTextColor={colors.muted} style={styles.input} /></View>}
      <FieldLabel>Correo electrónico</FieldLabel>
      <View style={access.field}>
        <Ionicons name="mail-outline" size={19} color={colors.navy} />
        <TextInput autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address"
          value={email} onChangeText={setEmail} maxLength={254} placeholder="Correo" accessibilityLabel="Correo" editable={!busy && !guestBusy}
          placeholderTextColor={colors.muted} style={access.input} />
      </View>
      <FieldLabel>Contraseña</FieldLabel>
      <View style={access.field}>
        <Ionicons name="lock-closed-outline" size={19} color={colors.navy} />
        <TextInput autoCapitalize="none" autoCorrect={false} secureTextEntry={!show} maxLength={128}
          autoComplete={register ? 'new-password' : 'current-password'} value={password} onChangeText={setPassword}
          placeholder="Contraseña" accessibilityLabel="Contraseña" placeholderTextColor={colors.muted} editable={!busy && !guestBusy}
          style={access.input} onSubmitEditing={() => { void submit(); }} />
        <Pressable accessibilityRole="button" accessibilityLabel={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          disabled={busy || guestBusy} onPress={() => setShow(value => !value)} style={access.eye}>
          <Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={21} color={colors.navy} />
        </Pressable>
      </View>
      {register && <Text style={styles.meta}>El correo queda pendiente de verificación institucional.</Text>}
      {!!error && <Text accessibilityLiveRegion="polite" style={{ color: colors.red }}>{error}</Text>}
      {!!sessionError && <Text accessibilityLiveRegion="polite" style={styles.meta}>{sessionError}</Text>}
      {busy && slowHosted && <Text accessibilityLiveRegion="polite" style={styles.meta}>
        Conectando con el servicio. La primera carga puede tardar unos segundos.
      </Text>}
      <Button label={busy ? register ? 'Creando cuenta…' : 'Iniciando sesión…' : register ? 'Crear cuenta' : 'Ingresar'}
        busy={busy} disabled={guestBusy}
        icon="log-in-outline" onPress={() => { void submit(); }} />
    </Surface>
    {canRegister ? <TextAction disabled={busy || guestBusy} label={register ? 'Ya tengo una cuenta' : 'Crear una cuenta'}
      onPress={() => { setRegister(!register); setError(''); }} /> :
      <Text style={styles.meta} accessibilityLiveRegion="polite">
        {capabilities.status === 'loading' ? 'Comprobando disponibilidad del registro…' :
          capabilities.status === 'error' ? 'No se pudo comprobar el registro. Puedes iniciar sesión o entrar como visitante.' :
          'El registro público está cerrado. Las cuentas de validación se gestionan por administración.'}
      </Text>}
    {sessionError && authPhase === 'signedOut' && <TextAction label="Reintentar sesión guardada" disabled={busy || guestBusy} onPress={retrySession} />}
    <TextAction label={guestBusy ? 'Abriendo modo visitante…' : 'Ingresar como visitante'} disabled={busy || guestBusy}
      onPress={() => { void guest(); }} />
  </Page>;
}

const access = StyleSheet.create({
  hero: { backgroundColor: colors.navy, borderRadius: 20, padding: 18, gap: 7 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  brand: { color: colors.white, fontSize: 14, fontWeight: '800' },
  title: { color: colors.white, fontSize: 24, fontWeight: '800' },
  subtitle: { color: '#DCE8F5', lineHeight: 20 },
  field: { minHeight: 46, borderColor: colors.border, borderWidth: 1, borderRadius: 12,
    flexDirection: 'row', alignItems: 'center', paddingLeft: 11, gap: 8 },
  input: { flex: 1, minHeight: 46, color: colors.text, paddingVertical: 8, paddingRight: 8 },
  eye: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
