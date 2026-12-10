import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { campusApi, type Position } from '../../shared/services/campus';
import { useCampusResource } from '../../shared/hooks/useCampusResource';
import { ActivityFeedback } from '../profile/ActivityFeedback';
import { placeHref } from '../../shared/components/CampusCards';
import { Button, Chip, colors, Empty, styles as ui, type IconName } from '../../shared/components/CampusUI';
import { GeographicMap } from '../map/GeographicMap';
import { BottomSheet, IconAction } from '../../shared/components/OverlayControls';
import { LocationNotices } from '../notices/NoticeDetails';
import { NavigationOption } from './NavigationOption';
import { OriginPicker } from './OriginPicker';
import { useCampusNotices } from '../notices/CampusNotices';
import { locationName } from '../catalog/catalogEntry';
import { useGps } from './GpsProvider';
import { activeDuration, type Stage, useNavigationSession } from './NavigationProvider';
import { arrivalNeedsWarning, distanceSummary } from './navigationSessionModel';
import { meters, navigationMetrics, project, splitTrack, usableFix, type Turn } from './navigationModel';
import { useCampus } from '../auth/session';
import { ProximityBanner } from '../notices/ProximityAlerts';

const load = (_: string, signal: AbortSignal) => campusApi.locations(signal);
const EMPTY: [] = [];
const messages: Record<Stage, string> = {
  preparing: 'Ubicando tu posición…', resuming: 'Validando posición para reanudar',
  active: 'Ubicación disponible', paused: 'Navegación pausada', signal: 'Señal insuficiente',
  checking: 'Comprobando posible desvío', recalculating: 'Recalculando ruta…',
  retry: 'Recálculo no disponible', outside: 'Fuera de cobertura referencial',
  near: 'Cerca del punto exterior', arrived: 'Llegada aproximada', ended: 'Navegación finalizada',
  blocked: 'No se pudo iniciar',
};
const maneuvers: Record<Turn['move'], { icon: IconName; label: string }> = {
  left: { icon:'arrow-undo-outline', label:'Gira a la izquierda' },
  right: { icon:'arrow-redo-outline', label:'Gira a la derecha' },
  'slight-left': { icon:'arrow-up-outline', label:'Mantente ligeramente a la izquierda' },
  'slight-right': { icon:'arrow-up-outline', label:'Mantente ligeramente a la derecha' },
  continue: { icon:'arrow-up-outline', label:'Continúa por el camino peatonal' },
};

