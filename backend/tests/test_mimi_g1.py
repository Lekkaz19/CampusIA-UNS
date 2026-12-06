import pytest
from fastapi.testclient import TestClient

from backend.main import app


@pytest.fixture(scope='module')
def api():
    with TestClient(app) as client:
        yield client


def ask(api, message):
    return api.post('/api/v1/asistente', json={'mensaje': message}).raise_for_status().json()


@pytest.mark.parametrize('message', ['Holas', 'Holi', 'Buenas', 'Qué tal'])
def test_social_openers_never_trigger_catalog(api, message):
    result = ask(api, message)
    assert result['intencion'] == 'saludo'
    assert not result['acciones'] and 'Campus' in result['texto']


@pytest.mark.parametrize('message', ['Donde esta sistemas', 'Onde esta sistemas'])
def test_systems_answer_includes_live_catalog_reference(api, message):
    result = ask(api, message)
    catalog = api.get('/api/v1/ubicaciones/10').raise_for_status().json()
    assert result['contexto']['destino'] == 10
    assert catalog['referencia'] in result['texto']
    assert result['fuentes'][0]['ficha'] == 'u-10'


def test_informal_time_matches_route_with_exact_direction(api):
    result = ask(api, 'Cuanto demoro de ir a sistemas a la primera puerta')
    assert result['intencion'] == 'tiempo'
    assert result['contexto']['origen'] == 10 and result['contexto']['destino'] == 2
    manual = api.get('/api/v1/rutas?origen=10&destino=2').raise_for_status().json()
    assert result['distancia_m'] == manual['distancia_m'] and 'min a pie' in result['texto']
