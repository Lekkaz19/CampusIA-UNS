import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { auditNetwork, compare, history, lineLength, meters, nearestSegment } from './model.mjs';

const [sessionFile, geoFile, logFile, server = 'http://127.0.0.1:8765/'] = process.argv.slice(2);
if (!logFile) throw new Error('Indica la sesión, el GeoJSON y el registro.');
const read = file => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const session = read(sessionFile), geo = read(geoFile), log = read(logFile);
history([]).restore(session);
assert.equal(geo.type, 'FeatureCollection');
assert.deepEqual(geo.features, session.features);
assert.equal(log.coordinateSystem, session.coordinateSystem);
assert.deepEqual(log.operations, session.log.slice(0, log.operations.length));
const baseline = await fetch(new URL('data.json', server)).then(response => {
  if (!response.ok) throw new Error('El editor no devolvió la cartografía base.');
  return response.json();
});
const before = new Map(baseline.current.map(feature => [feature.id, feature]));
const after = new Map(geo.features.map(feature => [feature.id, feature]));
const { changed, removed } = compare(baseline.current, geo.features);
const trace = new Map();
for (const operation of session.log) {
  for (const [id] of operation.changed) trace.set(id, operation.label);
  for (const id of operation.removed) trace.set(id, operation.label);
}
const kindCount = (rows, kind) => rows.filter(feature => feature.properties.kind === kind).length;
const paths = geo.features.filter(feature => feature.properties.kind === 'path');
const corridor = after.get('camino:103'), originalCorridor = before.get('camino:103');
const audit = auditNetwork(geo.features);
const issues = Object.fromEntries([...new Set(audit.issues.map(issue => issue.kind))]
  .map(kind => [kind, audit.issues.filter(issue => issue.kind === kind).length]));
const changedRefs = [...changed.keys()].filter(id => id.startsWith('ubicacion:')).map(id => ({
  id, metros: meters(before.get(id).geometry.coordinates, after.get(id).geometry.coordinates),
}));
const closest = point => paths.filter(path => path.id !== corridor.id)
  .map(path => ({ id: path.id, ...nearestSegment(point, path.geometry.coordinates) }))
  .sort((a, b) => a.distance - b.distance).slice(0, 3);
console.log(JSON.stringify({
  operaciones: session.log.length, operacionesRegistro: log.operations.length,
  caminos: { base: kindCount(baseline.current, 'path'), propuesta: paths.length,
    nuevos: [...changed].filter(([id, status]) => status === 'new' && after.get(id).properties.kind === 'path').length,
    modificados: [...changed].filter(([id, status]) => status === 'modified' && after.get(id).properties.kind === 'path').length,
    retirados: kindCount(removed, 'path') },
  sinOperacion: [...changed.keys(), ...removed.map(item => item.id)].filter(id => !trace.has(id)),
  idsModificados: [...changed], idsRetirados: removed.map(item => item.id), referenciasMovidas: changedRefs,
  componentesPorVertices: audit.components, incidencias: issues,
  corredor103: { baseM: lineLength(originalCorridor.geometry.coordinates), propuestaM: lineLength(corridor.geometry.coordinates),
    conexionesCercanasAlExtremo: closest(corridor.geometry.coordinates.at(-1)) },
}, null, 2));
