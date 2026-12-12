import { useAppearance } from '../../shared/theme/AppearanceProvider';
import { useCampusDialog } from '../../shared/components/CampusDialog';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Text, TextInput } from 'react-native';
import type { ActivityRoute, NavigationHistory } from '../../shared/services/account';
import { campusApi } from '../../shared/services/campus';
import { useCampusResource } from '../../shared/hooks/useCampusResource';
import { ActivityFeedback } from './ActivityFeedback';
import { placeHref } from '../../shared/components/CampusCards';
import { Button, Empty, Page, Row, Section, useCampusStyles } from '../../shared/components/CampusUI';

import { RequestFeedback } from '../catalog/CatalogUI';
import { FilterOptions, FilterSheet } from '../catalog/FilterSheet';
import { BottomSheet, SearchBar } from '../../shared/components/OverlayControls';
import { TextAction } from '../../shared/components/WorkspaceUI';
import { normalize } from '../catalog/campus';
import { allOptionsVisual } from '../catalog/campusCategories';
import { buildingIds, entryAppearance, locationId, locationName, type CatalogEntry } from '../catalog/catalogEntry';
import { limaLabel } from '../../shared/utils/limaTime';
import { resolveEntry, useCampus } from '../auth/session';

const navigationLabels = { iniciada:'Navegación iniciada', llegada_aproximada:'Navegación completada · Llegada aproximada',
  finalizada:'Finalizada manualmente', cancelada:'Navegación cancelada' } as const;
const typeLabels = { Todos: 'Todos', ubicacion: 'Lugares', edificio: 'Edificios', ambiente: 'Ambientes' };
const types = ['Todos', 'ubicacion', 'edificio', 'ambiente'] as const;

function FavoriteActions({ entry, close, remove }: { entry: CatalogEntry; close: () => void; remove: () => void }) {
  const ref = buildingIds(entry.key);
  const building = useCampusResource(ref?.building, campusApi.building);
  const fid = locationId(entry.key);
  const ids = fid ? [fid] : building.status === 'success' ? building.data.edificio.ubicaciones_fid : [];
  const points = useCampusResource(ids.length ? ids.join(',') : undefined, loadPoints);
  return <>
    <Button label="Ver ficha" secondary onPress={() => { close(); router.push(placeHref(entry.key)); }} />
    <RequestFeedback resource={building} label="Consultando edificio…" />
    <RequestFeedback resource={points} label="Consultando puntos de llegada…" />
    {points.status === 'success' && points.data.filter(item => item.ruta_disponible).map(item =>
      <Button key={item.fid} label={ids.length > 1 ? 'Ir a ' + locationName(item) : 'Cómo llegar'} icon="navigate-outline"
        onPress={() => {
          close(); router.push({ pathname: '/route/[id]', params: { id: 'u-' + item.fid, ...(ref?.room ? { ficha: entry.key } : {}) } });
        }} />)}
    <TextAction label="Quitar favorito" onPress={remove} />
  </>;
}

const loadPoints = (key: string, signal: AbortSignal) => Promise.all(key.split(',').map(id => campusApi.location(Number(id), signal)));

async function loadCatalog(key: string, signal: AbortSignal) {
  const ids = JSON.parse(key) as string[];
  const entries: Record<string, CatalogEntry> = {};
  for (let index = 0; index < ids.length && !signal.aborted; index += 5) {
    const batch = ids.slice(index, index + 5);
    const records = await Promise.allSettled(batch.map(ficha => resolveEntry(ficha, signal)));
    records.forEach((record, offset) => {
      if (record.status === 'fulfilled' && record.value) entries[batch[offset]] = record.value;
    });
  }
  return entries;
}

