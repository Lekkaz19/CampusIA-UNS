import { themed, useAppearance } from '../../shared/theme/AppearanceProvider';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useMemo, useState } from 'react';
import { BackHandler, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Location } from '../../shared/services/campus';
import { campusApi } from '../../shared/services/campus';
import { useCampusResource } from '../../shared/hooks/useCampusResource';
import { normalize } from '../catalog/campus';
import { campusCategoryVisual } from '../catalog/campusCategories';
import { locationEntry, locationId, locationName } from '../catalog/catalogEntry';
import { useGps } from './GpsProvider';
import { useCampus } from '../auth/session';
import { CatalogCard, RequestFeedback } from '../catalog/CatalogUI';
import { Button, Chip, Empty, Row, Section, type IconName, useCampusStyles } from '../../shared/components/CampusUI';

import { FilterOptions, FilterSheet } from '../catalog/FilterSheet';
import { BottomSheet, IconAction, SearchBar, SearchControls } from '../../shared/components/OverlayControls';

const queryLocations = (query: string, signal: AbortSignal) => campusApi.search(query, undefined, signal, undefined, 40);

export function OriginPicker({ locations, origin, onSelect, mode = 'origin', label, subtitle, onClear, onGps,
  compactRow = false, singleLine = false, open: controlled, onOpenChange, sheetTitle, onMap, inline = false }: {
  locations: Location[];
  origin?: Location;
  onSelect: (id: number) => void;
  mode?: 'origin' | 'destination' | 'catalog';
  label?: string; subtitle?: string; onClear?: () => void; onGps?: () => void;
  compactRow?: boolean; singleLine?: boolean; open?: boolean; onOpenChange?: (open: boolean) => void;
  sheetTitle?: string;
  inline?: boolean;
  onMap?: () => void;
}) {
  const theme = useAppearance();
  const { colors } = theme;
  const local = localFor(theme);
  const styles = useCampusStyles();
  const [ownOpen, setOwnOpen] = useState(false);
  const expanded = controlled ?? ownOpen;
  const setExpanded = onOpenChange ?? setOwnOpen;
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<"recent" | "favorites" | "access">();
  const [all, setAll] = useState(false);
  const [category, setCategory] = useState('Todas');
  const [limit, setLimit] = useState(8);
  const gps = useGps();
  const { recentOrigins, recent, routes, favorites } = useCampus();
  const isOrigin = mode === 'origin';
  const catalog = mode === 'catalog';
  const eligible = useMemo(() => catalog ? locations : locations.filter(location => location.ruta_disponible), [locations, catalog]);
  const categories = ['Todas', ...new Set(eligible.flatMap(item => item.categoria ? [item.categoria] : []))];
  const term = normalize(query);
  const search = useCampusResource(expanded && term ? query.trim() : undefined, queryLocations, 200);
  const ids = search.status === 'success'
    ? [...new Set(search.data.flatMap(item => item.ubicaciones_fid))]
    : eligible.filter(item => [locationName(item), ...item.aliases].some(name => normalize(name).includes(term)))
      .map(item => item.fid);
  const listed = ids.flatMap(id => eligible.filter(item => item.fid === id &&
    (category === 'Todas' || item.categoria === category)));
  const compact = (values: Array<number | undefined>) =>
    [...new Set(values)].flatMap(id => eligible.filter(item => item.fid === id)).slice(0, 3);
  const saved = compact(favorites.map(locationId));
  const history = compact(isOrigin ? recentOrigins : [...routes, ...recent].map(locationId))
    .filter(item => inline || !saved.some(favorite => favorite.fid === item.fid));
  const accesses = eligible.filter(item => normalize(item.categoria ?? '') === 'acceso')
    .filter(item => inline || ![...history, ...saved].some(shown => shown.fid === item.fid));

  const close = useCallback(() => {
    Keyboard.dismiss();
    setExpanded(false);
    setQuery('');
    setAll(false);
    setTab(undefined);
    setCategory('Todas');
    setLimit(8);
  }, [setExpanded]);
  useFocusEffect(useCallback(() => {
    if (!inline || !expanded) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { close(); return true; });
    return () => back.remove();
  }, [inline, expanded, close]));

  const tabs = [
    { id: 'recent', title: 'Recientes', places: history },
    { id: 'favorites', title: 'Favoritos', places: saved },
    { id: 'access', title: 'Accesos principales', places: accesses },
  ] as const;
  const activeTab = tab ?? (history.length ? 'recent' : 'access');
  const tabPlaces = tabs.find(item => item.id === activeTab)?.places ?? [];

  function inlineRow(title: string, icon: IconName, onPress: () => void, detail?: string, selected?: boolean) {
    return <Pressable accessibilityRole="button" accessibilityState={{ selected }} style={local.inlineRow} onPress={onPress}>
      <Ionicons name={icon} size={17} color={colors.accent} />
      <View style={styles.fill}>
        <Text style={styles.rowTitle}>{title}</Text>
        {!!detail && <Text style={styles.meta}>{detail}</Text>}
      </View>
      <Ionicons name={selected ? 'checkmark-circle' : 'chevron-forward-outline'} size={17}
        color={selected ? colors.accent : colors.muted} />
    </Pressable>;
  }

  function cards(places: Location[]) {
    if (inline) return places.map(place => <View key={place.fid}>
      {inlineRow(locationName(place), campusCategoryVisual(place.categoria ?? undefined).icon,
        () => { close(); onSelect(place.fid); }, undefined, origin?.fid === place.fid)}
    </View>);
    return places.map(place => <CatalogCard key={place.fid} entry={locationEntry(place)}
      detail={origin?.fid === place.fid ? 'Selección actual' : place.categoria ?? undefined}
      onPress={() => { close(); onSelect(place.fid); }} />);
  }

  const browsing = catalog || !!term || all || category !== 'Todas';
  const title = sheetTitle ?? (catalog ? 'Vincular una ubicación' : isOrigin ? '¿Desde dónde partes?' : '¿A dónde quieres ir?');
  const field = <TextInput value={query} onChangeText={value => { setQuery(value); setLimit(8); }} style={local.input}
    maxLength={120} placeholder="Nombre, alias o código" placeholderTextColor={colors.muted}
    accessibilityLabel="Buscar ubicación" />;
  const filter = <FilterSheet iconOnly={inline} showSummary={!inline} value={category} defaults="Todas"
    summary={category === 'Todas' ? [] : [category]} onApply={value => { setCategory(value); setLimit(8); }}>
    {(draft, set) => <><Section>Categoría</Section>
      <FilterOptions options={categories} value={draft} onChange={set}
        appearance={value => campusCategoryVisual(value === 'Todas' ? undefined : value)} />
    </>}
  </FilterSheet>;
  const content = <>
      {isOrigin && onGps && (inline
        ? inlineRow('Mi ubicación GPS', 'locate-outline', () => { if (gps.status === 'ready') close(); onGps(); },
          gps.message, !origin && gps.status === 'ready')
        : <Row icon="locate-outline" tone="navy" title="Mi ubicación actual"
          detail={gps.message} onPress={() => { close(); onGps(); }} />)}
      {isOrigin && onMap && (inline
        ? inlineRow('Elegir en este mapa', 'map-outline', () => { close(); onMap(); })
        : <Row icon="map-outline" tone="navy" title="Elegir en el mapa"
          detail="Selecciona una ubicación del catálogo" onPress={() => { close(); onMap(); }} />)}
      {inline ? <SearchControls field={field} action={filter} /> : <><SearchBar>{field}</SearchBar>{filter}</>}
      {catalog && onClear && <Button label="Quitar ubicación" compact secondary onPress={() => { close(); onClear(); }} />}
      {!browsing && inline && <>
        <View style={styles.wrap}>
          {tabs.map(item => <Chip key={item.id} label={item.title} selected={activeTab === item.id}
            onPress={() => setTab(item.id)} />)}
        </View>
        {cards(tabPlaces)}
        {!tabPlaces.length && <Text style={styles.meta}>Sin ubicaciones en esta pestaña.</Text>}
        {inlineRow('Ver todas las ubicaciones', 'list-outline', () => setAll(true))}
      </>}
      {!browsing && !inline && <>
        {isOrigin && <Text style={styles.meta}>Elige un punto de partida manual del campus.</Text>}
        {!!history.length && <><Section>Recientes</Section>{cards(history)}</>}
        {!!saved.length && <><Section>Favoritas</Section>{cards(saved)}</>}
        {!!accesses.length && <><Section>Accesos principales</Section>{cards(accesses)}</>}
        <Button label="Ver todas las ubicaciones" icon="list-outline" secondary compact onPress={() => setAll(true)} />
      </>}
      {browsing && <>
        {term && <RequestFeedback resource={search} label="Buscando ubicaciones…" />}
        {cards(listed.slice(0, limit))}
        {listed.length > limit && <Button label="Ver más ubicaciones" compact secondary onPress={() => setLimit(value => value + 8)} />}
        {!listed.length && search.status !== 'loading' && search.status !== 'error' &&
          <Empty title="Sin coincidencias" detail="Prueba otro nombre, alias o código." />}
      </>}
    </>;
  if (inline) return expanded ? <View style={local.panel}>
    <View style={local.heading}>
      <Text style={[styles.rowTitle, styles.fill]} accessibilityRole="header">{title}</Text>
      <IconAction label="Cerrar selector de origen" icon="close-outline" onPress={close} />
    </View>
    <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" contentContainerStyle={local.content}>{content}</ScrollView>
  </View> : null;
  return <>
    {controlled !== undefined ? null : singleLine
      ? <Pressable accessibilityRole="button" accessibilityLabel={'Cambiar origen: ' + label}
          style={local.trigger} onPress={() => setExpanded(true)}>
          <Ionicons name="location-outline" size={16} color={gps.status === 'ready' && !origin ? colors.green : colors.accent} />
          <Text style={[styles.rowTitle, { flex: 1 }]} numberOfLines={1}>{label}</Text>
          <Ionicons name="chevron-down" size={15} color={colors.muted} />
        </Pressable>
      : compactRow
      ? <Row icon="location-outline" tone="navy" title={label ?? 'Origen de ruta'} detail={subtitle}
          onPress={() => setExpanded(true)} />
      : catalog
      ? <Row compact icon="location-outline" tone="green" title={label ?? 'Seleccionar lugar'} detail={subtitle} onPress={() => setExpanded(true)} />
      : isOrigin && !origin
        ? <Button compact icon="location-outline" label={label ?? 'Elegir origen'} onPress={() => setExpanded(true)} />
        : <Chip label={label ?? (isOrigin ? 'Cambiar origen' : 'Cambiar destino')}
            icon={isOrigin ? 'location-outline' : 'flag-outline'} onPress={() => setExpanded(true)} />}
    <BottomSheet fullScreen visible={expanded} title={title} onClose={close}>{content}</BottomSheet>
  </>;
}

const localFor = themed(({ colors }) => StyleSheet.create({
  panel: { flexShrink: 1, backgroundColor: colors.white, borderRadius: 15, borderWidth: 1, borderColor: colors.border, padding: 8 },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingVertical: 5,
    paddingHorizontal: 5, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  heading: { flexDirection: 'row', alignItems: 'center', paddingLeft: 5 },
  content: { gap: 6, paddingBottom: 4 },
  trigger: { flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: 44, paddingHorizontal: 10,
    borderRadius: 18, backgroundColor: colors.white, borderColor: colors.border, borderWidth: 1 },
  input: { flex: 1, minHeight: 44, color: colors.text },
}));
