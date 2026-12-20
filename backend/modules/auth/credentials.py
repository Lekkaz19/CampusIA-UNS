import hashlib
import hmac
import re
import secrets
from threading import BoundedSemaphore

from backend.core.application_errors import ApplicationError, Failure


EMAIL = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
FAKE_SALT = bytes(16)
PASSWORD_SLOTS = BoundedSemaphore(1)


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def password_hash(password, salt=None):
    salt = secrets.token_bytes(16) if salt is None else salt
    if not PASSWORD_SLOTS.acquire(timeout=2):
        raise ApplicationError(Failure.BUSY, "Autenticación ocupada. Intenta nuevamente.", retry_after="2")
    try:
        value = hashlib.scrypt(password.encode(), salt=salt, n=2**17, r=8, p=1, maxmem=192 * 1024 * 1024)
    finally:
        PASSWORD_SLOTS.release()
    return f"scrypt$131072$8$1${salt.hex()}${value.hex()}"


def verify(password, stored):
    salt = bytes.fromhex(stored.split("$")[4]) if stored else FAKE_SALT
    return hmac.compare_digest(password_hash(password, salt), stored or "")


def validate_password(password):
    if not 15 <= len(password) <= 128 or not password.strip():
        raise ApplicationError(Failure.INVALID, "Usa entre 15 y 128 caracteres con contenido.")
    if password.casefold() in {"123456789012345", "1234567890123456", "passwordpassword",
                                 "qwertyuiopasdfgh", "contrasenacontrasena"} or len(set(password)) == 1:
        raise ApplicationError(Failure.INVALID, "Elige una contraseña menos común.")


def credentials_email(value):
    email = value.strip().lower()
    if not EMAIL.fullmatch(email):
        raise ApplicationError(Failure.INVALID, "Ingresa un correo válido.")
    return email
