# Limited ★3 equipment quality recheck
Engine and harness: 7fae74e90e3b041e9b056f9ac9eb921653b4d178 (same data/game/js trees as the durable run). Node v24.24.0 vs run Node 22, results reproduced exactly in seven standard cases. Synthetic gear, not natural inventory.

Generate complete fixtures: MODE=gear DRAWS=2 ACCURACIES=1,.9,.8 FIXTURES_ONLY=1 FIXTURE_OUTPUT=gear-fixture.jsonl node game/verification/phase-bf/native-comparison.mjs 3

From the standard fixture, copy it to rich; for each equipped item change only quality from 1 to 3, retaining exact ID, slot, uid, AP, HP/MP recalculated by harness. Retain standard and under unchanged. Cases are exclusively the seven observed standard win / rich loss pairs selected from stars-01-03/gear/battles.jsonl; selections for standard and rich are in gear-selected-cases.jsonl. These are not unselected population trials.

Recheck after decompressing: MODE=gear DRAWS=2 ACCURACIES=1,.9,.8 ROLE_SITES=2 FIXTURE_INPUT=gear-fixed-quality-fixture.jsonl ONLY_CASES=gear-selected-cases.jsonl OUT=recheck.jsonl KITS=recheck-teams.jsonl node game/verification/phase-bf/native-comparison.mjs 3

All standard rows exactly reproduce wins/questions/MP. Holding equipment IDs fixed, all seven higher-quality counterfactuals win rather than losing. This indicates the item selection changes, not the underlying quality multiplier alone, were a confounding factor. Mixed inventory is an additional separate probe.

Mixed pool probe: for each member keep the original +1 equipped objects, mint legal synthetic +3 candidates of the current ★, call the game's equipRecommended (same recommendAutoLoadout used by UI), then remove excess inventory from the battle fixture. The actual selected weapon and gear IDs/quality appear in mixed-selection.log. Freeze mode balanced and run MODE=matched DRAWS=2 ACCURACIES=1,.9,.8 FIXTURE_INPUT=gear-mixed-owned-fixture.jsonl ONLY_CASES=gear-mixed-selected-cases.jsonl OUT=mixed.jsonl KITS=mixed-teams.jsonl node game/verification/phase-bf/native-comparison.mjs 3. All seven losses reproduced with identical question count and MP consumption to automatic rich. This is a synthetic rich candidate pool, not a real player inventory or independent holdout.
