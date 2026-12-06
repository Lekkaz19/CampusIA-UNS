import assert from 'node:assert/strict';
import { limaExpiry, limaInstant, limaParts } from '../../src/shared/utils/limaTime.ts';

const start = limaInstant(2026, 11, 31, 23, 30);
assert.equal(start.toISOString(), '2027-01-01T04:30:00.000Z');
assert.deepEqual(limaParts(start), { year: 2026, month: 11, day: 31, hour: 23, minute: 30 });
assert.equal(limaExpiry(start, 'end').toISOString(), '2027-01-01T05:00:00.000Z');
assert.equal(limaExpiry(start, 'hour').toISOString(), '2027-01-01T05:30:00.000Z');
assert.equal(limaExpiry(start, 'day').toISOString(), '2027-01-02T04:30:00.000Z');
assert.equal(limaExpiry(start, 'week').toISOString(), '2027-01-08T04:30:00.000Z');
console.log('Calendario de Lima verificado, incluso en el cambio de año UTC.');
