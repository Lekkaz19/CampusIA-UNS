import { themed, useAppearance } from '../../shared/theme/AppearanceProvider';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { noticeApi } from './noticeService';
import { catalogApi } from '../catalog/catalogService';
import { useCampusResource } from '../../shared/hooks/useCampusResource';
import { useNoticeResource } from './CampusNotices';
import { locationName } from '../catalog/catalogEntry';
import { limaLabel } from '../../shared/utils/limaTime';
import type { NoticeLocation } from './mapNotices';
import { Button, Empty, Section, useCampusStyles } from '../../shared/components/CampusUI';

import { RequestFeedback } from '../catalog/CatalogUI';
import { BottomSheet } from '../../shared/components/OverlayControls';
import { NoticeCard, NoticeHeading, NoticeIndicators, NoticeMeta, NoticeTestLabel } from './NoticeCard';
import { TextAction } from '../../shared/components/WorkspaceUI';

type Selection = { id: string; fromFid?: number } | { fid: number };
const loadDetail = (key: string, signal: AbortSignal) => noticeApi.notice(key, signal);
const loadList = (key: number, signal: AbortSignal) => noticeApi.noticesAt(key, signal);

export function NoticeDetails({ selection, close, onSelect, contextual = false }: {
  selection?: Selection; close: () => void; onSelect: (selection: Selection) => void; contextual?: boolean;
}) {
  const theme = useAppearance();
  const local = localFor(theme);
  const styles = useCampusStyles();
  const id = selection && 'id' in selection ? selection.id : undefined;
  const fromFid = selection && 'id' in selection ? selection.fromFid : undefined;
  const fid = selection && 'fid' in selection ? selection.fid : undefined;
  const detail = useNoticeResource(id, loadDetail);
  const list = useNoticeResource(fid, loadList);
  const item = detail.status === 'success' ? detail.data : undefined;
  const point = useCampusResource(item?.fid ?? undefined, catalogApi.location);
  const place = point.status === 'success' ? point.data : undefined;
  const onlyTests = list.status === 'success' && list.data.length > 0 && list.data.every(notice => notice.prueba);
  const footer = item?.fid && !contextual ? <View style={local.actions}>
    <View style={styles.fill}><Button label="Ver ubicación" icon="map-outline" secondary compact onPress={() => {
      close();
      router.navigate({ pathname: '/(tabs)/map', params: { ubicacion: String(item.fid) } });
    }} /></View>
    {place?.ruta_disponible && <View style={styles.fill}><Button label="Cómo llegar" icon="navigate-outline" compact onPress={() => {
      close();
      router.push({ pathname: '/route/[id]', params: { id: 'u-' + place.fid } });
    }} /></View>}
  </View> : undefined;

  return <BottomSheet visible={!!selection} title={fid ? 'Avisos de la ubicación' : 'Aviso del campus'}
    onClose={close} footer={footer}>
    {!!fid && <>
      <RequestFeedback resource={list} label="Cargando avisos…" />
      {list.status === 'success' && !list.data.length && <Empty title="Sin avisos vigentes" detail="Las publicaciones de esta ubicación se actualizaron." />}
      {onlyTests && <NoticeTestLabel plural />}
      {list.status === 'success' && list.data.map(notice => <NoticeCard key={notice.id} notice={notice} showTest={!onlyTests}
        onPress={() => onSelect({ id: notice.id, fromFid: fid })} />)}
    </>}
    {!!id && (detail.status === 'error' && detail.error.status === 404
      ? <Empty title="Aviso no disponible" detail="La publicación ya no está vigente." />
      : <RequestFeedback resource={detail} label="Consultando aviso…" />)}
    {!!fromFid && <TextAction label="Volver a los avisos de la ubicación" onPress={() => onSelect({ fid: fromFid })} />}
    {item && <>
      <NoticeHeading notice={item} detailed />
      <NoticeIndicators notice={item} active />
      <Section>Sobre este aviso</Section>
      <Text style={local.description}>{item.descripcion}</Text>
      <View style={local.info}>
        <NoticeMeta icon="time-outline" label="Vigencia">{item.vence ? 'Hasta ' + limaLabel(new Date(item.vence)) : 'Sin fecha de vencimiento'}</NoticeMeta>
        {!!item.fid && <>
          <RequestFeedback resource={point} label="Consultando ubicación…" />
          <NoticeMeta icon="location-outline" label="Ubicación vinculada">
            {place ? locationName(place) : item.lugar_nombre ?? 'Lugar del campus'}
          </NoticeMeta>
        </>}
      </View>
    </>}
  </BottomSheet>;
}

export function LocationNotices({ fid, notices, scope, compact = false, contextual }: {
  fid: number; notices?: NoticeLocation; scope?: string; compact?: boolean; contextual?: boolean;
}) {
  const theme = useAppearance();
  const local = localFor(theme);
  const styles = useCampusStyles();
  const [selection, setSelection] = useState<Selection>();
  if (!notices?.total && !selection) return null;
  const featured = notices?.destacados[0];
  const count = notices?.total ?? 0;
  const onlyTests = !compact && !!notices && count === notices.pruebas;
  return <View style={local.list}>
    {!!count && featured && <>
      {!compact && <>
        <View style={local.sectionHeading}>
          <Text accessibilityRole="header" style={styles.rowTitle}>{scope ? 'Avisos de la ubicación vinculada' : 'Avisos de este lugar'}</Text>
          <Text style={styles.meta}>{count} {count === 1 ? 'vigente' : 'vigentes'}</Text>
        </View>
        {!!scope && <Text style={styles.meta}>{scope}</Text>}
        {onlyTests && <NoticeTestLabel plural={count > 1} />}
      </>}
      <NoticeCard notice={{ ...featured, descripcion: featured.resumen }} variant={compact ? 'map' : 'place'}
        count={count} showTest={!onlyTests} onPress={() => setSelection({ id: featured.id })} />
      {count > 1 && <TextAction label={'Ver los ' + count + ' avisos'} onPress={() => setSelection({ fid })} />}
    </>}
    <NoticeDetails selection={selection} contextual={contextual} onSelect={setSelection} close={() => setSelection(undefined)} />
  </View>;
}

const localFor = themed(({ colors }) => StyleSheet.create({
  actions: { flexDirection: 'row', gap: 8 },
  info: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border, marginTop: 3 },
  list: { gap: 5 },
  sectionHeading: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: 5 },
  description: { color: colors.text, lineHeight: 23, fontSize: 15 },
}));
