"""Supervisor local de FastAPI y Metro, con entrada limitada a la interfaz elegida."""
import argparse
import asyncio
from contextlib import ExitStack
import ipaddress
import json
import msvcrt
import os
from pathlib import Path
import shutil
import signal
import socket
import statistics
import subprocess
import sys
import time
from uuid import uuid4

import httpx
from psycopg import connect
from psycopg.conninfo import conninfo_to_dict
from websockets.exceptions import WebSocketException
from websockets.sync.client import connect as websocket

from backend.core.config import Settings


RUNTIME = Path('dist/campusia-dev')
STATE = RUNTIME / 'estado.json'
TAILNET = ipaddress.IPv4Network('100.64.0.0/10')


def tailscale():
    installed = Path(os.environ.get('ProgramFiles', 'C:/Program Files')) / 'Tailscale/tailscale.exe'
    executable = shutil.which('tailscale') or (str(installed) if installed.is_file() else None)
    if not executable:
        raise RuntimeError('Instala Tailscale para Windows desde su sitio oficial.')
    result = subprocess.run([executable, 'status', '--json'], capture_output=True, encoding='utf-8', timeout=8)
    data = json.loads(result.stdout or '{}')
    if data.get('BackendState') != 'Running':
        raise RuntimeError('Conecta Tailscale en Windows e inicia sesión antes de continuar.')
    return data


def database():
    settings = Settings.load()
    for connection in (settings.conninfo, settings.writer_conninfo):
        if not connection:
            raise RuntimeError('Falta configurar el rol de escritura en backend/.env.')
        info = conninfo_to_dict(connection)
        if info['host'] not in ('localhost', '127.0.0.1', '::1') or info['port'] != '5432' or info['dbname'] != 'uns_campusia_dev':
            raise RuntimeError('El supervisor requiere PostgreSQL local, puerto 5432 y uns_campusia_dev.')
        with connect(connection) as db:
            db.execute('SELECT 1')
            if connection == settings.conninfo:
                versions = db.execute("SELECT current_setting('server_version'), postgis_lib_version(), pgr_version()").fetchone()
                print('PostgreSQL / PostGIS / pgRouting:', ' / '.join(versions), flush=True)


async def bridge(client_reader, client_writer, port, allowed):
    remote = client_writer.get_extra_info('peername')[0]
    upstream = None
    try:
        if allowed is not None and remote not in allowed:
            return
        server_reader, upstream = await asyncio.open_connection('127.0.0.1', port)

        async def copy(reader, writer):
            while data := await reader.read(65536):
                writer.write(data)
                await writer.drain()

        tasks = [asyncio.create_task(copy(client_reader, upstream)),
                 asyncio.create_task(copy(server_reader, client_writer))]
        try:
            await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        finally:
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
    except OSError:
        pass
    finally:
        if upstream:
            upstream.close()
        client_writer.close()


def stop_child(child):
    if child.poll() is not None:
        return
    try:
        child.send_signal(signal.CTRL_BREAK_EVENT)
        child.wait(timeout=5)
    except (OSError, subprocess.TimeoutExpired):
        if child.poll() is None:
            child.terminate()
            child.wait(timeout=5)


