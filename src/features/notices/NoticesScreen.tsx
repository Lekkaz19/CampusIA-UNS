import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { noticeApi } from './noticeService';
import { useNoticeResource } from './CampusNotices';
import { NoticeDetails } from './NoticeDetails';
import { RequestFeedback } from '../catalog/CatalogUI';
import { Chip, Empty, Page, ScreenHeading, Section, useCampusStyles } from '../../shared/components/CampusUI';

import { NoticeCategoryFilter } from './NoticeCategoryFilter';
import { NoticeCard, NoticeTestLabel } from './NoticeCard';
import { NearbyExplorer } from '../catalog/NearbyExplorer';

import type { NoticeCategory } from './types';

const load = (_key: string, signal: AbortSignal) => noticeApi.notices(undefined, signal);

export default function Notices() {
  const styles = useCampusStyles();
  const params = useLocalSearchParams<{ modo?: string; aviso?: string; referencia?: string }>();
  const [nearby, setNearby] = useState(false);
  const [filter, setFilter] = useState<NoticeCategory>();
  const [selected, setSelected] = useState<string>();
  useEffect(() => {
    if (params.modo === 'cercanos') setNearby(true);
    if (params.aviso) setSelected(params.aviso);
    if (params.modo || params.referencia || params.aviso) router.setParams({ modo: '', referencia: '', aviso: '' });
  }, [params.modo, params.referencia, params.aviso]);
  const page = useNoticeResource(nearby ? undefined : 'avisos', load);
  const records = page.status === 'success' ? page.data : [];
  const list = records.filter(item => !filter || item.categoria === filter);

  const onlyTests = list.length > 0 && list.every(item => item.prueba);
  return <Page>
    <ScreenHeading title="Avisos del campus" />
    <View style={styles.wrap}>
      <Chip label="Todos" selected={!nearby} onPress={() => setNearby(false)} />
      <Chip label="Cercanos" selected={nearby} onPress={() => setNearby(true)} />
    </View>
    {!nearby && <>
    <View style={[styles.wrap, { justifyContent: 'space-between', alignItems: 'center' }]}>
      <View style={styles.fill}>{page.status === 'success' &&
        <Section>{list.length + (list.length === 1 ? ' aviso' : ' avisos')}</Section>}</View>
      <NoticeCategoryFilter value={filter} onChange={setFilter} />
    </View>
    <RequestFeedback resource={page} label="Cargando avisos vigentes…" />
    {page.status === 'success' && !list.length && <Empty title="Sin avisos vigentes"
      detail={!filter ? 'Todavía no hay publicaciones disponibles.' : 'Prueba con otra categoría.'} />}
    {onlyTests && <NoticeTestLabel plural />}
    {list.map(item => <NoticeCard key={item.id} notice={item} showTest={!onlyTests} onPress={() => setSelected(item.id)} />)}
    </>}
    <NearbyExplorer showNotices active={nearby} onNotice={setSelected} onShowAll={() => setNearby(false)} />
    <NoticeDetails selection={selected ? { id: selected } : undefined}
      onSelect={value => setSelected('id' in value ? value.id : undefined)} close={() => setSelected(undefined)} />
  </Page>;
}
