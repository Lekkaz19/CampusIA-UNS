BEGIN;
ALTER TABLE campusia.recorridos ADD COLUMN IF NOT EXISTS distancia_m double precision;
ALTER TABLE campusia.recorridos ADD COLUMN IF NOT EXISTS tipo text NOT NULL DEFAULT 'consulta' CHECK (tipo IN ('consulta','vista_previa'));
CREATE TABLE IF NOT EXISTS campusia.recientes (
  usuario uuid NOT NULL REFERENCES campusia.usuarios(id) ON DELETE CASCADE,
  ficha text NOT NULL,
  consultado timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(usuario,ficha)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON campusia.recientes TO uns_campusia_writer;
COMMIT;