async def start(args, address, allowed, stop, processes):
    inner_ports = (18000, 18081)
    env = {**os.environ, 'EXPO_PUBLIC_API_URL': f'http://{address}:{args.api_port}',
           'EXPO_PACKAGER_PROXY_URL': f'http://{address}:{args.expo_port}', 'EXPO_NO_TELEMETRY': '1', 'EXPO_OFFLINE': '1'}
    env.pop('REACT_NATIVE_PACKAGER_HOSTNAME', None)
    ports = (args.api_port, args.expo_port)
    if len(set((*ports, *inner_ports))) != 4:
        raise RuntimeError('Selecciona puertos distintos de 18000 y 18081.')
    with ExitStack() as checks:
        for port in (*ports, *inner_ports):
            probe = checks.enter_context(socket.socket())
            probe.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            probe.bind((address if port in ports else '127.0.0.1', port))
    servers = []
    try:
        for public, internal in zip(ports, inner_ports):
            servers.append(await asyncio.start_server(
                lambda reader, writer, port=internal: bridge(reader, writer, port, allowed), address, public))
        commands = [
            [sys.executable, '-m', 'uvicorn', 'backend.main:app', '--host', '127.0.0.1',
             '--port', str(inner_ports[0]), '--no-access-log'],
            ['node', 'node_modules/expo/bin/cli', 'start', '--go', '--localhost', '--port', str(inner_ports[1])],
        ]
        print(f'FastAPI: {env["EXPO_PUBLIC_API_URL"]}/api/v1/health', flush=True)
        print(f'Expo Go: exp://{address}:{args.expo_port}', flush=True)
        children = []
        for index, command in enumerate(commands):
            child_env = env if index == 0 else {key: value for key, value in env.items()
                                               if not key.startswith(('UNS_', 'PGPASSWORD', 'PGPASSFILE'))}
            child = subprocess.Popen(command, env=child_env, creationflags=subprocess.CREATE_NEW_PROCESS_GROUP)
            processes.callback(stop_child, child)
            children.append(child)
        while not stop.exists():
            if any(child.poll() is not None for child in children):
                raise RuntimeError('FastAPI o Metro se detuvo. Revisa el error en esta terminal.')
            await asyncio.sleep(.3)
    finally:
        for server in servers:
            server.close()
            await server.wait_closed()


def launch(args):
    remote = args.action == 'remoto'
    allowed = None
    if remote:
        status = tailscale()
        address = next((ip for ip in status.get('TailscaleIPs', []) if ipaddress.ip_address(ip) in TAILNET), None)
        if not address or not args.peer or ipaddress.ip_address(args.peer) not in TAILNET:
            raise RuntimeError('Se necesitan las IPv4 de Tailscale de Windows y Android.')
        if args.peer not in {ip for peer in (status.get('Peer') or {}).values() for ip in peer.get('TailscaleIPs', [])}:
            raise RuntimeError('Android aún no aparece como dispositivo autorizado de la misma red privada.')
        allowed = {address, args.peer}
    else:
        address = str(ipaddress.IPv4Address(args.address or '127.0.0.1'))
        if ipaddress.ip_address(address) in TAILNET or address == '0.0.0.0':
            raise RuntimeError('Para LAN usa una IPv4 concreta de la laptop.')
    if subprocess.check_output(['node', '-v'], text=True).strip() != 'v24.23.0':
        raise RuntimeError('Usa Node 24.23.0 con FNM.')
    if sys.version_info[:2] != (3, 11) or not Path('node_modules/expo/bin/cli').is_file():
        raise RuntimeError('Se requieren Python 3.11 y las dependencias Expo instaladas.')
    database()
    RUNTIME.mkdir(parents=True, exist_ok=True)
    with (RUNTIME / 'supervisor.lock').open('a+b') as lock, ExitStack() as processes:
        lock.seek(0)
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError as error:
            raise RuntimeError('Ya hay un supervisor CampusIA activo.') from error
        stop = RUNTIME / ('detener-' + uuid4().hex)
        STATE.write_text(json.dumps({'address': address, 'api': args.api_port, 'expo': args.expo_port,
                                     'stop': stop.name, 'mode': args.action}), encoding='utf-8')
        try:
            asyncio.run(start(args, address, allowed, stop, processes))
        finally:
            processes.close()
            STATE.unlink(missing_ok=True)
            stop.unlink(missing_ok=True)


def state():
    return json.loads(STATE.read_text(encoding='utf-8')) if STATE.is_file() else {}


