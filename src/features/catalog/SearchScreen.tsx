import { themed, useAppearance } from '../../shared/theme/AppearanceProvider';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { catalogApi } from './catalogService';
import type { EntityType } from '../../shared/services/campus';
import { useCampusResource } from '../../shared/hooks/useCampusResource';
import { useCampusSearch } from './useCampusSearch';
import { distinctCatalogResults } from '../map/mapSearch';
import { useScreenTiming } from '../../shared/hooks/useScreenTiming';
import { CatalogCard, RequestFeedback } from './CatalogUI';
import { placeHref } from '../../shared/components/CampusCards';
import { Button, Chip, Empty, Page, Row, ScreenHeading, Section, useCampusStyles } from '../../shared/components/CampusUI';

import { FilterOptions, FilterSheet } from './FilterSheet';
import { SearchBar } from '../../shared/components/OverlayControls';
import { categoryGroups, searchGroupVisual } from './campusCategories';
import type { SearchGroup } from './campusCategories';
import { locationEntry, searchEntry } from './catalogEntry';
import type { CatalogEntry } from './catalogEntry';
import { useCampus } from '../auth/session';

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
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<SearchGroup>();
  const [limit, setLimit] = useState(18);
  const term = query.trim();
  const requestKey = term || group ? JSON.stringify([term, group ?? null, limit]) : undefined;
  const quick = useCampusResource(!requestKey ? 'locations' : undefined, locationsRequest);
  const search = useCampusSearch(query, group, limit);
  useScreenTiming('Buscar · inicio', quick.status === 'success');
  const selectedGroup = categoryGroups.find(item => item.id === group);
  const favoritesHere = favorites.flatMap(id => catalogEntries[id] ? [catalogEntries[id]] : []).slice(0, 4);
  const results = search.status === 'success' ? search.data : [];
  const available = distinctCatalogResults(results).map(result => ({ result, entry: searchEntry(result) }));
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
    <ScreenHeading title="Buscar en el campus">
      <FilterSheet<SearchGroup | undefined> iconOnly showSummary={false} value={group} defaults={undefined}
        summary={selectedGroup ? [selectedGroup.label] : []} onApply={value => { setGroup(value); setLimit(18); }}>
        {(draft, set) => <><Section>Categoría</Section>
          <FilterOptions options={[undefined, ...categoryGroups.map(item => item.id)]} value={draft} onChange={set} appearance={searchGroupVisual}
            label={id => categoryGroups.find(item => item.id === id)?.label ?? 'Todas las categorías'} />
        </>}
      </FilterSheet>
    </ScreenHeading>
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
    <Row compact title="Cerca de mí" icon="locate-outline" tone="navy"
      onPress={() => router.push({ pathname: '/nearby', params: { entrada: 'buscar' } })} />
    {selectedGroup && <View style={styles.wrap}><Chip label={selectedGroup.label} icon="close-outline"
      onPress={() => { setGroup(undefined); setLimit(18); }} /></View>}

    {!requestKey && <>
      <Section>Explora por categoría</Section>
      <View style={local.grid}>
        {categoryGroups.map(item => <Pressable key={item.id} accessibilityRole="button"
          style={({ pressed }) => [local.category, pressed && styles.pressed]}
          onPress={() => { setGroup(item.id); setLimit(18); }}>
          <Ionicons name={item.icon} size={19} color={colors.accent} />
          <Text style={local.categoryText}>{item.label}</Text>
        </Pressable>)}
      </View>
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
      {groupNames.map(({ key, title }) => {
        const matches = entries.filter(item => item.type === key);
        return matches.length ? <View style={local.results} key={key}>
          <Section>{title}</Section>
          {available.filter(item => item.entry.type === key).map(({ entry, result }) => {
            const fid = result?.ubicaciones_fid.length === 1 ? result.ubicaciones_fid[0] : undefined;
            return <View key={entry.key} style={{ gap: 4, alignItems: 'stretch' }}>
              <CatalogCard entry={entry} onPress={() => open(entry)} />
              {fid !== undefined && <View style={styles.wrap}><Chip label="Cómo llegar" icon="navigate-outline"
                onPress={() => {
                  rememberQuery(term);
                  router.push({ pathname: '/route/[id]', params: { id: 'u-' + fid,
                    ...(entry.type === 'ambiente' ? { ficha: entry.key } : {}) } });
                }} /></View>}
            </View>;
          })}
        </View> : null;
      })}
      {results.length === limit && limit < 90 && <Button label="Ver más resultados" compact secondary
        onPress={() => setLimit(value => value + 18)} />}
    </> : <Empty title="Sin resultados" detail="Prueba otro nombre o busca por un código de aula." icon="search-outline">
      <Button label="Preguntar a Mimi" icon="paw-outline" compact secondary
        onPress={() => router.navigate({ pathname: '/chat', params: { question: term } })} />
    </Empty>)}
  </Page>;
}

const localFor = themed(({ colors }) => StyleSheet.create({
  input: { flex: 1, minHeight: 48, color: colors.text, fontSize: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  category: { flexBasis: '22%', flexGrow: 1, minWidth: 72, maxWidth: 160, minHeight: 59,
    alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 8, paddingHorizontal: 3,
    backgroundColor: colors.white, borderColor: colors.border, borderWidth: 1, borderRadius: 14 },
  categoryText: { textAlign: 'center', fontWeight: '700', fontSize: 12, color: colors.text },
  results: { gap: 7 },
}));
