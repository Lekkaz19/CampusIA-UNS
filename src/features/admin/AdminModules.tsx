import { useAppearance } from '../../shared/theme/AppearanceProvider';
import { useCampusDialog } from '../../shared/components/CampusDialog';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, Text, TextInput, View } from 'react-native';
import { accountApi } from '../../shared/services/account';
import type { Account, AccountRole } from '../../shared/services/account';
import { adminApi } from './admin';
import type { Audit } from './admin';
import { campusApi } from '../../shared/services/campus';
import type { Location } from '../../shared/services/campus';
import { useCampusResource } from '../../shared/hooks/useCampusResource';
import { locationName } from '../catalog/catalogEntry';
import { normalize } from '../catalog/campus';
import { RequestFeedback } from '../catalog/CatalogUI';
import { Button, Chip, Empty, Page, Row, Section, useCampusStyles } from '../../shared/components/CampusUI';

import { BottomSheet, SearchControls } from '../../shared/components/OverlayControls';
import { accountRoleLabels } from '../auth/accountLabels';
import { allOptionsVisual, campusCategoryVisual } from '../catalog/campusCategories';
import { FilterOptions, FilterSheet, FilterToggle, type SelectionVisual } from '../catalog/FilterSheet';
import { LocationEditor } from './LocationEditor';
import { LimaDatePicker } from '../../shared/components/LimaDatePicker';
import { ModuleCard, Surface } from '../../shared/components/WorkspaceUI';

const roles = ['todos','miembro','empleado','administrador'] as const;
const roleVisual: Record<AccountRole, SelectionVisual> = {
  miembro: { icon: 'school-outline', tone: 'navy' },
  empleado: { icon: 'briefcase-outline', tone: 'navy' },
  administrador: { icon: 'shield-checkmark-outline', tone: 'red' },
};
const auditVisual: Record<string, SelectionVisual> = {
  Todas: allOptionsVisual, Cuentas: { icon: 'people-outline' },
  Avisos: { icon: 'megaphone-outline', tone: 'green' },
  Ubicaciones: { icon: 'location-outline', tone: 'green' },
};

