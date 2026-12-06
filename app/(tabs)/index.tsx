import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, Keyboard, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { campusApi } from '../../src/shared/services/campus';
import type { Location, Position, SearchResult } from '../../src/shared/services/campus';
import { useCampusResource } from '../../src/shared/hooks/useCampusResource';
import { useCampusSearch } from '../../src/features/catalog/useCampusSearch';
import { distinctCatalogResults, linkedSearchLocations } from '../../src/features/map/mapSearch';
import { useScreenTiming } from '../../src/shared/hooks/useScreenTiming';
import { CatalogCard, RequestFeedback } from '../../src/features/catalog/CatalogUI';
import { Button, Chip, colors, Empty, styles as ui, Tile } from '../../src/shared/components/CampusUI';
import { placeHref } from '../../src/shared/components/CampusCards';
import { FilterOptions, FilterSheet, FilterToggle } from '../../src/features/catalog/FilterSheet';
import { LocationNotices } from '../../src/features/notices/NoticeDetails';
import { useCampusNotices } from '../../src/features/notices/CampusNotices';
import { GeographicMap } from '../../src/features/map/GeographicMap';
import { BottomSheet, SearchBar } from '../../src/features/navigation/NavigationUI';
import { OriginPicker } from '../../src/features/navigation/OriginPicker';
import { campusCategoryVisual, campusPlaceVisual } from '../../src/features/catalog/campusCategories';
import { locationEntry, locationName, searchEntry } from '../../src/features/catalog/catalogEntry';
import { useGps, useGpsWhileFocused } from '../../src/features/navigation/GpsProvider';
import { quality } from '../../src/features/navigation/gpsModel';
import { useNavigationSession } from '../../src/features/navigation/NavigationProvider';
import { useCampus } from '../../src/features/auth/session';
import { filterMapLocations } from '../../src/features/map/markerClusters';

const loadLocations = (_key: string, signal: AbortSignal) => campusApi.locations(signal);
const loadCategories = (_key: string, signal: AbortSignal) => campusApi.categories(signal);
const EMPTY_LOCATIONS: Location[] = [];

