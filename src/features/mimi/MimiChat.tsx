import { themed, useAppearance } from '../../shared/theme/AppearanceProvider';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ComponentRef } from 'react';
import type { ScrollViewInstance } from 'react-native';
import { IconAction } from '../../shared/components/OverlayControls';
import { KeyboardViewport } from '../../shared/components/KeyboardViewport';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AssistantAction } from './mimiService';
import { conversationAction } from './conversationModel';
import { useMimiConversation } from './useMimiConversation';
import { MimiAvatar } from '../../features/mimi/MimiAvatar';
import type { ImageSourcePropType } from 'react-native';
import { Chip, ScreenHeading, useCampusStyles } from '../../shared/components/CampusUI';

import { useGps, useGpsWhileFocused } from '../../features/navigation/GpsProvider';
import { useCampus } from '../../features/auth/session';

const avatarSource: ImageSourcePropType | undefined = undefined;
const suggestions = [
  { label: 'Encontrar un aula', question: '¿Dónde está el aula de redes?', icon: 'school-outline' },
  { label: 'Cómo llegar', question: '¿Cómo llego al Pool de Aulas?', icon: 'navigate-outline' },
  { label: 'Lugares cercanos', question: '¿Dónde hay baños?', icon: 'locate-outline' },
  { label: 'Servicios', question: '¿Dónde puedo almorzar?', icon: 'restaurant-outline' },
] as const;

export default function Assistant() {
  const { account } = useCampus();
  return <Conversation key={account?.id ?? 'guest'} />;
}

function Conversation() {
  const theme = useAppearance();
  const { colors } = theme;
  const styles = stylesFor(theme);
  const ui = useCampusStyles();
  const { question } = useLocalSearchParams<{ question?: string }>();
  const gps = useGps();
  useGpsWhileFocused();
  const { manualOrigin, assistantThread, token } = useCampus();
  const { restart, input, setInput, turns, busy, nextId, send, cancel, recordValidationLayout } =
    useMimiConversation(assistantThread, token, manualOrigin, gps);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const composer = useRef<ComponentRef<typeof View>>(null);
  const chat = useRef<ScrollViewInstance>(null);

  const scroll = useCallback(() => {
    if (nextId.current) requestAnimationFrame(() => chat.current?.scrollToEnd({ animated: true }));
  }, []);
  useEffect(() => {
    if (!question) return;
    setInput(question);
    router.setParams({ question: '' });
  }, [question]);

  function follow(action: AssistantAction) {
    const target = conversationAction(action);
    if (!target) return;
    if (target.kind === 'message') void send(target.message);
    else if (target.kind === 'tab') router.navigate(target.href);
    else router.push(target.href);
  }

  return <SafeAreaView style={ui.page} edges={['top', 'left', 'right']}>
    <View style={styles.header}><ScreenHeading title="Mimi">
      {(turns.length > 0 || !!input) && <IconAction label="Nueva conversación" icon="add-outline" onPress={restart} />}
    </ScreenHeading></View>
    <KeyboardViewport diagnostic="Chat" editor={composer}>
        <ScrollView ref={chat} style={ui.fill} onContentSizeChange={scroll}
          keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chat}>
          {turns.length === 0 && <View style={styles.introduction}>
            <MimiAvatar source={avatarSource} size={48} />
            <Text accessibilityRole="header" style={styles.brandName}>¡Hola! Soy Mimi</Text>
            <Text style={ui.meta}>¿A dónde vamos hoy?</Text>
            <View style={styles.suggestions}>{suggestions.map(({ label, question, icon }) =>
              <Pressable key={label} accessibilityRole="button" style={styles.suggestion} onPress={() => setInput(question)}>
                <Ionicons name={icon} size={17} color={colors.accent} />
                <Text style={ui.rowTitle}>{label}</Text>
              </Pressable>)}</View>
          </View>}
          {turns.length === 0 && <View style={ui.wrap}>
            <Chip label="¿Dónde está EPISI?" onPress={() => setInput('¿Dónde está EPISI?')} />
            <Chip label="¿Qué servicios tiene el campus?" onPress={() => setInput('¿Qué servicios tiene el campus?')} />
          </View>}
          {turns.length > 0 && <Chip label={suggestionsOpen ? 'Ocultar sugerencias' : 'Ver sugerencias'}
            icon="bulb-outline" onPress={() => setSuggestionsOpen(value => !value)} />}
          {turns.length > 0 && suggestionsOpen && <View style={ui.wrap}>
            {suggestions.map(({ label, question, icon }) => <Chip key={label} label={label} icon={icon}
              onPress={() => { setInput(question); setSuggestionsOpen(false); }} />)}
          </View>}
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
          <View style={styles.form}>
            <TextInput style={[ui.input, styles.input]} value={input} onChangeText={setInput}
              accessibilityLabel="Pregunta al asistente" placeholder="Escribe a Mimi…" placeholderTextColor={colors.muted}
              multiline maxLength={500} onFocus={scroll} textAlignVertical="center" />
            <Pressable style={[styles.send, (!input.trim() || busy) && ui.pressed]} accessibilityLabel="Enviar"
              accessibilityRole="button" accessibilityState={{ disabled: !input.trim() || busy }}
              disabled={!input.trim() || busy} onPress={() => { void send(input); }}>
              <Ionicons name="send" size={19} color={colors.onAccent} />
            </Pressable>
          </View>
        </View>
    </KeyboardViewport>
  </SafeAreaView>;
}

const stylesFor = themed(({ colors }) => StyleSheet.create({
  header: { paddingHorizontal: 13, paddingVertical: 5, backgroundColor: colors.white },
  introduction: { alignItems: 'center', paddingVertical: 14, gap: 6 },
  brandName: { color: colors.text, fontSize: 21, fontWeight: '800' },
  suggestions: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 8 },
  suggestion: { flexBasis: '46%', flexGrow: 1, minHeight: 56, padding: 10, justifyContent: 'center', gap: 4,
    borderRadius: 12, backgroundColor: colors.white },
  chat: { padding: 13, gap: 10 },
  exchange: { gap: 7 },
  replyRow: { flexDirection: 'row', alignItems: 'flex-start', alignSelf: 'flex-start', gap: 8, maxWidth: '100%' },
  reply: { flexShrink: 1, backgroundColor: colors.white, padding: 12,
    borderRadius: 16, borderTopLeftRadius: 5, borderColor: colors.border, borderWidth: 1, gap: 7 },
  sender: { fontSize: 12, fontWeight: '800', color: colors.navy },
  sent: { alignSelf: 'flex-end', maxWidth: '88%', backgroundColor: colors.navy, padding: 11, borderRadius: 16, borderBottomRightRadius: 5 },
  text: { color: colors.text, lineHeight: 21 },
  sentText: { color: colors.onAccent, lineHeight: 21 },
  composer: { backgroundColor: colors.white, padding: 9, gap: 5, borderTopWidth: 1, borderColor: colors.border },
  form: { flexDirection: 'row', gap: 7, alignItems: 'flex-end' },
  input: { flex: 1, minHeight: 46, maxHeight: 96, paddingVertical: 8, borderRadius: 22, backgroundColor: colors.background },
  send: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.accent,
    alignItems: 'center', justifyContent: 'center' },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 7 },
}));
