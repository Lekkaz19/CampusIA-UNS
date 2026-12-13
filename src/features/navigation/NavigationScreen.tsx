import { themed, useAppearance } from '../../shared/theme/AppearanceProvider';
import { useCampusDialog } from '../../shared/components/CampusDialog';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { campusApi, type Position } from '../../shared/services/campus';
import { useCampusResource } from '../../shared/hooks/useCampusResource';
import { ActivityFeedback } from '../profile/ActivityFeedback';
import { placeHref } from '../../shared/components/CampusCards';
import { Button, Chip, Empty, useCampusStyles, type IconName } from '../../shared/components/CampusUI';

import { GeographicMap } from '../map/GeographicMap';
import { BottomSheet, IconAction } from '../../shared/components/OverlayControls';
import { LocationNotices, NoticeDetails } from '../notices/NoticeDetails';
import { NavigationNearbyNotices } from '../notices/NavigationNearbyNotices';
import { NavigationOption } from './NavigationOption';
import { OriginPicker } from './OriginPicker';
import { useCampusNotices } from '../notices/CampusNotices';
import { locationName } from '../catalog/catalogEntry';
import { useGps } from './GpsProvider';
import { quality } from './gpsModel';
import { activeDuration, type Stage, useNavigationSession } from './NavigationProvider';
import { arrivalNeedsWarning, distanceSummary } from './navigationSessionModel';
import { followBearing, meters, navigationMetrics, pointAt, project, splitTrack, usableFix, type Turn } from './navigationModel';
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
  const theme = useAppearance();
  const { colors } = theme;
  const local = localFor(theme);
  const ui = useCampusStyles();
  const showDialog = useCampusDialog();
  const { session, start, pause, resume, end, confirmArrival, dismiss, retry, setFollow, leaveScreen, updateOrigin } = useNavigationSession();
  const screenSession = useRef(session?.id);
  screenSession.current = session?.id;
  const leave = useCallback(() => {
    if (screenSession.current) leaveScreen(screenSession.current);
  }, [leaveScreen]);
  useFocusEffect(useCallback(() => () => leave(), [leave]));
  const gps = useGps();
  const { account } = useCampus();
  const notices = useCampusNotices();
  const catalog = useCampusResource(session ? 'campus' : undefined,load);
  const places = catalog.status === 'success' ? catalog.data : EMPTY;
  const destination = places.find(item=>item.fid===session?.target.fid);
  const [center,setCenter] = useState<{ id: string; position: Position; bearing: number }>();
  const [closedArrival,setClosedArrival] = useState<string>();
  const [dismissedSuggestion,setDismissedSuggestion] = useState<string>();
  const [options, setOptions] = useState(false);
  const [pickingDestination, setPickingDestination] = useState(false);
  const [showNotices, setShowNotices] = useState(false);
  const [showGpsStatus, setShowGpsStatus] = useState(false);
  const [nearbyFor, setNearbyFor] = useState<string>();
  const [noticeDetail, setNoticeDetail] = useState<{ session: string; id: string }>();
  const [cameraAction, setCameraAction] = useState<{kind: 'route' | 'campus' | 'layers' | 'follow'}>();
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
  const ended = session?.end;
  useEffect(() => {
    if (ended) setCameraAction({ kind: 'route' });
  }, [ended]);
  const trackedLocation = session?.progress.smoothed ?? device?.position;
  const motion = session?.progress.motion;

  useEffect(() => {
    if (!track || !session?.follow || !trackedLocation || !good || session.stage==='paused' || session.end) return;
    const id = session.id;
    setCenter(previous => previous?.id !== id || meters(previous.position,trackedLocation)>3.5
      ? { id, position:trackedLocation, bearing:followBearing(previous?.id === id ? previous.bearing : 0,
          motion && motion.count >= 2 ? motion.direction : undefined) } : previous);
  },[session?.follow,session?.id,session?.stage,session?.end,trackedLocation,good,track,motion]);

  if (!session) return <SafeAreaView style={local.screen} edges={['left','right','bottom']}>
    <View style={local.panel}><Empty title="Sin navegación activa" detail="Abre un destino y selecciona Iniciar navegación." />
      <Button label="Volver al mapa" onPress={() => router.navigate('/(tabs)/map')} /></View>
  </SafeAreaView>;

  function close() {
    if (session?.stage === 'arrived') {
      dismiss();
      router.dismissTo({ pathname: '/(tabs)/map', params: { ubicacion: String(session.target.fid) } });
      return;
    }
    if (session?.end) dismiss();
    else end('cancelada');
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/map');
  }

  const route = session.route;
  const displayedRoute = route ?? session.previewRoute;
  const ahead = track ? pointAt(track, Math.min(track.total, at + 50)) : undefined;
  const metrics = track && !session.end ? navigationMetrics(track,at) : undefined;
  const progress = metrics?.percent;
  const turn = session.progress.next ?? track?.turns.find(item => item.at >= at);
  const step = maneuvers[turn?.move ?? 'continue'];
  const turnDistance = turn ? Math.max(0,Math.round(turn.at-at)) : undefined;
  const approaching = !!session.progress.joiningFrom && !session.end;
  const joining = approaching && session.stage === 'active';
  const showInstruction = !!route && !session.end && !joining && (session.stage==='active' || session.stage==='near');
  const statusText = session.message || (session.stage === 'preparing' && gps.status !== 'tracking' && gps.status !== 'acquiring' ? gps.message :
    session.stage === 'signal' && gps.status !== 'tracking' ? gps.message : messages[session.stage]);
  const seconds = Math.floor(activeDuration(session)/1000);
  const activeMinutes = Math.floor(seconds/60);
  const activeSeconds = seconds%60;
  const walked = distanceSummary(session);
  const destinationHref = placeHref(session.target.ficha ?? 'u-'+session.target.fid);
  const paused = session.stage==='paused';
  const showArrival = session.stage==='arrived' && closedArrival!==session.id;
  const upcomingNotice = routeNotices.filter(item => item.at >= at).sort((a, b) => a.at - b.at)[0];
  const waiting = ['preparing','resuming','recalculating'].includes(session.stage);
  const instructionIcon = session.stage === 'near' ? 'flag-outline' : showInstruction ? step.icon :
    paused ? 'pause-outline' : session.stage === 'signal' ? 'locate-outline' : 'navigate-outline';
  const near = session.stage === 'near';
  const arrivalEpisode = session.id + ':' + session.progress.arrival?.since;
  const suggestArrival = near && dismissedSuggestion !== arrivalEpisode;
  const accuracy = gps.fix?.accuracy;
  const gpsAccuracy = gps.fix && gps.status !== 'stale' && quality(gps.fix) !== 'stale' && typeof accuracy === 'number' &&
    Number.isFinite(accuracy) && accuracy > 0 ? accuracy : undefined;
  const gpsLabel = paused ? 'Seguimiento pausado' : good ? 'GPS disponible' :
    gps.status === 'tracking' ? 'Lectura GPS no utilizable' : gps.message;
  function askToConfirmArrival() {
    if (!session || session.end || !session.route) return;
    if (arrivalNeedsWarning(session, good ? gps.fix : undefined)) {
      showDialog('¿Confirmas que llegaste?', 'El GPS no confirma la cercanía. Confirma solo si ya estás en el destino.', [
        { text: 'Seguir navegando', style: 'cancel' }, { text: 'He llegado', onPress: confirmArrival },
      ], { icon:'flag-outline' });
    } else confirmArrival();
  }

  return <SafeAreaView style={local.screen} edges={['left','right','bottom']}>
    {!session.end && <View style={local.instruction}>
      <View style={local.instructionIcon}>
        {waiting ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name={instructionIcon} color="#FFFFFF" size={25} />}
      </View>
      <View style={ui.fill}>
        <Text style={local.destination}>{session.target.name}</Text>
        <Text accessibilityRole="header" style={local.instructionTitle}>
          {joining ? 'Acércate al camino' : showInstruction ?
            session.stage === 'near' ? 'Cerca del destino' : step.label : messages[session.stage]}
        </Text>
        {joining && <Text style={local.destination}>Busca un acceso peatonal. La conexión punteada es referencial.</Text>}
        {showInstruction && session.stage !== 'near' && turnDistance !== undefined &&
          <Text style={local.maneuverDistance}>{turnDistance > 3 ? 'En '+turnDistance+' m' : 'Ahora'}</Text>}
      </View>
    </View>}
    <View style={local.map}>
      {(destination || displayedRoute) && <GeographicMap locations={EMPTY} campusLocations={places} destination={destination}
        route={displayedRoute?.geometria} arrival={displayedRoute?.llegada.coordinates} gpsStart={approaching ? route?.origen_gps.coordinates : undefined}
        networkPoint={approaching ? route?.validacion.conexion?.punto.coordinates : undefined} device={device}
        lastKnown={accepted} travelled={pieces?.walked} pendingPath={pieces?.remaining}
        trackingCenter={session.follow && !!device && !paused && track
          ? (center?.id === session.id ? center.position : device.position) : undefined}
        trackingBearing={center?.id === session.id ? center.bearing : undefined}
        ahead={ahead}
        onCameraInteraction={setExplore} locateLabel={session.follow ? 'Centrar en mi ubicación' : 'Seguir mi ubicación'}
        onLocate={device && !paused && track ? () => {
          setCenter({id:session.id,position:[...device.position],bearing:center?.id === session.id ? center.bearing : 0});
          setFollow(true); setCameraAction({kind:'follow'});
        } : undefined}
        navigationMode finalOverview={!!session.end} cameraAction={cameraAction} preferredPathContrast={account?.preferencias.mapa_satelital} />}
    </View>
    <ScrollView style={local.panel} contentContainerStyle={local.panelContent} keyboardShouldPersistTaps="handled">
      {!session.end && (showInstruction ? !showGpsStatus && session.stage === 'active' && good : !joining && statusText !== messages[session.stage]) &&
        <View style={local.status}>
          <Ionicons name={good ? 'locate-outline' : 'information-circle-outline'} size={16} color={colors.navy} />
          <Text accessibilityLiveRegion="polite" style={[ui.meta,ui.fill]}>{showInstruction ? 'Navegación con GPS' : statusText}</Text>
        </View>}
      {metrics && <View style={local.metrics}>
        <Metric label="Tiempo estimado" value={metrics.minutes+' min'} />
        <Metric label="Distancia restante" value={Math.round(metrics.remaining)+' m'} />
      </View>}
      {progress !== undefined && <View accessibilityRole="progressbar" accessibilityValue={{ min:0,max:100,now:progress }} style={local.progress}>
        <View style={[local.bar,{ width:progress+'%' }]} />
      </View>}
      {suggestArrival && <View style={local.arrivalPrompt}>
        <View style={local.actions}>
          <Ionicons name="flag-outline" size={19} color={colors.navy} />
          <View style={ui.fill}>
            <Text style={ui.rowTitle}>¿Ya llegaste?</Text>
            <Text style={ui.meta}>Estás cerca del punto de referencia exterior.</Text>
          </View>
        </View>
        <View style={local.arrivalActions}>
          <Button label="He llegado" icon="checkmark-outline" onPress={askToConfirmArrival} compact />
          <Pressable accessibilityRole="button" style={local.textAction} onPress={() => setDismissedSuggestion(arrivalEpisode)}>
            <Text style={local.secondaryText}>Continuar navegación</Text>
          </Pressable>
        </View>
      </View>}
      {near && !suggestArrival && <Chip label="He llegado" icon="flag-outline" onPress={askToConfirmArrival} />}
      {!session.end && showGpsStatus && <View style={local.gpsCard}>
        <Ionicons name="locate-outline" color={colors.navy} size={20} />
        <View style={ui.fill}>
          <Text style={ui.rowTitle}>{gpsLabel}</Text>
          <Text style={ui.meta}>{gpsAccuracy === undefined || paused
            ? 'Precisión no disponible' : 'Precisión estimada: ' + Math.round(gpsAccuracy) + ' m'}</Text>
        </View>
        <IconAction label="Ocultar estado del GPS" icon="close" onPress={() => setShowGpsStatus(false)} />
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
      {!session.end && <View style={[local.actions, local.panelActions]}>
        {route && <>
          <IconAction label={paused ? 'Reanudar' : 'Pausar'} icon={paused ? 'play-outline' : 'pause-outline'}
            onPress={paused ? resume : pause} />
          <IconAction label="Más opciones" icon="ellipsis-horizontal" onPress={() => setOptions(true)} />
        </>}
        <Pressable accessibilityRole="button" style={[ui.fill, local.textAction]} onPress={() => {
          if (!route) { close(); return; }
          showDialog('Finalizar navegación', 'Se guardará como finalizada manualmente.', [
            {text:'Continuar',style:'cancel'}, {text:'Finalizar',style:'destructive',onPress:() => end('finalizada')},
          ], { icon:'stop-outline' });
        }}><Text style={local.finishText}>{route ? 'Finalizar navegación' : 'Volver a la ruta'}</Text></Pressable>
      </View>}
      {session.end && !showArrival && <>
        <View style={local.endHeading}>
          <View style={local.endIcon}><Ionicons name={session.stage === 'arrived' ? 'flag-outline' : 'stop-outline'}
            size={22} color={colors.navy} /></View>
          <View style={ui.fill}>
            <Text accessibilityRole="header" style={ui.rowTitle}>{session.stage === 'arrived' ? 'Llegada confirmada' : messages.ended}</Text>
            <Text style={ui.meta}>{session.target.name}</Text>
            <Text style={ui.meta}>{session.stage === 'arrived' ? 'Llegada confirmada por ti.' : 'Recorrido finalizado sin confirmar la llegada.'}</Text>
          </View>
        </View>
        <View style={local.endActions}>
          <View style={local.endAction}><Button label="Ver ficha" icon="information-circle-outline" compact secondary onPress={() => router.push(destinationHref)} /></View>
          <View style={local.endAction}><Button label="Cerrar" compact onPress={close} /></View>
        </View>
      </>}
      {!session.end && <ProximityBanner onOpen={id => setNoticeDetail({ session:session.id, id })} />}
      {showNotices && !session.end && <LocationNotices fid={session.target.fid} notices={notices.locations[session.target.fid]} compact contextual />}
      {!session.end && upcomingNotice && <Chip label={'Aviso en el recorrido · ' + locationName(upcomingNotice.place)} icon="notifications-outline"
        onPress={() => setNoticeDetail({ session:session.id, id:upcomingNotice.notice.id })} />}
      <ActivityFeedback />
    </ScrollView>
    <BottomSheet compact visible={options && !session.end} title="Opciones de navegación" onClose={() => setOptions(false)}>
      {!!route && <NavigationOption icon="navigate-outline" title="Actualizar origen con GPS"
        detail="Recalcular desde mi ubicación actual" onPress={() => {
          const outcome = updateOrigin();
          if (outcome === 'started') { setOptions(false); return; }
          showDialog('Actualizar origen', outcome === 'paused' ? 'Reanuda la navegación para usar el GPS actual.' :
            outcome === 'waiting' ? 'Espera unos segundos antes de solicitar otro trazado.' :
            'Todavía no hay una lectura GPS reciente y precisa.', undefined, { icon:'locate-outline' });
        }} />}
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
      <NavigationOption icon="notifications-outline" title="Avisos cercanos"
        onPress={() => { setOptions(false); setNearbyFor(session.id); }} />
      <NavigationOption icon="locate-outline" title={showGpsStatus ? 'Ocultar estado del GPS' : 'Estado del GPS'}
        onPress={() => { setShowGpsStatus(value => !value); setOptions(false); }} />
      <NavigationOption icon="checkmark-circle-outline" title="Confirmar llegada"
        onPress={askToConfirmArrival} />
    </BottomSheet>
    {!session.end && nearbyFor === session.id &&
      <NavigationNearbyNotices key={session.id} paused={paused} close={() => setNearbyFor(undefined)} />}
    <NoticeDetails contextual selection={!session.end && noticeDetail?.session === session.id ? { id:noticeDetail.id } : undefined}
      onSelect={selection => { if ('id' in selection) setNoticeDetail({ session:session.id, id:selection.id }); }}
      close={() => setNoticeDetail(undefined)} />
    {!!places.length && !session.end && <OriginPicker mode="destination" locations={places} origin={destination}
      open={pickingDestination} onOpenChange={setPickingDestination} onSelect={fid => {
        const next = places.find(item=>item.fid===fid);
        if (!next || fid===session.target.fid) return;
        showDialog('Cambiar destino', 'Se calculará una nueva ruta desde tu ubicación actual.', [
          {text:'Cancelar',style:'cancel'}, {text:'Cambiar',onPress:() => start({fid,name:locationName(next)})},
        ]);
      }} />}
    <BottomSheet compact visible={showArrival} title="¡Has llegado!" closeLabel="Cerrar resumen de llegada"
      onClose={() => setClosedArrival(session.id)} footer={<View style={local.endActions}>
        <View style={local.endAction}><Button label="Ver ficha" icon="information-circle-outline" secondary onPress={() => {
          setClosedArrival(session.id);
          router.push(destinationHref);
        }} /></View>
        <View style={local.endAction}><Button label="Finalizar" onPress={close} /></View>
      </View>}>
      <View style={local.arrivalHero}>
        <View style={local.arrivalIcon}><Ionicons name="checkmark" size={25} color={colors.green} /></View>
        <Text style={[ui.rowTitle,local.centerText]}>{session.target.name}</Text>
        <Text style={[ui.meta,local.centerText]}>Llegada confirmada por ti</Text>
      </View>
      <View style={[local.metrics, local.arrivalStats]}>
        <Metric label="Tiempo activo" value={activeMinutes+' min '+activeSeconds+' s'} />
        <Metric label="Distancia estimada" value={walked} />
      </View>
    </BottomSheet>
  </SafeAreaView>;
}

