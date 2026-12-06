import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ComponentRef } from 'react';
import type { ScrollViewInstance } from 'react-native';
import { KeyboardViewport } from '../src/shared/components/KeyboardViewport';
import { SafeAreaView } from 'react-native-safe-area-context';
import { normalize } from '../src/features/catalog/campus';
import { assistantValidationCase, campusApi } from '../src/shared/services/campus';
import type { AssistantAction, AssistantContext } from '../src/shared/services/campus';
import { placeHref } from '../src/shared/components/CampusCards';
import { MimiAvatar } from '../src/features/mimi/MimiAvatar';
import type { ImageSourcePropType } from 'react-native';
import { Chip, styles as ui, colors } from '../src/shared/components/CampusUI';
import { buildingIds, locationId } from '../src/features/catalog/catalogEntry';
import { useGps, useGpsWhileFocused } from '../src/features/navigation/GpsProvider';
import { GPS } from '../src/features/navigation/gpsModel';
import { useCampus } from '../src/features/auth/session';

const avatarSource: ImageSourcePropType | undefined = undefined;
const suggestions = ['¿Dónde está EPISI?', '¿Cómo llego al Pool de Aulas?', '¿Dónde puedo almorzar?', '¿Dónde hay baños?'];
const contextTimeToLive = 30 * 60_000;
const visibleTurns = 24;

export default function Assistant() {
  const { account } = useCampus();
  return <Conversation key={account?.id ?? 'guest'} />;
}

