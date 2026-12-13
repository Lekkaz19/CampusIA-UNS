"""Respalda y ensaya la restauración de la geometría alojada sin tocar tablas persistentes."""
import hashlib
import json
import os
from pathlib import Path

from psycopg import connect, sql
from psycopg.conninfo import conninfo_to_dict
from psycopg.rows import dict_row

from backend.core.config import Settings

TABLES = {
    'caminos_uns': ('id', 'geom', 'fid', 'nombre', 'tipo', 'accesible'),
    'red_nodos_uns': ('id', 'geom'),
    'red_aristas_uns': ('id', 'geom', 'source', 'target', 'cost', 'reverse_cost'),
    'ubicaciones_red_uns': ('ubicacion_id', 'nodo_id', 'distancia_nodo_m', 'distancia_camino_m'),
    'ubicaciones_uns': ('fid', 'geom'),
}


def checksum(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def capture(root):
    config = dict(host='aws-0-sa-east-1.pooler.supabase.com', port=5432, dbname='postgres',
                  user='uns_campusia_api.bjchfcpknqhzvzkihgjt', password=os.environ['CAMPUSIA_READER_PASSWORD'],
                  sslmode='verify-full', sslrootcert=os.environ['CAMPUSIA_AUDIT_CERT'], connect_timeout=8)
    manifest = {}
    with connect(**config, row_factory=dict_row) as db:
        db.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
        for table, columns in TABLES.items():
            values = sql.SQL(',').join(map(sql.Identifier, columns))
            relation = sql.Identifier('public', table)
            path = root / (table + '.csv')
            query = sql.SQL('COPY (SELECT {} FROM {} ORDER BY {}) TO STDOUT WITH (FORMAT CSV)').format(
                values, relation, sql.Identifier(columns[0]))
            with db.cursor().copy(query) as copy, path.open('xb') as output:
                for block in copy:
                    output.write(block)
            count = db.execute(sql.SQL('SELECT count(*) FROM {}').format(relation)).fetchone()['count']
            manifest[table] = {'sha256': checksum(path), 'rows': count, 'columns': columns}
    with (root / 'manifiesto.json').open('x', encoding='utf8') as output:
        json.dump(manifest, output, indent=2)
    return manifest


def rehearse(root, manifest):
    """Importa copias tipadas a pg_temp y compara aristas, nodos y costos contra el respaldo."""
    settings = Settings.load()
    local = conninfo_to_dict(settings.conninfo)
    if settings.environment != 'development' or local.get('host') not in ('127.0.0.1', 'localhost', '::1'):
        raise RuntimeError('El ensayo requiere PostgreSQL local.')
    with connect(settings.conninfo) as db:
        db.execute('SET TRANSACTION READ WRITE')
        for table, columns in TABLES.items():
            expected = manifest[table]
            path = root / (table + '.csv')
            if checksum(path) != expected['sha256'] or tuple(expected['columns']) != columns:
                raise RuntimeError(f'Respaldo alterado: {table}')
            values = sql.SQL(',').join(map(sql.Identifier, columns))
            name = sql.Identifier(table)
            temporary = sql.Identifier('pg_temp', table)
            db.execute(sql.SQL('CREATE TEMP TABLE {} ON COMMIT DROP AS SELECT {} FROM {} WITH NO DATA').format(
                name, values, sql.Identifier('public', table)))
            with db.cursor().copy(sql.SQL('COPY {} ({}) FROM STDIN WITH (FORMAT CSV)').format(temporary, values)) as copy:
                copy.write(path.read_bytes())
            count = db.execute(sql.SQL('SELECT count(*) FROM {}').format(temporary)).fetchone()[0]
            if count != expected['rows']:
                raise RuntimeError(f'Conteo incorrecto: {table}')
            query = sql.SQL('COPY (SELECT {} FROM {} ORDER BY {}) TO STDOUT WITH (FORMAT CSV)').format(
                values, temporary, sql.Identifier(columns[0]))
            with db.cursor().copy(query) as copy:
                restored = b''.join(copy)
            if hashlib.sha256(restored).hexdigest() != expected['sha256']:
                raise RuntimeError(f'Restauración no idéntica: {table}')
        db.rollback()


if __name__ == '__main__':
    folder = Path(os.environ['CAMPUSIA_AUDIT_DIR'])
    result = capture(folder)
    rehearse(folder, result)
    for table, entry in result.items():
        print(table, entry['rows'], entry['sha256'])
    print('Cinco copias restauradas en tablas temporales con coincidencia byte a byte.')
