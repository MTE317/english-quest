# 検証記録

2026-12-06。基準コード`9932409b54324d2717b03c7dfe8898b61cfa8632`、最終取り込みmain`12a4b8633f1f7f12d7e7f9ab1a7449f55f1fa935`。後者の追加は設計資料だけで、`game/`、`data/`、`sim/`の差分はゼロ。

## 測定規模

| 検証 | 件数 | 意味 |
|---|---:|---|
| 実編成＋実報酬関数 | 46,080遠征 | 45地点×4季節×256seed。3経済を同一標本で比較 |
| 経済台帳 | 23,040系列 | 6遊び方×5処分×3条件×256人。供給標本のbootstrap、5進行段階 |
| 単一武器の到達 | 69,120系列 | 45地点×3条件×4目標×128人。2,000周打切りあり |
| 現行実戦エンジン | 1,080遠征 | 45地点×4季節×3正答率×2固定キット。勝利1,051件、残り29件は条件内で未踏破 |
| 強化救済期待値照合 | 100万強化 | 10成功率×10万試行、解析期待値との差0.025試行未満 |
| 長期感度 | 135条件 | ★8〜12の仮想敵数・戦闘数・強敵比率。未実装MAPの実測ではない |

経済台帳は15,300集計行、集中強化は2指標の1,080集計行。期待値に加えP05/P50/P95/標準誤差を保存。各々の試行数・意味はMETHODを参照する。

## テスト

`node --test docs/design/loot-economy-20261206/verify.test.mjs`：**9/9成功**。

- 全45地点・四季、指定個数範囲、レアリティ合計
- 全12★×10位置×通常/強敵のレア補正相殺、現行マスター不変
- 各地点の同seed再現、敵数に対する取得数上下限、固有品独立、エリート上限
- 現行のphrases/chunks 5/10/15問完了報酬、未完了拒否
- 失敗救済を含む期待試行数と乱数試行の照合
- 基本分解資源売価が装備売価を上回らないこと、返還が実消費を超えないこと
- D2の★制限・空振りなし・★4以上のC同等性
- 専用制作の実エッセンス変換、必要材料支払い、元在庫不変
- 現行強化APIで失敗消費、次回＋5ポイント救済、成功後リセット

関連既存テスト：**40/40成功**。実行対象:

```sh
node --test game/tests/gear-drops.test.js game/tests/bulk-dismantle.test.js \
  game/tests/crafted-redesign.test.js game/tests/recipe-economy.test.js \
  game/tests/authored-rewards.test.js game/tests/world-map2-bounties.test.js \
  game/tests/enchantment-redesign.test.js game/tests/learning-rewards.test.js
```

本体変更がないため全ゲームテストの再走は行わず、使った取得・分解・制作・再付与・賞金首経路を検証した。

## 再生成と整合

`EQ_SAMPLES=2 EQ_PLAYERS=2 EQ_REACH_PLAYERS=2`で別出力先へ2回実行し、**18生成ファイルがバイト一致**。これは少数条件での全処理の決定性検証で、正式46,080遠征全体を2回再生成したという意味ではない。各地点の単体再現もテストした。

```sh
EQ_SAMPLES=2 EQ_PLAYERS=2 EQ_REACH_PLAYERS=2 EQ_OUTPUT=/tmp/eq-repro-a node docs/design/loot-economy-20261206/measure.mjs
EQ_SAMPLES=2 EQ_PLAYERS=2 EQ_REACH_PLAYERS=2 EQ_OUTPUT=/tmp/eq-repro-b node docs/design/loot-economy-20261206/measure.mjs
diff -qr /tmp/eq-repro-a /tmp/eq-repro-b
```

- 194入力ファイルのSHA-256と現在の作業ツリーが一致。
- 全台帳条件で`残高平均 = 10,000G + 純収支平均`を確認。
- Markdown相対リンクの存在、生成CSV列、JSON、差分の空白、設計ディレクトリ以外に変更がないことを確認。
- 検証結果の正式測定数は`measurement-counts.json`、入力は`source-manifest.json`。
- Node性能計測は揺れるので、msのバイト一致を要求しない。ブラウザー描画・モバイル保存性能の実測は未実施。

## レビューで残す論点

1. D2は低★上位欠片を止めるための意図的な制限。レアリティ確率や取得個数は下げていない。
2. 学習粉5/10/15案は大量ドロップ経済に対応した提案であり、学習報酬の実装は別PR。
3. 装備投資の50%回収は新しい実投入台帳が必要。旧強化済み品への推測返還はしない。
4. 粉をあまり消費しない標準型・学習型では余剰が残る。全遊び方の在庫増加をゼロにするような調整は行っていない。
5. 42点キットの経済台帳は装備適性・新DEX・連結遠征・全滅を通した合法攻略ではない。統合後の実GameSession検証が必要。

本PRは設計資料と独立検証コードのレビュー用。ゲーム経済が新案へ切り替わったとは扱わない。
