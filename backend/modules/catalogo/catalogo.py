from psycopg import Connection

from backend.modules.catalogo.busqueda import SearchIndex

LOCATIONS_SQL = """
    SELECT u.fid, u.nombre, u.descripcion, u.referencia, u.categoria_id,
           COALESCE(c.nombre, u.categoria) AS categoria,
           ARRAY(SELECT a.alias FROM public.alias_lugares a
                 WHERE a.ubicacion_id = u.fid ORDER BY a.alias) AS aliases,
           ARRAY(SELECT eu.edificio_id FROM public.edificios_ubicaciones_uns eu
                 WHERE eu.ubicacion_id = u.fid ORDER BY eu.edificio_id) AS edificios_ids,
           ST_AsGeoJSON(ST_Transform(u.geom, 4326))::json AS geometria,
           'aproximada' AS precision_llegada,
           r.nodo_id IS NOT NULL AS ruta_disponible
    FROM public.ubicaciones_uns u
    LEFT JOIN public.categorias_uns c ON c.id = u.categoria_id
    LEFT JOIN public.ubicaciones_red_uns r ON r.ubicacion_id = u.fid
"""

BUILDINGS_SQL = """
    SELECT e.id, e.nombre, ARRAY(
        SELECT eu.ubicacion_id
        FROM public.edificios_ubicaciones_uns eu
        WHERE eu.edificio_id = e.id ORDER BY eu.ubicacion_id
    ) AS ubicaciones_fid
    FROM public.edificios_uns e
"""

ROOMS_SQL = """
    SELECT a.id, a.nombre, a.tipo, a.estado, a.capacidad, p.numero AS piso,
           a.piso_simulado
    FROM public.ambientes_uns a
    JOIN public.pisos_uns p ON p.id = a.piso_id
"""

SEARCH_SQL = """
    WITH candidatos AS (
        SELECT 'ubicacion' AS tipo, u.fid AS id, u.nombre,
               ARRAY[u.fid] AS ubicaciones_fid, NULL::bigint AS edificio_id, NULL::text AS edificio_nombre,
               NULL::integer AS piso, NULL::boolean AS piso_simulado,
               NULL::text AS estado, u.categoria::text AS categoria, NULL::text AS clase,
               ARRAY[u.nombre::text] || ARRAY(
                   SELECT al.alias::text FROM public.alias_lugares al WHERE al.ubicacion_id = u.fid
               ) AS terminos
        FROM public.ubicaciones_uns u
        UNION ALL
        SELECT 'edificio', e.id, e.nombre, e.ubicaciones_fid, e.id, e.nombre,
               NULL, NULL, NULL, NULL, NULL, ARRAY[e.nombre::text]
        FROM (""" + BUILDINGS_SQL + """) e
        UNION ALL
        SELECT 'ambiente', a.id, a.nombre, e.ubicaciones_fid, e.id, e.nombre,
               p.numero, a.piso_simulado, a.estado, NULL, a.tipo, ARRAY[a.nombre::text]
        FROM public.ambientes_uns a
        JOIN public.pisos_uns p ON p.id = a.piso_id
        JOIN (""" + BUILDINGS_SQL + """) e ON e.id = p.edificio_id
    )
    SELECT * FROM candidatos
"""

search_index = SearchIndex(SEARCH_SQL)


def locations(conn: Connection):
    return conn.execute(LOCATIONS_SQL + " ORDER BY u.fid").fetchall()


def location(conn: Connection, fid: int):
    return conn.execute(LOCATIONS_SQL + " WHERE u.fid = %s", (fid,)).fetchone()


def categories(conn: Connection):
    return conn.execute("SELECT id, nombre FROM public.categorias_uns ORDER BY id").fetchall()


def buildings(conn: Connection):
    return conn.execute(BUILDINGS_SQL + " ORDER BY e.id").fetchall()


def building(conn: Connection, building_id: int):
    return conn.execute(BUILDINGS_SQL + " WHERE e.id = %s", (building_id,)).fetchone()


def floors(conn: Connection, building_id: int) -> list[int]:
    rows = conn.execute(
        "SELECT numero FROM public.pisos_uns WHERE edificio_id=%s ORDER BY numero",
        (building_id,),
    ).fetchall()
    return [row["numero"] for row in rows]


def rooms(conn: Connection, building_id: int):
    return conn.execute(
        ROOMS_SQL + " WHERE p.edificio_id = %s ORDER BY p.numero, a.nombre, a.id",
        (building_id,),
    ).fetchall()


def search(conn: Connection, query: str, limit: int, kind: str | None = None, group: str | None = None):
    return search_index.search(conn, query, limit, kind, group)


def ranked_search(conn: Connection, query: str, kind: str | None = None):
    return search_index.ranked(conn, query, kind)
