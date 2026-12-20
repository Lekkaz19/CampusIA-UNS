"""Adapta los servicios y la transacción de lectura existente a las herramientas de Mimi."""
import json

from psycopg import Connection

from backend.modules.catalogo import catalogo
from backend.modules.navegacion import geografia, gps
from backend.modules.proximidad.service import NearbyNotices, nearby
from backend.modules.mimi.recuperacion import knowledge
from backend.modules.mimi.modelo_local import choose_public_fragment


class PostgresCampusTools:
    def __init__(self, conn: Connection):
        self.conn = conn

    def location(self, fid: int):
        return catalogo.location(self.conn, fid)

    def locations(self):
        return catalogo.locations(self.conn)

    def ranked_search(self, term: str, kind: str | None):
        return catalogo.ranked_search(self.conn, term, kind)

    def building(self, fid: int):
        return catalogo.building(self.conn, fid)

    def rooms(self, fid: int):
        return catalogo.rooms(self.conn, fid)

    def floors(self, fid: int):
        return catalogo.floors(self.conn, fid)

    def retrieve(self, term: str, *, ficha: str | None = None):
        return knowledge.retrieve(self.conn, term, ficha=ficha)

    def choose_public_fragment(self, terms, fragments):
        return choose_public_fragment(terms, fragments)

    def route_nodes(self, origin: int, destination: int):
        return geografia.route_nodes(self.conn, origin, destination)

    def route(self, origin: int, destination: int):
        return geografia.route(self.conn, origin, destination)

    def coordinate_route(self, request: gps.CoordinateRouteRequest):
        return gps.coordinate_route(self.conn, request)

    def nearby(self, request: NearbyNotices, *, notices: bool):
        return nearby(self.conn, request, notices=notices)

    def route_stops(self, geometry: dict, origin: int, destination: int):
        return self.conn.execute("""
            WITH trayecto AS (SELECT ST_Transform(ST_SetSRID(ST_GeomFromGeoJSON(%s),4326),32717) AS geom)
            SELECT u.fid,u.nombre
            FROM public.ubicaciones_uns u JOIN public.ubicaciones_red_uns r ON r.ubicacion_id=u.fid
            CROSS JOIN trayecto t
            WHERE u.fid NOT IN (%s,%s) AND u.nombre IS NOT NULL AND ST_DWithin(u.geom,t.geom,25)
              AND ST_LineLocatePoint(t.geom,u.geom) BETWEEN .05 AND .95
            ORDER BY ST_LineLocatePoint(t.geom,u.geom),u.fid LIMIT 3
        """, (json.dumps(geometry), origin, destination)).fetchall()

    def current_notices(self):
        ready = self.conn.execute("SELECT to_regclass('campusia.avisos_vigentes') AS view").fetchone()["view"]
        return self.conn.execute("SELECT titulo FROM campusia.avisos_vigentes ORDER BY publicado DESC LIMIT 4").fetchall() if ready else []
