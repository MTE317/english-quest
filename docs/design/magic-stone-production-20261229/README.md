# 魔石の素材と制作レシピ

[resolved.json](resolved.json) が本番データの編集元。全66系統、各等級246品、計738品。各品には等級が一致する固有素材を1個だけ指定する。賞金首45体を各1品、残る141素材を693品に割り当てる。各効果・等級で武器系統間の固有素材を重複させない。敵ごとのドロップ率は uniqueSources に記録する。

刻印石は各10地点、78地点×5種＋45地点×6種の660枠。初出★までに刻印石と固有素材を同じ地点で狙える魔石は282品。最速★は両方の入手先が存在する最小の★で、工房の制作条件には使わない。

| 地点 | 変更前 → 変更後 | 交換相手 |
|---|---|---|
| ★7 千蟲の巣窟 | 獣狩り → アンデッド狩り | ★9 光文の聖廊 |
| ★9 光鏡の妖精郷 | 沈黙 → 精霊狩り | ★10 紅蓮の錬窯 |
| ★10 禁書の深庫 | 悪魔狩り → 打撃 | ★11 死者の荒野 |

## 更新手順

1. [本番仕様](../../specs/fixed-equipment-magic-stone-release.md) と resolved.json を更新する。
2. ゲームの配置が変更された場合のみ、下の配置検査に --write を付けて live-placement.json を更新し、差分を確認する。
3. 下の生成コマンドを --check なしで実行し、game/js 配下の3つのデータファイルと [構造集計](structural-validation.json) を再生成する。
4. 次の検査を実行する。

```sh
node tools/verify_magic_stone_live_placement.mjs
python3 tools/generate_magic_stone_recipe_v1.py --check
node --test game/tests/magic-stone-economy-live.test.js game/tests/fixed-public-stones.test.js
```

candidate.json は旧配置の設計資料。stone-revision.json の効果定義は魔石カタログの生成に使用する。旧代替経路や累積素材の再割り当ては行わない。
