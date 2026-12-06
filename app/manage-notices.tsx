import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, Text, TextInput, View } from 'react-native';
import { accountApi } from '../src/api/account';
import { adminApi, type ManagedNotice } from '../src/api/admin';
import { useCampusResource } from '../src/api/useCampusResource';
import { RequestFeedback } from '../src/components/CatalogUI';
import { Button, colors, Empty, Page, Section, styles } from '../src/components/CampusUI';
import { FilterOptions, FilterSheet } from '../src/components/FilterSheet';
import { NoticeCard, NoticeTestLabel } from '../src/components/NoticeCard';
import { Surface, WorkspaceHeading } from '../src/components/WorkspaceUI';
import { BottomSheet, SearchBar } from '../src/components/NavigationUI';
import { limaLabel } from '../src/data/limaTime';
import { noticeCategories, noticeCategoryOption, noticeLabels, noticeStateOption, noticeStates } from '../src/data/noticePresentation';
import { canManageNotices, useCampus } from '../src/data/session';

const managed = (key: string, signal: AbortSignal) => {
  const [token, q, categoria, estado, offset] = JSON.parse(key) as string[];
  const params = new URLSearchParams({ q, limite: '24', offset, pruebas: 'false' });
  if (categoria) params.set('categoria', categoria);
  if (estado) params.set('estado', estado);
  return adminApi.notices(params, token, signal);
};

export default function ManageNotices() {
  const router = useRouter();
  const { token, role } = useCampus();
  const allowed = canManageNotices(role) ? token : undefined;
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('Todos');
  const [status, setStatus] = useState('Todos');
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<ManagedNotice>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const list = useCampusResource(allowed ? JSON.stringify([
    allowed, search.trim(), category === 'Todos' ? '' : category, status === 'Todos' ? '' : status, String(offset),
  ]) : undefined, managed, search ? 240 : 0);
  const onlyTests = list.status === 'success' && list.data.length > 0 && list.data.every(item => item.prueba);
  const retry = useRef(list.retry);
  retry.current = list.retry;
  useFocusEffect(useCallback(() => { retry.current(); }, []));

  if (!allowed) return <Page header><Empty title="Gestión de avisos" detail="Se requiere una cuenta autorizada." /></Page>;

  function confirm(notice: ManagedNotice, next: 'publicado' | 'retirado') {
    if (!allowed || busy) return;
    const action = next === 'publicado' ? 'Publicar' : 'Retirar';
    Alert.alert(action + ' aviso', notice.titulo, [
      { text: 'Cancelar', style: 'cancel' },
      { text: action, onPress: async () => {
        setError(''); setBusy(true);
        try {
          await accountApi.noticeStatus(allowed, notice.id, next);
          setSelected(undefined); list.retry();
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : 'No se pudo cambiar el estado.');
        } finally { setBusy(false); }
      } },
    ]);
  }

  return <Page header>
    <WorkspaceHeading title="Gestión de avisos" detail="Publicaciones y borradores del campus" icon="notifications-outline" />
    <Button icon="add-outline" label="Nuevo aviso" onPress={() => router.push('/notice-editor')} />
    <Surface>
      <SearchBar><TextInput value={search} onChangeText={value => { setSearch(value); setOffset(0); }} placeholder="Buscar por título o descripción"
        placeholderTextColor={colors.muted} style={{ flex: 1, color: colors.navy }} maxLength={120} /></SearchBar>
      <FilterSheet value={{ status, category }} defaults={{ status: 'Todos', category: 'Todos' }}
        summary={[status, category].filter(value => value !== 'Todos').map(value => noticeLabels[value])}
        onApply={value => { setStatus(value.status); setCategory(value.category); setOffset(0); }}>
        {(draft, set) => <>
          <Section>Estado</Section>
          <FilterOptions options={noticeStates} value={draft.status} label={value => noticeLabels[value]} appearance={noticeStateOption}
            onChange={status => set({ ...draft, status })} />
          <Section>Categoría</Section>
          <FilterOptions options={['Todos', ...noticeCategories]} value={draft.category} label={value => noticeLabels[value]} appearance={noticeCategoryOption}
            onChange={category => set({ ...draft, category })} />
        </>}
      </FilterSheet>
    </Surface>
    <RequestFeedback resource={list} label="Cargando avisos…" />
    {list.status === 'success' && !list.data.length && <Empty title="Sin avisos" detail="No hay resultados para estos filtros." />}
    {list.status === 'success' && <Text style={styles.meta}>{list.data.length} resultados en esta página</Text>}
    {onlyTests && <NoticeTestLabel plural />}
    {list.status === 'success' && list.data.map(notice => <NoticeCard key={notice.id} notice={notice} showTest={!onlyTests}
      visibleState={notice.estado_visible} author={role === 'Administrador' ? notice.autor_nombre : undefined}
      onPress={() => { setError(''); setSelected(notice); }} />)}
    {list.status === 'success' && <View style={styles.wrap}>
      {offset > 0 && <Button label="Anterior" compact secondary onPress={() => setOffset(offset - 24)} />}
      {list.data.length === 24 && <Button label="Siguiente" compact secondary onPress={() => setOffset(offset + 24)} />}
    </View>}
    <BottomSheet visible={!!selected} title={selected?.titulo ?? 'Aviso'} onClose={() => { if (!busy) setSelected(undefined); }}>
      {selected && <>
        <Text style={styles.subtitle}>{selected.descripcion}</Text>
        <Text style={styles.subtitle}>{noticeLabels[selected.estado_visible]} · {noticeLabels[selected.categoria]}</Text>
        {selected.prueba && <NoticeTestLabel />}
        <Text style={styles.subtitle}>Autor · {selected.autor_nombre}</Text>
        {selected.lugar_nombre && <Text style={styles.subtitle}>Lugar · {selected.lugar_nombre}</Text>}
        {selected.inicio && <Text style={styles.subtitle}>Inicio · {limaLabel(new Date(selected.inicio))}</Text>}
        {selected.vence && <Text style={styles.subtitle}>Vence · {limaLabel(new Date(selected.vence))}</Text>}
        {!!error && <Text accessibilityLiveRegion="polite" style={{ color: colors.red }}>{error}</Text>}
        {selected.estado_visible !== 'retirado' && <Button label="Editar" disabled={busy} onPress={() => {
          setSelected(undefined); router.push({ pathname: '/notice-editor', params: { id: selected.id } });
        }} />}
        {selected.estado_visible === 'borrador' && <Button label="Publicar" disabled={busy}
          onPress={() => confirm(selected, 'publicado')} />}
        {selected.estado === 'publicado' && <Button label="Retirar" secondary disabled={busy}
          onPress={() => confirm(selected, 'retirado')} />}
      </>}
    </BottomSheet>
  </Page>;
}
