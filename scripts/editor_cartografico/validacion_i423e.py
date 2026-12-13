"""Valida la revisión de CampusIA en un clúster PostgreSQL exclusivo de loopback."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
from tempfile import mkdtemp
from threading import Thread
from time import sleep
from urllib.request import urlopen

from psycopg import OperationalError, connect, sql
from psycopg.types.json import Jsonb
import uvicorn

from scripts.pruebas.qa_h635 import connection_env, unused_port
from scripts.editor_cartografico.respaldo_i44a import TABLES, checksum

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'assets/cartografia/revision-i423-213'
REVISION = 'a299dde54113'
ROUTES = ((2, 10), (2, 30), (2, 8), (2, 1), (2, 15), (2, 16), (10, 14))


def restore_test_snapshot(db, folder):
    manifest = json.loads((folder / 'manifiesto.json').read_text(encoding='utf8'))
    for table in ('ubicaciones_red_uns', 'red_aristas_uns', 'red_nodos_uns', 'caminos_uns'):
        db.execute(sql.SQL('DELETE FROM public.{}').format(sql.Identifier(table)))
    db.execute('CREATE TEMP TABLE referencias_respaldo AS SELECT fid,geom FROM public.ubicaciones_uns WITH NO DATA')
    for table, columns in TABLES.items():
        path = folder / (table + '.csv')
        if checksum(path) != manifest[table]['sha256']:
            raise RuntimeError(f'Respaldo alterado: {table}')
        target = sql.Identifier('pg_temp', 'referencias_respaldo') if table == 'ubicaciones_uns' else sql.Identifier('public', table)
        names = sql.SQL(',').join(map(sql.Identifier, columns))
        with db.cursor().copy(sql.SQL('COPY {} ({}) FROM STDIN CSV').format(target, names)) as copy:
            copy.write(path.read_bytes())
    db.execute('UPDATE public.ubicaciones_uns u SET geom=r.geom FROM referencias_respaldo r WHERE u.fid=r.fid')


def capture_routes(api, db):
    results = {}
    names = dict(db.execute('SELECT fid,nombre FROM public.ubicaciones_uns').fetchall())
    print('Referencias:', {i: names[i] for pair in ROUTES for i in pair}, flush=True)
    for pair in ROUTES:
        for start, end in (pair, pair[::-1]):
            result = api(f'/rutas?origen={start}&destino={end}')
            assert result['estado'] == 'ok' and result['geometria']['coordinates']
            edge_ids = [row[0] for row in db.execute(
                'SELECT arista FROM public.ruta_entre_ubicaciones(%s,%s) WHERE arista>0 ORDER BY paso',
                (start, end)).fetchall()]
            assert len(edge_ids) == result['tramos']
            results[f'{start}-{end}'] = {**result, 'aristas': edge_ids}
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pg-bin', type=Path, required=True)
    parser.add_argument('--catalogo', type=Path, required=True)
    parser.add_argument('--metro', type=Path)
    parser.add_argument('--respaldo-alojado', type=Path, help='Ensaya los SQL generados exclusivamente en el clúster desechable.')
    args = parser.parse_args()
    snapshot = args.respaldo_alojado
    if snapshot and args.metro:
        parser.error('El ensayo alojado requiere reversión y no incluye Metro.')
    database = 'postgres' if snapshot else 'uns_campusia_dev'
    serve = args.metro is not None
    api_port, metro_port = 8002, 8082
    if serve:
        unused_port(api_port)
        unused_port(metro_port)
    def asset(name, digest):
        contents = (ASSETS / name).read_text(encoding='utf8')
        if hashlib.sha256(contents.encode()).hexdigest() != digest:
            raise RuntimeError(f'El recurso {name} no coincide con la revisi?n {REVISION}.')
        return json.loads(contents)

    original = asset('propuesta.json', 'e7b47b11047b78495472840f907fbb33665a26f621d42659b11034a07d9083b2')
    noded = asset('ensayo.geojson', 'c7dfddfd910057089ac5b669da89f8f4a12e1828e63099b00ddad984bd85ba09')
    assert len(original['features']) == 280
    assert [f['id'] for f in original['features']] == [f['id'] for f in noded['features']]
    release = ROOT / 'dist'
    release.mkdir(exist_ok=True)
    work = Path(mkdtemp(prefix='i423e-', dir=release))
    pg = args.pg_bin.resolve()
    port = unused_port(0)
    admin, reader, writer = (secrets.token_urlsafe(32) for _ in range(3))
    env = connection_env(port, reader, writer, admin)
    env.update(UNS_PUBLIC_REGISTRATION='0', UNS_DB_NAME=database)
    options = dict(host='127.0.0.1', port=port, user='postgres', password=admin)
    pgdata = work / 'pgdata'
    pwfile = work / 'init.txt'
    pwfile.write_text(admin, encoding='ascii')
    try:
        subprocess.run([pg / 'initdb', '-D', pgdata, '-U', 'postgres', '-A', 'scram-sha-256',
                        '--encoding=UTF8', '--locale=C', '--pwfile', pwfile], check=True, stdout=subprocess.DEVNULL)
    finally:
        pwfile.unlink()
    postgres = subprocess.Popen([pg / 'postgres', '-D', pgdata, '-h', '127.0.0.1', '-p', str(port)],
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(50):
            try:
                with connect(**options, dbname='postgres', autocommit=True) as db:
                    for name, password in (('uns_campusia_api', reader), ('uns_campusia_writer', writer)):
                        db.execute(sql.SQL('CREATE ROLE {} LOGIN PASSWORD {}').format(sql.Identifier(name), sql.Literal(password)))
                    if snapshot:
                        db.execute('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role')
                    else:
                        db.execute('CREATE DATABASE uns_campusia_dev')
                break
            except OperationalError:
                if postgres.poll() is not None:
                    raise
                sleep(.2)
        else:
            raise RuntimeError('PostgreSQL aislado no inició.')
        opts = {**options, 'dbname': database}
        with connect(**opts) as db:
            db.execute('CREATE EXTENSION postgis; CREATE EXTENSION pgrouting')
        dump = args.catalogo.read_text(encoding='utf-8-sig')
        dump = dump.replace('extensions.geometry', 'public.geometry').replace('CREATE SCHEMA public;', '')
        dump = '\n'.join(line for line in dump.splitlines() if not line.lstrip().startswith('\\!'))
        local_catalog = work / 'catalogo.sql'
        local_catalog.write_text(dump, encoding='utf8')
        def execute_file(file):
            subprocess.run([pg / 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1',
                            '-p', str(port), '-U', 'postgres', '-d', database, '-f', file],
                           env={**env, 'PGPASSWORD': admin, 'PGCLIENTENCODING': 'UTF8'},
                           check=True, stdout=subprocess.DEVNULL)

        execute_file(local_catalog)
        with connect(**opts) as db:
            db.execute('GRANT SELECT ON ALL TABLES IN SCHEMA public TO uns_campusia_api')
            if snapshot:
                restore_test_snapshot(db, snapshot)
        os.environ.update({k: v for k, v in env.items() if k.startswith('UNS_')})
        os.environ.pop('UNS_CARTOGRAPHY_REVISION', None)
        from backend.main import app
        from fastapi.testclient import TestClient

        def probe(db, revision=None):
            with TestClient(app) as client:
                if revision:
                    assert client.get('/api/v1/rutas?origen=2&destino=10').status_code == 409
                    client.headers['X-CampusIA-Cartography'] = revision
                def api(route):
                    response = client.get('/api/v1' + route)
                    response.raise_for_status()
                    assert response.headers.get('X-CampusIA-Cartography') == revision
                    return response.json()
                routes = capture_routes(api, db)
                if revision:
                    from scripts.pruebas.verificar_gps_http import measurement
                    points = db.execute('''SELECT ST_AsGeoJSON(ST_Transform(ST_LineInterpolatePoint(geom,.5),4326))::json
                        FROM public.red_aristas_uns ORDER BY cost DESC LIMIT 12''').fetchall()
                    good = 0
                    for (point,) in points:
                        fix = measurement(point['coordinates'])
                        response = client.post('/api/v1/geolocalizacion/validar', json=fix)
                        response.raise_for_status()
                        route = client.post('/api/v1/rutas/coordenadas', json={**fix, 'destino': 10})
                        route.raise_for_status()
                        if route.json()['estado'] == 'ok':
                            good += 1
                        if good == 2:
                            break
                    assert good == 2, 'Dos or?genes GPS v?lidos deben poder calcular recorridos.'
                    print('Validaci?n y rec?lculo GPS HTTP desde dos posiciones verificadas.', flush=True)
                return routes

        with connect(**opts) as db:
            before = probe(db)
            if snapshot:
                db.commit()
                execute_file(snapshot / 'migracion/01_aplicar_a299dde54113.sql')
                os.environ['UNS_CARTOGRAPHY_REVISION'] = REVISION
                after = probe(db, REVISION)
                db.commit()
                execute_file(snapshot / 'migracion/02_revertir_a299dde54113.sql')
                os.environ.pop('UNS_CARTOGRAPHY_REVISION')
                if probe(db) != before or after['2-10']['distancia_m'] != 285.11:
                    raise RuntimeError('Las rutas de aplicación o reversión no coinciden.')
                print('SQL alojado aplicado y revertido en clúster aislado: 14 rutas comparadas.', flush=True)
                return
            db.execute('''
                CREATE TEMP TABLE propuesta ON COMMIT DROP AS
                SELECT f->>'id' AS id, f->'properties'->>'kind' AS kind,
                    f->'properties'->>'pathType' AS path_type,
                    ST_Transform(ST_SetSRID(ST_GeomFromGeoJSON(f->'geometry'),4326),32717) AS geom
                FROM jsonb_array_elements(%s->'features') f
                ''', (Jsonb(noded),))
            db.execute('ALTER TABLE propuesta ADD COLUMN original_geom geometry')
            db.execute('''UPDATE propuesta p SET original_geom=ST_Transform(
                ST_SetSRID(ST_GeomFromGeoJSON(f->'geometry'),4326),32717)
                FROM jsonb_array_elements(%s->'features') f WHERE p.id=f->>'id' ''', (Jsonb(original),))
            print('Segmentos nulos omitidos:', db.execute('''SELECT id, count(*) FROM propuesta
                CROSS JOIN LATERAL ST_DumpSegments(geom) s WHERE kind='path' AND ST_Length(s.geom)=0
                GROUP BY id ORDER BY id''').fetchall(), flush=True)
            db.execute((Path(__file__).parent / 'red_i423e.sql').read_text(encoding='utf8'))
            db.execute('GRANT SELECT ON public.revision_cartografica_uns TO uns_campusia_api')
            db.commit()
            os.environ['UNS_CARTOGRAPHY_REVISION'] = REVISION
            after = probe(db, REVISION)
            evidence = {'revision': REVISION, 'catalogo_sha256': hashlib.sha256(args.catalogo.read_bytes()).hexdigest(),
                        'antes': before, 'despues': after,
                        'procedencia': dict(db.execute('SELECT arista_id,camino FROM respaldo_i423e.procedencia_aristas'))}
            for table in ('red_aristas_uns', 'red_nodos_uns', 'caminos_uns', 'ubicaciones_red_uns'):
                evidence[table] = db.execute(sql.SQL('SELECT count(*) FROM public.{}').format(sql.Identifier(table))).fetchone()[0]
        (work / 'rutas.json').write_text(json.dumps(evidence, indent=2), encoding='utf8')
        print(f'Evidencia: {work / "rutas.json"}', flush=True)
        for key, case in after.items():
            print(f'{key}: {before[key]["distancia_m"]:.2f} -> {case["distancia_m"]:.2f} m; {case["tramos"]} tramos')
        if serve:
            serve_android(app, args.metro.resolve(), api_port, metro_port)
        else:
            with connect(**opts, autocommit=True) as db:
                db.execute((Path(__file__).parent / 'revertir_i423e.sql').read_text(encoding='utf8'))
                os.environ.pop('UNS_CARTOGRAPHY_REVISION', None)
                if probe(db) != before:
                    raise RuntimeError('La reversión no reprodujo las rutas y aristas iniciales.')
                print('Reversión validada contra las 14 rutas originales.', flush=True)
    finally:
        subprocess.run([pg / 'pg_ctl', '-D', pgdata, '-m', 'fast', '-w', 'stop'],
                       check=False, stdout=subprocess.DEVNULL)
        postgres.wait(timeout=12)


def serve_android(app, metro, api_port, metro_port):
    adb = Path(os.environ['LOCALAPPDATA']) / 'Android/Sdk/platform-tools/adb.exe'
    devices = subprocess.check_output([adb, 'devices'], text=True).splitlines()
    if sum(line.endswith('\tdevice') for line in devices) != 1:
        raise RuntimeError('Conecta y autoriza un solo Android mediante USB.')
    for port in (api_port, metro_port):
        subprocess.run([adb, 'reverse', f'tcp:{port}', f'tcp:{port}'], check=True)
    sha = subprocess.check_output(['git', '-c', f'safe.directory={metro.as_posix()}', '-C', metro,
                                   'rev-parse', '--short', 'HEAD'], text=True).strip()
    backend = uvicorn.Server(uvicorn.Config(app, host='127.0.0.1', port=api_port))
    thread = Thread(target=backend.run, daemon=True)
    thread.start()
    try:
        for _ in range(100):
            if backend.started or not thread.is_alive():
                break
            sleep(.1)
        base = f'http://127.0.0.1:{api_port}'
        with urlopen(base + '/api/v1/health', timeout=5) as response:
            if response.headers['X-CampusIA-Cartography'] != REVISION:
                raise RuntimeError('FastAPI no expuso la revisión verificada.')
        print(f'Abre CampusIA en http://localhost:{metro_port}. Red validada: {REVISION}, commit {sha}.', flush=True)
        subprocess.run(['node', 'node_modules/expo/bin/cli', 'start', '--dev-client', '--localhost',
                        '--port', str(metro_port), '--clear'], cwd=metro, check=True, env={**os.environ,
                        'EXPO_PUBLIC_API_URL': base, 'EXPO_PUBLIC_CARTOGRAPHY_NETWORK': REVISION,
                        'EXPO_PUBLIC_CARTOGRAPHY_BUILD': sha})
    finally:
        backend.should_exit = True
        thread.join(timeout=10)


if __name__ == '__main__':
    main()
