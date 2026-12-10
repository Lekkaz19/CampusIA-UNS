"""Cuenta archivos y bytes de grupos locales de dist sin seguir enlaces."""
import json
import os
from pathlib import Path
from stat import FILE_ATTRIBUTE_REPARSE_POINT


def linked(path):
    details = path.lstat()
    return path.is_symlink() or getattr(details, 'st_file_attributes', 0) & FILE_ATTRIBUTE_REPARSE_POINT


def inventory(root):
    groups = {
        'exportaciones_raiz': [p for p in root.iterdir() if p.is_dir() and p.name.endswith(('-android', '-export'))],
        'recuperacion': list(root.glob('recuperacion-*')),
        'clon_qa': [root / 'h635-clon'],
        'modelo_local': [root / 'mimi-local'],
    }
    result = {}
    for group, directories in groups.items():
        count = total = 0
        roots = [directory for directory in directories if directory.is_dir() and not linked(directory)]
        for directory in roots:
            for base, children, files in os.walk(directory, followlinks=False):
                children[:] = [name for name in children if not linked(Path(base) / name)]
                for filename in files:
                    path = Path(base) / filename
                    if not linked(path):
                        count += 1
                        total += path.stat().st_size
        result[group] = {'archivos': count, 'bytes': total, 'directorios': len(roots)}
    return result


if __name__ == '__main__':
    root = Path('dist').resolve()
    if os.name == 'nt':
        root = Path('\\\\?\\' + str(root))
    print(json.dumps(inventory(root), indent=2))
