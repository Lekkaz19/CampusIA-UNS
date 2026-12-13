import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { history, nearestSegment, same } from './model.mjs';

const [original, latest, geoFile, logFile, output] = process.argv.slice(2);
if (!output) throw new Error('Indica sesión base, sesión posterior, GeoJSON, registro y carpeta de salida nueva.');
const read = file => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const base = read(original), session = read(latest), geo = read(geoFile), log = read(logFile);
history([]).restore(session);
assert.deepEqual(session.features, geo.features);
assert.deepEqual(session.log.slice(0, base.log.length), base.log);
assert.deepEqual(log.operations, session.log);

const paths = geo.features.filter(feature => feature.properties.kind === 'path');
const inserts = new Map();
const changes = [];
for (const sender of paths) {
  const points = sender.geometry.coordinates;
  for (const point of [points[0], points.at(-1)]) {
    for (const receiver of paths) {
      if (receiver === sender || receiver.geometry.coordinates.some(p => same(p, point))) continue;
      const hit = nearestSegment(point, receiver.geometry.coordinates);
      // Only numerical coincidences, never a gap or a crossing between interiors.
      if (hit.distance > 0.001 || hit.fraction < 0.00001 || hit.fraction > 0.99999) continue;
      const key = receiver.id + '|' + hit.index;
      const list = inserts.get(key) ?? [];
      if (list.some(entry => same(entry.point, point))) continue;
      list.push({ point, fraction: hit.fraction });
      inserts.set(key, list);
      changes.push({ sender: sender.id, receiver: receiver.id, point, gapM: hit.distance });
    }
  }
}
const noded = geo.features.map(feature => {
  if (feature.properties.kind !== 'path') return feature;
  const coordinates = feature.geometry.coordinates.flatMap((point, index) =>
    [point, ...(inserts.get(feature.id + '|' + index) ?? []).sort((a, b) => a.fraction - b.fraction).map(item => item.point)]);
  return { ...feature, geometry: { ...feature.geometry, coordinates } };
});
mkdirSync(output);
function write(name, value) {
  writeFileSync(join(output, name), JSON.stringify(value) + '\n', { flag: 'wx' });
}
write('propuesta.json', geo);
write('ensayo.geojson', { ...geo, features: noded });
write('empalmes.json', changes);
console.log(JSON.stringify({ operations: session.log.length, paths: paths.length, coincidentJunctions: changes.length }));
