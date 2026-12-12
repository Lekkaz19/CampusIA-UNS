import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const scratch = await mkdtemp(join(tmpdir(), 'campusia-editor-'));
const profile = join(scratch, 'chrome');
const url = process.argv[3] ?? 'http://127.0.0.1:8765/';
const chrome = spawn(process.argv[2] ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ['--headless=new', '--disable-background-networking', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, '--window-size=1440,900', url], { windowsHide: true, stdio: 'ignore' });
let launchError, socket;
chrome.on('error', error => { launchError = error; });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function wait(check) {
  for (let i = 0; i < 55; i++) {
    if (launchError) throw launchError;
    const result = await check();
    if (result) return result;
    await sleep(100);
  }
  throw new Error('La comprobación no respondió a tiempo.');
}
const read = file => readFile(file, 'utf8').catch(() => '');
const p = ([x, y]) => [-78.513 + x / 109_920, -9.12 - y / 111_195];
const features = [
  ['a', [[-130, -20], [-80, -20], [-40, -20]]],
  ['b', [[-39, -20], [5, -20]]],
  ['c', [[2, 22], [2, 60]]],
  ['d', [[-20, 61], [30, 61]]],
].map(([name, coords]) => ({ type: 'Feature', id: 'prueba:' + name, properties: { kind: 'path', source: 'Fixture' },
  geometry: { type: 'LineString', coordinates: coords.map(p) } }));
const fixture = join(scratch, 'anterior.json');
await writeFile(fixture, JSON.stringify({ version: 1, coordinateSystem: 'EPSG:4326', features, log: [] }));

