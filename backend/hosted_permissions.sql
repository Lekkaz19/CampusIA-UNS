\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE
    client text;
    relation regclass;
BEGIN
    IF current_database() = 'uns_campusia_dev' THEN
        RAISE EXCEPTION 'Este archivo se utiliza exclusivamente en la base independiente';
    END IF;
    FOREACH client IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
        IF to_regrole(client) IS NOT NULL THEN
            EXECUTE format('REVOKE ALL ON SCHEMA campusia FROM %I', client);
            EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA campusia FROM %I', client);
            EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA campusia FROM %I', client);
            FOR relation IN SELECT oid::regclass FROM pg_class
                WHERE relnamespace = 'public'::regnamespace AND relname IN (
                    'ubicaciones_uns','caminos_uns','categorias_uns','alias_lugares','accesos_uns',
                    'edificios_uns','edificios_ubicaciones_uns','pisos_uns','ambientes_uns',
                    'red_aristas_uns','red_nodos_uns','ubicaciones_red_uns','v_ruta_puerta1_episi')
            LOOP
                EXECUTE format('REVOKE ALL ON TABLE %s FROM %I', relation, client);
            END LOOP;
            EXECUTE format('REVOKE EXECUTE ON FUNCTION public.ruta_entre_ubicaciones(bigint,bigint) FROM %I', client);
        END IF;
    END LOOP;
END
$$;
REVOKE ALL ON SCHEMA campusia FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA campusia FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.ruta_entre_ubicaciones(bigint,bigint) FROM PUBLIC;
ALTER FUNCTION public.ruta_entre_ubicaciones(bigint,bigint) SET search_path TO pg_catalog, public, extensions;
GRANT USAGE ON SCHEMA public, extensions TO uns_campusia_api, uns_campusia_writer;
GRANT SELECT ON public.ubicaciones_uns, public.caminos_uns, public.categorias_uns,
    public.alias_lugares, public.accesos_uns, public.edificios_uns, public.edificios_ubicaciones_uns,
    public.pisos_uns, public.ambientes_uns, public.red_aristas_uns, public.red_nodos_uns,
    public.ubicaciones_red_uns TO uns_campusia_api;
GRANT EXECUTE ON FUNCTION public.ruta_entre_ubicaciones(bigint,bigint) TO uns_campusia_api;
REVOKE SELECT ON campusia.avisos_proximidad_prueba FROM uns_campusia_api;
COMMIT;
