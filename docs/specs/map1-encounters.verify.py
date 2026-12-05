"""MAP1の設計JSONを静的検証する。ゲーム実装・戦闘勝率の検証ではない。"""
import json
from collections import Counter
from itertools import product
from math import prod
from pathlib import Path


def verify():
    data = json.loads(Path(__file__).with_name('map1-encounters.json').read_text(encoding='utf-8'))
    catalog = {m['id']: m for m in data['catalog']}
    sections = data['sections']
    assert len(catalog) == len(data['catalog']) == 49
    assert Counter(m['category'] for m in catalog.values()) == {'normal': 43, 'fixed_boss': 3, 'bounty': 3}
    assert sum(m['new'] for m in catalog.values()) == 14
    assert [w['count'] for w in data['world_bounty_allocation']] == [3, 4, 4, 4, 4]
    assert len({s['id'] for s in sections}) == 14

    def valid(enemies, strong, low, same_limit):
        return (
            1 <= len(enemies) <= 5
            and max(Counter(enemies).values()) <= same_limit
            and sum(catalog[i]['healer'] for i in enemies) <= 1
            and sum(catalog[i]['control'] for i in enemies) <= 1
            and sum(bool(catalog[i]['statuses']) for i in enemies) <= 2
            and sum(i in strong for i in enemies) <= 1
            and (len(enemies) < 4 or sum(i in low for i in enemies) >= 2)
        )

    normal_count = seasonal_count = 0
    all_pattern_ids = set()
    for s in sections:
        assert sum(s['count_probabilities'].values()) == 100
        assert all(p > 0 for p in s['count_probabilities'].values())
        assert set(s['pool']) == {i for p in s['patterns'] for i in p['enemies']}
        assert all(catalog[i]['category'] == 'normal' for i in s['pool'])
        assert set(s['strong']) <= set(s['pool'])
        assert set(s['low_support']) <= set(s['pool'])
        assert not set(s['strong']) & set(s['low_support'])
        strong = set(s['strong']) | set(data['rules']['strong_season_additions'].get(s['dungeon'], []))
        for n in s['count_probabilities']:
            assert sum(p['weight'] for p in s['patterns'] if p['count'] == int(n)) == 100
        for p in s['patterns']:
            assert p['id'] not in all_pattern_ids
            all_pattern_ids.add(p['id'])
            assert p['weight'] > 0
            assert len(p['enemies']) == p['count'] >= 2
            assert all(catalog[i]['category'] == 'normal' for i in p['enemies'])
            assert valid(p['enemies'], strong, s['low_support'], 3 if p['type'] == '同種の群れ' else 2), p['id']
            if p['type'] != '同種の群れ':
                assert len(set(p['enemies'])) >= 2
            normal_count += 1
            for season, v in p['seasonal_variants'].items():
                variant = p['enemies'].copy()
                assert variant[v['slot']] == v['from']
                assert v['chance'] == .5
                variant[v['slot']] = v['to']
                assert catalog[v['to']]['season'] == season
                assert valid(variant, strong, s['low_support'], 3 if p['type'] == '同種の群れ' else 2)
                seasonal_count += 1
    assert normal_count == 123 and seasonal_count == 36

    for b in data['bosses']:
        es = b['enemies']
        assert Counter(es) == Counter(b['display_order'])
        assert b['display_order'][len(es) // 2] == b['boss']
        assert sum(catalog[i]['category'] == 'fixed_boss' for i in es) == 1
        assert valid(es, {b['boss']}, {'slime', 'cave_bat', 'map1_nycter', 'map1_vesti'}, 2)
    assert len(data['bosses']) == 3
    for d in data['dungeons']:
        # 賞金首を全て見送っても、通常戦と固定ボスで全戦闘番号を攻略できる。
        slots = [i for s in sections if s['dungeon'] == d['key'] for i in s['battles']]
        slots += [b['battle'] for b in data['bosses'] if b['dungeon'] == d['key']]
        assert sorted(slots) == list(range(1, d['battles'] + 1))

    expected = {
        'map1_bounty_almiraj': ('solo', {'0': 100}),
        'map1_bounty_oberon': ('group', {'1': 30, '2': 50, '3': 20}),
        'map1_bounty_grimgar': ('variable', {'0': 70, '2': 30}),
    }
    assert {b['id'] for b in data['bounties']} == set(expected)
    rule = data['rules']['bounty_escort_rule']
    assert rule['base_weight'] == 1 and rule['active_season_weight'] == 3
    assert rule['max_same_escort_species'] == 2 and rule['max_total_enemies'] == 5
    assert rule['exclude_section_strong'] and rule['exclude_healers_when_bounty_heals']
    contexts = valid_ordered_tuples = 0
    bounty_section_ids = set()
    for b in data['bounties']:
        assert (b['encounter_type'], b['escort_count_probabilities']) == expected[b['id']]
        assert sum(b['escort_count_probabilities'].values()) == 100
        assert 'formation' not in b and 'formation_id' not in b and 'display_order' not in b
        assert b['escort_count_probabilities'] == catalog[b['id']]['escort_count_probabilities']
        assert b['optional'] and b['replaces_normal_battle'] and b['season'] == 'all'
        assert b['renown_initial'] == [10, 30, 50][b['rank'] - 1] * 5
        assert 1 <= len(b['habitats']) <= 2
        applicable = {}
        for h in b['habitats']:
            for battle in h['battles']:
                matches = [s for s in sections if s['dungeon'] == h['dungeon'] and battle in s['battles']]
                assert len(matches) == 1
                assert not any(x['dungeon'] == h['dungeon'] and x['battle'] == battle for x in data['bosses'])
                applicable[matches[0]['id']] = matches[0]
        for s in applicable.values():
            bounty_section_ids.add(s['id'])
            for season in ['spring', 'summer', 'autumn', 'winter']:
                seasonal = {v['to'] for p in s['patterns'] for sn, v in p['seasonal_variants'].items() if sn == season}
                raw_pool = set(s['pool']) | seasonal
                strong = set(s['strong']) | set(data['rules']['strong_season_additions'].get(s['dungeon'], []))
                pool = sorted(i for i in raw_pool if catalog[i]['category'] == 'normal'
                              and catalog[i]['season'] in ['all', season] and i not in strong
                              and not (b['healer'] and catalog[i]['healer']))
                for count in b['escort_count_probabilities']:
                    n = int(count)
                    tuples = [t for t in product(pool, repeat=n)
                              if valid([b['id'], *t], strong | {b['id']}, s['low_support'], 2)]
                    assert tuples, (b['id'], s['id'], season, n)
                    weights = [prod(rule['active_season_weight'] if catalog[i]['season'] == season
                                    else rule['base_weight'] for i in t) for t in tuples]
                    assert sum(weights) > 0
                    for t in tuples:
                        assert len(t) == n and set(t) <= raw_pool
                        assert not set(t) & strong
                        assert all(catalog[i]['category'] == 'normal' for i in t)
                        if b['healer']:
                            assert not any(catalog[i]['healer'] for i in t)
                    contexts += 1
                    valid_ordered_tuples += len(tuples)
    assert contexts == 48
    policy = data['rules']['bounty_policy']
    assert not policy['flee_advances_battle'] and not policy['skip_advances_battle']
    assert not policy['progression_unlock_required'] and not policy['reload_rerolls']
    assert 'escortMonsterIds' in data['state_contract']['generated_bounty_encounter']
    assert 'formationId' not in data['state_contract']['bounty_plan']
    assert not policy['normal_flee_can_reoffer_bounty']
    print(json.dumps({
        'species': len(catalog), 'normal_patterns': normal_count, 'seasonal_variants': seasonal_count,
        'fixed_boss_patterns': len(data['bosses']), 'bounty_types': len(data['bounties']),
        'bounty_section_season_count_contexts': contexts,
        'valid_ordered_escort_tuples_across_contexts': valid_ordered_tuples,
        'status': 'PASS: static specification validation only',
    }, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    verify()
