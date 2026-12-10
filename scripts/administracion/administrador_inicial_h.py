"""Crea un administrador inicial en una base alojada recién preparada."""
import argparse
from getpass import getpass
import os
from uuid import uuid4

import psycopg

from backend.modules.auth.credentials import credentials_email, password_hash, validate_password


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--service', required=True, help='Servicio libpq de migración con host y CA configurados')
    parser.add_argument('--database', required=True, help='Nombre exacto esperado en PostgreSQL')
    args = parser.parse_args()
    if args.database in ('uns_campusia_dev', 'uns_campusia'):
        raise SystemExit('Utiliza únicamente una base alojada independiente.')
    if not os.getenv('PGSSLROOTCERT'):
        raise SystemExit('Configura PGSSLROOTCERT con la CA de confianza.')
    if input(f'Escribe {args.database} para confirmar el destino: ').strip() != args.database:
        raise SystemExit('Destino no confirmado.')
    email = credentials_email(input('Correo autorizado: '))
    name = input('Nombre: ').strip()
    if not 2 <= len(name) <= 100:
        raise SystemExit('El nombre debe tener entre 2 y 100 caracteres.')
    password = getpass('Contraseña nueva (mínimo 12 caracteres): ')
    validate_password(password)
    if len(password) > 128 or password != getpass('Repite la contraseña: '):
        raise SystemExit('Las contraseñas no coinciden o exceden el tamaño permitido.')
    with psycopg.connect(service=args.service, sslmode='verify-full', sslrootcert=os.environ['PGSSLROOTCERT'],
                         connect_timeout=8) as conn:
        if conn.execute('SELECT current_database()').fetchone()[0] != args.database:
            raise SystemExit('La conexión no corresponde al destino confirmado.')
        conn.execute('SELECT pg_advisory_xact_lock(1398099523)')
        exists = conn.execute("SELECT 1 FROM campusia.usuarios WHERE rol='administrador'").fetchone()
        if exists:
            raise SystemExit('Ya existe un administrador. Usa un procedimiento de recuperación autorizado.')
        conn.execute(
            """INSERT INTO campusia.usuarios(id,nombre,correo,clave,rol)
               VALUES (%s,%s,%s,%s,'administrador')""",
            (uuid4(), name, email, password_hash(password)),
        )
    print('Administrador inicial creado en el destino confirmado.')


if __name__ == '__main__':
    main()