export default function NavigationScreen() {
  const { session, start, pause, resume, end, confirmArrival, dismiss, retry, setFollow } = useNavigationSession();
  const gps = useGps();
  const { account } = useCampus();
  const notices = useCampusNotices();
  const catalog = useCampusResource(session ? 'campus' : undefined,load);
  const places = catalog.status === 'success' ? catalog.data : EMPTY;
  const destination = places.find(item=>item.fid===session?.target.fid);
  const [center,setCenter] = useState<Position>();
  const [closedArrival,setClosedArrival] = useState<string>();
  const [dismissedSuggestion,setDismissedSuggestion] = useState<string>();
  const [options, setOptions] = useState(false);
  const [pickingDestination, setPickingDestination] = useState(false);
  const [showNotices, setShowNotices] = useState(false);
  const [cameraAction, setCameraAction] = useState<{kind: 'route' | 'campus' | 'layers'}>();
  const setExplore = useCallback(() => setFollow(false),[setFollow]);
  const good = gps.status === 'tracking' && usableFix(gps.fix);
  const accepted = session?.progress.smoothed;
  const device = good && gps.fix && session?.stage !== 'paused' && !session?.end
    ? { ...gps.fix, position: accepted ?? gps.fix.position } : undefined;
  const track = session?.track;
  const at = session?.progress.at ?? 0;
  const pieces = useMemo(() => track ? splitTrack(track,at) : undefined,[track,at]);
  const routeNotices = useMemo(() => !track ? [] : places.flatMap(place => {
    if (place.fid === session?.target.fid || !place.geometria) return [];
    const notice = notices.locations[place.fid]?.destacados.find(item => !item.prueba);
    if (!notice) return [];
    const match = project(track, place.geometria.coordinates, 0, track.total).nearest;
    return match && match.separation <= 25 ? [{ notice, place, at: match.at }] : [];
  }), [track, places, session?.target.fid, notices.locations]);
  const trackedLocation = session?.progress.smoothed ?? device?.position;

  useEffect(() => {
    if (!session?.follow || !trackedLocation || !good || session.stage==='paused' || session.end) return;
    setCenter(previous => !previous || meters(previous,trackedLocation)>3.5 ? trackedLocation : previous);
  },[session?.follow,session?.stage,session?.end,trackedLocation,good]);

  if (!session) return <SafeAreaView style={local.screen} edges={['left','right','bottom']}>
    <View style={local.panel}><Empty title="Sin navegación activa" detail="Abre un destino y selecciona Iniciar navegación." />
      <Button label="Volver al mapa" onPress={() => router.navigate('/(tabs)')} /></View>
  </SafeAreaView>;

  function close() {
    if (session?.end) dismiss();
    else end('cancelada');
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  }

  const route = session.route;
  const metrics = track && !session.end ? navigationMetrics(track,at) : undefined;
  const progress = metrics?.percent;
  const turn = session.progress.next ?? track?.turns.find(item => item.at >= at);
  const step = maneuvers[turn?.move ?? 'continue'];
  const turnDistance = turn ? Math.max(0,Math.round(turn.at-at)) : undefined;
  const joining = !!session.progress.joiningFrom && session.stage === 'active';
  const showInstruction = !!route && !session.end && !joining && (session.stage==='active' || session.stage==='near');
  const statusText = session.message || (session.stage === 'preparing' && gps.status !== 'tracking' && gps.status !== 'acquiring' ? gps.message :
    session.stage === 'signal' && gps.status !== 'tracking' ? gps.message : messages[session.stage]);
  const activeMinutes = Math.floor(activeDuration(session)/60000);
  const activeSeconds = Math.floor(activeDuration(session)/1000)%60;
  const walked = distanceSummary(session);
  const destinationHref = placeHref(session.target.ficha ?? 'u-'+session.target.fid);
  const paused = session.stage==='paused';
  const showArrival = session.stage==='arrived' && closedArrival!==session.id;
  const upcomingNotice = routeNotices.filter(item => item.at >= at).sort((a, b) => a.at - b.at)[0];
  const suggestArrival = session.stage === 'near' && dismissedSuggestion !== session.id;
  function askToConfirmArrival() {
    if (!session || session.end || !session.route) return;
    if (arrivalNeedsWarning(session, good ? gps.fix : undefined)) {
      Alert.alert('¿Confirmas que llegaste?', 'El GPS no confirma la cercanía. Confirma solo si ya estás en el destino.', [
        { text: 'Seguir navegando', style: 'cancel' }, { text: 'He llegado', onPress: confirmArrival },
      ]);
    } else confirmArrival();
  }

  return <SafeAreaView style={local.screen} edges={['left','right','bottom']}>
    <View style={local.instruction}>
      <Ionicons name={showInstruction ? step.icon : 'navigate-outline'} color={colors.white} size={24} />
      <View style={ui.fill}>
        <Text style={local.destination} numberOfLines={2}>{session.target.name}</Text>
        <Text accessibilityRole="header" style={local.instructionTitle}>
          {joining ? 'Acércate al camino' : showInstruction ?
            session.stage === 'near' ? 'Cerca del destino' : step.label : messages[session.stage]}
        </Text>
        {joining && <Text style={local.destination}>Busca un acceso peatonal. La conexión punteada es referencial.</Text>}
        {showInstruction && session.stage !== 'near' && turnDistance !== undefined &&
          <Text style={local.destination}>{turnDistance > 3 ? 'En '+turnDistance+' m' : 'Ahora'}</Text>}
      </View>
    </View>
    <View style={local.map}>
      {(destination || route) && <GeographicMap locations={EMPTY} campusLocations={places} destination={destination}
        route={route?.geometria} arrival={route?.llegada.coordinates} gpsStart={joining ? route?.origen_gps.coordinates : undefined}
        networkPoint={joining ? route?.validacion.conexion?.punto.coordinates : undefined} device={device}
        lastKnown={accepted} travelled={pieces?.walked} pendingPath={pieces?.remaining}
        trackingCenter={session.follow && !!device && !paused ? center : undefined}
        onCameraInteraction={setExplore} locateLabel={session.follow ? 'Centrar en mi ubicación' : 'Seguir mi ubicación'}
        onLocate={device && !paused ? () => { setCenter([...device.position]); setFollow(true); } : undefined}
        navigationMode cameraAction={cameraAction} preferredSatellite={account?.preferencias.mapa_satelital} />}
    </View>
    <ScrollView style={local.panel} contentContainerStyle={local.panelContent} keyboardShouldPersistTaps="handled">
      {!showInstruction && !joining && <Text accessibilityLiveRegion="polite" style={ui.meta}>{statusText}</Text>}
      {metrics && <View style={local.actions}>
        <Metric label={Math.round(metrics.remaining)+' m restantes'} value={metrics.minutes+' min'} />
        <IconAction label={paused ? 'Reanudar' : 'Pausar'} icon={paused ? 'play-outline' : 'pause-outline'}
          onPress={paused ? resume : pause} />
        <IconAction label="Más opciones" icon="ellipsis-horizontal" onPress={() => setOptions(true)} />
      </View>}
      {progress !== undefined && <View accessibilityRole="progressbar" accessibilityValue={{ min:0,max:100,now:progress }} style={local.progress}>
        <View style={[local.bar,{ width:progress+'%' }]} />
      </View>}
      {suggestArrival && <View>
        <Text style={ui.rowTitle}>¿Ya llegaste?</Text>
        <Text style={ui.meta}>Estás cerca del punto de referencia exterior.</Text>
        <Button label="He llegado" onPress={askToConfirmArrival} compact />
        <Button label="Continuar navegación" onPress={() => setDismissedSuggestion(session.id)} secondary compact />
      </View>}
      {(((session.stage==='preparing' || session.stage==='resuming') && ['blocked','disabled','unknown','denied'].includes(gps.status)) || session.stage==='blocked' ||
        session.stage==='retry' || session.stage==='outside' || session.stage==='signal') && <>
        <Button label={gps.status==='blocked' ? 'Abrir Ajustes' : gps.status==='disabled' ? 'Activar ubicación' :
          (gps.status==='unknown' || gps.status==='denied') ? 'Usar mi ubicación' : 'Reintentar'} compact secondary
          onPress={retry} />
      </>}
      {session.stage === 'blocked' && <Button label="Elegir origen en el mapa" icon="map-outline" compact secondary onPress={() => {
        end('cancelada');
        router.replace({ pathname:'/route/[id]', params:{ id:'u-'+session.target.fid, ficha:session.target.ficha, elegirOrigen:'1' } });
      }} />}
      <Pressable accessibilityRole="button" style={local.finish} onPress={() => {
        if (session.end || !route) { close(); return; }
        Alert.alert('Finalizar navegación', 'Se guardará como finalizada manualmente.', [
          {text:'Continuar',style:'cancel'}, {text:'Finalizar',style:'destructive',onPress:() => end('finalizada')},
        ]);
      }}><Text style={local.finishText}>{session.end ? 'Cerrar' : route ? 'Finalizar navegación' : 'Volver a la ruta'}</Text></Pressable>
      {session.end && <Button label="Ver ficha" compact secondary onPress={() => router.push(destinationHref)} />}
      {!session.end && <ProximityBanner />}
      {showNotices && !session.end && <LocationNotices fid={session.target.fid} notices={notices.locations[session.target.fid]} compact />}
      {!session.end && upcomingNotice && <Chip label={'Aviso en el recorrido · ' + locationName(upcomingNotice.place)} icon="notifications-outline"
        onPress={() => router.push({ pathname: '/(tabs)/notices', params: { modo: 'cercanos', aviso: upcomingNotice.notice.id,
          referencia: String(upcomingNotice.place.fid) } })} />}
      <ActivityFeedback />
    </ScrollView>
    <BottomSheet compact visible={options && !session.end} title="Opciones de navegación" onClose={() => setOptions(false)}>
      {!!places.length && <NavigationOption icon="flag-outline" title="Cambiar destino"
        onPress={() => { setOptions(false); setPickingDestination(true); }} />}
      <NavigationOption icon="scan-outline" title="Ver recorrido completo"
        onPress={() => { setOptions(false); setFollow(false); setCameraAction({kind:'route'}); }} />
      <NavigationOption icon="map-outline" title="Centrar campus"
        onPress={() => { setOptions(false); setFollow(false); setCameraAction({kind:'campus'}); }} />
      <NavigationOption icon="layers-outline" title="Cambiar capa del mapa"
        onPress={() => { setOptions(false); setCameraAction({kind:'layers'}); }} />
      {!!notices.locations[session.target.fid]?.destacados.length && <NavigationOption icon="notifications-outline"
        title={showNotices ? 'Ocultar avisos del destino' : 'Ver avisos del destino'}
        onPress={() => { setOptions(false); setShowNotices(value => !value); }} />}
      <NavigationOption icon="checkmark-circle-outline" title="Confirmar llegada"
        onPress={() => { setOptions(false); askToConfirmArrival(); }} />
    </BottomSheet>
    {!!places.length && !session.end && <OriginPicker mode="destination" locations={places} origin={destination}
      open={pickingDestination} onOpenChange={setPickingDestination} onSelect={fid => {
        const next = places.find(item=>item.fid===fid);
        if (!next || fid===session.target.fid) return;
        Alert.alert('Cambiar destino', 'Se calculará una nueva ruta desde tu ubicación actual.', [
          {text:'Cancelar',style:'cancel'}, {text:'Cambiar',onPress:() => start({fid,name:locationName(next)})},
        ]);
      }} />}
    <BottomSheet compact visible={showArrival} title="¡Has llegado!" closeLabel="Cerrar resumen de llegada"
      onClose={() => setClosedArrival(session.id)} footer={<View style={local.arrivalActions}>
        <Button label="Finalizar" onPress={close} />
        <Button label="Ver ficha" icon="information-circle-outline" secondary onPress={() => {
          setClosedArrival(session.id);
          router.push(destinationHref);
        }} />
      </View>}>
      <View style={local.arrivalHero}>
        <View style={local.arrivalIcon}><Ionicons name="checkmark" size={25} color={colors.green} /></View>
        <Text style={[ui.rowTitle,local.centerText]}>{session.target.name}</Text>
        <Text style={[ui.meta,local.centerText]}>Llegada confirmada por ti</Text>
      </View>
      <View style={local.arrivalStats}>
        <Metric label="Tiempo activo" value={activeMinutes+' min '+activeSeconds+' s'} />
        <Metric label="Distancia recorrida est." value={walked} />
      </View>
    </BottomSheet>
  </SafeAreaView>;
}

