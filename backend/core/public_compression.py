"""Compresión negociada de las respuestas geográficas públicas más grandes."""
from starlette.datastructures import Headers
from starlette.middleware.gzip import GZipMiddleware


PUBLIC_PATHS = frozenset({'/api/v1/mapa', '/api/v1/ubicaciones'})


def accepts_gzip(value: str) -> bool:
    for item in value.lower().split(','):
        encoding, *parameters = item.split(';')
        if encoding.strip() != 'gzip':
            continue
        for parameter in parameters:
            name, _, quality = parameter.partition('=')
            if name.strip() == 'q':
                try:
                    return 0 < float(quality) <= 1
                except ValueError:
                    return False
        return True
    return False


class PublicCompression:
    def __init__(self, app):
        self.app = app
        self.compressed = GZipMiddleware(app, minimum_size=4096, compresslevel=3)

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http' or scope['method'] != 'GET' or scope['path'] not in PUBLIC_PATHS:
            return await self.app(scope, receive, send)
        encoding = Headers(scope=scope).get('accept-encoding', '')
        headers = [(key, value) for key, value in scope['headers'] if key.lower() != b'accept-encoding']
        headers.append((b'accept-encoding', b'gzip' if accepts_gzip(encoding) else b'identity'))
        return await self.compressed({**scope, 'headers': headers}, receive, send)
