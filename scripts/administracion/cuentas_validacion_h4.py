"""Alta administrativa de tres cuentas en el entorno autorizado de validación."""
import argparse
import getpass
import os
import sys
import warnings
from pathlib import Path
from uuid import uuid4

import httpx
import psycopg

from backend.modules.auth.credentials import credentials_email, password_hash, validate_password

HOST = 'aws-0-sa-east-1.pooler.supabase.com'
OWNER = 'postgres.bjchfcpknqhzvzkihgjt'
API = 'https://uns-campusia-validation.onrender.com/api/v1'
ROLES = ('administrador', 'empleado', 'miembro')


def prompt(role, create):
    print(f'\nCuenta de {role}')
    email = credentials_email(input('Correo de acceso: '))
    name = input('Nombre visible: ').strip() if create else ''
    if create and not 2 <= len(name) <= 100:
        raise ValueError('El nombre debe tener entre 2 y 100 caracteres.')
    with warnings.catch_warnings():
        warnings.simplefilter('error', getpass.GetPassWarning)
        password = getpass.getpass('Contraseña nueva (12 a 128 caracteres): ' if create else 'Contraseña: ')
        confirm = getpass.getpass('Repite la contraseña: ') if create else password
    validate_password(password)
    if len(password) > 128 or password != confirm:
        raise ValueError('La contraseña excede la longitud permitida o las entradas no coinciden.')
    return email, name, password


def provision(accounts):
    certificate = Path('credentials/supabase-campusia.crt').resolve(strict=True)
    with psycopg.connect(host=HOST, port=5432, dbname='postgres', user=OWNER,
                         password=os.environ['CAMPUSIA_H4_DB_PASSWORD'], sslmode='verify-full',
                         sslrootcert=str(certificate), connect_timeout=10) as conn:
        db, ssl = conn.execute("""SELECT current_database(), ssl FROM pg_stat_ssl
                                  WHERE pid=pg_backend_pid()""").fetchone()
        if db != 'postgres' or not ssl or not conn.pgconn.ssl_in_use:
            raise RuntimeError('La conexión al destino aprobado debe tener TLS en ambos tramos.')
        conn.execute('SELECT pg_advisory_xact_lock(1398099523)')
        exists = conn.execute('SELECT 1 FROM campusia.usuarios WHERE correo=ANY(%s)',
                              ([account[0] for account in accounts],)).fetchone()
        if exists:
            raise ValueError('Al menos un correo ya existe. El alta se canceló sin cambiar cuentas.')
        for role, (email, name, password) in zip(ROLES, accounts, strict=True):
            conn.execute("""INSERT INTO campusia.usuarios(id,nombre,correo,clave,rol,verificado)
                            VALUES (%s,%s,%s,%s,%s,false)""",
                         (uuid4(), name, email, password_hash(password), role))


def check(client, method, path, expected, token=None, **kwargs):
    headers = {'Authorization': 'Bearer ' + token} if token else None
    response = client.request(method, path, headers=headers, **kwargs)
    if response.status_code != expected:
        raise RuntimeError(f'{method} {path} devolvió HTTP {response.status_code}; se esperaba {expected}.')
    return response.json() if response.status_code != 204 else None


def verify_activity(client, member, employee):
    paths = ('/auth/favoritos', '/auth/recientes', '/auth/recorridos')
    before = {path: check(client, 'GET', path, 200, employee) for path in paths}
    if any(check(client, 'GET', path, 200, member) for path in paths):
        print('La cuenta de miembro ya tiene actividad. Se conservó su contenido.')
        return
    cleanup = []
    try:
        for listing, entry, payload, key, value in (
            (paths[0], paths[0] + '/u-2', None, 'ficha', 'u-2'),
            (paths[1], paths[1] + '/u-2', None, 'ficha', 'u-2'),
            (paths[2], paths[2], {'origen': 2, 'destino': 10}, 'destino', 10),
        ):
            options = {'json': payload} if payload else {}
            cleanup.append(entry if not payload else entry + '/2/10')
            check(client, 'PUT', entry, 204, member, **options)
            rows = check(client, 'GET', listing, 200, member)
            if not any(row[key] == value for row in rows):
                raise RuntimeError('La actividad de prueba no se pudo recuperar.')
            if check(client, 'GET', listing, 200, employee) != before[listing]:
                raise RuntimeError('La actividad de la otra cuenta cambió de forma inesperada.')
    finally:
        for entry in cleanup:
            check(client, 'DELETE', entry, 204, member)
    print('Favoritos, recientes e historial comprobados entre cuentas. Actividad de prueba retirada.')


