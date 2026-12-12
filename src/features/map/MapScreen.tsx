import { themed, useAppearance } from '../../shared/theme/AppearanceProvider';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { campusApi } from '../../shared/services/campus';
import type { Location, Position, SearchResult } from '../../shared/services/campus';
import { useCampusResource } from '../../shared/hooks/useCampusResource';
import { useCampusSearch } from '../catalog/useCampusSearch';
import { distinctCatalogResults, linkedSearchLocations } from './mapSearch';
import { useScreenTiming } from '../../shared/hooks/useScreenTiming';
import { CatalogCard, RequestFeedback } from '../catalog/CatalogUI';
import { Button, Chip, ScreenHeading, useCampusStyles, Tile } from '../../shared/components/CampusUI';

import { placeHref } from '../../shared/components/CampusCards';
import { FilterOptions, FilterSheet, FilterToggle } from '../catalog/FilterSheet';
import { LocationNotices } from '../notices/NoticeDetails';
import { useCampusNotices } from '../notices/CampusNotices';
import { NearbyExplorer, type NearbyMapResults } from '../catalog/NearbyExplorer';
import { GeographicMap } from './GeographicMap';
import { BottomSheet, IconAction, SearchBar } from '../../shared/components/OverlayControls';
import { OriginPicker } from '../navigation/OriginPicker';
import { campusCategoryVisual, campusPlaceVisual } from '../catalog/campusCategories';
import { locationEntry, locationName, searchEntry } from '../catalog/catalogEntry';
import { useGps, useGpsWhileFocused } from '../navigation/GpsProvider';
import { quality } from '../navigation/gpsModel';
import { useNavigationSession } from '../navigation/NavigationProvider';
import { useCampus } from '../auth/session';
import { filterMapLocations } from './markerClusters';

const loadLocations = (_key: string, signal: AbortSignal) => campusApi.locations(signal);
const loadCategories = (_key: string, signal: AbortSignal) => campusApi.categories(signal);
const EMPTY_LOCATIONS: Location[] = [];

