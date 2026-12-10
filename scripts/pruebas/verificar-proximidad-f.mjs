import assert from 'node:assert/strict';
import { campusApi } from '../../src/shared/services/campus.ts';
import { canPresent, observePresence, proximityLimits } from '../../src/features/notices/proximityModel.ts';
import { quality } from '../../src/features/navigation/gpsModel.ts';
import { canStartNavigation } from '../../src/features/navigation/navigationModel.ts';

const signal = new AbortController().signal;
let previous;
for (const radio of [50, 100, 200, 300]) {
  const reply = await campusApi.nearbyPlaces({ referencia: 2, radio }, signal);
  assert.equal(reply.estado, 'ok');
  assert.equal(reply.origen, 'referencia');
  const distances = reply.resultados.map(place => place.distancia_m);
  assert.deepEqual(distances, [...distances].sort((a, b) => a-b));
  assert.ok(distances.every(distance => distance <= radio));
  assert.ok(previous === undefined || distances.length >= previous);
  previous = distances.length;
  console.log(`Entorno de Puerta 1, ${radio} m: ${distances.length} ubicaciones`);
}
const origin = await campusApi.location(10, signal);
const [longitud, latitud] = origin.geometria.coordinates;
const gps = { longitud, latitud, precision_m: 3, medido: new Date().toISOString() };
const precise = await campusApi.nearbyPlaces({ gps, radio: 100, servicio: 'sanitarios' }, signal);
assert.deepEqual(precise.resultados.map(place => place.fid), [15]);
assert.equal((await campusApi.nearbyPlaces({ gps: { ...gps, precision_m: 40 }, radio: 100 }, signal)).estado, 'imprecisa');
assert.equal((await campusApi.nearbyPlaces({ gps: { ...gps, medido: new Date(0).toISOString() }, radio: 100 }, signal)).estado, 'desactualizada');
assert.equal((await campusApi.nearbyPlaces({ gps: { ...gps, longitud: 0, latitud: 0 }, radio: 100 }, signal)).estado, 'fuera');
const canceled = AbortSignal.abort();
await assert.rejects(campusApi.nearbyPlaces({ referencia: 2, radio: 50 }, canceled), { name: 'AbortError' });
const context = {};
for (const question of ['¿Dónde está el baño más cercano?', '¿Hay una biblioteca cerca?', '¿Qué servicios hay cerca de mí?',
  '¿Cuál es la puerta más cercana?', '¿Hay avisos cerca de mi ubicación?', '¿Cómo llego al servicio higiénico más cercano?',
  '¿Qué lugares tengo a 100 metros?', '¿Qué hay cerca de EPISI?', '¿Hay algún aviso importante cerca del comedor?']) {
  const result = await campusApi.assistant(question, context, signal, { gps });
  assert.match(result.texto, /línea recta|coincidencias|avisos vigentes/i, question);
  if (/servicio higiénico/.test(question)) assert.ok(result.acciones.some(action => action.tipo === 'ruta' && action.origen_gps));
}
assert.equal((await campusApi.assistant('¿Qué lugares tengo cerca?', context, signal)).contexto.pendiente, 'origen_cercania');
let proximity = observePresence(undefined, 30, 4, 1000, 50);
assert.equal(proximity.inside, false);
assert.equal(observePresence(proximity, 49, 4, 5000, 50), undefined);
proximity = observePresence(proximity, 31, 4, 9000, 50);
assert.equal(proximity.inside, true);
assert.equal(canPresent(proximity, 'revision-1', undefined, 9000), true);
assert.equal(canPresent({ ...proximity, announced: 'revision-1' }, 'revision-1', 9000, 9000 + proximityLimits.repeat), false);
assert.equal(canPresent(proximity, 'revision-1', 9000, 13_000), false);
assert.equal(canPresent(proximity, 'revision-2', undefined, 13_000), true);
assert.equal(observePresence(proximity, 55, 4, 13000, 50).inside, true);
assert.equal(observePresence(proximity, 73, 4, 15000, 50).inside, true);
assert.equal(observePresence(proximity, 78, 4, 17000, 50), undefined);
assert.equal(observePresence(undefined, 34, 4, 50000, 50).inside, false);
assert.equal(quality({ accuracy: 25, timestamp: Date.now() }), 'imprecise');
const now = Date.now();
const fix = { position: [longitud, latitud], accuracy: 5, timestamp: now };
assert.equal(canStartNavigation('ready', fix, true, now), true);
assert.equal(canStartNavigation('validating', fix, true, now), true);
assert.equal(canStartNavigation('ambiguous', fix, true, now), true);
for (const status of ['outside', 'imprecise', 'disabled', 'denied', 'blocked', 'backendError']) {
  assert.equal(canStartNavigation(status, fix, true, now), false);
}
assert.equal(canStartNavigation('ready', fix, false, now), false);
assert.equal(canStartNavigation('ready', fix, true, now + 13_000), false);
console.log('Consultas HTTP, GPS sintético, cancelación, Mimi e histéresis de entrada y salida verificados.');