function Metric({label,value}:{label:string;value:string}) {
  return <View style={ui.fill}><Text style={local.measure}>{value}</Text><Text style={ui.meta}>{label}</Text></View>;
}

const local = StyleSheet.create({
  screen:{ flex:1,backgroundColor:colors.white },
  instruction:{ backgroundColor:colors.navy,flexDirection:'row',alignItems:'center',gap:11,paddingHorizontal:14,paddingVertical:9 },
  destination:{ color:'#E4ECF5',fontSize:13 },
  instructionTitle:{ color:colors.white,fontSize:19,fontWeight:'800',marginVertical:2 },
  map:{ flex:1,backgroundColor:colors.background },
  panel:{ flexGrow:0,flexShrink:1,maxHeight:'42%',backgroundColor:colors.white,borderTopWidth:1,borderColor:colors.border },
  panelContent:{ gap:10,paddingHorizontal:16,paddingVertical:12 },
  finish:{ minHeight:44,justifyContent:'center',alignItems:'center' },
  finishText:{ color:colors.red,fontWeight:'700',textAlign:'center' },
  measure:{ fontSize:19,color:colors.navy,fontWeight:'800' },
  progress:{ backgroundColor:'#E4ECF5',height:5,borderRadius:4,overflow:'hidden' },
  bar:{ height:5,backgroundColor:'#1769D2' },
  actions:{ flexDirection:'row',gap:8,alignItems:'center' },
  arrivalHero:{ alignItems:'center',gap:8,paddingVertical:10 },
  arrivalIcon:{ width:44,height:44,borderRadius:22,backgroundColor:'#E0F2EC',alignItems:'center',justifyContent:'center' },
  centerText:{ textAlign:'center' },
  arrivalStats:{ flexDirection:'row',gap:14,paddingVertical:12,paddingHorizontal:4 },
  arrivalActions:{ gap:8 },
});
