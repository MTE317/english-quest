# STEP5：勝率・遠征集計の契約

検証専用。敵能力、ゲーム本体、図鑑には手を加えない。出力単位と分母を分け、未到達・未測定・異常終了を敗北にも勝利にも数えない。

```sh
node --test game/verification/difficulty-step5/report.test.mjs
node game/verification/difficulty-step5/report.mjs runs/*.jsonl --coverage plan.json --out result
```

パスは設置先に合わせる。入力は1試行1行のJSONL、または `[{…}]` 形式のJSON。複数シャードを一度に渡せる。必須項目は `star, stage, siteId, mode, accuracy, partyId|partySeed, seed, outcome`。単戦では `enemyClass` も必須。 `partyId` は実際に保存された状態の識別子、`partySeed` はその独立した元系列。実在する同一系列で装備・ジョブを合法的に切り替える際に `pairId`（なければ `partySeed`）を共通にすれば、編成別の対応比較が可能。試行の一意性に必要なキーを同じにして再投入すると集計を停止する。

- `stage`: S0〜S4。 `mode`: `battle` / `expedition`。 `enemyClass`: `normal` / `elite` / `midboss` / `boss` / `bounty`。 `encounterId` と `enemyIds`（配列）は任意だが、個々の調整候補を特定するには両方推奨。敵の重複は保持する。
- `profile`: 行動方針（`beginner` / `standard` / `expert` など）、`composition`: 編成、`season`: 季節、`diary`: 日誌利用、`route`: 早期／前★育成等、`sampleSource`: 実到達／モデリングの区別、`countermeasure`: 対策の有無・方法。別の編成・季節・ルート・対策を混ぜた地点集計と、分けた明細を両方出力する。生の比率は実際に渡された試行配分に基づくため、異なる配分で作った地点間を同じ母集団とみなさない。
- `accuracy`: 60、80、100（0.60のような割合も可）。日誌・正答率が異なる試行は混ぜない。基準値との主比較は80%・日誌なし。それ以外は感度として読む。
- `outcome`: `win`、`loss`、`wipe`、`return`、`clear`、`timeout` 等。遠征の `bossReached,bossWon,wiped,returned,traversed` は boolean。戦術帰還の指標は勝利後の通常帰還と区別して実装側で指定可能。ボス未設置は `bossPresent:false`（中ボスは `midbossPresent:false`）または到達・撃破を未定義にして、倒さなかったと扱わない。
- `rounds,questions,hpSpent,mpSpent,itemsUsed,alchemyUsed,knockouts,initialDamagePct,hpRemainingPct,mpRemainingPct,incapacitations,statusApplications,weaknessHits,resistedHits` は測れた値のみ。アイテム系は個数または「道具ID→使用個数」のマップ。HP・MPの累積支出と終了時残存率は別指標。初動被害は「第1巡の味方が実際に受けたダメージ÷開始時の総最大HP」を優先。名前が `*Pct` の入力は必ず100倍済み（例: `0.6` は0.6%）、集計CSVは0〜1を基準とする割合。測定していない消費をゼロと入力しない。
- `--coverage` は任意の計画行配列。例: `[{"star":7,"stage":"S4","siteId":"example","role":"boss","mode":"battle","accuracy":80,"diary":false,"n":200,"reason":"未到達ならその旨を明記"}]`。与えられた条件の実記録数と有効試行数を記録。未到達の理由は計画側の文字列を残し、集計側は推測しない。

## 主な出力

- `battles.csv`：星別、地点別、地点内の編成・季節・ルート・対策別、個別編成別。勝-試行、#609の目標と差（ポイント）、Wilson 95%、独立した元パーティー系列単位の再標本化95%（30戦・3元系列以上）。前者は戦闘試行を独立と置いた条件付き区間、後者は採取済み状態への感度。どちらも全プレイヤーへの外挿ではない。
- `expeditions.csv`：踏破・全滅・帰還の分母は有効遠征。ボス到達は到達が記録された遠征、到達後撃破は到達し勝敗が記録された遠征。単戦目標とは比較しない。HP/MP・補給・戦闘不能・巡・出題の各値に観測件数を併記。
- `compositions.csv`：同じ地点・敵分類・方針・正答率・日誌・季節・ルート・対策の差を探索。編成だけを変えた同じ元系列、戦闘シード、敵編成で対応する試行も別集計。単純な勝率差は因果ではない。
- `coverage.csv`：検証計画と観測結果の差。未測定をゼロにしない。`priority.csv`：次工程の調整候補。予備フラグは調整を指示しない。

方向判定は200戦以上・独立した元パーティー3系列以上・想定端事象5件以上を満たし、Wilson区間と元パーティー再標本化区間が目標±許容差の外側で同じ方向を示すときだけ。許容差は原則5ポイント、端（5%以下、95%以上）は目標側の端からの距離の半分を上限。例：99.9%には最低5,000戦、0.5%には最低1,000戦。満たさない大きな差は `large_gap_unconfirmed`。この最小値は精度の保証ではなく、区間幅を見てよい。候補は複数比較の探索であり確定判定ではない。

通常戦で目標に近く勝利時巡数中央値が3を超える場合は「長い」の暫定観点。初動の40%以上被害が観測された比率30%以上、行動不能／耐性命中が平均1以上などは対策を調べる目印に過ぎない。各指標が30戦以上観測された場合のみ出す。ボスでは初動被害・消耗・発動を並べ、通常戦の3巡目標を流用しない。
