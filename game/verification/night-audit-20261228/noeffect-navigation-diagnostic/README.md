# Bounded earned endgame navigation contrast, no adventure effects
2026-12-28 23:28–23:32 JST. Exact current production baseline (e0b3ab77; #942 tests only). The same fresh 100% no-effect seed a original route reached first ★12 site at capped 1,600 battles, then earned continuation and discovery-retry-decay8 fork reached first ★12 regional boss, but at trip546/2,505 battles/34,701 questions/Lv120 the actual MAP20 main remained undiscovered. Zero adventure-effect G throughout. This is a dependent lineage, not a new save or an independent outcome.

Copied exact earned checkpoint at trip546 to two disposable local files, same seed/learning/resources/G/gear. Exact input JSON after load and identical serialization SHA256 bbf8328e83119cf8d9ccd32512b83833ad3f4357d923b05de01feffd42456cb8. Source archive preserved on checkpoint branch: discovery100-discovery-none-1-a-map20-546-224721.tar.gz. Control shared discovery-frontier source b918fe2b1e9629d71a8ed14c98bb9bb261081ef1cec9001ed4853d7c433c8b97. Candidate source 0bb42ca1907569eedfaafab746c4f6e3211f657e4f66b6d23616554955441e2e. Only selector change: at Lv120 with final main undiscovered, prioritize existing lawful available discovery opportunities immediately, rather than waiting twelve completed trips after each progress. Native discovery conditions, gates, randomness, rewards, inventory, equipment, combat, cost and accuracy are unchanged. This is a developer-informed navigation policy, not a production game change or claim of a human's shortest route.

| Arm | Added trips | Battles | Questions | Actual clears | Discoveries | Regions | MAP20 main |
|---|---:|---:|---:|---:|---:|---:|---|
|Same-state start|0|0|0|0|51|9|Undiscovered|
|Control (10 trips)|10|70|1,026|10|51|9|No|
|Focused candidate first 10|10|48|333|10|65|12|No|
|Focused candidate until actual clear|14|70|562|14|68|13|**Clear**|

Both processes exit 0, all these 14 or 10 expedition outcomes cleared; no paid adventure effects. Control repeated already-cleared ★12 route all 10 times, no discoveries. Focused arm cleared the final main site at total trip560/2,575 battles/35,263 questions, Lv120, carried balance 56,311,660G. Important: the candidate demonstrates that zero paid adventure effects does not make the game inherently impossible. This is the same earned seed with several different late navigation objectives, not typical progression speed or proof effects are ineffective. The comparable paid seed a had completed at 1,055 battles/13,961 questions, but route/RNG diverged and the no-effect line had substantial avoidable farming. No change to effect prices or power warranted from this pair alone.

## Reproduce
Copy the source candidate text file to `game/verification/night-audit-natural/discovery-endgame-focus.mjs` (relative import paths are preserved there) and obtain the original shared `discovery-frontier.mjs` plus replay-combat.mjs (SHA 4ab45ff8...) from the audit checkpoint/evidence branch. Extract the exact single original checkpoint from the source archive for both arms (no editing). Run each in a separate temporary checkpoint:
```sh
EFFECTS=none STOP_TARGET=map20-main MAX_TRIPS=556 MAX_BATTLES=2800 CAMPAIGN_RECOMMEND_EVERY=3 CHECKPOINT=/tmp/control.json node game/verification/night-audit-natural/discovery-frontier.mjs 1 a
EFFECTS=none STOP_TARGET=map20-main MAX_TRIPS=576 MAX_BATTLES=2800 CAMPAIGN_RECOMMEND_EVERY=3 CHECKPOINT=/tmp/focused.json node game/verification/night-audit-natural/discovery-endgame-focus.mjs 1 a
```
Raw suffix records and both final checkpoints retained. The 546-trip prefix remains in the checkpoint archive; do not sum prefix multiple times or count this as a new fresh independent seed.
