import assert from 'node:assert/strict';
import { allOptionsVisual, campusCategoryVisual, campusIcon, categoryGroups, searchGroupVisual } from '../../src/features/catalog/campusCategories.ts';
import { noticeCategoryOption, noticeStateOption, noticeVisual } from '../../src/features/notices/noticePresentation.ts';

const categories = ['Académico', 'Administrativo', 'Servicio', 'Sanitario', 'Deportivo', 'Cultural', 'Acceso', 'Religioso', 'Espacio común'];
for (const name of categories) {
  const visual = campusCategoryVisual(name);
  assert.equal(visual.icon, campusIcon('', name));
  assert.ok(visual.tone, name);
}
assert.deepEqual(campusCategoryVisual(), allOptionsVisual);
for (const group of categoryGroups) assert.equal(searchGroupVisual(group.id).icon, group.icon);
for (const [category, visual] of Object.entries(noticeVisual)) assert.equal(noticeCategoryOption(category), visual);
for (const state of ['publicado', 'programado', 'borrador', 'vencido', 'retirado']) assert.notEqual(noticeStateOption(state), allOptionsVisual);
console.log('C.7: iconos de mapa, buscador, avisos y estados coherentes con la configuración compartida.');
