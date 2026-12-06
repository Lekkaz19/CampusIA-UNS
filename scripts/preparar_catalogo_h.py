"""Exporta el catálogo geográfico y prepara SQL portable para una base nueva."""
import argparse
import re
from pathlib import Path
import subprocess

TABLES = set("""
accesos_uns alias_lugares ambientes_uns caminos_uns categorias_uns edificios_ubicaciones_uns
edificios_uns pisos_uns red_aristas_uns red_nodos_uns ubicaciones_red_uns ubicaciones_uns
""".split())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--pg-bin', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--geometry-schema', choices=('public', 'extensions'), default='extensions')
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    archive = args.output / 'catalogo-validacion.backup'
    with archive.open('xb') as output:
        subprocess.run([args.pg_bin / 'pg_dump', '-h', '127.0.0.1', '-U', 'postgres',
                        '-d', 'uns_campusia_dev', '-Fc', '--schema=public', '--no-owner', '--no-privileges',
                        '--exclude-table=public.respaldo_nombres_caminos',
                        '--exclude-table=public.spatial_ref_sys'], stdout=output, check=True)
    restore = args.pg_bin / 'pg_restore'
    index = subprocess.check_output([restore, '--list', archive]).decode('utf8')
    data = re.findall(r'^\d+; \d+ \d+ TABLE DATA (\w+) (\w+) ', index, re.M)
    if len(data) != len(TABLES) or set(data) != {('public', table) for table in TABLES}:
        raise SystemExit('El contenido no coincide con la lista autorizada. No se preparó el SQL.')
    (args.output / 'catalogo-toc.txt').write_text(index, encoding='utf8')
    script = subprocess.check_output([restore, '--no-owner', '--no-privileges', '--file=-', archive]).decode('utf8')
    script = script.replace('\r\n', '\n')
    script = re.sub(r'^CREATE SCHEMA public;', '-- El esquema public ya existe en el destino.', script, flags=re.M)
    script = re.sub(r'^COMMENT ON SCHEMA public IS .*;$', '', script, flags=re.M)
    script = re.sub(r'\bpublic\.geometry\b', args.geometry_schema + '.geometry', script)
    with (args.output / 'catalogo.sql').open('x', encoding='utf8', newline='\n') as output:
        output.write(script)


if __name__ == '__main__':
    main()

