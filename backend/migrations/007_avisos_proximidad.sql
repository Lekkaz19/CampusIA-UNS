BEGIN;
-- Amplía la vista pública existente sin conceder acceso a borradores,
-- publicaciones de prueba ni a la tabla de gestión.
CREATE OR REPLACE VIEW campusia.avisos_vigentes AS
SELECT id,titulo,categoria,fid,publicado,descripcion,importancia,inicio,vence
FROM campusia.avisos
WHERE estado='publicado' AND NOT prueba AND inicio<=now() AND (vence IS NULL OR vence>now());
CREATE OR REPLACE VIEW campusia.avisos_proximidad_prueba AS
SELECT id,titulo,categoria,fid,publicado,descripcion,importancia,inicio,vence
FROM campusia.avisos
WHERE estado='publicado' AND prueba AND fid IS NOT NULL
  AND inicio<=now() AND (vence IS NULL OR vence>now());
GRANT SELECT ON campusia.avisos_proximidad_prueba TO uns_campusia_api;
COMMIT;
