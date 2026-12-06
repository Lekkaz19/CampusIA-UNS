\set ON_ERROR_STOP on
-- Aplica únicamente en el proyecto Supabase independiente después de hosted_permissions.sql.
BEGIN;
DO $$
DECLARE t text;
BEGIN
 IF current_database() <> 'postgres' OR to_regclass('public.red_aristas_uns') IS NULL
 OR to_regclass('campusia.usuarios') IS NULL OR to_regrole('uns_campusia_api') IS NULL THEN
  RAISE EXCEPTION 'Destino de CampusIA sin verificar';
 END IF;
 FOREACH t IN ARRAY ARRAY['accesos_uns','alias_lugares','ambientes_uns','caminos_uns','categorias_uns',
  'edificios_ubicaciones_uns','edificios_uns','pisos_uns','red_aristas_uns','red_nodos_uns','ubicaciones_red_uns','ubicaciones_uns']
 LOOP
  EXECUTE format('CREATE POLICY campusia_lectura_api ON public.%I FOR SELECT TO uns_campusia_api USING (true)',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['ubicaciones_uns','ubicaciones_red_uns','edificios_uns','edificios_ubicaciones_uns','pisos_uns','ambientes_uns']
 LOOP
  EXECUTE format('CREATE POLICY campusia_lectura_gestion ON public.%I FOR SELECT TO uns_campusia_writer USING (true)',t);
 END LOOP;
END $$;
CREATE POLICY campusia_edicion_texto ON public.ubicaciones_uns FOR UPDATE TO uns_campusia_writer USING (true) WITH CHECK (true);
COMMIT;
