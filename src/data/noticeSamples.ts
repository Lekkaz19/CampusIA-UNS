export const noticeTypes = ['Evento', 'Mantenimiento', 'Comunicado', 'Importante'] as const;
export type Notice = {
  id: number;
  title: string;
  type: typeof noticeTypes[number];
  body: string;
  active: boolean;
  fid?: number;
  date?: string;
};

export const initialNotices: Notice[] = [
  { id: 1, title: 'Jornada de bienvenida', type: 'Evento', active: true, fid: 11,
    body: 'Ejemplo de una actividad con un punto de encuentro en el auditorio.' },
  { id: 2, title: 'Mantenimiento de iluminación', type: 'Mantenimiento', active: true, fid: 8,
    body: 'Ejemplo para mostrar cómo se informaría una intervención en la biblioteca.' },
  { id: 3, title: 'Información para visitantes', type: 'Comunicado', active: true,
    body: 'Ejemplo de un comunicado general. No tiene una ubicación asociada.' },
  { id: 4, title: 'Cambio temporal de acceso', type: 'Importante', active: true, fid: 2,
    body: 'Ejemplo de aviso prioritario. No representa un cierre real.' },
];
