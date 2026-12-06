import assert from 'node:assert/strict';
import { campusApi, CampusApiError } from '../../src/shared/services/campus.ts';
import { buildingIds, floorLabel, locationEntry, locationId, roomEntry, searchEntry } from '../../src/features/catalog/catalogEntry.ts';

import { clusterLocations, filterMapLocations } from '../../src/features/map/markerClusters.ts';

const { signal } = new AbortController();
const nativeFetch = globalThis.fetch;
let requests = 0;
globalThis.fetch = (...args) => {
  requests++;
  return nativeFetch(...args);
};
const mapStart = performance.now();
await Promise.all([campusApi.locations(signal), campusApi.categories(signal)]);
const coldMap = performance.now() - mapStart;
assert.equal(requests, 2);
const warmStart = performance.now();
await Promise.all([campusApi.locations(signal), campusApi.categories(signal)]);
const warmMap = performance.now() - warmStart;
assert.equal(requests, 2);
console.log('Mapa · datos en cliente Node: ' + coldMap.toFixed(2) + ' ms en frío / ' +
  warmMap.toFixed(2) + ' ms con caché; 2 / 0 peticiones.');
const [health, locations, categories, buildings, map, episi] = await Promise.all([
  campusApi.health(signal), campusApi.locations(signal), campusApi.categories(signal),
  campusApi.buildings(signal), campusApi.map(signal), campusApi.location(10, signal),
]);

assert.equal(health.estado, 'ok');
assert.equal(locations.length, 34);
assert.equal(categories.length, 9);
assert.equal(buildings.length, 14);
assert.equal(locations.flatMap(location => location.aliases).length, 8);
assert.equal(locationId(locationEntry(episi).key), 10);

const inventory = [];
const registeredFloors = new Map();
for (const building of buildings) {
  const detail = await campusApi.building(building.id, signal);
  assert.equal(detail.edificio.id, building.id);
  assert.ok(Array.isArray(detail.pisos));
  assert.ok(detail.ambientes.every(room => detail.pisos.includes(room.piso)));
  registeredFloors.set(building.id, detail.pisos);
  inventory.push(...detail.ambientes.map(room => ({ building, room })));
}
assert.equal(inventory.length, 140);
assert.equal([...registeredFloors.values()].flat().length, 36);
assert.ok(locations.some(location => location.nombre?.includes('Comedor Universitario')));
const social = buildings.find(building => /comunicaci[oó]n social/i.test(building.nombre));
assert.ok(social);
assert.equal(registeredFloors.get(social.id).length, 3);
assert.equal(inventory.filter(item => item.building.id === social.id).length, 8);
for (const name of ['Agroindustrial AG-1', 'Pool de Aulas', 'EPISI']) {
  const results = await campusApi.search(name, undefined, signal);
  assert.ok(results.length, name);
  const resolved = results.flatMap(item => item.edificio_id ? [item.edificio_id] :
    buildings.filter(building => building.ubicaciones_fid.some(fid => item.ubicaciones_fid.includes(fid))).map(building => building.id));
  assert.ok(resolved.some(id => inventory.some(({ building }) => building.id === id)), name);
}
assert.ok(buildings.some(building => building.ubicaciones_fid.length === 0));
assert.ok(inventory.every(({ room }) => room.piso_simulado && /^Piso \d+$/.test(floorLabel(room))));
const withCode = inventory.find(({ room }) => /\d/.test(room.nombre));
assert.ok(withCode);
const roomResults = await campusApi.search(withCode.room.nombre, 'ambiente', signal);
const match = roomResults.find(item => item.id === withCode.room.id);
assert.ok(match);
assert.deepEqual(buildingIds(searchEntry(match).key), {
  building: withCode.building.id, room: withCode.room.id,
});
assert.equal(searchEntry(match).key, roomEntry(withCode.building, withCode.room).key);
assert.ok((await campusApi.search('EPISI', 'ubicacion', signal)).some(item => item.id === 10));
assert.equal((await campusApi.search('zzinscripcion-no-existe-zz', undefined, signal)).length, 0);
for (const [query, name] of [
  ['biblioteka', 'Biblioteca Central'], ['pol de aulas', 'Pool de Aulas'], ['ing sistemas', 'EPISI'],
  ['centro d idiomas', 'CEIDUNS'], ['donde almorsar', 'Comedor Universitario'], ['servicios higiénicos', 'Baño'],
  ['enfermería', 'Escuela Profesional de Enfermería'], ['lab', 'LABORATORIO'],
]) {
  const entries = await campusApi.search(query, undefined, signal);
  assert.ok(entries.slice(0, 3).some(item => item.nombre?.includes(name)), query);
}
const aCategory = await campusApi.search('', undefined, signal, 'laboratorios', 6);
assert.ok(aCategory.length > 0 && aCategory.length <= 6);
assert.ok(aCategory.every(item => item.tipo === 'ambiente'));

