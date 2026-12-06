from datetime import datetime, timedelta, timezone
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Query, Request, Response
from pydantic import AwareDatetime, BaseModel, Field

from backend.modules.auth.router import DB, Session, audit, require

router = APIRouter(prefix="/api/v1", tags=["Avisos"])
FIELDS = "id,titulo,descripcion,categoria,fid,autor,creado,publicado,inicio,vence,estado,prueba,importancia,inicio_al_publicar,duracion"


class Notice(BaseModel):
    titulo: str = Field(min_length=2, max_length=120)
    descripcion: str = Field(min_length=2, max_length=1500)
    categoria: Literal["evento", "mantenimiento", "comunicado", "importante"]
    fid: int | None = Field(default=None, gt=0, le=2**63 - 1)
    inicio: AwareDatetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    vence: AwareDatetime | None = None
    importancia: int = Field(default=0, ge=0, le=2)
    inicio_al_publicar: bool = False
    duracion: Literal["hour", "end", "day", "week"] | None = None


class StatusChange(BaseModel):
    estado: Literal["publicado", "retirado"]


def fields(data, conn):
    if not data.titulo.strip() or not data.descripcion.strip():
        raise HTTPException(422, "Completa el título y la descripción.")
    if data.vence and data.vence <= data.inicio:
        raise HTTPException(422, "El vencimiento debe ser posterior al inicio.")
    if data.fid and not conn.execute("SELECT 1 FROM public.ubicaciones_uns WHERE fid=%s", (data.fid,)).fetchone():
        raise HTTPException(404, "Ubicación no encontrada.")
    return (data.titulo.strip(), data.descripcion.strip(), data.categoria, data.fid,
            data.inicio, data.vence, data.importancia, data.inicio_al_publicar, data.duracion)


def owned(conn, notice, current, lock=True):
    require(current, "empleado", "administrador")
    query = "SELECT autor,estado FROM campusia.avisos WHERE id=%s"
    result = conn.execute(query + (" FOR UPDATE" if lock else ""), (notice,)).fetchone()
    if not result:
        raise HTTPException(404, "Aviso no encontrado.")
    if current["rol"] != "administrador" and result["autor"] != current["id"]:
        raise HTTPException(403, "Solo puedes gestionar tus propios avisos.")
    return result


PUBLIC_STATE = "estado='publicado' AND (NOT prueba OR %s)"
ACTIVE = "inicio<=now() AND (vence IS NULL OR vence>now())"
PUBLIC_FIELDS = FIELDS + ", (SELECT nombre FROM public.ubicaciones_uns l WHERE l.fid=a.fid) AS lugar_nombre"


def public_policy(request, response):
    response.headers['Cache-Control'] = 'no-store'
    return request.app.state.environment == 'development'


@router.get("/avisos")
def public_notices(request: Request, response: Response, conn: DB,
                   categoria: Literal["evento","mantenimiento","comunicado","importante"] | None = None,
                   fid: int | None = Query(None, gt=0, le=2**63 - 1)):
    return conn.execute(f"""
        SELECT {PUBLIC_FIELDS} FROM campusia.avisos a WHERE {PUBLIC_STATE} AND {ACTIVE}
          AND (%s::text IS NULL OR categoria=%s) AND (%s::bigint IS NULL OR fid=%s)
        ORDER BY importancia DESC, publicado DESC, id LIMIT %s
    """, (public_policy(request, response), categoria, categoria, fid, fid, 100 if fid is None else None)).fetchall()


