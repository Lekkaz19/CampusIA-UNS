"""Genera importación revisable. No conecta a PostgreSQL."""
from datetime import datetime, timezone
from pathlib import Path
import sqlite3
from uuid import NAMESPACE_URL, uuid5

from scripts.evaluar_mimi_h5 import QUOTA


def main():
    output = QUOTA.with_name('importar-cuota-mimi.sql')
    with sqlite3.connect(QUOTA.resolve().as_uri() + '?mode=ro', uri=True) as source:
        rows = source.execute('SELECT rowid, at FROM attempts ORDER BY rowid').fetchall()
    with output.open('w', encoding='ascii') as sql:
        sql.write('BEGIN;\nSELECT pg_advisory_xact_lock(119677154, 51);\n')
        for number, stamp in rows:
            key = uuid5(NAMESPACE_URL, f'uns-campusia/mimi/{number}/{stamp:.6f}')
            instant = datetime.fromtimestamp(stamp, timezone.utc).isoformat()
            sql.write('INSERT INTO campusia.mimi_intentos (id, instante) '
                      f"VALUES ('{key}', '{instant}') ON CONFLICT (id) DO NOTHING;\n")
        sql.write('COMMIT;\n')
    print(f'{len(rows)} intentos preparados en {output}')


if __name__ == '__main__':
    main()
