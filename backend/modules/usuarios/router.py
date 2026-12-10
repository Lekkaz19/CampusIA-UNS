"""Adaptadores HTTP de actividad privada y administración."""
from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Path, Query
from psycopg import Connection

from backend.infrastructure.postgres import connection
from backend.modules.auth.dependencies import DB, Session
from backend.modules.auth.policies import Role
from . import activity, administration
from .contracts import (
    AccountChange, CatalogChange, GPSHistoryRecord, HistoryRecord, NavigationEnd, NavigationStart, Preferences,
)

router = APIRouter(prefix="/api/v1", tags=["Cuentas"])


@router.get("/auth/preferencias")
def preferences(current: Session, conn: DB):
    return activity.preferences(current, conn)


@router.put("/auth/preferencias")
def update_preferences(data: Preferences, current: Session, conn: DB):
    return activity.update_preferences(data, current, conn)


@router.get("/auth/favoritos")
def favorites(current: Session, conn: DB):
    return activity.favorites(current, conn)


@router.put("/auth/favoritos/{ficha}", status_code=204)
def add_favorite(ficha: str, current: Session, conn: DB):
    return activity.add_favorite(ficha, current, conn)


@router.delete("/auth/favoritos/{ficha}", status_code=204)
def delete_favorite(ficha: str, current: Session, conn: DB):
    return activity.delete_favorite(ficha, current, conn)


@router.get("/auth/recorridos")
def history(current: Session, conn: DB):
    return activity.history(current, conn)


@router.put("/auth/recorridos", status_code=204)
def add_history(data: HistoryRecord, current: Session, conn: DB, geo: Annotated[Connection, Depends(connection)]):
    return activity.add_history(data, current, conn, geo)


@router.delete('/auth/recorridos/{origen}/{destino}', status_code=204)
def delete_history(origen: Annotated[int, Path(gt=0, le=2**63-1)], destino: Annotated[int, Path(gt=0, le=2**63-1)], current: Session, conn: DB):
    return activity.delete_history(origen, destino, current, conn)


@router.get('/auth/navegaciones')
def navigation_history(current: Session, conn: DB):
    return activity.navigation_history(current, conn)


@router.put('/auth/navegaciones/{session_id}', status_code=204)
def start_navigation(session_id: UUID, data: NavigationStart, current: Session, conn: DB):
    return activity.start_navigation(session_id, data, current, conn)


@router.put('/auth/navegaciones/{session_id}/fin', status_code=204)
def end_navigation(session_id: UUID, data: NavigationEnd, current: Session, conn: DB):
    return activity.end_navigation(session_id, data, current, conn)


@router.put('/auth/recorridos-gps', status_code=204)
def add_gps_history(data: GPSHistoryRecord, current: Session, conn: DB):
    return activity.add_gps_history(data, current, conn)


@router.delete('/auth/recorridos-gps/{destino}', status_code=204)
def delete_gps_history(destino: Annotated[int, Path(gt=0, le=2**63-1)], current: Session, conn: DB):
    return activity.delete_gps_history(destino, current, conn)


@router.get('/auth/recientes')
def recent_entries(current: Session, conn: DB):
    return activity.recent_entries(current, conn)


@router.put('/auth/recientes/{ficha}', status_code=204)
def add_recent(ficha: str, current: Session, conn: DB):
    return activity.add_recent(ficha, current, conn)


@router.delete('/auth/recientes/{ficha}', status_code=204)
def delete_recent(ficha: str, current: Session, conn: DB):
    return activity.delete_recent(ficha, current, conn)


@router.delete('/auth/recientes', status_code=204)
def clear_recent(current: Session, conn: DB):
    return activity.clear_recent(current, conn)


@router.get("/admin/usuarios")
def users(current: Session, conn: DB):
    return administration.users(current, conn)


@router.get("/admin/resumen")
def admin_summary(current: Session, conn: DB):
    return administration.admin_summary(current, conn)


@router.get("/admin/usuarios/pagina")
def users_page(current: Session, conn: DB, q: str = Query("", max_length=120),
               rol: Role | None = None, estado: Literal["todos", "activo", "inactivo"] = "todos",
               pruebas: bool = False, orden: Literal["reciente", "nombre"] = "reciente",
               limite: int = Query(12, ge=1, le=50), offset: int = Query(0, ge=0)):
    return administration.users_page(current, conn, q, rol, estado, pruebas, orden, limite, offset)


@router.put("/admin/usuarios/{user}")
def change_account(user: UUID, data: AccountChange, current: Session, conn: DB):
    return administration.change_account(user, data, current, conn)


@router.get("/admin/auditoria")
def audit_trail(current: Session, conn: DB, tipo: str = "", usuario: str = "",
                desde: date | None = None, hasta: date | None = None,
                limite: Annotated[int, Query(ge=1, le=100)] = 40,
                offset: Annotated[int, Query(ge=0)] = 0):
    return administration.audit_trail(current, conn, tipo, usuario, desde, hasta, limite, offset)


@router.patch("/admin/ubicaciones/{fid}")
def update_location(fid: int, data: CatalogChange, current: Session, conn: DB):
    return administration.update_location(fid, data, current, conn)
