import assert from 'node:assert/strict';
import { initialManualOrigin, nextRouteMeasurement, permissionStage, quality, separation, toMeasurement, GPS } from '../../src/features/navigation/gpsModel.ts';

assert.equal(permissionStage('undetermined', false, true), 'unknown');
assert.equal(permissionStage('denied', false, true), 'denied');
assert.equal(permissionStage('denied', false, false), 'blocked');
assert.equal(permissionStage('granted', true, false), 'granted');
assert.equal(initialManualOrigin(2, 10, true), 2);
assert.equal(initialManualOrigin(undefined, 10), 10);
assert.equal(initialManualOrigin(undefined, 10, true), undefined);

const now = 1796380000000;
const fix = { position: [-78.53, -9.12], accuracy: 8, timestamp: now };
assert.equal(quality(fix, now), 'fresh');
assert.equal(quality({ ...fix, accuracy: 60 }, now), 'imprecise');
assert.equal(quality({ ...fix, accuracy: null }, now), 'imprecise');
assert.equal(quality(fix, now + GPS.maxAge + 1), 'stale');
assert.equal(quality({ ...fix, timestamp: now + 120_000 }, now), 'stale');
assert.equal(toMeasurement({ ...fix, accuracy: 40 }, now), undefined);
assert.deepEqual(toMeasurement(fix, now), {
  longitud: -78.53, latitud: -9.12, precision_m: 8, medido: new Date(now).toISOString(),
});
assert.equal(separation(fix.position, fix.position), 0);
assert.ok(separation(fix.position, [-78.5299, -9.12]) > 10);
const first = toMeasurement(fix, now);
const newer = toMeasurement({ ...fix, timestamp: now + 5000 }, now + 5000);
const rejected = { estado: 'origen_no_apto' };
assert.equal(nextRouteMeasurement(first, undefined, undefined, now), first);
assert.equal(nextRouteMeasurement(newer, first, rejected, now + 5000), newer);
assert.equal(nextRouteMeasurement(newer, first, { estado: 'sin_ruta' }, now + 5000), newer);
assert.equal(nextRouteMeasurement(first, first, rejected, now), undefined);
assert.equal(nextRouteMeasurement(first, newer, rejected, now + 5000), undefined);
assert.equal(nextRouteMeasurement(newer, first, undefined, now + 5000), undefined);
assert.equal(nextRouteMeasurement(newer, first, { estado: 'ok' }, now + 5000), undefined);
assert.equal(nextRouteMeasurement(first, undefined, undefined, now + GPS.maxAge + 1), undefined);
assert.equal(nextRouteMeasurement({ ...first, medido: '' }, undefined, undefined, now), undefined);
console.log('GPS cliente: calidad, descarte de muestras y desplazamiento para validación verificados.');
