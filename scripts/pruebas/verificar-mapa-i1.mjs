import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { campusApi } from '../../src/shared/services/campus.ts';
import { boundsRegion, geodesicRing, mapCoordinates, regionBounds } from '../../src/features/map/mapGeometry.ts';
import { meters } from '../../src/features/navigation/navigationModel.ts';

const read = name => readFileSync(new URL('../../' + name, import.meta.url), 'utf8');
const campus = JSON.parse(read('assets/cartografia/caminos-campus.json'));
const osm = JSON.parse(read('assets/cartografia/entorno-osm.json'));
assert.deepEqual(Object.groupBy(osm.features, f => f.properties.kind).campus.map(f => f.id), ['way/317534333']);
assert.equal(osm.features.filter(f => f.properties.kind === 'building').length, 22);
assert.equal(osm.features.filter(f => f.properties.kind === 'street').length, 19);
assert.equal(osm.features.filter(f => f.properties.kind === 'sport').length, 3);
assert.ok(osm.features.every(f => /^way\/\d+$/.test(f.id)));
assert.equal(campus.features.length, 107);

const point = campus.features[0].geometry.coordinates[0];
for (const radius of [3, 20, 200]) {
  const ring = geodesicRing(mapCoordinates(point), radius);
  assert.deepEqual(ring[0], ring.at(-1));
  assert.equal(ring.length, 49);
  assert.ok(ring.every(coord => Math.abs(meters(point, coord) - radius) < .01));
}
const frame = { longitude:point[0], latitude:point[1], longitudeDelta:.001, latitudeDelta:.002 };
const roundTrip = boundsRegion(regionBounds(frame));
for (const key of Object.keys(frame)) assert.ok(Math.abs(frame[key] - roundTrip[key]) < 1e-10);
const source = read('src/features/map/GeographicMap.tsx');
assert.match(source, /mapStyle=\{campusStyle\}/);
assert.match(source, /onRegionWillChange=.*userInteraction/);
assert.match(source, /openstreetmap\.org\/copyright/);
assert.doesNotMatch(source, /react-native-maps|demotiles|maps\.google/);
const annotations = read('src/features/map/CampusMapLayers.tsx');
assert.match(annotations, /<NativeMarker .*onPress=\{onPress\}/);
assert.match(annotations, /cloneElement\(picture, \{ key: 'picture' \}\)/);
assert.match(source, /<Marker key="peaton" moving\b/);
assert.match(read('app.json'), /"@maplibre\/maplibre-react-native"/);

const response = await campusApi.map(new AbortController().signal);
const realPaths = response.features.filter(f => f.properties.tipo_entidad === 'camino')
  .map(({ type, id, geometry }) => ({ type, id, geometry }));
assert.deepEqual(campus.features, realPaths);
assert.equal(response.features.filter(f => f.properties.tipo_entidad === 'ubicacion').length, 34);
console.log('Capas locales, procedencia de los 107 caminos, geometría del círculo y caja de cámara verificadas.');
