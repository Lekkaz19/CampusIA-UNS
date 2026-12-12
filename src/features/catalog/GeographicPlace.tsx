import { GeographicMap } from '../map/GeographicMap';
import { IconAction, BottomSheet } from '../../shared/components/OverlayControls';
import { themed, useAppearance } from '../../shared/theme/AppearanceProvider';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { campusApi } from '../../shared/services/campus';
import type { Building, Room } from '../../shared/services/campus';
import { useCampusResource } from '../../shared/hooks/useCampusResource';
import { useScreenTiming } from '../../shared/hooks/useScreenTiming';
import { floorInventory } from './roomInventory';
import { campusIcon, roomVisual } from './campusCategories';
import { buildingEntry, entryAppearance, locationEntry, locationName, roomEntry } from './catalogEntry';
import { useCampus } from '../auth/session';
import { RequestFeedback } from './CatalogUI';
import { LocationNotices } from '../notices/NoticeDetails';
import { useCampusNotices } from '../notices/CampusNotices';
import { ActivityFeedback } from '../profile/ActivityFeedback';
import { placeHref } from '../../shared/components/CampusCards';
import { Button, Chip, Empty, Page, Row, Section, useCampusStyles, Tile } from '../../shared/components/CampusUI';


const locationsRequest = (_key: string, signal: AbortSignal) => campusApi.locations(signal);
const buildingsRequest = (key: string, signal: AbortSignal) => Promise.all(key.split(',').map(id => campusApi.building(Number(id), signal)));

