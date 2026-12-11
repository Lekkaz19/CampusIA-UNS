from collections.abc import Iterator
from contextlib import asynccontextmanager
from functools import partial

from fastapi import FastAPI, HTTPException, Request
from psycopg import Connection
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from backend.core.config import Settings, configuration


def hosted_session(conn, *, read_only):
    conn.execute("SET search_path TO pg_catalog, public, extensions")
    conn.execute("SET statement_timeout TO '8s'")
    conn.execute("SET lock_timeout TO '4s'")
    if read_only:
        conn.execute("SET default_transaction_read_only TO on")
    conn.commit()


@asynccontextmanager
async def database_lifespan(app: FastAPI):
    settings = Settings.load()
    hosted = settings.environment != 'development'
    options = {"row_factory": dict_row}
    if hosted:
        options["prepare_threshold"] = None
    pool = ConnectionPool(
        settings.conninfo,
        min_size=1,
        max_size=settings.pool_size,
        timeout=5,
        kwargs=options,
        configure=partial(hosted_session, read_only=True) if hosted else None,
        open=False,
    )
    write_pool = ConnectionPool(settings.writer_conninfo, min_size=0, max_size=settings.pool_size, timeout=5,
                               kwargs=options, configure=partial(hosted_session, read_only=False) if hosted else None,
                               open=False) if settings.writer_conninfo else None
    try:
        if write_pool:
            write_pool.open()
        app.state.writer = write_pool
        app.state.environment = settings.environment
        app.state.registration_setting = configuration().get('UNS_PUBLIC_REGISTRATION')
        pool.open(wait=settings.environment == 'development', timeout=10)
        app.state.pool = pool
        yield
    finally:
        try:
            if write_pool:
                write_pool.close()
        finally:
            pool.close()


def connection(request: Request) -> Iterator[Connection]:
    with request.app.state.pool.connection() as conn:
        yield conn


def writer(request: Request) -> Iterator[Connection]:
    if request.app.state.writer is None:
        raise HTTPException(503, 'Las cuentas todavía no están configuradas en este servidor.')
    with request.app.state.writer.connection() as conn:
        yield conn
