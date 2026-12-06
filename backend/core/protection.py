"""Controles de entrada para el entorno alojado."""
from collections import OrderedDict
import logging
from time import monotonic
from uuid import uuid4

from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse

LOGGER = logging.getLogger(__name__)
BODY_LIMIT = 16 * 1024
WINDOW = 60
MAX_KEYS = 4096
LIMITS = {'mimi': 24, 'gis': 100, 'general': 240}


class HostedProtection:
    def __init__(self, app, *, hosted):
        self.app = app
        self.hosted = hosted
        self.windows = OrderedDict()

    def exceeded(self, group, address, now):
        key = (group, address)
        while self.windows and next(iter(self.windows.values()))[0] <= now:
            self.windows.popitem(last=False)
        if key not in self.windows and len(self.windows) >= MAX_KEYS:
            return True
        expires, count = self.windows.get(key, (now + WINDOW, 0))
        if count >= LIMITS[group]:
            return True
        self.windows[key] = expires, count + 1
        return False

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http':
            return await self.app(scope, receive, send)
        path = scope['path']
        private = path.startswith(('/api/v1/auth/', '/api/v1/admin/', '/api/v1/gestion/',
                                  '/api/v1/geolocalizacion/', '/api/v1/rutas/coordenadas',
                                  '/api/v1/asistente', '/api/v1/ubicaciones/cercanas', '/api/v1/avisos/cercanos'))
        request_id = uuid4().hex
        started = monotonic()
        status = 500
        group = 'mimi' if path.startswith('/api/v1/asistente') else 'gis' if path.startswith((
            '/api/v1/geolocalizacion/', '/api/v1/rutas', '/api/v1/ubicaciones/cercanas',
            '/api/v1/avisos/cercanos')) else 'general'

        async def secure_send(message):
            nonlocal status
            if message['type'] == 'http.response.start':
                status = message['status']
                headers = MutableHeaders(scope=message)
                if private:
                    headers['Cache-Control'] = 'no-store'
                if self.hosted:
                    headers['X-Request-ID'] = request_id
                    headers['X-Content-Type-Options'] = 'nosniff'
                    headers['Referrer-Policy'] = 'no-referrer'
                    headers['Strict-Transport-Security'] = 'max-age=31536000'
            await send(message)

        try:
            if self.hosted and path.startswith('/api/v1/') and path != '/api/v1/health':
                address = (scope.get('client') or ('unknown', 0))[0]
                if self.exceeded(group, address, started):
                    response = JSONResponse({'detail': 'Demasiadas solicitudes. Intenta en un minuto.'},
                                            429, headers={'Retry-After': '60'})
                    return await response(scope, receive, secure_send)
                if scope['method'] in ('POST', 'PUT', 'PATCH', 'DELETE'):
                    headers = Headers(scope=scope)
                    body = bytearray()
                    while True:
                        message = await receive()
                        if message['type'] == 'http.disconnect':
                            return
                        body.extend(message.get('body', b''))
                        if len(body) > BODY_LIMIT:
                            response = JSONResponse({'detail': 'El contenido supera el tamaño permitido.'}, 413)
                            return await response(scope, receive, secure_send)
                        if not message.get('more_body'):
                            break
                    if body and headers.get('content-type', '').split(';', 1)[0].lower() != 'application/json':
                        response = JSONResponse({'detail': 'El contenido debe ser JSON.'}, 415)
                        return await response(scope, receive, secure_send)
                    source = receive
                    delivered = False

                    async def replay():
                        nonlocal delivered
                        if delivered:
                            return await source()
                        delivered = True
                        return {'type': 'http.request', 'body': bytes(body), 'more_body': False}

                    receive = replay
            await self.app(scope, receive, secure_send)
        finally:
            if self.hosted:
                LOGGER.info('id=%s grupo=%s estado=%d ms=%.1f',
                            request_id, group, status, (monotonic() - started) * 1000)