export default function ActivityScreen() {
  const { colors } = useAppearance();
  const styles = useCampusStyles();
  const showDialog = useCampusDialog();
  const { section } = useLocalSearchParams<{ section: string }>();
  const { activity, catalogEntries: remembered, favorites, recentEntries, routeEntries, navigationEntries, toggleFavorite } = useCampus();
  const [query, setQuery] = useState('');
  const [type, setType] = useState<typeof types[number]>('Todos');
  const [selected, setSelected] = useState<string>();
  const [selectedNavigation, setSelectedNavigation] = useState<NavigationHistory>();
  const [selectedRoute, setSelectedRoute] = useState<ActivityRoute>();
  const isRoutes = section === 'routes';
  const isFavorites = section === 'favorites';
  const title = isRoutes ? 'Mis rutas' : isFavorites ? 'Favoritos' : 'Recientes';
  const saved = isFavorites ? favorites.map(ficha => ({ ficha, consultado: '' })) : recentEntries;
  const catalog = useCampusResource(!isRoutes && saved.length ? JSON.stringify(saved.map(item => item.ficha)) : undefined, loadCatalog);
  const catalogEntries = catalog.status === 'success' ? { ...remembered, ...catalog.data } : remembered;
  const items = saved.filter(({ ficha }) => {
    const entry = catalogEntries[ficha];
    return (type === 'Todos' || entry?.type === type) && normalize(entry?.name ?? ficha).includes(normalize(query));
  });

  return <Page header title={title}>
    <ActivityFeedback />
    <RequestFeedback resource={catalog} label="Consultando nombres del catálogo…" />
    {!activity.loaded && !activity.problem && <ActivityIndicator color={colors.red} />}
    {!isFavorites && !isRoutes && !!recentEntries.length && <TextAction label="Limpiar recientes" onPress={() => showDialog(
      'Limpiar recientes', 'Se quitarán las fichas consultadas de esta lista.', [
        { text: 'Cancelar', style: 'cancel' }, { text: 'Limpiar', onPress: () => activity.deleteRecent() },
      ])} />}
    {isFavorites && (favorites.length >= 6 || query || type !== 'Todos') && <>
      <SearchBar><TextInput style={{ flex: 1, minHeight: 44, color: colors.text }} accessibilityLabel="Buscar favoritos"
        placeholder="Buscar favoritos" placeholderTextColor={colors.muted} value={query} onChangeText={setQuery} /></SearchBar>
      <FilterSheet<typeof types[number]> value={type} defaults="Todos" onApply={setType}
        summary={type === 'Todos' ? [] : [typeLabels[type]]}>
        {(draft, set) => <><Section>Tipo de ficha</Section>
          <FilterOptions options={types} value={draft} onChange={set} label={value => typeLabels[value]}
            appearance={value => value === 'Todos' ? allOptionsVisual : entryAppearance(value)} />
        </>}
      </FilterSheet>
    </>}
    {activity.loaded && catalog.status !== 'loading' && !(isRoutes ? routeEntries.length + navigationEntries.length : items.length) && <Empty title="Sin registros"
      detail={query || type !== 'Todos' ? 'Prueba otros filtros.' : 'La actividad aparecerá aquí cuando explores el campus.'} />}
    {!isRoutes && items.map(({ ficha, consultado }) => <Row key={ficha} title={catalogEntries[ficha]?.name ?? 'Ficha del campus'}
      detail={consultado ? limaLabel(new Date(consultado)) : catalogEntries[ficha]?.detail}
      icon={isFavorites ? 'star-outline' : 'time-outline'} onPress={() => setSelected(ficha)} />)}
    {isRoutes && !!navigationEntries.length && <Section>Navegaciones</Section>}
    {isRoutes && navigationEntries.map(item => <Row key={item.id} title={item.nombre ?? 'Destino del campus'}
      icon="walk-outline" detail={navigationLabels[item.estado] + '\n' + limaLabel(new Date(item.inicio))}
      onPress={() => setSelectedNavigation(item)} />)}
    {isRoutes && !!routeEntries.length && <Section>Consultas y vistas previas</Section>}
    {isRoutes && routeEntries.map(route => <Row key={route.origen + ':' + route.destino} title={route.nombre ?? 'Destino del campus'}
      detail={[route.origen === null ? 'Origen GPS' : route.origen_nombre && 'Desde ' + route.origen_nombre, limaLabel(new Date(route.usado)),
        route.tipo === 'vista_previa' ? 'Vista previa' : 'Consulta anterior',
        route.distancia_m == null ? 'Distancia sin registrar' : (route.origen === null ? 'Aprox. ' : '') + route.distancia_m.toLocaleString('es-PE') + ' m'].filter(Boolean).join('\n')}
      icon="navigate-outline" onPress={() => setSelectedRoute(route)} />)}
    <BottomSheet visible={!!selectedNavigation} title={selectedNavigation?.nombre ?? 'Navegación'}
      onClose={() => setSelectedNavigation(undefined)}>
      {selectedNavigation && <>
        <Text style={styles.rowTitle}>{navigationLabels[selectedNavigation.estado]}</Text>
        <Text style={styles.meta}>{limaLabel(new Date(selectedNavigation.inicio))}</Text>
        {selectedNavigation.distancia_aprox_m !== null && <Text style={styles.meta}>Distancia estimada · {selectedNavigation.distancia_aprox_m} m</Text>}
        {selectedNavigation.segundos_activos !== null && <Text style={styles.meta}>Tiempo activo · {Math.floor(selectedNavigation.segundos_activos/60)} min {selectedNavigation.segundos_activos%60} s</Text>}
        <Button label="Calcular una nueva ruta" icon="navigate-outline" onPress={() => {
          setSelectedNavigation(undefined);
          router.push({ pathname:'/route/[id]',params:{ id:'u-'+selectedNavigation.destino,automatico:'1' } });
        }} />
      </>}
    </BottomSheet>
    <BottomSheet visible={!!selectedRoute} title={selectedRoute?.nombre ?? 'Recorrido'} onClose={() => setSelectedRoute(undefined)}>
      {selectedRoute && <>
        {selectedRoute.origen === null && <Text style={styles.meta}>Se calculará un recorrido nuevo desde tu ubicación actual o desde el punto manual que elijas.</Text>}
        <Button label="Consultar ruta" icon="navigate-outline" onPress={() => {
          setSelectedRoute(undefined);
          router.push({ pathname: '/route/[id]', params: {
            id: 'u-' + selectedRoute.destino, ...(selectedRoute.origen === null ? { automatico: '1' } : { origen: String(selectedRoute.origen) }),
          } });
        }} />
        <TextAction label="Quitar del historial" onPress={() => showDialog('Quitar ruta', 'Se quitará del historial.', [
          { text: 'Cancelar', style: 'cancel' }, { text: 'Quitar', onPress: () => {
            activity.deleteRoute(selectedRoute); setSelectedRoute(undefined);
          } },
        ])} />
      </>}
    </BottomSheet>
    <BottomSheet visible={!!selected} title={selected ? catalogEntries[selected]?.name ?? 'Ficha del campus' : 'Actividad'}
      onClose={() => setSelected(undefined)}>
      {selected && (isFavorites && catalogEntries[selected] ? <FavoriteActions entry={catalogEntries[selected]}
        close={() => setSelected(undefined)} remove={() => { toggleFavorite(selected); setSelected(undefined); }} /> : <>
        <Button label="Ver ficha" onPress={() => { router.push(placeHref(selected)); setSelected(undefined); }} />
        <TextAction label={isFavorites ? 'Quitar favorito' : 'Quitar de recientes'} onPress={() => {
          if (isFavorites) toggleFavorite(selected); else activity.deleteRecent(selected);
          setSelected(undefined);
        }} />
      </>)}
    </BottomSheet>
  </Page>;
}