def verify(args):
    data = state()
    address = args.address or data.get('address', '127.0.0.1')
    api = args.api_port if args.address else data.get('api', args.api_port)
    expo = args.expo_port if args.address else data.get('expo', args.expo_port)
    try:
        tailscale()
        print('Tailscale: conectado')
    except (RuntimeError, OSError, subprocess.SubprocessError) as error:
        print(error)
    database()
    print('Sondeo desde esta laptop. El acceso desde datos moviles se comprueba en Android.')
    with httpx.Client(timeout=90, trust_env=False) as client:
        response = client.get(f'http://{address}:{api}/api/v1/health')
        response.raise_for_status()
        print('FastAPI:', response.url, response.json())
        url = f'http://{address}:{expo}'
        manifest = client.get(url, headers={'expo-platform': 'android', 'accept': 'application/expo+json'})
        manifest.raise_for_status()
        document = manifest.json()
        asset = document['launchAsset']['url']
        if not asset.startswith(url + '/'):
            raise RuntimeError(f'El manifiesto anuncia otro servidor Metro: {asset}')
        print('Expo Go:', url.replace('http://', 'exp://'), '\nBundle Android:', asset)
        bundle = client.get(asset)
        bundle.raise_for_status()
        if not bundle.content:
            raise RuntimeError('Metro devolvio un bundle vacio.')
        print(f'Bundle: {len(bundle.content)} bytes')
        image = client.get(url + '/assets/assets/marcadores/pedestrian.png')
        image.raise_for_status()
        if not image.content.startswith(b'\x89PNG'):
            raise RuntimeError('Metro no entrego el recurso PNG de prueba.')
        with websocket(f'ws://{address}:{expo}/hot', open_timeout=5, close_timeout=1, proxy=None):
            print('Recurso PNG y apertura del WebSocket de Metro: correctos.')


def benchmark(args):
    address = args.address or '127.0.0.1'
    if not 1 <= args.samples <= 20:
        raise RuntimeError('Usa entre 1 y 20 muestras.')
    with httpx.Client(base_url=f'http://{address}:{args.api_port}/api/v1', timeout=12, trust_env=False) as client:
        origin = client.get('/ubicaciones/2')
        origin.raise_for_status()
        longitude, latitude = origin.json()['geometria']['coordinates']
        cases = [('health', '/health', None), ('catalogo', '/ubicaciones', None), ('buscar', '/buscar?q=EPISI', None),
                 ('ruta manual', '/rutas?origen=2&destino=10', None), ('avisos', '/avisos', None),
                 ('Mimi', '/asistente', {'mensaje': 'Donde queda EPISI'}),
                 ('ruta GPS sintetica', '/rutas/coordenadas', {'longitud': longitude, 'latitud': latitude,
                                                               'precision_m': 3, 'destino': 10})]
        from datetime import datetime, timezone
        for label, path, body in cases:
            durations = []
            for _ in range(args.samples):
                if label == 'ruta GPS sintetica':
                    body['medido'] = datetime.now(timezone.utc).isoformat()
                tick = time.perf_counter()
                try:
                    response = client.post(path, json=body) if body is not None else client.get(path)
                    response.raise_for_status()
                    durations.append((time.perf_counter()-tick)*1000)
                except httpx.HTTPError:
                    pass
            durations.sort()
            n = len(durations)
            p95 = durations[(n*95+99)//100-1] if n else 0
            med = statistics.median(durations) if n else 0
            print(f'{label}: n={args.samples}, errores={args.samples-n}, mediana={med:.2f} ms, p95={p95:.2f} ms')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=('local', 'remoto', 'detener', 'verificar', 'medir'))
    parser.add_argument('--address', type=ipaddress.IPv4Address)
    parser.add_argument('--peer')
    parser.add_argument('--api-port', type=int, default=8000)
    parser.add_argument('--expo-port', type=int, default=8081)
    parser.add_argument('--samples', type=int, default=10)
    options = parser.parse_args()
    try:
        if options.action == 'detener':
            filename = state().get('stop', '')
            if not filename.startswith('detener-') or Path(filename).name != filename:
                raise RuntimeError('No hay un supervisor CampusIA activo.')
            (RUNTIME / filename).touch()
            print('Se solicito detener el supervisor. Confirma el cierre en su terminal.')
        elif options.action == 'verificar':
            verify(options)
        elif options.action == 'medir':
            benchmark(options)
        else:
            launch(options)
    except KeyboardInterrupt:
        pass
    except (RuntimeError, OSError, ValueError, httpx.HTTPError, WebSocketException, subprocess.SubprocessError) as error:
        print(f'CampusIA: {error}', file=sys.stderr)
        sys.exit(1)
