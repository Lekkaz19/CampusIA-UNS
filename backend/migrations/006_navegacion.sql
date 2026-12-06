BEGIN;
CREATE TABLE IF NOT EXISTS campusia.navegaciones (
    usuario uuid NOT NULL REFERENCES campusia.usuarios(id) ON DELETE CASCADE,
    id uuid NOT NULL,
    destino bigint NOT NULL REFERENCES public.ubicaciones_uns(fid),
    inicio timestamptz NOT NULL DEFAULT now(),
    fin timestamptz,
    estado text NOT NULL DEFAULT 'iniciada' CHECK (estado IN ('iniciada','llegada_aproximada','finalizada','cancelada')),
    segundos_activos integer CHECK (segundos_activos BETWEEN 0 AND 43200),
    distancia_aprox_m integer CHECK (distancia_aprox_m BETWEEN 0 AND 60000 AND distancia_aprox_m % 10 = 0),
    recalculos integer CHECK (recalculos BETWEEN 0 AND 3600),
    PRIMARY KEY (usuario,id),
    CHECK ((estado='iniciada') = (fin IS NULL))
);
GRANT SELECT, INSERT, UPDATE ON campusia.navegaciones TO uns_campusia_writer;
CREATE INDEX IF NOT EXISTS navegaciones_historial ON campusia.navegaciones(usuario,inicio DESC);
COMMIT;
