import { themed, useAppearance } from '../../shared/theme/AppearanceProvider';
import { router, useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { campusApi, type Location, type NearbyPlace, type NearbyQuery, type Position } from '../../shared/services/campus';
import { useCampusResource } from '../../shared/hooks/useCampusResource';
import { Button, Chip, Empty, RadiusSelector, Row, Section, useCampusStyles, Tile } from '../../shared/components/CampusUI';

import { ActivityFeedback } from '../profile/ActivityFeedback';
import { RequestFeedback } from './CatalogUI';
import { GeographicMap } from '../map/GeographicMap';
import { NoticeCategoryFilter } from '../notices/NoticeCategoryFilter';
import { NoticeCard, NoticeTestLabel } from '../notices/NoticeCard';
import { BottomSheet, IconAction } from '../../shared/components/OverlayControls';
import { FilterOptions, FilterSheet } from './FilterSheet';
import { useCampusNotices, useNoticeResource } from '../notices/CampusNotices';
import { campusCategoryVisual, campusPlaceVisual } from './campusCategories';
import { locationEntry, locationName } from './catalogEntry';
import { isCurrentNearbyNotice, nearbyQuery, nextNearbyMeasurement } from './nearbyPosition';
import { compatibleCategory, proximityCount } from './nearbyFilters';
import { useGps, useGpsWhileFocused } from '../navigation/GpsProvider';
import { toMeasurement, type GpsMeasurement } from '../navigation/gpsModel';
import { useCampus } from '../auth/session';

const radii = [50, 100, 200, 300] as const;
export type NearbyMapResults = {
  referenceId?: number;
  places: NearbyPlace[];
  gps?: Position;
  radius?: { center: Position; meters: number };
  selected?: number;
  reveal?: { position: Position };
};
const emptyLocations: Location[] = [];
const emptyPlaces: NearbyPlace[] = [];
const places = (_: string, signal: AbortSignal) => campusApi.locations(signal);
const categories = (_: string, signal: AbortSignal) => campusApi.categories(signal);
const loadPlaces = (key: string, signal: AbortSignal) => campusApi.nearbyPlaces(JSON.parse(key), signal);
const loadNotices = (key: string, signal: AbortSignal) => campusApi.nearbyNotices(JSON.parse(key), signal);
const services = { sanitarios: 'Servicios higiénicos', bibliotecas: 'Bibliotecas',
  laboratorios: 'Laboratorios', comedor: 'Comedor' } as const;

export function NearbyExplorer({ showNotices = false, active = true, initialReference, onNotice, initialMap = false, onMapResults, campusLocations, mapSelection, onConfigure, onShowAll }: {
  onMapResults?: (value: NearbyMapResults) => void; campusLocations?: Location[]; mapSelection?: { fid: number }; onConfigure?: () => void; onShowAll?: () => void;
  showNotices?: boolean; active?: boolean; initialMap?: boolean; initialReference?: number; onNotice?: (id: string) => void;
}) {
  const theme = useAppearance();
  const local = localFor(theme);
  const styles = useCampusStyles();
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<number>();
  const [reveal, setReveal] = useState<{ position: Position }>();
  const [group, setGroup] = useState<Location[]>([]);
  const [radius, setRadius] = useState<typeof radii[number]>(100);
  const [category, setCategory] = useState<number>();
  const [service, setService] = useState<NearbyQuery['servicio']>();
  const [noticeType, setNoticeType] = useState<NearbyQuery['tipo_aviso']>();
  const [map, setMap] = useState(initialMap);
  const [measurement, setMeasurement] = useState<GpsMeasurement>();
  const gps = useGps();
  const { favorites, toggleFavorite, activity, manualOrigin } = useCampus();
  const referenceId = manualOrigin ?? initialReference;
  const notices = useCampusNotices();
  const focused = useIsFocused();
  useGpsWhileFocused(active && !referenceId && !onMapResults);
  const catalog = useCampusResource(active && !campusLocations ? 'campus' : undefined, places);
  const filters = useCampusResource(active ? 'campus' : undefined, categories);
  const locations = campusLocations ?? (catalog.status === 'success' ? catalog.data : emptyLocations);
  const reference = locations.find(item => item.fid === referenceId);
  const unavailable = ['outside', 'unknown', 'denied', 'blocked', 'disabled', 'stale', 'locationError'].includes(gps.status);
  const allowed = !unavailable && !!gps.fix && !!toMeasurement(gps.fix);
  const acquiring = gps.status === 'acquiring' || gps.status === 'validating';
  useEffect(() => {
    if (!active || !focused || referenceId) return;
    if (unavailable) { setMeasurement(undefined); return; }
    if (!allowed || !gps.fix) return;
    const fix = gps.fix;
    setMeasurement(previous => nextNearbyMeasurement(previous, fix));
  }, [active, focused, allowed, unavailable, gps.fix, referenceId]);

  useEffect(() => {
    setSelected(undefined); setReveal(undefined); setGroup([]);
    if (referenceId) setMeasurement(undefined);
  }, [referenceId]);

  const query = active ? nearbyQuery(referenceId, radius, category, unavailable ? undefined : measurement) : undefined;
  const placesState = useCampusResource(query && !showNotices ? JSON.stringify({ ...query, servicio: service }) : undefined,
    loadPlaces, 0, true, focused);
  const noticesState = useNoticeResource(query && showNotices ? JSON.stringify({ ...query, tipo_aviso: noticeType,
    incluir_pruebas: __DEV__ }) : undefined, loadNotices, focused);
  const state = showNotices ? noticesState : placesState;
  const retryable = state.status === 'error' && (state.error.kind === 'network' || state.error.kind === 'timeout' ||
    state.error.status === 408 || state.error.status === 429 || (state.error.status ?? 0) >= 500);
  const now = Date.now();
  const currentNotices = noticesState.status === 'success' && noticesState.data.estado === 'ok'
    ? noticesState.data.resultados.filter(notice => isCurrentNearbyNotice(notice, now)) : [];
  const items = query && placesState.status === 'success' && placesState.data.estado === 'ok' ? placesState.data.resultados : emptyPlaces;
  const count = showNotices ? currentNotices.length : items.length;
  const center: Position | undefined = referenceId ? reference?.geometria?.coordinates :
    query?.gps ? [query.gps.longitud, query.gps.latitud] : undefined;
  const longitude = center?.[0];
  const latitude = center?.[1];
  const validGps = !referenceId && !!query && !(placesState.status === 'success' && placesState.data.estado !== 'ok');
  const showRadius = !!reference?.geometria || validGps;
  useEffect(() => {
    if (!active || !focused || !onMapResults) return;
    const point: Position | undefined = longitude === undefined || latitude === undefined ? undefined : [longitude, latitude];
    onMapResults({ referenceId, places: items, selected, reveal, gps: validGps ? point : undefined,
      radius: showRadius && point ? { center: point, meters: radius } : undefined });
  }, [active, focused, onMapResults, referenceId, items, selected, reveal, validGps, showRadius, longitude, latitude, radius]);
  useEffect(() => {
    if (!mapSelection) return;
    setSelected(mapSelection.fid); setExpanded(true);
  }, [mapSelection]);
  const categoryChoices = filters.status === 'success' ? filters.data : [];
  const searchFilters = { category, service };
  const summary = [categoryChoices.find(item => item.id === category)?.nombre,
    service && services[service]].filter((label): label is string => !!label);
  const configure = onConfigure ?? (() => router.navigate({ pathname: '/(tabs)/map',
    params: { configurarOrigen: showNotices ? 'avisos' : 'buscar' } }));
  function select(place: Location) {
    setSelected(place.fid);
    if (place.geometria) setReveal({ position: place.geometria.coordinates });
  }
  const activeCategory = categoryChoices.find(item => item.id === category)?.nombre;
  const placeFilter = <FilterSheet iconOnly={!onMapResults} wrapLabel={!!onMapResults}
        triggerLabel={onMapResults ? activeCategory ?? (service ? services[service] : 'Filtros') : undefined}
        triggerIcon={onMapResults ? campusCategoryVisual(activeCategory).icon : undefined} value={searchFilters} defaults={{ category: undefined, service: undefined }}
        summary={summary} showSummary={false} onApply={value => {
          setCategory(value.category); setService(value.service); setSelected(undefined); setReveal(undefined);
        }}>
        {(draft, set) => <>
          <Section>Categoría del lugar</Section>
          <RequestFeedback resource={filters} label="Cargando categorías…" />
          <FilterOptions options={[undefined, ...categoryChoices.map(item => item.id)]} value={draft.category}
            label={id => categoryChoices.find(item => item.id === id)?.nombre ?? 'Todas'}
            appearance={id => campusCategoryVisual(categoryChoices.find(item => item.id === id)?.nombre)}
            onChange={category => {
              const expected = compatibleCategory(categoryChoices, draft.service);
              set({ ...draft, category, service: category && expected && expected !== category ? undefined : draft.service });
            }} />
          <Section>Servicio</Section>
          <FilterOptions options={[undefined, ...Object.keys(services) as (keyof typeof services)[]]}
            value={draft.service} label={key => key ? services[key] : 'Todos'} appearance={() => ({ icon: 'information-circle-outline' })}
            onChange={service => {
              const expected = compatibleCategory(categoryChoices, service);
              set({ ...draft, service, category: draft.category && expected ? expected : draft.category });
            }} />
        </>}
      </FilterSheet>;
  if (!active) return null;
  return <>
    <View style={local.count}>
      <View style={styles.fill}>
        <Text style={styles.rowTitle}>{referenceId
          ? (showNotices ? 'Avisos cerca de ' : 'Desde ') + (reference ? locationName(reference) : 'referencia del campus')
          : 'Mi ubicación GPS'}</Text>
        <Text style={styles.meta} accessibilityLiveRegion="polite">{referenceId ? 'Referencia manual' :
          allowed ? 'GPS disponible' : acquiring ? 'Obteniendo ubicación…' : gps.message}</Text>
      </View>
      {!showNotices && !onMapResults && placeFilter}
    </View>
    <RadiusSelector options={radii} value={radius} onChange={value => { setRadius(value); setSelected(undefined); setReveal(undefined); }} />
    {onMapResults && <View style={local.count}>
      <View style={styles.fill}>{state.status === 'success' && state.data.estado === 'ok' &&
        <Section>{proximityCount(count, false)}</Section>}</View>
      <View style={local.mapFilter}>{placeFilter}</View>
    </View>}
    {!onMapResults && !!summary.length && <View style={styles.wrap}>
      {category != null && <Chip icon="close-outline" label={categoryChoices.find(item => item.id === category)?.nombre ?? 'Categoría'}
        onPress={() => { setCategory(undefined); }} />}
      {service && <Chip icon="close-outline" label={services[service]} onPress={() => { setService(undefined); }} />}
    </View>}
    {showNotices && <View style={local.count}>
      <View style={styles.fill}>{state.status === 'success' && state.data.estado === 'ok' &&
        <Section>{proximityCount(count, true)}</Section>}</View>
      <NoticeCategoryFilter value={noticeType} onChange={value => { setNoticeType(value); }} />
    </View>}
    {!query && <View style={styles.wrap}>
      {!acquiring && <Chip label="Configurar ubicación en Mapa" icon="location-outline" onPress={configure} />}
      {onShowAll && <Chip label="Ver todos los avisos" onPress={onShowAll} />}
    </View>}
    {!referenceId && !allowed && !!query && <Text style={styles.meta} accessibilityLiveRegion="polite">
      Resultados de la última medición válida. Se actualizarán cuando el GPS recupere precisión.
    </Text>}
    {showNotices ? <RequestFeedback resource={noticesState} retryable={retryable} label="Consultando avisos cercanos…" /> :
      <RequestFeedback resource={placesState} retryable={retryable} label="Consultando lugares próximos…" />}
    {state.status === 'success' && state.data.estado !== 'ok' &&
      <Empty title="Ubicación no disponible" detail={state.data.mensaje ?? 'Elige una referencia del campus.'}>
        <Chip label="Configurar ubicación en Mapa" onPress={configure} />
      </Empty>}
    {state.status === 'success' && state.data.estado === 'ok' && <>
      {!showNotices && !onMapResults && <View style={local.count}>
        <Section>{proximityCount(count, false)}</Section>
        {!showNotices && !onMapResults && !!center && <View style={styles.wrap}>
          <Chip label="Lista" selected={!map} onPress={() => setMap(false)} />
          <Chip label="Mapa" selected={map} onPress={() => { setMap(true); setReveal(undefined); }} />
        </View>}
      </View>}
      {!count && <View style={local.empty}>
        <Text style={styles.rowTitle}>{showNotices ? 'Sin avisos cercanos' : 'Sin lugares en este radio'}</Text>
        <View style={styles.wrap}>
          {radius < 300 && <Chip label="Ampliar radio" onPress={() => { setRadius(radii[radii.indexOf(radius) + 1]); }} />}
          {!onMapResults && !!summary.length && <Chip label="Limpiar filtros" onPress={() => {
            setCategory(undefined); setService(undefined);
          }} />}
          {onShowAll && <Chip label="Ver todos los avisos" onPress={onShowAll} />}
        </View>
      </View>}
    </>}
    {!showNotices && !onMapResults && placesState.status === 'success' && placesState.data.estado === 'ok' && center && map && <>
      <View style={local.map}><GeographicMap locations={items} notices={notices.locations}
        searchRadius={{ center: [center[0], center[1]], meters: radius }} selected={selected} reveal={reveal}
        proximityGps={validGps ? center : undefined} origin={reference}
        onSelect={place => setSelected(place.fid)} onGroup={setGroup} /></View>
      <BottomSheet visible={group.length > 0} title="Resultados agrupados" onClose={() => setGroup([])}>
        {group.map(place => <Row key={place.fid} title={locationName(place)} icon="location-outline"
          onPress={() => { select(place); setGroup([]); }} />)}
      </BottomSheet>
    </>}
    {onMapResults && state.status === 'success' && state.data.estado === 'ok' && count > 0 &&
      <Button compact icon="list-outline" label={expanded ? 'Ocultar lista' : 'Ver lista'}
        onPress={() => setExpanded(value => !value)} />}
    <ActivityFeedback />
    {!showNotices && (!onMapResults || expanded) && ((map || onMapResults) && selected ? [...items].sort((a,b) => Number(b.fid === selected)-Number(a.fid === selected)) : items).map(item => {
      const entry = locationEntry(item);
      const saved = favorites.includes(entry.key);
      const id = 'u-' + item.fid;
      const visual = campusPlaceVisual(locationName(item), item.categoria ?? '', !!item.edificios_ids.length);
      const saving = activity.pendingFavorites.includes(entry.key);
      return <View key={id} style={[local.card, selected === item.fid && local.selected]}>
        <Pressable style={local.heading} accessibilityRole="button" accessibilityLabel={'Localizar ' + locationName(item) + ' en el mapa'}
          onPress={() => { if (!onMapResults) setMap(true); select(item); }}>
          <Tile icon={visual.icon} tone={visual.tone} />
          <View style={styles.fill}>
            <Text style={styles.rowTitle}>{locationName(item)}</Text>
            <Text style={styles.meta}>{[item.categoria, item.avisos_vigentes ? item.avisos_vigentes + ' avisos vigentes' : undefined].filter(Boolean).join(' · ')}</Text>
          </View>
          <View><Text style={local.distance}>{Math.round(item.distancia_m)} m</Text><Text style={styles.meta}>En línea recta</Text></View>
        </Pressable>
        <View style={local.actions}>
          <IconAction label={saving ? 'Guardando favorito' : saved ? 'Quitar favorito' : 'Guardar favorito'}
            icon={saved ? 'star' : 'star-outline'} selected={saved} busy={saving} disabled={saving || !activity.loaded}
            onPress={() => toggleFavorite(entry.key)} />
          <View style={styles.fill}><Button label="Ver ficha" secondary compact onPress={() =>
            router.push({ pathname: '/place/[id]', params: { id } })} /></View>
          {item.ruta_disponible && <View style={styles.fill}><Button compact label="Cómo llegar" onPress={() =>
            router.push({ pathname: '/route/[id]', params: { id,
              ...(reference?.ruta_disponible ? { origen: String(reference.fid) } : { automatico: '1' }) } })} /></View>}
        </View>
      </View>;
    })}
    {showNotices && noticesState.status === 'success' && noticesState.data.estado === 'ok' && <>
      {!!currentNotices.length && currentNotices.every(item => item.prueba) && <NoticeTestLabel plural />}
      {currentNotices.map(item => <NoticeCard key={item.id} notice={item}
        distance={Math.round(item.distancia_m)} onPress={() => onNotice?.(item.id)} />)}
    </>}
  </>;
}

const localFor = themed(({ colors }) => StyleSheet.create({
  mapFilter: { flexShrink: 1, maxWidth: '65%' },
  empty: { gap: 5 },
  actions: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  count: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  map: { height: 280, borderRadius: 15, overflow: 'hidden' },
  selected: { borderColor: colors.navy, borderWidth: 2 },
  card: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 12, gap: 10 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingBottom: 10, borderBottomWidth: 1, borderColor: colors.border },
  distance: { color: colors.navy, fontWeight: '800', textAlign: 'right' },
}));
