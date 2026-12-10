import assert from 'node:assert/strict';
import { createAuthSession } from '../../src/features/auth/authSession.ts';
import { cachedRequest } from '../../src/shared/services/requestCache.ts';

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
console.log('H.6.3.4: cambio entre cuentas, respuesta tardía, cancelación por consumidor y deduplicación.');