@router.get('/avisos/mapa')
def map_notices(request: Request, response: Response, conn: DB):
    include_tests = public_policy(request, response)
    return conn.execute(f"""
        WITH vinculados AS (
            SELECT * FROM campusia.avisos WHERE fid IS NOT NULL AND {PUBLIC_STATE}
              AND (vence IS NULL OR vence>now())
        ), vigentes AS (
            SELECT *, row_number() OVER (PARTITION BY fid ORDER BY importancia DESC, publicado DESC, id) AS prioridad
            FROM vinculados WHERE inicio<=now()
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


@router.get('/avisos/{notice}')
def public_detail(notice: UUID, request: Request, response: Response, conn: DB):
    row = conn.execute(f"""
        SELECT {PUBLIC_FIELDS} FROM campusia.avisos a WHERE id=%s AND {PUBLIC_STATE} AND {ACTIVE}
    """, (notice, public_policy(request, response))).fetchone()
    if not row:
        raise HTTPException(404, 'Este aviso ya no está disponible.')
    return row


@router.get("/gestion/avisos")
def manage_notices(current: Session, conn: DB, q: str = Query("", max_length=120),
                   categoria: Literal["evento","mantenimiento","comunicado","importante"] | None = None,
                   estado: Literal["publicado","borrador","programado","vencido","retirado"] | None = None,
                   limite: int = Query(24, ge=1, le=100), offset: int = Query(0, ge=0),
                   pruebas: bool = True):
    require(current, "empleado", "administrador")
    return conn.execute("""
        WITH lista AS (
          SELECT a.*, u.nombre AS autor_nombre, l.nombre AS lugar_nombre,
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
    """, (current["rol"] == "administrador", current["id"], pruebas, q.strip().lower(),
          categoria, categoria, estado, estado, limite, offset)).fetchall()


@router.get('/gestion/avisos/{notice}')
def manage_detail(notice: UUID, current: Session, conn: DB):
    owned(conn, notice, current, lock=False)
    return conn.execute('SELECT ' + FIELDS + ' FROM campusia.avisos WHERE id=%s', (notice,)).fetchone()


@router.post("/gestion/avisos", status_code=201)
def create(data: Notice, request: Request, current: Session, conn: DB):
    require(current, "empleado", "administrador")
    values = fields(data, conn)
    new = uuid4()
    sample = request.app.state.environment == "development"
    row = conn.execute("""
        INSERT INTO campusia.avisos(id,autor,prueba,titulo,descripcion,categoria,fid,inicio,vence,importancia,inicio_al_publicar,duracion,estado)
        VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'borrador') RETURNING """ + FIELDS,
        (new, current["id"], sample, *values)).fetchone()
    audit(conn, current["id"], "aviso.crear", new)
    return row


@router.put("/gestion/avisos/{notice}")
def edit(notice: UUID, data: Notice, current: Session, conn: DB):
    if owned(conn, notice, current)["estado"] == "retirado":
        raise HTTPException(409, "El aviso retirado se conserva para consulta.")
    row = conn.execute("""
        UPDATE campusia.avisos SET titulo=%s,descripcion=%s,categoria=%s,fid=%s,
        inicio=%s,vence=%s,importancia=%s,inicio_al_publicar=%s,duracion=%s WHERE id=%s RETURNING """ + FIELDS,
        (*fields(data, conn), notice)).fetchone()
    audit(conn, current["id"], "aviso.editar", notice)
    return row


@router.put("/gestion/avisos/{notice}/estado")
def status(notice: UUID, data: StatusChange, current: Session, conn: DB):
    previous = owned(conn, notice, current)["estado"]
    if previous == "retirado":
        raise HTTPException(409, "El aviso ya fue retirado.")
    if data.estado == "publicado" and previous == "publicado":
        raise HTTPException(409, "El aviso ya fue publicado.")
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
        if end and (end <= start or end <= schedule['actual']):
            raise HTTPException(422, 'Actualiza el vencimiento antes de publicar.')
    row = conn.execute("""
        UPDATE campusia.avisos SET estado=%s,publicado=CASE WHEN %s='publicado' THEN now() ELSE publicado END,
            inicio=%s,vence=%s
        WHERE id=%s RETURNING """ + FIELDS, (data.estado, data.estado, start, end, notice)).fetchone()
    audit(conn, current["id"], "aviso." + data.estado, notice)
    return row
