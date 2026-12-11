"""Rotación exclusiva de la cuenta administrativa del entorno alojado de validación."""

import argparse
import json
import sys
from pathlib import Path

import httpx
import psycopg

from backend.modules.auth.contracts import PasswordChange
from backend.modules.auth.credentials import password_hash, validate_password
from backend.modules.auth.repository import revoke_all
from scripts.administracion.cuentas_validacion_h4 import API, HOST, OWNER, check


EMAIL = 'admin@campusia.test'


def rotate(password, database_password):
    hashed = password_hash(password)
    certificate = Path('credentials/supabase-campusia.crt').resolve(strict=True)
    with psycopg.connect(host=HOST, port=5432, dbname='postgres', user=OWNER,
                         password=database_password, sslmode='verify-full',
                         sslrootcert=str(certificate), connect_timeout=10) as conn:
        db, ssl = conn.execute("SELECT current_database(), ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()").fetchone()
        if db != 'postgres' or not ssl or not conn.pgconn.ssl_in_use:
            raise RuntimeError('TLS requerido en ambos tramos.')
        conn.execute("SET LOCAL lock_timeout = '5s'")
        conn.execute("SET LOCAL statement_timeout = '15s'")
        rows = conn.execute(
            'SELECT id, rol, activo FROM campusia.usuarios WHERE correo=%s FOR UPDATE', (EMAIL,),
        ).fetchall()
        if len(rows) != 1 or rows[0][1:] != ('administrador', True):
            raise RuntimeError('Se requiere una única cuenta administrativa activa.')
        user = rows[0][0]
        conn.execute('UPDATE campusia.usuarios SET clave=%s, actualizado=now() WHERE id=%s', (hashed, user))
        revoke_all(conn, user)


def verify_remote(password):
    with httpx.Client(base_url=API, timeout=75, trust_env=False) as client:
        login = check(client, 'POST', '/auth/login', 200, json={'correo': EMAIL, 'clave': password})
        token = login['token']
        try:
            profile = check(client, 'GET', '/auth/perfil', 200, token)
            if profile['correo'] != EMAIL or profile['rol'] != 'administrador' or not profile['activo']:
                raise RuntimeError('Perfil inesperado.')
            check(client, 'GET', '/admin/usuarios', 200, token)
        finally:
            check(client, 'POST', '/auth/salir', 204, token)
        check(client, 'GET', '/auth/perfil', 401, token)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=('rotar', 'verificar'))
    action = parser.parse_args().action
    try:
        payload = json.loads(sys.stdin.buffer.read().decode('utf-8-sig'))
        password = payload['password']
        PasswordChange(actual='validacion', nueva=password)
        validate_password(password)
    except Exception:
        print('Entrada inválida. La contraseña debe tener entre 12 y 128 caracteres.')
        return 1
    try:
        if action == 'rotar':
            rotate(password, payload['database_password'])
        else:
            verify_remote(password)
    except Exception:
        # Los errores del controlador o de validación pueden incluir datos sensibles.
        print('No se pudo confirmar la operación. Conserva el archivo DPAPI pendiente.')
        return 1
    print('Cambio y revocación confirmados.' if action == 'rotar' else 'Ingreso, perfil, permisos y cierre comprobados por HTTPS.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
