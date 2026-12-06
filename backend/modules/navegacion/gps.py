"""Cobertura referencial y rutas desde un punto temporal de la red peatonal."""
from datetime import datetime, timezone
from os import getenv
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from psycopg import Connection
from pydantic import AwareDatetime, BaseModel, Field

from backend.infrastructure.postgres import connection
from backend.core.contracts import LineString, Point

router = APIRouter(prefix='/api/v1', tags=['Geolocalización'])
DB = Annotated[Connection, Depends(connection)]

MAX_ACCURACY = float(getenv('UNS_GPS_MAX_ACCURACY_M', '20'))
MAX_AGE = float(getenv('UNS_GPS_MAX_AGE_S', '45'))
MAX_SNAP = float(getenv('UNS_GPS_MAX_SNAP_M', '18'))
MAX_ACCESS = float(getenv('UNS_GPS_MAX_ACCESS_M', '30'))
COVERAGE = float(getenv('UNS_GPS_COVERAGE_M', '45'))
MAX_FUTURE = 8
WALK_METERS_PER_MINUTE = 78

# Las aristas se orientan según source/target antes de calcular la fracción.
SNAP_SQL = """
WITH p AS (
    SELECT ST_Transform(ST_SetSRID(ST_MakePoint(%s,%s),4326),32717) AS geom
), nearby AS (
    SELECT e.id,e.source,e.target,ST_Length(e.geom) AS length,
        CASE WHEN ST_Equals(ST_StartPoint(e.geom),s.geom) AND ST_Equals(ST_EndPoint(e.geom),t.geom) THEN e.geom
             WHEN ST_Equals(ST_EndPoint(e.geom),s.geom) AND ST_Equals(ST_StartPoint(e.geom),t.geom)
             THEN ST_Reverse(e.geom) END AS line
    FROM public.red_aristas_uns e
    JOIN public.red_nodos_uns s ON e.source=s.id
    JOIN public.red_nodos_uns t ON e.target=t.id CROSS JOIN p
    WHERE (e.cost>=0 OR e.reverse_cost>=0) AND ST_Length(e.geom)>0 AND ST_DWithin(e.geom,p.geom,%s)
), candidates AS (
    SELECT n.*,ST_Distance(n.line,p.geom) AS offset_m,ST_LineLocatePoint(n.line,p.geom) AS f
    FROM nearby n CROSS JOIN p WHERE n.line IS NOT NULL
), projected AS (
    SELECT id,source,target,line,offset_m,
        CASE WHEN f*length<=0.15 THEN 0 WHEN (1-f)*length<=0.15 THEN 1 ELSE f END AS fraction
    FROM candidates ORDER BY offset_m,id
), final AS (
    SELECT id, source, target, fraction, offset_m, ST_LineInterpolatePoint(line,fraction) AS point
    FROM projected
), first AS (
    SELECT * FROM final ORDER BY offset_m,id LIMIT 1
)
SELECT (SELECT jsonb_build_object('arista',id,'source',source,'target',target,'fraccion',fraction,
           'separacion_m',ST_Distance(point,p.geom),'punto',ST_AsGeoJSON(ST_Transform(point,4326))::json)
        FROM first) AS snap,
       EXISTS (SELECT 1 FROM final y CROSS JOIN first x
          WHERE y.id<>x.id AND y.offset_m<=x.offset_m+%s AND ST_Distance(y.point,x.point)>5) AS ambiguous,
       (SELECT jsonb_build_object('fid',u.fid,'nombre',u.nombre,'distancia_m',ST_Distance(u.geom,p.geom))
        FROM public.ubicaciones_uns u JOIN public.ubicaciones_red_uns r ON r.ubicacion_id=u.fid
        LEFT JOIN public.categorias_uns c ON c.id=u.categoria_id
        WHERE lower(coalesce(c.nombre,u.categoria))='acceso' AND ST_DWithin(u.geom,p.geom,%s)
        ORDER BY ST_Distance(u.geom,p.geom),u.fid LIMIT 1) AS access
FROM p
"""