export function GeographicPlace({ fid, buildingId, roomId }: {
  fid?: number; buildingId?: number; roomId?: number;
}) {
  const theme = useAppearance();
  const { tones } = theme;
  const local = localFor(theme);
  const styles = useCampusStyles();
  const { favorites, toggleFavorite, rememberCatalogPlace } = useCampus();
  const notices = useCampusNotices();
  const locationResource = useCampusResource(fid, campusApi.location);
  const buildingResource = useCampusResource(buildingId, campusApi.building);
  const location = locationResource.status === 'success' ? locationResource.data : undefined;
  const point = location?.geometria?.coordinates;
  const mapReveal = useMemo(() => point ? { position: point } : undefined, [point]);
  const building = buildingResource.status === 'success' ? buildingResource.data : undefined;
  const room = building?.ambientes.find(item => item.id === roomId);
  const buildings = useCampusResource(location?.edificios_ids.length ? location.edificios_ids.join(',') : undefined, buildingsRequest);
  const locations = useCampusResource(building?.edificio.ubicaciones_fid.length ? 'locations' : undefined, locationsRequest);
  const linked = locations.status === 'success' ? locations.data.filter(item => building?.edificio.ubicaciones_fid.includes(item.fid)) : [];
  const canonical = linked.length === 1 && linked[0].edificios_ids.length === 1 ? linked[0] : undefined;
  const entry = useMemo(() => location ? locationEntry(location)
    : building && (roomId === undefined || room) ? (room ? roomEntry(building.edificio, room) : canonical ? locationEntry(canonical) : buildingEntry(building.edificio))
      : undefined, [location, building, room, roomId, canonical]);
  useScreenTiming('Ficha · datos principales', !!entry);
  useFocusEffect(useCallback(() => {
    if (entry && locations.status !== 'loading') rememberCatalogPlace(entry);
  }, [entry, locations.status, rememberCatalogPlace]));

  if (!entry) return <Page header>
    <RequestFeedback resource={fid === undefined ? buildingResource : locationResource} label="Cargando ficha…" />
    {building && roomId !== undefined && <Empty title="Ambiente no encontrado"
      detail="El ambiente solicitado no forma parte del inventario de este edificio." />}
  </Page>;

  const appearance = entryAppearance(entry.type, entry.category);
  const icon = entry.type === 'ubicacion' ? campusIcon(entry.name, entry.category ?? '') : appearance.icon;
  const saved = favorites.includes(entry.key);
  const linkedPlaces = linked.filter(item => item.ruta_disponible);
  const linkedBuildings = buildings.status === 'success' ? buildings.data : [];
  const routeTo = (id: number) => router.push({ pathname: '/route/[id]', params: {
    id: 'u-' + id, ...(room ? { ficha: entry.key } : {}),
  } });

  return <Page header>
    <View style={[local.hero, { backgroundColor: tones[appearance.tone][1] }]}>
      <Tile icon={icon} tone={appearance.tone} solid />
      <View style={styles.fill}>
        <Text accessibilityRole="header" style={local.title}>{entry.name}</Text>
        <Text style={local.caption}>{entry.detail}</Text>
      </View>
      <IconAction label={saved ? 'Quitar de favoritos' : 'Guardar favorito'} icon={saved ? 'star' : 'star-outline'}
        selected={saved} disabled={locations.status === 'loading'} onPress={() => { void toggleFavorite(entry.key); }} />
    </View>
    <View style={styles.wrap}>
      {location && <Button label="Cómo llegar" icon="navigate-outline" compact disabled={!location.ruta_disponible}
        onPress={() => routeTo(location.fid)} />}
      {!location && linkedPlaces.length === 1 && <Button label="Cómo llegar" icon="navigate-outline" compact
        onPress={() => routeTo(linkedPlaces[0].fid)} />}
      {room && building && <Button label="Ver edificio" icon="business-outline" secondary compact
        onPress={() => router.dismissTo(placeHref(canonical ? 'u-' + canonical.fid : 'e-' + building.edificio.id))} />}
    </View>
    {location && mapReveal && <View style={local.mapPreview} pointerEvents="none"
      accessibilityLabel="Mapa de la ubicación">
      <GeographicMap locations={[location]} selected={location.fid} reveal={mapReveal} showControls={false} />
    </View>}
    <ActivityFeedback />
    {location && <LocationNotices fid={location.fid} notices={notices.locations[location.fid]} />}
    {!location && linked.filter(place => notices.locations[place.fid]?.total).map(place =>
      <LocationNotices key={place.fid} fid={place.fid} notices={notices.locations[place.fid]}
        scope={(room ? 'Ubicación vinculada al edificio · ' : '') + locationName(place)} />)}
    {location && <>
      <Text style={styles.meta}>{location.ruta_disponible ? 'Llegada aproximada. El acceso físico aún está por confirmar.'
        : 'Todavía no hay un recorrido peatonal para esta ubicación.'}</Text>
      <Section>Información</Section>
      <Row title={location.descripcion ?? 'Descripción por completar'} detail={location.referencia ?? undefined}
        icon="information-circle-outline" tone={appearance.tone} />
      {location.aliases.length > 0 && <Row title="También conocido como" detail={location.aliases.join(' · ')}
        icon="pricetag-outline" tone="navy" />}
      <RequestFeedback resource={buildings} label="Cargando edificios asociados…" />
      {linkedBuildings.length > 0 && <>
        {linkedBuildings.map(item => <View key={item.edificio.id} style={local.routeChoice}>
          {linkedBuildings.length > 1 && <Section>{item.edificio.nombre}</Section>}
          <RoomInventory building={item.edificio} rooms={item.ambientes} registeredFloors={item.pisos} />
        </View>)}
      </>}
    </>}
    {room && <>
      <Section>Información del ambiente</Section>
      <Row title={room.tipo ?? 'Tipo por confirmar'} detail={'Piso ' + room.piso}
        icon="information-circle-outline" tone="red" />
      {room.piso_simulado !== false && <Text style={styles.meta}>La ubicación interior de este ambiente está pendiente de validación.</Text>}
      {room.capacidad !== null && <Row title={'Capacidad registrada: ' + room.capacidad} icon="people-outline" tone="navy" />}
    </>}
    {building && <>
      {building.edificio.ubicaciones_fid.length ? <>
        <Text style={styles.meta}>La llegada al edificio es aproximada.</Text>
        <RequestFeedback resource={locations} label="Cargando opciones de llegada…" />
        {linkedPlaces.length > 1 && <Section>Elige el punto de llegada</Section>}
        {linkedPlaces.length > 1 && linkedPlaces.map(item => <Button key={item.fid} compact secondary
          label={item.nombre ?? 'Punto de llegada'} icon="navigate-outline" onPress={() => routeTo(item.fid)} />)}
        {locations.status === 'success' && !linkedPlaces.length &&
          <Empty title="Sin llegada disponible" detail="El catálogo no devolvió un punto de llegada." />}
      </> : <Empty title="Ubicación por confirmar"
        detail="El inventario está disponible. Aún falta registrar un punto de llegada para este edificio." />}
      {!room && <RoomInventory building={building.edificio} rooms={building.ambientes} registeredFloors={building.pisos} />}
    </>}
    <Button label="Preguntar a Mimi" icon="paw-outline" secondary compact
      onPress={() => router.navigate({ pathname: '/(tabs)/assistant', params: { question: '¿Dónde está ' + entry.name + '?' } })} />
  </Page>;
}

