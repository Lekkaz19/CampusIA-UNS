import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GPS_DOT_SIZE, routeViewport, visibleGpsAccuracy, walkingViewport } from '../../src/features/map/routeViewport.ts';
import { replay } from './caracterizar_campo_h644.mjs';
import { exitNavigation, prepareNavigation, finishNavigation, distanceSummary, arrivalNeedsWarning, record, reusePreparedNavigation, stopped } from '../../src/features/navigation/navigationSessionModel.ts';
import { campusApi } from '../../src/shared/services/campus.ts';
import { activeNavigationFix, advance, buildTrack, canStartNavigation, currentNavigationReply, collectInitialFix, stableInitialFix, emptyProgress, followBearing, meters, NAV, navigationMetrics,
  pointAt, project, recalculationAvailable, splitTrack, usableFix } from '../../src/features/navigation/navigationModel.ts';

const { signal } = new AbortController();
const timestamp = Date.now();
const sample = (position, index, accuracy = 3, speed = 1.4) =>
  ({ position, accuracy, speed, timestamp: timestamp + index * 3500 });
const syntheticTrack = buildTrack([[0, 0], [.001, 0]]);
const offPath = [0, .00019];
const arrival = pointAt(syntheticTrack, syntheticTrack.total);
assert.equal(followBearing(355, 3), 355);
assert.equal(followBearing(350, 35), 18);
assert.equal(followBearing(90, 270), 62);
assert.equal(followBearing(62, undefined), 62);
let reacquired = { ...emptyProgress(), at: 10, travelled: 10, sample: sample(pointAt(syntheticTrack, 10), 0) };
for (const [index, distance] of [[5, 63], [6, 68], [7, 73]]) {
  const result = advance(syntheticTrack, reacquired, sample(pointAt(syntheticTrack, distance), index), arrival);
  reacquired = result.progress;
  assert.equal(reacquired.travelled, 10, 'No se suma distancia durante la pérdida de señal');
}
assert.ok(Math.abs(reacquired.at - 73) < .01, 'Una referencia clara recupera los metros restantes');
assert.equal(reacquired.recovering, undefined);
assert.equal(activeNavigationFix('ready', sample(offPath, 0), timestamp, timestamp), false);
assert.equal(activeNavigationFix('tracking', sample(offPath, 0), timestamp + 1, timestamp + 1), false);
assert.equal(activeNavigationFix('tracking', sample(offPath, 1), timestamp, timestamp + 3500), true);
let joining = { ...emptyProgress(), joiningFrom: offPath };
for (let i = 0; i < 5; i++) {
  const update = advance(syntheticTrack, joining, sample(offPath, i, 3, 0), arrival);
  assert.equal(update.status, 'joining');
  assert.equal(update.progress.at, 0);
  assert.equal(update.progress.travelled, 0);
  joining = update.progress;
}
for (const [i, p] of [[5, [0, .00010]], [6, [0, .00003]], [7, [.00008, 0]], [8, [.000125, 0]], [9, [.00017, 0]]]) {
  joining = advance(syntheticTrack, joining, sample(p, i, 3, 0), arrival).progress;
}
assert.equal(joining.joiningFrom, undefined);
assert.ok(joining.at > 0);
const still = replay(Array(19).fill(5));
assert.ok(still.every(step => step.progress.at === 0 && step.progress.travelled === 0 &&
  step.progress.smoothed === still[0].progress.smoothed && step.status !== 'deviated'));
