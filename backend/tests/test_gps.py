from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import json

import pytest
from fastapi.testclient import TestClient
from psycopg import OperationalError, connect
from psycopg.rows import dict_row

from backend.core.config import Settings
from backend.modules.navegacion.gps import ROUTE_FROM_SNAP_SQL
from backend.main import app


def sample(point, accuracy=3, seconds=0):
    lon, lat = point
    return {'latitud': lat, 'longitud': lon, 'precision_m': accuracy,
            'medido': (datetime.now(timezone.utc) - timedelta(seconds=seconds)).isoformat()}


@pytest.fixture(scope='module')
def client():
    with TestClient(app) as test:
        yield test


@pytest.fixture(scope='module')
def db():
    with connect(Settings.load().conninfo, row_factory=dict_row) as conn:
        yield conn


def post(client, path, body):
    response = client.post('/api/v1/' + path, json=body)
    assert response.status_code == 200, response.text
    assert response.headers['cache-control'] == 'no-store'
    return response.json()


def midpoint(db):
    return db.execute("""
        SELECT id,ST_AsGeoJSON(ST_Transform(ST_LineInterpolatePoint(geom,.5),4326))::json AS geometry
        FROM red_aristas_uns ORDER BY ST_Length(geom) DESC,id LIMIT 1
    """).fetchone()


def network_fingerprint(db):
    return db.execute("""
        SELECT (SELECT md5(string_agg(row_to_json(e)::text,',' ORDER BY id)) FROM red_aristas_uns e) AS edges,
               (SELECT md5(string_agg(row_to_json(n)::text,',' ORDER BY id)) FROM red_nodos_uns n) AS nodes
    """).fetchone()


def test_midpoint_partial_route_and_geometry(client, db):
    reference = midpoint(db)
    data = sample(reference['geometry']['coordinates'])
    found = post(client, 'geolocalizacion/validar', data)
    assert found['navegable'] and found['cobertura_referencial']
    snap = found['conexion']
    assert snap['arista'] == reference['id'] and snap['fraccion'] == pytest.approx(.5, abs=.00005)
    assert snap['aproximada'] and snap['separacion_m'] < .1
    route = post(client, 'rutas/coordenadas', {**data, 'destino': 10})
    assert route['estado'] == 'ok' and route['tramos'] > 0
    points = route['geometria']['coordinates']
    assert points[0] == pytest.approx(snap['punto']['coordinates'], abs=1e-8)
    assert points[-1] == pytest.approx(route['llegada']['coordinates'], abs=1e-8)
    length = db.execute("SELECT st_length(st_transform(st_geomfromgeojson(%s),32717)) AS metres",
                        (json.dumps(route['geometria']),)).fetchone()['metres']
    assert length == pytest.approx(route['distancia_red_m'], abs=.06)
    assert route['coste'] == pytest.approx(length, abs=.06)


def test_start_near_the_network_from_a_projected_origin(client, db):
    candidates = db.execute("""
        WITH points AS (
          SELECT ST_Translate(geom, dx, dy) AS p
          FROM red_nodos_uns
          CROSS JOIN unnest(ARRAY[-22,0,22]) AS dx
          CROSS JOIN unnest(ARRAY[-22,0,22]) AS dy
        )
        SELECT ST_AsGeoJSON(ST_Transform(p,4326))::json->'coordinates' AS coordinates
        FROM points WHERE ST_DWithin(p, (SELECT geom FROM red_aristas_uns
             ORDER BY geom <-> p LIMIT 1), 24)
          AND NOT ST_DWithin(p, (SELECT geom FROM red_aristas_uns
             ORDER BY geom <-> p LIMIT 1), 20)
        ORDER BY ST_X(p), ST_Y(p) LIMIT 40
    """).fetchall()
    for row in candidates:
        data = sample(row['coordinates'], accuracy=8)
        validation = post(client, 'geolocalizacion/validar', data)
        if validation['navegable']:
            route = post(client, 'rutas/coordenadas', {**data, 'destino': 10})
            assert route['estado'] == 'ok'
            assert 20 < route['distancia_conexion_m'] <= 25
            assert route['geometria']['coordinates'][0] == pytest.approx(
                route['validacion']['conexion']['punto']['coordinates'], abs=1e-8)
            break
    else:
        pytest.fail('El catálogo QA no proporcionó un punto cercano e inequívoco.')


def test_exact_destination_node_and_access(client, db):
    node = db.execute("""
        SELECT ST_AsGeoJSON(ST_Transform(n.geom,4326))::json AS p
        FROM ubicaciones_red_uns u JOIN red_nodos_uns n ON u.nodo_id=n.id WHERE u.ubicacion_id=2
    """).fetchone()['p']
    reading = sample(node['coordinates'], 2)
    valid = post(client, 'geolocalizacion/validar', reading)
    assert valid['cobertura'] == 'cerca_acceso'
    assert valid['conexion']['fraccion'] in (0, 1)
    route = post(client, 'rutas/coordenadas', {**reading, 'destino': 2})
    assert route['estado'] == 'mismo_nodo' and route['distancia_red_m'] == 0 and route['geometria'] is None


@pytest.mark.parametrize('field,value', [('latitud', 91), ('longitud', -181), ('precision_m', 0), ('precision_m', -2),
    ('latitud', 'NaN'), ('longitud', 'Infinity'), ('medido', '2026-12-04T12:00:00')])
def test_invalid_measurement(client, db, field, value):
    data = sample(midpoint(db)['geometry']['coordinates'])
    response = client.post('/api/v1/geolocalizacion/validar', json={**data, field: value})
    assert response.status_code == 422
    assert str(value) not in response.text or value in (0, -2)


