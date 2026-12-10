"""Auditoría local orientativa. Informa rutas y categorías sin emitir valores."""
import argparse
import json
import re
from pathlib import Path
import subprocess


PATTERNS = {
    'openrouter': rb'sk-or-v1-[a-zA-Z0-9_-]{24,}',
    'github': rb'(?:github_pat_|gh[pousr]_)[a-zA-Z0-9_]{30,}',
    'llave_privada': rb'-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----',
    'jwt': rb'eyJ[A-Za-z0-9_-]{12,}\.eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{20,}',
    'postgres_uri': rb'postgres(?:ql)?://[^\s:/]{1,100}:[^\s/@<>\[\]{}]{8,}@[^\s/]+',
    'secreto_expo_publico': rb'EXPO_PUBLIC_[A-Z0-9_]*(?:PASSWORD|API_KEY|SECRET|TOKEN)[A-Z0-9_]*\s*=\s*[^\s]{8,}',
}
TEXT = {'.js', '.mjs', '.ts', '.tsx', '.py', '.md', '.txt', '.json', '.yaml', '.yml', '.env',
        '.ps1', '.toml', '.sql', '.log', '.hbc', '.pem', '.key', '.map'}
BLOCKED_SUFFIXES = {'.backup', '.dump', '.gguf', '.p12', '.pfx', '.key'}


def git(*args):
    return subprocess.check_output(['git', *args])


def rules(data):
    return [name for name, pattern in PATTERNS.items() if re.search(pattern, data)]


def sensitive_path(name):
    path = Path(name)
    return ('credentials' in path.parts or path.suffix in BLOCKED_SUFFIXES
            or path.name in ('.env', '.env.local', '.env.production', '.env.development'))


def inspect(files):
    findings = []
    for file in files:
        if file.is_file() and (file.suffix in TEXT or file.name.startswith('.env')):
            hit = rules(file.read_bytes())
            if hit:
                findings.append({'ruta': str(file), 'reglas': hit})
    return findings


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--historial-desde')
    parser.add_argument('--exportacion', type=Path)
    parser.add_argument('--log', type=Path, action='append', default=[])
    args = parser.parse_args()
    tracked = git('ls-files', '-z').decode('utf-8').split('\0')[:-1]
    staged = git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z').decode('utf-8').split('\0')[:-1]
    result = {
        'versionados': {'rutas': len(tracked), 'rutas_sensibles': [p for p in tracked if sensitive_path(p)],
                        'coincidencias': inspect(map(Path, tracked))},
        'indice': {name: hit for name in staged if Path(name).suffix in TEXT
                   and (hit := rules(git('show', ':' + name)))},
        'configuraciones_locales': [
            {'ruta': str(p), 'versionado': p.as_posix() in tracked, 'ignorado': subprocess.run(
                ['git', 'check-ignore', '-q', '--', p], check=False).returncode == 0}
            for pattern in ('*.env*', 'backend/*.env*', 'credentials')
            for p in Path('.').glob(pattern)
        ],
        'logs_seleccionados': inspect(args.log),
    }
    if args.historial_desde:
        objects = git('rev-list', '--objects', args.historial_desde + '..HEAD').decode('utf-8').splitlines()
        history = []
        for item in objects:
            oid, _, name = item.partition(' ')
            if name and (Path(name).suffix in TEXT or sensitive_path(name)):
                hit = rules(git('cat-file', 'blob', oid))
                if hit or sensitive_path(name):
                    history.append({'objeto': oid, 'ruta': name, 'reglas': hit})
        result['historial'] = history
    if args.exportacion:
        files = [p for p in args.exportacion.rglob('*') if p.is_file()]
        result['exportacion'] = {'archivos': len(files), 'rutas_sensibles': [str(p) for p in files if sensitive_path(p)],
                                 'coincidencias': inspect(files)}
        maps = [p for p in files if p.suffix == '.map']
        names = sorted({source for p in maps for source in json.loads(p.read_text(encoding='utf-8')).get('sources', [])})
        result['exportacion']['mapas_fuente'] = len(maps)
        result['exportacion']['fuentes'] = len(names)
        result['exportacion']['fuentes_minimatch_fingerprint'] = [
            name for name in names if '/minimatch/' in name.replace('\\', '/') or '@expo/fingerprint/' in name.replace('\\', '/')]
    print(json.dumps(result, indent=2, ensure_ascii=False))


if __name__ == '__main__':
    main()
