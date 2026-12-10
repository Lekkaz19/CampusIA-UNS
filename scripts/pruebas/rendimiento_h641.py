"""Benchmark de lectura de CampusIA. Se ejecuta desde el clúster QA aislado."""
from concurrent.futures import ThreadPoolExecutor
import ctypes
import json
import math
import os
from pathlib import Path
import platform
from statistics import median
import subprocess
import sys
from time import perf_counter

import httpx
from psycopg import connect
from psycopg.conninfo import conninfo_to_dict
from psycopg.rows import dict_row


def stats(values):
    series = sorted(values)
    return {'n': len(series), 'min': round(series[0], 3), 'mediana': round(median(series), 3),
            'p95': round(series[math.ceil(len(series) * .95) - 1], 3), 'max': round(series[-1], 3)} if series else {'n': 0}


def rss():
    if os.name != 'nt':
        return None
    from ctypes import wintypes

    class Counters(ctypes.Structure):
        _fields_ = [('cb', wintypes.DWORD), ('faults', wintypes.DWORD)] + [
            (name, ctypes.c_size_t) for name in
            ('peak_rss', 'rss', 'peak_paged', 'paged', 'peak_nonpaged', 'nonpaged', 'pagefile', 'peak_pagefile')]

    kernel = ctypes.WinDLL('kernel32')
    kernel.GetCurrentProcess.restype = wintypes.HANDLE
    query = ctypes.WinDLL('psapi').GetProcessMemoryInfo
    query.argtypes = (wintypes.HANDLE, ctypes.POINTER(Counters), wintypes.DWORD)
    counts = Counters()
    counts.cb = ctypes.sizeof(counts)
    return counts.rss if query(kernel.GetCurrentProcess(), ctypes.byref(counts), counts.cb) else None


def repeat(operation, n=30):
    elapsed, sizes, wire = [], [], []
    errors = timeouts = 0
    for _ in range(n):
        start = perf_counter()
        try:
            response = operation()
            response.raise_for_status()
        except httpx.TimeoutException:
            timeouts += 1
        except httpx.HTTPError:
            errors += 1
        else:
            elapsed.append((perf_counter() - start) * 1000)
            sizes.append(len(response.content))
            wire.append(response.num_bytes_downloaded)
    return {'latencia_ms': stats(elapsed), 'bytes_json': stats(sizes), 'bytes_transferidos': stats(wire),
            'solicitudes': n, 'errores': errors, 'timeouts': timeouts}


def sql_plan(conn, query, params=()):
    plans = [conn.execute('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' + query, params).fetchone()['QUERY PLAN'][0]
             for _ in range(31)][1:]
    def nodes(node):
        return [node['Node Type']] + [name for child in node.get('Plans', ()) for name in nodes(child)]
    return {'ejecucion_ms': stats([row['Execution Time'] for row in plans]),
            'planificacion_ms': stats([row['Planning Time'] for row in plans]),
            'nodos': sorted(set(nodes(plans[0]['Plan']))),
            'bloques_leidos': max(row['Plan'].get('Shared Read Blocks', 0) for row in plans)}


