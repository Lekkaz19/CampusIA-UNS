from typing import Annotated

from fastapi import Depends, Header, Request
from psycopg import Connection

from backend.infrastructure.postgres import writer
from .service import resolve_session

DB = Annotated[Connection, Depends(writer)]


def session(conn: DB, authorization: Annotated[str | None, Header()] = None):
    return resolve_session(conn, authorization)


Session = Annotated[dict, Depends(session)]


def client_address(request: Request) -> str:
    return request.client.host if request.client else "local"
