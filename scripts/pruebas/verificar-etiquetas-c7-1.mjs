import assert from 'node:assert/strict';
import { accountRoleLabels, accountStateLabels } from '../../src/features/auth/accountLabels.ts';

assert.deepEqual(accountRoleLabels, {
  todos: 'Todos', miembro: 'Miembro', empleado: 'Empleado', administrador: 'Administrador',
});
assert.deepEqual(accountStateLabels, { todos: 'Todos', activo: 'Activo', inactivo: 'Inactivo' });
const params = new URLSearchParams({ rol: 'empleado', estado: 'activo' });
assert.equal(params.toString(), 'rol=empleado&estado=activo');
console.log('Etiquetas de cuenta verificadas con los valores de filtro originales.');
