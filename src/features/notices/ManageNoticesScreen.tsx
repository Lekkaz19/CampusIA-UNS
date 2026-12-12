import { themed, useAppearance } from '../../shared/theme/AppearanceProvider';
import { useCampusDialog } from '../../shared/components/CampusDialog';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { noticeApi } from './noticeService';
import { adminApi, type ManagedNotice } from '../admin/admin';
import { useCampusResource } from '../../shared/hooks/useCampusResource';
import { RequestFeedback } from '../catalog/CatalogUI';
import { Button, Empty, Page, Section, useCampusStyles } from '../../shared/components/CampusUI';

import { FilterOptions, FilterSheet } from '../catalog/FilterSheet';
import { NoticeCard, NoticeMeta, NoticeTag, NoticeTestLabel } from './NoticeCard';
import { BottomSheet, SearchControls } from '../../shared/components/OverlayControls';
import { limaLabel } from '../../shared/utils/limaTime';
import { noticeCategories, noticeCategoryOption, noticeLabels, noticeStateOption, noticeStates } from './noticePresentation';
import { canManageNotices, useCampus } from '../auth/session';

const managed = (key: string, signal: AbortSignal) => {
  const [token, q, categoria, estado, offset] = JSON.parse(key) as string[];
  const params = new URLSearchParams({ q, limite: '24', offset, pruebas: 'false' });
  if (categoria) params.set('categoria', categoria);
  if (estado) params.set('estado', estado);
  return adminApi.notices(params, token, signal);
};

type NoticeAction = 'publicado' | 'retirado';