def test_rejections_and_unsupported_destinations(client, db):
    point = midpoint(db)['geometry']['coordinates']
    assert post(client, 'geolocalizacion/validar', sample(point, 70))['estado'] == 'imprecisa'
    assert post(client, 'geolocalizacion/validar', sample(point, seconds=120))['estado'] == 'desactualizada'
    assert post(client, 'geolocalizacion/validar', sample(point, seconds=-120))['estado'] == 'fecha_futura'
    assert post(client, 'geolocalizacion/validar', sample([point[0] + .02, point[1] + .02]))['estado'] == 'fuera'
    assert post(client, 'rutas/coordenadas', {**sample(point, 60), 'destino': 10})['estado'] == 'origen_no_apto'
    assert client.post('/api/v1/rutas/coordenadas', json={**sample(point), 'destino': 999999}).status_code == 404
    unlinked = db.execute("""SELECT u.fid FROM ubicaciones_uns u LEFT JOIN ubicaciones_red_uns r ON r.ubicacion_id=u.fid
                             WHERE r.nodo_id IS NULL LIMIT 1""").fetchone()
    if unlinked:
        assert client.post('/api/v1/rutas/coordenadas', json={**sample(point), 'destino': unlinked['fid']}).status_code == 422


def test_concurrent_no_network_writes_and_manual_regression(client, db):
    before = network_fingerprint(db)
    data = sample(midpoint(db)['geometry']['coordinates'])
    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(lambda fid: post(client, 'rutas/coordenadas', {**data, 'destino': fid}), [2,10,2,10,2,10]))
    assert all(item['estado'] == 'ok' for item in results)
    assert results[0] == results[2] == results[4]
    assert results[1] == results[3] == results[5]
    assert network_fingerprint(db) == before
    manual = client.get('/api/v1/rutas?origen=2&destino=10').json()
    assert (manual['distancia_m'], manual['tramos']) == (325.31, 20)


def test_mimi_uses_gps_and_respects_explicit_origin(client, db):
    data = sample(midpoint(db)['geometry']['coordinates'])
    expected = post(client, 'rutas/coordenadas', {**data, 'destino': 10})
    reply = post(client, 'asistente', {'mensaje': '¿Cómo llego a EPISI?', 'gps': data})
    assert reply['distancia_m'] == expected['distancia_red_m']
    assert any(action['tipo'] == 'ruta' and action['origen_gps'] for action in reply['acciones'])
    manual = post(client, 'asistente', {'mensaje': 'Desde Puerta 1 cómo llego a EPISI', 'gps': data})
    assert manual['distancia_m'] == 325.31
    assert any(action['tipo'] == 'ruta' and action['origen'] == 2 for action in manual['acciones'])
    explicit = post(client, 'asistente', {'mensaje': '¿Cómo llego desde Puerta 1 hasta Sistemas?', 'gps': data})
    assert explicit['distancia_m'] == 325.31


def test_partial_cost_and_reverse_restriction_in_isolated_graph():
    settings = Settings.load()
    if not settings.writer_conninfo or settings.environment != 'development':
        pytest.skip('Red temporal disponible en desarrollo.')
    with connect(settings.conninfo, row_factory=dict_row) as reader:
        source = reader.execute("""
            SELECT id,ST_AsEWKT(geom) AS geom,source,target,cost FROM public.red_aristas_uns
            WHERE source<>target ORDER BY cost DESC,id LIMIT 1
        """).fetchone()
    with connect(settings.writer_conninfo, row_factory=dict_row) as conn:
        if conn.info.dbname != 'uns_campusia_dev':
            pytest.skip('Limitado a uns_campusia_dev.')
        with conn.transaction(force_rollback=True):
            conn.execute("""
                CREATE TEMP TABLE qa_gps_edges AS SELECT %s::bigint AS id,ST_GeomFromEWKT(%s) AS geom,
                    %s::bigint AS source,%s::bigint AS target,%s::float8 AS cost,-1::float8 AS reverse_cost
            """, (source['id'],source['geom'],source['source'],source['target'],source['cost']))
            conn.execute("""
                CREATE TEMP TABLE qa_gps_nodes AS
                SELECT source AS id,ST_StartPoint(geom) AS geom FROM qa_gps_edges
                UNION ALL SELECT target,ST_EndPoint(geom) FROM qa_gps_edges
            """)
            edge = conn.execute('SELECT id,source,target,cost FROM qa_gps_edges').fetchone()
            sql = ROUTE_FROM_SNAP_SQL.replace('public.red_aristas_uns','pg_temp.qa_gps_edges').replace(
                'public.red_nodos_uns','pg_temp.qa_gps_nodes')
            assert conn.execute(sql,(edge['id'],.5,edge['source'])).fetchone() is None
            forward = conn.execute(sql,(edge['id'],.5,edge['target'])).fetchone()
            assert forward['coste'] == pytest.approx(edge['cost']/2)
            assert forward['distancia_red_m'] == pytest.approx(edge['cost']/2)
            conn.execute('UPDATE qa_gps_edges SET geom=ST_Reverse(geom)')
            inverted = conn.execute(sql,(edge['id'],.5,edge['target'])).fetchone()
            assert forward == inverted


def test_postgres_failure_does_not_leak_contents(client, db, monkeypatch):
    from backend.modules.navegacion import gps
    def failed(*args):
        raise OperationalError('diagnostico interno de prueba')
    monkeypatch.setattr(gps, 'validate_position', failed)
    response = client.post('/api/v1/geolocalizacion/validar', json=sample(midpoint(db)['geometry']['coordinates']))
    assert response.status_code == 503
    assert 'diagnostico interno' not in response.text