def verify(accounts):
    sessions = {}
    with httpx.Client(base_url=API, timeout=75, trust_env=False) as client:
        check(client, 'GET', '/ubicaciones', 200)
        check(client, 'GET', '/auth/perfil', 401)
        try:
            for role, (email, _, password) in zip(ROLES, accounts, strict=True):
                result = check(client, 'POST', '/auth/login', 200, json={'correo': email, 'clave': password})
                sessions[role] = result['token']
                if result['perfil']['rol'] != role:
                    raise RuntimeError(f'El servidor devolvió un rol inesperado para {role}.')
                token = sessions[role]
                result = check(client, 'POST', '/auth/renovar', 200, token)
                sessions[role] = result['token']
                check(client, 'GET', '/auth/perfil', 401, token)
                current = check(client, 'GET', '/auth/perfil', 200, sessions[role])
                if current['correo'] != email:
                    raise RuntimeError('La sesión restaurada pertenece a otra cuenta.')
                for path in ('/auth/favoritos', '/auth/recientes', '/auth/recorridos', '/auth/preferencias'):
                    check(client, 'GET', path, 200, sessions[role])
                check(client, 'GET', '/admin/usuarios', 200 if role == 'administrador' else 403, sessions[role])
                check(client, 'GET', '/gestion/avisos', 403 if role == 'miembro' else 200, sessions[role])
                if role != 'administrador':
                    check(client, 'PATCH', '/admin/ubicaciones/2', 403, sessions[role], json={})
                else:
                    check(client, 'PATCH', '/admin/ubicaciones/9223372036854775807', 404,
                          sessions[role], json={'referencia': None})
                print(f'{role}: ingreso, renovación, perfil, actividad y permisos verificados.')
            verify_activity(client, sessions['miembro'], sessions['empleado'])
            for role in list(sessions):
                token = sessions[role]
                check(client, 'POST', '/auth/salir', 204, token)
                del sessions[role]
                check(client, 'GET', '/auth/perfil', 401, token)
            print('Cierre y revocación comprobados para los tres roles.')
        finally:
            for token in sessions.values():
                try:
                    check(client, 'POST', '/auth/salir', 204, token)
                except (RuntimeError, httpx.HTTPError):
                    print('Una sesión de prueba no pudo revocarse. La cuenta sigue disponible.', file=sys.stderr)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--verify-only', action='store_true', help='Prueba cuentas existentes sin crear ni reemplazar usuarios')
    args = parser.parse_args()
    created = False
    if not sys.stdin.isatty():
        return 'Abre una terminal interactiva de PowerShell para garantizar la entrada oculta.'
    if input('Escribe campusia-uns para confirmar el entorno remoto de validación: ').strip() != 'campusia-uns':
        return 'Destino no confirmado.'
    try:
        accounts = [prompt(role, create=not args.verify_only) for role in ROLES]
        if len({account[0] for account in accounts}) != len(ROLES):
            raise ValueError('Usa tres correos distintos.')
        if len({account[2] for account in accounts}) != len(ROLES):
            raise ValueError('Usa una contraseña diferente para cada cuenta.')
        if not args.verify_only:
            provision(accounts)
            created = True
            print('Las tres cuentas se crearon. Se conservarán para las pruebas físicas.')
        verify(accounts)
    except (ValueError, RuntimeError) as exc:
        suffix = ' Las cuentas permanecen creadas.' if created else '' if args.verify_only else ' El alta no se confirmó.'
        return str(exc) + suffix
    except (psycopg.Error, OSError, KeyError, httpx.HTTPError):
        return ('La verificación HTTPS quedó incompleta.' if args.verify_only or created
                else 'Falló la conexión o el alta. Consulta el destino antes de reintentar.')
    except Exception as exc:
        if hasattr(exc, 'detail'):
            return str(exc.detail)
        return 'No se pudo completar la operación.'


if __name__ == '__main__':
    sys.exit(main())
