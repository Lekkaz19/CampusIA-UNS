from psycopg import Connection

from backend.modules.catalogo.catalogo import locations
from backend.modules.navegacion.errors import SpatialNotFound

ROUTE_SQL = """
    WITH pasos AS MATERIALIZED (
        SELECT * FROM public.ruta_entre_ubicaciones(%s, %s)
    ), acumulados AS (
        SELECT pasos.*, lead(distancia_acumulada_m) OVER (ORDER BY paso) AS siguiente_m
        FROM pasos
    ), orientados AS (
        SELECT p.paso, p.siguiente_m - p.distancia_acumulada_m AS distancia_m,
               CASE WHEN ST_Equals(ST_StartPoint(p.geom), n.geom) THEN p.geom
                    ELSE ST_Reverse(p.geom) END AS geom
        FROM acumulados p
        JOIN public.red_nodos_uns n ON n.id = p.nodo
        WHERE p.geom IS NOT NULL
    )
    SELECT (SELECT max(distancia_acumulada_m)::double precision FROM pasos) AS distancia_m,
           count(*) AS tramos,
           COALESCE(json_agg(json_build_object('paso', paso, 'distancia_m', distancia_m)
                             ORDER BY paso), '[]'::json) AS tramos_detalle,
           ST_AsGeoJSON(ST_Transform(ST_MakeLine(geom ORDER BY paso), 4326))::json AS geometria
    FROM orientados
"""


def feature(geometry, properties, identifier):
    return {"type": "Feature", "id": identifier, "geometry": geometry, "properties": properties}


def campus_map(conn: Connection, include_paths: bool = True):
    points = []
    for row in locations(conn):
        geometry = row.pop("geometria")
        if geometry is not None:
            points.append(feature(geometry, {"tipo_entidad": "ubicacion", **row}, f"ubicacion:{row['fid']}"))

    if not include_paths:
        return {"type": "FeatureCollection", "features": points}

    paths = conn.execute("""
        SELECT id, nombre, tipo,
               ST_AsGeoJSON(ST_Transform(geom, 4326))::json AS geometria
        FROM public.caminos_uns WHERE geom IS NOT NULL ORDER BY id
    """).fetchall()
    for row in paths:
        geometry = row.pop("geometria")
        points.append(feature(geometry, {"tipo_entidad": "camino", **row}, f"camino:{row['id']}"))

    return {"type": "FeatureCollection", "features": points}


def route_nodes(conn: Connection, origin: int, destination: int):
    rows = conn.execute("""
        SELECT u.fid, r.nodo_id
        FROM public.ubicaciones_uns u
        LEFT JOIN public.ubicaciones_red_uns r ON r.ubicacion_id = u.fid
        WHERE u.fid IN (%s, %s)
    """, (origin, destination)).fetchall()
    return {row["fid"]: row["nodo_id"] for row in rows}


def route(conn: Connection, origin: int, destination: int):
    return conn.execute(ROUTE_SQL, (origin, destination)).fetchone()


def nearby(conn: Connection, origin: int):
    return conn.execute("""
        WITH salida AS (
            SELECT nodo_id FROM public.ubicaciones_red_uns WHERE ubicacion_id = %(origin)s
        ), costos AS (
            SELECT s.nodo_id AS start_vid, s.nodo_id AS end_vid, 0.0 AS agg_cost FROM salida s
            UNION ALL
            SELECT r.start_vid, r.end_vid, r.agg_cost FROM salida s
            CROSS JOIN LATERAL pgr_dijkstraCost(
                'SELECT id,source,target,cost,reverse_cost FROM public.red_aristas_uns',
                s.nodo_id, ARRAY(SELECT DISTINCT nodo_id FROM public.ubicaciones_red_uns), false
            ) r WHERE r.start_vid <> r.end_vid
        )
        SELECT u.fid, u.nombre, c.agg_cost AS distancia_m
        FROM costos c JOIN public.ubicaciones_red_uns r ON r.nodo_id = c.end_vid
        JOIN public.ubicaciones_uns u ON u.fid = r.ubicacion_id
        WHERE u.fid <> %(origin)s AND u.nombre IS NOT NULL
        ORDER BY c.agg_cost, u.fid LIMIT 3
    """, {"origin": origin}).fetchall()

def walking_route(conn: Connection, origen: int, destino: int):
    nodes = route_nodes(conn, origen, destino)
    for fid in (origen, destino):
        if fid not in nodes:
            raise SpatialNotFound(f"Ubicación FID {fid} inexistente")
        if nodes[fid] is None:
            raise SpatialNotFound(f"Ubicación FID {fid} sin asociación a la red")

    metadata = {"origen": origen, "destino": destino, "precision_llegada": "aproximada"}
    if nodes[origen] == nodes[destino]:
        state = "mismo_destino" if origen == destino else "nodo_compartido"
        return {**metadata, "estado": state, "distancia_m": 0, "tramos": 0, "tramos_detalle": [], "geometria": None}

    result = route(conn, origen, destino)
    if not result["tramos"] or result["distancia_m"] is None:
        raise SpatialNotFound("No existe una ruta entre las ubicaciones")
    return {**metadata, "estado": "ok", **result}
