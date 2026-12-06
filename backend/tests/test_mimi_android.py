from concurrent.futures import ThreadPoolExecutor
from threading import Event

from fastapi.testclient import TestClient

from backend.core.config import Settings
from backend.modules.mimi.nlu import Interpretation
from scripts.validar_mimi_android import CASES, create_app

PHONE = '100.64.0.2'


def test_only_phone_and_numeric_case_can_invoke_provider():
    calls = []
    app = create_app(Settings.load().conninfo, calls.append, PHONE)
    with TestClient(app, client=('100.64.0.3', 4000)) as other:
        assert other.post('/caso', json={'caso': 2}, headers={'X-Forwarded-For': PHONE}).status_code == 403
    with TestClient(app, client=(PHONE, 4000)) as phone:
        for bad in ({'caso': 6}, {'caso': '2'}, {'caso': 2, 'gps': {}}, {'mensaje': 'consulta privada'}):
            assert phone.post('/caso', json=bad).status_code == 422
        assert phone.post('/caso/hibrido', json={'caso': 2}).json()['prueba']['modo'] == 'hibrido'
        assert calls == []
        response = phone.post('/caso', json={'caso': 2})
    assert response.status_code == 200
    assert response.json()['prueba']['modo'] == 'hibrido'
    assert calls == [CASES[1]]


def test_external_wait_keeps_health_available_and_uses_real_catalog():
    started, release = Event(), Event()

    def provider(message):
        assert message == CASES[1]
        started.set()
        assert release.wait(5)
        return Interpretation(intent='ubicacion', target='comedor')

    app = create_app(Settings.load().conninfo, provider, PHONE)
    with TestClient(app, client=(PHONE, 4000)) as phone, ThreadPoolExecutor() as tasks:
        pending = tasks.submit(phone.post, '/caso', json={'caso': 2})
        try:
            assert started.wait(5)
            assert phone.get('/health').status_code == 200
            assert not pending.done()
        finally:
            release.set()
        result = pending.result().json()
    assert result['prueba']['modo'] == 'A'
    assert result['contexto']['destino'] == 1
    assert result['fuentes'][0]['ficha'] == 'u-1'
