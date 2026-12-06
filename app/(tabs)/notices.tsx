import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { accountApi } from '../../src/shared/services/account';
import { useNoticeResource } from '../../src/features/notices/CampusNotices';
import { NoticeDetails } from '../../src/features/notices/NoticeDetails';
import { RequestFeedback } from '../../src/features/catalog/CatalogUI';
import { Chip, Empty, Page, Section, styles } from '../../src/shared/components/CampusUI';
import { noticeCategoryOption } from '../../src/features/notices/noticePresentation';
import { FilterOptions, FilterSheet } from '../../src/features/catalog/FilterSheet';
import { NoticeCard, NoticeTestLabel } from '../../src/features/notices/NoticeCard';
import { NearbyExplorer } from '../../src/features/catalog/NearbyExplorer';

const filters = ['todos', 'evento', 'mantenimiento', 'comunicado', 'importante'] as const;
const labels = { todos: 'Todos', evento: 'Evento', mantenimiento: 'Mantenimiento', comunicado: 'Comunicado', importante: 'Importante' };
const load = (_key: string, signal: AbortSignal) => accountApi.notices(undefined, signal);

export default function Notices() {
  const params = useLocalSearchParams<{ modo?: string; aviso?: string; referencia?: string }>();
  const [nearby, setNearby] = useState(false);
  const [reference, setReference] = useState<number>();
  const [filter, setFilter] = useState<typeof filters[number]>('todos');
  const [selected, setSelected] = useState<string>();
  useEffect(() => {
    if (params.modo === 'cercanos') setNearby(true);
    if (params.referencia) setReference(Number(params.referencia) || undefined);
    if (params.aviso) setSelected(params.aviso);
    if (params.modo || params.referencia || params.aviso) router.setParams({ modo: '', referencia: '', aviso: '' });
  }, [params.modo, params.referencia, params.aviso]);
  const page = useNoticeResource(nearby ? undefined : 'avisos', load);
  const records = page.status === 'success' ? page.data : [];
  const list = records.filter(item => filter === 'todos' || item.categoria === filter);

  const onlyTests = list.length > 0 && list.every(item => item.prueba);
  return <Page title="Avisos del campus">
    <View style={styles.wrap}>
      <Chip label="Todos" selected={!nearby} onPress={() => setNearby(false)} />
      <Chip label="Cercanos" selected={nearby} onPress={() => setNearby(true)} />
    </View>
    {!nearby && <>
    <FilterSheet<typeof filters[number]> value={filter} defaults="todos" summary={filter === 'todos' ? [] : [labels[filter]]} onApply={setFilter}>
      {(draft, set) => <><Section>Categoría</Section><FilterOptions options={filters} value={draft} onChange={set} appearance={value => noticeCategoryOption(value === 'todos' ? 'Todos' : value)}
        label={value => labels[value]} /></>}
    </FilterSheet>
    <RequestFeedback resource={page} label="Cargando avisos vigentes…" />
    {page.status === 'success' && !list.length && <Empty title="Sin avisos vigentes"
      detail={filter === 'todos' ? 'Todavía no hay publicaciones disponibles.' : 'Prueba con otra categoría.'} />}
    {onlyTests && <NoticeTestLabel plural />}
    {list.map(item => <NoticeCard key={item.id} notice={item} showTest={!onlyTests} onPress={() => setSelected(item.id)} />)}
    </>}
    <NearbyExplorer showNotices active={nearby} initialReference={reference} onNotice={setSelected} />
    <NoticeDetails selection={selected ? { id: selected } : undefined}
      onSelect={value => setSelected('id' in value ? value.id : undefined)} close={() => setSelected(undefined)} />
  </Page>;
}
