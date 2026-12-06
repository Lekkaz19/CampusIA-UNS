BEGIN;
CREATE TABLE IF NOT EXISTS campusia.recorridos_gps (
    usuario uuid NOT NULL REFERENCES campusia.usuarios(id) ON DELETE CASCADE,
    destino bigint NOT NULL REFERENCES public.ubicaciones_uns(fid),
    usado timestamptz NOT NULL DEFAULT now(),
    distancia_m integer NOT NULL CHECK (distancia_m BETWEEN 0 AND 20000 AND distancia_m % 10 = 0),
    PRIMARY KEY (usuario, destino)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON campusia.recorridos_gps TO uns_campusia_writer;
COMMIT;