function Metric({label,value}:{label:string;value:string}) {
  const theme = useAppearance();
  const local = localFor(theme);
  const ui = useCampusStyles();
  return <View style={ui.fill}><Text style={local.measure}>{value}</Text><Text style={ui.meta}>{label}</Text></View>;
}

const localFor = themed(({ colors, tones }) => StyleSheet.create({
  screen:{ flex:1,backgroundColor:colors.white },
  instruction:{ backgroundColor:'#183B63',flexDirection:'row',alignItems:'center',gap:12,paddingHorizontal:16,paddingVertical:12 },
  instructionIcon:{ width:42,height:42,borderRadius:13,backgroundColor:'#FFFFFF22',alignItems:'center',justifyContent:'center' },
  maneuverDistance:{ color:'#FFFFFF',fontSize:14,fontWeight:'700' },
  destination:{ color:tones.navy[1],fontSize:13 },
  instructionTitle:{ color:colors.white,fontSize:19,fontWeight:'800',marginVertical:2 },
  map:{ flex:1,minHeight:80,backgroundColor:colors.background },
  panel:{ flexGrow:0,flexShrink:1,maxHeight:'54%',backgroundColor:colors.white,borderTopWidth:1,borderColor:colors.border },
  panelContent:{ gap:10,paddingHorizontal:16,paddingVertical:12 },
  status:{ flexDirection:'row',alignItems:'center',gap:7 },
  gpsCard:{ flexDirection:'row',alignItems:'center',gap:8,padding:8,borderRadius:14,backgroundColor:colors.background },
  metrics:{ flexDirection:'row',alignItems:'flex-start',gap:12 },
  textAction:{ minHeight:44,justifyContent:'center',alignItems:'center',paddingHorizontal:4 },
  secondaryText:{ color:colors.navy,fontWeight:'700',textAlign:'center' },
  panelActions:{ borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:colors.border,paddingTop:8 },
  endIcon:{ width:40,height:40,borderRadius:12,alignItems:'center',justifyContent:'center',backgroundColor:colors.background },
  endHeading:{ flexDirection:'row',alignItems:'center',gap:10,paddingVertical:4 },
  endActions:{ flexDirection:'row',flexWrap:'wrap',alignItems:'stretch',gap:8 },
  endAction:{ flex:1,minWidth:120 },
  arrivalPrompt:{ padding:10,gap:8,borderRadius:14,backgroundColor:colors.background },
  finishText:{ color:colors.red,fontWeight:'700',textAlign:'center' },
  measure:{ fontSize:19,color:colors.navy,fontWeight:'800' },
  progress:{ backgroundColor:tones.navy[1],height:5,borderRadius:4,overflow:'hidden' },
  bar:{ height:5,backgroundColor:'#1769D2' },
  actions:{ flexDirection:'row',gap:8,alignItems:'center' },
  arrivalHero:{ alignItems:'center',gap:8,paddingVertical:10 },
  arrivalIcon:{ width:44,height:44,borderRadius:22,backgroundColor:tones.green[1],alignItems:'center',justifyContent:'center' },
  centerText:{ textAlign:'center' },
  arrivalStats:{ borderRadius:14,backgroundColor:colors.background,padding:12 },
  arrivalActions:{ gap:4 },
}));
