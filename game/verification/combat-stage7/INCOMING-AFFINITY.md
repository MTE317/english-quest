# STEP 1.1: C改の敵側計算を独立した比較条件にする

基準 main `2c949302`、棚卸しは [#531](https://github.com/MTE317/english-quest/pull/531)。
味方側のC改・成長・装備・技能は試作の既存設定をそのまま使い、敵からの属性別DEF／RES計算だけを切り替える。敵能力・属性・行動・報酬は変えない。現行ゲームと旧遠征、および試作の既定値は従来どおり。新試作を使う検証入口で、明示的に真偽値を渡す場合にだけ選べる。

- 同一の敵の斬撃＋雷攻撃で、対象のHPの減少は41→42。乱数は一致し、C50味方計算も維持する。これは合成した再現用の一撃。現行・旧遠征にフラグを与えても戦闘に反映されず、既定試作は明示OFFと同じ。
- 現行の敵を使った★1〜7・通常／ボス、目標正答率80%、各1シード（14対、28戦）。同じ敵構成・装備と初期状態で比較。14/14勝で一致、出題数・被ダメージ・終了時HPにも差なし。この標本では有効な遭遇差を観測しなかっただけで、全属性・全編成・敵新戦術の同値は示さない。
- 属性表示・C改・旧世代・MP/AP/奥義試作を含むテスト24件を実行。共有補正グループ、上限、持続・追加攻撃の統合は別の作業。

```sh
python3 game/verification/combat-stage7/master.py --output /tmp/eq-stage7-master.json
export EQ_STAGE7_MASTER=/tmp/eq-stage7-master.json
node --test game/verification/combat-stage7/runtime.test.mjs game/tests/combat-formula-prototype.test.js
node game/verification/combat-stage7/compare-incoming-affinity.mjs
```

固定した比較結果は [incoming-affinity-results.json](incoming-affinity-results.json)。
