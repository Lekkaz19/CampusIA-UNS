import assert from 'node:assert/strict';
import { campusApi } from '../../src/shared/services/campus.ts';
import { distinctCatalogResults, linkedSearchLocations } from '../../src/features/map/mapSearch.ts';
import { compatibleCategory, proximityCount } from '../../src/features/catalog/nearbyFilters.ts';

const signal = new AbortController().signal;
const catalog = await campusApi.locations(signal);
const categories = await campusApi.categories(signal);
for (const [term, fid] of [['EPISI', 10], ['Sistemas', 10], ['Biblioteca Central', 8], ['Comedor Universitario', 1], ['Puerta 2', 30], ['Bibliteca', 8]]) {
  const results = distinctCatalogResults(await campusApi.search(term, undefined, signal, undefined, 18));
  assert.ok(results.some(result => linkedSearchLocations(catalog, result).some(place => place.fid === fid)), term);
}
const rooms = await campusApi.search('Agroindustrial AG-1', undefined, signal, 'aulas', 18);
const room = rooms.find(item => item.tipo === 'ambiente' && item.nombre.includes('AG-1'));
assert.ok(room && room.piso >= 1);
assert.deepEqual(linkedSearchLocations(catalog, room).map(place => place.fid), [25]);
assert.deepEqual(linkedSearchLocations(catalog, { ...room, ubicaciones_fid: [] }), []);
assert.deepEqual(await campusApi.search('xyzjf1sinresultados', undefined, signal, undefined, 18), []);
assert.equal(compatibleCategory(categories, 'sanitarios'), 5);
assert.equal(compatibleCategory(categories, 'bibliotecas'), 3);
assert.equal(compatibleCategory(categories, 'comedor'), 3);
assert.equal(compatibleCategory(categories, 'laboratorios'), undefined);
assert.equal(proximityCount(1, false), '1 lugar próximo');
assert.equal(proximityCount(2, false), '2 lugares próximos');
assert.equal(proximityCount(1, true), '1 aviso cercano');
assert.equal(proximityCount(0, true), '0 avisos cercanos');
assert.deepEqual((await campusApi.nearbyPlaces({ referencia: 4, radio: 300, categoria: 1 }, signal))
  .resultados.map(item => item.fid), [3]);

const originalFetch = globalThis.fetch;
let count = 0;
try {
  globalThis.fetch = (...args) => { count++; return originalFetch(...args); };
  const request = () => campusApi.search('Puerta 1 de la UNS', undefined, signal, undefined, 11);
  const [map, search] = await Promise.all([request(), request()]);
  assert.deepEqual(map, search);
  await request();
  assert.equal(count, 1, 'Dos consumidores y una búsqueda repetida comparten la respuesta');
} finally {
  globalThis.fetch = originalFetch;
}
console.log('Búsqueda real, vínculos de ambientes, filtros, cantidades y reutilización HTTP verificados.');
