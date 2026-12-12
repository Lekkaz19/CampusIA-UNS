import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { Button, Empty, useCampusStyles } from '../../shared/components/CampusUI';
import { BottomSheet } from '../../shared/components/OverlayControls';
import { useCampusResource } from '../../shared/hooks/useCampusResource';
import { limaLabel } from '../../shared/utils/limaTime';
import { RequestFeedback } from '../catalog/CatalogUI';
import { proximityApi, type NearbyNotice, type NearbyQuery } from '../catalog/proximityService';
import { useGps } from '../navigation/GpsProvider';
import { toMeasurement, type GpsMeasurement } from '../navigation/gpsModel';
import { NoticeCard, NoticeHeading, NoticeIndicators, NoticeMeta } from './NoticeCard';
import { useProximityPreferences } from './ProximityAlerts';

const load = (key: string, signal: AbortSignal) => proximityApi.nearbyNotices(JSON.parse(key) as NearbyQuery, signal);

export function NavigationNearbyNotices({ close, paused }: { close: () => void; paused: boolean }) {
  const styles = useCampusStyles();
  const gps = useGps();
  const { prefs } = useProximityPreferences();
  const { watch, fix } = gps;
  const [origin, setOrigin] = useState<GpsMeasurement>();
  const [selected, setSelected] = useState<NearbyNotice>();

  // When paused the temporary observer only supplies a position for this consultation.
  useEffect(() => paused ? watch() : undefined, [paused, watch]);
  useEffect(() => {
    if (origin || !fix) return;
    const sample = toMeasurement(fix);
    if (sample) setOrigin(sample);
  }, [fix, origin]);

  const key = origin ? JSON.stringify({ gps: origin, radio: prefs.radio }) : undefined;
  const nearby = useCampusResource(key, load);
  const reply = nearby.status === 'success' ? nearby.data : undefined;
  const items = reply?.estado === 'ok' ? reply.resultados : [];

  function refresh() {
    const current = fix && toMeasurement(fix);
    if (current?.medido === origin?.medido && current) nearby.retry();
    else setOrigin(current);
    if (!current) gps.request();
  }

  return <BottomSheet compact visible title={selected ? 'Aviso cercano' : 'Avisos cercanos'}
    closeLabel={selected ? 'Volver a los avisos cercanos' : 'Cerrar avisos cercanos'} onClose={selected ? () => setSelected(undefined) : close}
    footer={<Button label={paused ? 'Volver a la ruta pausada' : 'Continuar navegación'} secondary compact onPress={close} />}>
    {selected ? <>
      <Button label="Volver a la lista" icon="arrow-back-outline" secondary compact onPress={() => setSelected(undefined)} />
      <NoticeHeading notice={selected} detailed />
      <NoticeIndicators notice={selected} />
      <Text style={styles.meta}>{selected.descripcion}</Text>
      <NoticeMeta icon="location-outline">{selected.lugar_nombre ?? 'Ubicación vinculada'}</NoticeMeta>
      <NoticeMeta icon="time-outline">{selected.vence ? 'Vigente hasta ' + limaLabel(new Date(selected.vence)) : 'Sin fecha de vencimiento'}</NoticeMeta>
    </> : <>
      <Text style={styles.meta}>Avisos vigentes a {prefs.radio} m o menos de la posición consultada.</Text>
      {!origin && <Empty title={gps.status === 'imprecise' ? 'Ubicación imprecisa' :
        gps.status === 'acquiring' ? 'Buscando tu ubicación' : 'Ubicación no disponible'} detail={gps.message} />}
      {!origin && gps.status !== 'acquiring' && <Button label="Actualizar ubicación" secondary compact onPress={refresh} />}
      <RequestFeedback resource={nearby} label="Buscando avisos cercanos…" />
      {nearby.status === 'error' && <Button label="Actualizar posición" secondary compact onPress={refresh} />}
      {reply && reply.estado !== 'ok' && <>
        <Empty title="No se pudo usar esta posición" detail={reply.mensaje ?? 'Actualiza tu ubicación para consultar avisos cercanos.'} />
        <Button label="Actualizar ubicación" secondary compact onPress={refresh} />
      </>}
      {reply?.estado === 'ok' && !items.length && <Empty title="No hay avisos cercanos"
        detail="No hay publicaciones vigentes dentro del radio consultado." />}
      {items.map(item => <NoticeCard key={item.id} notice={item} variant="place"
        distance={Math.round(item.distancia_m)} onPress={() => setSelected(item)} />)}
    </>}
  </BottomSheet>;
}
