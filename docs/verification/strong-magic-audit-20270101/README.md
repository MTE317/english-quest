# 強敵・固有素材再編の統合監査（2027-01-01）

基準 main `cd895719a883823872533a6de7d4a39ad7604be5` (#1100–1106)。敵の数値・出現率・素材／魔石の要求量・報酬は変更しない。

## 再現した実装不整合

- 強敵の予告は「次R以降の最初の使用可能枠」で解決する旨が技定義に明記されているが、一巡行動できない、あるいは一時的に技が封印された場合、予約が消失した。専用能力も同様。初回予告は追加行動なし、MP不足時の解除、成功時の消費・上限は維持し、実行可能になるまで状態（保存再開含む）を保持する。表示上も過去の巡を表示しない。
- HPによる形態変化の仕様にある一度限りの予告が欠落していた。閾値到達を行動解決後に観測し、次巡開始時の切り替えを維持。戦闘中・保存再開時の予告を表示する。
- #1099 の片方は #1100 で統合済みだが、party.html のエントリタグは旧値。#1105 で変更された study-page.js も旧タグのまま。該当2エントリを現行値に更新。UIの初期値・制作・保存処理は不変。

## 検証

- 全97新規種の実戦エンジン、合法な97編成、防御中心の6巡限定で前後比較。全97種で行動観測、例外0。250技名中226観測（全条件・全効果を保証しない）、非自然進行のfixture。生データ `strong-before.jsonl.gz`/`strong-after.jsonl.gz` は開発者用で攻略情報を含む。
- 既存進行監査の再実行で全123地点の458装備分布表、355固有素材、738レシピ×2個数境界（1個・1000個）1,476取引、各再実行・資金不足拒否1,476件、未解放拒否1,344件。戦闘勝利を固定する精算fixtureで246遠征・1,208戦分の保存再開・重複精算防止、帰還246回。障害0。実測は `progression-boundaries.json`。
- 追加テストで旧遠征の固定2戦→現在版の3戦の区別、原本保存の再開、全355素材の入手判定、実精算で得た新素材を持ち帰って再編レシピの制作・二重消費防止を確認。他の制作入力のみ合成fixtureであり、自然取得コストの測定ではない。
- 新規予告テストは本体修正前に3件失敗（行動阻害、封印、専用予告）、修正後は既存および追加の回帰を確認。PC・スマートフォン相当の実ブラウザはローカルChromium本体が不在のため、GitHub Actionsのブラウザ回帰で確認する。物理端末は未確認。

```sh
node --experimental-vm-modules scripts/check-game-modules.cjs
node --test game/tests/strong-enemy-expansion-recovery.test.js game/tests/strong-enemy-expansion.test.js game/tests/post-expansion-integration.test.js game/tests/enemy-redesign-ui.test.js game/tests/unique-material-hints.test.js game/tests/unique-material-icons.test.js game/tests/ui-number-format.test.js
IDS=$(node --input-type=module -e "import {strongEnemyDesigns as ds} from './game/js/strong-enemy-expansion-data.js';console.log(ds.map(d=>d.id).join(' '))")
node game/verification/enemy-description-audit/current-public.mjs $IDS
node game/verification/night-progression-audit/run.mjs
```
