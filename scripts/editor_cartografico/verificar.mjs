import assert from 'node:assert/strict';
import { auditNetwork, compare, connectPaths, history, joinLines, nearestSegment, pathSnap,
  snapToVertex, splitLine, straightenLine, validateFeatures, withVertices } from './model.mjs';

const line = (id, points) => ({
  type: 'Feature', id, geometry: { type: 'LineString', coordinates: points },
  properties: { kind: 'path', source: 'Fixture sintético' },
});
const a = [0, 0], b = [0.001, 0], c = [0.002, 0], d = [0.003, 0];
const original = line('camino:1', [a, b, c]);
const [left, right] = splitLine(original, 1, 'nuevo');
assert.deepEqual(left.geometry.coordinates, [a, b]);
assert.deepEqual(right.geometry.coordinates, [b, c]);
assert.equal(left.id, original.id);
assert.deepEqual(joinLines(left, right).geometry.coordinates, [a, b, c]);
assert.deepEqual(joinLines(right, line('reverso', [d, c])).geometry.coordinates, [b, c, d]);
assert.throws(() => joinLines(left, line('aislado', [c, d])), /extremo/);
assert.deepEqual(straightenLine(original, 0, 2).geometry.coordinates, [a, c]);
assert.deepEqual(straightenLine(original, 0, 2, [line('conexión', [b, [0.001, 0.001]])]).geometry.coordinates, [a, b, c]);
assert.equal(nearestSegment([0.0005, 0.0005], original.geometry.coordinates).index, 0);
assert.deepEqual(snapToVertex([0.00101, 0], [original], 3), b);
assert.deepEqual(snapToVertex([0.00101, 0], [original], 0.5), [0.00101, 0]);
const receiver = line('receptor', [a, c]);
const sender = line('emisor', [[0.001, 0.002], [0.001, 0.00001]]);
const connection = pathSnap([0.001, 0.00001], [receiver, sender], 2, sender.id);
assert.equal(connection.kind, 'segment');
const linked = connectPaths(sender, 1, receiver, connection, 'segunda-parte');
assert.deepEqual(linked.replace[0].geometry.coordinates.at(-1), linked.add[0].geometry.coordinates[0]);
assert.deepEqual(linked.replace[1].geometry.coordinates.at(-1), linked.add[0].geometry.coordinates[0]);

const initial = [original];
const state = history(initial);
state.apply('Dividir', [left, right]);
assert.equal(state.state.features.length, 2);
assert.deepEqual([...compare(initial, state.state.features).changed], [[original.id, 'modified'], ['nuevo', 'new']]);
const exported = JSON.parse(JSON.stringify({ version: 1, coordinateSystem: 'EPSG:4326', ...state.state }));
state.undo();
assert.deepEqual(state.state.features, initial);
state.redo();
assert.equal(state.state.features.length, 2);
state.apply('Eliminar', [right]);
assert.deepEqual(compare(initial, state.state.features).removed, initial);
state.restore(exported);
assert.equal(state.state.log[0].label, 'Dividir');
assert.throws(() => state.restore({ ...exported, features: [left, left] }), /ID repetido/);
assert.throws(() => validateFeatures([line('mercator', [[300000, 0], b])]), /inválido/);
const polygon = { type: 'Feature', id: 'patio:1', properties: { kind: 'courtyard', source: 'Fixture sintético' },
  geometry: { type: 'Polygon', coordinates: [[a, b, [0.001, 0.001], a]] } };
assert.deepEqual(withVertices(polygon, [[0, 0.001], b, [0.001, 0.001]]).geometry.coordinates[0].at(-1), [0, 0.001]);
validateFeatures([polygon]);
const crossed = withVertices(polygon, [a, [0.001, 0.001], [0, 0.001], b]);
assert.ok(auditNetwork([crossed]).issues.some(issue => issue.kind === 'Polígono con anillo inválido'));

const audit = auditNetwork([original, line('cruce', [[0.0005, -0.001], [0.0005, 0.001]]),
  line('duplicado', [b, a]), line('solape', [[0.0015, 0], d]), line('cercano', [[0.0001, 0.00001], [0, 0.0001]])]);
assert.ok(audit.components > 1);
for (const kind of ['Cruce sin vértice compartido', 'Segmento duplicado', 'Solape lineal', 'Extremo a menos de 3 m de otro tramo'])
  assert.ok(audit.issues.some(issue => issue.kind === kind), kind);

if (process.argv[2]) {
  const url = process.argv[2];
  const source = await fetch(new URL('/data.json', url)).then(response => response.json());
  for (const features of [source.current, source.original]) validateFeatures(features);
  const paths = features => features.filter(item => item.properties.kind === 'path');
  assert.equal(paths(source.current).length, 107);
  assert.deepEqual(paths(source.current), paths(source.original));
  assert.equal(source.current.filter(item => item.properties.kind === 'reference').length, 34);
  assert.deepEqual(source.routes.map(route => [route.properties.meters, route.properties.segments]), [[325.31, 20], [751.05, 7]]);
  assert.equal((await fetch(new URL('/../../.git/config', url))).status, 404);
}
console.log('Edición, borradores, auditoría geométrica y comparación de las fuentes verificadas.');
