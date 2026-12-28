# 夜間総合監査・ランタイム（2026-12-28）

- 基準 main: `e0b3ab77a3144aa5bc10478431086e456a0f8592` (#941)。
- 実環境: Linux / Node 24.24.0。各テストは作り直した `MemoryStorage` またはテスト専用ブラウザを使用。実ユーザーの保存データは使用せず、ゲーム性能・経済数値の変更及び公開はなし。
- 修正コミット: `d08839a5e89ebda771d146e4e28dc042c1faa5a8`（別ブランチの監査修正。統合後は SHA が異なる場合あり）。

## R-01（P1、潜在的なデータ破損増悪）

現行v5 JSONの最上位・世代フラグは正常だが、内部の `unlockedJobs` が配列でなくオブジェクトで壊れている例を再現した。公開ページのロードは途中の正規化で例外になった後もページ終了時の自動保存を許可し、原本を途中変更済みのデータで上書きする（町と遠征開始前スナップショット、修正前2/2ケース失敗）。

修正: 現行の読込時正規化をゲーム・遠征・スナップショットまとめてコピーに対して行い、成功時のみセッションへ反映。失敗時には元のセッションを保持して自動保存を止める。装備世代採用の既存町取引で整形に失敗した場合も自動保存停止。旧比較fixtureの処理は維持。明示初期化は従来どおり学習記録を維持する。外部保存や実ユーザーデータの初期化はしない。

```sh
node --test game/tests/normalization-atomic.test.js game/tests/current-save-cleanup.test.js \
  game/tests/save-v5-cutover.test.js game/tests/equipment-weight.test.js game/tests/equipment-release.test.js \
  game/tests/world-discovery.test.js game/tests/expedition-save-transaction.test.js \
  game/tests/exploration-effects.test.js game/tests/adventure-v4-payments-rewards.test.js
```

修正後3/3新規テスト、関連51件、合計54/54成功。修正前の関連集合では76/76成功しており（R-01再現の新規テスト除く）、従来テストの盲点だった。関連集合は material-economy-a, save-v5-cutover, save-access, save, world-discovery, battle-settlement-retry, defeat-save-retry, guild-material-tendency, expedition-public-cleanup, equipment-public-cleanup, battle-public-cleanup, town-public-cleanup の各 test.js。

実ブラウザ確認: ローカルの390px Chromiumにて町の不正セーブを実ページから開く→エラー表示→pagehideを明示発火して原文が完全一致することを確認した。次の別コンテキストを作る際にブラウザプロセスがクラッシュしたため、追加幅・遠征の実ブラウザテストは未完了。一時環境の負荷と並行実行を考慮して再試行を停止し、ブラウザ担当へ手順を共有。故障端末・物理端末・本番URLは未検証。

```sh
PORT=8786 node scripts/serve.cjs
# 別シェル（playwright-core と @sparticuz/chromium をテスト環境に用意）
BASE_URL=http://127.0.0.1:8786 node game/verification/night-audit-runtime/normalization-browser.cjs
```

## 123地点の精算・保存再開スモーク

`route-probe.mjs` は性能評価ではなく **明示的な固定勝利の整合性検査**。地点をテスト用に発見済みにして、初期6人の新規データで実出発処理・編成・報酬・保存・再開・踏破・帰還を通す。敵HPを0・結果をwinに試験設定しており、戦闘の勝率、自然入手装備の攻略性能、発見までの周回、自然育成速度は評価対象外。現実の入手・戦闘条件での検証は自然進行測定の別担当。

| 区分 | 地点 | 遠征 | 戦闘 | 賞金首選択 | 装備個体 | 素材スタック報酬行 | 成功地点 |
|---|---:|---:|---:|---:|---:|---:|---:|
| 基準mainの通常整合性 (seed 10001–10003) | 123 | 369 | 1,806 | 0 | 4,992 | 2,198 | 123/123 |
| R-01修正後の賞金首経路 (seed 1972) | 56 | 56 | 251 | 56 | 707 | 502 | 56/56 |

毎戦の開始前と勝利確定後に保存再開、同じ戦闘の二重精算を拒否。報酬個体ID、素材ID・個数、帰還後の素材残高・G・装備UID一意性・踏破回数を確認した。上記のシードは経路を実行するための固定値で、独立無作為サンプル・統計比較ではない。賞金首モードは遭遇抽選に成功する固定シードを選び、各配置のうち1戦ずつ通した（全敵組合せの全網羅ではない）。基準mainの通常スモークと修正後賞金首スモークを区別する。

```sh
node game/verification/night-audit-runtime/route-probe.mjs > route-probe.jsonl
node game/verification/night-audit-runtime/route-probe.mjs --bounty > bounty-probe.jsonl
```

## コピーコストの測定（合成セーブ、再現可能）

各条件23回（3回ウォームアップ除外、20測定）、中央値。各測定の前に保存時点から別のセッションを再生成し、基準実装と修正を交互に実行した。同時に他のシミュレーターが動作した環境であり、p90は負荷の影響を受けている。実スマホ速度や画面表示全体の指標ではない。

| 倉庫装備個数 | 町: 基準→修正 (ms) | 遠征: 基準→修正 (ms) | 遠征状態のJSON文字数 |
|---:|---:|---:|---:|
| 50 | 2.82→8.08 | 2.45→11.44 | 45,316 |
| 500 | 1.60→12.47 | 0.96→24.18 | 140,654 |
| 2,000 | 6.00→38.51 | 2.24→75.88 | 460,692 |

コピーのコスト増を確認。正規化は主にページ読込・町帰還時で毎戦闘ターンの処理ではないが、倉庫が大きい場合の実機測定は残件。コピーを省略して不正セーブ上書きを許容することは推奨しない。結果の単位は経過ms、JSONサイズは非圧縮文字数。

```sh
EQ_BASELINE_ROOT=/path/to/unchanged-main \
node game/verification/night-audit-runtime/normalization-benchmark.mjs
```

## 対応項目と限界

- A01: 旧版の個別テストのみに依存せず、現行A+D組合せの実行経路を上記179地点条件で検査、R-01あり。
- A02/A03: 現行Aの登録164素材（廃止魔素・エッセンスなし）、全123地点・159接続、ロード時の実参照と報酬IDを検証。残存する比較fixtureの削除は対象外。全数値範囲や全未使用コードの完全検査ではない。
- A04: R-01修正、現行v5新規、旧キー非参照、途中再開、明示初期化時の学習保持、保存競合・書込み失敗を関連テストで確認。実機は未検証。
- A05/A06: 戦闘勝敗の精算経路は検査済み。実戦中の行動順・スキル・異常は戦闘担当の別測定。
- A07: 強化・分解・重量・UID関連テスト。自然進行時の性能選択は未検証。
- A08/A09: 上記固定勝利スモークで通常・賞金首経路、重複精算拒否、帰還、現行素材ID/正整数を検査。失敗時の原本保持は単体・回帰テスト。全乱数種・全購入組合せ・全滅経路の全網羅ではない。
- A10: ギルド素材表示と抽選候補の回帰テスト。全実UI、スマホ実機・物理端末での視認性は未検証。
- E47: 現行発見規則の全20地域123地点到達テスト100シード成功（戦闘勝利を抽象化した探索のみ）。現実の自然育成による全地点踏破は主張しない。

## First-clear reward audit, same v5 save

Run `node game/verification/night-audit-runtime/clear-rewards.mjs`. Controlled same-site/seed 112, new party, forced battle defeat then two forced-win clears, exact public reward/save/return engine. Reopens before every battle and settlement, forces a quota/write failure on first final victory, verifies rollback of original state, retries after reopen, rejects duplicate settlement, and reconciles every received material with town storage after returning. First-clear count after defeat = 0; first successful clear = 1; repeat = 2. First material selection remains available after defeat and unavailable after clear. Tutorial jewel first result 3 vs repeat 1 (ordinary random clear reward 1 in both; tutorial guarantees only first). First selected equipment stone and imprint added only first clear. Departure UI labels initial selector 初踏破報酬 and hides it after first clear; victory displays shared generic 踏破報酬 because normal repeat-clear drops can also occur. No payout duplication reproduced. A clearer separation of guaranteed initial vs randomized recurring reward in display is a possible UX improvement, not an incorrect payout. Failure injection warning expected. Does not measure natural fight difficulty.
