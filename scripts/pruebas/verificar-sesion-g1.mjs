import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createAuthSession } from '../../src/features/auth/authSession.ts';
import { accountRequest, bindPrivateSession } from '../../src/shared/services/campus.ts';

const first = 'a'.repeat(43);
const next = 'b'.repeat(43);
const member = 'm'.repeat(43);
const credential = (token, rol = 'administrador') => ({ token, vence: new Date(Date.now()+60_000).toISOString(),
  perfil: { id: rol, rol, nombre: rol, correo: rol+'@example.test', activo: true, verificado: false, preferencias: {} } });
const tick = () => new Promise(resolve => setImmediate(resolve));
const appFile = name => new URL('../../app/' + name, import.meta.url);
assert.ok(!existsSync(appFile('(tabs)/index.tsx')));
assert.ok(existsSync(appFile('(tabs)/map.tsx')));
const rootLayout = readFileSync(appFile('_layout.tsx'), 'utf8');
const tabsLayout = readFileSync(appFile('(tabs)/_layout.tsx'), 'utf8');
assert.match(rootLayout, /unstable_settings = \{ anchor: 'index' \}/);
assert.doesNotMatch(rootLayout + tabsLayout, /initialRouteName/);
assert.doesNotMatch(tabsLayout, /unstable_settings/);
assert.match(tabsLayout, /backBehavior="history"/);
const welcome = readFileSync(appFile('index.tsx'), 'utf8');
assert.doesNotMatch(welcome, /<Redirect/);
assert.match(welcome, /authenticated \? router\.replace\('\/\(tabs\)\/map'\) : router\.push\('\/access'\)/);

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

function fixture(stored) {
  const result = { stored, states: [], revoked: [], callbacks: {} };
  result.services = {
    read: async () => result.stored,
    write: async value => { result.stored = value; },
    erase: async () => { result.stored = null; },
    renew: async () => credential(next),
    revoke: async token => { result.revoked.push(token); },
    publish: state => { result.states.push(state); },
  };
  return result;
}

for (const role of ['administrador', 'empleado', 'miembro']) {
  const f = fixture(first);
  const late = deferred();
  f.services.renew = () => late.promise;
  const session = createAuthSession(f.services);
  const restored = session.restore();
  await tick();
  const guest = session.exit('guest');
  assert.equal(session.exit('guest'), guest);
  await guest;
  late.resolve(credential(next, role));
  await restored;
  assert.equal(f.states.at(-1).phase, 'guest');
  assert.ok(!f.states.some(state => state.phase === 'authenticated'));
  assert.deepEqual(JSON.parse(f.stored), { mode: 'guest' });
  assert.deepEqual(f.revoked, [first, next]);
  const reboot = createAuthSession(f.services);
  await reboot.restore();
  assert.equal(f.states.at(-1).phase, 'signedOut');
  assert.deepEqual(JSON.parse(f.stored), { mode: 'guest' });
}
{
  const f = fixture(first);
  const storedWrite = deferred();
  f.services.write = async value => {
    if (JSON.parse(value).mode === 'authenticated') await storedWrite.promise;
    f.stored = value;
  };
  const session = createAuthSession(f.services);
  const restored = session.restore();
  await tick();
  const guest = session.exit('guest');
  storedWrite.resolve();
  await Promise.all([restored, guest]);
  assert.equal(JSON.parse(f.stored).mode, 'guest');
  assert.ok(!f.states.some(state => state.phase === 'authenticated'));
}
{
  const f = fixture(first);
  const session = createAuthSession(f.services);
  await session.restore();
  assert.equal(f.states.at(-1).credentials.perfil.rol, 'administrador');
  await session.login(async () => credential(member, 'miembro'));
  assert.equal(f.states.at(-1).credentials.perfil.rol, 'miembro');
  assert.ok(f.revoked.includes(next));
  await session.exit('signedOut');
  await createAuthSession(f.services).restore();
  assert.equal(f.states.at(-1).phase, 'signedOut');
  assert.deepEqual(JSON.parse(f.stored), { mode: 'signedOut' });
}
{
  for (const status of [401, 503]) {
    const f = fixture(first);
    f.services.renew = async () => { throw { status }; };
    const session = createAuthSession(f.services);
    await session.restore();
    assert.equal(f.states.at(-1).phase, status === 401 ? 'expired' : 'signedOut');
    assert.ok(!session.current());
    assert.equal(f.stored, status === 401 ? '{"mode":"signedOut"}' : first);
  }
}
{
  const f = fixture('{"mode":"guest"}');
  const login = deferred();
  const auth = createAuthSession(f.services);
  await auth.restore();
  const pending = auth.login(() => login.promise);
  await auth.exit('guest');
  login.resolve(credential(next));
  assert.equal(await pending, false);
  assert.equal(f.states.at(-1).phase, 'guest');
  assert.deepEqual(f.revoked, [next]);
}
{
  const original = globalThis.fetch;
  process.env.EXPO_PUBLIC_API_URL = 'http://127.0.0.1:8000';
  const requests = [];
  globalThis.fetch = async (_url, options) => {
    requests.push(options.headers.Authorization);
    return new Response(JSON.stringify({ estado: 'ok' }));
  };
  try {
    bindPrivateSession(first, () => {});
    await accountRequest('/admin/usuarios', 'GET', undefined, first);
    bindPrivateSession(undefined, () => {});
    await assert.rejects(accountRequest('/admin/usuarios', 'GET', undefined, first), { status: 401 });
    await accountRequest('/avisos');
    bindPrivateSession(member, () => {});
    await assert.rejects(accountRequest('/auth/recientes', 'GET', undefined, first), { status: 401 });
    await accountRequest('/auth/recientes', 'GET', undefined, member);
    assert.deepEqual(requests, ['Bearer '+first, undefined, 'Bearer '+member]);
  } finally { globalThis.fetch = original; bindPrivateSession(undefined, () => {}); }
}
console.log('Restauración, revocación de respuestas tardías, modo invitado, cambios de rol y encabezados verificados.');
