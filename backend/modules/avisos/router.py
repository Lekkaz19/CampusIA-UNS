"""Adaptadores HTTP de avisos públicos y gestión."""
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Query, Request, Response

from backend.modules.auth.dependencies import DB, Session
from . import service
from .contracts import Notice, StatusChange

router = APIRouter(prefix="/api/v1", tags=["Avisos"])


def public_policy(request, response):
    response.headers['Cache-Control'] = 'no-store'
    return request.app.state.environment == 'development'


@router.get("/avisos")
def public_notices(request: Request, response: Response, conn: DB,
                   categoria: Literal["evento","mantenimiento","comunicado","importante"] | None = None,
                   fid: int | None = Query(None, gt=0, le=2**63 - 1)):
    return service.public_notices(conn, categoria, fid, include_tests=public_policy(request, response))


@router.get('/avisos/mapa')
def map_notices(request: Request, response: Response, conn: DB):
    return service.map_notices(conn, include_tests=public_policy(request, response))


@router.get('/avisos/{notice}')
def public_detail(notice: UUID, request: Request, response: Response, conn: DB):
    return service.public_detail(notice, conn, include_tests=public_policy(request, response))


@router.get("/gestion/avisos")
def manage_notices(current: Session, conn: DB, q: str = Query("", max_length=120),
                   categoria: Literal["evento","mantenimiento","comunicado","importante"] | None = None,
                   estado: Literal["publicado","borrador","programado","vencido","retirado"] | None = None,
                   limite: int = Query(24, ge=1, le=100), offset: int = Query(0, ge=0),
                   pruebas: bool = True):
    return service.manage_notices(current, conn, q, categoria, estado, limite, offset, pruebas)


@router.get('/gestion/avisos/{notice}')
def manage_detail(notice: UUID, current: Session, conn: DB):
    return service.manage_detail(notice, current, conn)


@router.post("/gestion/avisos", status_code=201)
def create(data: Notice, request: Request, current: Session, conn: DB):
    return service.create(data, current, conn, sample=request.app.state.environment == "development")


@router.put("/gestion/avisos/{notice}")
def edit(notice: UUID, data: Notice, current: Session, conn: DB):
    return service.edit(notice, data, current, conn)


@router.put("/gestion/avisos/{notice}/estado")
def status(notice: UUID, data: StatusChange, current: Session, conn: DB):
    return service.status(notice, data, current, conn)
