import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { campusApi } from '../../src/shared/services/campus.ts';
import { boundsRegion, geodesicRing, mapCoordinates, regionBounds } from '../../src/features/map/mapGeometry.ts';
import { meters } from '../../src/features/navigation/navigationModel.ts';
import { mapLabelIds } from '../../src/features/map/markerClusters.ts';

const read = name => readFileSync(new URL('../../' + name, import.meta.url), 'utf8');
const campus = JSON.parse(read('assets/cartografia/caminos-campus.json'));
const osm = JSON.parse(read('assets/cartografia/entorno-osm.json'));
assert.deepEqual(Object.groupBy(osm.features, f => f.properties.kind).campus.map(f => f.id), ['way/317534333']);
assert.equal(osm.features.filter(f => f.properties.kind === 'building').length, 23);
assert.equal(osm.features.filter(f => f.properties.kind === 'street').length, 19);
assert.equal(osm.features.filter(f => f.properties.kind === 'sport').length, 3);
assert.ok(osm.features.every(f => /^(node|way)\/\d+$/.test(f.id)));
assert.equal(new Set(osm.features.map(f => f.id)).size, osm.features.length);
const treePoints = osm.features.filter(f => f.properties.kind === 'tree');
assert.equal(treePoints.length, 69);
assert.ok(treePoints.every(f => f.geometry.type === 'Point' && f.properties.placement === 'entorno'));
assert.equal(osm.features.filter(f => f.properties.kind === 'green' && f.properties.placement === 'entorno').length, 16);
assert.equal(osm.features.filter(f => f.properties.kind === 'walk_surface' && f.properties.surface).length, 9);
assert.ok(osm.features.some(f => f.properties.kind === 'building' && f.properties.name && f.properties.labelPosition?.length === 2));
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
assert.match(source, /mapStyle=\{campusStyles\[tone\]\}/);
assert.match(source, /clusterLocations\(campusLocations, screen\)/);
assert.match(source, /OSMContext tone=\{tone\} walking=\{walking\} showProposalPaths=\{showProposalPaths\}\s+nursingSelected=\{selectedPlace\?\.fid === 17\}/);
assert.match(source, /Cambiar a mapa general/);
assert.match(source, /onRegionWillChange=.*userInteraction/);
assert.match(source, /openstreetmap\.org\/copyright/);
assert.doesNotMatch(source, /react-native-maps|demotiles|maps\.google/);
const annotations = read('src/features/map/CampusMapLayers.tsx');
const contextLayers = annotations.split('export function Polyline')[0];
const layerIdentities = [...contextLayers.matchAll(/<Layer key="([^"]+)" id="([^"]+)"/g)];
assert.equal(layerIdentities.length, contextLayers.match(/<Layer /g).length);
assert.equal(new Set(layerIdentities.map(([, key]) => key)).size, layerIdentities.length);
assert.ok(layerIdentities.every(([, key, id]) => key === id));
assert.doesNotMatch(contextLayers, /fill-extrusion/);
const interior = JSON.parse(read('assets/cartografia/contexto-interior-osm.json')).features;
assert.equal(interior.filter(feature => feature.properties.kind === 'walk_surface').length, 23);
assert.ok(interior.every(feature => feature.id.startsWith('way/') && feature.properties.kind !== 'path'));
assert.match(annotations, /<NativeMarker .*onPress=\{onPress\}/);
assert.match(annotations, /cloneElement\(picture, \{ key: 'picture' \}\)/);
assert.match(source, /<Marker key="peaton" moving\b/);
assert.match(source, /<Marker key="origen" native\b/);
assert.match(source, /<Marker key="destino" native anchor="bottom"/);
assert.match(source, /const end = \(destination\?\.geometria/);
assert.match(read('app.json'), /"@maplibre\/maplibre-react-native"/);
const viewport = { width: 360, height: 480, longitudeDelta: .002, latitudeDelta: .002 };
const cluster = (fid, nombre, position) => ({ locations: [{ fid, nombre, edificios_ids: [] }], position });
const candidates = [cluster(1, 'Comedor', [0, 0]), cluster(2, 'Puerta 1', [.0001, 0]), cluster(3, 'Biblioteca', [.001, 0])];
assert.deepEqual([...mapLabelIds(candidates, viewport)], [2, 3]);
assert.equal(mapLabelIds(candidates, { ...viewport, longitudeDelta: .004 }).size, 0);

const { expo } = JSON.parse(read('app.json'));
assert.equal(expo.android.package, 'pe.edu.uns.campusia');
assert.equal(expo.android.adaptiveIcon.backgroundColor, '#8A0F21');
for (const file of [expo.icon, expo.android.adaptiveIcon.foregroundImage, expo.android.adaptiveIcon.monochromeImage]) {
  const png = readFileSync(new URL('../../' + file, import.meta.url));
  assert.equal(png.subarray(1, 4).toString('ascii'), 'PNG');
  assert.equal(png.readUInt32BE(16), 1024);
  assert.equal(png.readUInt32BE(20), 1024);
}

const response = await campusApi.map(new AbortController().signal);
const realPaths = response.features.filter(f => f.properties.tipo_entidad === 'camino')
  .map(({ type, id, geometry }) => ({ type, id, geometry }));
assert.deepEqual(campus.features, realPaths);
assert.equal(response.features.filter(f => f.properties.tipo_entidad === 'ubicacion').length, 34);
console.log('Capas locales, procedencia de los 107 caminos, geometría del círculo y caja de cámara verificadas.');