export default function MapScreen() {
  const theme = useAppearance();
  const { colors } = theme;
  const local = localFor(theme);
  const ui = useCampusStyles();
  const { manualOrigin, chooseOrigin, useAutomaticOrigin, account, rememberQuery } = useCampus();
  const [query, setQuery] = useState('');
  const [activateGps, setActivateGps] = useState(false);
  const [nearby, setNearby] = useState(false);
  const [nearbySnapshot, setNearbyResults] = useState<NearbyMapResults>();
  const nearbyResults = nearbySnapshot?.referenceId === manualOrigin ? nearbySnapshot : undefined;
  const [nearbySelection, setNearbySelection] = useState<{ fid: number }>();
  const [returnTo, setReturnTo] = useState<'buscar' | 'avisos'>();
  const [originOpen, setOriginOpen] = useState(false);
  const [pickingOrigin, setPickingOrigin] = useState(false);
  const [originDraft, setOriginDraft] = useState<Location>();
  function cancelOriginPick() { setPickingOrigin(false); setOriginDraft(undefined); setGroup([]); }
  const [searchOpen, setSearchOpen] = useState(false);
  const [matched, setMatched] = useState<SearchResult>();
  const [alternate, setAlternate] = useState<SearchResult>();
  const search = useCampusSearch(query, undefined, 18, searchOpen);
  const returnAfterOrigin = useCallback(() => {
    if (!returnTo) return;
    setReturnTo(undefined);
    router.navigate(returnTo === 'buscar' ? '/(tabs)/search' : '/(tabs)/notices');
  }, [returnTo]);
  useFocusEffect(useCallback(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (originOpen) { Keyboard.dismiss(); setOriginOpen(false); returnAfterOrigin(); return true; }
      if (pickingOrigin) { cancelOriginPick(); returnAfterOrigin(); return true; }
      if (returnTo) { returnAfterOrigin(); return true; }
      if (nearby) { setNearby(false); setNearbySelection(undefined); return true; }
      if (!searchOpen) return false;
      Keyboard.dismiss(); setSearchOpen(false); return true;
    });
    return () => back.remove();
  }, [searchOpen, originOpen, pickingOrigin, nearby, returnTo, returnAfterOrigin]));
  const gps = useGps();
  useEffect(() => {
    if (!originOpen) { setActivateGps(false); return; }
    if (activateGps && gps.status === 'ready') {
      useAutomaticOrigin();
      setOriginOpen(false);
      returnAfterOrigin();
    }
  }, [originOpen, activateGps, gps.status, useAutomaticOrigin, returnAfterOrigin]);
  const navigation = useNavigationSession();
  useGpsWhileFocused();
  const [centerWhenReady, setCenterWhenReady] = useState(false);
  const device = gps.fix && quality(gps.fix) !== 'stale' ? gps.fix : undefined;
  const { ubicacion, configurarOrigen } = useLocalSearchParams<{ ubicacion?: string; configurarOrigen?: string }>();
  useFocusEffect(useCallback(() => {
    if (configurarOrigen !== 'buscar' && configurarOrigen !== 'avisos') return;
    setReturnTo(configurarOrigen);
    setSearchOpen(false); setOriginOpen(true);
    router.setParams({ configurarOrigen: '' });
  }, [configurarOrigen]));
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
  const originCandidates = useMemo(() => pickingOrigin ? campus.filter(place => place.ruta_disponible && place.geometria) : [], [pickingOrigin, campus]);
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

  const select = useCallback((place: Location) => {
    if (pickingOrigin) { setOriginDraft(place); return; }
    if (nearby) { setNearbySelection({ fid: place.fid }); return; }
    setMatched(undefined); setSelected(place.fid);
  }, [pickingOrigin, nearby]);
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
      <ScreenHeading title="Campus I">
        <IconAction label={searchOpen ? 'Cerrar búsqueda' : 'Buscar en el mapa'}
          icon={searchOpen ? 'close-outline' : 'search-outline'} onPress={() => {
            if (searchOpen) Keyboard.dismiss();
            setSearchOpen(value => !value);
          }} />
        <FilterSheet iconOnly showSummary={false} value={{ category, noticesOnly }} defaults={{ category: undefined, noticesOnly: false }}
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
      </ScreenHeading>
      {returnTo && <Chip label={returnTo === 'buscar' ? 'Volver a Buscar' : 'Volver a Avisos'} icon="arrow-back-outline"
        onPress={() => { Keyboard.dismiss(); setOriginOpen(false); cancelOriginPick(); returnAfterOrigin(); }} />}
      {searchOpen && <SearchBar>
        <TextInput accessibilityLabel="Buscar en el mapa" placeholder="Lugar, aula o servicio"
          autoFocus value={query} onChangeText={setQuery} autoCorrect={false} autoCapitalize="none"
          maxLength={120} returnKeyType="search" onSubmitEditing={() => Keyboard.dismiss()}
          placeholderTextColor={colors.muted} style={local.searchLabel} />
        {!!query && <IconAction label="Borrar búsqueda" icon="close-outline" onPress={() => setQuery('')} />}
      </SearchBar>}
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
      <GeographicMap locations={pickingOrigin ? originCandidates : nearby ? nearbyResults?.places ?? EMPTY_LOCATIONS : markers} campusLocations={campus} origin={pickingOrigin ? originDraft : origin}
        contextual={nearby} proximityGps={nearby && !pickingOrigin ? nearbyResults?.gps : undefined}
        searchRadius={nearby && !pickingOrigin ? nearbyResults?.radius : undefined}
        notices={notices.locations} selected={pickingOrigin ? undefined : nearby ? nearbyResults?.selected : selected} reveal={nearby ? nearbyResults?.reveal : reveal} onSelect={select} onGroup={setGroup} showPathContrast controlTop={62} selectGroupsDirectly={pickingOrigin} device={nearby && !origin ? undefined : device} onLocate={locate} onCameraInteraction={cancelCenter} preferredPathContrast={account?.preferencias.mapa_satelital} />
      {!nearby && locations.status !== 'success' && <View style={local.notice}>
        <RequestFeedback resource={locations} label="Cargando ubicaciones del campus…" />
        {locations.status === 'error' && <Text style={ui.meta}>Los caminos locales siguen visibles.</Text>}
      </View>}
      {!nearby && locations.status === 'success' && !campus.some(place => place.geometria) && <View style={local.notice}>
        <Text style={ui.meta}>El catálogo aún no devolvió ubicaciones geográficas.</Text>
      </View>}
      {!nearby && locations.status === 'success' && !markers.length && campus.length > 0 && <View style={local.notice}>
        <Text style={ui.meta}>{noticesOnly && notices.failed ? 'No se pudo actualizar la información de avisos.' :
          noticesOnly && !notices.loaded ? 'Consultando avisos vigentes…' : 'Sin ubicaciones con estos filtros.'}</Text>
      </View>}
    {selection && !searchOpen && !pickingOrigin && !originOpen && !nearby && <View style={local.card}>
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
        <IconAction label="Cerrar ubicación" icon="close-outline" onPress={() => setSelected(undefined)} />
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
      {originOpen && <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Cerrar selector de origen"
        onPress={() => { Keyboard.dismiss(); setOriginOpen(false); }} />}
      {!pickingOrigin && <View style={local.originBar} pointerEvents="box-none">
        {campus.length > 0 && <View style={local.originControl}><Chip floating
          label={origin ? locationName(origin) : gps.status === 'ready' ? 'Mi ubicación GPS' :
            gps.status === 'outside' ? 'Fuera del campus' : gps.status === 'imprecise' ? 'Precisión reducida' : 'Origen de ruta'}
          icon="location-outline" selected={originOpen} onPress={() => { if (nearby) setNearby(false); setOriginOpen(value => !value); }} /></View>}
        {!originOpen && <Chip floating label="Cerca de mí" icon="locate-outline" selected={nearby}
          onPress={() => { setNearby(value => !value); setNearbySelection(undefined); setNearbyResults(undefined); }} />}
      </View>}
      {originOpen && <View style={local.originPanel} pointerEvents="box-none">
        <OriginPicker inline open locations={campus} origin={origin} onOpenChange={setOriginOpen}
          onSelect={fid => { chooseOrigin(fid); returnAfterOrigin(); }} onMap={() => { setGroup([]); setPickingOrigin(true); }}
          onGps={() => { if (gps.status === 'ready') { useAutomaticOrigin(); returnAfterOrigin(); } else { setActivateGps(true); gps.request(); } }} />
      </View>}
      <View style={nearby && !originOpen && !pickingOrigin ? local.nearbyPanel : local.hidden}>
        {nearby && <ScreenHeading title="Lugares cercanos">
          <IconAction label="Cerrar lugares cercanos" icon="close-outline"
            onPress={() => { setNearby(false); setNearbySelection(undefined); }} />
        </ScreenHeading>}
        <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" contentContainerStyle={local.resultsContent}>
          <NearbyExplorer active={nearby} campusLocations={campus} onMapResults={setNearbyResults} mapSelection={nearbySelection} onConfigure={() => setOriginOpen(true)} />
        </ScrollView>
      </View>
      {pickingOrigin && <View style={local.pickCard}>
        <Text style={ui.rowTitle}>{originDraft ? locationName(originDraft) : 'Elige el punto de partida en el mapa'}</Text>
        <View style={local.actions}>
          <View style={ui.fill}><Button label="Cancelar" compact secondary onPress={() => { cancelOriginPick(); returnAfterOrigin(); }} /></View>
          <View style={ui.fill}><Button label="Confirmar origen" compact disabled={!originDraft}
            onPress={() => { if (originDraft) chooseOrigin(originDraft.fid); cancelOriginPick(); returnAfterOrigin(); }} /></View>
        </View>
      </View>}
      {!originOpen && !pickingOrigin && !nearby && navigation.session && !navigation.session.end &&
        <View style={local.resume}><Chip label="Volver a navegación" icon="navigate-outline" onPress={() => router.push('/navigation')} /></View>}
    </View>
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

const localFor = themed(({ colors }) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: 14, paddingVertical: 8, gap: 7 },
  originBar: { position: 'absolute', top: 9, left: 10, right: 10, flexDirection: 'row', justifyContent: 'flex-end', gap: 6 },
  originControl: { marginRight: 'auto', flexShrink: 1, maxWidth: '58%' },
  originPanel: { position: 'absolute', top: 56, left: 10, right: 10, bottom: '18%', alignItems: 'stretch' },
  pickCard: { position: 'absolute', bottom: 23, left: 10, right: 10, backgroundColor: colors.white, borderRadius: 14, padding: 10, gap: 7 },
  resume: { position: 'absolute', left: 10, top: 57 },
  searchLabel: { color: colors.text, fontSize: 16, minHeight: 44, flex: 1 },
  results: { maxHeight: 220, gap: 4 },
  resultsContent: { gap: 5, paddingBottom: 8 },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  hidden: { display: 'none' },
  nearbyPanel: { position: 'absolute', bottom: 20, left: 8, right: 8, maxHeight: '54%', padding: 9,
    borderRadius: 16, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  mapArea: { flex: 1, backgroundColor: colors.background },
  notice: { position: 'absolute', bottom: 22, left: 8, backgroundColor: colors.white, borderRadius: 12, padding: 9 },
  card: { position: 'absolute', bottom: 20, left: 10, right: 10, gap: 7, padding: 10,
    backgroundColor: colors.white, borderColor: colors.border, borderWidth: 1, borderRadius: 16 },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  placeTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
  actions: { flexDirection: 'row', gap: 8 },
}));