try {
  const port = await wait(async () => (await read(join(profile, 'DevToolsActivePort'))).split('\n')[0].trim());
  const targets = await fetch('http://127.0.0.1:' + port + '/json/list').then(r => r.json());
  socket = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let id = 0;
  const rpc = (method, params = {}) => new Promise((resolve, reject) => {
    const expected = ++id;
    const listener = event => {
      const reply = JSON.parse(event.data);
      if (reply.id !== expected) return;
      clearTimeout(timer);
      socket.removeEventListener('message', listener);
      if (reply.error) reject(new Error(reply.error.message)); else resolve(reply.result);
    };
    const timer = setTimeout(() => { socket.removeEventListener('message', listener); reject(new Error(method)); }, 6000);
    socket.addEventListener('message', listener);
    socket.send(JSON.stringify({ id: expected, method, params }));
  });
  const run = async expression => {
    const result = await rpc('Runtime.evaluate', { expression, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description);
    return result.result.value;
  };
  const mouse = (type, [x, y], extra = {}) => rpc('Input.dispatchMouseEvent', { type, x, y, ...extra });
  const click = async point => {
    await mouse('mousePressed', point, { button: 'left', clickCount: 1 });
    await mouse('mouseReleased', point, { button: 'left', clickCount: 1 });
  };
  const drag = async (from, to) => {
    await mouse('mousePressed', from, { button: 'left', clickCount: 1 });
    await mouse('mouseMoved', to, { buttons: 1 });
    await mouse('mouseReleased', to, { button: 'left', clickCount: 1 });
  };
  const button = async name => click(await run('(()=>{const r=document.getElementById(' + JSON.stringify(name) +
    ');r.scrollIntoView({block:"nearest"});const box=r.getBoundingClientRect();return [box.left+box.width/2,box.top+box.height/2]})()'));
  const coords = (x, y) => run('(()=>{const p=new DOMPoint(' + x + ',' + y +
    ').matrixTransform(document.querySelector("#map").getScreenCTM());return [p.x,p.y]})()');
  const vertices = name => run('Array.from(document.querySelector(' +
    JSON.stringify('.feature[data-id="prueba:' + name + '"]') + ').points).map(p=>[p.x,p.y])');
  const count = prefix => run('document.querySelectorAll(' + JSON.stringify('.feature[data-id^="' + prefix + '"]') + ').length');
  const load = async path => {
    const { root } = await rpc('DOM.getDocument');
    const { nodeId } = await rpc('DOM.querySelector', { nodeId: root.nodeId, selector: '#file' });
    await rpc('DOM.setFileInputFiles', { nodeId, files: [path] });
  };
  await wait(() => count('camino:'));
  await load(fixture);
  await wait(async () => await count('prueba:') === 4);
  const cursor = await coords(0, 0);
  const width = () => run('document.querySelector("#map").viewBox.baseVal.width');
  const before = await width();
  for (let i = 0; i < 5; i++) {
    const current = await width();
    await mouse('mouseWheel', cursor, { deltaY: -110, deltaX: 0 });
    await wait(async () => await width() < current);
  }
  assert.ok(await width() < before / 2.5, 'El zoom debe aumentar más de 2,5 veces tras cinco pasos.');
  assert.ok(Math.hypot(...(await coords(0, 0)).map((v, i) => v - cursor[i])) < 2);
  assert.match(await run('document.querySelector("#scale-label").textContent'), / m$/);
  const hit = await coords(-94, -20); hit[1] += 5;
  await mouse('mouseMoved', hit);
  assert.equal(await run('document.querySelector(".hovered")?.dataset.id'), 'prueba:a');
  await click(hit);
  assert.match(await run('document.querySelector("#inspect").innerText'), /prueba:a/);
  await button('edit');
  await click(await coords(-105, -20));
  assert.equal((await vertices('a')).length, 4);
  await drag(await coords(-105, -20), await coords(-105, -26));
  const moved = await vertices('a');
  assert.ok(moved.some(point => Math.abs(point[1] + 26) < 0.5), JSON.stringify({ moved,
    message: await run('document.querySelector("#message").textContent') }));
  await button('pan');
  const start = await coords(0, 0), unchanged = await vertices('a');
  await drag(start, [start[0] + 22, start[1]]);
  assert.deepEqual(await vertices('a'), unchanged);
  await run('window.confirm=()=>true');
  await button('connect');
  await click(await coords(-40, -20));
  await mouse('mouseMoved', await coords(-39, -20));
  assert.equal(await run('document.querySelector("[data-snap-preview]")?.dataset.snapPreview'), 'end');
  await click(await coords(-39, -20));
  assert.deepEqual((await vertices('a')).at(-1), (await vertices('b'))[0]);
  await button('connect');
  await click(await coords(2, 35));
  await click(await coords(2, 60));
  await mouse('mouseMoved', await coords(3, 61));
  assert.equal(await run('document.querySelector("[data-snap-preview]")?.dataset.snapPreview'), 'segment');
  await click(await coords(3, 61));
  assert.deepEqual((await vertices('c')).at(-1), (await vertices('d')).at(-1));
  assert.equal(await count('path:borrador:'), 1);
  await button('undo'); assert.equal(await count('path:borrador:'), 0);
  await button('redo'); assert.equal(await count('path:borrador:'), 1);
  await button('select'); await click(await coords(-62, -20));
  await button('join-mode'); await click(await coords(-15, -20));
  assert.ok((await vertices('a')).at(-1)[0] > 4);
  await button('split-mode'); await click(await coords(-56, -20));
  assert.equal(await count('path:borrador:'), 2);
  await rpc('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: scratch });
  await button('export-session');
  const downloaded = join(scratch, 'campusia-sesion.json');
  const exported = JSON.parse(await wait(() => read(downloaded)));
  assert.equal(exported.coordinateSystem, 'EPSG:4326');
  assert.equal(exported.log.filter(entry => entry.label.startsWith('Conex')).length, 2);
  await load(fixture); await wait(async () => await count('prueba:') === 4);
  await load(downloaded); await wait(async () => await count('path:borrador:') === 2);
  await run('window.prompt=()=>"Mismo nombre"; localStorage.setItem("uns-campusia:editor-cartografico:v1","anterior");');
  await button('save'); await button('save');
  assert.equal(await run('Object.keys(localStorage).filter(key=>key.includes(":copia:")).length'), 2);
  assert.equal(await run('localStorage.getItem("uns-campusia:editor-cartografico:v1")'), 'anterior');
  await button('toggle-layers'); await button('toggle-details');
  assert.ok(await run('document.getElementById("layers").inert && document.getElementById("details").inert'));
  assert.ok(await run('document.documentElement.scrollHeight === innerHeight'));
  await button('fullscreen'); await wait(() => run('!!document.fullscreenElement'));
  await button('fullscreen'); await wait(() => run('!document.fullscreenElement'));
  console.log('Chrome: rueda, selección, vértices, desplazamiento, conexiones, unión, división, historial, exportación, importación, borradores, paneles y pantalla completa.');
} finally {
  socket?.close();
  chrome.kill();
}
