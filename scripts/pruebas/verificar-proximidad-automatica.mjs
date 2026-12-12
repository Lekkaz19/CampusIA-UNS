import assert from 'node:assert/strict';
import { isCurrentNearbyNotice, nearbyQuery, nextNearbyMeasurement } from '../../src/features/catalog/nearbyPosition.ts';

const now = 1_800_000_000_000;
const fix = (meters, seconds, accuracy = 5) => ({
  position: [meters / 111_195, 0], timestamp: now + seconds * 1000, accuracy,
});
const origin = nextNearbyMeasurement(undefined, fix(0, 0), now);
assert.equal(nextNearbyMeasurement(origin, fix(30, 4), now + 4_000), origin);
assert.equal(nextNearbyMeasurement(origin, fix(4, 8), now + 8_000), origin);
assert.equal(nextNearbyMeasurement(origin, fix(40, 9, 30), now + 9_000), origin);
assert.equal(nextNearbyMeasurement(origin, fix(14, 10, 18), now + 10_000), origin);
const moved = nextNearbyMeasurement(origin, fix(21, 11), now + 11_000);
assert.notEqual(moved, origin);
assert.equal(moved.longitud, fix(21, 11).position[0]);
assert.equal(nextNearbyMeasurement(moved, fix(21, 23), now + 23_000), moved);
assert.notEqual(nextNearbyMeasurement(moved, fix(21, 46), now + 46_000), moved);
assert.equal(nearbyQuery(undefined, 100, undefined, origin, now + 45_000), undefined);
assert.equal(nearbyQuery(undefined, 100, undefined, moved, now + 11_000).gps, moved);

const manual = nearbyQuery(2, 100, undefined, moved, now + 11_000);
assert.deepEqual(manual, { referencia: 2, radio: 100, categoria: undefined });
assert.notDeepEqual(nearbyQuery(3, 100, undefined, moved, now + 11_000), manual);
assert.notDeepEqual(nearbyQuery(2, 200, undefined, moved, now + 11_000), manual);
assert.notDeepEqual(nearbyQuery(2, 100, 5, moved, now + 11_000), manual);

const inicio = new Date(now).toISOString();
const vence = new Date(now + 10_000).toISOString();
assert.equal(isCurrentNearbyNotice({ inicio, vence }, now - 1), false);
assert.equal(isCurrentNearbyNotice({ inicio, vence }, now + 9_999), true);
assert.equal(isCurrentNearbyNotice({ inicio, vence }, now + 10_000), false);
assert.equal(isCurrentNearbyNotice({ inicio, vence: null }, now + 10_000), true);
console.log('Proximidad por referencia manual, movimiento GPS, ruido, caducidad y vigencia de avisos verificadas.');
