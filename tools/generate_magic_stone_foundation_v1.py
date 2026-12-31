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
    patch = json.loads((docs / 'status-stones.json').read_text(encoding='utf-8'))
    kept = [e for e in master['effects'] if e['id'] != 'taunt']
    template = next(e for e in kept if e['id'] == 'proc_poison')
    index = next(i for i, e in enumerate(kept) if e['id'] == 'pursuit_dot')
    kept[index:index] = [dict(template, id='proc_'+key, target=key,
                               name=v['name'])
                         for key, v in patch['add'].items()]
    revision = json.loads((docs.parent / 'magic-stone-production-20261229/stone-revision.json').read_text(encoding='utf-8'))
    for effect in kept:
        if effect['id'] in revision['values']:
            effect['values'] = revision['values'][effect['id']]
        if effect.get('exclusive') == 'element':
            effect['values'] = revision['weaponConversion']
            effect['fixed_physical'] = revision['fixedPhysicalConversion']
            effect['fixed_magic_bonus'] = revision['fixedMagicBonus']
        if effect['id'] == 'pursuit_lock':
            effect['effect'] = revision['lockEffect']
    master['rules'].pop('direct_damage_additive_cap')
    master['effects'] = kept
    unlock = {}
    for star, targets in patch['unlock'].items():
        for target in targets:
            if target in unlock or int(star) not in range(1, 6):
                raise ValueError(f'Invalid status unlock: {target} at {star}')
            unlock[target] = int(star)
    if set(unlock) != {e['target'] for e in kept if e.get('exclusive') == 'proc'}:
        raise ValueError('Status unlock schedule does not match proc families')
    for effect in kept:
        if effect.get('exclusive') == 'proc':
            effect['unlock_star'] = unlock[effect['target']]
            effect['values'] = patch['rates'][effect['target']]
    # B4 T/T0 share the direct attack gate. Same-status suppression uses
    # the actual target's intrinsic rolls in stoneProcAttempt.
    columns = {key: i for i, key in enumerate(effects)}
    effects = [e['id'] for e in kept]
    proc = [i for k, i in columns.items() if k.startswith('proc_')]
    for skill, codes in rows.items():
        mode = 'N' if any(codes[i] == 'N' for i in proc) else codes[proc[0]]
        rows[skill] = ''.join(codes[columns[k]] if k in columns else mode for k in effects)
    # Direct non-spell candidates only. The actual packet must still be
    # weapon-based or physical, including special physical skill bases.
    decode = design['modeDecode']
    decode['R'] = 'HIT'
    for skill, codes in rows.items():
        direct = decode[codes[effects.index('race_beast')]] == 'R'
        spell = decode[codes[effects.index('atk_magic')]] == 'B'
        rows[skill] += 'R' if direct and not spell else ('J' if '-P' in skill else 'I')
    kept.append(revision['aim'])
    effects.append(revision['aim']['id'])
    previous_rows = dict(rows)  # immutable URL for a cached pre-redesign guard
    # The job redesign added 35 skills after B4. These rows explicitly review
    # their actual execution type against the 66-effect runtime projection.
    addition = json.loads((docs.parent / 'job-skills/new-skill-stone-guards.json').read_text(encoding='utf-8'))['rows']
    if len(addition) != 35 or set(addition) & set(rows):
        raise ValueError('Job redesign additions must be 35 distinct new IDs')
    encode = {v:k for k,v in decode.items()}
    for skill, decision in addition.items():
        template = decision['template']
        if template not in rows or not decision.get('reason'):
            raise ValueError(f'Unknown or undocumented guard template for {skill}')
        codes = list(rows[template])
        for effect, mode in decision.get('overrides', {}).items():
            codes[effects.index(effect)] = encode[mode]
        if '-P' in skill and any(decode[c] != 'P' for c in codes):
            raise ValueError(f'Passive grants direct stone permission: {skill}')
        rows[skill] = ''.join(codes)
    v885_rows = dict(rows)  # Keep prior public URL and its 886 rows intact.
    step4 = json.loads((docs.parent / 'job-skills/step4-stone-guards.json').read_text(encoding='utf-8'))
    if len(step4['rows']) != 10 or set(step4['rows']) & set(rows):
        raise ValueError('STEP4 must add ten distinct skills')
    for skill, decision in step4['rows'].items():
        if decision['template'] not in v885_rows or not decision.get('reason'):
            raise ValueError(f'Unknown STEP4 guard template: {skill}')
        codes = list(v885_rows[decision['template']])
        for effect, mode in decision.get('overrides', {}).items():
            codes[effects.index(effect)] = encode[mode]
        rows[skill] = ''.join(codes)
    for skill, changes in step4['overrides'].items():
        codes = list(rows[skill])
        for effect, mode in changes.items():
            codes[effects.index(effect)] = encode[mode]
        rows[skill] = ''.join(codes)
    # The historical B4 design stays intact; the approved B5 personal-level
    # capacity table supersedes its progression-star schedule at runtime.
    master['capacity'] = [{'min_level': level, 'capacity': capacity}
                          for level, capacity in [(1,1),(20,2),(40,3),(80,4),(120,5)]]
    js = root / 'game/js'
    return {
        js / 'magic-stone-master-data.js':
            '// Generated from the V2 candidate + status-stones.json + stone-revision.json. Do not edit values independently.\n'
            + 'export const MAGIC_STONE_MASTER = ' + json.dumps(master, ensure_ascii=False, indent=2) + ';\n',
        js / 'magic-stone-skill-guard-data.js':
            '// Generated from B-4 skill-guard.tsv + status-stones.json + stone-revision.json; NORMAL is the separate normal attack row.\n'
            + 'export const GUARD_EFFECTS = ' + json.dumps(effects, separators=(',', ':')) + ';\n'
            + 'export const GUARD_CODES = ' + json.dumps(design['modeDecode'], separators=(',', ':')) + ';\n'
            + 'export const GUARD_ROWS = {\n'
            + ',\n'.join('  '+json.dumps(k)+':'+json.dumps(v) for k,v in previous_rows.items()) + '\n};\n',
        js / 'magic-stone-skill-guard-data-v885.js':
            '// Generated from B-4 skill-guard.tsv + status-stones.json + stone-revision.json + new-skill-stone-guards.json; NORMAL is the separate normal attack row.\n'
            + 'export const GUARD_EFFECTS = ' + json.dumps(effects, separators=(',', ':')) + ';\n'
            + 'export const GUARD_CODES = ' + json.dumps(design['modeDecode'], separators=(',', ':')) + ';\n'
            + 'export const GUARD_ROWS = {\n'
            + ',\n'.join('  '+json.dumps(k)+':'+json.dumps(v) for k,v in v885_rows.items()) + '\n};\n',
        js / 'magic-stone-skill-guard-data-v895.js':
            '// Generated from B-4 and job skill additions including step4-stone-guards.json; NORMAL is the separate normal attack row.\n'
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
