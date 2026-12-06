"""Cuota compartida entre Render y los evaluadores autorizados."""
from contextlib import contextmanager
import os
from pathlib import Path
from threading import local
from uuid import uuid4

from dotenv import dotenv_values
from psycopg import Error, connect
from psycopg_pool import PoolTimeout

from backend.core.config import remote_connection


class QuotaUnavailable(RuntimeError):
    pass


@contextmanager
def quota_connection(conninfo):
    with connect(conninfo, prepare_threshold=None) as conn:
        yield conn


class PostgresBudget:
    def __init__(self, connection, *, account=None, daily=36, concurrent=1):
        if not 1 <= daily <= 36 or not 1 <= concurrent <= 2:
            raise ValueError('Límites de Mimi fuera de rango.')
        self.connection, self.account, self.daily, self.concurrent = connection, account, daily, concurrent
        self.lease = local()

    def reserve(self):
        key = uuid4()
        account = self.account() if callable(self.account) else self.account
        try:
            with self.connection() as conn:
                conn.execute("SET LOCAL statement_timeout TO '1500ms'")
                conn.execute('SELECT pg_advisory_xact_lock(119677154, 51)')
                row = conn.execute("""
                    SELECT count(*) AS total,
                           count(*) FILTER (WHERE instante > now() - interval '1 minute') AS minuto,
                           count(*) FILTER (WHERE cuenta = %s) AS cuenta_dia,
                           count(*) FILTER (WHERE cuenta = %s AND instante > now() - interval '1 minute') AS cuenta_min,
                           count(*) FILTER (WHERE vence_reserva > now()) AS activas
                    FROM campusia.mimi_intentos WHERE instante > now() - interval '24 hours'
                    """, (account, account)).fetchone()
                total, minute, personal, bursts, active = row.values() if isinstance(row, dict) else row
                if total >= self.daily or minute >= 12 or personal >= 8 or bursts >= 2 or active >= self.concurrent:
                    return False
                conn.execute("""
                    INSERT INTO campusia.mimi_intentos (id, instante, cuenta, vence_reserva)
                    VALUES (%s, now(), %s, now() + interval '60 seconds')
                    """, (key, self.account))
        except (Error, PoolTimeout) as error:
            raise QuotaUnavailable('Cuota compartida no disponible.') from error
        self.lease.key = key
        return True

    def finish(self):
        key = getattr(self.lease, 'key', None)
        if key is None:
            return
        self.lease.key = None
        try:
            with self.connection() as conn:
                conn.execute("SET LOCAL statement_timeout TO '1500ms'")
                conn.execute('UPDATE campusia.mimi_intentos SET vence_reserva = NULL WHERE id = %s', (key,))
        except (Error, PoolTimeout):
            # La reserva deja de ocupar el cupo en cuanto vence la concesión.
            pass


def evaluation_budget(local_budget):
    path = os.getenv('UNS_MIMI_SHARED_QUOTA_FILE')
    if not path:
        if Path('dist/fase-h/openrouter-shared-required').exists():
            raise QuotaUnavailable('Configura UNS_MIMI_SHARED_QUOTA_FILE para usar la cuota única.')
        return local_budget
    settings = dotenv_values(path)
    if password := os.getenv('UNS_MIMI_SHARED_QUOTA_PASSWORD'):
        settings['UNS_WRITE_PASSWORD'] = password
    conninfo = remote_connection(settings, 'UNS_WRITE_')
    return PostgresBudget(lambda: quota_connection(conninfo))
