from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from contextvars import ContextVar
import os
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

from fastapi import Response
from psycopg import connect, sql
from psycopg.conninfo import conninfo_to_dict
import pytest

from backend.core.config import Settings
from backend.modules.mimi.conversacion import Consulta
from backend.modules.mimi.hosted import HostedMimi, configure
from backend.modules.mimi.nlu import Interpretation
from backend.modules.mimi.quota import PostgresBudget
from psycopg.rows import dict_row


def test_quota_reserves_the_resolved_account():
    reservations = []
    account = 'a' * 64

    class Connection:
        def execute(self, statement, params=None):
            if 'SELECT count(*)' in statement:
                assert params == (account, account)
                return SimpleNamespace(fetchone=lambda: (0, 0, 0, 0, 0))
            if 'INSERT INTO campusia.mimi_intentos' in statement:
                reservations.append(params[1])

    @contextmanager
    def writer():
        yield Connection()

    budget = PostgresBudget(writer, account=lambda: account)
    assert budget.reserve()
    assert reservations == [account]
    budget.finish()


def test_only_known_synthetic_input_and_authorized_accounts_use_provider():
    calls = []
    authorization_checks = []
    hosted = HostedMimi.__new__(HostedMimi)
    hosted.account = ContextVar('account', default=None)
    hosted.audience = 'admins'

    def permit(_, auth):
        authorization_checks.append(auth)
        return 'a' * 64 if auth == 'approved' else None

    def provider(text):
        assert hosted.account.get() == 'a' * 64
        calls.append(text)
        return Interpretation(intent='ubicacion', target='el comedor de la UNS')

    hosted.authorized = permit
    hosted.provider = provider
    app = SimpleNamespace(state=SimpleNamespace(pool=SimpleNamespace(
        connection=lambda: connect(Settings.load().conninfo, row_factory=dict_row))))
    synthetic = '¿En qué zona queda el comedor de la UNS?'
    assert hosted.answer(app, Consulta(mensaje=synthetic), 'guest').contexto.destino is None
    assert hosted.answer(app, Consulta(mensaje=synthetic + ' usuario@example.test'), 'approved').contexto.destino is None
    assert hosted.answer(app, Consulta(mensaje='Nos estamos viendo.'), 'approved').intencion == 'despedida'
    response = Response()
    answer = hosted.answer(app, Consulta(mensaje=synthetic), 'approved', response)
    assert answer.contexto.destino == 1
    assert response.headers['X-CampusIA-Mimi'] == 'openrouter'
    followup = hosted.answer(app, Consulta(mensaje='¿Y cómo llego desde Puerta 1?', contexto=answer.contexto), 'approved')
    assert followup.contexto.destino == 1
    assert followup.contexto.origen == 2 and followup.distancia_m is not None
    assert calls == [synthetic]
    assert authorization_checks == ['guest', 'approved']
    assert hosted.account.get() is None


def test_natural_turns_require_registered_audience_and_preserve_private_data(monkeypatch):
    from unittest.mock import Mock
    from contextlib import nullcontext
    from backend.modules.mimi.contracts import Contexto, Respuesta

    hosted = HostedMimi.__new__(HostedMimi)
    hosted.audience = 'registered'
    hosted.authorized = lambda _, auth: 'quota-account' if auth == 'member' else None
    answer = Respuesta(texto='Respuesta local', contexto=Contexto())
    hosted.interpret = Mock(return_value=None)
    app = SimpleNamespace(state=SimpleNamespace(pool=SimpleNamespace(connection=nullcontext)))
    monkeypatch.setattr('backend.modules.mimi.hosted.hybrid_response', lambda *_: (answer, True))
    monkeypatch.setattr('backend.modules.mimi.hosted.locations', lambda _: [
        {'nombre': 'Centro Cultural UNS', 'aliases': ['Centro Cultural']},
    ])
    question = '¿Podrías orientarme para llegar al comedor desde EPISI?'
    for message, auth in ((question, None), (question + ' Ana Pérez', 'member'),
                          (question + ' ana@example.com', 'member'), (question + ' 987654321', 'member')):
        assert hosted.answer(app, Consulta(mensaje=message), auth) == answer
    hosted.interpret.assert_not_called()
    query = Consulta(mensaje=question)
    assert hosted.answer(app, query, 'member') == answer
    hosted.interpret.assert_called_once_with(app, query, question, 'quota-account', reviewed=True)
    hosted.interpret.reset_mock()
    query = Consulta(mensaje='¿Qué camino recomiendas entre el Centro Cultural y la biblioteca?')
    grounded = Respuesta(texto='Recorrido del catálogo', contexto=Contexto())
    hosted.interpret.return_value = grounded
    response = Response()
    assert hosted.answer(app, query, 'member', response) == grounded
    assert response.headers['X-CampusIA-Mimi'] == 'openrouter'
    hosted.interpret.assert_called_once_with(app, query, query.mensaje, 'quota-account', reviewed=True)


