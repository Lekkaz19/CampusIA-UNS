import { themed, useAppearance } from '../../shared/theme/AppearanceProvider';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { BackHandler, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { catalogApi } from './catalogService';
import type { EntityType } from '../../shared/services/campus';
import { useCampusResource } from '../../shared/hooks/useCampusResource';
import { useCampusSearch } from './useCampusSearch';
import { distinctCatalogResults } from '../map/mapSearch';
import { useScreenTiming } from '../../shared/hooks/useScreenTiming';
import { CatalogCard, RequestFeedback } from './CatalogUI';
import { placeHref } from '../../shared/components/CampusCards';
import { Button, Chip, Empty, Page, Row, ScreenHeading, Section, useCampusStyles } from '../../shared/components/CampusUI';

import { IconAction, SearchBar } from '../../shared/components/OverlayControls';
import { categoryGroups } from './campusCategories';
import type { SearchGroup } from './campusCategories';
import { locationEntry, searchEntry } from './catalogEntry';
import type { CatalogEntry } from './catalogEntry';
import { useCampus } from '../auth/session';

import { NearbyExplorer } from './NearbyExplorer';

const locationsRequest = (_key: string, signal: AbortSignal) => catalogApi.locations(signal);
const quickFids = [2, 8, 1, 10];
const groupNames: { key: EntityType; title: string }[] = [
  { key: 'ubicacion', title: 'Lugares' },
  { key: 'edificio', title: 'Edificios' },
  { key: 'ambiente', title: 'Ambientes' },
];

export default function SearchScreen() {
  const theme = useAppearance();
  const { colors } = theme;
  const local = localFor(theme);
  const styles = useCampusStyles();
  const { favorites, catalogEntries, recentQueries, rememberQuery } = useCampus();
  const [nearby, setNearby] = useState(false);
  const [openBuildings, setOpenBuildings] = useState<number[]>([]);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<SearchGroup>();
  const [limit, setLimit] = useState(18);
  useFocusEffect(useCallback(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!nearby) return false;
      setNearby(false);
      return true;
    });
    return () => back.remove();
  }, [nearby]));
  const term = query.trim();
  const requestKey = term || group ? JSON.stringify([term, group ?? null, limit]) : undefined;
  const quick = useCampusResource(!nearby && !requestKey ? 'locations' : undefined, locationsRequest);
  const search = useCampusSearch(query, group, limit, !nearby);
  useScreenTiming('Buscar · inicio', quick.status === 'success');
  const favoritesHere = favorites.flatMap(id => catalogEntries[id] ? [catalogEntries[id]] : []).slice(0, 4);
  const results = search.status === 'success' ? search.data : [];
  const linkedToBuilding = new Set(results.filter(item => item.tipo === 'edificio').flatMap(item => item.ubicaciones_fid));
  const matching = group === 'pabellones' ? results.filter(item => item.tipo === 'edificio' ||
    item.tipo === 'ubicacion' && !linkedToBuilding.has(item.id)) : distinctCatalogResults(results);
  const available = matching.map(result => ({ result, entry: searchEntry(result) }));
  const groupRooms = group === 'aulas' || group === 'laboratorios';
  const roomsByBuilding = new Map<number | null, typeof available>();
  if (groupRooms) for (const item of available) {
    if (item.result.tipo !== 'ambiente') continue;
    const id = item.result.edificio_id;
    const rooms = roomsByBuilding.get(id);
    if (rooms) rooms.push(item);
    else roomsByBuilding.set(id, [item]);
  }
  const entries = available.map(item => item.entry);
  const suggestions = term ? entries.slice(0, 3) : [];

  function changeQuery(value: string) {
    setQuery(value);
    setLimit(18);
  }

  function open(entry: CatalogEntry) {
    rememberQuery(term);
    router.push(placeHref(entry.key));
  }

  return <Page>
    <ScreenHeading title="Buscar en el campus" />
    {!nearby && <View style={local.searchRow}>
    <View style={styles.fill}>
    <SearchBar>
      <TextInput accessibilityLabel="Buscar en el campus" placeholder="Lugar, aula o código"
        value={query} onChangeText={changeQuery} onSubmitEditing={() => rememberQuery(term)}
        placeholderTextColor={colors.muted} autoCorrect={false} autoCapitalize="none"
        returnKeyType="search" maxLength={120} style={local.input} />
      {!!query && <Pressable accessibilityRole="button" accessibilityLabel="Borrar búsqueda"
        onPress={() => changeQuery('')} hitSlop={8}>
        <Ionicons name="close-circle" size={21} color={colors.muted} />
      </Pressable>}
    </SearchBar>
    </View>
    <Chip label="Cerca de mí" icon="locate-outline"
      selected={nearby} onPress={() => { Keyboard.dismiss(); setNearby(value => !value); }} />
    </View>}
    {(nearby || group) && <Pressable accessibilityRole="button" style={local.back}
      onPress={() => {
        if (nearby) setNearby(false);
        else { setGroup(undefined); setLimit(18); }
      }}>
      <Ionicons name="arrow-back-outline" size={16} color={colors.accent} />
      <Text style={local.backText}>Volver a explorar</Text>
    </Pressable>}
    {nearby && <Text accessibilityRole="header" style={styles.rowTitle}>Lugares cercanos</Text>}
    <NearbyExplorer active={nearby} hideRefresh />
    {!nearby && <>
    {group ? <View style={local.searchRow}>
      <Text accessibilityRole="header" style={[styles.fill, styles.rowTitle]}>{categoryGroups.find(item => item.id === group)?.label}</Text>
      {search.status === 'success' && <Text style={styles.meta}>{entries.length + (entries.length === 1 ? ' resultado' : ' resultados')}</Text>}
    </View> : <View style={local.searchRow}>
      <View style={styles.fill}><Section>Explora por categoría</Section></View>
      {term && <Chip label="Limpiar búsqueda" onPress={() => changeQuery('')} />}
    </View>}
      {!group && <View style={local.grid}>
        {categoryGroups.map(item => <Pressable key={item.id} accessibilityRole="button"
          accessibilityState={{ selected: group === item.id }}
          style={({ pressed }) => [local.category, group === item.id && local.selected, pressed && styles.pressed]}
          onPress={() => { setGroup(item.id); setLimit(18); }}>
          <Ionicons name={item.icon} size={19} color={colors.accent} />
          <Text style={local.categoryText}>{item.label}</Text>
        </Pressable>)}
      </View>}
    {!requestKey && <>
      {recentQueries.length > 0 && <>
        <Section>Búsquedas recientes</Section>
        <View style={styles.wrap}>
          {recentQueries.map(text => <Chip key={text} label={text} icon="time-outline" onPress={() => changeQuery(text)} />)}
        </View>
      </>}
      {favoritesHere.length > 0 && <>
        <Section>Favoritos</Section>
        {favoritesHere.map(entry => <CatalogCard key={entry.key} entry={entry} onPress={() => open(entry)} />)}
      </>}
      <Section>Accesos rápidos</Section>
      <RequestFeedback resource={quick} label="Cargando lugares destacados…" />
      {quick.status === 'success' && quickFids.map(id => {
        const place = quick.data.find(item => item.fid === id);
        if (!place) return null;
        const entry = locationEntry(place);
        if (favoritesHere.some(item => item.key === entry.key)) return null;
        return <CatalogCard key={entry.key} entry={entry} onPress={() => open(entry)} />;
      })}
    </>}


    <RequestFeedback resource={search} label="Buscando en el campus…" />
    {search.status === 'success' && (entries.length ? <>
      {suggestions.length > 0 && <>
        <Section>Sugerencias</Section>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.chips}>
          {suggestions.map(entry => <Chip key={entry.key} label={entry.name} icon="arrow-forward-outline"
            onPress={() => open(entry)} />)}
        </ScrollView>
      </>}
      {groupRooms && [...roomsByBuilding].map(([id, rooms]) => {
        const expanded = id === null || openBuildings.includes(id) || !!term;
        return <View key={id ?? 'sin-edificio'} style={local.results}>
          {id !== null && <Row compact title={rooms[0].result.edificio_nombre ?? 'Edificio registrado'}
            detail={rooms.length + (rooms.length === 1 ? ' ambiente' : ' ambientes')} icon="business-outline"
            end={<Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={17} color={colors.accent} />}
            onPress={term ? undefined : () => setOpenBuildings(values => expanded ? values.filter(value => value !== id) : [...values, id])} />}
          {expanded && rooms.map(({ result, entry }) => <Row compact key={entry.key} title={entry.name}
            detail={result.piso == null ? undefined : 'Piso ' + result.piso + (result.piso_simulado ? ' referencial' : '')}
            icon="school-outline" onPress={() => open(entry)}
            end={result.ubicaciones_fid.length === 1 ? <IconAction icon="navigate-outline" label={'Cómo llegar a ' + entry.name}
              onPress={() => {
                rememberQuery(term);
                router.push({ pathname: '/route/[id]', params: { id: 'u-' + result.ubicaciones_fid[0], ficha: entry.key } });
              }} /> : undefined} />)}
        </View>;
      })}
      {groupNames.filter(item => !groupRooms || item.key !== 'ambiente').map(({ key, title }) => {
        const matches = entries.filter(item => item.type === key);
        return matches.length ? <View style={local.results} key={key}>
          <Section>{title}</Section>
          {available.filter(item => item.entry.type === key).map(({ entry, result }) => {
            const fid = result?.ubicaciones_fid.length === 1 ? result.ubicaciones_fid[0] : undefined;
            return <CatalogCard key={entry.key} entry={entry} onPress={() => open(entry)}
              action={fid === undefined ? undefined : <Button compact label="Cómo llegar" icon="navigate-outline"
                onPress={() => {
                  rememberQuery(term);
                  router.push({ pathname: '/route/[id]', params: { id: 'u-' + fid,
                    ...(entry.type === 'ambiente' ? { ficha: entry.key } : {}) } });
                }} />} />;
          })}
        </View> : null;
      })}
      {results.length === limit && limit < 90 && <Button label="Ver más resultados" compact secondary
        onPress={() => setLimit(value => value + 18)} />}
    </> : <Empty title="Sin resultados" detail="Prueba otro nombre o busca por un código de aula." icon="search-outline">
      <Button label="Preguntar a Mimi" icon="paw-outline" compact secondary
        onPress={() => router.navigate({ pathname: '/(tabs)/assistant', params: { question: term } })} />
    </Empty>)}
    </>}
  </Page>;
}

const localFor = themed(({ colors }) => StyleSheet.create({
  back: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  backText: { color: colors.accent, fontWeight: '700' },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 7, flexWrap: 'wrap' },
  selected: { borderColor: colors.accent, borderWidth: 2 },
  input: { flex: 1, minHeight: 48, color: colors.text, fontSize: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  category: { flexBasis: '22%', flexGrow: 1, minWidth: 72, maxWidth: 160, minHeight: 59,
    alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 8, paddingHorizontal: 3,
    backgroundColor: colors.white, borderColor: colors.border, borderWidth: 1, borderRadius: 14 },
  categoryText: { textAlign: 'center', fontWeight: '700', fontSize: 12, color: colors.text },
  results: { gap: 7 },
}));
