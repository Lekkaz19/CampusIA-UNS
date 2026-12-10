"""Prueba real por HTTP con posiciones sintéticas derivadas de PostGIS."""
from contextlib import contextmanager
from datetime import datetime, timezone
import math
from socket import socket
from statistics import median
from threading import Thread
from time import monotonic, perf_counter, sleep

import httpx
import uvicorn
from psycopg import connect
from psycopg.rows import dict_row

from backend.core.config import Settings
from backend.main import app

REFERENCE_NAMES = (
    'Puerta 1', 'Puerta 2', 'EPISI', 'Plaza Central', 'Biblioteca Central', 'Pool de Aulas', 'Comunicación Social',
)
COUNTS = """
SELECT json_build_array(
    (SELECT count(*) FROM ubicaciones_uns),(SELECT count(*) FROM caminos_uns),
    (SELECT count(*) FROM categorias_uns),(SELECT count(*) FROM edificios_uns),
    (SELECT count(*) FROM pisos_uns),(SELECT count(*) FROM ambientes_uns),
    (SELECT count(*) FROM red_aristas_uns),(SELECT count(*) FROM red_nodos_uns)) AS inventario,
    (SELECT md5(string_agg(row_to_json(e)::text,',' ORDER BY id)) FROM red_aristas_uns e) AS aristas,
    (SELECT md5(string_agg(row_to_json(n)::text,',' ORDER BY id)) FROM red_nodos_uns n) AS nodos,
    (SELECT count(DISTINCT component) FROM pgr_connectedComponents(
        'SELECT id, source, target, cost, reverse_cost FROM public.red_aristas_uns')) AS componentes
"""
MIDPOINT = """
SELECT ST_AsGeoJSON(ST_Transform(ST_LineInterpolatePoint(geom,.5),4326))::json->'coordinates' AS point
FROM red_aristas_uns ORDER BY ST_Length(geom) DESC,id LIMIT 1
"""
BETWEEN_PATHS = """
WITH pairs AS (
    SELECT ST_ShortestLine(a.geom,b.geom) AS gap FROM red_aristas_uns a
    JOIN red_aristas_uns b ON a.id<b.id AND ST_DWithin(a.geom,b.geom,14)
    WHERE ST_Distance(a.geom,b.geom)>6
)
SELECT ST_AsGeoJSON(ST_Transform(ST_LineInterpolatePoint(gap,.5),4326))::json->'coordinates' AS point
FROM pairs LIMIT 100
"""
OFF_NETWORK = """
WITH samples AS (
    SELECT ST_Translate(n.geom,dx,dy) AS p FROM red_nodos_uns n
    CROSS JOIN unnest(ARRAY[-40,-30,30,40]) AS dx CROSS JOIN unnest(ARRAY[-40,-30,30,40]) AS dy
), offsets AS (
    SELECT p,(SELECT min(ST_Distance(e.geom,p)) FROM red_aristas_uns e) AS d FROM samples
)
SELECT ST_AsGeoJSON(ST_Transform(p,4326))::json->'coordinates' AS point
FROM offsets WHERE d BETWEEN 30 AND 42 LIMIT 1
"""


@contextmanager
def server_http():
    with socket() as listener:
        listener.bind(('127.0.0.1', 0))
        port = listener.getsockname()[1]
        server = uvicorn.Server(uvicorn.Config(app, log_level='warning'))
        worker = Thread(target=server.run, kwargs={'sockets': [listener]}, daemon=True)
        worker.start()
        try:
            deadline = monotonic() + 15
            while worker.is_alive() and not server.started and monotonic() < deadline:
                sleep(.05)
            assert server.started, 'FastAPI no inició'
            with httpx.Client(base_url=f'http://127.0.0.1:{port}/api/v1', timeout=10) as client:
                yield client
        finally:
            server.should_exit = True
            worker.join(timeout=15)


def measurement(point, accuracy=3):
    return {'longitud': point[0], 'latitud': point[1], 'precision_m': accuracy,
            'medido': datetime.now(timezone.utc).isoformat()}


def main():
    settings = Settings.load()
    with connect(settings.conninfo, row_factory=dict_row) as conn, server_http() as client:
        before = conn.execute(COUNTS).fetchone()
        assert before['componentes'] == 1
        places = client.get('/ubicaciones').json()
        for label in REFERENCE_NAMES:
            location = next(item for item in places if label.casefold() in (item['nombre'] or '').casefold())
            initial = measurement(location['geometria']['coordinates'])
            response = client.post('/geolocalizacion/validar', json=initial)
            response.raise_for_status()
            print(label, response.json()['estado'], response.json()['cobertura'])

        midpoint = conn.execute(MIDPOINT).fetchone()['point']
        bad = conn.execute(OFF_NETWORK).fetchone()['point']
        invalid = client.post('/geolocalizacion/validar', json=measurement(bad)).json()
        assert invalid['estado'] == 'sin_conexion', invalid['estado']

        for point in conn.execute(BETWEEN_PATHS):
            ambiguous = client.post('/geolocalizacion/validar', json=measurement(point['point'], 8)).json()
            if ambiguous['estado'] == 'ambigua':
                break
        else:
            raise AssertionError('No se encontró un caso ambiguo en las geometrías de prueba.')
        print('Conexión ambigua y separación excesiva verificadas.')

        times = []
        for _ in range(24):
            tick = perf_counter()
            response = client.post('/rutas/coordenadas', json={**measurement(midpoint), 'destino': 10})
            response.raise_for_status()
            result = response.json()
            assert result['estado'] == 'ok' and result['geometria']['type'] == 'LineString'
            times.append((perf_counter() - tick) * 1000)
        reference = client.get('/rutas', params={'origen': 2, 'destino': 10}).json()
        assert reference['distancia_m'] == 325.31 and reference['tramos'] == 20
        assert conn.execute(COUNTS).fetchone() == before
        print('Integridad:', before)
        print('HTTP ruta GPS local:', len(times), 'consultas; mediana', round(median(times), 2),
              'ms; p95', round(sorted(times)[math.ceil(.95 * len(times)) - 1], 2), 'ms.')


if __name__ == '__main__':
    main()
