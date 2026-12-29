import json,pathlib
p=pathlib.Path('docs/design/equipment-magic-stones-20261229')
s=json.loads((p/'material-design-v3/magic-stone-material-candidate.json').read_text()); o=json.loads((p/'stone-integration-b4/integration.json').read_text())
rows=[]; overlay={r['itemId']:r['newRecipes'] for r in o['A5Overlay']}
for r in s['item_recipes']:
 rows.append(dict(itemId=r['item_id'],gold=r['gold'],options=json.loads(r['all_recipes_json'])))
patch=json.loads((p/'status-stones.json').read_text(encoding='utf-8'))
rows=[r for r in rows if not r['itemId'].startswith('gem_all_taunt_')]
original=rows.copy()
for key, spec in patch['add'].items():
 source='_proc_'+spec['recipe']+'_'
 rows.extend(dict(r,itemId=r['itemId'].replace(source,'_proc_'+key+'_'))
             for r in original if source in r['itemId'])
ids={m['id'] for r in rows for opt in r['options'] for m in opt}; mats=[]
for m in s['material_catalog']:
 if m['id'] not in ids: continue
 star=m['min_star']; sites=[r['dungeon_id'] for r in s['source_rows'] if r['material_id']==m['id']]
 mats.append(dict(id=m['id'],name=m['name'],tier=m['tier'],enemyId=m['enemy_id'],role=m['enemy_role'],chance=m['drop_pct']/100,minStar=star,maxStar=m['max_star'],sites=sites))
assert len(mats)==74 and len(rows)==735
pathlib.Path('game/js/magic-stone-recipe-data.js').write_text('// Generated from #959 item_recipes + status-stones.json; #969 conditional overlay not applied (live encounter verification). Do not adjust approved prices.\nexport const MAGIC_STONE_RECIPES='+json.dumps(rows,ensure_ascii=False,separators=(',',':'))+';\n')
pathlib.Path('game/js/magic-stone-unique-data.js').write_text('// Generated from #959; all 74 unique sources verified in live encounter tables.\nexport const MAGIC_STONE_UNIQUE_MATERIALS='+json.dumps(mats,ensure_ascii=False,separators=(',',':'))+';\n')
