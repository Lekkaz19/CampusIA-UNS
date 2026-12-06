export type NoticeCategory = 'evento' | 'mantenimiento' | 'comunicado' | 'importante';
export type NoticeDraft = { titulo: string; descripcion: string; categoria: NoticeCategory; fid?: number | null;
  inicio?: string; vence?: string | null; importancia?: number; inicio_al_publicar?: boolean;
  duracion?: 'hour' | 'end' | 'day' | 'week' | null };
export type Notice = NoticeDraft & { id: string; autor: string; publicado: string | null;
  estado: 'borrador' | 'publicado' | 'retirado'; prueba: boolean; creado: string; lugar_nombre?: string | null };

export type NoticeHighlight = Pick<Notice, 'id' | 'titulo' | 'categoria' | 'importancia' | 'prueba' | 'vence'> & {
  resumen: string;
};
export type NoticeLocation = { total: number; pruebas: number; alta: boolean; destacados: NoticeHighlight[] };
export type NoticeMap = { generado: string; proximo_cambio: string | null; ubicaciones: Record<string, NoticeLocation> };
export type NoticeBadge = 'normal' | 'high';