const points = map.features.filter(feature => feature.geometry.type === 'Point');
const paths = map.features.filter(feature => feature.geometry.type === 'LineString');
assert.equal(points.length, 34);
assert.equal(paths.length, 107);
const wide = clusterLocations(locations, { width: 360, height: 500, longitudeDelta: 0.01, latitudeDelta: 0.01 });
const close = clusterLocations(locations, { width: 360, height: 500, longitudeDelta: 0.0003, latitudeDelta: 0.0003 });
assert.ok(wide.length < close.length && close.length <= locations.length);
assert.equal(close.flatMap(cluster => cluster.locations).length, 34);
for (const category of categories) {
  const points = filterMapLocations(locations, category.id);
  assert.ok(points.every(point => point.categoria_id === category.id));
  const groups = clusterLocations(points, { width: 360, height: 500, longitudeDelta: 0.01, latitudeDelta: 0.01 });
  assert.ok(groups.flatMap(group => group.locations).every(point => point.categoria_id === category.id));
  if (category.nombre !== 'Acceso') assert.ok(!points.some(point => point.fid === 30));
}
const startChat = await campusApi.assistant('Toy en la puerta uno', {}, signal);
const destinationChat = await campusApi.assistant('Oe donde queda sistemas', startChat.contexto, signal);
const tripChat = await campusApi.assistant('Y como llego', destinationChat.contexto, signal);
assert.equal(tripChat.distancia_m, 325.31);
assert.ok(tripChat.acciones.some(action => action.tipo === 'ruta' && action.origen === 2 && action.destino === 10));
assert.ok(points.every(({ geometry: { coordinates: [lon, lat] } }) => lon < -78 && lon > -79 && lat < -8 && lat > -10));

const outbound = await campusApi.route(2, 10, signal);
const inbound = await campusApi.route(10, 2, signal);
assert.equal(outbound.estado, 'ok');
assert.equal(outbound.distancia_m, 325.31);
assert.equal(outbound.tramos, 20);
assert.equal(outbound.tramos_detalle.length, 20);
assert.equal(Math.round(outbound.tramos_detalle.reduce((total, tramo) => total + tramo.distancia_m, 0) * 100), 32531);
assert.equal(outbound.precision_llegada, 'aproximada');
assert.ok(outbound.geometria && inbound.geometria);
assert.deepEqual(outbound.geometria.coordinates, inbound.geometria.coordinates.toReversed());

const shared = await campusApi.route(28, 29, signal);
assert.equal(shared.estado, 'nodo_compartido');
assert.equal(shared.distancia_m, 0);
assert.equal(shared.geometria, null);
assert.equal((await campusApi.route(2, 2, signal)).estado, 'mismo_destino');
await assert.rejects(campusApi.route(2, 999999, signal), error => error instanceof CampusApiError && error.status === 404);

const cancelled = new AbortController();
cancelled.abort();
await assert.rejects(campusApi.locations(cancelled.signal), { name: 'AbortError' });
globalThis.fetch = () => Promise.reject(new Error('Sin red para la prueba'));
await assert.rejects(campusApi.health(signal), error => error instanceof CampusApiError && /conectar/.test(error.message));
globalThis.fetch = nativeFetch;

console.log('API y cliente TypeScript verificados: catálogo, 8 alias, 140 ambientes, 141 geometrías y ruta de 325,31 m.');
