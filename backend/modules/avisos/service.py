"""Casos de uso de gestión y consulta de avisos."""
from datetime import timedelta
from uuid import uuid4

from backend.core.application_errors import ApplicationError, Failure
from backend.infrastructure.audit import audit
from backend.modules.auth.policies import allows, require
from .contracts import Notice, StatusChange
from .policies import ACTIVE, NOT_EXPIRED, PUBLIC_STATE, STARTED, require_owner, validate_publication

FIELDS = "id,titulo,descripcion,categoria,fid,autor,creado,publicado,inicio,vence,estado,prueba,importancia,inicio_al_publicar,duracion"
READ_FIELDS = FIELDS.replace("publicado,", "CASE WHEN publicado IS NOT NULL THEN greatest(publicado,inicio) END AS publicado,")
PUBLIC_FIELDS = READ_FIELDS + ", (SELECT nombre FROM public.ubicaciones_uns l WHERE l.fid=a.fid) AS lugar_nombre"


def fields(data: Notice, conn):
    if not data.titulo.strip() or not data.descripcion.strip():
        raise ApplicationError(Failure.INVALID, "Completa el título y la descripción.")
    if data.vence and data.vence <= data.inicio:
        raise ApplicationError(Failure.INVALID, "El vencimiento debe ser posterior al inicio.")
    if data.fid and not conn.execute("SELECT 1 FROM public.ubicaciones_uns WHERE fid=%s", (data.fid,)).fetchone():
        raise ApplicationError(Failure.NOT_FOUND, "Ubicación no encontrada.")
    return (data.titulo.strip(), data.descripcion.strip(), data.categoria, data.fid,
            data.inicio, data.vence, data.importancia, data.inicio_al_publicar, data.duracion)


def owned(conn, notice, current, lock=True):
    require(current, "empleado", "administrador")
    query = "SELECT autor,estado FROM campusia.avisos WHERE id=%s"
    result = conn.execute(query + (" FOR UPDATE" if lock else ""), (notice,)).fetchone()
    if not result:
        raise ApplicationError(Failure.NOT_FOUND, "Aviso no encontrado.")
    require_owner(current, result["autor"])
    return result


def public_notices(conn, categoria, fid, *, include_tests: bool):
    return conn.execute(f"""
        SELECT {PUBLIC_FIELDS} FROM campusia.avisos a WHERE {PUBLIC_STATE} AND {ACTIVE}
          AND (%s::text IS NULL OR categoria=%s) AND (%s::bigint IS NULL OR fid=%s)
        ORDER BY importancia DESC, publicado DESC, id LIMIT %s
    """, (include_tests, categoria, categoria, fid, fid, 100 if fid is None else None)).fetchall()


def map_notices(conn, *, include_tests: bool):
    return conn.execute(f"""
        WITH vinculados AS (
            SELECT * FROM campusia.avisos WHERE fid IS NOT NULL AND {PUBLIC_STATE}
              AND {NOT_EXPIRED}
        ), vigentes AS (
            SELECT *, row_number() OVER (PARTITION BY fid ORDER BY importancia DESC, publicado DESC, id) AS prioridad
            FROM vinculados WHERE {STARTED}
        ), lugares AS (
            SELECT fid, count(*) AS total, count(*) FILTER (WHERE prueba) AS pruebas,
                bool_or(importancia=2 OR categoria='importante') AS alta,
                jsonb_agg(jsonb_build_object('id',id,'titulo',titulo,'categoria',categoria,'importancia',importancia,
                    'prueba',prueba,'vence',vence,'resumen',left(descripcion,180))
                    ORDER BY prioridad) FILTER (WHERE prioridad<=3) AS destacados
            FROM vigentes GROUP BY fid
        ), cambios AS (
            SELECT inicio AS momento FROM vinculados WHERE inicio>now()
            UNION ALL SELECT vence FROM vinculados WHERE vence>now()
        )
        SELECT now() AS generado, (SELECT min(momento) FROM cambios) AS proximo_cambio,
               coalesce((SELECT jsonb_object_agg(fid,to_jsonb(lugares)) FROM lugares), '{{}}'::jsonb) AS ubicaciones
    """, (include_tests,)).fetchone()


def public_detail(notice, conn, *, include_tests: bool):
    row = conn.execute(f"""
        SELECT {PUBLIC_FIELDS} FROM campusia.avisos a WHERE id=%s AND {PUBLIC_STATE} AND {ACTIVE}
    """, (notice, include_tests)).fetchone()
    if not row:
        raise ApplicationError(Failure.NOT_FOUND, 'Este aviso ya no está disponible.')
    return row