function Conversation() {
  const { question } = useLocalSearchParams<{ question?: string }>();
  const gps = useGps();
  useGpsWhileFocused();
  const { manualOrigin, assistantThread, token } = useCampus();
  const [input, setInput] = useState(() => assistantThread.current?.input ?? '');
  const [turns, setTurns] = useState(() => (assistantThread.current?.turns ?? []).map(turn =>
    turn.reply || turn.error ? turn : { ...turn, error: 'Consulta interrumpida. Puedes volver a enviarla.' }));
  const [busy, setBusy] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const lastContext = useRef(assistantThread.current?.updatedAt ?? 0);
  const context = useRef<AssistantContext>(Date.now() - lastContext.current < contextTimeToLive ? assistantThread.current?.context ?? {} : {});
  const request = useRef<AbortController>(null);
  const activeTurn = useRef<number | undefined>(undefined);
  const validationStarted = useRef<{ id: number; at: number }>(undefined);
  const nextId = useRef(assistantThread.current?.nextId ?? 0);
  const composer = useRef<ComponentRef<typeof View>>(null);
  const chat = useRef<ScrollViewInstance>(null);

  const scroll = useCallback(() => {
    if (nextId.current) requestAnimationFrame(() => chat.current?.scrollToEnd({ animated: true }));
  }, []);
  useEffect(() => {
    assistantThread.current = { input, turns, context: context.current, nextId: nextId.current, updatedAt: lastContext.current };
  }, [assistantThread, input, turns]);

  useEffect(() => {
    if (!question) return;
    setInput(question);
    router.setParams({ question: '' });
  }, [question]);

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => {
      setKeyboardOpen(true);
      scroll();
    });
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => {
      setKeyboardOpen(false);
    });
    return () => { show.remove(); hide.remove(); request.current?.abort(); };
  }, [scroll]);

  async function send(value: string, retryId?: number) {
    const clean = value.trim();
    if (!clean || request.current) return;
    const id = retryId ?? ++nextId.current;
    const controller = new AbortController();
    request.current = controller;
    activeTurn.current = id;
    setBusy(true);
    if (retryId === undefined) {
      setTurns(items => [...items.slice(-(visibleTurns - 1)), { id, question: clean }]);
      setInput('');
    } else {
      setTurns(items => items.map(item => item.id === id ? { id, question: clean } : item));
    }
    try {
      const testCase = assistantValidationCase(clean);
      if (testCase !== undefined) {
        validationStarted.current = { id, at: performance.now() };
        const reply = await campusApi.assistantValidation(testCase, controller.signal);
        if (!controller.signal.aborted) setTurns(items => items.map(item => item.id === id ? { ...item, reply } : item));
        return;
      }
      if (Date.now() - lastContext.current >= contextTimeToLive) context.current = {};
      const routeQuestion = /\b(?:ruta|llego|llegar|llevame|ir|distancia|demoro|tardo|camino|me falta)\b/.test(normalize(clean))
        || context.current.pendiente === 'destino_ruta' || context.current.pendiente === 'origen_ruta';
      const explicitOrigin = /\b(?:desde (?!aqui\b)|parto de |salgo de )/.test(normalize(clean));
      const proximity = /\b(?:cerca|cercan[oa]s?|proxim[oa]s?|metros)\b/.test(normalize(clean));
      const measurement = gps.status === 'ready' && gps.approved &&
        Date.now() - Date.parse(gps.approved.medido) <= GPS.maxAge ? gps.approved : undefined;
      const reply = await campusApi.assistant(clean, context.current, controller.signal, {
        origen_preferido: manualOrigin,
        gps: proximity || /\bme falta\b/.test(normalize(clean)) ||
          (routeQuestion && !explicitOrigin && !manualOrigin && !context.current.origen) ? measurement : undefined,
      }, token);
      if (controller.signal.aborted) return;
      context.current = reply.contexto;
      lastContext.current = Date.now();
      setTurns(items => items.map(item => item.id === id ? { ...item, reply } : item));
    } catch (error) {
      if (!controller.signal.aborted) {
        if (retryId === undefined) setInput(current => current || clean);
        setTurns(items => items.map(item => item.id === id ? {
          ...item, error: error instanceof Error ? error.message : 'No se pudo consultar el asistente.',
        } : item));
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        activeTurn.current = undefined;
        if (!controller.signal.aborted) setBusy(false);
      }
    }
  }

  function recordValidationLayout(id: number, timing: NonNullable<import('../src/shared/services/campus').AssistantReply['prueba']>) {
    const started = validationStarted.current;
    if (started?.id !== id) return;
    validationStarted.current = undefined;
    requestAnimationFrame(() => console.info('Mimi prueba', {
      ...timing,
      red_y_cliente_ms: timing.solicitud_ms === undefined ? undefined
        : Math.max(0, timing.solicitud_ms - timing.servidor_ms),
      hasta_presentacion_ms: performance.now() - started.at,
    }));
  }

  function cancel() {
    if (!request.current) return;
    request.current.abort();
    request.current = null;
    const id = activeTurn.current;
    activeTurn.current = undefined;
    setBusy(false);
    setTurns(items => items.map(item => item.id === id ? { ...item, error: 'Consulta cancelada.' } : item));
  }

  function follow(action: AssistantAction) {
    if (action.tipo === 'ficha' && action.ficha && (locationId(action.ficha) || buildingIds(action.ficha))) {
      router.push(placeHref(action.ficha));
    } else if (action.tipo === 'ruta' && action.destino) {
      router.push({ pathname: '/route/[id]', params: {
        id: 'u-' + action.destino, ...(action.origen ? { origen: String(action.origen) } : {}),
        ...(action.origen_gps ? { automatico: '1' } : {}), ...(buildingIds(action.ficha ?? undefined)?.room ? { ficha: action.ficha! } : {}),
      } });
    } else if (action.tipo === 'elegir' && action.mensaje) {
      void send(action.mensaje);
    } else if (action.tipo === 'avisos') {
      router.navigate('/(tabs)/notices');
    } else if (action.tipo === 'aviso') {
      router.push({ pathname: '/(tabs)/notices', params: {
        modo: 'cercanos', ...(action.origen ? { referencia: String(action.origen) } : {}),
        ...(action.aviso ? { aviso: action.aviso } : {}),
      } });
    } else if (action.tipo === 'cercanos') {
      router.push({ pathname: '/nearby', params: {
        ...(action.origen ? { referencia: String(action.origen) } : {}),
      } });
    }
  }

  return <SafeAreaView style={ui.page} edges={['left', 'right', 'bottom']}>
    <KeyboardViewport diagnostic="Chat" editor={composer}>
        <ScrollView ref={chat} style={ui.fill} onContentSizeChange={scroll}
          keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chat}>
          <View style={styles.introduction}>
            <View style={styles.brand}>
              <MimiAvatar source={avatarSource} size={39} />
              <View style={styles.identity}>
                <Text accessibilityRole="header" style={styles.brandName}>Mimi</Text>
                <Text style={styles.expansion}>Mapa Interactivo de Movilidad Inteligente</Text>
                <Text style={ui.meta}>UNS CampusIA</Text>
              </View>
            </View>
            <View style={styles.introDivider} />
            <View style={styles.helper}>
              <Ionicons name="location-outline" color={colors.red} size={20} />
              <View style={ui.fill}>
                <Text style={styles.helperTitle}>Asistencia para orientarte en el campus</Text>
                <Text style={ui.meta}>Encuentra lugares, consulta rutas y accede a información útil del Campus I.</Text>
              </View>
            </View>
          </View>
          <View style={styles.replyRow}>
            <MimiAvatar source={avatarSource} size={30} />
            <View style={styles.reply}>
              <Text style={styles.sender}>Mimi</Text>
              <Text style={styles.text}>¡Hola! Estoy aquí para ayudarte a encontrar aulas, edificios, servicios y rutas dentro de la universidad. ¿En qué puedo ayudarte?</Text>
            </View>
          </View>
          {turns.map(turn => <View key={turn.id} style={styles.exchange}>
            <View style={styles.sent}><Text style={styles.sentText}>{turn.question}</Text></View>
            <View style={styles.replyRow}>
              <MimiAvatar source={avatarSource} size={30} />
              <View style={styles.reply} accessibilityLiveRegion="polite">
              <Text style={styles.sender}>Mimi</Text>
              {turn.reply ? <>
                <Text style={styles.text}>{turn.reply.texto}</Text>
                {turn.reply.prueba && <Text style={ui.meta} onLayout={() => recordValidationLayout(turn.id, turn.reply!.prueba!)}>
                  {turn.reply.prueba.modo === 'A' ? 'Prueba sintética · OpenRouter A' : 'Prueba sintética · motor híbrido'}
                </Text>}
                {turn.reply.contexto.pendiente === 'origen_cercania' && !turn.reply.acciones.length &&
                  <Chip label="Elegir referencia en Cerca de mí" icon="locate-outline" onPress={() => router.push('/nearby')} />}
                {turn.reply.acciones.length > 0 && <View style={ui.wrap}>
                  {turn.reply.acciones.map((action, index) => <Chip key={index} label={action.etiqueta}
                    icon={action.tipo === 'ruta' ? 'navigate-outline' : action.tipo === 'ficha' ? 'location-outline' : undefined}
                    onPress={() => follow(action)} />)}
                </View>}
                {!!turn.reply.fuentes?.length && <Text style={ui.meta}>
                  Fuente: Catálogo del Campus I.{turn.reply.fuentes.length > 1 ? ' ' + turn.reply.fuentes.length + ' fichas.' : ''}
                </Text>}
                {!!turn.reply.fuentes?.length && !turn.reply.acciones.some(action => action.tipo === 'ficha') && <View style={ui.wrap}>
                  {turn.reply.fuentes.slice(0, 3).map(source => <Chip key={source.ficha} label={'Ficha · ' + source.titulo}
                    icon="document-text-outline" onPress={() => follow({ tipo: 'ficha', etiqueta: source.titulo, ficha: source.ficha })} />)}
                </View>}
              </> : turn.error ? <>
                <Text style={styles.text}>{turn.error}</Text>
                {turn.id === nextId.current && !busy && <Chip label="Reintentar" icon="refresh-outline"
                  onPress={() => { void send(turn.question, turn.id); }} />}
              </> : <View style={styles.loading}>
                <ActivityIndicator size="small" color={colors.red} /><Text style={ui.meta}>Consultando el campus…</Text>
                <Chip label="Cancelar" onPress={cancel} />
              </View>}
              </View>
            </View>
          </View>)}
        </ScrollView>
        <View ref={composer} collapsable={false} style={styles.composer}>
          {!keyboardOpen && !turns.length && <ScrollView horizontal showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled" contentContainerStyle={ui.chips}>
            {suggestions.map(item => <Chip key={item} label={item} onPress={() => { void send(item); }} />)}
          </ScrollView>}
          <View style={styles.form}>
            <TextInput style={[ui.input, styles.input]} value={input} onChangeText={setInput}
              accessibilityLabel="Pregunta al asistente" placeholder="Escribe a Mimi…" placeholderTextColor={colors.muted}
              multiline maxLength={500} onFocus={scroll} textAlignVertical="center" />
            <Pressable style={[styles.send, (!input.trim() || busy) && ui.pressed]} accessibilityLabel="Enviar"
              accessibilityRole="button" accessibilityState={{ disabled: !input.trim() || busy }}
              disabled={!input.trim() || busy} onPress={() => { void send(input); }}>
              <Ionicons name="send" size={19} color={colors.white} />
            </Pressable>
          </View>
        </View>
    </KeyboardViewport>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  introduction: { backgroundColor: colors.white, borderColor: colors.border, borderWidth: 1, borderRadius: 16, padding: 11, gap: 10 },
  brand: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  identity: { flex: 1, borderLeftWidth: 2, borderColor: colors.red, paddingLeft: 9, gap: 2 },
  brandName: { color: colors.navy, fontSize: 23, fontWeight: '900' },
  expansion: { color: colors.navy, fontSize: 14, fontWeight: '700', flexShrink: 1 },
  introDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  helper: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FBE9EC', padding: 8, borderRadius: 10 },
  helperTitle: { color: colors.red, fontWeight: '800', marginBottom: 2 },
  chat: { padding: 13, gap: 10 },
  exchange: { gap: 7 },
  replyRow: { flexDirection: 'row', alignItems: 'flex-start', alignSelf: 'flex-start', gap: 8, maxWidth: '100%' },
  reply: { flexShrink: 1, backgroundColor: colors.white, padding: 12,
    borderRadius: 16, borderTopLeftRadius: 5, borderColor: colors.border, borderWidth: 1, gap: 7 },
  sender: { fontSize: 12, fontWeight: '800', color: colors.navy },
  sent: { alignSelf: 'flex-end', maxWidth: '88%', backgroundColor: colors.navy, padding: 11, borderRadius: 16, borderBottomRightRadius: 5 },
  text: { color: colors.text, lineHeight: 21 },
  sentText: { color: colors.white, lineHeight: 21 },
  composer: { backgroundColor: colors.white, padding: 9, gap: 5, borderTopWidth: 1, borderColor: colors.border },
  form: { flexDirection: 'row', gap: 7, alignItems: 'flex-end' },
  input: { flex: 1, minHeight: 46, maxHeight: 96, paddingVertical: 8, borderRadius: 22, backgroundColor: colors.background },
  send: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.red,
    alignItems: 'center', justifyContent: 'center' },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 7 },
});
