import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from psycopg import Error, InterfaceError, OperationalError
from psycopg_pool import PoolTimeout

from .api import router
from backend.modules.auth.router import router as auth_router
from backend.modules.usuarios.router import router as users_router
from backend.modules.avisos.router import router as notice_router
from backend.infrastructure.postgres import database_lifespan
from backend.modules.mimi.hosted import configure as configure_mimi
from backend.modules.navegacion.errors import SpatialInvalid, SpatialNotFound
from backend.modules.navegacion.gps_router import router as gps_router
from backend.modules.proximidad.router import router as nearby_router
from backend.core.config import app_environment, configuration
from backend.core.application_errors import ApplicationError, Failure
from backend.core.protection import HostedProtection
from backend.core.public_compression import PublicCompression
from backend.core.cartography import REVISION_HEADER, cartography_revision_header

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with database_lifespan(app):
        app.state.mimi = None
        settings = configuration()
        revision = settings.get('UNS_CARTOGRAPHY_REVISION')
        cutover = settings.get('UNS_CARTOGRAPHY_CUTOVER') == '1'
        if revision or app.state.environment != 'development':
            with app.state.pool.connection() as conn:
                exists = conn.execute("SELECT to_regclass('public.revision_cartografica_uns') IS NOT NULL AS existe").fetchone()['existe']
                row = conn.execute('SELECT revision FROM public.revision_cartografica_uns').fetchone() if exists else None
            if (revision and (row is None or row['revision'] != revision)) or (exists and not revision and not cutover):
                raise RuntimeError('La revisión configurada no coincide con la red de PostgreSQL.')
        app.state.cartography_revision = revision
        app.state.cartography_cutover = cutover
        if app.state.environment != 'development':
            configure_mimi(app, configuration())
        yield


env = configuration()
hosted = app_environment(env) != 'development'
docs = not hosted and env.get('UNS_ENABLE_DOCS', '1') == '1'
app = FastAPI(
    title="UNS CampusIA API",
    version="0.3.0",
    description="Catálogo y red peatonal del Campus I. Los destinos de ruta son aproximados "
                "y los pisos simulados se identifican en el inventario.",
    lifespan=lifespan,
    docs_url='/docs' if docs else None,
    redoc_url='/redoc' if docs else None,
    openapi_url='/openapi.json' if docs else None,
)
app.include_router(router)
app.include_router(auth_router)
app.include_router(users_router)
app.include_router(notice_router)
app.include_router(gps_router)
app.include_router(nearby_router)


app.add_middleware(HostedProtection, hosted=hosted)
app.add_middleware(PublicCompression)


app.middleware('http')(cartography_revision_header)


origins = [value.strip() for value in env.get('UNS_ALLOWED_ORIGINS', '').split(',') if value.strip()]
if origins:
    if '*' in origins or (hosted and any(not origin.startswith('https://') for origin in origins)):
        raise RuntimeError("Configura orígenes CORS explícitos y seguros.")
    app.add_middleware(CORSMiddleware, allow_origins=origins,
                       allow_methods=['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
                       allow_headers=['Authorization', 'Content-Type', REVISION_HEADER],
                       expose_headers=[REVISION_HEADER, 'X-CampusIA-Mimi'])


@app.exception_handler(ApplicationError)
async def application_error(_request: Request, error: ApplicationError):
    status = {
        Failure.UNAUTHENTICATED: 401,
        Failure.FORBIDDEN: 403,
        Failure.NOT_FOUND: 404,
        Failure.CONFLICT: 409,
        Failure.INVALID: 422,
        Failure.RATE_LIMITED: 429,
        Failure.BUSY: 503,
    }[error.reason]
    headers = {"Retry-After": error.retry_after} if error.retry_after else None
    return JSONResponse(status_code=status, content={"detail": str(error)}, headers=headers)


@app.exception_handler(RequestValidationError)
async def input_error(_request: Request, error: RequestValidationError):
    fields = [str(item['loc'][-1]) for item in error.errors() if item.get('loc')]
    detail = 'Revisa los campos: ' + ', '.join(dict.fromkeys(fields)) if fields else 'Revisa los datos enviados.'
    return JSONResponse(status_code=422, content={'detail': detail})


@app.exception_handler(SpatialInvalid)
@app.exception_handler(SpatialNotFound)
async def spatial_error(_request: Request, error: SpatialInvalid | SpatialNotFound):
    return JSONResponse(status_code=404 if isinstance(error, SpatialNotFound) else 422,
                        content={'detail': str(error)})


@app.exception_handler(Error)
@app.exception_handler(PoolTimeout)
async def database_error(request: Request, error: Exception):
    temporary = isinstance(error, (PoolTimeout, OperationalError, InterfaceError))
    logger.error("Error PostgreSQL: %s (SQLSTATE=%s)",
                 type(error).__name__, getattr(error, "sqlstate", None))
    return JSONResponse(
        status_code=503 if temporary else 500,
        content={"detail": "Base de datos no disponible" if temporary else "Error al consultar datos"},
    )
