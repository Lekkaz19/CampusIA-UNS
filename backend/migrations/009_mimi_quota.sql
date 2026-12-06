BEGIN;
CREATE TABLE IF NOT EXISTS campusia.mimi_intentos (
    id uuid PRIMARY KEY,
    instante timestamptz NOT NULL,
    cuenta text CHECK (cuenta IS NULL OR cuenta ~ '^[a-f0-9]{64}$'),
    vence_reserva timestamptz
);
CREATE INDEX IF NOT EXISTS mimi_intentos_instante ON campusia.mimi_intentos (instante);
CREATE INDEX IF NOT EXISTS mimi_intentos_cuenta_instante ON campusia.mimi_intentos (cuenta, instante);
ALTER TABLE campusia.mimi_intentos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON campusia.mimi_intentos FROM PUBLIC;
DO $$
DECLARE
    actor text;
BEGIN
    FOREACH actor IN ARRAY ARRAY['anon', 'authenticated', 'service_role', 'uns_campusia_api'] LOOP
        IF to_regrole(actor) IS NOT NULL THEN
            EXECUTE format('REVOKE ALL ON campusia.mimi_intentos FROM %I', actor);
        END IF;
    END LOOP;
END
$$;
DROP POLICY IF EXISTS mimi_writer ON campusia.mimi_intentos;
CREATE POLICY mimi_writer ON campusia.mimi_intentos TO uns_campusia_writer USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE (vence_reserva) ON campusia.mimi_intentos TO uns_campusia_writer;
COMMIT;
