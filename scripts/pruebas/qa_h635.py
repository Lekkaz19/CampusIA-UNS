"""Restaura solo el catálogo autorizado y valida en un clúster local desechable."""
import argparse
import getpass
import json
import os
from pathlib import Path
import secrets
from socket import socket
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Thread
from time import monotonic, sleep
from uuid import uuid4

from psycopg import connect, sql
import uvicorn

from backend.modules.auth.credentials import password_hash
from scripts.migracion.preparar_catalogo_h import TABLES

HOST = '127.0.0.1'
DATABASE = 'uns_campusia_dev'
READER = 'uns_campusia_api'
WRITER = 'uns_campusia_writer'


def run(*args, env=None):
    subprocess.run(args, env=env, check=True)


def unused_port(port):
    with socket() as probe:
        probe.bind((HOST, port))
        return probe.getsockname()[1]


def connection_env(port, reader, writer, admin):
    clean = {k: v for k, v in os.environ.items() if not k.upper().startswith(
        ('PG', 'UNS_', 'OPENROUTER_', 'EXPO_PUBLIC_', 'RENDER', 'PYTHONPATH'))}
    return {**clean, 'UNS_ENV': 'development', 'UNS_DB_HOST': HOST, 'UNS_DB_PORT': str(port),
            'UNS_DB_NAME': DATABASE, 'UNS_DB_USER': READER, 'UNS_WRITE_USER': WRITER,
            'UNS_DB_PASSWORD': reader, 'UNS_WRITE_PASSWORD': writer, 'UNS_QA_PG_ADMIN': admin}