function RoomInventory({ building, rooms, registeredFloors }: { building: Building; rooms: Room[]; registeredFloors?: number[] }) {
  const theme = useAppearance();
  const { colors } = theme;
  const local = localFor(theme);
  const styles = useCampusStyles();
  const floors = useMemo(() => floorInventory(rooms, registeredFloors), [rooms, registeredFloors]);
  const [openFloor, setOpenFloor] = useState<number | null>(null);
  const [selectedRoom, setSelectedRoom] = useState<Room>();
  const { favorites, toggleFavorite, rememberCatalogPlace } = useCampus();
  const selected = selectedRoom ? roomEntry(building, selectedRoom) : undefined;
  return <>
    <Section>Pisos y ambientes</Section>
    <View style={local.metrics}>
      <InventoryMetric count={floors.length} label={registeredFloors ? 'Pisos registrados' : 'Pisos con ambientes'} icon="layers-outline" />
      <InventoryMetric count={rooms.length} label="Ambientes" icon="enter-outline" />
    </View>
    {floors.map(({ number, rooms: floorRooms }) => {
      const expanded = openFloor === number;
      const types = [...new Set(floorRooms.map(room => room.tipo ?? 'Otros ambientes'))];
      return <View key={number} style={local.floor}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
          style={({ pressed }) => [local.floorHeading, expanded && local.openFloor, pressed && styles.pressed]}
          onPress={() => setOpenFloor(expanded ? null : number)}>
          <Tile icon="layers-outline" tone="navy" />
          <View style={styles.fill}>
            <Text style={styles.rowTitle}>{'Piso ' + number}</Text>
            <Text style={styles.meta}>{floorRooms.length} {floorRooms.length === 1 ? 'ambiente' : 'ambientes'}</Text>
          </View>
          <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.navy} />
        </Pressable>
        {expanded && <View style={local.inventory}>
          {!floorRooms.length && <Text style={styles.meta}>Sin ambientes registrados en este piso.</Text>}
          {types.map(type => <RoomGroup key={type} type={type} onRoom={item => {
            rememberCatalogPlace(roomEntry(building, item)); setSelectedRoom(item);
          }} rooms={floorRooms.filter(room => (room.tipo ?? 'Otros ambientes') === type)} />)}
        </View>}
      </View>;
    })}
    {!floors.length && <Text style={styles.meta}>Sin pisos ni ambientes registrados.</Text>}
    {rooms.some(item => item.piso_simulado !== false) && <View style={local.note}>
      <Ionicons name="information-circle-outline" size={16} color={colors.muted} />
      <Text style={styles.meta}>Distribución interior referencial.</Text>
    </View>}
    <BottomSheet visible={!!selectedRoom} title={selectedRoom?.nombre ?? 'Ambiente'} onClose={() => setSelectedRoom(undefined)}>
      {selectedRoom && selected && <>
        <Row title={building.nombre} detail={'Piso ' + selectedRoom.piso + ' · ' + (selectedRoom.tipo ?? 'Ambiente')}
          {...roomVisual(selectedRoom.tipo)} />
        {selectedRoom.capacidad !== null && <Text style={styles.meta}>Capacidad registrada · {selectedRoom.capacidad}</Text>}
        <View style={styles.wrap}>
          <Chip label={favorites.includes(selected.key) ? 'Guardado' : 'Guardar favorito'} icon="star-outline"
            selected={favorites.includes(selected.key)} onPress={() => { void toggleFavorite(selected.key); }} />
          {building.ubicaciones_fid.map(fid => <RoomRoute key={fid} fid={fid} ficha={selected.key}
            multiple={building.ubicaciones_fid.length > 1} close={() => setSelectedRoom(undefined)} />)}
        </View>
        {!!building.ubicaciones_fid.length && <Text style={styles.meta}>La llegada es exterior y aproximada.</Text>}
        <ActivityFeedback />
        {!building.ubicaciones_fid.length && <Text style={styles.meta}>Este edificio aún no tiene un punto de llegada.</Text>}
      </>}
    </BottomSheet>
  </>;
}

