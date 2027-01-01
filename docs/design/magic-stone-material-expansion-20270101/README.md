# 固有素材・魔石レシピの再編成 STEP3（2027-01-01）

[現行仕様](../../specs/fixed-equipment-magic-stone-release.md) ・ [旧D案（履歴）](../magic-stone-production-20261229/README.md)

## 確定内容

- 既存233種はID、名称、等級、ドロップ率を変更しない。強敵STEP5の配置を前提に、★1〜3の通常敵22種（20%）、全等級の未割当強敵100種（45%）を追加する。固有素材355種（全素材449種）、全123地点、延べ417配置。
- 強敵は全127体に素材。通常敵追加素材は各3レシピで使用し、下級246品のうち66品が通常敵素材1個で制作できる。下級の素材集中は最大20品から8品へ緩和する。
- 738品中232品の固有素材割当が変更。34品の工房解放★を早め、後退0品。初期★1の解放は42→66品。全素材を1個以上のレシピで利用、素材枠1,476。賞金首素材を使うレシピ数は92品（下級55、中級29、上級8）。
- STEP3時点では原石・刻印石・触媒・G・魔石効果・装着仕様を維持。その後の制作経済C案で刻印石必要数を1/2/3、武器触媒必要数を1/3/4に改定した（固有素材割当と解放★は変更なし）。本番制作費は従来の5,000／50,000／300,000Gを利用する。戦利品探索の90%は新素材にも適用する。
- 新規素材の個別絵は別工程。魔晶／霊核の共通絵を暫定使用する。既存233素材の個別絵は保持。未発見素材の表示・図鑑の5体討伐条件は従来どおり。
- 既存セーブの所持素材・魔石UIDと装着、および帰還済み進行★を保持する。周回シミュレーション・バランス再調整は本工程に含めない。

## 正本と検証

[resolved.json](resolved.json)：レビュー済みの全素材・全レシピ割当。
[live-placement.json](live-placement.json)：実際の戦闘編成・固定戦・賞金首／随伴敵に基づく配置。
[structural-validation.json](structural-validation.json)：生成時の構造検証結果。

```sh
node tools/verify_magic_stone_live_placement.mjs
python3 tools/generate_magic_stone_recipe_v1.py --check
node --test game/tests/magic-stone-economy-live.test.js game/tests/magic-stone-unlocks.test.js game/tests/unique-material-icons.test.js
npm --prefix game test
```

配置変更時はレビュー後に配置検査へ `--write` を指定。正本修正後は生成器を `--check` なしで実行して本番JSと構造集計を再生成する。
