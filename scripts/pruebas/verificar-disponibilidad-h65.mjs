import assert from 'node:assert/strict';
import { createAvailability } from '../../src/shared/services/availability.ts';
import { CampusApiError, request } from '../../src/shared/services/http.ts';
import { createAuthSession } from '../../src/features/auth/authSession.ts';
import { advance, buildTrack, emptyProgress, pointAt } from '../../src/features/navigation/navigationModel.ts';

const healthy = { estado:'ok', base_de_datos:'disponible' };
const states = [];
const budgets = [];
const waits = [];
let response = 'timeout';
const health = createAvailability({
  render:true, publish:state => states.push(state),
  probe:async (_, timeout) => {
    budgets.push(timeout);
    if (response === 'timeout') throw new CampusApiError('Espera agotada', undefined, 'timeout');
    if (response === 'db') throw new CampusApiError('Base de datos no disponible', 503, 'database');
    return healthy;
  },
  wait:async ms => { waits.push(ms); },
});
const checking = health.check();
assert.equal(checking, health.check(true));
assert.equal(await checking, false);
assert.deepEqual(budgets, [55000,12000,12000]);
assert.deepEqual(waits, [2000,5000]);
assert.deepEqual(states, ['checking','slow']);
response = 'ready';
assert.equal(await health.check(), true);
assert.equal(states.at(-1), 'recovered');
assert.equal(await health.check(), true);
assert.equal(budgets.length, 4);
response = 'db';
assert.equal(await health.check(true), false);
assert.equal(states.at(-1), 'database');
assert.equal(budgets.length, 5);

let wake;
const cold = createAvailability({ render:true, slowAfter:0, publish:state => states.push(state),
  probe:() => new Promise(resolve => { wake = resolve; }) });
const warming = cold.check();
await new Promise(resolve => setTimeout(resolve, 5));
assert.equal(states.at(-1), 'preparing');
wake(healthy);
assert.equal(await warming, true);
assert.equal(states.at(-1), 'available');

let aborted;
let release;
const cancelled = createAvailability({ render:false, publish:state => states.push(state),
  probe:signal => { aborted = signal; return new Promise(resolve => { release = resolve; }); } });
const orphan = cancelled.check();
await Promise.resolve();
cancelled.cancel();
assert.equal(aborted.aborted, true);
release(healthy);
assert.equal(await orphan, false);
assert.equal(states.at(-1), 'checking');

let calls = 0;
const offline = createAvailability({ render:false, offline:() => true,
  probe:async () => { calls++; return healthy; }, publish:state => states.push(state) });
assert.equal(await offline.check(), false);
assert.equal(states.at(-1), 'offline');
assert.equal(calls, 0);

const originalFetch = globalThis.fetch;
const originalApi = process.env.EXPO_PUBLIC_API_URL;
process.env.EXPO_PUBLIC_API_URL = 'http://127.0.0.1:6543';
globalThis.fetch = async () => { calls++; throw new Error('Fallo de red simulado'); };
try {
  await assert.rejects(request('/acciones', new AbortController().signal, 0, { item:1 }, 'POST'),
    { kind:'network' });
  assert.equal(calls, 1);
  const track = buildTrack([[0, 0], [.001, 0]]);
  const destination = pointAt(track, track.total);
  let progress = emptyProgress();
  for (const [index, at] of [0, 5, 10, 15].entries()) {
    progress = advance(track, progress, { position:pointAt(track, at), timestamp:3500 * index, accuracy:3, speed:1.4 },
      destination).progress;
  }
  assert.ok(progress.travelled >= 10);
  assert.equal(calls, 1);
} finally {
  globalThis.fetch = originalFetch;
  if (originalApi === undefined) delete process.env.EXPO_PUBLIC_API_URL;
  else process.env.EXPO_PUBLIC_API_URL = originalApi;
}

const token = 'a'.repeat(43);
const next = 'b'.repeat(43);
let stored = JSON.stringify({ mode:'authenticated', token });
let ready = false;
let renewals = 0;
let published;
const auth = createAuthSession({
  read:async () => stored, write:async value => { stored = value; }, erase:async () => { stored = ''; },
  available:async () => ready,
  renew:async () => { renewals++; return { token:next }; }, revoke:async () => {},
  publish:state => { published = state; },
});
await auth.restore();
assert.equal(published.deferred, true);
assert.equal(JSON.parse(stored).token, token);
assert.equal(renewals, 0);
ready = true;
const restoration = auth.restore();
assert.equal(restoration, auth.restore());
await restoration;
assert.equal(auth.current(), next);
assert.equal(renewals, 1);
assert.equal(JSON.parse(stored).token, next);
console.log('Disponibilidad: espera, recuperación, concurrencia, cancelación y sesión guardada verificadas.');