export default function ManageNotices() {
  const theme = useAppearance();
  const { colors } = theme;
  const sheetStyles = sheetStylesFor(theme);
  const styles = useCampusStyles();
  const showDialog = useCampusDialog();
  const router = useRouter();
  const { token, role } = useCampus();
  const allowed = canManageNotices(role) ? token : undefined;
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('Todos');
  const [status, setStatus] = useState('Todos');
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<ManagedNotice>();
  const operation = useRef<NoticeAction | 'confirmando' | undefined>(undefined);
  const openingEditor = useRef(false);
  const [pending, setPending] = useState<NoticeAction>();
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const list = useCampusResource(allowed ? JSON.stringify([
    allowed, search.trim(), category === 'Todos' ? '' : category, status === 'Todos' ? '' : status, String(offset),
  ]) : undefined, managed, search ? 240 : 0, true);
  const onlyTests = list.status === 'success' && list.data.length > 0 && list.data.every(item => item.prueba);
  const retry = useRef(list.retry);
  retry.current = list.retry;
  const visited = useRef(false);
  useFocusEffect(useCallback(() => {
    openingEditor.current = false;
    if (visited.current) retry.current();
    visited.current = true;
  }, []));

  if (!allowed) return <Page header><Empty title="Gestión de avisos" detail="Se requiere una cuenta autorizada." /></Page>;

  function openEditor(id?: string) {
    if (operation.current || openingEditor.current) return;
    openingEditor.current = true;
    setSelected(undefined);
    if (id) router.push({ pathname: '/notice-editor', params: { id } });
    else router.push('/notice-editor');
  }

  function confirm(notice: ManagedNotice, next: NoticeAction) {
    if (!allowed || operation.current) return;
    operation.current = 'confirmando';
    const action = next === 'publicado' ? 'Publicar' : 'Retirar';
    const cancel = () => { if (operation.current === 'confirmando') operation.current = undefined; };
    showDialog(action + ' aviso', notice.titulo + (next === 'retirado'
      ? '\n\nDejará de estar visible para la comunidad.' : '\n\nEstará disponible según su fecha de publicación.'), [
      { text: 'Cancelar', style: 'cancel', onPress: cancel },
      { text: action, style: next === 'retirado' ? 'destructive' : 'default', onPress: async () => {
        if (operation.current !== 'confirmando') return;
        operation.current = next;
        setError(''); setFeedback(''); setPending(next);
        try {
          const updated = await noticeApi.noticeStatus(allowed, notice.id, next);
          setFeedback(next === 'retirado' ? 'Aviso retirado.' :
            updated.inicio && Date.parse(updated.inicio) > Date.now() ? 'Aviso programado.' : 'Aviso publicado.');
          setSelected(undefined); list.retry();
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : 'No se pudo cambiar el estado.');
        } finally { operation.current = undefined; setPending(undefined); }
      } },
    ], { onDismiss: cancel, icon: next === 'retirado' ? 'archive-outline' : 'send-outline' });
  }

  return <Page header>
    {!!feedback && <Text accessibilityLiveRegion="polite" style={sheetStyles.success}>{feedback}</Text>}
    <SearchControls field={<TextInput value={search} onChangeText={value => { setSearch(value); setOffset(0); }}
      placeholder="Buscar por título o descripción" accessibilityLabel="Buscar avisos"
      placeholderTextColor={colors.muted} style={{ flex: 1, color: colors.text, minHeight: 44 }} maxLength={120} />} action={null} />
    <View style={[styles.wrap, { justifyContent: 'space-between', alignItems: 'center' }]}>
      <FilterSheet value={{ status, category }} defaults={{ status: 'Todos', category: 'Todos' }}
        summary={[status, category].filter(value => value !== 'Todos').map(value => noticeLabels[value])} showSummary={false}
        onApply={value => { setStatus(value.status); setCategory(value.category); setOffset(0); }}>
        {(draft, set) => <>
          <Section>Estado de publicación</Section>
          <FilterOptions options={noticeStates} value={draft.status} label={value => noticeLabels[value]}
            appearance={noticeStateOption} onChange={status => set({ ...draft, status })} />
          <Section>Categoría</Section>
          <FilterOptions options={['Todos', ...noticeCategories]} value={draft.category}
            label={value => value === 'Todos' ? 'Todas' : noticeLabels[value]} appearance={noticeCategoryOption}
            onChange={category => set({ ...draft, category })} />
        </>}
      </FilterSheet>
      <Button compact icon="add-outline" label="Nuevo aviso" onPress={() => openEditor()} />
    </View>
    <Text style={styles.meta}>{noticeLabels[status]} · {category === 'Todos' ? 'Todas las categorías' : noticeLabels[category]}</Text>
    <RequestFeedback resource={list} label="Cargando avisos…" />
    {list.refreshing && <View style={sheetStyles.refresh} accessibilityLiveRegion="polite">
      <ActivityIndicator size="small" color={colors.accent} />
      <Text style={styles.meta}>Actualizando avisos…</Text>
    </View>}
    {list.status === 'success' && !list.data.length && <Empty title="Sin avisos" detail="No hay resultados para estos filtros." />}
    {list.status === 'success' && <Text style={styles.meta}>{list.data.length} {list.data.length === 1 ? 'resultado' : 'resultados'} en esta página</Text>}
    {onlyTests && <NoticeTestLabel plural />}
    {list.status === 'success' && list.data.map(notice => <NoticeCard key={notice.id} notice={notice} showTest={!onlyTests}
      visibleState={notice.estado_visible} author={role === 'Administrador' ? notice.autor_nombre : undefined}
      disabled={list.refreshing} onPress={() => { setError(''); setSelected(notice); }} />)}
    {list.status === 'success' && <View style={styles.wrap}>
      {offset > 0 && <Button label="Anterior" compact secondary onPress={() => setOffset(offset - 24)} />}
      {list.data.length === 24 && <Button label="Siguiente" compact secondary onPress={() => setOffset(offset + 24)} />}
    </View>}
    <BottomSheet compact visible={!!selected} title={selected?.titulo ?? 'Aviso'} dismissDisabled={!!pending}
      onClose={() => { if (!operation.current) setSelected(undefined); }}
      footer={selected && selected.estado_visible !== 'retirado' ? <View style={sheetStyles.actions}>
        <View style={sheetStyles.action}><Button label="Editar" icon="create-outline" disabled={!!pending}
          onPress={() => openEditor(selected.id)} /></View>
        {selected.estado_visible === 'borrador' && <View style={sheetStyles.action}>
          <Button label={pending === 'publicado' ? 'Publicando…' : 'Publicar'} icon="send-outline" secondary
            busy={pending === 'publicado'} disabled={!!pending} onPress={() => confirm(selected, 'publicado')} />
        </View>}
        {selected.estado === 'publicado' && <View style={sheetStyles.action}>
          <Button label={pending === 'retirado' ? 'Retirando…' : 'Retirar'} icon="archive-outline" secondary destructive
            busy={pending === 'retirado'} disabled={!!pending} onPress={() => confirm(selected, 'retirado')} />
        </View>}
      </View> : undefined}>
      {selected && <>
        <View style={sheetStyles.tags}>
          <NoticeTag label={noticeLabels[selected.estado_visible]} {...noticeStateOption(selected.estado_visible)} />
          <NoticeTag label={noticeLabels[selected.categoria]} {...noticeCategoryOption(selected.categoria)} />
          <NoticeTag label={selected.importancia === 2 ? 'Prioridad alta' : selected.importancia === 1 ? 'Destacada' : 'Prioridad normal'}
            icon="flag-outline" tone={selected.importancia === 2 ? 'red' : selected.importancia === 1 ? 'amber' : 'navy'} />
          {selected.prueba && <NoticeTestLabel />}
        </View>
        <Text style={styles.subtitle}>{selected.descripcion}</Text>
        <View style={sheetStyles.metadata}>
          <View style={sheetStyles.fact}><NoticeMeta icon="person-outline" label="Autor">{selected.autor_nombre}</NoticeMeta></View>
          <View style={sheetStyles.fact}><NoticeMeta icon="location-outline" label="Lugar">
            {selected.lugar_nombre ?? (selected.fid ? 'Ubicación vinculada' : 'Sin ubicación vinculada')}
          </NoticeMeta></View>
          {selected.inicio && <View style={sheetStyles.fact}><NoticeMeta icon="calendar-outline" label="Inicio · hora de Lima">
            {limaLabel(new Date(selected.inicio))}
          </NoticeMeta></View>}
          {selected.vence && <View style={sheetStyles.fact}><NoticeMeta icon="time-outline" label="Vence">
            {limaLabel(new Date(selected.vence))}
          </NoticeMeta></View>}
        </View>
        {!!error && <Text accessibilityLiveRegion="polite" style={{ color: colors.red }}>{error}</Text>}
      </>}
    </BottomSheet>
  </Page>;
}

const sheetStylesFor = themed(({ colors }) => StyleSheet.create({
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  metadata: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 10, rowGap: 2,
    paddingHorizontal: 10, paddingVertical: 5, backgroundColor: colors.background, borderRadius: 12 },
  fact: { flexGrow: 1, flexBasis: '46%' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { flex: 1, minWidth: 120 },
  success: { color: colors.green, fontSize: 13, fontWeight: '700' },
  refresh: { flexDirection: 'row', alignItems: 'center', gap: 8 },
}));
