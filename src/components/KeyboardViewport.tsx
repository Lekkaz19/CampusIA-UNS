import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComponentRef, PropsWithChildren, RefObject } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, StatusBar, View, useWindowDimensions } from 'react-native';

type NativeView = ComponentRef<typeof View>;

export function KeyboardViewport({ children, diagnostic, editor }: PropsWithChildren<{
  diagnostic?: string; editor?: RefObject<NativeView | null>;
}>) {
  const viewport = useRef<NativeView>(null);
  const measurement = useRef(0);
  const { height: windowHeight } = useWindowDimensions();
  const [keyboard, setKeyboard] = useState(() => Keyboard.metrics());
  const [padding, setPadding] = useState(0);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', event => {
      measurement.current++;
      setKeyboard(event.endCoordinates);
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      measurement.current++;
      setKeyboard(undefined);
      setPadding(0);
    });
    setKeyboard(Keyboard.metrics());
    return () => { measurement.current++; show.remove(); hide.remove(); };
  }, []);

  const measure = useCallback(() => {
    if (Platform.OS !== 'android' || !keyboard) return;
    const revision = ++measurement.current;
    const frame = requestAnimationFrame(() => viewport.current?.measureInWindow((_x, y, _w, height) => {
      if (revision !== measurement.current || Keyboard.metrics() !== keyboard) return;
      // Android measureInWindow is relative to the visible window. Keyboard coordinates are screen-relative.
      const available = keyboard.screenY - (StatusBar.currentHeight ?? 0);
      const bottom = y + height;
      const residual = Math.max(0, Math.ceil(bottom - available));
      setPadding(Math.min(keyboard.height, residual));
    }));
    return () => {
      if (revision === measurement.current) measurement.current++;
      cancelAnimationFrame(frame);
    };
  }, [keyboard, windowHeight]);
  useEffect(measure, [measure]);

  const report = useCallback(() => {
    if (!__DEV__ || !diagnostic || !keyboard || !editor) return;
    const frame = requestAnimationFrame(() => editor.current?.measureInWindow((_x, y, _w, height) => {
      const keyboardTop = keyboard.screenY - (StatusBar.currentHeight ?? 0);
      console.info('[CampusIA teclado]', { pantalla: diagnostic, editorAbajo: y + height,
        tecladoArriba: keyboardTop, alturaTeclado: keyboard.height, ventana: windowHeight,
        margen: Math.round(keyboardTop - y - height), compensacion: padding });
    }));
    return () => cancelAnimationFrame(frame);
  }, [diagnostic, editor, keyboard, padding, windowHeight]);
  useEffect(report, [report]);
  return <View ref={viewport} collapsable={false} onLayout={measure} style={{ flex: 1 }}>
    {Platform.OS === 'ios'
      ? <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>{children}</KeyboardAvoidingView>
      : <View style={{ flex: 1, paddingBottom: padding }}>
          <View style={{ flex: 1 }} onLayout={report}>{children}</View>
        </View>}
  </View>;
}
