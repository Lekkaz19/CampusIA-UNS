import type { AccountRole } from '../api/account';

export const accountRoleLabels = {
  todos: 'Todos', miembro: 'Miembro', empleado: 'Empleado', administrador: 'Administrador',
} as const satisfies Record<AccountRole | 'todos', string>;

export const accountStateLabels = { todos: 'Todos', activo: 'Activo', inactivo: 'Inactivo' } as const;
