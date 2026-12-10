import assert from 'node:assert/strict';
import { createAuthSession } from '../../src/features/auth/authSession.ts';
import { cachedRequest } from '../../src/shared/services/requestCache.ts';
import { activityScope, decodeGuestActivity, scopedValue } from '../../src/features/profile/activityModel.ts';
import { conversationAction, conversationOrigin, currentConversationReply, freshContext } from '../../src/features/mimi/conversationModel.ts';
import { activeDuration, preparedTrack, record } from '../../src/features/navigation/navigationSessionModel.ts';
import { validationStatus, shouldReuseValidation, GPS } from '../../src/features/navigation/gpsModel.ts';
import { createNoticeRefresh } from '../../src/features/notices/noticeRefresh.ts';
import { campusApi } from '../../src/shared/services/campus.ts';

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

const fix = { position: [0, 0], timestamp: now, accuracy: 5 };
assert.equal(shouldReuseValidation({ fix, time: now }, fix, now + GPS.minInterval - 1), true);
assert.equal(shouldReuseValidation({ fix, time: now }, fix, now + GPS.refresh), false);
assert.equal(validationStatus('ambigua'), 'ambiguous');
const target = { fid: 10, name: 'EPISI' };
assert.equal(preparedTrack(target, { destino: 11 }), undefined);
const walk = { id: 'qa', target, startedAt: now, activeFrom: now, activeMs: 3000,
  committedDistance: 9, progress: { travelled: 13 }, end: 'cancelada', recalculations: 1 };
assert.equal(activeDuration(walk, now + 2000), 5000);
assert.equal(record(walk, now + 2000).distancia_aprox_m, 20);

const notices = [];
const results = [];
const poll = createNoticeRefresh({ foreground: true,
  load: signal => {
    const reply = deferred();
    notices.push({ reply, signal });
    return reply.promise;
  },
  onRequest() {},
  setResult: result => results.push(result),
});
const flush = () => new Promise(done => setImmediate(done));
poll.refresh(true);
poll.refresh(true);
poll.refresh(true);
assert.equal(notices.length, 1);
const map = { generado: new Date().toISOString(), proximo_cambio: null, ubicaciones: {} };
notices[0].reply.resolve(map);
await flush();
assert.equal(notices.length, 2);
assert.deepEqual(results, [map]);
poll.dispose();
assert.equal(notices[1].signal.aborted, true);
notices[1].reply.resolve(map);
await flush();
assert.equal(results.length, 1);
const originalFetch = globalThis.fetch;
const originalBase = process.env.EXPO_PUBLIC_API_URL;
process.env.EXPO_PUBLIC_API_URL = 'http://127.0.0.1:65530';
try {
  globalThis.fetch = async () => Response.json({ detail: 'Not Found' }, { status: 404 });
  await assert.rejects(campusApi.assistant('¿Dónde está EPISI?', {}, right.signal), {
    status: 404, message: 'El asistente no está disponible en este servidor. Comprueba que FastAPI esté actualizado y reintenta.',
  });
  await assert.rejects(campusApi.location(10, right.signal), { status: 404, message: 'Not Found' });
} finally {
  globalThis.fetch = originalFetch;
  if (originalBase === undefined) delete process.env.EXPO_PUBLIC_API_URL;
  else process.env.EXPO_PUBLIC_API_URL = originalBase;
}
console.log('H.6.3.4: sesión, actividad, caché, Mimi, navegación, GPS y actualización de avisos verificados.');