export default function MapScreen() {
  const { manualOrigin, chooseOrigin, useAutomaticOrigin, account, rememberQuery } = useCampus();
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [matched, setMatched] = useState<SearchResult>();
  const [alternate, setAlternate] = useState<SearchResult>();
  const search = useCampusSearch(query, undefined, 18, searchOpen);
  useFocusEffect(useCallback(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!searchOpen) return false;
      Keyboard.dismiss(); setSearchOpen(false); return true;
    });
    return () => back.remove();
  }, [searchOpen]));
  const gps = useGps();
  const navigation = useNavigationSession();
  useGpsWhileFocused();
  const [centerWhenReady, setCenterWhenReady] = useState(false);
  const device = gps.fix && quality(gps.fix) !== 'stale' ? gps.fix : undefined;
  const { ubicacion } = useLocalSearchParams<{ ubicacion?: string }>();
  const [reveal, setReveal] = useState<{ position: Position }>();
  useEffect(() => {
    if (!centerWhenReady || !device) return;
    setReveal({ position: device.position });
    setCenterWhenReady(false);
  }, [centerWhenReady, device]);
  const cancelCenter = useCallback(() => setCenterWhenReady(false), []);
  function locate() {
    if (device) setReveal({ position: device.position });
    else { setCenterWhenReady(true); gps.request(); }
  }
  const [category, setCategory] = useState<number>();
  const [selected, setSelected] = useState<number>();
  const [noticesOnly, setNoticesOnly] = useState(false);
  const notices = useCampusNotices();
  const [group, setGroup] = useState<Location[]>([]);
  const locations = useCampusResource('locations', loadLocations);
  const categories = useCampusResource('categories', loadCategories);
  const campus = locations.status === 'success' ? locations.data : EMPTY_LOCATIONS;
  const origin = campus.find(location => location.fid === manualOrigin);
  const visible = useMemo(() => filterMapLocations(campus, category, noticesOnly ? notices.locations : undefined),
    [campus, category, noticesOnly, notices.locations]);
  const selection = campus.find(location => location.fid === selected);
  const visual = selection && campusPlaceVisual(locationName(selection), selection.categoria ?? '', !!selection.edificios_ids.length);
  const markers = useMemo(() => selection && !visible.some(place => place.fid === selection.fid)
    ? [...visible, selection] : visible, [selection, visible]);
  useEffect(() => {
    if (!ubicacion || !campus.length) return;
    const place = campus.find(item => String(item.fid) === ubicacion);
    if (place?.geometria) {
      setSelected(place.fid);
      setMatched(undefined);
      setReveal({ position: place.geometria.coordinates });
    }
    router.setParams({ ubicacion: '' });
  }, [ubicacion, campus]);
  const categoryName = categories.status === 'success' ? categories.data.find(item => item.id === category)?.nombre : undefined;
  useScreenTiming('Mapa · catálogo', locations.status === 'success');

  const select = useCallback((place: Location) => { setMatched(undefined); setSelected(place.fid); }, []);
  const availablePoints = (result: SearchResult) => linkedSearchLocations(campus, result);
  function locateResult(result: SearchResult, place: Location) {
    if (!place.geometria) return;
    setAlternate(undefined);
    setMatched(result);
    setSelected(place.fid);
    setReveal({ position: place.geometria.coordinates });
  }
  function openResult(result: SearchResult) {
    Keyboard.dismiss();
    setSearchOpen(false);
    rememberQuery(query.trim());
    const points = availablePoints(result);
    if (points.length === 1) locateResult(result, points[0]);
    else if (points.length > 1) setAlternate(result);
    else router.push(placeHref(searchEntry(result).key));
  }
  function selectCategory(id?: number) {
    setCategory(id);
    setSelected(undefined);
    setMatched(undefined);
    setGroup([]);

  }

  return <SafeAreaView edges={['top', 'left', 'right']} style={local.screen}>
    <View style={local.header}>
      <Text accessibilityRole="header" style={local.title}>Mapa del Campus I</Text>
      <SearchBar>
        <TextInput accessibilityLabel="Buscar en el mapa" placeholder="Busca un aula, pabellón o servicio"
          value={query} onFocus={() => setSearchOpen(true)} onChangeText={value => { setQuery(value); setSearchOpen(true); }}
          autoCorrect={false} autoCapitalize="none" maxLength={120} returnKeyType="search"
          onSubmitEditing={() => Keyboard.dismiss()} placeholderTextColor={colors.muted} style={local.searchLabel} />
        {!!query && <Chip label="Borrar" onPress={() => { setQuery(''); setSearchOpen(false); Keyboard.dismiss(); }} />}
      </SearchBar>
      <View style={local.controls}>
        <Chip label="Cerca de mí" icon="locate-outline" onPress={() => router.push('/nearby')} />
        {navigation.session && !navigation.session.end && <Chip label="Volver a navegación" icon="navigate-outline" onPress={() => router.push('/navigation')} />}
        <FilterSheet value={{ category, noticesOnly }} defaults={{ category: undefined, noticesOnly: false }}
          summary={[categoryName, noticesOnly ? 'Con avisos vigentes' : undefined].filter((item): item is string => !!item)}
          title="Filtrar el mapa" onApply={value => { selectCategory(value.category); setNoticesOnly(value.noticesOnly); }}>
          {(draft, set) => <>
            <Text style={ui.rowTitle}>Categoría</Text>
            <RequestFeedback resource={categories} label="Cargando categorías…" />
            {categories.status === 'success' && <FilterOptions options={[undefined, ...categories.data.map(item => item.id)]}
              value={draft.category} label={id => categories.data.find(item => item.id === id)?.nombre ?? 'Todas las categorías'}
              appearance={id => campusCategoryVisual(categories.data.find(item => item.id === id)?.nombre)}
              onChange={category => set({ ...draft, category })} />}
            <Text style={ui.rowTitle}>Avisos</Text>
            <FilterToggle label="Solo ubicaciones con avisos vigentes" appearance={{ icon: 'notifications-outline', tone: 'amber' }} value={draft.noticesOnly}
              onChange={noticesOnly => set({ ...draft, noticesOnly })} />
          </>}
        </FilterSheet>
      </View>
      {campus.length > 0 && <OriginPicker locations={campus} origin={origin} compactRow label="Origen de ruta"
        subtitle={origin ? locationName(origin) : gps.message} onSelect={chooseOrigin}
        onGps={() => { useAutomaticOrigin(); if (gps.status !== 'ready') gps.request(); }} />}
      {searchOpen && !!query.trim() && <View style={local.results}>
        <View style={local.controls}><Chip label="Cerrar resultados" onPress={() => { setSearchOpen(false); Keyboard.dismiss(); }} /></View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={local.resultsContent}>
          <RequestFeedback resource={search} label="Buscando lugares y ambientes…" />
          {search.status === 'success' && distinctCatalogResults(search.data).map(result => <CatalogCard
            key={searchEntry(result).key} entry={searchEntry(result)} onPress={() => openResult(result)} />)}
          {search.status === 'success' && !search.data.length &&
            <Text style={ui.meta}>Sin resultados. Prueba con otro nombre o código.</Text>}
        </ScrollView>
      </View>}
    </View>
    <View style={local.mapArea}>
      {locations.status === 'success' && campus.some(place => place.geometria) ?
        <GeographicMap locations={markers} campusLocations={campus} origin={origin && markers.some(place => place.fid === origin.fid) ? origin : undefined}
          notices={notices.locations} selected={selected} reveal={reveal} onSelect={select} onGroup={setGroup} showSatellite device={device} onLocate={locate} onCameraInteraction={cancelCenter} preferredSatellite={account?.preferencias.mapa_satelital} />
        : <View style={local.feedback}>
          <RequestFeedback resource={locations} label="Cargando el mapa…" />
          {locations.status === 'success' && <Empty title="Mapa no disponible" detail="El catálogo no devolvió ubicaciones geográficas." />}
        </View>}
      {locations.status === 'success' && !markers.length && campus.length > 0 && <View style={local.notice}>
        <Text style={ui.meta}>{noticesOnly && notices.failed ? 'No se pudo actualizar la información de avisos.' :
          noticesOnly && !notices.loaded ? 'Consultando avisos vigentes…' : 'Sin ubicaciones con estos filtros.'}</Text>
      </View>}
    </View>
    {selection && !searchOpen && <View style={local.card}>
      <View style={local.cardHeading}>
        {visual && <Tile icon={visual.icon} tone={visual.tone} />}
        <View style={ui.fill}>
          <Text accessibilityRole="header" style={local.placeTitle}>{matched ? searchEntry(matched).name : locationName(selection)}</Text>
          <Text style={ui.meta}>{matched?.tipo === 'ambiente'
            ? ['Ambiente', matched.piso != null ? 'Piso ' + matched.piso + (matched.piso_simulado ? ' referencial' : '') : undefined,
              'Llegada exterior · ' + locationName(selection)].filter(Boolean).join(' · ')
            : selection.categoria ?? 'Ubicación'}</Text>
          {!visible.some(place => place.fid === selection.fid) &&
            <Text style={ui.meta}>Resultado mostrado fuera de los filtros activos.</Text>}
        </View>
        <Chip label="Cerrar" onPress={() => setSelected(undefined)} />
      </View>
      <LocationNotices key={selection.fid} fid={selection.fid} notices={notices.locations[selection.fid]} compact />
      <View style={local.actions}>
        <View style={ui.fill}><Button label="Detalles" icon="information-circle-outline" compact secondary
          onPress={() => router.push(placeHref(matched ? searchEntry(matched).key : locationEntry(selection).key))} /></View>
        <View style={ui.fill}><Button label="Cómo llegar" icon="navigate-outline" compact
          disabled={!selection.ruta_disponible} onPress={() =>
            router.push({ pathname: '/route/[id]', params: { id: locationEntry(selection).key,
              ...(matched?.tipo === 'ambiente' ? { ficha: searchEntry(matched).key } : {}) } })} /></View>
      </View>
    </View>}
    <BottomSheet visible={group.length > 0} title="Ubicaciones de este grupo" onClose={() => setGroup([])}>
      {group.map(place => <CatalogCard key={place.fid} entry={locationEntry(place)}
        onPress={() => { select(place); setGroup([]); }} />)}
    </BottomSheet>
    <BottomSheet visible={!!alternate} title="Selecciona un punto exterior" onClose={() => setAlternate(undefined)}>
      {alternate && availablePoints(alternate).map(place => <CatalogCard key={place.fid} entry={locationEntry(place)}
        onPress={() => locateResult(alternate, place)} />)}
    </BottomSheet>
  </SafeAreaView>;
}

const local = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: 14, paddingVertical: 8, gap: 7 },
  title: { color: colors.text, fontSize: 21, fontWeight: '900', letterSpacing: -0.25 },
  searchLabel: { color: colors.text, fontSize: 16, minHeight: 44, flex: 1 },
  results: { maxHeight: 220, gap: 4 },
  resultsContent: { gap: 5, paddingBottom: 8 },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  mapArea: { flex: 1, backgroundColor: '#E6ECE6' },
  feedback: { flex: 1, justifyContent: 'center', padding: 14 },
  notice: { position: 'absolute', bottom: 8, left: 8, backgroundColor: colors.white, borderRadius: 12, padding: 9 },
  card: { gap: 9, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: colors.white,
    borderTopColor: colors.border, borderTopWidth: 1 },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  placeTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
  actions: { flexDirection: 'row', gap: 8 },
});
