"""Autenticación y sesiones opacas de CampusIA."""
import hashlib
import hmac
import re
import secrets
from threading import BoundedSemaphore
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from psycopg import Connection
from pydantic import BaseModel, Field

from backend.infrastructure.postgres import writer

router = APIRouter(prefix="/api/v1", tags=["Cuentas"])
DB = Annotated[Connection, Depends(writer)]
Role = Literal["miembro", "empleado", "administrador"]
ACCOUNT = "id,nombre,correo,rol,activo,verificado,creado,actualizado,preferencias"
SESSION_TIME = timedelta(days=7)
SESSION_LIMIT = timedelta(days=30)
EMAIL = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
FAKE_SALT = bytes(16)
PASSWORD_SLOTS = BoundedSemaphore(1)


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def password_hash(password, salt=None):
    salt = secrets.token_bytes(16) if salt is None else salt
    if not PASSWORD_SLOTS.acquire(timeout=2):
        raise HTTPException(503, "Autenticación ocupada. Intenta nuevamente.", headers={"Retry-After": "2"})
    try:
        value = hashlib.scrypt(password.encode(), salt=salt, n=2**17, r=8, p=1, maxmem=192 * 1024 * 1024)
    finally:
        PASSWORD_SLOTS.release()
    return f"scrypt$131072$8$1${salt.hex()}${value.hex()}"


def verify(password, stored):
    salt = bytes.fromhex(stored.split("$")[4]) if stored else FAKE_SALT
    return hmac.compare_digest(password_hash(password, salt), stored or "")


def validate_password(password):
    if len(password) < 12 or password.isspace():
        raise HTTPException(422, "Usa una contraseña de al menos 12 caracteres.")


class Login(BaseModel):
    correo: str = Field(max_length=254)
    clave: str = Field(min_length=1, max_length=128)


class Register(Login):
    nombre: str = Field(min_length=2, max_length=100)


class PasswordChange(BaseModel):
    actual: str = Field(min_length=1, max_length=128)
    nueva: str = Field(min_length=12, max_length=128)


def credentials_email(value):
    email = value.strip().lower()
    if not EMAIL.fullmatch(email):
        raise HTTPException(422, "Ingresa un correo válido.")
    return email


def throttle(conn, request, operation, email=None):
    address = request.client.host if request.client else "local"
    keys = [digest(operation + ":ip:" + address)]
    if email:
        keys.append(digest(operation + ":correo:" + email))
    attempts = []
    for key in sorted(keys):
        row = conn.execute("""
            INSERT INTO campusia.intentos(clave,inicio,cantidad) VALUES (%s,now(),1)
            ON CONFLICT(clave) DO UPDATE SET
              cantidad=CASE WHEN campusia.intentos.inicio < now()-interval '15 minutes'
                           THEN 1 ELSE campusia.intentos.cantidad+1 END,
              inicio=CASE WHEN campusia.intentos.inicio < now()-interval '15 minutes'
                         THEN now() ELSE campusia.intentos.inicio END RETURNING cantidad
        """, (key,)).fetchone()
        attempts.append(row["cantidad"])
    conn.commit()
    if max(attempts) > (12 if operation == "login" else 6):
        raise HTTPException(429, "Demasiados intentos. Prueba en 15 minutos.", headers={"Retry-After": "900"})


def account(conn, user):
    return conn.execute("SELECT " + ACCOUNT + " FROM campusia.usuarios WHERE id=%s", (user,)).fetchone()


def issue(conn, user, limit=None):
    now = datetime.now(timezone.utc)
    token = secrets.token_urlsafe(32)
    limit = limit or now + SESSION_LIMIT
    expires = min(now + SESSION_TIME, limit)
    conn.execute('DELETE FROM campusia.sesiones WHERE usuario=%s AND vence<=now()', (user,))
    conn.execute("INSERT INTO campusia.sesiones(hash,usuario,vence,limite) VALUES (%s,%s,%s,%s)",
                 (digest(token), user, expires, limit))
    return {"token": token, "vence": expires, "perfil": account(conn, user)}


