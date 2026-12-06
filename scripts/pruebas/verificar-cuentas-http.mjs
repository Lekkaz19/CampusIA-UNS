import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { accountApi } from '../../src/shared/services/account.ts';
import { accountRequest, campusApi } from '../../src/shared/services/campus.ts';
import { buildingIds, locationId } from '../../src/features/catalog/catalogEntry.ts';

const accounts = (await readFile(process.env.CAMPUSIA_TEST_ACCOUNTS_FILE ?? 'credentials/campusia-dev.txt', 'utf8')).trim().split(/\r?\n/)
  .map(line => line.split('\t'));
const sessions = {};
let adminNotice;
try {
  for (const [email, password, role] of accounts) {
    const result = await accountApi.login(email, password);
    assert.equal(result.perfil.rol, role);
    assert.equal(result.perfil.correo, email);
    sessions[role] = result;
  }
  for (const role of ['miembro', 'empleado', 'administrador']) assert.ok(sessions[role]);
  const { miembro, empleado, administrador } = sessions;
  await assert.rejects(accountApi.users(miembro.token), { status: 403 });
  await assert.rejects(accountApi.updateUser(empleado.token, empleado.perfil.id, 'administrador', true), { status: 403 });
  const ceiduns = (await campusApi.locations(new AbortController().signal)).find(item => item.nombre?.includes('CEIDUNS'));
  assert.ok(ceiduns);
  const beforeNotices = (await accountApi.mapNotices()).ubicaciones[ceiduns.fid]?.total ?? 0;
  const content = { titulo: 'Prueba HTTP CampusIA', descripcion: 'Validación efímera', categoria: 'mantenimiento', fid: ceiduns.fid,
    inicio: new Date(Date.now() - 60_000).toISOString() };
  await assert.rejects(accountApi.saveNotice(miembro.token, content), { status: 403 });
  adminNotice = await accountApi.saveNotice(administrador.token, content);
  try {
    assert.equal((await accountApi.mapNotices()).ubicaciones[ceiduns.fid]?.total ?? 0, beforeNotices);
    await assert.rejects(accountApi.notice(adminNotice.id), { status: 404 });
    await assert.rejects(accountApi.saveNotice(empleado.token, content, adminNotice.id), { status: 403 });
    await accountApi.noticeStatus(administrador.token, adminNotice.id, 'publicado');
    assert.ok((await accountApi.noticesAt(ceiduns.fid)).some(item => item.id === adminNotice.id && item.prueba));
    assert.equal((await accountApi.mapNotices()).ubicaciones[ceiduns.fid].total, beforeNotices + 1);
    assert.equal((await accountApi.notice(adminNotice.id)).fid, ceiduns.fid);
  } finally {
    await accountApi.noticeStatus(administrador.token, adminNotice.id, 'retirado');
  }
  assert.equal((await accountApi.mapNotices()).ubicaciones[ceiduns.fid]?.total ?? 0, beforeNotices);
  await assert.rejects(accountApi.notice(adminNotice.id), { status: 404 });
  const result = await accountRequest('/auth/perfil', 'GET', undefined, miembro.token);
  assert.equal(result.id, miembro.perfil.id);

  // Identificadores del enlace de entrada y del ambiente se validan por separado con el catálogo.
  const signal = new AbortController().signal;
  const pool = await campusApi.location(13, signal);
  const building = await campusApi.building(pool.edificios_ids[0], signal);
  assert.ok(building.edificio.ubicaciones_fid.includes(13));
  const room = building.ambientes[0];
  assert.ok(room);
  assert.equal(locationId('u-13'), 13);
  assert.deepEqual(buildingIds('e-' + building.edificio.id + '-a-' + room.id),
    { building: building.edificio.id, room: room.id });
  const previous = await accountApi.favorites(miembro.token);
  try {
    await accountApi.favorite(miembro.token, 'e-' + building.edificio.id, true);
    assert.ok((await accountApi.favorites(miembro.token)).some(item => item.ficha === 'u-13'));
  } finally {
    if (!previous.some(item => item.ficha === 'u-13')) await accountApi.favorite(miembro.token, 'u-13', false);
  }
  console.log('HTTP: login de los tres roles, restricciones de servidor, publicación de prueba y ficha canónica verificadas.');
} finally {
  await Promise.allSettled(Object.values(sessions).map(session => accountApi.logout(session.token)));
}