const PAGE = 12;
const countLabel = (count: number, singular: string, plural: string) => count + ' ' + (count === 1 ? singular : plural);
const gridStyle = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } as const;
const gridCell = { flexBasis: '48%', flexGrow: 1, maxWidth: '49%' } as const;
function ExplorationBack({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useAppearance();
  return <Pressable accessibilityRole="button" accessibilityLabel={'Volver a ' + label} onPress={onPress}
    style={{ alignSelf: 'flex-start', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
    <Ionicons name="arrow-back-outline" size={16} color={colors.accent} />
    <Ionicons name="grid-outline" size={16} color={colors.accent} />
    <Text style={{ color: colors.accent, fontWeight: '700' }}>{label}</Text>
  </Pressable>;
}
function useAdminField() { const { colors } = useAppearance(); return { style: useCampusStyles().input, placeholderTextColor: colors.muted }; }
const dateLabel = (value: string) => new Date(value).toLocaleString('es-PE',
  { timeZone: 'America/Lima', dateStyle: 'medium', timeStyle: 'short' });
function errorText(value: unknown) {
  return value instanceof Error ? value.message : 'No se pudo completar la operación.';
}
function ErrorText({ value }: { value: string }) {
  const { colors } = useAppearance();
  return value ? <Text accessibilityLiveRegion="polite" style={{ color: colors.red }}>{value}</Text> : null;
}
const operations: Record<string,string> = {
  'cuenta.actualizar': 'Se actualizaron los permisos o el estado de una cuenta',
  'ubicacion.texto': 'Se editaron los textos de una ubicación',
  'aviso.crear': 'Se creó un borrador', 'aviso.editar': 'Se editó un aviso',
  'aviso.publicado': 'Se publicó o programó un aviso', 'aviso.retirado': 'Se retiró un aviso',
};
export function AuditRow({ item, grouped = false }: { item: Audit; grouped?: boolean }) {
  return <Row grouped={grouped} compact={grouped} icon="time-outline" title={operations[item.operacion] ?? 'Operación administrativa'}
    detail={[item.responsable, item.entidad, dateLabel(item.fecha), item.resultado].filter(Boolean).join(' · ')} />;
}
function UsersPageKey(key: string, signal: AbortSignal) {
  const [token, query] = JSON.parse(key) as [string,string];
  return adminApi.users(new URLSearchParams(query), token, signal);
}
export function UsersModule({ token, self }: { token: string; self: string }) {
  const field = useAdminField();
  const { colors } = useAppearance();
  const styles = useCampusStyles();
  const showDialog = useCampusDialog();
  const [query, setQuery] = useState('');
  const defaults = { role: 'todos' as typeof roles[number], state: 'todos' as 'todos'|'activo'|'inactivo', tests: false };
  const [filters, setFilters] = useState(defaults);
  const [browseUsers, setBrowseUsers] = useState(false);
  const { role, state, tests } = filters;
  const [ordering, setOrdering] = useState(false);
  const [order, setOrder] = useState<'reciente'|'nombre'>('reciente');
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<(Account & { creado: string; prueba: boolean })>();
  const [draft, setDraft] = useState<AccountRole>('miembro');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = new URLSearchParams({ q: query, estado: state, orden: order, pruebas: String(tests),
    offset: String(offset), limite: String(PAGE), ...(role === 'todos' ? {} : { rol: role }) });
  const showingUsers = browseUsers || !!query.trim();
  const data = useCampusResource(showingUsers ? JSON.stringify([token, request.toString()]) : undefined, UsersPageKey, query ? 240 : 0);
  function selectRole(value: typeof role) {
    setBrowseUsers(true); setFilters(previous => ({ ...previous, role: value })); setOffset(0);
  }
  function confirm(active: boolean, newRole: AccountRole) {
    if (!selected || busy || selected.id === self) return;
    showDialog(active !== selected.activo ? (active ? 'Activar cuenta' : 'Desactivar cuenta') : 'Cambiar rol', selected.nombre + ' · ' + accountRoleLabels[newRole] + ' · ' + (active ? 'activa' : 'inactiva') +
      '. Sus sesiones vigentes se cerrarán.', [{ text: 'Cancelar', style: 'cancel' }, {
        text: active !== selected.activo ? (active ? 'Activar' : 'Desactivar') : 'Cambiar rol',
        style: !active && active !== selected.activo ? 'destructive' : 'default', onPress: () => {
          setBusy(true); setError('');
          void accountApi.updateUser(token, selected.id, newRole, active).then(() => {
            setSelected(undefined); data.retry();
          }).catch(failure => setError(errorText(failure))).finally(() => setBusy(false));
        },
      }]);
  }
  return <Page header>
    <SearchControls field={<TextInput {...field} style={[field.style, { flex: 1, minHeight: 44, borderWidth: 0 }]} placeholder="Nombre o correo" accessibilityLabel="Buscar usuarios"
        value={query} maxLength={120} onChangeText={value => { setQuery(value); setOffset(0); }} />} action={showingUsers && <FilterSheet iconOnly showSummary={false}
        value={{ state, tests }} defaults={{ state: defaults.state, tests: defaults.tests }}
        onApply={value => { setFilters(previous => ({ ...previous, ...value })); setOffset(0); }}
        summary={[state !== 'todos' ? state : '', tests ? 'Incluye cuentas automatizadas' : ''].filter(Boolean)}>
        {(draft, set) => <>
          <Section>Estado</Section>
          <FilterOptions options={['todos', 'activo', 'inactivo'] as const} value={draft.state}
            label={value => ({ todos: 'Todos', activo: 'Activos', inactivo: 'Inactivos' })[value]}
            appearance={value => ({ icon: value === 'activo' ? 'checkmark-circle-outline' : value === 'inactivo' ? 'pause-circle-outline' : 'options-outline' })}
            onChange={state => set({ ...draft, state })} />
          <FilterToggle label="Incluir cuentas automatizadas" appearance={{ icon: 'flask-outline', tone: 'amber' }}
            value={draft.tests} onChange={tests => set({ ...draft, tests })} />
        </>}
      </FilterSheet>} />
    {!showingUsers ? <>
      <Section>Explorar por rol</Section>
      <View style={gridStyle}>
        {roles.map(value => <View key={value} style={gridCell}>
          <ModuleCard title={value === 'todos' ? 'Ver todos' : { miembro: 'Miembros', empleado: 'Empleados', administrador: 'Administradores' }[value]}
            icon={value === 'todos' ? 'list-outline' : roleVisual[value].icon}
            tone={value === 'todos' ? 'navy' : roleVisual[value].tone ?? 'navy'} onPress={() => selectRole(value)} />
        </View>)}
      </View>
    </> : <>
      <ExplorationBack label="Roles" onPress={() => { setBrowseUsers(false); setQuery(''); setFilters(defaults); setOffset(0); }} />
      <Section>{role === 'todos' ? 'Todos los usuarios' : accountRoleLabels[role]}</Section>
    </>}
    {showingUsers && <View style={[styles.wrap, { alignItems: 'center', justifyContent: 'space-between' }]}>
      <View style={styles.fill}>{data.status === 'success' &&
        <Text style={styles.meta}>{countLabel(data.data.total, 'resultado', 'resultados')}</Text>}</View>
      <Chip label="Ordenar" icon="swap-vertical-outline" onPress={() => setOrdering(true)} />
    </View>}
    <BottomSheet compact visible={ordering} title="Ordenar usuarios" onClose={() => setOrdering(false)}>
      <FilterOptions options={['reciente', 'nombre'] as const} value={order}
        label={value => value === 'reciente' ? 'Más recientes' : 'Por nombre'}
        appearance={value => ({ icon: value === 'reciente' ? 'time-outline' : 'text-outline' })}
        onChange={value => { setOrder(value); setOffset(0); setOrdering(false); }} />
    </BottomSheet>
    <RequestFeedback resource={data} label="Cargando usuarios…" />
    {data.status === 'success' && <>
      {!data.data.items.length && <Empty title="Sin usuarios" detail="Ajusta los filtros de búsqueda." />}
      <Surface grouped>{data.data.items.map(user => <Row grouped compact key={user.id} title={user.nombre}
        detail={user.correo + '\n' + accountRoleLabels[user.rol] + (user.prueba ? ' · QA' : '')}
        {...roleVisual[user.rol]}
        end={<View style={{ alignItems: 'flex-end', gap: 4 }}>
          <Text style={{ color: user.activo ? colors.green : colors.muted, fontSize: 12, fontWeight: '700' }}>
            {user.activo ? 'Activa' : 'Inactiva'}
          </Text>
          <Ionicons name="ellipsis-horizontal" size={18} color={colors.muted} />
        </View>} onPress={() => { setDraft(user.rol); setSelected(user); setError(''); }} />)}
      </Surface>
      <View style={styles.wrap}>
        {offset > 0 && <Button label="Anterior" compact secondary onPress={() => setOffset(Math.max(0, offset - PAGE))} />}
        {offset + PAGE < data.data.total && <Button label="Siguiente" compact secondary onPress={() => setOffset(offset + PAGE)} />}
      </View>
    </>}
    <BottomSheet visible={!!selected} title={selected?.nombre ?? 'Usuario'} onClose={() => { if (!busy) setSelected(undefined); }}>
      {selected && <>
        <Row title={selected.correo} detail={'Registro: ' + dateLabel(selected.creado)} icon="mail-outline" />
        <Text style={styles.meta}>{accountRoleLabels[selected.rol]} · {selected.activo ? 'Activa' : 'Inactiva'} · {selected.verificado ? 'Correo verificado' : 'Verificación institucional pendiente'}</Text>
        <ErrorText value={error} />
        {selected.id !== self && <>
          <Section>Cambiar rol</Section>
          <FilterOptions options={roles.slice(1) as AccountRole[]} value={draft} onChange={setDraft} label={value => accountRoleLabels[value]} appearance={value => roleVisual[value]} />
          <View style={styles.wrap}>
            <Button label="Guardar rol" compact disabled={busy || draft === selected.rol} onPress={() => confirm(selected.activo, draft)} />
            <Button compact secondary disabled={busy} label={selected.activo ? 'Desactivar cuenta' : 'Activar cuenta'}
              onPress={() => confirm(!selected.activo, selected.rol)} />
          </View>
        </>}
      </>}
    </BottomSheet>
  </Page>;
}

const locationsRequest = (_key: string, signal: AbortSignal) => campusApi.locations(signal);
const buildingsRequest = (_key: string, signal: AbortSignal) => campusApi.buildings(signal);
export function LocationsModule({ token }: { token: string }) {
  const { colors } = useAppearance();
  const styles = useCampusStyles();
  const data = useCampusResource('locations', locationsRequest);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>();
  const [limit, setLimit] = useState(PAGE);
  const [selected, setSelected] = useState<Location>();
  const [saved, setSaved] = useState(false);
  const [updated, setUpdated] = useState<Record<number, Location>>({});
  const places = data.status === 'success' ? data.data.map(item => updated[item.fid] ?? item) : [];
  const counts = new Map<string, number>();
  for (const place of places) if (place.categoria) counts.set(place.categoria, (counts.get(place.categoria) ?? 0) + 1);
  const categories = [...counts.keys()].sort((a, b) => a.localeCompare(b, 'es'));
  const term = normalize(query);
  const browsing = !!term || category !== undefined;
  const visible = places.filter(item => (!category || category === 'Todas' || category === item.categoria) &&
    [locationName(item), ...item.aliases].some(value => normalize(value).includes(term)));
  return <Page header>
    <SearchControls field={<TextInput placeholderTextColor={colors.muted} style={{ flex: 1, minHeight: 44, color: colors.text }}
      placeholder="Buscar ubicación o alias" accessibilityLabel="Buscar ubicación"
      value={query} onChangeText={value => { setQuery(value); setLimit(PAGE); }} />} action={null} />
    {browsing && <ExplorationBack label="Categorías" onPress={() => { setCategory(undefined); setQuery(''); setLimit(PAGE); }} />}
    {data.status === 'success' && !browsing && <>
      <Section>{countLabel(places.length, 'ubicación', 'ubicaciones')} · Explorar por categoría</Section>
      <View style={gridStyle}>
        {categories.map(value => {
          const visual = campusCategoryVisual(value);
          return <View key={value} style={gridCell}><ModuleCard title={value} icon={visual.icon} tone={visual.tone ?? 'navy'}
            detail={countLabel(counts.get(value) ?? 0, 'lugar', 'lugares')}
            onPress={() => { setCategory(value); setLimit(PAGE); }} /></View>;
        })}
        <View style={gridCell}><ModuleCard title="Ver todas las ubicaciones" icon="list-outline" tone="navy" onPress={() => setCategory('Todas')} /></View>
      </View>
    </>}
    {data.status === 'success' && browsing && <Text style={styles.meta}>
      {category ?? 'Búsqueda global'} · {countLabel(visible.length, 'resultado', 'resultados')}
    </Text>}
    {saved && <Text accessibilityLiveRegion="polite" style={{ color: colors.green }}>Cambios guardados.</Text>}
    <RequestFeedback resource={data} label="Cargando ubicaciones…" />
    {browsing && <>
    {data.status === 'success' && !visible.length && <Empty title="Sin ubicaciones" detail="Cambia el filtro o la búsqueda." />}
    <Surface grouped>{visible.slice(0, limit).map(item => <Row grouped compact key={item.fid} title={locationName(item)} detail={item.categoria ?? undefined}
      {...campusCategoryVisual(item.categoria ?? undefined)} onPress={() => { setSaved(false); setSelected(item); }} />)}</Surface>
    {visible.length > limit && <Button label="Ver más" compact secondary onPress={() => setLimit(value => value + PAGE)} />}
    </>}
    {selected && <LocationEditor key={selected.fid} fid={selected.fid} token={token} onClose={() => setSelected(undefined)}
      onSaved={texts => {
        setUpdated(items => ({ ...items, [selected.fid]: { ...selected, ...texts } }));
        setSaved(true);
        setSelected(undefined);
      }} />}
  </Page>;
}

function buildingGroup(name: string) {
  const title = normalize(name);
  if (/^pabellon\b/.test(title)) return 'Pabellones';
  if (/^centro\b/.test(title)) return 'Centros';
  if (/^taller\b/.test(title)) return 'Talleres';
  if (/^facultad\b/.test(title)) return 'Facultades';
  return 'Otros edificios';
}

export function BuildingsModule() {
  const field = useAdminField();
  const styles = useCampusStyles();
  const data = useCampusResource('buildings', buildingsRequest);
  const [query, setQuery] = useState('');
  const options = ['Todos', 'Con ubicación', 'Sin ubicación'] as const;
  const [coverage, setCoverage] = useState<typeof options[number]>('Todos');
  const [group, setGroup] = useState<string>();
  const buildings = data.status === 'success' ? data.data : [];
  const term = normalize(query);
  const browsing = !!term || group !== undefined || coverage !== 'Todos';
  const groupCounts = new Map<string, number>();
  for (const item of buildings) {
    const name = buildingGroup(item.nombre);
    groupCounts.set(name, (groupCounts.get(name) ?? 0) + 1);
  }
  const filtered = buildings.filter(item => normalize(item.nombre).includes(term) &&
    (!group || group === 'Todos' || group === buildingGroup(item.nombre)) &&
    (coverage === 'Todos' || (coverage === 'Con ubicación') === !!item.ubicaciones_fid.length));
  return <Page header>
    <SearchControls field={<TextInput {...field} style={[field.style, { flex: 1, borderWidth: 0 }]} value={query} onChangeText={setQuery} placeholder="Buscar edificio" accessibilityLabel="Buscar edificio" />} action={browsing && <FilterSheet<typeof options[number]> iconOnly showSummary={false} value={coverage} defaults="Todos" summary={coverage === 'Todos' ? [] : [coverage]} onApply={setCoverage}>
      {(draft, set) => <><Section>Ubicación vinculada</Section><FilterOptions options={options} value={draft} onChange={set}
        appearance={value => value === 'Todos' ? allOptionsVisual : { icon: value === 'Con ubicación' ? 'location-outline' : 'help-circle-outline', tone: 'green' }} /></>}
    </FilterSheet>} />
    {data.status === 'success' && !browsing && <>
      <Section>{countLabel(buildings.length, 'edificio registrado', 'edificios registrados')}</Section>
      <View style={gridStyle}>
        {[...groupCounts].map(([name, count]) => <View key={name} style={gridCell}><ModuleCard title={name}
          detail={countLabel(count, 'edificio', 'edificios')} tone="navy"
          icon={name === 'Facultades' ? 'school-outline' : name === 'Centros' ? 'library-outline' :
            name === 'Talleres' ? 'construct-outline' : name === 'Pabellones' ? 'business-outline' : 'layers-outline'}
          onPress={() => setGroup(name)} /></View>)}
        <View style={gridCell}><ModuleCard title="Ver inventario completo" icon="list-outline" tone="navy" onPress={() => setGroup('Todos')} /></View>
      </View>
    </>}
    {browsing && <ExplorationBack label="Agrupaciones" onPress={() => { setGroup(undefined); setQuery(''); setCoverage('Todos'); }} />}
    {browsing && <View style={styles.wrap}>
      <Text style={styles.meta}>{group && group !== 'Todos' ? group + ' · ' : ''}{countLabel(filtered.length, 'resultado', 'resultados')}</Text>
    </View>}
    <RequestFeedback resource={data} label="Cargando edificios…" />
    {browsing && data.status === 'success' && !filtered.length && <Empty title="Sin edificios" detail="Prueba otro nombre." />}
    {browsing && filtered.length > 0 && <Surface grouped>{filtered.map(item => <Row grouped compact key={item.id} title={item.nombre} icon="business-outline"
      onPress={() => router.push({ pathname: '/place/[id]', params: { id: 'e-' + item.id } })} />)}</Surface>}
  </Page>;
}

function AuditRequest(key: string, signal: AbortSignal) {
  const [token, query] = JSON.parse(key) as [string,string];
  return adminApi.audit(new URLSearchParams(query), token, signal);
}
export function AuditModule({ token }: { token: string }) {
  const field = useAdminField();
  const styles = useCampusStyles();
  const [type, setType] = useState('Todas');
  const [user, setUser] = useState('');
  const [date, setDate] = useState<Date>();
  const [offset, setOffset] = useState(0);
  const currentDay = date ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(date) : undefined;
  const key = new URLSearchParams({ tipo: type === 'Todas' ? '' : type === 'Cuentas' ? 'cuenta.' :
    type === 'Avisos' ? 'aviso.' : 'ubicacion.', usuario: user, limite: String(PAGE), offset: String(offset),
    ...(currentDay ? { desde: currentDay, hasta: currentDay } : {}) });
  const data = useCampusResource(JSON.stringify([token, key.toString()]), AuditRequest, user ? 240 : 0);
  const byDay = new Map<string, Audit[]>();
  if (data.status === 'success') {
    const limaDay = new Intl.DateTimeFormat('es-PE', { dateStyle: 'long', timeZone: 'America/Lima' });
    for (const item of data.data) {
      const day = limaDay.format(new Date(item.fecha));
      const events = byDay.get(day);
      if (events) events.push(item);
      else byDay.set(day, [item]);
    }
  }
  useEffect(() => { setOffset(0); }, [type, user, date]);
  return <Page header>
    <SearchControls field={<TextInput {...field} style={[field.style, { flex: 1, borderWidth: 0 }]} placeholder="Responsable (nombre o correo)" accessibilityLabel="Buscar responsable"
        value={user} onChangeText={setUser} />} action={<FilterSheet iconOnly showSummary={false} value={{ type, date }} defaults={{ type: 'Todas', date: undefined }}
        summary={[type !== 'Todas' ? type : '', date ? dateLabel(date.toISOString()) : ''].filter(Boolean)}
        onApply={value => { setType(value.type); setDate(value.date); }}>
        {(draft, set) => <>
          <Section>Tipo de operación</Section>
          <FilterOptions options={['Todas','Cuentas','Avisos','Ubicaciones']} value={draft.type} appearance={value => auditVisual[value]} onChange={type => set({ ...draft, type })} />
          <LimaDatePicker label="Filtrar por día" value={draft.date} setValue={date => set({ ...draft, date })} />
          {draft.date && <Chip label="Quitar fecha" onPress={() => set({ ...draft, date: undefined })} />}
        </>}
      </FilterSheet>} />
    <RequestFeedback resource={data} label="Cargando actividad…" />
    {data.status === 'success' && <>
      <Text style={styles.meta}>{countLabel(data.data.length, 'resultado', 'resultados')} en esta página</Text>
      {!data.data.length && <Empty title="Sin actividad" detail="Prueba con otros filtros." />}
      {[...byDay].map(([day, events]) =>
        <View key={day}>
          <Section>{day}</Section>
          <Surface grouped>{events.map(item => <AuditRow key={item.id} item={item} grouped />)}</Surface>
        </View>)}
      <View style={styles.wrap}>
        {offset > 0 && <Button label="Anterior" compact secondary onPress={() => setOffset(Math.max(0, offset - PAGE))} />}
        {data.data.length === PAGE && <Button label="Siguiente" compact secondary onPress={() => setOffset(offset + PAGE)} />}
      </View>
    </>}
  </Page>;
}
