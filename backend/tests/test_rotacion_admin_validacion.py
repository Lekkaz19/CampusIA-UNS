from contextlib import contextmanager
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from scripts.administracion import rotar_admin_validacion as rotation


@pytest.mark.parametrize('rows, allowed', [
    ([('target-id', 'administrador', True)], True),
    ([('target-id', 'administrador', False)], False),
    ([('target-id', 'empleado', True)], False),
    ([], False),
])
def test_rotation_only_updates_one_active_admin(monkeypatch, rows, allowed):
    conn = Mock()
    conn.pgconn.ssl_in_use = True
    conn.execute.side_effect = [
        SimpleNamespace(fetchone=lambda: ('postgres', True)), None, None,
        SimpleNamespace(fetchall=lambda: rows), None, None,
    ]
    result = []

    @contextmanager
    def database(**options):
        assert options['sslmode'] == 'verify-full'
        try:
            yield conn
        except RuntimeError:
            result.append('rollback')
            raise
        else:
            result.append('commit')

    monkeypatch.setattr(rotation.psycopg, 'connect', database)
    monkeypatch.setattr(rotation.Path, 'resolve', lambda self, **_: self)
    monkeypatch.setattr(rotation, 'password_hash', lambda _: 'hash-for-test')
    if allowed:
        rotation.rotate('sample-only', 'db-sample-only')
        assert result == ['commit']
        update, revoke = conn.execute.call_args_list[-2:]
        assert update.args[1] == ('hash-for-test', 'target-id')
        assert revoke.args == ('DELETE FROM campusia.sesiones WHERE usuario=%s', ('target-id',))
    else:
        with pytest.raises(RuntimeError):
            rotation.rotate('sample-only', 'db-sample-only')
        assert result == ['rollback']
        assert conn.execute.call_count == 4
    assert conn.execute.call_args_list[3].args[1] == ('admin@campusia.test',)
