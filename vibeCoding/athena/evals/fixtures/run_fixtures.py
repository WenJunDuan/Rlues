"""Run the Athena regression fixtures with a disposable HOME and dependency preflight."""
import os
from pathlib import Path
import shutil
import sys
import tempfile
import unittest


def main() -> int:
    try:
        import yaml
    except ModuleNotFoundError as error:
        if error.name != 'yaml':
            raise
        print('Missing PyYAML. Run: uv run --no-project --with pyyaml python run_fixtures.py', file=sys.stderr)
        return 2
    missing = [tool for tool in ('git', 'node', 'npm', 'zsh') if not shutil.which(tool)]
    if missing:
        print(f'Missing fixture dependencies: {", ".join(missing)}', file=sys.stderr)
        return 2
    with tempfile.TemporaryDirectory(prefix='athena-fixtures-home-') as home:
        os.environ['HOME'] = home
        sys.dont_write_bytecode = True
        suite = unittest.defaultTestLoader.discover(str(Path(__file__).resolve().parent))
        return 0 if unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful() else 1


if __name__ == '__main__':
    sys.exit(main())
