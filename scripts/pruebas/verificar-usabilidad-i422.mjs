import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const map = read('src/features/map/MapScreen.tsx');
const picker = read('src/features/navigation/OriginPicker.tsx');
assert.equal(map.match(/<GeographicMap\b/g)?.length, 1);
assert.match(map, /style=\{local\.mapArea\}[\s\S]*<OriginPicker inline open/);
assert.match(map, /ruta_disponible && place\.geometria/);
assert.match(map, /if \(pickingOrigin\) \{ cancelOriginPick\(\); return true; \}/);
assert.match(map, /if \(originDraft\) chooseOrigin\(originDraft\.fid\); cancelOriginPick\(\)/);
assert.match(picker, /if \(inline\) return[\s\S]*<ScrollView[\s\S]*<BottomSheet fullScreen/);

const search = read('src/features/catalog/SearchScreen.tsx');
assert.match(search, /<NearbyExplorer active=\{nearby\}/);
assert.match(map, /<NearbyExplorer active=\{nearby\}[^\n]*onMapResults=/);
assert.doesNotMatch(search + map, /pathname: '\/nearby'/);
assert.match(read('src/features/notices/NoticesScreen.tsx'), /<NearbyExplorer showNotices/);
assert.doesNotMatch(read('src/features/catalog/NearbyExplorer.tsx'), /chooseOrigin|useAutomaticOrigin/);

const notices = read('src/features/notices/ManageNoticesScreen.tsx');
assert.match(notices, /alignSelf: 'flex-end'[^\n]*label="Nuevo aviso"/);
assert.match(notices, /<FilterOptions options=\{noticeStates\}/);
assert.equal(notices.match(/label="Nuevo aviso"/g)?.length, 1);
const admin = read('src/features/admin/AdminModules.tsx');
assert.match(admin, /useCampusResource\(showingUsers \?/);
assert.match(admin, /browsing && <>(?:\r?\n)\s+\{data\.status === 'success' && !visible\.length/);
assert.match(admin, /browsing && filtered\.length > 0/);
console.log('Distribución contextual, entradas de proximidad y exploración administrativa verificadas.');
