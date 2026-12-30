"""Package only the experiment code, aggregate counts and fictional demo inputs."""
import argparse
import io
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = 'sites/hub/experiments'
ARCHIVE = ROOT / PUBLIC / 'kula-experiments.zip'
FILES = (
    'LICENSE',
    'experiments/coverage.py',
    'experiments/packing.py',
    'experiments/check-cycles.mjs',
    'experiments/demo/catalog.mjs',
    'experiments/demo/coverage.mjs',
    'experiments/demo/one-decline.mjs',
    'experiments/demo/semantic-cases.json',
    'experiments/demo/semantic.mjs',
    'experiments/demo/compare.mjs',
    'experiments/demo/pending.mjs',
    'experiments/demo/replay.mjs',
    f'{PUBLIC}/queries.js',
    f'{PUBLIC}/data/replay.json',
    f'{PUBLIC}/data/results.csv',
    f'{PUBLIC}/data/coverage.csv',
    f'{PUBLIC}/data/one-decline.csv',
    f'{PUBLIC}/data/semantic.json',
    f'{PUBLIC}/data/board-run.json',
    f'{PUBLIC}/data/gemini-run.json',
    f'{PUBLIC}/data/comparison.json',
    f'{PUBLIC}/data/pending.json',
    f'{PUBLIC}/data/pilot.json',
    f'{PUBLIC}/data/prior-openrouter.json',
    f'{PUBLIC}/data/prior-gemini.json',
    f'{PUBLIC}/data/prior-semantic.json',
    'shared/catalog.js',
    'shared/handoff.js',
    'shared/proposal.js',
    'shared/ring-engine.js',
    'shared/community-actions.js',
    'sites/maple/maple_swap_desk.network.json',
    'sites/riverside/riverside_swap_desk.network.json',
    'sites/fixit/fixit_swap_desk.network.json',
    'sites/maple/listings.json',
    'sites/riverside/listings.json',
    'sites/fixit/listings.json',
    'sites/tool-library/listings.json',
)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='check for missing, extra or stale files')
    args = parser.parse_args()
    contents = {
        'README.md': (ROOT / 'experiments/README.md').read_bytes(),
        'package.json': b'{"private":true,"type":"module"}\n',
        **{path: (ROOT / path).read_bytes() for path in FILES},
    }
    if args.check:
        with ZipFile(ARCHIVE) as archive:
            if archive.namelist() != list(contents) or any(
                archive.read(path) != data for path, data in contents.items()
            ):
                raise SystemExit('Stale experiment package. Run python3 experiments/package.py')
        return

    output = io.BytesIO()
    with ZipFile(output, 'w') as archive:
        for path, data in contents.items():
            info = ZipInfo(path)  # fixed timestamp
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    ARCHIVE.write_bytes(output.getvalue())


if __name__ == '__main__':
    main()
