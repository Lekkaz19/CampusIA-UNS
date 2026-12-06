import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { campusApi, type Position } from '../src/shared/services/campus';
import { useCampusResource } from '../src/shared/hooks/useCampusResource';
import { ActivityFeedback } from '../src/features/profile/ActivityFeedback';
import { placeHref } from '../src/shared/components/CampusCards';
import { Button, Chip, colors, Empty, styles as ui, type IconName } from '../src/shared/components/CampusUI';
import { GeographicMap } from '../src/features/map/GeographicMap';
import { BottomSheet } from '../src/features/navigation/NavigationUI';
import { LocationNotices } from '../src/features/notices/NoticeDetails';
import { OriginPicker } from '../src/features/navigation/OriginPicker';
import { useCampusNotices } from '../src/features/notices/CampusNotices';
import { locationName } from '../src/features/catalog/catalogEntry';
import { useGps } from '../src/features/navigation/GpsProvider';
import { activeDuration, type Stage, useNavigationSession } from '../src/features/navigation/NavigationProvider';
import { meters, navigationMetrics, pointAt, project, splitTrack, usableFix, type Turn } from '../src/features/navigation/navigationModel';
import { useCampus } from '../src/features/auth/session';
import { ProximityBanner } from '../src/features/notices/ProximityAlerts';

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
  const { session, start, pause, resume, end, retry, setFollow } = useNavigationSession();
  const gps = useGps();
  const { account } = useCampus();
  const notices = useCampusNotices();
  const catalog = useCampusResource(session ? 'campus' : undefined,load);
  const places = catalog.status === 'success' ? catalog.data : EMPTY;
  const destination = places.find(item=>item.fid===session?.target.fid);
  const [center,setCenter] = useState<Position>();
  const [closedArrival,setClosedArrival] = useState<string>();
  const setExplore = useCallback(() => setFollow(false),[setFollow]);
  const good = usableFix(gps.fix);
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
  const previewLocation = session?.progress.smoothed ?? device?.position;

  useEffect(() => {
    if (!session?.follow || !previewLocation || !good || session.stage==='paused' || session.end) return;
    if (session.stage === 'checking' || session.stage === 'outside' || session.stage === 'retry' || session.stage === 'signal' ||
      session.stage === 'recalculating') {
      setCenter(previous => !previous || meters(previous,previewLocation)>3.5 ? previewLocation : previous);
      return;
    }
    const ahead = track ? pointAt(track,at+14) : previewLocation;
    const target: Position = [(previewLocation[0]*.72+ahead[0]*.28),(previewLocation[1]*.72+ahead[1]*.28)];
    setCenter(previous => !previous || meters(previous,target)>3.5 ? target : previous);
  },[session?.follow,session?.stage,session?.end,previewLocation,good,track,at]);

  if (!session) return <SafeAreaView style={local.screen} edges={['left','right','bottom']}>
    <View style={local.panel}><Empty title="Sin navegación activa" detail="Abre un destino y selecciona Iniciar navegación." />
      <Button label="Volver al mapa" onPress={() => router.navigate('/(tabs)')} /></View>
  </SafeAreaView>;

  function close() {
    end();
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  }

  const route = session.route;
  const metrics = track ? navigationMetrics(track,at) : undefined;
  const progress = track?.total === 0 && session.end==='llegada_aproximada' ? 100 : metrics?.percent;
  const turn = session.progress.next ?? track?.turns.find(item => item.at >= at);
  const step = maneuvers[turn?.move ?? 'continue'];
  const turnDistance = turn ? Math.max(0,Math.round(turn.at-at)) : undefined;
  const showInstruction = !!route && !session.end && (session.stage==='active' || session.stage==='near');
  const statusText = session.message || (session.stage === 'preparing' && gps.status !== 'tracking' ? gps.message :
    session.stage === 'signal' && gps.status !== 'tracking' ? gps.message : messages[session.stage]);
  const activeMinutes = Math.floor(activeDuration(session)/60000);
  const activeSeconds = Math.floor(activeDuration(session)/1000)%60;
  const walked = Math.round((session.committedDistance+session.progress.travelled)/10)*10;
  const destinationHref = placeHref(session.target.ficha ?? 'u-'+session.target.fid);
  const paused = session.stage==='paused';
  const showArrival = session.stage==='arrived' && closedArrival!==session.id;

  return <SafeAreaView style={local.screen} edges={['left','right','bottom']}>
    <View style={local.instruction}>
      <Ionicons name={showInstruction ? step.icon : 'navigate-outline'} color={colors.white} size={24} />
      <View style={ui.fill}>
        <Text style={local.destination} numberOfLines={2}>{session.target.name}</Text>
        <Text accessibilityRole="header" style={local.instructionTitle}>
          {showInstruction ? turnDistance !== undefined && turnDistance > 3 ? 'En '+turnDistance+' m' :
            turnDistance !== undefined ? 'Ahora' : session.stage==='near' ? 'Cerca del destino' : 'Continúa' : messages[session.stage]}
        </Text>
        {showInstruction && <Text style={local.destination}>{session.stage==='near' ? 'Acércate al punto de referencia exterior.' : step.label}</Text>}
      </View>
    </View>
    <View style={local.map}>
      {(destination || route) && <GeographicMap locations={EMPTY} campusLocations={places} destination={destination}
        route={route?.geometria} arrival={route?.llegada.coordinates} gpsStart={route?.origen_gps.coordinates}
        networkPoint={route?.validacion.conexion?.punto.coordinates} device={device}
        lastKnown={session.progress.sample?.position} travelled={pieces?.walked} pendingPath={pieces?.remaining}
        trackingCenter={session.follow && !!device && !paused ? center : undefined}
        onCameraInteraction={setExplore} locateLabel={session.follow ? 'Centrar en mi ubicación' : 'Seguir mi ubicación'}
        onLocate={device && !paused ? () => { setCenter([...device.position]); setFollow(true); } : undefined} showCampusControl showSatellite preferredSatellite={account?.preferencias.mapa_satelital} />}
    </View>
    <ScrollView style={local.panel} contentContainerStyle={local.panelContent} keyboardShouldPersistTaps="handled">
      <Text accessibilityLiveRegion="polite" style={ui.meta}>{statusText}</Text>
      {__DEV__ && gps.samples !== undefined && <Text style={ui.meta}>
        Mediciones GPS en esta suscripción · {gps.samples}{gps.sampleInterval !== undefined ? ' · Último intervalo ' + (gps.sampleInterval / 1000).toFixed(1) + ' s' : ''}
      </Text>}
      {metrics && <View style={local.metrics}>
        <Metric label="Tiempo restante est." value={metrics.minutes+' min'} />
        <Metric label="Distancia restante" value={Math.round(metrics.remaining)+' m'} />
        <Metric label="Progreso del trazado" value={progress+' %'} />
      </View>}
      {progress !== undefined && <View accessibilityRole="progressbar" accessibilityValue={{ min:0,max:100,now:progress }} style={local.progress}>
        <View style={[local.bar,{ width:progress+'%' }]} />
      </View>}
      {session.recalculations>0 && <Text style={ui.meta}>Este progreso corresponde al trazado actual · {walked} m estimados en la sesión.</Text>}
      {route && <Text style={ui.meta}>Llegada exterior aproximada. El tramo punteado indica cercanía a la red.</Text>}
      {(session.stage==='preparing' || session.stage==='resuming' || session.stage==='blocked' ||
        session.stage==='retry' || session.stage==='outside' || session.stage==='signal') && <>
        <Button label={gps.status==='blocked' ? 'Abrir Ajustes' : gps.status==='disabled' ? 'Activar ubicación' :
          (gps.status==='unknown' || gps.status==='denied') ? 'Usar mi ubicación' : 'Reintentar'} compact secondary
          onPress={retry} />
      </>}
      <View style={local.actions}>
        {route && !session.end && <Button label={paused ? 'Reanudar' : 'Pausar'} icon={paused ? 'play-outline' : 'pause-outline'}
          compact secondary onPress={paused ? resume : pause} />}
        <View style={ui.fill}><Button label={session.end ? 'Cerrar' : route ? 'Finalizar ruta' : 'Cancelar'}
          compact onPress={() => {
            if (session.end || !route) { close(); return; }
            Alert.alert('Finalizar ruta', 'Se guardará como finalizada manualmente.', [
              {text:'Continuar',style:'cancel'}, {text:'Finalizar',style:'destructive',onPress:() => end('finalizada')},
            ]);
          }} /></View>
      </View>
      {!session.end && !!places.length && <OriginPicker mode="destination" locations={places} origin={destination} onSelect={fid => {
        const next = places.find(item=>item.fid===fid);
        if (!next || fid===session.target.fid) return;
        Alert.alert('Cambiar destino', 'Se calculará una nueva ruta desde tu ubicación actual.', [
          {text:'Cancelar',style:'cancel'}, {text:'Cambiar',onPress:() => start({fid,name:locationName(next)})},
        ]);
      }} />}
      {session.end && <Button label="Ver ficha" compact secondary onPress={() => router.push(destinationHref)} />}
      <LocationNotices fid={session.target.fid} notices={notices.locations[session.target.fid]} compact />
      <ProximityBanner />
      {routeNotices.filter(item => item.at >= at).slice(0, 2).map(({ notice, place }) =>
        <Chip key={notice.id} label={'Aviso cerca del recorrido · ' + locationName(place)} icon="notifications-outline"
          onPress={() => router.push({ pathname: '/(tabs)/notices', params: { modo: 'cercanos', aviso: notice.id, referencia: String(place.fid) } })} />)}
      <Chip label="Avisos cerca de mí" icon="notifications-outline" onPress={() =>
        router.push({ pathname: '/(tabs)/notices', params: { modo: 'cercanos' } })} />
      <ActivityFeedback />
    </ScrollView>
    <BottomSheet visible={showArrival} title="Llegada aproximada" onClose={() => setClosedArrival(session.id)}
      footer={<Button label="Finalizar" onPress={close} />}>
      <Ionicons name="flag-outline" size={32} color={colors.red} />
      <Text style={ui.rowTitle}>{session.target.name}</Text>
      <Text style={ui.subtitle}>Has llegado al punto de referencia exterior del destino.</Text>
      <Text style={ui.meta}>Tiempo activo · {activeMinutes} min {activeSeconds} s</Text>
      {walked>0 && <Text style={ui.meta}>Distancia recorrida estimada · {walked} m</Text>}
      <Button label={session.target.ficha ? 'Ver piso y ambiente' : 'Ver ficha'} secondary onPress={() => {
        setClosedArrival(session.id);
        router.push(destinationHref);
      }} />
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
  panel:{ maxHeight:'44%',backgroundColor:colors.white,borderTopWidth:1,borderColor:colors.border },
  panelContent:{ gap:8,paddingHorizontal:13,paddingVertical:9 },
  metrics:{ flexDirection:'row',gap:7 },
  measure:{ fontSize:19,color:colors.navy,fontWeight:'800' },
  progress:{ backgroundColor:'#E4ECF5',height:5,borderRadius:4,overflow:'hidden' },
  bar:{ height:5,backgroundColor:'#1769D2' },
  actions:{ flexDirection:'row',gap:8,alignItems:'center' },
});