def run_frontend(env, accounts, evidence):
    os.environ.update({k: v for k, v in env.items() if k.startswith('UNS_')})
    from backend.main import app

    with socket() as listener:
        listener.bind((HOST, 0))
        local_url = f'http://{HOST}:{listener.getsockname()[1]}'
        server = uvicorn.Server(uvicorn.Config(app, host=HOST, access_log=False))
        thread = Thread(target=server.run, kwargs={'sockets': [listener]}, daemon=True)
        thread.start()
        try:
            deadline = monotonic() + 12
            while not server.started and thread.is_alive() and monotonic() < deadline:
                sleep(.1)
            if not server.started:
                raise RuntimeError('FastAPI QA no inició.')
            for verifier in sorted(Path('scripts/pruebas').glob('verificar-*.mjs')):
                run('node', '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', verifier,
                    env={**env, 'EXPO_PUBLIC_API_URL': local_url, 'CAMPUSIA_TEST_ACCOUNTS_FILE': str(accounts)})
                evidence['mjs_aprobados'].append(verifier.name)
        finally:
            server.should_exit = True
            thread.join(timeout=12)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--pg-bin', type=Path, required=True)
    parser.add_argument('--evidencia', type=Path, required=True)
    parser.add_argument('--puerto', type=int, default=55435)
    parser.add_argument('--rendimiento', type=Path)
    parser.add_argument('--solo-rendimiento', action='store_true')
    args = parser.parse_args()
    if args.solo_rendimiento and not args.rendimiento:
        parser.error('--solo-rendimiento requiere --rendimiento.')
    if not 49152 <= args.puerto <= 65535:
        parser.error('El puerto QA debe estar entre 49152 y 65535 y libre.')
    if Path('backend/.env').exists():
        parser.error('Ejecuta QA desde una copia independiente sin backend/.env.')
    if any(key.startswith(('RENDER', 'OPENROUTER_', 'UNS_')) and key != 'UNS_QA_SOURCE_PASSWORD'
           for key in os.environ):
        parser.error('Abre una terminal limpia sin variables del backend ni proveedores externos.')
    password = os.environ.pop('UNS_QA_SOURCE_PASSWORD', None) or getpass.getpass('PostgreSQL local de origen (solo lectura): ')
    if not password:
        parser.error('Se requiere acceso de lectura al catálogo local.')
    port = unused_port(args.puerto)
    admin, reader, writer = (secrets.token_urlsafe(32) for _ in range(3))
    env = connection_env(port, reader, writer, admin)
    path = args.pg_bin.resolve()
    evidence = {'sha': subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip(),
                'postgres_qa_puerto': port, 'mjs_aprobados': []}
    Path('dist').mkdir(exist_ok=True)
    with TemporaryDirectory(prefix='h635-qa-', dir=Path('dist').resolve()) as temporary:
        root = Path(temporary)
        data = root / 'pgdata'
        catalog = root / 'catalog'
        run(sys.executable, '-m', 'scripts.migracion.preparar_catalogo_h', '--pg-bin', path,
            '--output', catalog, '--geometry-schema', 'public',
            env={**env, 'PGPORT': '5432', 'PGPASSWORD': password})
        pwfile = root / 'qa-init.txt'
        pwfile.write_text(admin, encoding='ascii')
        try:
            run(path / 'initdb', '-D', data, '-U', 'postgres', '-A', 'scram-sha-256',
                '--encoding=UTF8', '--locale=C', '--pwfile', pwfile, env=env)
        finally:
            pwfile.unlink()
        started = False
        options = dict(host=HOST, port=port, user='postgres', password=admin, connect_timeout=5)
        try:
            run(path / 'pg_ctl', '-D', data, '-l', root / 'postgres.log', '-w', 'start',
                '-o', f'-h {HOST} -p {port}', env=env)
            started = True
            with connect(**options, dbname='postgres', autocommit=True) as db:
                matches = Path(db.execute('SHOW data_directory').fetchone()[0]).resolve()
                if matches != data.resolve():
                    raise RuntimeError('La instancia activa no corresponde al clúster QA recién creado.')
                for role, secret in ((READER, reader), (WRITER, writer)):
                    db.execute(sql.SQL('CREATE ROLE {} LOGIN PASSWORD {}').format(sql.Identifier(role), sql.Literal(secret)))
                db.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(DATABASE)))
            with connect(**options, dbname=DATABASE) as db:
                db.execute('CREATE EXTENSION postgis')
                db.execute('CREATE EXTENSION pgrouting')
                evidence['postgresql'] = db.execute('SHOW server_version').fetchone()[0]
                evidence['extensiones'] = dict(db.execute(
                    "SELECT extname, extversion FROM pg_extension WHERE extname IN ('postgis','pgrouting')").fetchall())
            psql = (path / 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-h', HOST, '-p', str(port), '-U', 'postgres', '-d', DATABASE)
            run(*psql, '-q', '-f', catalog / 'catalogo.sql', env={**env, 'PGPASSWORD': admin})
            with connect(**options, dbname=DATABASE) as db:
                db.execute('GRANT USAGE ON SCHEMA public TO uns_campusia_api')
                readable = sorted(TABLES - {'accesos_uns'})
                db.execute(sql.SQL('GRANT SELECT ON {} TO {}').format(
                    sql.SQL(', ').join(sql.Identifier('public', table) for table in readable),
                    sql.Identifier(READER)))
            for migration in sorted(Path('backend/migrations').glob('*.sql')):
                run(*psql, '-q', '-f', migration, env={**env, 'PGPASSWORD': admin})

            if not args.solo_rendimiento:
                run(sys.executable, '-m', 'pytest', 'backend/tests', '-q', '-rs',
                    '--junitxml', root / 'pytest.xml', env=env)
                import xml.etree.ElementTree as ET
                suite = ET.parse(root / 'pytest.xml').find('testsuite')
                evidence['pytest'] = {key: int(suite.attrib[key]) for key in ('tests', 'errors', 'failures', 'skipped')}
                run(sys.executable, '-m', 'scripts.contratos_h62', '--compare',
                    'documentacion/h62/contrato_http_base.json', env=env)
                run(sys.executable, '-m', 'scripts.verificar_gps_http', env=env)

            accounts = root / 'cuentas.tsv'
            rows = []
            with connect(**options, dbname=DATABASE) as db:
                for role in ('miembro', 'empleado', 'administrador'):
                    user = uuid4()
                    email, secret = f'qa-{user}@campusia.test', secrets.token_urlsafe(24)
                    db.execute('INSERT INTO campusia.usuarios (id,nombre,correo,rol,clave) VALUES (%s,%s,%s,%s,%s)',
                               (user, 'Cuenta sintética QA', email, role, password_hash(secret)))
                    rows.append('\t'.join((email, secret, role)))
            accounts.write_text('\n'.join(rows), encoding='utf-8')
            if args.rendimiento:
                run(sys.executable, '-m', 'scripts.pruebas.rendimiento_h641', str(args.rendimiento),
                    env={**env, 'CAMPUSIA_TEST_ACCOUNTS_FILE': str(accounts)})
            if not args.solo_rendimiento:
                run_frontend(env, accounts, evidence)
        finally:
            if started:
                run(path / 'pg_ctl', '-D', data, '-w', 'stop', '-m', 'fast', env=env)
    args.evidencia.write_text(json.dumps(evidence, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