def session(conn: DB, authorization: Annotated[str | None, Header()] = None):
    if not authorization or not re.fullmatch(r"Bearer [A-Za-z0-9_-]{43}", authorization):
        raise HTTPException(401, "Inicia sesión para continuar.")
    key = digest(authorization[7:])
    record = conn.execute("""
        SELECT u.id,u.rol,s.limite,s.hash FROM campusia.sesiones s
        JOIN campusia.usuarios u ON u.id=s.usuario
        WHERE s.hash=%s AND s.vence>now() AND u.activo
    """, (key,)).fetchone()
    if not record:
        raise HTTPException(401, "La sesión venció o ya no está activa.")
    return record


Session = Annotated[dict, Depends(session)]


def require(session, *roles):
    if session["rol"] not in roles:
        raise HTTPException(403, "Tu cuenta no tiene permiso para esta acción.")


def audit(conn, author, operation, record):
    conn.execute("INSERT INTO campusia.auditoria(id,autor,operacion,objeto) VALUES (%s,%s,%s,%s)",
                 (uuid4(), author, operation, str(record)))


@router.get("/auth/capacidades")
def account_capabilities(request: Request):
    return {"registro_publico": request.app.state.environment == 'development'}


@router.post("/auth/registro", status_code=201)
def register(data: Register, request: Request, conn: DB):
    if request.app.state.environment != 'development':
        raise HTTPException(403, "El registro público estará disponible cuando se habilite la verificación de cuentas.")
    email = credentials_email(data.correo)
    name = data.nombre.strip()
    if len(name) < 2:
        raise HTTPException(422, "Ingresa tu nombre.")
    validate_password(data.clave)
    throttle(conn, request, "registro")
    user = uuid4()
    row = conn.execute("""
        INSERT INTO campusia.usuarios(id,nombre,correo,clave,rol) VALUES (%s,%s,%s,%s,'miembro')
        ON CONFLICT(correo) DO NOTHING RETURNING id
    """, (user, name, email, password_hash(data.clave))).fetchone()
    if not row:
        raise HTTPException(409, "Ya existe una cuenta con ese correo.")
    return issue(conn, user)


@router.post("/auth/login")
def login(data: Login, request: Request, conn: DB):
    email = credentials_email(data.correo)
    throttle(conn, request, "login", email)
    user = conn.execute("SELECT id,clave,activo FROM campusia.usuarios WHERE correo=%s", (email,)).fetchone()
    correct = verify(data.clave, user["clave"] if user else None)
    if not correct or not user["activo"]:
        raise HTTPException(401, "Correo o contraseña incorrectos.")
    return issue(conn, user["id"])


@router.get("/auth/perfil")
def profile(current: Session, conn: DB):
    return account(conn, current["id"])


@router.post("/auth/renovar")
def refresh(current: Session, conn: DB):
    previous = conn.execute("DELETE FROM campusia.sesiones WHERE hash=%s RETURNING hash", (current["hash"],)).fetchone()
    if not previous:
        raise HTTPException(401, "La sesión ya no está activa.")
    return issue(conn, current["id"], current["limite"])


@router.post("/auth/salir", status_code=204)
def logout(current: Session, conn: DB):
    conn.execute("DELETE FROM campusia.sesiones WHERE hash=%s", (current["hash"],))


@router.put("/auth/clave")
def change_password(data: PasswordChange, request: Request, current: Session, conn: DB):
    validate_password(data.nueva)
    throttle(conn, request, "clave", str(current["id"]))
    stored = conn.execute("SELECT clave FROM campusia.usuarios WHERE id=%s FOR UPDATE", (current["id"],)).fetchone()
    if not verify(data.actual, stored["clave"]):
        raise HTTPException(422, "La contraseña actual no coincide.")
    conn.execute("UPDATE campusia.usuarios SET clave=%s,actualizado=now() WHERE id=%s",
                 (password_hash(data.nueva), current["id"]))
    conn.execute("DELETE FROM campusia.sesiones WHERE usuario=%s", (current["id"],))
    return issue(conn, current["id"])
