"""Inventario de CampusIA desde la raíz. Los directorios privados se miden sin leer archivos."""
import ast
from collections import Counter, defaultdict
import csv
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import subprocess
import sys

OUT = Path('documentacion/h61')
BASE = '07b982ed6f7c73d94920a14838d9ebdac5067e23'
LANG = {'.tsx': 'TSX', '.ts': 'TypeScript', '.py': 'Python', '.sql': 'SQL',
        '.ps1': 'PowerShell', '.mjs': 'JavaScript', '.html': 'HTML'}
OPAQUE = {'.git', 'node_modules', '.venv', '.expo', '.pytest_cache', 'dist', 'credentials',
          'database', 'ProjectoAppMovil', '__pycache__'}


def git(*args):
    return subprocess.check_output(['git', '-c', 'core.quotePath=false', *args], encoding='utf8').strip()


def table(path, fields, rows):
    with path.open('w', encoding='utf-8-sig', newline='') as handle:
        writer = csv.writer(handle)
        writer.writerow(fields)
        writer.writerows(rows)


def category(path):
    p = path.as_posix()
    if 'evaluar_' in p or '/corpus' in p or 'mimi_neuronal_g1' in p:
        return 'E'
    if path.parts[0] == 'documentacion' or 'migrations/' in p:
        return 'G'
    if path.name.endswith('.html'):
        return 'I'
    if path.parts[0] in ('app', 'src', 'backend') and path.suffix in LANG:
        return 'B'
    return 'A'


def import_targets(path, text, own):
    found = set()
    if path.suffix in ('.ts', '.tsx'):
        parents = re.findall(r"""(?:from\s*|import\s*|import\(\s*|require\(\s*)['"](\.[^'"]+)['"]""", text)
        for parent in parents:
            base = os.path.normpath(path.parent / parent).replace('\\', '/')
            matches = (base, base + '.ts', base + '.tsx', base+'/index.ts', base+'/index.tsx')
            found.update(item for item in matches if item in own)
    elif path.suffix == '.py':
        for node in ast.walk(ast.parse(text)):
            if isinstance(node, ast.ImportFrom):
                folder = path.parts[:len(path.parts)-node.level] if node.level else ()
                prefix = (*folder, *(node.module or '').split('.'))
                names = [Path(*prefix), *(Path(*prefix, item.name) for item in node.names)]
            elif isinstance(node, ast.Import):
                names = [Path(*item.name.split('.')) for item in node.names]
            else:
                continue
            for name in names:
                found.update(item for item in (name.as_posix()+'.py', (name/'__init__.py').as_posix())
                             if item in own and not item.endswith('/__init__.py'))
    return sorted(found - {path.as_posix()})


def cycles(edges):
    def reach(start):
        visited, pending = set(), list(edges.get(start, ()))
        while pending:
            node = pending.pop()
            if node not in visited:
                visited.add(node)
                pending.extend(edges.get(node, ()))
        return visited
    groups = {tuple(sorted({start} | {item for item in reach(start) if start in reach(item)}))
              for start in edges if start in reach(start)}
    return sorted(groups)


