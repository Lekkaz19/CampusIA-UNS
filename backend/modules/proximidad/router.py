"""Proximidad geográfica sobre las ubicaciones públicas del campus."""
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from psycopg import Connection

from backend.infrastructure.postgres import connection
from backend.modules.proximidad.service import NearbyNotices, NearbyRequest, nearby

router = APIRouter(prefix='/api/v1', tags=['Proximidad'])
DB = Annotated[Connection, Depends(connection)]


@router.post('/ubicaciones/cercanas')
def locations(data: NearbyRequest, response: Response, conn: DB):
    response.headers['Cache-Control'] = 'no-store'
    if data.radio == 70:
        raise HTTPException(422, 'Usa 50, 100, 200 o 300 metros.')
    return nearby(conn, data)


@router.post('/avisos/cercanos')
def notices(data: NearbyNotices, request: Request, response: Response, conn: DB):
    response.headers['Cache-Control'] = 'no-store'
    return nearby(conn, data, notices=True,
                  include_tests=data.incluir_pruebas and request.app.state.environment == 'development')
