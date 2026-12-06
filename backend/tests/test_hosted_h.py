"""Controles del despliegue sin conexiones externas."""
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient
from psycopg.conninfo import conninfo_to_dict
import pytest

from backend.core.config import app_environment, remote_connection
from backend.core.protection import HostedProtection


def create_client():
    api = FastAPI()
    api.add_middleware(HostedProtection, hosted=True)

    @api.post('/api/v1/asistente')
    def assistant(body: dict):
        return {'recibido': bool(body)}

    @api.get('/api/v1/health')
    def health():
        return {'estado': 'ok'}

    return TestClient(api)


def test_hosted_body_and_private_headers():
    with create_client() as client:
        url = '/api/v1/asistente'
        accepted = client.post(url, json={'mensaje': 'Hola'})
        assert accepted.json() == {'recibido': True}
        assert accepted.headers['cache-control'] == 'no-store'
        assert accepted.headers['strict-transport-security']
        assert accepted.headers['x-request-id']
        assert client.post(url, json={'mensaje': 'x' * 17000}).status_code == 413
        assert client.post(url, content=b'secret').status_code == 415


def test_hosted_mimi_rate_limit_is_independent_of_readiness():
    with create_client() as client:
        for _ in range(24):
            assert client.post('/api/v1/asistente', json={'mensaje': 'Hola'}).status_code == 200
        rejected = client.post('/api/v1/asistente', json={'mensaje': 'Hola'},
                               headers={'X-Forwarded-For': '192.0.2.1'})
        assert rejected.status_code == 429
        assert rejected.headers['retry-after'] == '60'
        assert client.get('/api/v1/health').status_code == 200


def test_hosted_connections_enforce_tls_and_least_privilege(tmp_path: Path):
    assert app_environment({'RENDER': 'true'}) == 'production'
    with pytest.raises(RuntimeError):
        app_environment({'RENDER': 'true', 'UNS_ENV': 'development'})
    ca = tmp_path / 'ca.crt'
    ca.touch()
    env = {'UNS_DB_HOST': 'pooler.example.invalid', 'UNS_DB_NAME': 'postgres',
           'UNS_DB_USER': 'uns_campusia_api.test', 'UNS_DB_PASSWORD': 'long-safe-testing-value-1234',
           'UNS_DB_SSLROOTCERT': str(ca)}
    assert conninfo_to_dict(remote_connection(env, 'UNS_DB_'))['sslmode'] == 'verify-full'
    for override in ({'UNS_DB_USER': 'postgres.test'}, {'UNS_DB_PASSWORD': '1234'},
                     {'UNS_DB_HOST': '127.0.0.1'}, {'UNS_DB_NAME': 'uns_campusia_dev'},
                     {'UNS_DB_SSLROOTCERT': ''}):
        with pytest.raises(RuntimeError):
            remote_connection({**env, **override}, 'UNS_DB_')
