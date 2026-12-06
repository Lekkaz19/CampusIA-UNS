from typing import Annotated
from fastapi import APIRouter, Depends
from psycopg import Connection

from backend.infrastructure.postgres import connection
from backend.modules.navegacion import gps
from backend.modules.navegacion.gps import CoordinateRouteRequest, GPSRoute, GPSRouteUnavailable, Measurement, Validation

router = APIRouter(prefix='/api/v1', tags=['Geolocalización'])
DB = Annotated[Connection, Depends(connection)]

@router.post('/geolocalizacion/validar', summary='Validar una medición GPS de primer plano', response_model=Validation)
def validate(data: Measurement, conn: DB):
    return gps.validate_position(conn, data)


@router.post('/rutas/coordenadas', summary='Calcular una ruta desde un punto intermedio de la red', response_model=GPSRoute | GPSRouteUnavailable)
def coordinate_route(data: CoordinateRouteRequest, conn: DB):
    return gps.coordinate_route(conn, data)