def main():
    own = set(git('ls-files').splitlines())
    loose = set(git('ls-files', '--others', '--exclude-standard').splitlines())
    ignored = defaultdict(lambda: [0, 0, 0])
    local_rows = []
    endpoints, edges, functions = [], {}, []
    language = defaultdict(lambda: {'archivos': 0, 'lineas_fisicas': 0, 'bytes': 0})
    images, groups = defaultdict(list), Counter()
    assets = Counter()
    accessible = set()
    components, screens = [], []
    for path in sorted(map(Path, own | {p for p in loose if not p.startswith(OUT.as_posix()+'/')})):
        if not path.is_file() or path.as_posix().startswith(OUT.as_posix()+'/'):
            continue
        name = path.as_posix()
        if path.parts[0] in ('credentials', 'dist'):
            raise RuntimeError('Archivo privado en el inventario candidato.')
        size = path.stat().st_size
        status = 'versionado' if name in own else 'local sin seguimiento'
        local_rows.append((name, status, category(path), size, 1, 'archivo'))
        groups[path.parts[0] if len(path.parts)>1 else '(raíz)'] += 1
        if name not in own:
            continue
        accessible.add(name)
        if path.parts[0] == 'assets':
            images[sha256(path.read_bytes()).hexdigest()].append(name)
            assets['archivos'] += 1
            assets['bytes'] += size
        if path.suffix not in LANG:
            continue
        raw = path.read_text(encoding='utf-8-sig')
        bucket = language[LANG[path.suffix]]
        bucket['archivos'] += 1
        bucket['lineas_fisicas'] += len(raw.splitlines())
        bucket['bytes'] += size
        edges[name] = import_targets(path, raw, own)
        if path.suffix == '.tsx':
            if path.parts[0]=='app' and path.stem != '_layout':
                screens.append(name)
            components.extend((name, component) for component in re.findall(
                r'(?:export\s+(?:default\s+)?)?function\s+([A-Z]\w*)\s*\(', raw))
        if path.suffix == '.py':
            for node in ast.walk(ast.parse(raw)):
                if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    functions.append((node.end_lineno-node.lineno+1, name, node.name))
                    for dec in node.decorator_list:
                        if (isinstance(dec, ast.Call) and isinstance(dec.func, ast.Attribute)
                                and dec.func.attr in ('get','post','put','patch','delete')
                                and dec.args and isinstance(dec.args[0], ast.Constant)):
                            endpoints.append((dec.func.attr.upper(), dec.args[0].value, name, node.name))
    model_count, model_bytes = 0, 0
    for root, dirs, files in os.walk('.', followlinks=False):
        current = Path(root)
        dirs[:] = [d for d in dirs if not (current/d).is_symlink()]
        parts = current.parts
        opaque = next((i for i, directory in enumerate(parts) if directory in OPAQUE), None)
        private = current.parts and current.parts[0] == 'credentials'
        if opaque is not None and (current.parts[0] in ('dist', 'database', 'ProjectoAppMovil')) and len(parts) >= 2:
            key = '/'.join(parts[:2])
        else:
            key = '/'.join(parts[:opaque+1]) if opaque is not None else current.as_posix()
        if opaque is not None:
            ignored[key][2] += 1
        for filename in files:
            path = current / filename
            if path.as_posix() in accessible or path.as_posix() in loose or path.as_posix().startswith(OUT.as_posix()+'/'):
                continue
            try:
                size = path.stat().st_size
            except OSError:
                continue
            bucket = key if opaque is not None else ('archivos privados (nombre omitido)' if filename.startswith('.env') else path.as_posix())
            ignored[bucket][0] += 1
            ignored[bucket][1] += size
            if not private and path.suffix.lower() in ('.gguf', '.onnx', '.safetensors') and 'node_modules' not in parts and '.venv' not in parts:
                model_count += 1
                model_bytes += size
    for key, (count, size, dirs) in sorted(ignored.items()):
        if not count:
            continue
        tag = 'H' if key in ('credentials', '.git', 'archivos privados (nombre omitido)') or 'respaldo' in key or 'backup' in key else (
            'I' if key.startswith(('database', 'ProjectoAppMovil')) else 'F')
        if key == 'database':
            tag = 'H'
        elif key.startswith(('documentacion/', 'ProjectoAppMovil')) or key.endswith('.html'):
            tag = 'G'
        elif key.startswith('dist/mimi-local'):
            tag = 'E'
        elif key.startswith(('scripts/', 'backend/')) and '__pycache__' not in key and key.endswith('.py'):
            tag = 'I'
        local_rows.append((key, 'local excluido', tag, size, count, f'grupo ({dirs} directorios)'))
    deps = json.loads(Path('package.json').read_text(encoding='utf8'))
    tests = subprocess.check_output([sys.executable, '-m', 'pytest', 'backend/tests', '--collect-only', '-q'],
                                    encoding='utf8', errors='replace')
    collected = sum(line.startswith('backend/tests/') and '::' in line for line in tests.splitlines())
    collected_versioned = sum(line.split('::')[0] in accessible for line in tests.splitlines()
                              if line.startswith('backend/tests/') and '::' in line)
    result = {'referencia_desplegada': BASE, 'revision_local': git('rev-parse','HEAD'),
              'archivos_versionados': len(accessible), 'versionados_en_referencia': len(git('ls-tree','-r','--name-only',BASE).splitlines()),
              'directorios_versionados_sin_raiz': len({folder.as_posix() for name in accessible for folder in Path(name).parents if folder != Path('.')}),
              'directorios_locales_excluidos': sum(value[2] for value in ignored.values()),
              'por_area_incluye_local_no_ignorado': dict(groups), 'codigo': dict(language), 'recursos_assets': dict(assets),
              'codigo_total': {key: sum(value[key] for value in language.values())
                               for key in ('archivos', 'lineas_fisicas', 'bytes')},
              'componentes_tsx_funciones_nombradas': len(components), 'archivos_src_components':
                  sum(name.startswith('src/components/') for name in accessible),
              'pantallas_expo_sin_layout': len(screens), 'listado_pantallas': screens,
              'modulos_python_backend_sin_tests': sum(name.startswith('backend/') and '/tests/' not in name and name.endswith('.py') for name in accessible),
              'endpoints_http_backend': sum(item[2].startswith('backend/') for item in endpoints),
              'endpoints_http_herramientas': sum(item[2].startswith('scripts/') for item in endpoints),
              'dependencias_npm_directas': len(deps['dependencies']), 'dependencias_npm_dev': len(deps['devDependencies']),
              'dependencias_python_directas': sum(bool(line.strip()) and not line.startswith(('#','-')) for line in Path('backend/requirements.txt').read_text().splitlines()),
              'pruebas_pytest_colectadas': collected, 'pruebas_en_archivos_versionados': collected_versioned,
              'modelos_locales': {'archivos':model_count,'bytes':model_bytes},
              'generados_dist': {'archivos':sum(v[0] for k,v in ignored.items() if k=='dist' or k.startswith('dist/')),
                                 'bytes':sum(v[1] for k,v in ignored.items() if k=='dist' or k.startswith('dist/'))},
              'duplicados_binarios_assets': {'grupos':sum(len(v)>1 for v in images.values()),
                                             'archivos':sum(len(v) for v in images.values() if len(v)>1)}}
    evidence = {'imports': edges, 'ciclos_estaticos_incluye_perezosos': cycles(edges), 'endpoints': sorted(endpoints),
                'funciones_python_mas_largas': sorted(functions, reverse=True)[:20],
                'duplicados_binarios_assets': [v for v in images.values() if len(v)>1], 'componentes': components}
    table(OUT/'inventario_archivos.csv', ['ruta','estado_git','clasificacion','bytes','archivos','alcance'], sorted(local_rows))
    for name,data in [('metricas_base.json',result),('evidencia_estatica.json',evidence)]:
        (OUT/name).write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n', encoding='utf8')


if __name__ == '__main__':
    main()
