# 魔石の素材と制作レシピ（D案）

**履歴資料。** 現行の固有素材・レシピ編集元と生成手順は[STEP3改定](../magic-stone-material-expansion-20270101/README.md)。以下は当時のD案。

[resolved.json](resolved.json) が当時の本番データの編集元。全66系統、各等級246品、計738品。固有素材は下級1種・中級2種・上級3種（各1個）、計1,476枠。下級は強敵・中ボス・ボス・賞金首、中級は通常敵/強敵＋中ボス/ボス/賞金首、上級は通常敵/強敵＋中ボス/ボス/賞金首2種。上級のボス系素材は相互に異なる敵、賞金首は各品最大1種とする。全素材を同じ等級帯から選ぶ。

対象233体（通常64、強敵27、中ボス26、ボス71、賞金首45）。下級37・中級97・上級99素材を全て使用。重複利用を許容しながら少数のボスへの集中、攻略対象ボス自身を要求する矛盾、制作可能時期の後退を避けた。賞金首固有素材のドロップ率80%（他の抽選と独立）。旧素材名・IDを維持、廃止したセラフィの魔晶は既存所持数のみ保持する。

制作必要数は下級／中級／上級で刻印石2／3／5個、武器別触媒2／4／6個（共通魔石は触媒不要）。

刻印石の配置は現行維持（123地点、各10地点、660枠）。同じ地点での収集は必須にしない。初出★は必要素材すべての入手先が存在する最小の★で、工房の制作条件には使わない。

## 当時の更新手順（現行は上記STEP3参照）

1. [本番仕様](../../specs/fixed-equipment-magic-stone-release.md) と resolved.json を更新する。
2. 敵の配置または固有素材対象を変更した場合のみ、配置検査に --write を付けて live-placement.json を更新し、差分を確認する。
3. 生成コマンドを --check なしで実行し、game/js 配下の3つのデータファイルと [構造集計](structural-validation.json) を再生成する。
4. 次の検査を実行する。

```sh
node tools/verify_magic_stone_live_placement.mjs
python3 tools/generate_magic_stone_recipe_v1.py --check
node --test game/tests/magic-stone-economy-live.test.js game/tests/fixed-public-stones.test.js
```

candidate.json は旧配置の設計資料。stone-revision.json の効果定義は魔石カタログの生成に使用する。旧代替経路や累積素材の再割り当ては行わない。
