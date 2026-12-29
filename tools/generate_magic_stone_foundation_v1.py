"""Generate B-5.1 runtime projections from the merged B-4 design. Stdlib only."""
import argparse
import json
from pathlib import Path

def outputs(root):
    docs = root / 'docs/design/equipment-magic-stones-20261229'
    b4 = docs / 'stone-integration-b4'
    design = json.loads((b4 / 'integration.json').read_text(encoding='utf-8'))
    master = json.loads((docs / 'magic-stone-candidate.json').read_text(encoding='utf-8-sig'))
    if master != design['master']:
        raise ValueError('V2/B4 master mismatch')
    header, *lines = (b4 / 'skill-guard.tsv').read_text(encoding='utf-8').splitlines()
    effects = header.split('\t')[1].split('|')
    rows = dict(line.split('\t') for line in lines)
    if effects != design['matrixEffects'] or len(rows) != 851 or len(lines) != 851:
        raise ValueError('B4 guard table mismatch')
    js = root / 'game/js'
    return {
        js / 'magic-stone-master-data.js':
            '// Generated from the approved V2 candidate. Do not edit values independently.\n'
            + 'export const MAGIC_STONE_MASTER = ' + json.dumps(master, ensure_ascii=False, indent=2) + ';\n',
        js / 'magic-stone-skill-guard-data.js':
            '// Generated from B-4 skill-guard.tsv; NORMAL is the separate normal attack row.\n'
            + 'export const GUARD_EFFECTS = ' + json.dumps(effects, separators=(',', ':')) + ';\n'
            + 'export const GUARD_CODES = ' + json.dumps(design['modeDecode'], separators=(',', ':')) + ';\n'
            + 'export const GUARD_ROWS = {\n'
            + ',\n'.join('  '+json.dumps(k)+':'+json.dumps(v) for k,v in rows.items()) + '\n};\n'
    }

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--check',action='store_true')
    args=parser.parse_args()
    for path, content in outputs(Path(__file__).resolve().parents[1]).items():
        if args.check:
            if path.read_text(encoding='utf-8') != content:
                raise SystemExit(f'Generated source differs: {path}')
        else:
            path.write_text(content,encoding='utf-8')
    print('Magic stone generated catalog / guard table verified.')

if __name__=='__main__':
    main()