def test_allowlisted_identity_also_requires_active_admin_session(monkeypatch):
    uid = uuid4()
    hosted = HostedMimi.__new__(HostedMimi)
    hosted.admins = {uid}
    hosted.audience = 'admins'
    app = SimpleNamespace(state=SimpleNamespace(writer=True))

    @contextmanager
    def writer(_):
        yield None

    hosted.writer = writer
    current = {'id': uid, 'rol': 'empleado'}
    monkeypatch.setattr('backend.modules.mimi.hosted.session', lambda *_: current)
    assert hosted.authorized(app, None) is None
    assert hosted.authorized(app, 'session') is None
    current['rol'] = 'administrador'
    assert hosted.authorized(app, 'session')
    current['id'] = uuid4()
    assert hosted.authorized(app, 'session') is None
    hosted.audience = 'registered'
    for role in ('miembro', 'empleado', 'administrador'):
        current['rol'] = role
        assert hosted.authorized(app, 'session')
        assert hosted.authorized(app, 'session', private_review=True) is None
    assert hosted.authorized(app, None) is None


def test_invalid_hosted_setup_keeps_hybrid():
    app = SimpleNamespace(state=SimpleNamespace(mimi=None))
    configure(app, {'UNS_MIMI_OPENROUTER': '1', 'UNS_MIMI_ADMIN_IDS': 'invalid'})
    assert app.state.mimi is None


def test_postgres_migration_persists_budget_and_limits_concurrency():
    password = os.getenv('UNS_QA_PG_ADMIN')
    if not password:
        pytest.skip('Se requiere PostgreSQL de QA local para esta prueba aislada.')
    settings = Settings.load()
    address = conninfo_to_dict(settings.conninfo)
    assert settings.environment == 'development'
    assert address['host'] in ('127.0.0.1', 'localhost', '::1') and address['dbname'] == 'uns_campusia_dev'
    options = {'host': address['host'], 'port': address['port'], 'user': 'postgres', 'password': password}
    name = 'campusia_quota_qa_' + uuid4().hex[:8]
    migration = Path(__file__).parents[1] / 'migrations/009_mimi_quota.sql'
    with connect(**options, dbname='postgres', autocommit=True) as admin:
        admin.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(name)))
        try:
            with connect(**options, dbname=name) as conn:
                conn.execute('CREATE SCHEMA campusia')
                conn.execute(migration.read_text(encoding='utf8'))
                conn.execute(migration.read_text(encoding='utf8'))
                assert conn.execute("""
                    SELECT has_table_privilege('uns_campusia_api', 'campusia.mimi_intentos', 'SELECT'),
                           has_table_privilege('uns_campusia_writer', 'campusia.mimi_intentos', 'INSERT'),
                           has_table_privilege('uns_campusia_writer', 'campusia.mimi_intentos', 'DELETE')
                    """).fetchone() == (False, True, False)

            @contextmanager
            def writer():
                with connect(**options, dbname=name) as conn:
                    conn.execute('SET LOCAL ROLE uns_campusia_writer')
                    yield conn

            with connect(**options, dbname=name) as conn:
                conn.execute('GRANT USAGE ON SCHEMA campusia TO uns_campusia_writer')
            budgets = [PostgresBudget(writer, daily=2) for _ in range(5)]
            first = budgets[0]
            assert first.reserve()
            with ThreadPoolExecutor(max_workers=4) as workers:
                assert not any(workers.map(lambda budget: budget.reserve(), budgets[1:]))
            first.finish()
            second = PostgresBudget(writer, daily=2)
            assert second.reserve()
            second.finish()
            assert not PostgresBudget(writer, daily=2).reserve()
        finally:
            admin.execute(sql.SQL('DROP DATABASE {}').format(sql.Identifier(name)))
