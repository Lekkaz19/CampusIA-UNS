import assert from 'node:assert/strict';
import { floorInventory } from '../../src/features/catalog/roomInventory.ts';
import { roomVisual } from '../../src/features/catalog/campusCategories.ts';
import { cachedRequest, invalidateCachedRequest } from '../../src/api/requestCache.ts';

const room = { id: 1, piso: 2, nombre: 'Laboratorio con un nombre extenso de referencia' };
assert.deepEqual(floorInventory([room], [2, 1]), [
  { number: 1, rooms: [] }, { number: 2, rooms: [room] },
]);
assert.deepEqual(floorInventory([room]), [{ number: 2, rooms: [room] }]);
assert.deepEqual(floorInventory([], []), []);
assert.equal(new Set(['Aula académica', 'Laboratorio', 'Oficina', 'Auditorio', null].map(type => roomVisual(type).icon)).size, 5);

const signal = new AbortController().signal;
const key = 'prueba:/ubicaciones/10';
let finishOld;
const oldRead = cachedRequest(key, signal, 1000, () => new Promise(resolve => { finishOld = resolve; }));
invalidateCachedRequest(key);
finishOld('texto anterior');
assert.equal(await oldRead, 'texto anterior');
assert.equal(await cachedRequest(key, signal, 1000, async () => 'texto actualizado'), 'texto actualizado');
assert.equal(await cachedRequest(key, signal, 1000, async () => 'no debería consultar'), 'texto actualizado');
console.log('Inventario por piso, iconos de ambientes e invalidación tras guardar verificados.');
