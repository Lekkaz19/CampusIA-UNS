"""Mide blobs de Git del SHA solicitado y evidencia de ejecución de un clon limpio."""
import argparse
from collections import defaultdict
import io
import json
from pathlib import Path
import re
import runpy
import subprocess
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[2]
HISTORICAL = {'h61': '03b4566a986bd7d180248b46be9b4645f4bb85eb',
              'h62': '60c83ff4abf67cc68163cbfb4abae825a855e2a0'}
CODE = {'.py', '.ts', '.tsx', '.mjs', '.ps1', '.sql', '.html'}


def git(path, *args):
    return subprocess.check_output(['git', '-C', path, *args])


def area(name, text):
    if name.startswith(('app/', 'src/')):
        if len(text.strip().splitlines()) == 1 and text.lstrip().startswith('export '):
            return 'delegadores'
        return 'frontend'
    if name.startswith(('backend/tests/', 'scripts/pruebas/')) or '/test' in name:
        return 'pruebas'
    if name.startswith('backend/'):
        return 'backend'
    if name.startswith('documentacion/'):
        return 'documentacion'
    if name.startswith('scripts/') and re.search(r'from scripts\.(?:pruebas|evaluacion|migracion)|Join-Path .*PSScriptRoot', text):
        return 'delegadores'
    return 'herramientas'


def measure(revision):
    sha = git(ROOT, 'rev-parse', revision + '^{commit}').decode().strip()
    archive = ZipFile(io.BytesIO(git(ROOT, 'archive', '--format=zip', sha)))
    names = {item.filename for item in archive.infolist() if not item.is_dir()}
    legacy = runpy.run_path(str(ROOT / 'documentacion/h61/medir_h61.py'))
    graph = {}
    groups = defaultdict(lambda: {'archivos': 0, 'lineas': 0})
    for name in sorted(names):
        path = Path(name)
        if path.suffix not in CODE and not name.startswith('documentacion/'):
            continue
        if path.suffix not in CODE | {'.md'}:
            if name.startswith('documentacion/'):
                groups['documentacion']['archivos'] += 1
            continue
        text = archive.read(name).decode('utf-8-sig')
        group = groups[area(name, text)]
        group['archivos'] += 1
        group['lineas'] += len(text.splitlines())
        if path.suffix in {'.py', '.tsx', '.ts'}:
            graph[name] = legacy['import_targets'](path, text, names)
        elif path.suffix == '.mjs':
            graph[name] = legacy['import_targets'](path.with_suffix('.ts'), text, names)
    expo = {name for name in names if name.startswith('app/') and name.endswith('.tsx')}
    layouts = {name for name in expo if name.endswith('/_layout.tsx')}
    return {'sha': sha, 'fuente': 'blobs del commit mediante git archive', 'versionados': len(names),
            'grupos': dict(groups), 'pantallas': len(expo - layouts), 'layouts': len(layouts),
            'png': sum(name.startswith('assets/') and name.endswith('.png') for name in names),
            'importaciones_estaticas': sum(map(len, graph.values())), 'ciclos_estaticos': legacy['cycles'](graph)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--candidato', required=True)
    parser.add_argument('--clon', type=Path, required=True)
    parser.add_argument('--exportacion', type=Path, required=True)
    parser.add_argument('--qa', type=Path, required=True)
    parser.add_argument('--salida', type=Path, required=True)
    args = parser.parse_args()
    metrics = {name: measure(revision) for name, revision in {**HISTORICAL, 'h63': args.candidato}.items()}
    candidate = metrics['h63']
    clean = not git(args.clon, 'status', '--porcelain').strip()
    if not clean or git(args.clon, 'rev-parse', 'HEAD').decode().strip() != candidate['sha']:
        parser.error('El clon debe estar limpio y en el SHA exacto del candidato.')
    artifacts = [p for p in args.exportacion.rglob('*') if p.is_file()]
    bundles = [p for p in artifacts if p.suffix == '.hbc']
    if len(bundles) != 1:
        parser.error('Se esperaba un único bundle Android Hermes.')
    candidate['clon_limpio'] = clean
    candidate['exportacion'] = {'archivos': len(artifacts), 'total_bytes': sum(p.stat().st_size for p in artifacts),
                                'hermes_bytes': bundles[0].stat().st_size}
    evidence = json.loads(args.qa.read_text(encoding='utf-8'))
    if evidence['sha'] != candidate['sha']:
        parser.error('La evidencia QA corresponde a otro commit.')
    candidate['qa'] = evidence
    contract = json.loads(git(args.clon, 'show', 'HEAD:documentacion/h62/contrato_http_base.json'))
    candidate['contrato_verificado_en_qa'] = {'operaciones': len(contract['rutas']),
                                               'openapi_sha256': contract['openapi_sha256']}
    for name, document in (('h61', 'h61/metricas_base.json'), ('h62', 'h62/metricas_posteriores.json')):
        historical = json.loads((ROOT / 'documentacion' / document).read_text(encoding='utf-8'))
        metrics[name]['evidencia_historica'] = {'pytest_colectadas': historical['pruebas_pytest_colectadas'],
                                               'endpoints_ast': historical['endpoints_http_backend']}
    with args.salida.open('x', encoding='utf-8') as output:
        json.dump(metrics, output, indent=2, ensure_ascii=False)
        output.write('\n')


if __name__ == '__main__':
    main()