const nearNoise = replay([11, 13, 12, 11, 13, 12], { ...emptyProgress(), at: 11 });
assert.ok(nearNoise.every(step => step.progress.travelled === 0 && step.status !== 'arrived'));
const actualMotion = replay([0, 3, 6, 9, 12, 15]);
assert.ok(actualMotion.at(-1).progress.travelled >= 12);
let shortDeviation = emptyProgress();
for (const [index, p] of [[0, [0, 0]], [1, [0, .00018]], [2, [0, 0]], [3, [0, 0]]]) {
  const update = advance(syntheticTrack, shortDeviation, sample(p, index, 3, 0), arrival);
  assert.notEqual(update.status, 'deviated');
  shortDeviation = update.progress;
}
assert.equal(shortDeviation.travelled, 0);
const jitter = replay(Array.from({ length: 19 }, (_, index) => index % 2 ? 9 : 0));
assert.ok(jitter.every(step => step.progress.at === 0 && step.progress.travelled === 0));
const stationaryNear = replay([11, 11, 11, 11], { ...emptyProgress(), at: 7 });
assert.equal(stationaryNear.at(-1).status, 'near');
assert.equal(stationaryNear.at(-1).progress.travelled, 0);
let lagging = emptyProgress();
for (let i = 0; i < 3; i++) {
  const step = advance(syntheticTrack, lagging, sample(arrival, i), arrival);
  assert.equal(step.status, i === 2 ? 'near' : 'ambiguous');
  lagging = step.progress;
}
assert.equal(lagging.at, 0);
assert.equal(lagging.travelled, 0);
const draftSession = { id: 'candidate', target: { fid: 10, name: 'EPISI' }, recalculations: 0, route: { llegada: { coordinates: arrival } }, startedAt: timestamp, stage: 'near',
  activeMs: 0, activeFrom: timestamp, progress: stationaryNear.at(-1).progress, committedDistance: 0 };
