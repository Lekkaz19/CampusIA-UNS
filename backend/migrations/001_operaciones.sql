BEGIN;
CREATE SCHEMA IF NOT EXISTS campusia;
CREATE TABLE IF NOT EXISTS campusia.usuarios (
    id uuid PRIMARY KEY, nombre text NOT NULL, correo text NOT NULL UNIQUE,
    clave text NOT NULL, rol text NOT NULL CHECK (rol IN ('miembro','empleado','administrador')),
    activo boolean NOT NULL DEFAULT true, verificado boolean NOT NULL DEFAULT false,
    creado timestamptz NOT NULL DEFAULT now(), actualizado timestamptz NOT NULL DEFAULT now(),
    preferencias jsonb NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS campusia.sesiones (
    hash text PRIMARY KEY, usuario uuid NOT NULL REFERENCES campusia.usuarios(id) ON DELETE CASCADE,
    vence timestamptz NOT NULL, limite timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sesiones_usuario ON campusia.sesiones(usuario);
CREATE TABLE IF NOT EXISTS campusia.intentos (
    clave text PRIMARY KEY, inicio timestamptz NOT NULL, cantidad integer NOT NULL
);
CREATE TABLE IF NOT EXISTS campusia.favoritos (
    usuario uuid NOT NULL REFERENCES campusia.usuarios(id) ON DELETE CASCADE,
    ficha text NOT NULL, creado timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(usuario,ficha)
);
CREATE TABLE IF NOT EXISTS campusia.recorridos (
    usuario uuid NOT NULL REFERENCES campusia.usuarios(id) ON DELETE CASCADE,
    origen bigint NOT NULL REFERENCES public.ubicaciones_uns(fid),
    destino bigint NOT NULL REFERENCES public.ubicaciones_uns(fid),
    usado timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(usuario,origen,destino)
);
CREATE TABLE IF NOT EXISTS campusia.avisos (
    id uuid PRIMARY KEY, titulo text NOT NULL, descripcion text NOT NULL,
    categoria text NOT NULL CHECK (categoria IN ('evento','mantenimiento','comunicado','importante')),
    fid bigint REFERENCES public.ubicaciones_uns(fid), autor uuid NOT NULL REFERENCES campusia.usuarios(id),
    creado timestamptz NOT NULL DEFAULT now(), publicado timestamptz,
    inicio timestamptz NOT NULL, vence timestamptz,
    estado text NOT NULL CHECK (estado IN ('borrador','publicado','retirado')),
    prueba boolean NOT NULL DEFAULT false, importancia integer NOT NULL DEFAULT 0 CHECK (importancia BETWEEN 0 AND 2),
    CHECK (vence IS NULL OR vence > inicio)
);
CREATE INDEX IF NOT EXISTS avisos_publicos ON campusia.avisos(estado,inicio,vence);
CREATE TABLE IF NOT EXISTS campusia.auditoria (
    id uuid PRIMARY KEY, autor uuid NOT NULL REFERENCES campusia.usuarios(id),
    operacion text NOT NULL, objeto text NOT NULL, fecha timestamptz NOT NULL DEFAULT now()
);
DO $$
BEGIN
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO uns_campusia_writer', current_database());
END
$$;
GRANT USAGE ON SCHEMA campusia, public TO uns_campusia_writer;
GRANT SELECT, INSERT, UPDATE ON campusia.usuarios, campusia.avisos TO uns_campusia_writer;
GRANT SELECT, INSERT, UPDATE, DELETE ON campusia.sesiones, campusia.intentos, campusia.favoritos, campusia.recorridos TO uns_campusia_writer;
GRANT SELECT, INSERT ON campusia.auditoria TO uns_campusia_writer;
GRANT SELECT ON public.ubicaciones_uns, public.ubicaciones_red_uns, public.edificios_uns,
    public.edificios_ubicaciones_uns,
    public.pisos_uns, public.ambientes_uns TO uns_campusia_writer;
GRANT UPDATE (descripcion, referencia) ON public.ubicaciones_uns TO uns_campusia_writer;
COMMIT;
