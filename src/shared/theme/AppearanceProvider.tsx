import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { useColorScheme } from 'react-native';
import { decodeAppearance, defaultAppearance, makeAppearance, type Appearance, type AppearanceSettings } from './palette';

const key = 'campusia.appearance.v1';
const Context = createContext<Appearance & {
  settings: AppearanceSettings;
  save: (settings: AppearanceSettings) => Promise<void>;
}>({
  ...makeAppearance('uns', false), settings: defaultAppearance, save: async () => {},
});

export function AppearanceProvider({ children }: PropsWithChildren) {
  const system = useColorScheme();
  const [settings, setSettings] = useState(defaultAppearance);
  const edited = useRef(false);
  const queue = useRef(Promise.resolve());
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(key).then(raw => {
      if (active && !edited.current && raw) setSettings(decodeAppearance(JSON.parse(raw)));
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  const dark = settings.mode === 'dark' || (settings.mode === 'system' && system === 'dark');
  const theme = useMemo(() => makeAppearance(settings.accent, dark), [settings.accent, dark]);
  const value = useMemo(() => ({
    ...theme, settings, save: (next: AppearanceSettings) => {
      edited.current = true;
      setSettings(next);
      const write = queue.current.then(() => AsyncStorage.setItem(key, JSON.stringify(next)));
      queue.current = write.catch(() => undefined);
      return write;
    },
  }), [settings, theme]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useAppearance = () => useContext(Context);

export function themed<T>(factory: (appearance: Appearance) => T) {
  const cache = new WeakMap<Appearance['colors'], T>();
  return (appearance: Appearance): T => {
    const cached = cache.get(appearance.colors);
    if (cached !== undefined) return cached;
    const styles = factory(appearance);
    cache.set(appearance.colors, styles);
    return styles;
  };
}
