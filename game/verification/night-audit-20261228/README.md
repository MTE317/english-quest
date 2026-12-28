# 2026-12-28 夜間総合監査（再現基盤）

## 基準と作業範囲
- 開始時 main `e0b3ab77a3144aa5bc10478431086e456a0f8592`（#941）。現行の CLAUDE.md、仕様索引、公開ローダーを使用。開始時点の未マージPRなし。
- 途中で #942 `a6c40a5cf0ff78ee1cf87ffbebcee81503f5e12f` が別作業によりmainに反映。差分は `battle-skill-list.test.js` と `job-arena-v2-combat.test.js` のみ。本体/データは同一なので e0b3ab77 の計測対象を維持する。旧 CI 2失敗と修正後 CI を区別。
- #941 の Game Tests [run 52289703630](https://github.com/MTE317/english-quest/actions/runs/52289703630) は2失敗（画面の新ヘルパーがVM fixtureにない、ボス挑発の新契約を旧相性に照合）。#942 の [run 52290717103](https://github.com/MTE317/english-quest/actions/runs/52290717103) はモジュール241件、専用13/13、全体2682/2682通過。
- ゲーム・ユーザーセーブの本番変更、mainへの反映・PRマージは行わない。バランス候補は検証のみ。既存旧比較用資料を削除しない。

## 検証手段（S1〜S7）と基準

| 手段 | 目的と境界 | 評価項目（ID） |
|---|---|---|
| S1 単戦 | 公開戦闘エンジンに固定合法装備・指定Lvの独立試験。自然取得ではない | 05,06,13–23,25–32,64–71 |
| S2 連戦 | 同一遠征のHP/MP・道具・資源・帰還を持ち越し | 08,14,15,23,24,35,42,45,56,64–71 |
| S3 自然育成 | 現行A+D/v5、新規6人、実受取経験/AP/G/装備/素材、上限打切り | 19,24,26,34–55,56–63,64–72 |
| S4 方針比較 | 実際に使用した技能・回復・探索/厳選・撤退判断を記録、英語正答率と分離 | 20,25–34,35–46,50,51,61,62,66,67 |
| S5 MC | 実抽選 + 成功履歴モデル。戦闘や支払可能性を仮定する条件は別扱い | 18,20,32–42,45,48–54,68–70 |
| S6 対照 | 同じ初期状態/シード・変更一要因、乱数順分岐で限界 | 16–22,25–34,35–46,48–52,68–71 |
| S7 ブラウザ | 実操作/画面/保存/学習/音声API。合成音声・実機未確認と区別 | 01–12,54,56–63,73 |

旧 `realGameData` は明示的に旧 V4 フラグOFFのfixtureを使用するため、現行の通し計測には不適。現行 `verification/difficulty-design/live-data.mjs` はブラウザの `loadGameData` と公開フラグを使い、fetchだけローカルデータへ差し替える。旧 `step8-natural` は廃止調合/再付与/旧ルートを含むためそのまま再利用しない。`chooseAction` は模擬方策でありプレイヤーの強さを代弁しない（専用挑発や％回復道具の扱い等を検証）。

## 検証コマンド（リポジトリルート）

```
node --experimental-vm-modules scripts/check-game-modules.cjs
npm --prefix game test
node game/verification/night-audit-20261228/skills.mjs /tmp/eq-night-skills.json
node game/verification/difficulty-step13/skill-probe.mjs warrior > /tmp/eq-night-probe-warrior.json
```

`skills.mjs` は全職を検査用に解放しAPを十分供給、実際の習得・強化APIで各段階に到達し、個別装着可否・容量・AP消費を検証する。自然攻略や効果発火・職の優劣を証明しない。現行50職・850技能（461アクティブ、339常時、50奥義）、3698段階、全850個別最大強化/装着可、合計最大AP461000、初期解放8職、全職容量15/15、転職費0。個別職の最大AP5010〜12820、中央値9100、初回習得のみ950〜2140。エラー0。装備1755、素材164、ロード済モンスター1674（旧・差分候補を含むため公開個体総数ではない）。公開図鑑698、全20世界123地点602戦闘階層は別途実行データと照合。

`skill-probe.mjs` は既存の明示fixtureで、最初/最大Lvを比較し効果が本当に観測できたか調べる。現行の型変化に対して条件不足・計測エラーが発生する可能性があるため、失敗/未観測をバグとは断定しない。自然プレイでの習得・発動とは区別する。シード41,2027,930217 等はコード内に固定。各職を独立プロセスで実行して結果をチェックポイントに保存。

## 判定と残作業
`checklist.csv` は73項目の監査台帳。未実行・未確認は「未検証」とし、関連テストの成功だけで全体合格とはしない。各分野の追加再現コード、生データ・要約は順次追加する。

