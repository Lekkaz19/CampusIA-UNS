"""Proximidad geográfica sobre las ubicaciones públicas del campus."""
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from psycopg import Connection
from pydantic import BaseModel, ConfigDict, Field, model_validator

from backend.infrastructure.postgres import connection
from backend.modules.catalogo.catalogo import LOCATIONS_SQL
from backend.modules.navegacion.gps import Measurement, validate_position

router = APIRouter(prefix='/api/v1', tags=['Proximidad'])
DB = Annotated[Connection, Depends(connection)]
Service = Literal['sanitarios', 'bibliotecas', 'laboratorios', 'comedor']
SERVICES = {'bibliotecas': '%biblioteca%', 'comedor': '%comedor%'}


class NearbyRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    gps: Measurement | None = None
    referencia: int | None = Field(default=None, gt=0, le=2**63-1)
    radio: Literal[50, 70, 100, 200, 300] = 100
    categoria: int | None = Field(default=None, gt=0, le=2**63-1)
    servicio: Service | None = None
    limite: int = Field(default=30, ge=1, le=34)

    @model_validator(mode='after')
    def one_origin(self):
        if (self.gps is None) == (self.referencia is None):
            raise ValueError('Indica una medición GPS o una referencia del campus.')
        return self


class NearbyNotices(NearbyRequest):
    tipo_aviso: Literal['evento', 'mantenimiento', 'comunicado', 'importante'] | None = None
    importancia_alta: bool = False
    incluir_pruebas: bool = False


def nearby(conn, data, *, notices=False, include_tests=False):
    if data.categoria is not None and not conn.execute(
        'SELECT 1 FROM public.categorias_uns WHERE id=%s', (data.categoria,)
    ).fetchone():
        raise HTTPException(422, 'Categoría del campus inexistente.')
    if data.gps:
        validation = validate_position(conn, data.gps)
        if validation['cobertura'] not in ('cerca_acceso', 'red_referencial'):
            return {'estado': validation['estado'], 'mensaje': validation['mensaje'],
                    'origen': 'gps', 'resultados': []}
        origin_sql = 'SELECT ST_Transform(ST_SetSRID(ST_MakePoint(%s,%s),4326),32717) AS geom'
        origin_params = (data.gps.longitud, data.gps.latitud)
    else:
        if not conn.execute('SELECT 1 FROM public.ubicaciones_uns WHERE fid=%s AND geom IS NOT NULL',
                            (data.referencia,)).fetchone():
            raise HTTPException(404, 'Referencia geográfica inexistente.')
        origin_sql = 'SELECT geom FROM public.ubicaciones_uns WHERE fid=%s'
        origin_params = (data.referencia,)

    if notices:
        notice_source = 'SELECT *,false AS prueba FROM campusia.avisos_vigentes'
        if include_tests:
            notice_source += ' UNION ALL SELECT *,true AS prueba FROM campusia.avisos_proximidad_prueba'
        statement = f"""
          SELECT a.id,a.fid,a.titulo,a.descripcion,a.categoria,a.importancia,a.inicio,a.vence,a.prueba,
                 a.publicado,u.nombre AS lugar_nombre,
                 md5(jsonb_build_array(a.titulo,a.descripcion,a.categoria,a.importancia,a.fid,a.inicio,a.vence)::text) AS revision,
                 round(ST_Distance(u.geom, o.geom)::numeric,2)::float AS distancia_m
          FROM ({notice_source}) a JOIN public.ubicaciones_uns u ON u.fid=a.fid CROSS JOIN origen o
          WHERE ST_DWithin(u.geom,o.geom,%s)
            AND (%s::bigint IS NULL OR u.categoria_id=%s)
            AND (%s::text IS NULL OR a.categoria=%s)
            AND (NOT %s OR a.importancia=2 OR a.categoria='importante')
          ORDER BY distancia_m,a.importancia DESC,a.id LIMIT %s
        """
        params = (data.radio, data.categoria, data.categoria,
                  data.tipo_aviso, data.tipo_aviso, data.importancia_alta, data.limite)
    else:
        start, source = LOCATIONS_SQL.split('FROM public.ubicaciones_uns u', 1)
        statement = f"""
          {start}, round(ST_Distance(u.geom,o.geom)::numeric,2)::float AS distancia_m,
              (SELECT count(*) FROM campusia.avisos_vigentes WHERE fid=u.fid) AS avisos_vigentes
          FROM public.ubicaciones_uns u {source} CROSS JOIN origen o
          WHERE ST_DWithin(u.geom,o.geom,%s) AND (%s::bigint IS NULL OR u.categoria_id=%s)
            AND (%s::bigint IS NULL OR u.fid<>%s)
            AND (%s::text IS NULL OR u.nombre ILIKE %s)
            AND (NOT %s OR u.categoria_id=5)
            AND (NOT %s OR EXISTS (
                SELECT 1 FROM public.edificios_ubicaciones_uns eu
                JOIN public.pisos_uns p ON p.edificio_id=eu.edificio_id
                JOIN public.ambientes_uns lab ON lab.piso_id=p.id
                WHERE eu.ubicacion_id=u.fid AND lab.tipo ILIKE 'laboratorio%%'
            ))
          ORDER BY distancia_m,u.fid LIMIT %s
        """
        service = SERVICES.get(data.servicio)
        params = (data.radio, data.categoria, data.categoria, data.referencia, data.referencia,
                  service, service, data.servicio == 'sanitarios', data.servicio == 'laboratorios', data.limite)
    rows = conn.execute(f'WITH origen AS ({origin_sql}) {statement}', origin_params + params).fetchall()
    return {'estado': 'ok', 'origen': 'gps' if data.gps else 'referencia', 'resultados': rows}


@router.post('/ubicaciones/cercanas')
def locations(data: NearbyRequest, response: Response, conn: DB):
    response.headers['Cache-Control'] = 'no-store'
    if data.radio == 70:
        raise HTTPException(422, 'Usa 50, 100, 200 o 300 metros.')
    return nearby(conn, data)


@router.post('/avisos/cercanos')
def notices(data: NearbyNotices, request: Request, response: Response, conn: DB):
    response.headers['Cache-Control'] = 'no-store'
    return nearby(conn, data, notices=True,
                  include_tests=data.incluir_pruebas and request.app.state.environment == 'development')