# Representación equivalente a un punto virtual con dos salidas posibles; ninguna
# fila de la red se inserta o modifica. Los costes negativos impiden esa salida.
ROUTE_FROM_SNAP_SQL = """
WITH request AS (
    SELECT %s::bigint AS edge,%s::double precision AS fraction,%s::bigint AS destination
), edge AS (
    SELECT e.*,q.fraction,q.destination,
        CASE WHEN ST_Equals(ST_StartPoint(e.geom),s.geom) THEN e.geom ELSE ST_Reverse(e.geom) END AS line
    FROM request q JOIN public.red_aristas_uns e ON e.id=q.edge
    JOIN public.red_nodos_uns s ON s.id=e.source
), exits AS (
    SELECT source AS node,CASE WHEN fraction=0 THEN 0 ELSE fraction*reverse_cost END AS partial_cost,
           CASE WHEN fraction>0 THEN ST_Reverse(ST_LineSubstring(line,0,fraction)) END AS partial_geom
    FROM edge WHERE fraction=0 OR reverse_cost>=0
    UNION ALL
    SELECT target,CASE WHEN fraction=1 THEN 0 ELSE (1-fraction)*cost END,
           CASE WHEN fraction<1 THEN ST_LineSubstring(line,fraction,1) END
    FROM edge WHERE fraction=1 OR cost>=0
), paths AS MATERIALIZED (
    SELECT x.* FROM request q CROSS JOIN LATERAL
    pgr_dijkstra('SELECT id,source,target,cost,reverse_cost FROM public.red_aristas_uns',
                  ARRAY(SELECT DISTINCT node FROM exits),q.destination,true) x
), winner AS (
    SELECT e.*,coalesce(p.agg_cost,0)+e.partial_cost AS total
    FROM exits e CROSS JOIN request q LEFT JOIN paths p ON p.start_vid=e.node AND p.edge=-1
    WHERE e.node=q.destination OR p.edge=-1
    ORDER BY total,e.node LIMIT 1
), segments AS (
    SELECT 0 AS seq,partial_geom AS geom FROM winner WHERE partial_geom IS NOT NULL
    UNION ALL
    SELECT p.path_seq,CASE WHEN ST_Equals(ST_StartPoint(a.geom),n.geom) THEN a.geom ELSE ST_Reverse(a.geom) END
    FROM winner w JOIN paths p ON p.start_vid=w.node
    JOIN public.red_aristas_uns a ON a.id=p.edge
    JOIN public.red_nodos_uns n ON p.node=n.id
), valid AS (
    SELECT seq,geom,ST_Length(geom) AS length FROM segments WHERE ST_Length(geom)>0
)
SELECT w.total AS coste,coalesce(sum(v.length),0) AS distancia_red_m,count(v.seq) AS tramos,
       ST_AsGeoJSON(ST_Transform(ST_MakeLine(v.geom ORDER BY v.seq),4326))::json AS geometria
FROM winner w LEFT JOIN valid v ON true GROUP BY w.total
"""


class Measurement(BaseModel):
    latitud: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitud: float = Field(ge=-180, le=180, allow_inf_nan=False)
    precision_m: float = Field(gt=0, allow_inf_nan=False)
    medido: AwareDatetime


class CoordinateRouteRequest(Measurement):
    destino: int = Field(gt=0, le=2**63-1)


class Snap(BaseModel):
    arista: int
    fraccion: float
    punto: Point
    separacion_m: float
    aproximada: Literal[True]


class Access(BaseModel):
    fid: int
    nombre: str | None
    distancia_m: float


class Validation(BaseModel):
    estado: Literal['apto', 'imprecisa', 'desactualizada', 'fecha_futura', 'fuera', 'sin_conexion', 'ambigua']
    mensaje: str
    calidad: Literal['confiable', 'invalida', 'desactualizada', 'imprecisa']
    cobertura: Literal['pendiente', 'fuera', 'cerca_acceso', 'red_referencial']
    navegable: bool
    conexion: Snap | None
    acceso: Access | None
    cobertura_referencial: Literal[True]


class GPSRoute(BaseModel):
    estado: Literal['ok', 'mismo_nodo']
    tipo_origen: Literal['gps']
    validacion: Validation
    origen_gps: Point
    destino: int
    llegada: Point
    precision_llegada: Literal['aproximada']
    geometria: LineString | None
    distancia_red_m: float
    distancia_conexion_m: float
    distancia_total_aprox_m: float
    tiempo_estimado_min: float
    coste: float
    tramos: int


class GPSRouteUnavailable(BaseModel):
    estado: Literal['origen_no_apto', 'sin_ruta']
    validacion: Validation
    destino: int


