"""Consulta metadatos y huellas cartográficas sin leer registros privados."""

import json
import os
from pathlib import Path

from psycopg import connect
from psycopg.rows import dict_row

from backend.core.config import Settings

GEO = ['caminos_uns', 'ubicaciones_uns', 'red_aristas_uns', 'red_nodos_uns', 'ubicaciones_red_uns']


def audit(db):
    fetch = lambda query, params=None: db.execute(query, params).fetchall()
    return {
        'conexion': fetch("""SELECT current_setting('server_version') AS pg, current_user AS rol,
                           (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS ssl""")[0],
        'extensiones': fetch("""SELECT e.extname,e.extversion,n.nspname FROM pg_extension e
                                 JOIN pg_namespace n ON n.oid=e.extnamespace
                                 WHERE e.extname IN ('postgis','pgrouting') ORDER BY e.extname"""),
        'columnas': fetch("""SELECT c.relname,a.attname,format_type(a.atttypid,a.atttypmod) AS tipo,
                               a.attnotnull,a.attidentity
            FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid
            WHERE n.nspname='public' AND c.relname=ANY(%s) AND a.attnum>0 AND NOT a.attisdropped
            ORDER BY c.relname,a.attnum""", (GEO,)),
        'restricciones': fetch("""SELECT c.relname,k.contype,pg_get_constraintdef(k.oid) AS definicion
            FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE n.nspname='public' AND (c.relname=ANY(%s) OR k.confrelid IN (
                SELECT oid FROM pg_class WHERE relnamespace='public'::regnamespace AND relname=ANY(%s)))
            ORDER BY c.relname,k.contype,definicion""", (GEO, GEO)),
        'indices': fetch("""SELECT tablename,indexdef FROM pg_indexes WHERE schemaname='public'
                             AND tablename=ANY(%s) ORDER BY tablename,indexdef""", (GEO,)),
        'funciones': fetch("""SELECT n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) AS argumentos,
                    p.prosecdef,p.proconfig,has_function_privilege(p.oid,'EXECUTE') AS ejecutable,
                    md5(p.prosrc) AS cuerpo
            FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
            WHERE p.proname IN ('ruta_entre_ubicaciones','pgr_dijkstra','pgr_withpoints','pgr_connectedcomponents',
               'st_geomfromgeojson','st_dumppoints','st_dumpsegments','st_transform')
               AND n.nspname IN ('public','extensions')
            ORDER BY p.proname,argumentos"""),
        'vistas': fetch("""SELECT DISTINCT vn.nspname,v.relname
            FROM pg_depend d JOIN pg_rewrite r ON r.oid=d.objid
            JOIN pg_class v ON v.oid=r.ev_class JOIN pg_namespace vn ON vn.oid=v.relnamespace
            JOIN pg_class t ON t.oid=d.refobjid
            WHERE d.classid='pg_rewrite'::regclass AND t.relnamespace='public'::regnamespace AND t.relname=ANY(%s)
            ORDER BY vn.nspname,v.relname""", (GEO,)),
        'acceso': fetch("""SELECT n.nspname,c.relname,c.relrowsecurity,
                 has_table_privilege(c.oid,'SELECT') AS lectura,
                 has_table_privilege(c.oid,'INSERT,UPDATE,DELETE') AS escritura,
                 ARRAY(SELECT x.rolname FROM pg_roles x WHERE x.rolname IN ('anon','authenticated')
                 AND has_schema_privilege(x.oid,n.oid,'USAGE')
                 AND has_table_privilege(x.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE') ORDER BY x.rolname) AS api_publica
            FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE c.relkind IN ('r','p','v') AND (n.nspname='campusia' OR
                (n.nspname='public' AND c.relname=ANY(%s))) ORDER BY n.nspname,c.relname""", (GEO,)),
    }


def fingerprints(db):
    return db.execute("""
        SELECT (SELECT count(*) FROM public.caminos_uns) AS caminos,
               (SELECT count(*) FROM public.ubicaciones_uns) AS referencias,
               (SELECT count(*) FROM public.red_aristas_uns) AS aristas,
               (SELECT count(*) FROM public.red_nodos_uns) AS nodos,
               (SELECT count(*) FROM public.ubicaciones_red_uns) AS enlaces,
               (SELECT md5(string_agg(id||':'||encode(ST_AsEWKB(geom),'hex')||':'||
                   source||':'||target||':'||cost||':'||reverse_cost, ',' ORDER BY id)) FROM public.red_aristas_uns) AS aristas_md5,
               (SELECT md5(string_agg(id||':'||encode(ST_AsEWKB(geom),'hex'), ',' ORDER BY id))
                   FROM public.red_nodos_uns) AS nodos_md5
        """).fetchone()


if __name__ == '__main__':
    root = Path(os.environ['CAMPUSIA_AUDIT_DIR'])
    result = {}
    for label, configured, base in (
        ('local', None, None),
        ('lector', 'CAMPUSIA_READER_PASSWORD', 'uns_campusia_api'),
        ('escritor', 'CAMPUSIA_WRITER_PASSWORD', 'uns_campusia_writer'),
    ):
        if label == 'local':
            params = {'conninfo': Settings.load().conninfo}
        else:
            params = dict(host='aws-0-sa-east-1.pooler.supabase.com', port=5432, dbname='postgres',
                          user=base + '.bjchfcpknqhzvzkihgjt', password=os.environ[configured],
                          sslmode='verify-full', sslrootcert=os.environ['CAMPUSIA_AUDIT_CERT'], connect_timeout=8)
        with connect(**params, row_factory=dict_row) as db:
            db.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
            db.execute('SET LOCAL search_path=pg_catalog,public,extensions')
            result[label] = audit(db)
            if label != 'escritor':
                result[label]['grafo'] = fingerprints(db)
    (root / 'auditoria.json').write_text(json.dumps(result, indent=2), encoding='utf8')
    for label, info in result.items():
        print(label, info['conexion'], info['extensiones'], info.get('grafo'))