function RoomRoute({ fid, ficha, close, multiple }: { fid: number; ficha: string; close: () => void; multiple: boolean }) {
  const result = useCampusResource(fid, campusApi.location);
  if (result.status !== 'success') return <RequestFeedback resource={result} label="Buscando acceso exterior…" />;
  if (!result.data.ruta_disponible) return null;
  return <Button label={multiple ? 'Ir a ' + (result.data.nombre ?? 'este acceso') : 'Cómo llegar'}
    icon="navigate-outline" compact onPress={() => {
      close();
      router.push({ pathname: '/route/[id]', params: { id: 'u-' + fid, ficha } });
    }} />;
}

function InventoryMetric({ count, label, icon }: { count: number; label: string; icon: 'layers-outline' | 'enter-outline' }) {
  const theme = useAppearance();
  const { colors } = theme;
  const local = localFor(theme);
  const styles = useCampusStyles();
  return <View style={local.metric}>
    <Ionicons name={icon} size={17} color={colors.navy} />
    <Text style={local.metricValue}>{count}</Text>
    <Text style={styles.meta}>{label}</Text>
  </View>;
}

function RoomGroup({ type, rooms, onRoom }: { type: string; rooms: Room[]; onRoom: (room: Room) => void }) {
  const theme = useAppearance();
  const { tones, colors } = theme;
  const local = localFor(theme);
  const styles = useCampusStyles();
  const [limit, setLimit] = useState(6);
  return <View>
    <Text accessibilityRole="header" style={local.groupLabel}>{type}</Text>
    {rooms.slice(0, limit).map((room, index) => {
      const visual = roomVisual(room.tipo);
      const [ink, tint] = tones[visual.tone ?? 'navy'];
      return <Pressable key={room.id} accessibilityRole="button" onPress={() => onRoom(room)}
        style={({ pressed }) => [local.room, index > 0 && local.divider, pressed && styles.pressed]}>
        <View style={[local.roomIcon, { backgroundColor: tint }]}>
          <Ionicons name={visual.icon} size={17} color={ink} />
        </View>
        <Text style={[styles.rowTitle, styles.fill]}>{room.nombre}</Text>
        <Ionicons name="chevron-forward" size={17} color={colors.muted} />
      </Pressable>;
    })}
    {rooms.length > limit && <Button label="Ver más ambientes" compact secondary onPress={() => setLimit(value => value + 6)} />}
  </View>;
}

const localFor = themed(({ colors }) => StyleSheet.create({
  mapPreview: { height: 144, borderRadius: 13, overflow: 'hidden' },
  hero: { borderRadius: 18, padding: 13, gap: 10, flexDirection: 'row', alignItems: 'flex-start' },
  title: { color: colors.text, fontSize: 22, fontWeight: '900', letterSpacing: -0.3 },
  caption: { color: colors.muted, fontWeight: '700', fontSize: 13, marginTop: 4 },
  routeChoice: { gap: 7 },
  metrics: { flexDirection: 'row', gap: 8 },
  metric: { flex: 1, gap: 3, borderRadius: 11, backgroundColor: colors.elevated, padding: 10 },
  metricValue: { fontSize: 19, fontWeight: '800', color: colors.navy },
  floor: { backgroundColor: colors.white, borderRadius: 13, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  floorHeading: { flexDirection: 'row', gap: 10, alignItems: 'center', padding: 9, minHeight: 49 },
  openFloor: { backgroundColor: colors.elevated },
  inventory: { paddingHorizontal: 10, paddingVertical: 5, gap: 7, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  groupLabel: { color: colors.muted, fontWeight: '700', paddingTop: 6, fontSize: 12 },
  room: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 46, paddingVertical: 5 },
  roomIcon: { width: 29, height: 29, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  note: { flexDirection: 'row', alignItems: 'center', gap: 5 },
}));