def result(state, message, *, quality='confiable', coverage='pendiente', snap=None, access=None):
    return {'estado': state, 'mensaje': message, 'calidad': quality, 'cobertura': coverage,
            'navegable': state == 'apto', 'conexion': snap, 'acceso': access,
            'cobertura_referencial': True}


def validate_position(conn: Connection, data: Measurement):
    age = (datetime.now(timezone.utc) - data.medido).total_seconds()
    if age < -MAX_FUTURE:
        return result('fecha_futura', 'Comprueba la fecha y hora del dispositivo.', quality='invalida')
    if age > MAX_AGE:
        return result('desactualizada', 'La ubicación ha caducado. Vuelve a intentarlo.', quality='desactualizada')
    if data.precision_m > MAX_ACCURACY:
        return result('imprecisa', 'La señal aún no es suficientemente precisa.', quality='imprecisa')

    # UTM 17S es local. Este descarte técnico evita transformar ubicaciones
    # lejanas o polares; únicamente PostGIS decide la cobertura positiva.
    if not (-84 <= data.longitud <= -72) or not (-24 <= data.latitud <= 0):
        return result('fuera', 'La ubicación queda fuera del área de navegación del Campus I.', coverage='fuera')
    row = conn.execute(SNAP_SQL, (data.longitud, data.latitud, COVERAGE, min(5, data.precision_m * .45), MAX_ACCESS)).fetchone()
    snap, access = row['snap'], row['access']
    coverage = 'cerca_acceso' if access else 'red_referencial' if snap else 'fuera'
    if coverage == 'fuera':
        return result('fuera', 'La ubicación queda fuera del área de navegación del Campus I.', coverage=coverage)
    if not snap or snap['separacion_m'] > MAX_SNAP or snap['separacion_m'] + data.precision_m > MAX_SNAP + 5:
        return result('sin_conexion', 'Acércate a un camino del campus o elige un origen manual.', coverage=coverage, access=access)
    if row['ambiguous']:
        return result('ambigua', 'Hay varios caminos posibles. Acércate a uno o elige un origen manual.', coverage=coverage, access=access)
    snap['aproximada'] = True
    return result('apto', 'Ubicación apta dentro de la cobertura referencial.', coverage=coverage, snap=snap, access=access)


@router.post('/geolocalizacion/validar', summary='Validar una medición GPS de primer plano', response_model=Validation)
def validate(data: Measurement, conn: DB):
    return validate_position(conn, data)


@router.post('/rutas/coordenadas', summary='Calcular una ruta desde un punto intermedio de la red', response_model=GPSRoute | GPSRouteUnavailable)
def coordinate_route(data: CoordinateRouteRequest, conn: DB):
    destination = conn.execute("""
        SELECT n.id AS node, ST_AsGeoJSON(ST_Transform(n.geom,4326))::json AS arrival
        FROM public.ubicaciones_uns u LEFT JOIN public.ubicaciones_red_uns r ON r.ubicacion_id=u.fid
        LEFT JOIN public.red_nodos_uns n ON n.id=r.nodo_id WHERE u.fid=%s
    """, (data.destino,)).fetchone()
    if not destination:
        raise HTTPException(404, 'Destino inexistente.')
    if destination['node'] is None:
        raise HTTPException(422, 'El destino no tiene conexión peatonal.')
    validation = validate_position(conn, data)
    if not validation['navegable']:
        return {'estado': 'origen_no_apto', 'validacion': validation, 'destino': data.destino}
    snap = validation['conexion']
    route = conn.execute(ROUTE_FROM_SNAP_SQL, (snap['arista'], snap['fraccion'], destination['node'])).fetchone()
    if not route:
        return {'estado': 'sin_ruta', 'validacion': validation, 'destino': data.destino}
    length = route['distancia_red_m']
    offset = snap['separacion_m']
    return {'estado': 'ok' if route['tramos'] else 'mismo_nodo', 'tipo_origen': 'gps',
            'validacion': validation, 'origen_gps': {'type': 'Point', 'coordinates': [data.longitud, data.latitud]},
            'destino': data.destino, 'llegada': destination['arrival'], 'precision_llegada': 'aproximada',
            'geometria': route['geometria'], 'distancia_red_m': round(length, 2),
            'distancia_conexion_m': round(offset, 2), 'distancia_total_aprox_m': round(length + offset, 2),
            'tiempo_estimado_min': round(length / WALK_METERS_PER_MINUTE, 2),
            'coste': route['coste'], 'tramos': route['tramos']}