### 技能の初回・最大Lv発動プローブ（21:23 JST時点）
全50職850技能、1,568 endpoint contexts。旧 `difficulty-step13/skill-probe.mjs` を現行ローダーで再実行、全職の結果を保存（1職は時間切れのため同一条件再試行、最終50/50）。元の治療fixtureは新しい cure 5技能に対応する異常がなかった。`skill-probe-current.mjs` 内で現行の治療可能異常を対象に付け、実際の除去を確認した7 endpointを追加し、単に行動ログを発動の証拠としない。同じ技能の初期結果と追加結果は重複計上しない。
- 全901アクティブ・奥義 endpoint で効果観測。passive 667 endpoints のうち427効果観測、240条件不足。全スキルで723件全endpoint、726件1以上で観測。未検証passiveの専用条件再検証を継続中。
- 個別の現行マスター値・装着可否と発動を区別。現行機構の正常動作のサンプルであり、全効果・全組み合わせ・スキル性能の優劣を保証しない。
- `skill-probe-initial.json.gz` は全技能のraw、`skill-effect-endpoints.csv` は治療補足計測を反映した初回台帳（追加passiveは別記）。

```
EQ13_SKILL_IDS='V2-white_mage-A03,V2-white_mage-A10,V2-white_mage-A11,V2-white_mage-A13,V2-ascetic-A05' node game/verification/night-audit-20261228/skill-probe-current.mjs
```

### 追加passive文脈試験（21:38 JST）
初回で未観測の127技能について `EQ13_PASSIVE_CONTEXTS=4`、さらに残37技能について `=6` を使用し、専用条件・異なる固定seedで再試験。実際の技能・通常攻撃・被弾・装備取引等のnative経路で差を測る。既存 fixture の条件を利用し、戦力を配る自然育成ではない。重複キーは同一技能ID+Lvを1回として、効果観測を優先。全1,568 endpoint中1,552効果観測（アクティブ・奥義901/901、passive651/667）、841/850技能の全検査endpointで観測。残9技能16 endpointは専用機構の条件追加が必要であり、不発と断定しない。raw: `passive-probe-supplemental.json.gz`（context4/6別）、統合結果は `skill-effect-endpoints.csv`。回帰テストの通過や発動確認とは別に、同投資での比較や全Lv、全装備/継承との組合せ性能査定は未完了。

```
EQ13_PASSIVE_CONTEXTS=4 EQ13_SKILL_IDS='<IDをカンマ区切り>' node game/verification/night-audit-20261228/skill-probe-current.mjs '<job id>'
EQ13_PASSIVE_CONTEXTS=6 EQ13_SKILL_IDS='<IDをカンマ区切り>' node game/verification/night-audit-20261228/skill-probe-current.mjs '<job id>'
```

### 最後の9技能（再現確認 21:47 JST）
[専用passive発動検証](../night-audit-passives/README.md) に残9技能16 endpointの実発動・native recovery証拠を追加。作業機再プロビジョニングで当初ローカル生データが消失したため、既存公開ベースと保存済み検証コードを用いて再構築・再計測し、16条件すべて同じ結果を得た。統合集計 **850/850 ID、1,568/1,568 初回・最大Lv endpoint（901アクティブ・奥義、667passive）で効果観測**。すべての3,698育成段階で効果を発動したという意味ではない。また特殊条件の全組合せや全性能の妥当性は別課題。

## 最終成果
- [朝の総合報告 SUMMARY.md](SUMMARY.md) — ネタバレなしの結論・優先対応・試遊可否・根拠。
- [73項目の最終台帳](checklist.csv) — 16合格、48要改善/検証不足、6不合格、3人間実測未検証。修正候補は未マージのため現行公開判定と混同しない。
- [41独立開始・終端付き自然進行](natural-cohort/README.md) — 全正答率の集計、★別AP/資源/累積出題/保持率、打切り理由、図、再現手順、原本位置。50職自然解放を前提にしない。
- [全850技能3,698レベル](skill-level-effect-coverage.md) と [全144装備効果](../night-audit-affix/README.md) — 全個別効果の現行実行証跡。ただし全組合せ性能の網羅ではない。
- [全698公開敵・2,051技名条件](enemy-catalog-action-smoke.md) — 452合法編成実戦＋条件補完。全位相/出現先の確率推定とは区別。
- [全50職の追加測定](role-strengthen/ROLE_STRENGTHEN_REPORT.md) と [専門職の配置比較](role-niche/ROLE_NICHE_REPORT.md) — 適切な役割・AIの検証を先に行い、強さを一律変更しない。
- [装備保持・既存耐性有料対策・転職の対照](earned-interventions/README.md)、[経済10系列subset](postgame-economy/README.md)、[終盤実取得UI](../night-audit-browser/late-earned/README.md)。
- [公開64アセットの直接照合](public-byte-check.md) — 最新mainと実公開内容64/64一致、読み取りのみ。
