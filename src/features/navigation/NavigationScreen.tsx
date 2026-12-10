import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { campusApi, type Position } from '../../shared/services/campus';
import { useCampusResource } from '../../shared/hooks/useCampusResource';
import { ActivityFeedback } from '../profile/ActivityFeedback';
import { placeHref } from '../../shared/components/CampusCards';
import { Button, Chip, colors, Empty, styles as ui, type IconName } from '../../shared/components/CampusUI';
import { GeographicMap } from '../map/GeographicMap';
import { BottomSheet, IconAction } from '../../shared/components/OverlayControls';
import { LocationNotices } from '../notices/NoticeDetails';
import { OriginPicker } from './OriginPicker';
import { useCampusNotices } from '../notices/CampusNotices';
import { locationName } from '../catalog/catalogEntry';
import { useGps } from './GpsProvider';
import { activeDuration, type Stage, useNavigationSession } from './NavigationProvider';
import { arrivalNeedsWarning, distanceSummary } from './navigationSessionModel';
import { meters, navigationMetrics, pointAt, project, splitTrack, usableFix, type Turn } from './navigationModel';
import { useCampus } from '../auth/session';
import { ProximityBanner } from '../notices/ProximityAlerts';

const load = (_: string, signal: AbortSignal) => campusApi.locations(signal);
const EMPTY: [] = [];
const messages: Record<Stage, string> = {
  preparing: 'Preparando navegación', resuming: 'Validando posición para reanudar',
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
  const setExplore = useCallback(() => setFollow(false),[setFollow]);
  const good = gps.status === 'tracking' && usableFix(gps.fix);
  const device = good && session?.stage !== 'paused' && !session?.end ? gps.fix : undefined;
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
    if (session.stage === 'checking' || session.stage === 'outside' || session.stage === 'retry' || session.stage === 'signal' ||
      session.stage === 'recalculating' || session.progress.joiningFrom) {
      setCenter(previous => !previous || meters(previous,trackedLocation)>3.5 ? trackedLocation : previous);
      return;
    }
    const ahead = track ? pointAt(track,at+14) : trackedLocation;
    const target: Position = [(trackedLocation[0]*.72+ahead[0]*.28),(trackedLocation[1]*.72+ahead[1]*.28)];
    setCenter(previous => !previous || meters(previous,target)>3.5 ? target : previous);
  },[session?.follow,session?.stage,session?.end,session?.progress.joiningFrom,trackedLocation,good,track,at]);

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
  const statusText = session.message || (session.stage === 'preparing' && gps.status !== 'tracking' ? gps.message :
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
    if (arrivalNeedsWarning(session, device)) {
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
            session.stage === 'near' ? 'Cerca del punto exterior' : step.label : messages[session.stage]}
        </Text>
        {joining && <Text style={local.destination}>Busca un acceso peatonal. La conexión punteada es referencial.</Text>}
        {showInstruction && session.stage !== 'near' && turnDistance !== undefined &&
          <Text style={local.destination}>{turnDistance > 3 ? 'En '+turnDistance+' m' : 'Ahora'}</Text>}
      </View>
    </View>
    <View style={local.map}>
      {(destination || route) && <GeographicMap locations={EMPTY} campusLocations={places} destination={destination}
        route={route?.geometria} arrival={route?.llegada.coordinates} gpsStart={route?.origen_gps.coordinates}
        networkPoint={route?.validacion.conexion?.punto.coordinates} device={device}
        lastKnown={session.progress.sample?.position} travelled={pieces?.walked} pendingPath={pieces?.remaining}
        trackingCenter={session.follow && !!device && !paused ? center : undefined}
        onCameraInteraction={setExplore} locateLabel={session.follow ? 'Centrar en mi ubicación' : 'Seguir mi ubicación'}
        onLocate={device && !paused ? () => { setCenter([...device.position]); setFollow(true); } : undefined}
        showCampusControl={options} showSatellite={options} preferredSatellite={account?.preferencias.mapa_satelital} />}
    </View>
    <ScrollView style={local.panel} contentContainerStyle={local.panelContent} keyboardShouldPersistTaps="handled">
      {!showInstruction && !joining && <Text accessibilityLiveRegion="polite" style={ui.meta}>{statusText}</Text>}
      {metrics && <View style={local.metrics}>
        <Metric label="Tiempo est." value={metrics.minutes+' min'} />
        <Metric label="Restante" value={Math.round(metrics.remaining)+' m'} />
        <Metric label="Progreso" value={progress+' %'} />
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
      {(session.stage==='preparing' || session.stage==='resuming' || session.stage==='blocked' ||
        session.stage==='retry' || session.stage==='outside' || session.stage==='signal') && <>
        <Button label={gps.status==='blocked' ? 'Abrir Ajustes' : gps.status==='disabled' ? 'Activar ubicación' :
          (gps.status==='unknown' || gps.status==='denied') ? 'Usar mi ubicación' : 'Reintentar'} compact secondary
          onPress={retry} />
      </>}
      <View style={local.actions}>
        {route && !session.end && <Button label={paused ? 'Reanudar' : 'Pausar'} icon={paused ? 'play-outline' : 'pause-outline'}
          compact secondary onPress={paused ? resume : pause} />}
        <View style={ui.fill}><Button label={session.end ? 'Cerrar' : route ? 'Finalizar' : 'Cancelar'}
          compact onPress={() => {
            if (session.end || !route) { close(); return; }
            Alert.alert('Finalizar ruta', 'Se guardará como finalizada manualmente.', [
              {text:'Continuar',style:'cancel'}, {text:'Finalizar',style:'destructive',onPress:() => end('finalizada')},
            ]);
          }} /></View>
        {!session.end && !!places.length && <IconAction label={options ? 'Ocultar opciones' : 'Más opciones'}
          icon="ellipsis-horizontal" selected={options} onPress={() => setOptions(value => !value)} />}
      </View>
      {options && !session.end && !!places.length && <OriginPicker mode="destination" locations={places} origin={destination} onSelect={fid => {
        const next = places.find(item=>item.fid===fid);
        if (!next || fid===session.target.fid) return;
        Alert.alert('Cambiar destino', 'Se calculará una nueva ruta desde tu ubicación actual.', [
          {text:'Cancelar',style:'cancel'}, {text:'Cambiar',onPress:() => { setOptions(false); start({fid,name:locationName(next)}); }},
        ]);
      }} />}
      {session.end && <Button label="Ver ficha" compact secondary onPress={() => router.push(destinationHref)} />}
      {options && route && !session.end && <Button label="Confirmar llegada" secondary compact onPress={askToConfirmArrival} />}
      {!session.end && <ProximityBanner />}
      {options && !session.end && <LocationNotices fid={session.target.fid} notices={notices.locations[session.target.fid]} compact />}
      {!session.end && upcomingNotice && <Chip label={'Aviso en el recorrido · ' + locationName(upcomingNotice.place)} icon="notifications-outline"
        onPress={() => router.push({ pathname: '/(tabs)/notices', params: { modo: 'cercanos', aviso: upcomingNotice.notice.id,
          referencia: String(upcomingNotice.place.fid) } })} />}
      <ActivityFeedback />
    </ScrollView>
    <BottomSheet compact visible={showArrival} title="¡Has llegado!" closeLabel="Cerrar resumen de llegada"
      onClose={() => setClosedArrival(session.id)} footer={<View style={local.arrivalActions}>
        <View style={ui.fill}><Button label="Ver ficha" icon="information-circle-outline" secondary onPress={() => {
          setClosedArrival(session.id);
          router.push(destinationHref);
        }} /></View>
        <View style={ui.fill}><Button label="Finalizar" onPress={close} /></View>
      </View>}>
      <View style={local.arrivalHero}>
        <View style={local.arrivalIcon}><Ionicons name="flag-outline" size={23} color={colors.green} /></View>
        <View style={ui.fill}>
          <Text style={local.arrivalTitle}>Llegada confirmada por ti</Text>
          <Text style={ui.rowTitle}>{session.target.name}</Text>
        </View>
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
  panel:{ maxHeight:'42%',backgroundColor:colors.white,borderTopWidth:1,borderColor:colors.border },
  panelContent:{ gap:10,paddingHorizontal:16,paddingVertical:12 },
  metrics:{ flexDirection:'row',gap:12 },
  measure:{ fontSize:19,color:colors.navy,fontWeight:'800' },
  progress:{ backgroundColor:'#E4ECF5',height:5,borderRadius:4,overflow:'hidden' },
  bar:{ height:5,backgroundColor:'#1769D2' },
  actions:{ flexDirection:'row',gap:8,alignItems:'center' },
  arrivalHero:{ flexDirection:'row',alignItems:'center',gap:12,borderRadius:16,backgroundColor:'#E0F2EC',padding:14 },
  arrivalIcon:{ width:44,height:44,borderRadius:14,backgroundColor:colors.white,alignItems:'center',justifyContent:'center' },
  arrivalTitle:{ color:colors.green,fontWeight:'800',marginBottom:3 },
  arrivalStats:{ flexDirection:'row',gap:14,paddingVertical:12,paddingHorizontal:4 },
  arrivalActions:{ flexDirection:'row',gap:8 },
});