def manage_notices(current, conn, q, categoria, estado, limite, offset, pruebas):
    require(current, "empleado", "administrador")
    return conn.execute("""
        WITH lista AS (
          SELECT a.id,a.autor,a.fid,a.titulo,a.descripcion,a.creado,a.inicio,a.vence,a.estado,a.prueba,
            a.categoria,a.importancia,a.inicio_al_publicar,a.duracion,
            CASE WHEN a.publicado IS NOT NULL THEN greatest(a.publicado,a.inicio) END AS publicado, u.nombre AS autor_nombre, l.nombre AS lugar_nombre,
            CASE WHEN a.estado='publicado' AND a.inicio>now() THEN 'programado'
                 WHEN a.estado='publicado' AND a.vence<=now() THEN 'vencido'
                 ELSE a.estado END AS estado_visible
          FROM campusia.avisos a JOIN campusia.usuarios u ON u.id=a.autor
          LEFT JOIN public.ubicaciones_uns l ON l.fid=a.fid WHERE (%s OR a.autor=%s)
            AND (%s OR u.correo !~ '^qa-')
        )
        SELECT * FROM lista WHERE strpos(lower(titulo || ' ' || descripcion),%s)>0
          AND (%s::text IS NULL OR categoria=%s) AND (%s::text IS NULL OR estado_visible=%s)
        ORDER BY creado DESC,id LIMIT %s OFFSET %s
    """, (allows(current, "administrador"), current["id"], pruebas, q.strip().lower(),
          categoria, categoria, estado, estado, limite, offset)).fetchall()


def manage_detail(notice, current, conn):
    owned(conn, notice, current, lock=False)
    return conn.execute('SELECT ' + READ_FIELDS + ' FROM campusia.avisos WHERE id=%s', (notice,)).fetchone()


def create(data: Notice, current, conn, *, sample: bool):
    require(current, "empleado", "administrador")
    values = fields(data, conn)
    new = uuid4()
    row = conn.execute("""
        INSERT INTO campusia.avisos(id,autor,prueba,titulo,descripcion,categoria,fid,inicio,vence,importancia,inicio_al_publicar,duracion,estado)
        VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'borrador') RETURNING """ + FIELDS,
        (new, current["id"], sample, *values)).fetchone()
    audit(conn, current["id"], "aviso.crear", new)
    return row


def edit(notice, data: Notice, current, conn):
    if owned(conn, notice, current)["estado"] == "retirado":
        raise ApplicationError(Failure.CONFLICT, "El aviso retirado se conserva para consulta.")
    row = conn.execute("""
        UPDATE campusia.avisos SET titulo=%s,descripcion=%s,categoria=%s,fid=%s,
        inicio=%s,vence=%s,importancia=%s,inicio_al_publicar=%s,duracion=%s WHERE id=%s RETURNING """ + FIELDS,
        (*fields(data, conn), notice)).fetchone()
    audit(conn, current["id"], "aviso.editar", notice)
    return row


def status(notice, data: StatusChange, current, conn):
    previous = owned(conn, notice, current)["estado"]
    if previous == "retirado":
        raise ApplicationError(Failure.CONFLICT, "El aviso ya fue retirado.")
    if data.estado == "publicado" and previous == "publicado":
        raise ApplicationError(Failure.CONFLICT, "El aviso ya fue publicado.")
    schedule = conn.execute("""
        SELECT inicio,vence,inicio_al_publicar,duracion,statement_timestamp() AS actual
        FROM campusia.avisos WHERE id=%s
    """, (notice,)).fetchone()
    start, end = schedule['inicio'], schedule['vence']
    if data.estado == 'publicado':
        if schedule['inicio_al_publicar']:
            start = schedule['actual']
        duration = schedule['duracion']
        if duration == 'end':
            end = conn.execute("""
                SELECT (date_trunc('day', %s::timestamptz AT TIME ZONE 'America/Lima') + interval '1 day')
                    AT TIME ZONE 'America/Lima' AS vence
            """, (start,)).fetchone()['vence']
        elif duration:
            end = start + timedelta(hours={'hour': 1, 'day': 24, 'week': 168}[duration])
        validate_publication(start, end, schedule['actual'])
    row = conn.execute("""
        UPDATE campusia.avisos SET estado=%s,publicado=CASE WHEN %s='publicado' THEN greatest(%s,statement_timestamp()) ELSE publicado END,
            inicio=%s,vence=%s
        WHERE id=%s RETURNING """ + FIELDS, (data.estado, data.estado, start, start, end, notice)).fetchone()
    audit(conn, current["id"], "aviso." + data.estado, notice)
    return row
