BEGIN;
CREATE OR REPLACE VIEW campusia.avisos_vigentes AS
SELECT id,titulo,categoria,fid,publicado FROM campusia.avisos
WHERE estado='publicado' AND NOT prueba AND inicio<=now() AND (vence IS NULL OR vence>now());
GRANT USAGE ON SCHEMA campusia TO uns_campusia_api;
GRANT SELECT ON campusia.avisos_vigentes TO uns_campusia_api;
COMMIT;
