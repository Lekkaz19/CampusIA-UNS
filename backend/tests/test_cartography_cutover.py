from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.core.cartography import REVISION_HEADER, cartography_revision_header


def test_cartography_cutover_and_legacy_clients():
    app = FastAPI()
    app.middleware('http')(cartography_revision_header)

    @app.get('/api/v1/{path:path}')
    def request(path):
        return {'path': path}

    revision = 'a299dde54113'
    headers = {REVISION_HEADER: revision}
    with TestClient(app) as client:
        assert client.get('/api/v1/rutas').status_code == 200
        app.state.cartography_cutover = True
        assert client.get('/api/v1/rutas', headers=headers).status_code == 503
        assert client.get('/api/v1/auth/perfil').status_code == 200
        app.state.cartography_cutover = False
        app.state.cartography_revision = revision
        for path in ('mapa', 'rutas', 'rutas/coordenadas', 'geolocalizacion/validar',
                     'asistente', 'asistente/revision/confirmar', 'ubicaciones/cercanas', 'avisos/cercanos'):
            blocked = client.get('/api/v1/' + path)
            assert blocked.status_code == 409
            assert blocked.headers['Cache-Control'] == 'no-store'
            allowed = client.get('/api/v1/' + path, headers=headers)
            assert allowed.status_code == 200
            assert allowed.headers[REVISION_HEADER] == revision
            assert REVISION_HEADER in allowed.headers['Vary']
        assert client.get('/api/v1/rutas', headers={REVISION_HEADER: 'anterior'}).status_code == 409
        assert client.get('/api/v1/auth/perfil').status_code == 200
