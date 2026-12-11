import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import dotenv_values
from psycopg.conninfo import make_conninfo


def configuration():
    return {**dotenv_values(Path(__file__).resolve().parents[1] / ".env"), **os.environ}


def app_environment(env):
    render = env.get('RENDER') == 'true' or bool(env.get('RENDER_SERVICE_ID'))
    environment = env.get('UNS_ENV', 'production' if render else 'development')
    if environment not in ('development', 'validation', 'production'):
        raise RuntimeError("UNS_ENV debe ser development, validation o production.")
    if render and environment == 'development':
        raise RuntimeError("Render requiere una configuración alojada.")
    return environment


def registration_enabled(environment, setting=None):
    return environment in ('development', 'validation') and (
        environment == 'development' if setting is None else setting == '1'
    )


def remote_connection(env, prefix):
    names = ('HOST', 'NAME', 'USER', 'PASSWORD')
    values = [env.get(prefix + name) for name in names]
    if not all(values):
        raise RuntimeError("Faltan variables de conexión PostgreSQL del entorno alojado.")
    host, database, user, password = values
    if host.lower() in ('localhost', '127.0.0.1', '::1') or database == 'uns_campusia_dev' or user.split('.')[0].lower() in ('postgres', 'supabase_admin'):
        raise RuntimeError("El entorno alojado requiere roles de ejecución y una base independiente.")
    if len(password) < 24 or password.lower().startswith(('replace', 'cambiar', 'example')):
        raise RuntimeError("Configura contraseñas independientes de al menos 24 caracteres.")
    certificate = env.get('UNS_DB_SSLROOTCERT')
    if not certificate or not Path(certificate).is_file():
        raise RuntimeError("Configura UNS_DB_SSLROOTCERT con el certificado de confianza.")
    return make_conninfo(
        host=host, dbname=database, user=user, password=password,
        port=env.get(prefix + 'PORT', '5432'), sslmode='verify-full', sslrootcert=certificate,
        connect_timeout=5, application_name='uns-campusia-api',
    )


@dataclass(frozen=True)
class Settings:
    conninfo: str = field(repr=False)
    pool_size: int
    writer_conninfo: str | None = field(default=None, repr=False)
    environment: str = 'production'

    @classmethod
    def load(cls) -> "Settings":
        env = configuration()
        environment = app_environment(env)
        if environment != 'development':
            if any(env.get(name) == '1' for name in ('UNS_MIMI_LOCAL_NLU', 'UNS_MIMI_OLLAMA')):
                raise RuntimeError("Los modelos locales de desarrollo se deben desactivar en el entorno alojado.")
            reader = remote_connection(env, 'UNS_DB_')
            writer = remote_connection(env, 'UNS_WRITE_')
            if env['UNS_DB_USER'] == env['UNS_WRITE_USER'] or env['UNS_DB_PASSWORD'] == env['UNS_WRITE_PASSWORD']:
                raise RuntimeError("Se requieren roles y contraseñas independientes.")
            return cls(reader, 2, writer, environment)
        password = env.get("UNS_DB_PASSWORD")
        if not password:
            raise RuntimeError("Configura UNS_DB_PASSWORD en backend/.env o en el entorno.")

        writer_password = env.get('UNS_WRITE_PASSWORD')
        return cls(
            conninfo=make_conninfo(
                host=env.get("UNS_DB_HOST", "127.0.0.1"),
                port=env.get("UNS_DB_PORT", "5432"),
                dbname=env.get("UNS_DB_NAME", "uns_campusia_dev"),
                user=env.get("UNS_DB_USER", "uns_campusia_api"),
                password=password,
                connect_timeout=5,
                application_name="uns-campusia-api",
                options="-c default_transaction_read_only=on -c statement_timeout=8000",
            ),
            pool_size=4,
            writer_conninfo=make_conninfo(
                host=env.get('UNS_DB_HOST', '127.0.0.1'), port=env.get('UNS_DB_PORT', '5432'),
                dbname=env.get('UNS_DB_NAME', 'uns_campusia_dev'),
                user=env.get('UNS_WRITE_USER', 'uns_campusia_writer'), password=writer_password,
                connect_timeout=5, options='-c statement_timeout=8000',
            ) if writer_password else None,
            environment=environment,
        )
