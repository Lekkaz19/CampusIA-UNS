"""Coordina la versión de los clientes y la red cartográfica del servidor."""
from fastapi import Request
from fastapi.responses import JSONResponse

REVISION_HEADER = 'X-CampusIA-Cartography'
SPATIAL = ('/api/v1/mapa', '/api/v1/rutas', '/api/v1/geolocalizacion', '/api/v1/asistente',
           '/api/v1/ubicaciones', '/api/v1/buscar', '/api/v1/avisos/cercanos')


async def cartography_revision_header(request: Request, call_next):
    state = request.app.state
    path = request.url.path
    revision = getattr(state, 'cartography_revision', None)
    spatial = any(path == prefix or path.startswith(prefix + '/') for prefix in SPATIAL)
    if spatial and getattr(state, 'cartography_cutover', False):
        response = JSONResponse({'detail': 'La cartografía del campus está en mantenimiento.'}, status_code=503)
    elif spatial and revision and request.headers.get(REVISION_HEADER) != revision:
        response = JSONResponse(
            {'detail': 'Actualiza CampusIA para usar la revisión cartográfica vigente.'}, status_code=409)
    else:
        response = await call_next(request)
    if spatial:
        response.headers.add_vary_header(REVISION_HEADER)
        if response.status_code in (409, 503):
            response.headers['Cache-Control'] = 'no-store'
    if revision:
        response.headers[REVISION_HEADER] = revision
    return response
