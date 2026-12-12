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
import { NoticeCard, NoticeTestLabel } from '../notices/NoticeCard';
import { BottomSheet, IconAction } from '../../shared/components/OverlayControls';
import { FilterOptions, FilterSheet, FilterToggle } from './FilterSheet';
import { OriginPicker } from '../navigation/OriginPicker';
import { useCampusNotices, useNoticeResource } from '../notices/CampusNotices';
import { campusCategoryVisual, campusPlaceVisual } from './campusCategories';
import { locationEntry, locationName } from './catalogEntry';
import { compatibleCategory, proximityCount } from './nearbyFilters';
import { useGps, useGpsWhileFocused } from '../navigation/GpsProvider';
import { GPS, toMeasurement, type GpsMeasurement } from '../navigation/gpsModel';
import { useCampus } from '../auth/session';

const radii = [50, 100, 200, 300] as const;
export type NearbyMapResults = {
  places: NearbyPlace[];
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
const noticeTypes = { evento: 'Eventos', mantenimiento: 'Mantenimiento', comunicado: 'Comunicados', importante: 'Importantes' } as const;

export function NearbyExplorer({ showNotices = false, active = true, initialReference, onNotice, initialMap = false, onMapResults, campusLocations, mapSelection, contextualReference = false }: {
  onMapResults?: (value: NearbyMapResults) => void; campusLocations?: Location[]; mapSelection?: { fid: number }; contextualReference?: boolean;
  showNotices?: boolean; active?: boolean; initialMap?: boolean; initialReference?: number; onNotice?: (id: string) => void;
}) {
  const theme = useAppearance();
  const local = localFor(theme);
  const styles = useCampusStyles();
  const [referenceId, setReference] = useState<number | undefined>(initialReference);
  const [referenceMenu, setReferenceMenu] = useState(false);
  const [referencePicker, setReferencePicker] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<number>();
  const [reveal, setReveal] = useState<{ position: Position }>();
  const [group, setGroup] = useState<Location[]>([]);
  const [radius, setRadius] = useState<typeof radii[number]>(100);
  const [category, setCategory] = useState<number>();
  const [service, setService] = useState<NearbyQuery['servicio']>();
  const [noticeType, setNoticeType] = useState<NearbyQuery['tipo_aviso']>();
  const [high, setHigh] = useState(false);
  const [map, setMap] = useState(initialMap);
  const [measurement, setMeasurement] = useState<GpsMeasurement>();
  const gps = useGps();
  const { favorites, toggleFavorite, activity, manualOrigin } = useCampus();
  const notices = useCampusNotices();
  const focused = useIsFocused();
  useGpsWhileFocused(active && !referenceId);
  const catalog = useCampusResource(active && !campusLocations ? 'campus' : undefined, places);
  const filters = useCampusResource(active ? 'campus' : undefined, categories);
  const locations = campusLocations ?? (catalog.status === 'success' ? catalog.data : emptyLocations);
  const routeOrigin = locations.find(item => item.fid === manualOrigin && item.geometria);
  useEffect(() => { if (initialReference) setReference(initialReference); }, [initialReference]);
  const reference = locations.find(item => item.fid === referenceId);
  const allowed = !!gps.fix && gps.status !== 'outside' && !!toMeasurement(gps.fix);
  const usable = measurement && Date.now() - Date.parse(measurement.medido) <= GPS.maxAge ? measurement : undefined;
  const acquiring = gps.status === 'acquiring' || gps.status === 'validating';
  useEffect(() => {
    if (!active || !focused || referenceId || !allowed || !gps.fix ||
      (usable && (!showNotices || Date.now()-Date.parse(usable.medido) < 25_000))) return;
    const data = toMeasurement(gps.fix);
    if (data) setMeasurement(data);
  }, [active, focused, allowed, gps.fix, usable, referenceId, showNotices]);

  const query: NearbyQuery | undefined = !active ? undefined : referenceId ? { referencia: referenceId, radio: radius, categoria: category } :
    usable && gps.status !== 'outside' ? { gps: usable, radio: radius, categoria: category } : undefined;
  const placesState = useCampusResource(query && !showNotices ? JSON.stringify({ ...query, servicio: service }) : undefined,
    loadPlaces, 0, true, focused);
  const noticesState = useNoticeResource(query && showNotices ? JSON.stringify({ ...query, tipo_aviso: noticeType,
    importancia_alta: high, incluir_pruebas: __DEV__ }) : undefined, loadNotices, focused);
  const state = showNotices ? noticesState : placesState;
  const items = query && placesState.status === 'success' && placesState.data.estado === 'ok' ? placesState.data.resultados : emptyPlaces;
  const center = reference?.geometria?.coordinates ?? (measurement ? [measurement.longitud, measurement.latitud] as const : undefined);
  const longitude = center?.[0];
  const latitude = center?.[1];
  const validCenter = !!query && placesState.status === 'success' && placesState.data.estado === 'ok';
  useEffect(() => {
    if (!active || !onMapResults) return;
    onMapResults({ places: items, selected, reveal, radius: validCenter && longitude !== undefined && latitude !== undefined
      ? { center: [longitude, latitude], meters: radius } : undefined });
  }, [active, onMapResults, items, selected, reveal, validCenter, longitude, latitude, radius]);
  useEffect(() => {
    if (!mapSelection) return;
    setSelected(mapSelection.fid); setExpanded(true);
  }, [mapSelection]);
  const refresh = () => {
    if (referenceId) { state.retry(); return; }
    setMeasurement(undefined);
    gps.request();
  };
  const freshenFilters = () => {
    if (!referenceId && allowed && gps.fix && measurement && Date.now() - Date.parse(measurement.medido) > 35_000) {
      const next = toMeasurement(gps.fix);
      if (next) setMeasurement(next);
    }
  };
  const categoryChoices = filters.status === 'success' ? filters.data : [];
  const searchFilters = { category, service, noticeType, high };
  const summary = [categoryChoices.find(item => item.id === category)?.nombre,
    service && services[service], noticeType && noticeTypes[noticeType], high ? 'Importancia alta' : undefined].filter((label): label is string => !!label);
  function setOrigin(id?: number) {
    setReference(id); setReferenceMenu(false); setReferencePicker(false); setSelected(undefined); setReveal(undefined);
    if (!id) { setMeasurement(undefined); gps.request(); }
  }
  function select(place: Location) {
    setSelected(place.fid);
    if (place.geometria) setReveal({ position: place.geometria.coordinates });
  }
  if (!active) return null;
  return <>
    <BottomSheet visible={referenceMenu} title="Buscar cerca de" onClose={() => setReferenceMenu(false)}>
      <Row title="Mi ubicación actual" detail="Utilizar el GPS del dispositivo" icon="locate-outline" tone="navy" onPress={() => setOrigin()} />
      <Row title="Origen de mi ruta" detail={routeOrigin ? locationName(routeOrigin) : 'Elige primero un origen manual de ruta'}
        icon="navigate-outline" tone="navy" onPress={routeOrigin ? () => setOrigin(routeOrigin.fid) : undefined} />
      <Row title="Elegir lugar del campus" detail="Buscar desde una referencia manual" icon="location-outline" tone="green"
        onPress={() => { setReferenceMenu(false); setReferencePicker(true); }} />
    </BottomSheet>
    <OriginPicker inline={!!onMapResults || contextualReference} locations={locations.filter(item => !!item.geometria)} origin={reference} mode="catalog"
      open={referencePicker} onOpenChange={setReferencePicker} onSelect={setOrigin} sheetTitle="Elegir lugar del campus" />
    <View style={styles.wrap}>
      <View style={styles.fill}><Row compact title={referenceId ? reference ? locationName(reference) : 'Referencia del campus' : 'Mi ubicación actual'}
      detail={referenceId ? 'Referencia manual' : allowed ? 'GPS disponible' : acquiring ? 'Ubicando el dispositivo…' : gps.message} icon={referenceId ? 'location-outline' : 'locate-outline'} tone="navy"
      onPress={() => setReferenceMenu(true)} /></View>
      <IconAction label={gps.status === 'blocked' && !referenceId ? 'Abrir Ajustes' : referenceId ? 'Actualizar resultados' : 'Actualizar ubicación'} icon="refresh-outline" onPress={refresh} />
      <FilterSheet iconOnly value={searchFilters} defaults={{ category: undefined, service: undefined, noticeType: undefined, high: false }}
        summary={summary} showSummary={false} onApply={value => {
          freshenFilters(); setCategory(value.category); setService(value.service); setNoticeType(value.noticeType);
          setHigh(value.high); setSelected(undefined); setReveal(undefined);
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
          <Section>{showNotices ? 'Tipo de aviso' : 'Servicio'}</Section>
          {showNotices ? <>
            <FilterOptions options={[undefined, ...Object.keys(noticeTypes) as (keyof typeof noticeTypes)[]]}
              value={draft.noticeType} label={key => key ? noticeTypes[key] : 'Todos'} appearance={() => ({ icon: 'notifications-outline' })}
              onChange={noticeType => set({ ...draft, noticeType })} />
            <FilterToggle label="Importancia alta" value={draft.high} onChange={high => set({ ...draft, high })} />
          </> : <FilterOptions options={[undefined, ...Object.keys(services) as (keyof typeof services)[]]}
            value={draft.service} label={key => key ? services[key] : 'Todos'} appearance={() => ({ icon: 'information-circle-outline' })}
            onChange={service => {
              const expected = compatibleCategory(categoryChoices, service);
              set({ ...draft, service, category: draft.category && expected ? expected : draft.category });
            }} />}
          {!showNotices && <Text style={styles.meta}>Al elegir un servicio se ajusta la categoría si son incompatibles.</Text>}
        </>}
      </FilterSheet>
    </View>
    <RadiusSelector options={radii} value={radius} onChange={value => { freshenFilters(); setRadius(value); setSelected(undefined); setReveal(undefined); }} />
    {!!summary.length && <View style={styles.wrap}>
      {category != null && <Chip icon="close-outline" label={categoryChoices.find(item => item.id === category)?.nombre ?? 'Categoría'}
        onPress={() => { freshenFilters(); setCategory(undefined); }} />}
      {service && <Chip icon="close-outline" label={services[service]} onPress={() => { freshenFilters(); setService(undefined); }} />}
      {noticeType && <Chip icon="close-outline" label={noticeTypes[noticeType]} onPress={() => { freshenFilters(); setNoticeType(undefined); }} />}
      {high && <Chip icon="close-outline" label="Importancia alta" onPress={() => { freshenFilters(); setHigh(false); }} />}
    </View>}
    {!query && <View style={local.count}>
      <Text style={[styles.meta, styles.fill]} accessibilityLiveRegion="polite">
        {acquiring ? 'Esperando una medición GPS reciente.' : 'Puedes buscar desde un lugar del Campus I.'}
      </Text>
      <Chip label="Elegir lugar" icon="location-outline" onPress={() => setReferencePicker(true)} />
    </View>}
    {!referenceId && !allowed && !!query && <Text style={styles.meta} accessibilityLiveRegion="polite">
      Resultados de la última ubicación consultada. Actualiza la ubicación para buscar desde tu posición actual.
    </Text>}
    {showNotices ? <RequestFeedback resource={noticesState} label="Consultando avisos cercanos…" /> :
      <RequestFeedback resource={placesState} label="Consultando lugares próximos…" />}
    {state.status === 'success' && state.data.estado !== 'ok' &&
      <Empty title="Ubicación no disponible" detail={state.data.mensaje ?? 'Elige una referencia del campus.'}>
        <Chip label="Elegir lugar" onPress={() => setReferencePicker(true)} />
      </Empty>}
    {state.status === 'success' && state.data.estado === 'ok' && <>
      <View style={local.count}>
        <Section>{proximityCount(state.data.resultados.length, showNotices)}</Section>
        {onMapResults && <Chip label={expanded ? "Ocultar lista" : "Ver lista"} onPress={() => setExpanded(value => !value)} />}
        {!showNotices && !onMapResults && !!center && <View style={styles.wrap}>
          <Chip label="Lista" selected={!map} onPress={() => setMap(false)} />
          <Chip label="Mapa" selected={map} onPress={() => { setMap(true); setReveal(undefined); }} />
        </View>}
      </View>
      {!state.data.resultados.length && <Empty title="Sin resultados en este radio" detail="Cambia los filtros o amplía el radio.">
        <View style={styles.wrap}>
          {radius < 300 && <Chip label="Ampliar radio" onPress={() => { freshenFilters(); setRadius(radii[radii.indexOf(radius) + 1]); }} />}
          {!!summary.length && <Chip label="Limpiar filtros" onPress={() => {
            freshenFilters(); setCategory(undefined); setService(undefined); setNoticeType(undefined); setHigh(false);
          }} />}
        </View>
      </Empty>}
    </>}
    {!showNotices && !onMapResults && placesState.status === 'success' && placesState.data.estado === 'ok' && center && map && <>
      <View style={local.map}><GeographicMap locations={items} notices={notices.locations}
        searchRadius={{ center: [center[0], center[1]], meters: radius }} selected={selected} reveal={reveal}
        device={!referenceId && allowed ? gps.fix : undefined} origin={reference}
        onSelect={place => setSelected(place.fid)} onGroup={setGroup} /></View>
      <BottomSheet visible={group.length > 0} title="Resultados agrupados" onClose={() => setGroup([])}>
        {group.map(place => <Row key={place.fid} title={locationName(place)} icon="location-outline"
          onPress={() => { select(place); setGroup([]); }} />)}
      </BottomSheet>
    </>}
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
    {showNotices && noticesState.status === 'success' && <>
      {!!noticesState.data.resultados.length && noticesState.data.resultados.every(item => item.prueba) && <NoticeTestLabel plural />}
      {noticesState.data.resultados.map(item => <NoticeCard key={item.id} notice={item}
        distance={Math.round(item.distancia_m)} onPress={() => onNotice?.(item.id)} />)}
    </>}
  </>;
}

const localFor = themed(({ colors }) => StyleSheet.create({
  actions: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  count: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  map: { height: 280, borderRadius: 15, overflow: 'hidden' },
  selected: { borderColor: colors.navy, borderWidth: 2 },
  card: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 12, gap: 10 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingBottom: 10, borderBottomWidth: 1, borderColor: colors.border },
  distance: { color: colors.navy, fontWeight: '800', textAlign: 'right' },
}));
