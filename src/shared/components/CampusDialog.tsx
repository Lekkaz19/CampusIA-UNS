import { themed, useAppearance } from '../theme/AppearanceProvider';
import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, useCampusStyles, Tile } from './CampusUI';
import { createDialogState, type DialogAction, type DialogOptions, type DialogRequest } from './dialogState';

type DialogContextValue = ReturnType<typeof createDialogState> & {
  request?: DialogRequest; top?: symbol; attach: (id: symbol) => () => void;
};
const DialogContext = createContext<DialogContextValue | null>(null);

export function CampusDialogs({ children }: PropsWithChildren) {
  const [request, setRequest] = useState<DialogRequest>();
  const [surfaces, setSurfaces] = useState<symbol[]>([]);
  const [controller] = useState(() => createDialogState(setRequest));
  const attach = useCallback((id: symbol) => {
    setSurfaces(previous => [...previous, id]);
    return () => setSurfaces(previous => previous.filter(item => item !== id));
  }, []);
  const value = useMemo(() => ({ ...controller, request, top: surfaces.at(-1), attach }), [controller, request, surfaces, attach]);
  return <DialogContext.Provider value={value}>
    {children}
    <Modal transparent visible={!!request && !value.top} animationType="fade"
      onRequestClose={() => { if (request) controller.settle(request); }}>
      {!!request && !value.top && <DialogCard request={request} settle={controller.settle} />}
    </Modal>
  </DialogContext.Provider>;
}

export function useCampusDialog() {
  const context = useContext(DialogContext);
  if (!context) throw new Error('CampusDialogs no disponible');
  const { show, cancelSource } = context;
  const [source] = useState(() => Symbol('dialog'));
  useLayoutEffect(() => () => cancelSource(source), [cancelSource, source]);
  return useCallback((title: string, message: string, actions?: DialogAction[], options?: DialogOptions) =>
    show(title, message, actions, options, source), [show, source]);
}

export function useSheetDialog(visible: boolean) {
  const context = useContext(DialogContext);
  const [id] = useState(() => Symbol('sheet'));
  const attach = context?.attach;
  useLayoutEffect(() => visible ? attach?.(id) : undefined, [attach, id, visible]);
  if (!visible || context?.top !== id || !context.request) return;
  const { request, settle } = context;
  return { dismiss: () => settle(request), content: <DialogCard nested request={request} settle={settle} /> };
}

function DialogCard({ request, settle, nested }: { request: DialogRequest; settle: ReturnType<typeof createDialogState>['settle']; nested?: boolean }) {
  const theme = useAppearance();
  const styles = stylesFor(theme);
  const ui = useCampusStyles();
  const primary = request.actions.find(action => action.style !== 'cancel');
  const cancel = request.actions.find(action => action.style === 'cancel');
  const destructive = primary?.style === 'destructive';
  return <SafeAreaView style={[styles.overlay, nested && styles.nested]} accessibilityViewIsModal>
    <Pressable accessibilityRole="button" accessibilityLabel="Cerrar confirmación" disabled={request.options.cancelable === false}
      style={StyleSheet.absoluteFill} onPress={() => settle(request)} />
    <View style={styles.card}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.copy} keyboardShouldPersistTaps="handled">
        <Tile icon={request.options.icon ?? (destructive ? 'warning-outline' : 'information-circle-outline')}
          tone={destructive ? 'red' : 'navy'} />
        <Text accessibilityRole="header" style={styles.title}>{request.title}</Text>
        <Text style={ui.meta}>{request.message}</Text>
      </ScrollView>
      <View style={styles.actions}>
        {primary && <Button label={primary.text} onPress={() => settle(request, primary)} />}
        {cancel && <Pressable accessibilityRole="button" style={styles.cancel} onPress={() => settle(request, cancel)}>
          <Text style={styles.cancelText}>{cancel.text}</Text>
        </Pressable>}
      </View>
    </View>
  </SafeAreaView>;
}

const stylesFor = themed(({ colors }) => StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24, backgroundColor: '#172A3C77' },
  nested: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 30, elevation: 10 },
  card: { width: '100%', maxWidth: 400, maxHeight: '90%', backgroundColor: colors.white, borderRadius: 20, padding: 16, gap: 12 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  copy: { gap: 9 },
  title: { color: colors.text, fontSize: 19, fontWeight: '800' },
  actions: { gap: 4 },
  cancel: { minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 5 },
  cancelText: { color: colors.navy, fontWeight: '700', textAlign: 'center' },
}));
