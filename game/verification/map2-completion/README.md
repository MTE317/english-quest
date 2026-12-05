# MAP2全9地点：配置・画像・検証

全9地点でプレイ可能。ストーン2から、本人が入場を確定して水門の遺跡へ。岸の湿原・素材の洞窟・高難度の貯水殿を追加し、最奥からMAP6/7/8の安全なストーンに到達できる。MAP3以降の内部は追加していない。

- [通し進行と補給・再挑戦の検証](../map2-entry/COMPLETION.md)
- [★1〜3の制作素材90レシピの検証](../map2-materials/README.md)
- [承認済みのボス6体と弱点](../map2-boss-art/README.md)

## 全37種の戦闘画像

| 画像 | 名前 | 出現地点 |
| --- | --- | --- |
| ![グルヌ](../../assets/enemies/marsh_frog.png) | グルヌ | 10 |
| ![ボグル](../../assets/enemies/mud_slime.png) | ボグル | 10・16 |
| ![ウィスピル](../../assets/enemies/wisp_dragonfly.png) | ウィスピル | 10・16 |
| ![ガーディアン](../../assets/enemies/stone_statue.png) | ガーディアン | 10・09・07・17 |
| ![パピリオン](../../assets/enemies/paper_golem.png) | パピリオン | 10・07・17 |
| ![スケルトン](../../assets/enemies/skeleton.png) | スケルトン | 05・07 |
| ![ヴェノクス](../../assets/enemies/poison_spider.png) | ヴェノクス | 05・16 |
| ![モルグ](../../assets/enemies/bog_zombie.png) | モルグ | 05 |
| ![レヴナント](../../assets/enemies/wandering_armor.png) | レヴナント | 05 |
| ![サラマンダー](../../assets/enemies/fire_lizard.png) | サラマンダー | 05 |
| ![ノクレイヴ](../../assets/enemies/dark_crow.png) | ノクレイヴ | 05 |
| ![フリジア](../../assets/enemies/ice_ghost.png) | フリジア | 05 |
| ![骨鐘のヴェルム](../../assets/enemies/map2_catacombs_verm.png) | 骨鐘のヴェルム | 05 |
| ![冥燭のノクス](../../assets/enemies/map2_catacombs_nox.png) | 冥燭のノクス | 05 |
| ![ゴブリン](../../assets/enemies/goblin.png) | ゴブリン | 09 |
| ![アルブレイド](../../assets/enemies/m01_002.png) | アルブレイド | 09 |
| ![水の大クラゲ](../../assets/enemies/m02_001.png) | 水の大クラゲ | 16 |
| ![ブリガンド](../../assets/enemies/fort_bandit.png) | ブリガンド | 07 |
| ![グランドル](../../assets/enemies/map2_pass_grondel.png) | グランドル | 07 |
| ![グリモワール](../../assets/enemies/living_tome.png) | グリモワール | 17 |
| ![アプレンティス](../../assets/enemies/rogue_mage.png) | アプレンティス | 17 |
| ![シルフ](../../assets/enemies/wind_spirit.png) | シルフ | 17・11・12 |
| ![風の亡霊](../../assets/enemies/m03_001.png) | 風の亡霊 | 18 |
| ![月影海月](../../assets/enemies/exp_moonlit_lake_2.png) | 月影海月 | 18 |
| ![荒ぶる鉄塊兵](../../assets/enemies/m03_002.png) | 荒ぶる鉄塊兵 | 18 |
| ![ヴェルナガ](../../assets/enemies/map2_reservoir_varnaga.png) | ヴェルナガ | 18 |
| ![アクアガード](../../assets/enemies/map2_reservoir_aquaguard.png) | アクアガード | 18 |
| ![ミラージュレイス](../../assets/enemies/map2_reservoir_mirage_wraith.png) | ミラージュレイス | 18 |
| ![フェルガル](../../assets/enemies/canyon_wolf.png) | フェルガル | 11・12 |
| ![ハーピー](../../assets/enemies/harpy.png) | ハーピー | 11 |
| ![ストリクス](../../assets/enemies/owl_sage.png) | ストリクス | 11・12 |
| ![ヴァルストーム](../../assets/enemies/map2_trail_valstorm.png) | ヴァルストーム | 11 |
| ![トロール](../../assets/enemies/rock_troll.png) | トロール | 12 |
| ![カマイタチ](../../assets/enemies/kamaitachi.png) | カマイタチ | 12 |
| ![サンダーバード](../../assets/enemies/thunderbird.png) | サンダーバード | 12 |
| ![樹門のバルク](../../assets/enemies/map2_gate_bulk.png) | 樹門のバルク | 12 |
| ![森王シルヴァン](../../assets/enemies/map2_gate_sylvan.png) | 森王シルヴァン | 12 |

## 今回は変更しなかったもの

- 強さ・報酬の仕様調整はしない。16・18の既存由来4種は従来報酬のフォールバックを使う。新規3種の固定EXP/APは予備値で、固有素材やレシピは追加しない。
- MAP2の賞金首は配分方針のみで、個体の設計が未確定のため対象外。専用背景の新規制作、MAP3以降の内部実装、実セーブの初期化は行わない。
- 方向性を一度確認する区切り。本番公開に向けて最優先で判断するのは、ヴァルストームの強さと、霧深い湿原への短い導線の難度。数値の試算を本番データと分けて記録した。

## 表示と回帰テスト

- Chromium 320/390pxで[全37種・9地点](browser-results.jsonl)を表示・図鑑・攻撃・出題中画像・再読込まで検証。深い位置はテスト用セーブで再現。分岐8ケース、ボス12ケース、入口2ケースは別に検証し、Safari実機は未確認。
- Node全976件中973件成功。残る3件はMAP2追加前から失敗する旧戦闘保存・旧依頼精算・旧ルーン返還。
- [新規15枚の個別制作指示](PROMPTS.md)。