assert.equal(finishNavigation(draftSession, 'finish', timestamp + 4500).end, 'finalizada');
const confirmed = finishNavigation(draftSession, 'confirmArrival', timestamp + 4500);
assert.equal(confirmed.stage, 'arrived');
assert.equal(confirmed.end, 'llegada_aproximada');
assert.equal(confirmed.activeMs, 4500);
assert.equal(finishNavigation(confirmed, 'confirmArrival'), undefined);
assert.equal(finishNavigation(confirmed, 'finish'), undefined);
assert.equal(record(confirmed, timestamp + 4500).distancia_aprox_m, null);
assert.equal(record(confirmed, timestamp + 4500).segundos_activos, 5);
assert.equal(arrivalNeedsWarning(draftSession, sample([0, 0], 0), timestamp), true);
assert.equal(arrivalNeedsWarning(draftSession, sample(arrival, 0), timestamp), false);
const consultSource = readFileSync(new URL('../../src/features/navigation/GeographicRoute.tsx', import.meta.url), 'utf8');
const sessionSource = readFileSync(new URL('../../src/features/navigation/NavigationProvider.tsx', import.meta.url), 'utf8');
const sessionModel = readFileSync(new URL('../../src/features/navigation/navigationSessionModel.ts', import.meta.url), 'utf8');
const navigationScreen = readFileSync(new URL('../../src/features/navigation/NavigationScreen.tsx', import.meta.url), 'utf8');
const nearbySheet = readFileSync(new URL('../../src/features/notices/NavigationNearbyNotices.tsx', import.meta.url), 'utf8');
assert.doesNotMatch(consultSource, /remember(?:Catalog|Gps)Route|saveNavigation/);
assert.match(consultSource, /setPlaying\(false\); setStarted\(false\); setFrame\(0\)/);
assert.match(sessionModel, /progress:emptyProgress\(\),\s*stage:'preparing'/);
assert.match(sessionSource, /const initial = prepareNavigation\(scope.current, target\)/);
assert.match(sessionSource, /update\(seeded \?\? \{ \.\.\.initial, previewRoute \}\)/);
assert.match(sessionSource, /activeNavigationFix\(status, reading, value.minReading\)\) return 'unavailable';\s*void calculate\(value, reading, 'reroute'\)/);
assert.match(consultSource, /const canNavigate = !sameOrigin && live/);
assert.match(navigationScreen, /!session.end && showGpsStatus && <View/);
assert.match(navigationScreen, /near && !suggestArrival && <Chip label="He llegado"/);
assert.doesNotMatch(sessionSource, /setInterval|next\.status === 'arrived'/);
assert.match(navigationScreen, /title="Avisos cercanos"\s+onPress=\{\(\) => \{ setOptions\(false\); setNearbyFor\(session\.id\);/);
assert.doesNotMatch(navigationScreen, /\/\(tabs\)\/notices/);
assert.match(navigationScreen, /useFocusEffect\(useCallback\(\(\) => \(\) => leave\(\)/);
assert.match(nearbySheet, /proximityApi\.nearbyNotices/);
assert.match(nearbySheet, /reply\?\.estado === 'ok' && !items\.length/);
assert.doesNotMatch(nearbySheet, /router\.|useNavigationSession/);
assert.match(sessionSource, /const result = exitNavigation\(current\.current, id, scope\.current\);\s*if \(!result\) return;\s*cancelRequest\(\);\s*update\(\);/);

// An orphan active session keeps the shared observer in tracking, which the next route cannot start from.
const firstSession = { ...prepareNavigation('guest', { fid:10, name:'EPISI' }, timestamp),
  stage:'active', startedAt:timestamp, activeFrom:timestamp, progress:{ ...emptyProgress(), at:26, travelled:26 } };
assert.equal(stopped(firstSession.stage), false);
const departureFix = sample([0, 0], 0);
assert.equal(canStartNavigation('tracking', departureFix, true, timestamp), false);
assert.equal(canStartNavigation('ready', departureFix, true, timestamp), true);
const left = exitNavigation(firstSession, firstSession.id, 'guest', timestamp + 5000);
assert.equal(left.history.estado, 'cancelada');
assert.equal(left.history.id, firstSession.id);
assert.equal(exitNavigation(undefined, firstSession.id, 'guest'), undefined);
const pausedSession = { ...firstSession, stage:'paused', activeMs:3000, activeFrom:undefined };
assert.equal(exitNavigation(pausedSession, pausedSession.id, 'guest', timestamp + 5000).history.segundos_activos, 3);
const finished = finishNavigation(firstSession, 'finish', timestamp + 5000);
assert.equal(exitNavigation(finished, finished.id, 'guest').history, undefined);
const secondSession = prepareNavigation('guest', { fid:2, name:'Puerta 1' }, timestamp + 5000);
assert.notEqual(firstSession.id, secondSession.id);
assert.equal(secondSession.progress.at, 0);
assert.equal(exitNavigation(secondSession, firstSession.id, 'guest'), undefined);
assert.equal(exitNavigation(secondSession, secondSession.id, 'otra-cuenta'), undefined);
assert.equal(currentNavigationReply(secondSession, firstSession, 'guest', signal), false);
assert.ok(!/0 m/.test(distanceSummary(confirmed)));
const first = sample([0, 0], 0);
const coherent = [first, sample([.00001, 0], 1), sample([.00002, 0], 2)];
assert.equal(stableInitialFix(coherent), coherent[1]);
assert.deepEqual(collectInitialFix(coherent, coherent[2]), coherent);
assert.equal(stableInitialFix([first, coherent[1], sample([.0003, 0], 2)]), undefined);
// Pose de camara y capas visuales. Las interacciones nativas se validan en Android.
const startPoint = [0, 0];
const shortDestination = [.000117, 0];
const longDestination = [.006, 0];
const portrait = { width: 360, height: 520 };
const compact = { width: 320, height: 150 };
const shortFrame = routeViewport([startPoint, shortDestination], portrait);
assert.ok(shortFrame.longitudeDelta > .0008 && shortFrame.longitudeDelta < .002);
assert.ok(shortFrame.latitude > startPoint[1], 'Los controles de arriba reservan espacio dentro del mapa');
assert.equal(routeViewport([startPoint], { width: 0, height: 0 }), undefined);
const smallFrame = routeViewport([startPoint, shortDestination], compact);
assert.ok(smallFrame.latitudeDelta * 111320 >= 104.99);
const approach = [-.00022, 0];
assert.ok(routeViewport([approach, startPoint, shortDestination], portrait).longitude < 0);
const longFrame = routeViewport([startPoint, longDestination], portrait);
assert.ok(longFrame.longitudeDelta > .006);
const firstLeg = walkingViewport([startPoint, longDestination], startPoint, [.00045, 0], portrait);
assert.ok(firstLeg.longitudeDelta < longFrame.longitudeDelta / 3);
assert.deepEqual(walkingViewport([startPoint, shortDestination], startPoint, shortDestination, portrait), shortFrame);
assert.equal(GPS_DOT_SIZE, 18);
for (const invalid of [null, NaN, Infinity, -1, 0, 31]) assert.equal(visibleGpsAccuracy(invalid), undefined);
for (const valid of [3, 12, 30]) assert.equal(visibleGpsAccuracy(valid), valid);
const mapSource = readFileSync(new URL('../../src/features/map/GeographicMap.tsx', import.meta.url), 'utf8');
assert.equal([...mapSource.matchAll(/<Marker key="gps" moving\b/g)].length, 1);
assert.doesNotMatch(mapSource, /showsUserLocation|radius=\{(?:2\.8|3\.5)\}/);
assert.match(mapSource, /quality\(reading\) !== 'stale'/);
assert.match(mapSource, /!previous \|\| previous\.route !== route/);
assert.match(mapSource, /nativeReady \|\| !laidOut/);
assert.match(mapSource, /onRegionWillChange=.*nativeEvent\.userInteraction\) userGesture\(\)/);
assert.match(mapSource, /command\?\.kind === 'follow'/);
assert.match(mapSource, /lastFollow\.current !== trackingCenter/);
const locations = await campusApi.locations(signal);
const name = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const find = text => {
  const item = locations.find(item => name(item.nombre).includes(name(text)));
  assert.ok(item, text);
  return item.fid;
};
const testRoutes = [
  [2, 10, 'Puerta 1 → EPISI'],
  [find('Puerta 2'), find('Biblioteca Central'), 'Puerta 2 → Biblioteca Central'],
  [find('Plaza Central'), find('Pool de Aulas'), 'Plaza Central → Pool de Aulas'],
  [find('Comedor Universitario'), 10, 'Comedor Universitario → EPISI'],
];
const durations = [];
let reference;
for (const [origin, destination, label] of testRoutes) {
  const route = await campusApi.route(origin, destination, signal);
  assert.equal(route.estado, 'ok', label);
  if (origin === 2 && destination === 10 && !process.env.EXPO_PUBLIC_CARTOGRAPHY_NETWORK) {
    assert.equal(route.distancia_m, 325.31);
    assert.equal(route.tramos, 20);
  }
  const track = buildTrack(route.geometria.coordinates);
  if (origin === 2) reference = track;
  assert.ok(Math.abs(track.total - route.distancia_m) < route.distancia_m * .02, label);
  const target = pointAt(track, track.total);
  let result = { progress: emptyProgress() };
  for (let index = 0; index <= Math.ceil(track.total / 5) + 3; index++) {
    const position = pointAt(track, index * 5);
    const start = performance.now();
    result = advance(track, result.progress, sample(position, index), target);
    durations.push(performance.now() - start);
    if (result.status === 'near') {
      assert.ok(meters(position, target) + 3 <= NAV.arrivalM);
      break;
    }
    assert.notEqual(result.status, 'deviated', label);
  }
  assert.equal(result.status, 'near', label);
  assert.ok(result.progress.travelled >= track.total - NAV.arrivalM, label);
  assert.equal(navigationMetrics(track, track.total / 2).percent, 50);
  assert.equal(navigationMetrics(track, track.total / 2).minutes, Math.ceil(track.total / 156));
  assert.equal(navigationMetrics(track, track.total).remaining, 0);
  assert.ok(track.turns.every((turn, index) => !index || turn.at - track.turns[index - 1].at >= NAV.maneuverSpacingM));
  assert.deepEqual(splitTrack(track, track.total / 2).walked.at(-1), pointAt(track, track.total / 2));
  console.log(`${label}: ${route.distancia_m} m, ${track.turns.length} giros sugeridos, llegada sintética`);
}

const target = pointAt(reference, reference.total);
const origin = pointAt(reference, 0);
let impreciseArrival = { ...emptyProgress(), at: reference.total };
for (let i = 0; i < 4; i++) {
  const outcome = advance(reference, impreciseArrival, sample(target, i, 12, 0), target);
  assert.notEqual(outcome.status, 'near');
  impreciseArrival = outcome.progress;
}
let confirmedArrival = false;
for (let i = 4; i < 7; i++) {
  const outcome = advance(reference, impreciseArrival, sample(target, i, 3, 0), target);
  confirmedArrival = outcome.status === 'near';
  impreciseArrival = outcome.progress;
}
assert.ok(confirmedArrival);
let stationary = emptyProgress();
for (let i = 0; i < 12; i++) {
  stationary = advance(reference, stationary, sample(pointAt(reference, i % 3), i, 6, 0), target).progress;
}
assert.equal(stationary.travelled, 0);
assert.equal(stationary.at, 0);
assert.equal(usableFix(sample(origin, 0, 25), timestamp), false);
assert.equal(usableFix(sample(origin, 0), timestamp + NAV.maxAgeMs + 1), false);
assert.equal(advance(reference, stationary, sample(origin, 11), target).status, 'unchanged');
const jumped = advance(reference, stationary, sample(target, 12), target);
assert.equal(jumped.status, 'unstable');
const afterGap = advance(reference, stationary, sample(pointAt(reference, 15), 19), target);
assert.equal(afterGap.progress.travelled, 0);
assert.equal(afterGap.progress.at, stationary.at);
let reversing = emptyProgress();
for (const [index, at] of [0, 5, 10, 15, 20, 25, 30, 25, 20, 15].entries()) {
  reversing = advance(reference, reversing, sample(pointAt(reference, at), index), target).progress;
}
assert.ok(reversing.at < 25);
assert.ok(reversing.travelled > 30);

const active = { id: 'ruta-a', owner: 'cuenta-a' };
assert.equal(currentNavigationReply(active, active, 'cuenta-a', signal), true);
assert.equal(currentNavigationReply(active, active, 'cuenta-b', signal), false);
assert.equal(currentNavigationReply({ ...active, id: 'ruta-b' }, active, 'cuenta-a', signal), false);
assert.equal(currentNavigationReply(active, active, 'cuenta-a', AbortSignal.abort()), false);
assert.equal(recalculationAvailable(true, undefined, timestamp), false);
assert.equal(recalculationAvailable(false, timestamp - NAV.retryMs + 1, timestamp), false);
assert.equal(recalculationAvailable(false, timestamp - NAV.retryMs, timestamp), true);

// Se elige un desvío reproducible en otro camino del grafo, no un punto inventado.
let diversion;
for (const location of locations) {
  if ([2, 10].includes(location.fid)) continue;
  const alternate = await campusApi.route(2, location.fid, signal);
  if (!alternate.geometria) continue;
  const track = buildTrack(alternate.geometria.coordinates);
  let state = emptyProgress();
  let detected = 0;
  for (let index = 0; index * 5 <= track.total; index++) {
    const fix = sample(pointAt(track, index * 5), index);
    const result = advance(reference, state, fix, target);
    state = result.progress;
    if (result.status === 'checking') detected++;
    if (result.status !== 'deviated') continue;
    assert.ok(detected >= 2);
    const [longitud, latitud] = fix.position;
    const start = performance.now();
    const measurement = { longitud, latitud, precision_m: 3, medido: new Date().toISOString() };
    const reply = await campusApi.coordinateRoute(measurement, 10, signal);
    if (reply.estado !== 'ok') continue;
    const measured = Date.parse(measurement.medido);
    const preparing = prepareNavigation('test', { fid: 10, name: 'EPISI' }, measured);
    const live = { ...fix, accuracy: 3, timestamp: measured };
    assert.equal(reusePreparedNavigation(preparing, { route: reply, reading: measurement }, live, measured)?.stage, 'active');
    assert.equal(reusePreparedNavigation(preparing, { route: reply, reading: measurement },
      { ...live, timestamp: measured + 46_000 }, measured + 46_000), undefined);
    assert.equal(reusePreparedNavigation(preparing, { route: reply, reading: measurement },
      { ...live, position: [0, 0] }, measured), undefined);
    const rerouted = buildTrack(reply.geometria.coordinates);
    assert.equal(reply.destino, 10);
    assert.ok(meters(rerouted.points[0], reply.validacion.conexion.punto.coordinates) < 1);
    assert.ok(meters(rerouted.points.at(-1), reply.llegada.coordinates) < 1);
    assert.ok(project(reference, fix.position, 0, 25).nearest.separation >= NAV.deviationM);
    await assert.rejects(campusApi.coordinateRoute(measurement, 2147483647, signal), { status: 404 });
    const lowAccuracy = await campusApi.coordinateRoute({ ...measurement, precision_m: 60 }, 10, signal);
    assert.equal(lowAccuracy.estado, 'origen_no_apto');
    assert.ok(!('geometria' in lowAccuracy));
    diversion = { path: location.nombre, duration: performance.now() - start, distance: reply.distancia_red_m };
    break;
  }
  if (diversion) break;
}
assert.ok(diversion, 'La red real debe proporcionar un desvío enrutable');
durations.sort((a, b) => a - b);
console.log(`Desvío sostenido y recálculo HTTP por ${diversion.path}: ${diversion.distance} m en ${diversion.duration.toFixed(1)} ms`);
console.log(`Proyección y avance: p95 ${durations[Math.ceil(durations.length * .95) - 1].toFixed(3)} ms, ${durations.length} muestras`);
console.log('También se verificaron inmovilidad, precisión, caducidad, duplicación, salto, reanudación, retroceso y respuestas obsoletas.');
