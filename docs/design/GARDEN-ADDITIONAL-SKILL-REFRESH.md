# 追加職の試遊7：呪術師・ドルイド・料理人

#552 の先端 `192e4eac25fe269e8272a1e80a39bc7954034442` に重ねる。#515 台帳の51設計IDを新規試遊へ接続する。累計32職・559技能。公開フラグ、ジョブ解放費用、敵、報酬は変えない。試遊では新規セーブを使う。初期化操作は行わない。

| 職 | 追加技能 | 実装 |
|---|---:|---|
| 呪術師 | 16 | 対象の行動終了で闇攻撃する呪印、能力別弱体、妨害、呪印・弱体特化 |
| ドルイド | 19 | 実際の回復で育つ種、継続回復と延長、獣化バフ・獣爪／獣咆、全体回復と束縛 |
| 料理人 | 16 | 任意の下ごしらえ、料理バフとその延長、戦闘内の最大HP強化、次巡の配膳 |

暫定：端数のある料理持続は実行時に切り捨て、延長は初期持続の2倍を上限。育成も初期3行動の2倍まで延長。継続回復の通常延長は最大2回。最大HP強化は現在HPを増やさず、効果終了時に上限を超える現在HPだけ切り詰める。完成皿や食材を要求した旧IDの処理は呼ばない。Druidの獣化は新技能のDEFと獣化補正を適用し、旧式の行動ロック・MP無料化は引き継がない。

## 再現手順
- `python3 scripts/play-skill-refresh.py` で起動し、新規6人編成から神殿へ。
- `python game/verification/combat-stage7/master.py --output /tmp/garden-master.json`
- `node scripts/build-garden-refresh.mjs /tmp/garden-master.json > /tmp/garden-skill-refresh.json` と `diff -u data/garden_skill_refresh.json /tmp/garden-skill-refresh.json`
- `node --test game/tests/garden-skill-refresh.test.js`

確認したのは51技能の習得・強化・装着、呪印の行動終了処理、種の実回復と再読込、下ごしらえ・最大HPの扱い・配膳の一度だけ処理。戦闘テストのG/APは再現用。全技能の効果の組合せ、自然攻略の難度調整、公開・本番反映は未実施。
