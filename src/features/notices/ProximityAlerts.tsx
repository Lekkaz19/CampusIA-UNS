import { themed, useAppearance } from '../../shared/theme/AppearanceProvider';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, usePathname } from 'expo-router';
import { createContext, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { proximityApi, type NearbyNotice } from '../catalog/proximityService';
import { Button, Chip, Row, useCampusStyles } from '../../shared/components/CampusUI';

import { useGps } from '../navigation/GpsProvider';
import { toMeasurement } from '../navigation/gpsModel';
import { canPresent, observePresence, proximityLimits, type Presence } from './proximityModel';
import { useCampus } from '../auth/session';

type Preferences = { enabled: boolean; high: boolean; event: boolean; maintenance: boolean; statement: boolean; radio: 50 | 100 | 200 };
const defaults: Preferences = { enabled: false, high: true, event: true, maintenance: true, statement: true, radio: 50 };
type Saved = { prefs: Preferences; seen: Record<string, number> };
const PreferenceContext = createContext({ prefs: defaults, loaded: false, save: (_: Preferences) => {} });
const BannerContext = createContext<{ item?: NearbyNotice; close: () => void }>({ close: () => {} });
const revision = (item: NearbyNotice) => item.revision;
const noticeNames = { evento: 'Evento', mantenimiento: 'Mantenimiento', comunicado: 'Comunicado', importante: 'Importante' };

export function ProximityAlerts({ children }: PropsWithChildren) {
  const theme = useAppearance();
  const local = localFor(theme);
  const { account, authPhase } = useCampus();
  const pathname = usePathname();
  const previewing = pathname.startsWith('/route/');
  const owner = authPhase === 'guest' ? 'guest' : account?.id;
  const gps = useGps();
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<{ owner: string; saved: Saved }>();
  const [banner, setBanner] = useState<{ owner: string; item: NearbyNotice }>();
  const saved = data?.owner === owner ? data?.saved : undefined;
  const [foreground, setForeground] = useState(AppState.currentState === null || AppState.currentState === 'active');
  const runtime = useRef<{ owner?: string; last?: number; lastReading?: string; shown?: number;
    presence: Map<string, Presence>; request?: AbortController }>({ presence: new Map() });
  const storage = owner ? 'campusia:proximidad:v1:' + owner : undefined;
  const enabled = !!saved?.prefs.enabled;
  const config = saved?.prefs;
  const saveStore = (value: Saved) => {
    if (!storage || !owner) return;
    setData({ owner, saved: value });
    void AsyncStorage.setItem(storage, JSON.stringify(value)).catch(() => undefined);
  };

  useEffect(() => {
    const watcher = AppState.addEventListener('change', value => setForeground(value === 'active'));
    return () => watcher.remove();
  }, []);
  useEffect(() => {
    if (!storage || !owner) return;
    let alive = true;
    void AsyncStorage.getItem(storage).then(value => {
      const entry = value ? JSON.parse(value) as Saved : undefined;
      if (alive) setData({ owner, saved: { prefs: { ...defaults, ...entry?.prefs }, seen: entry?.seen ?? {} } });
    }).catch(() => { if (alive) setData({ owner, saved: { prefs: defaults, seen: {} } }); });
    return () => { alive = false; };
  }, [owner, storage]);

  const watch = gps.watch;
  useEffect(() => enabled && foreground ? watch() : undefined, [enabled, foreground, watch]);
  useEffect(() => {
    const state: typeof runtime.current = { owner, presence: new Map() };
    runtime.current = state;
    setBanner(undefined);
    return () => state.request?.abort();
  }, [owner, foreground, config, previewing]);
  useEffect(() => {
    const state = runtime.current;
    if (!owner || !enabled || !saved || !foreground || previewing || state.owner !== owner) return;
    const sample = gps.fix && toMeasurement(gps.fix);
    if (!sample || !['ready', 'tracking', 'ambiguous', 'disconnected'].includes(gps.status)) {
      state.presence.clear();
      setBanner(undefined);
      return;
    }
    const now = Date.now();
    if (state.request || state.lastReading === sample.medido || now - (state.last ?? 0) < proximityLimits.interval) return;
    state.last = now;
    state.lastReading = sample.medido;
    const request = new AbortController();
    state.request = request;
    const { prefs, seen } = saved;
    const radius = prefs.radio;
    const queryRadius = radius === 50 ? 70 : radius === 100 ? 200 : 300;
    void proximityApi.nearbyNotices({ gps: sample, radio: queryRadius }, request.signal).then(reply => {
      if (request.signal.aborted || runtime.current !== state) return;
      const candidates = new Map<string, Presence>();
      const next = reply.resultados.filter(item => {
        const key = item.id;
        const high = item.importancia >= 2 || item.categoria === 'importante';
        const relevant = high ? prefs.high : item.categoria === 'evento' ? prefs.event :
          item.categoria === 'mantenimiento' ? prefs.maintenance : prefs.statement;
        if (!relevant) return false;
        const result = observePresence(state.presence.get(key), item.distancia_m, sample.precision_m, now, radius);
        if (result) candidates.set(key, result);
        return item.distancia_m + sample.precision_m <= radius &&
          canPresent(result, revision(item), seen[item.id + ':' + revision(item)], now);
      }).sort((a, b) => (Number(b.categoria === 'importante' || b.importancia === 2) -
          Number(a.categoria === 'importante' || a.importancia === 2)) || a.distancia_m - b.distancia_m);
      state.presence = candidates;
      setBanner(current => current && candidates.has(current.item.id) &&
        reply.resultados.some(item => item.id === current.item.id && revision(item) === revision(current.item)) ? current : undefined);
      if (!next.length || now-(state.shown ?? 0) < proximityLimits.cooldown) return;
      const item = next[0];
      const currentPresence = state.presence.get(item.id);
      if (currentPresence) state.presence.set(item.id, { ...currentPresence, announced: revision(item) });
      state.shown = now;
      const recent = Object.fromEntries(Object.entries(seen).filter(([, date]) => now-date < proximityLimits.repeat));
      saveStore({ prefs, seen: { ...recent, [item.id + ':' + revision(item)]: now } });
      setBanner({ owner, item });
    }).catch(() => {
      if (!request.signal.aborted && runtime.current === state) { state.presence.clear(); setBanner(undefined); }
    })
      .finally(() => { if (state.request === request) state.request = undefined; });
  }, [owner, enabled, foreground, gps.fix, gps.status, saved, previewing]);
  const item = enabled && foreground && !previewing && owner === banner?.owner ? banner?.item : undefined;
  useEffect(() => {
    if (!item?.vence) return;
    const interval = setTimeout(() => setBanner(undefined), Math.max(0, Math.min(2_147_483_647, Date.parse(item.vence)-Date.now())));
    return () => clearTimeout(interval);
  }, [item]);
  return <PreferenceContext.Provider value={{ prefs: saved?.prefs ?? defaults, loaded: !!saved,
    save: prefs => { if (saved) saveStore({ prefs, seen: saved.seen }); } }}>
    <BannerContext.Provider value={{ item, close: () => setBanner(undefined) }}>
      {children}
      {item && pathname !== '/navigation' && <View pointerEvents="box-none" style={[local.overlay, { top: insets.top + 58 }]}>
        <ProximityBanner />
      </View>}
    </BannerContext.Provider>
  </PreferenceContext.Provider>;
}

export function ProximityBanner({ onOpen }: { onOpen?: (id: string) => void } = {}) {
  const { item, close } = useContext(BannerContext);
  if (!item) return null;
  return <ProximityNoticeCard item={item} close={close}
    open={() => {
      close();
      if (onOpen) onOpen(item.id);
      else router.push({ pathname: '/(tabs)/notices', params: { modo: 'cercanos', aviso: item.id } });
    }}
    locate={onOpen ? undefined : () => { close(); router.navigate({ pathname: '/(tabs)/map', params: { ubicacion: String(item.fid) } }); }} />;
}

function ProximityNoticeCard({ item, close, open, locate }: {
  item: Pick<NearbyNotice, 'titulo' | 'lugar_nombre' | 'categoria' | 'importancia'> & { distancia_m?: number };
  close: () => void; open?: () => void; locate?: () => void;
}) {
  const theme = useAppearance();
  const local = localFor(theme);
  const styles = useCampusStyles();
  const detail = ['Aviso cerca de ti', noticeNames[item.categoria],
    item.importancia === 2 ? 'Prioridad alta' : undefined, item.lugar_nombre,
    item.distancia_m === undefined ? undefined : Math.round(item.distancia_m) + ' m aprox.'].filter(Boolean).join(' · ');
  return <View style={local.banner}>
      <Row title={item.titulo} icon="notifications-outline" tone={item.importancia === 2 || item.categoria === 'importante' ? 'red' : 'amber'}
        detail={detail} />
      <View style={styles.wrap}>
        {open && <Button label="Consultar aviso" compact onPress={open} />}
        {locate && <Chip label="Ver ubicación" onPress={locate} />}
        <Chip label="Cerrar" onPress={close} />
      </View>
    </View>;
}

export const useProximityPreferences = () => useContext(PreferenceContext);

const localFor = themed(({ colors }) => StyleSheet.create({
  overlay: { position: 'absolute', left: 12, right: 12, zIndex: 10, elevation: 5 },
  banner: { padding: 8, backgroundColor: colors.white, borderColor: colors.border, borderWidth: 1, borderRadius: 14, gap: 6 },
}));
