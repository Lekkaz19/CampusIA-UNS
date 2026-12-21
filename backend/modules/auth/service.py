"""Casos de uso de autenticación y sesiones."""
import re
import secrets
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from backend.core.application_errors import ApplicationError, Failure
from .contracts import Login, PasswordChange, Register
from .credentials import credentials_email, digest, password_hash, validate_password, verify
from .repository import account, active_session, find_credentials, lock_current_credentials, revoke_all


SESSION_TIME = timedelta(days=7)
SESSION_LIMIT = timedelta(days=30)


def throttle(conn, address, operation, email=None):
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
    # Los intentos deben persistir aunque la autenticación posterior falle.
    conn.commit()
    if max(attempts) > (12 if operation == "login" else 6):
        raise ApplicationError(Failure.RATE_LIMITED, "Demasiados intentos. Prueba en 15 minutos.", retry_after="900")


def issue(conn, user, limit=None):
    now = datetime.now(timezone.utc)
    token = secrets.token_urlsafe(32)
    limit = limit or now + SESSION_LIMIT
    expires = min(now + SESSION_TIME, limit)
    conn.execute('DELETE FROM campusia.sesiones WHERE usuario=%s AND vence<=now()', (user,))
    conn.execute("INSERT INTO campusia.sesiones(hash,usuario,vence,limite) VALUES (%s,%s,%s,%s)",
                 (digest(token), user, expires, limit))
    return {"token": token, "vence": expires, "perfil": account(conn, user)}


def resolve_session(conn, authorization: str | None):
    if not authorization or not re.fullmatch(r"Bearer [A-Za-z0-9_-]{43}", authorization):
        raise ApplicationError(Failure.UNAUTHENTICATED, "Inicia sesión para continuar.")
    key = digest(authorization[7:])
    record = active_session(conn, key)
    if not record:
        raise ApplicationError(Failure.UNAUTHENTICATED, "La sesión venció o ya no está activa.")
    return record


def register(data: Register, conn, *, address: str, enabled: bool):
    if not enabled:
        raise ApplicationError(Failure.FORBIDDEN, "El registro público estará disponible cuando se habilite la verificación de cuentas.")
    domain = data.correo.strip().partition("@")[2]
    if not re.fullmatch(r"uns\.edu\.pe", domain, re.IGNORECASE | re.ASCII):
        raise ApplicationError(Failure.INVALID, "Para registrarte, utiliza tu correo institucional @uns.edu.pe")
    email = credentials_email(data.correo)
    name = data.nombre.strip()
    if len(name) < 2:
        raise ApplicationError(Failure.INVALID, "Ingresa tu nombre.")
    validate_password(data.clave)
    throttle(conn, address, "registro")
    user = uuid4()
    row = conn.execute("""
        INSERT INTO campusia.usuarios(id,nombre,correo,clave,rol) VALUES (%s,%s,%s,%s,'miembro')
        ON CONFLICT(correo) DO NOTHING RETURNING id
    """, (user, name, email, password_hash(data.clave))).fetchone()
    if not row:
        raise ApplicationError(Failure.CONFLICT, "Ya existe una cuenta con ese correo.")
    return issue(conn, user)


def login(data: Login, conn, *, address: str):
    email = credentials_email(data.correo)
    throttle(conn, address, "login", email)
    user = find_credentials(conn, email)
    correct = verify(data.clave, user["clave"] if user else None)
    if not correct or user is None:
        raise ApplicationError(Failure.UNAUTHENTICATED, "Correo o contraseña incorrectos.")
    if not user["activo"]:
        raise ApplicationError(Failure.FORBIDDEN, "Tu cuenta está inactiva.")
    if not lock_current_credentials(conn, user["id"], user["clave"]):
        raise ApplicationError(Failure.UNAUTHENTICATED, "Correo o contraseña incorrectos.")
    return issue(conn, user["id"])


def profile(current, conn):
    return account(conn, current["id"])


def refresh(current, conn):
    previous = conn.execute("DELETE FROM campusia.sesiones WHERE hash=%s RETURNING hash", (current["hash"],)).fetchone()
    if not previous:
        raise ApplicationError(Failure.UNAUTHENTICATED, "La sesión ya no está activa.")
    return issue(conn, current["id"], current["limite"])


def logout(current, conn):
    conn.execute("DELETE FROM campusia.sesiones WHERE hash=%s", (current["hash"],))


def change_password(data: PasswordChange, current, conn, *, address: str):
    validate_password(data.nueva)
    throttle(conn, address, "clave", str(current["id"]))
    stored = conn.execute("SELECT clave FROM campusia.usuarios WHERE id=%s FOR UPDATE", (current["id"],)).fetchone()
    if not verify(data.actual, stored["clave"]):
        raise ApplicationError(Failure.INVALID, "La contraseña actual no coincide.")
    if data.actual == data.nueva:
        raise ApplicationError(Failure.INVALID, "La nueva contraseña debe ser diferente de la actual.")
    conn.execute("UPDATE campusia.usuarios SET clave=%s,actualizado=now() WHERE id=%s",
                 (password_hash(data.nueva), current["id"]))
    revoke_all(conn, current["id"])
    return issue(conn, current["id"])
