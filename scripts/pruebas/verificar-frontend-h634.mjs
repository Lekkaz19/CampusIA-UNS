import assert from 'node:assert/strict';
import { createAuthSession } from '../../src/features/auth/authSession.ts';
import { cachedRequest } from '../../src/shared/services/requestCache.ts';
import { activityScope, decodeGuestActivity, scopedValue } from '../../src/features/profile/activityModel.ts';
import { conversationAction, conversationOrigin, currentConversationReply, freshContext } from '../../src/features/mimi/conversationModel.ts';

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

const credentials = letter => ({ token: letter.repeat(43), perfil: { id: letter } });
const states = [];
const revoked = [];
let stored;
const session = createAuthSession({
  read: async () => stored,
  write: async value => { stored = value; },
  erase: async () => { stored = null; },
  renew: async () => { throw new Error('Sin conexión'); },
  revoke: async token => { revoked.push(token); },
  publish: state => { states.push(state); },
});
const first = deferred();
const older = session.login(() => first.promise);
assert.ok(await session.login(async () => credentials('b')));
first.resolve(credentials('a'));
assert.equal(await older, false);
assert.equal(states.at(-1).credentials.perfil.id, 'b');
assert.deepEqual(revoked, ['a'.repeat(43)]);

const password = deferred();
const replacement = session.replace(() => password.promise);
assert.ok(await session.exit('guest'));
password.resolve(credentials('c'));
assert.equal(await replacement, false);
assert.equal(states.at(-1).phase, 'guest');
assert.equal(JSON.parse(stored).mode, 'guest');

const response = deferred();
const left = new AbortController();
const right = new AbortController();
let loaderSignal;
let calls = 0;
const load = signal => { loaderSignal = signal; calls++; return response.promise; };
const leftRequest = cachedRequest('h634-deduplicada', left.signal, 1000, load);
const rightRequest = cachedRequest('h634-deduplicada', right.signal, 1000, load);
left.abort();
await assert.rejects(leftRequest, { name: 'AbortError' });
assert.equal(loaderSignal.aborted, false);
response.resolve('catálogo');
assert.equal(await rightRequest, 'catálogo');
assert.equal(await cachedRequest('h634-deduplicada', right.signal, 1000, load), 'catálogo');
assert.equal(calls, 1);
const renewal = deferred();
let renewals = 0;
const restoring = createAuthSession({
  read: async () => 'd'.repeat(43),
  write: async () => {},
  erase: async () => {},
  renew: () => { renewals++; return renewal.promise; },
  revoke: async () => {},
  publish: () => {},
});
const pending = restoring.restore();
assert.equal(restoring.restore(), pending);
renewal.resolve(credentials('e'));
await pending;
assert.equal(renewals, 1);
const local = decodeGuestActivity('{"favorites":["u-10"],"recent":[],"routes":[]}');
assert.deepEqual(local.navigations, []);
const guest = { scope: activityScope(undefined, true), data: local };
assert.equal(scopedValue(activityScope('member', true), guest), undefined);
assert.equal(scopedValue(activityScope(undefined, false), guest), undefined);
assert.deepEqual(scopedValue('guest', guest).favorites, ['u-10']);
const now = Date.parse('2026-12-10T12:00:00Z');
const measurement = { latitud: 0, longitud: 0, precision_m: 10, medido: new Date(now).toISOString() };
assert.equal(conversationOrigin('¿Dónde queda Sistemas?', {}, undefined, measurement, now).gps, undefined);
assert.equal(conversationOrigin('¿Cómo llego desde la puerta?', {}, undefined, measurement, now).gps, undefined);
assert.equal(conversationOrigin('¿Qué hay cerca?', {}, undefined, measurement, now).gps, measurement);
assert.equal(conversationOrigin('¿Qué hay cerca?', {}, undefined, measurement, now + 60_000).gps, undefined);
assert.equal(conversationOrigin('Puerta dos', { pendiente: 'destino_ruta' }, undefined, measurement, now).gps, measurement);
assert.deepEqual(freshContext({ origen: 2 }, now, now + 30 * 60_000), {});
assert.deepEqual(conversationAction({ tipo: 'ruta', destino: 10, origen: 2, ficha: 'e-1-a-3' }).href.params,
  { id: 'u-10', origen: '2', ficha: 'e-1-a-3' });
assert.equal(conversationAction({ tipo: 'ficha', ficha: 'no-existe' }), undefined);
assert.equal(currentConversationReply(right.signal, 'anterior', 'actual'), false);
assert.equal(currentConversationReply(left.signal, 'actual', 'actual'), false);
console.log('H.6.3.4: cambio entre cuentas, respuesta tardía, cancelación por consumidor y deduplicación.');
