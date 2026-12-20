from datetime import datetime, timedelta, timezone
import os
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from psycopg import connect
from psycopg.rows import dict_row
from psycopg.conninfo import conninfo_to_dict

from backend.core.config import Settings
from backend.infrastructure.postgres import connection
from backend.main import app


@pytest.fixture(scope='module')
def api():
    with TestClient(app) as client:
        yield client


def test_radii_and_filters_over_real_geometries(api):
    base = '/api/v1/ubicaciones/cercanas'
    payload = {'referencia': 2}
    counts = []
    for radius in (50, 100, 200, 300):
        response = api.post(base, json={**payload, 'radio': radius})
        assert response.status_code == 200, response.text
        assert response.headers['Cache-Control'] == 'no-store'
        data = response.json()
        assert data['origen'] == 'referencia'
        rows = data['resultados']
        distances = [row['distancia_m'] for row in rows]
        assert distances == sorted(distances) and all(distance <= radius for distance in distances)
        assert all(row['fid'] != 2 for row in rows)
        counts.append(len(rows))
    assert counts == sorted(counts) and counts[0] < counts[-1]
    category = api.post(base, json={**payload, 'radio': 300, 'categoria': 7, 'limite': 2}).json()['resultados']
    assert len(category) == 2 and all(row['categoria_id'] == 7 for row in category)
    service = api.post(base, json={'referencia': 10, 'radio': 300, 'servicio': 'sanitarios'}).json()['resultados']
    assert [row['fid'] for row in service] == [15, 16]


def test_invalid_and_expired_positions(api):
    base = '/api/v1/ubicaciones/cercanas'
    position = api.get('/api/v1/ubicaciones/2').json()['geometria']['coordinates']
    now = datetime.now(timezone.utc)
    gps = {'longitud': position[0], 'latitud': position[1], 'precision_m': 4, 'medido': now.isoformat()}
    assert api.post(base, json={'gps': gps}).json()['estado'] == 'ok'
    assert api.post(base, json={'gps': {**gps, 'precision_m': 40}}).json()['estado'] == 'imprecisa'
    assert api.post(base, json={'gps': {**gps, 'medido': (now - timedelta(minutes=2)).isoformat()}}).json()['estado'] == 'desactualizada'
    assert api.post(base, json={'gps': {**gps, 'longitud': 0, 'latitud': 0}}).json()['estado'] == 'fuera'
    assert api.post(base, json={'referencia': 2**63-1}).status_code == 404
    for payload in ({}, {'referencia': 2, 'gps': gps}, {'referencia': 2, 'radio': 70},
                    {'referencia': 2, 'categoria': 9999}, {'referencia': 2, 'limite': 50},
                    {'gps': {**gps, 'latitud': 100}}, {'gps': {**gps, 'precision_m': 'NaN'}}):
        assert api.post(base, json=payload).status_code == 422


def test_visibility_priority_and_notice_revision():
    settings = Settings.load()
    admin_password = os.getenv('UNS_QA_PG_ADMIN')
    if settings.environment != 'development' or not admin_password:
        pytest.skip('Prueba transaccional para desarrollo.')
    address = conninfo_to_dict(settings.conninfo)
    assert address['host'] in ('127.0.0.1', 'localhost', '::1') and address['dbname'] == 'uns_campusia_dev'
    with connect(host=address['host'], port=address['port'], dbname=address['dbname'],
                 user='postgres', password=admin_password, row_factory=dict_row) as db:
        owner = uuid4()
        db.execute("INSERT INTO campusia.usuarios(id,nombre,correo,clave,rol) VALUES (%s,%s,%s,%s,'empleado')",
                   (owner, 'QA F', f'qa-{owner}@campusia.test', 'fixture-transaccional'))
        now = datetime.now(timezone.utc)
        options = {'vigente': (10, 'publicado', False, -3, 3), 'futuro': (10, 'publicado', False, 2, 3),
                   'vencido': (10, 'publicado', False, -5, -2), 'retirado': (10, 'retirado', False, -3, 3),
                   'general': (None, 'publicado', False, -3, 3), 'prueba': (10, 'publicado', True, -3, 3)}
        ids = {key: uuid4() for key in options}
        for key, (fid, status, test, starts, ends) in options.items():
            db.execute("""INSERT INTO campusia.avisos
                (id,titulo,descripcion,categoria,fid,autor,publicado,inicio,vence,estado,prueba,importancia)
                VALUES (%s,%s,'Prueba transaccional','mantenimiento',%s,%s,%s,%s,%s,%s,%s,2)""",
                (ids[key], f'QA {key}', fid, owner, now, now + timedelta(minutes=starts),
                 now + timedelta(hours=ends), status, test))
        app.dependency_overrides[connection] = lambda: db
        try:
            with TestClient(app) as client:
                url = '/api/v1/avisos/cercanos'
                kwargs = {'referencia': 10, 'radio': 50, 'importancia_alta': True}
                def own(**extra):
                    response = client.post(url, json={**kwargs, **extra})
                    assert response.status_code == 200, response.text
                    return {row['id']: row for row in response.json()['resultados'] if row['id'] in {str(x) for x in ids.values()}}
                active = own()
                active_id = str(ids['vigente'])
                test_id = str(ids['prueba'])
                assert set(active) == {active_id}
                assert not active[active_id]['prueba']
                assert own(incluir_pruebas=True)[test_id]['prueba']
                app.state.environment = 'production'
                assert set(own(incluir_pruebas=True)) == {active_id}
                db.execute("UPDATE campusia.avisos SET titulo='QA cambio' WHERE id=%s", (ids['vigente'],))
                assert own()[active_id]['revision'] != active[active_id]['revision']
                future_id = str(ids['futuro'])
                assert future_id not in own()
                db.execute("UPDATE campusia.avisos SET inicio=now() WHERE id=%s", (ids['futuro'],))
                assert future_id in own()
                assert future_id not in own(referencia=2)
                assert own()[future_id]['distancia_m'] == 0
        finally:
            app.dependency_overrides.pop(connection, None)
            db.rollback()
