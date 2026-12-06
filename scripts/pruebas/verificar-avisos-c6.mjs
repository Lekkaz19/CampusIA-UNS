import assert from 'node:assert/strict';
import { groupNoticeBadge, noticeRefreshDelay } from '../../src/features/notices/mapNotices.ts';
import { filterMapLocations } from '../../src/features/map/markerClusters.ts';

const points = [{ fid: 7, categoria_id: 2 }, { fid: 9, categoria_id: 3 }, { fid: 13, categoria_id: 2 }];
const summaries = { '7': { total: 2, alta: false }, '9': { total: 1, alta: true } };
assert.deepEqual(filterMapLocations(points, 2, summaries), [points[0]]);
assert.deepEqual(filterMapLocations(points, undefined, summaries), points.slice(0, 2));
assert.deepEqual(filterMapLocations(points, undefined, {}), []);
assert.deepEqual(filterMapLocations(points), points);
assert.equal(groupNoticeBadge(points, summaries), 'high');
assert.equal(groupNoticeBadge(points.slice(0, 1), summaries), 'normal');
assert.equal(groupNoticeBadge(points.slice(2), summaries), undefined);

const generado = '2026-12-04T12:00:00Z';
assert.equal(noticeRefreshDelay({ generado, proximo_cambio: null }), 30_000);
assert.equal(noticeRefreshDelay({ generado, proximo_cambio: '2026-12-04T12:00:03Z' }), 3120);
assert.equal(noticeRefreshDelay({ generado, proximo_cambio: generado }), 300);
console.log('Resumen del mapa: categorías combinadas, prioridad del grupo y actualización por vigencia verificados.');
