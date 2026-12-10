import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { createDialogState } from '../../src/shared/components/dialogState.ts';

const problems = [];
function scan(dir) {
  for (const entry of readdirSync(dir, { withFileTypes:true })) {
    const name = join(dir, entry.name);
    if (entry.isDirectory()) { scan(name); continue; }
    if (!/\.[jt]sx?$/.test(name)) continue;
    const file = ts.createSourceFile(name, readFileSync(name, 'utf8'), ts.ScriptTarget.Latest, true);
    function walk(node) {
      if ((ts.isIdentifier(node) || ts.isStringLiteralLike(node)) && ['Alert','ToastAndroid'].includes(node.text)) {
        problems.push(name + ':' + (file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1));
      }
      ts.forEachChild(node, walk);
    }
    walk(file);
  }
}
scan('src');
scan('app');
assert.deepEqual(problems, [], 'Utiliza el controlador de CampusIA para diálogos internos.');

let active;
const controller = createDialogState(value => { active = value; });
for (const action of ['Publicar', 'Retirar', 'Cambiar rol', 'Activar', 'Desactivar', 'He llegado',
  'Finalizar', 'Cerrar sesión', 'Quitar del historial']) {
  let operations = 0;
  let cancelled = 0;
  const owner = Symbol(action);
  const actions = [{ text:'Cancelar', style:'cancel', onPress:() => cancelled++ },
    { text:action, onPress:() => operations++ }];
  controller.show(action, 'Cuenta o aviso de QA', actions, {}, owner);
  const cancelledRequest = active;
  controller.settle(cancelledRequest, actions[0]);
  assert.equal(active, undefined);
  assert.equal(cancelled, 1);
  assert.equal(operations, 0);
  controller.show(action, 'Cuenta o aviso de QA', actions, {}, owner);
  const request = active;
  controller.cancelSource(Symbol('another screen'));
  assert.equal(active, request);
  controller.settle(cancelledRequest, actions[1]);
  controller.settle(request, actions[1]);
  controller.settle(request, actions[1]);
  assert.equal(operations, 1);
  controller.show(action, 'Cuenta o aviso de QA', actions, { onDismiss:() => cancelled++ }, owner);
  controller.cancelSource(owner);
  assert.equal(active, undefined);
  assert.equal(cancelled, 2);
  assert.equal(operations, 1);
}
const source = readFileSync('src/shared/components/OverlayControls.tsx', 'utf8');
assert.match(source, /const dialog = useSheetDialog\(visible\)/);
assert.match(source, /if \(dialog\) \{ dialog.dismiss\(\); return; \}/);
assert.match(source, /dialog \? \{ backgroundColor: 'transparent' \}/);
assert.match(source, /\{dialog\?\.content\}/);
console.log('Confirmaciones institucionales, cancelación, doble toque, montaje en hojas y ausencia de Alert o ToastAndroid verificados.');
