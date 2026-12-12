import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import ts from 'typescript';

const baseline = process.argv[2];
const root = resolve(baseline ?? '.');
const slash = value => value.replaceAll('\\', '/');
function files(directory) {
  return readdirSync(join(root, directory), { withFileTypes: true }).flatMap(entry => {
    const name = slash(join(directory, entry.name));
    return entry.isDirectory() ? files(name) : [name];
  });
}

const screens = files('app').filter(path => path.endsWith('.tsx') && !path.endsWith('/_layout.tsx'));
const assets = files('assets').filter(path => path.endsWith('.png'));
const edges = new Map();
for (const file of [...files('app'), ...files('src')].filter(name => /\.tsx?$/.test(name))) {
  const source = readFileSync(join(root, file), 'utf8');
  const imports = ts.preProcessFile(source, true, true).importedFiles.map(item => item.fileName);
  edges.set(file, imports.flatMap(specifier => {
    if (!specifier.startsWith('.')) return [];
    const stem = slash(normalize(join(dirname(file), specifier)));
    return (extname(stem) ? [stem] : [stem + '.ts', stem + '.tsx', stem + '/index.ts'])
      .filter(candidate => existsSync(join(root, candidate)));
  }));
}

const done = new Set();
const stack = new Set();
const cycles = [];
function visit(file) {
  if (stack.has(file)) { cycles.push([...stack, file]); return; }
  if (done.has(file)) return;
  stack.add(file);
  for (const target of edges.get(file) ?? []) visit(target);
  stack.delete(file);
  done.add(file);
}
for (const file of edges.keys()) visit(file);
assert.deepEqual(cycles, []);
assert.equal(screens.length, baseline ? 19 : 21);
assert.equal(assets.filter(path => !path.startsWith('assets/identidad/')).length, 429);
const sharedToFeatures = [...edges].filter(([file]) => file.startsWith('src/shared/'))
  .flatMap(([file, targets]) => targets.filter(target => target.startsWith('src/features/')).map(target => [file, target]));
if (!baseline) {
  assert.doesNotMatch(readFileSync(join(root, 'src/shared/services/http.ts'), 'utf8'), /\/asistente\b/);
  const facades = new Set(['src/shared/services/campus.ts', 'src/shared/services/account.ts']);
  assert.ok(sharedToFeatures.every(([file]) => facades.has(file)));
  for (const [file, targets] of edges) {
    if (!/^src\/features\/.*(?:Service|Refresh)\.ts$/.test(file)) continue;
    assert.ok(targets.every(target => !facades.has(target) && !target.endsWith('.tsx')), file);
  }
  for (const route of ['(tabs)/map', '(tabs)/search', '(tabs)/profile', '(tabs)/notices', 'access',
    'navigation', 'manage-notices', 'notice-editor', 'activity/[section]']) {
    assert.match(readFileSync(join(root, 'app', route + '.tsx'), 'utf8').trim(),
      /^export \{ default \} from '[^']+';$/);
  }
}
console.log(JSON.stringify({ files: edges.size, edges: [...edges.values()].reduce((sum, list) => sum + list.length, 0),
  sharedToFeatures: sharedToFeatures.length, cycles: cycles.length, screens: screens.length, png: assets.length }));