def main(output):
    start = perf_counter()
    from backend.core.config import Settings
    from backend.modules.catalogo import catalogo
    from backend.modules.navegacion import geografia
    from backend.modules.mimi.conversacion import Consulta, respond
    from backend.modules.mimi.recuperacion import retrieval_timings
    from scripts.pruebas.verificar_gps_http import MIDPOINT, measurement, server_http
    imports = (perf_counter() - start) * 1000
    settings = Settings.load()
    address = conninfo_to_dict(settings.conninfo)
    assert settings.environment == 'development' and address['host'] == '127.0.0.1'
    assert address['dbname'] == 'uns_campusia_dev' and int(address['port']) >= 49152
    assert not os.environ.get('OPENROUTER_API_KEY')
    result = {'sha': subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip(),
              'python': platform.python_version(), 'equipo': platform.system() + ' ' + platform.machine(),
              'cpu_logicos': os.cpu_count(), 'importacion_ms': round(imports, 3), 'http': {}, 'sql': {}}
    with connect(settings.conninfo, row_factory=dict_row) as db:
        point = db.execute(MIDPOINT).fetchone()['point']
        building = catalogo.buildings(db)[0]['id']
        queries = {
            'ubicaciones': (catalogo.LOCATIONS_SQL + ' ORDER BY u.fid', ()),
            'categorias': ('SELECT id,nombre FROM categorias_uns ORDER BY id', ()),
            'edificios': (catalogo.BUILDINGS_SQL + ' ORDER BY e.id', ()),
            'ambientes': (catalogo.ROOMS_SQL + ' WHERE p.edificio_id=%s ORDER BY p.numero,a.nombre,a.id', (building,)),
            'busqueda_catalogo': (catalogo.SEARCH_SQL, ()),
            'caminos': ('SELECT id,nombre,tipo,ST_AsGeoJSON(ST_Transform(geom,4326)) FROM caminos_uns WHERE geom IS NOT NULL ORDER BY id', ()),
            'ruta': (geografia.ROUTE_SQL, (2, 10)),
            'avisos': ('SELECT titulo FROM campusia.avisos_vigentes ORDER BY publicado DESC LIMIT 4', ()),
        }
        result['sql'] = {name: sql_plan(db, query, params) for name, (query, params) in queries.items()}
        messages = ('Onta la bibluo.', 'En que zona queda el. Comedor.',
                    'Dime la distancia entre sistemas y la segunda puerta.', '¿Qué aulas hay en EPISI?')
        timings, pieces = [], []
        for i in range(35):
            token = retrieval_timings.set([])
            try:
                started = perf_counter()
                respond(db, Consulta(mensaje=messages[i % len(messages)]))
                if i >= 5:
                    timings.append((perf_counter() - started) * 1000)
                    pieces.extend(retrieval_timings.get())
            finally:
                retrieval_timings.reset(token)
        result['mimi_directo'] = {'total_ms': stats(timings), 'recuperacion_ms': stats(pieces)}
    startup = []
    for _ in range(3):
        start = perf_counter()
        with server_http() as client:
            first = perf_counter()
            client.get('/health').raise_for_status()
            startup.append({'lifespan_ms': (first - start) * 1000, 'primera_salud_ms': (perf_counter() - first) * 1000})
    result['arranques'] = startup
    result['rss_bytes'] = {'antes_http': rss()}
    with server_http() as client:
        user, password, _ = Path(os.environ['CAMPUSIA_TEST_ACCOUNTS_FILE']).read_text(encoding='utf-8').splitlines()[0].split('\t')
        login = client.post('/auth/login', json={'correo': user, 'clave': password})
        login.raise_for_status()
        auth = {'Authorization': 'Bearer ' + login.json()['token']}
        calls = {
            **{name: (lambda url=url: client.get(url)) for name, url in {
                'salud': '/health', 'ubicaciones': '/ubicaciones', 'categorias': '/categorias', 'edificios': '/edificios',
                'ambientes': f'/edificios/{building}/ambientes', 'mapa': '/mapa', 'avisos': '/avisos',
                'avisos_mapa': '/avisos/mapa', 'ruta': '/rutas?origen=2&destino=10'}.items()},
            'mapa_identity': lambda: client.get('/mapa', headers={'Accept-Encoding': 'identity'}),
            'busqueda': lambda: client.get('/buscar', params={'q': 'sistmas infomatica'}),
            'gps': lambda: client.post('/geolocalizacion/validar', json=measurement(point)),
            'ruta_gps': lambda: client.post('/rutas/coordenadas', json={**measurement(point), 'destino': 10}),
            'proximidad': lambda: client.post('/ubicaciones/cercanas', json={'referencia': 2, 'radio': 100}),
            'mimi': lambda: client.post('/asistente', json={'mensaje': messages[2]}),
            'perfil': lambda: client.get('/auth/perfil', headers=auth),
        }
        for name, call in calls.items():
            for _ in range(5):
                call().raise_for_status()
            result['http'][name] = repeat(call)
        result['rss_bytes']['serie'] = rss()
        for workers in (1, 4):
            started = perf_counter()
            with ThreadPoolExecutor(max_workers=workers) as pool:
                batches = list(pool.map(lambda _: repeat(calls['mapa'], 8), range(4)))
            result.setdefault('carga_local', {})[str(workers)] = {
                'duracion_ms': round((perf_counter() - started) * 1000, 3), 'lotes': batches, 'rss_bytes': rss()}
        client.post('/auth/salir', headers=auth).raise_for_status()
    with output.open('x', encoding='utf-8') as file:
        json.dump(result, file, indent=2, ensure_ascii=False)
        file.write('\n')


if __name__ == '__main__':
    main(Path(sys.argv[1]))
