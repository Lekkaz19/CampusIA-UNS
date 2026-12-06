"""Genera métricas comparables desde la raíz, preservando la medición H.6.1."""
import argparse
from collections import Counter
import csv
import importlib.util
import json
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'documentacion/h62'
REFERENCE = '03b4566a986bd7d180248b46be9b4645f4bb85eb'
SOURCE = {'.tsx', '.ts', '.py', '.sql', '.ps1', '.mjs', '.html'}


def legacy_module():
    spec = importlib.util.spec_from_file_location('medir_h61', OUT.parent / 'h61/medir_h61.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def git(*arguments):
    return subprocess.check_output(['git', '-c', 'core.quotePath=false', *arguments], text=True, encoding='utf8').strip()


def source_groups(root, files):
    totals = {}
    for name in files:
        path = root / name
        if path.suffix not in SOURCE or name.startswith(('documentacion/h61/', 'documentacion/h62/')):
            continue
        if name.startswith(('app/', 'src/')):
            area = 'cliente'
        elif name.startswith('backend/tests/'):
            area = 'pruebas_python'
        elif name.startswith('backend/'):
            area = 'backend_y_sql'
        elif name.startswith('scripts/evaluacion/') or name.startswith(('scripts/evaluar_', 'scripts/corpus_')):
            area = 'evaluacion_y_delegadores'
        else:
            area = 'otras_herramientas'
        values = totals.setdefault(area, {'archivos':0, 'lineas':0, 'bytes':0})
        values['archivos'] += 1
        values['lineas'] += len(path.read_text(encoding='utf-8-sig').splitlines())
        values['bytes'] += path.stat().st_size
    return totals


def measure():
    parser = argparse.ArgumentParser()
    parser.add_argument('--candidato', default='HEAD')
    parser.add_argument('--rendimiento', type=Path)
    parser.add_argument('--base-directorio', type=Path)
    args = parser.parse_args()

    original = legacy_module()
    original.OUT = Path('dist/fase-h/medicion-h62')
    original.OUT.mkdir(parents=True, exist_ok=True)
    original.BASE = REFERENCE
    original.git = lambda *commands: '\n'.join(
        line for line in git(*commands).splitlines()
        if not line.startswith(('documentacion/h61/', 'documentacion/h62/'))
    ) if commands[0] == 'ls-files' else git(*commands)
    original.main()

    counts = json.loads((original.OUT/'metricas_base.json').read_text(encoding='utf8'))
    graph = json.loads((original.OUT/'evidencia_estatica.json').read_text(encoding='utf8'))
    files = git('ls-tree', '-r', '--name-only', args.candidato).splitlines()
    counts['referencia_desplegada'] = '07b982ed6f7c73d94920a14838d9ebdac5067e23'
    counts['referencia_funcional_local'] = REFERENCE
    counts['archivos_versionados_con_auditorias'] = len(files)
    counts['directorios_versionados_con_auditorias'] = len({str(parent) for file in files for parent in Path(file).parents if parent != Path('.')})
    counts['definicion_comparable'] = 'Excluye entregables de auditoría H.6.1 y H.6.2; incluye delegadores activos.'
    counts['codigo_por_responsabilidad'] = {'candidato': source_groups(ROOT, files)}
    if args.base_directorio:
        counts['codigo_por_responsabilidad']['base'] = source_groups(
            args.base_directorio, git('ls-tree', '-r', '--name-only', REFERENCE).splitlines())
    counts['python_grupos_ciclicos'] = sum(group[0].endswith('.py') for group in graph['ciclos_estaticos_incluye_perezosos'])
    counts['typescript_grupos_ciclicos'] = sum(group[0].endswith(('.ts','.tsx')) for group in graph['ciclos_estaticos_incluye_perezosos'])
    contract = json.loads((OUT/'contrato_http_base.json').read_text(encoding='utf8'))
    counts['rutas_efectivas_contrato_verificado'] = len(contract['rutas'])
    counts['endpoints_ast_pruebas'] = sum(item[2].startswith('backend/tests/') for item in graph['endpoints'])
    counts['endpoints_http_backend'] -= counts['endpoints_ast_pruebas']
    markers = list((ROOT/'assets/marcadores').glob('*.png'))
    counts['marcadores'] = {'png': len(markers), 'base': sum('@' not in file.name for file in markers),
                            'densidades': sum('@' in file.name for file in markers),
                            'bytes': sum(file.stat().st_size for file in markers)}
    if args.rendimiento:
        counts['rendimiento'] = json.loads(args.rendimiento.read_text(encoding='utf-8-sig'))

    js_edges = {}
    pattern = re.compile(r"""(?:from\s*|import\s*|import\(\s*|new URL\(\s*)['"](\.[^'"]+)['"]""")
    for file in files:
        if file.endswith('.mjs'):
            p = Path(file)
            js_edges[file] = [str((p.parent / rel).resolve().relative_to(ROOT)).replace('\\','/')
                              for rel in pattern.findall(p.read_text(encoding='utf-8-sig'))
                              if (p.parent / rel).is_file()]
    graph['imports_mjs_literales'] = js_edges
    graph['limite'] = 'No resuelve loaders, alias remotos ni imports dinámicos calculados. El grafo TS incluye tipos.'
    (OUT/'metricas_posteriores.json').write_text(json.dumps(counts,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    (OUT/'dependencias_actualizadas.json').write_text(json.dumps(graph,ensure_ascii=False,indent=2)+'\n',encoding='utf8')

    rows = []
    for line in git('diff','--find-renames=25%','--name-status',REFERENCE,args.candidato).splitlines():
        state,*paths=line.split('\t')
        if paths[0].startswith(('documentacion/h61/','documentacion/h62/')):
            continue
        rows.append([state,paths[0],paths[-1] if len(paths)>1 else '', 'diff Git'])
    for file in files:
        p = Path(file)
        if not p.is_file() or p.parent != Path('scripts') or p.suffix not in ('.py','.mjs','.ps1'):
            continue
        for target in (Path('scripts')/area/p.name for area in ('pruebas','recursos','migracion','administracion','evaluacion')):
            if target.is_file() and target.as_posix() in files:
                rows.append(['compatibilidad',file,target.as_posix(),'entrada anterior delega al archivo trasladado'])
    rows.extend([
        ['retirado','src/components/NoticeUI.tsx','','prototipo sin consumidores; revertir c197f65 si se necesita'],
        ['retirado','src/data/noticeSamples.ts','','usado solo por NoticeUI; revertir c197f65 si se necesita'],
        ['archivado','dist/mimi-local/qwen.gguf','respaldo externo/modelo-experimental/qwen.gguf',
         'copia con SHA-256 coincidente; original conservado'],
    ])
    with (OUT/'registro_movimientos.csv').open('w',encoding='utf-8-sig',newline='') as output:
        writer=csv.writer(output)
        writer.writerow(['estado','origen_o_ruta','destino','evidencia'])
        writer.writerows(rows)
    print(json.dumps({key:counts[key] for key in ('archivos_versionados','codigo_total','python_grupos_ciclicos','typescript_grupos_ciclicos')},ensure_ascii=False))


if __name__ == '__main__':
    measure()
