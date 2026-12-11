"""Adaptadores HTTP de cuentas y compatibilidad con backend.auth."""
from fastapi import APIRouter, Request
from backend.core.config import registration_enabled

from . import service
from .contracts import Login, PasswordChange, Register
from .dependencies import DB, Session, client_address, session

# Exportaciones históricas para los scripts locales.
from backend.infrastructure.audit import audit
from .credentials import credentials_email, digest, password_hash, validate_password, verify
from .policies import Role, require
from .repository import ACCOUNT, account

router = APIRouter(prefix="/api/v1", tags=["Cuentas"])


@router.get("/auth/capacidades")
def account_capabilities(request: Request):
    return {"registro_publico": public_registration(request)}


def public_registration(request: Request):
    state = request.app.state
    return registration_enabled(state.environment, getattr(state, 'registration_setting', None))


@router.post("/auth/registro", status_code=201)
def register(data: Register, request: Request, conn: DB):
    return service.register(data, conn, address=client_address(request), enabled=public_registration(request))


@router.post("/auth/login")
def login(data: Login, request: Request, conn: DB):
    return service.login(data, conn, address=client_address(request))


@router.get("/auth/perfil")
def profile(current: Session, conn: DB):
    return service.profile(current, conn)


@router.post("/auth/renovar")
def refresh(current: Session, conn: DB):
    return service.refresh(current, conn)


@router.post("/auth/salir", status_code=204)
def logout(current: Session, conn: DB):
    return service.logout(current, conn)


@router.put("/auth/clave")
def change_password(data: PasswordChange, request: Request, current: Session, conn: DB):
    return service.change_password(data, current, conn, address=client_address(request))
