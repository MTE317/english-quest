# MAP1 敵編成のグラフィック（#257）

元のBの共通指示と3種の見本を使い、欠けていた17種（新規14種＋既存マスター3種）を1体ずつImageGenで制作。通常敵・賞金首は48px、モルドレッドは64px。井守のグラムと荊冠王は #255 の64px・72px版を最新mainへ移し、戦闘中のサイズや影のルールは #254・#259 を維持。

| グラフィック | 敵 |
| --- | --- |
| ![スライム](../../assets/enemies/slime.png) | スライム |
| ![スクル](../../assets/enemies/nut_squirrel.png) | スクル |
| ![ラットル](../../assets/enemies/cave_rat.png) | ラットル |
| ![ヴェスパー](../../assets/enemies/cave_bat.png) | ヴェスパー |
| ![モルキノ](../../assets/enemies/poison_cap.png) | モルキノ |
| ![ピクシー](../../assets/enemies/prank_pixie.png) | ピクシー |
| ![アラネア](../../assets/enemies/m01_001.png) | アラネア |
| ![ワーグ](../../assets/enemies/wolf_pup.png) | ワーグ |
| ![ゴブリン](../../assets/enemies/goblin.png) | ゴブリン |
| ![アルブレイド](../../assets/enemies/m01_002.png) | アルブレイド |
| ![リュネット](../../assets/enemies/m01_006.png) | リュネット |
| ![ポルニル](../../assets/enemies/pollen_bug.png) | ポルニル |
| ![ネヴェル](../../assets/enemies/snow_hare.png) | ネヴェル |
| ![リュミエル](../../assets/enemies/glowmoss_sprite.png) | リュミエル |
| ![マイコニド](../../assets/enemies/mushroom_soldier.png) | マイコニド |
| ![谷跳びのグルネ](../../assets/enemies/map1_valley_frog.png) | 谷跳びのグルネ |
| ![谷翅のウィスパ](../../assets/enemies/map1_valley_wisp.png) | 谷翅のウィスパ |
| ![土潜りのネブラ](../../assets/enemies/map1_valley_burrower.png) | 土潜りのネブラ |
| ![針翅のノクシア](../../assets/enemies/map1_valley_needlewing.png) | 針翅のノクシア |
| ![苔角のフェルン](../../assets/enemies/map1_valley_mossstag.png) | 苔角のフェルン |
| ![裂糸のヴェノラ](../../assets/enemies/map1_valley_weaver.png) | 裂糸のヴェノラ |
| ![角殻のカルド](../../assets/enemies/map1_valley_hornbeetle.png) | 角殻のカルド |
| ![灰牙のヴォルク](../../assets/enemies/map1_valley_greymane.png) | 灰牙のヴォルク |
| ![谷風のルクス](../../assets/enemies/map1_valley_hawk.png) | 谷風のルクス |
| ![岩針のグラニス](../../assets/enemies/map1_valley_rockscorpion.png) | 岩針のグラニス |
| ![崖駆けのラズカ](../../assets/enemies/map1_valley_ridgecat.png) | 崖駆けのラズカ |
| ![鉄牙のボルガ](../../assets/enemies/map1_valley_ironboar.png) | 鉄牙のボルガ |
| ![荊糸のヴェルナ](../../assets/enemies/map1_castle_weaver.png) | 荊糸のヴェルナ |
| ![嘆きのレイス](../../assets/enemies/map1_castle_wraith.png) | 嘆きのレイス |
| ![荊冠の黒騎士](../../assets/enemies/map1_castle_knight.png) | 荊冠の黒騎士 |
| ![鉄喰いワーム](../../assets/enemies/iron_worm.png) | 鉄喰いワーム |
| ![呪いの像](../../assets/enemies/cursed_idol.png) | 呪いの像 |
| ![骨の騎士](../../assets/enemies/m04_007.png) | 骨の騎士 |
| ![井守のグラム](../../assets/enemies/map1_well_keeper.png) | 井守のグラム |
| ![荊冠王（仮）](../../assets/enemies/map1_castle_lord.png) | 荊冠王（仮） |
| ![カラブス](../../assets/enemies/map1_carabus.png) | カラブス |
| ![レプス](../../assets/enemies/map1_lepus.png) | レプス |
| ![アペル](../../assets/enemies/map1_aper.png) | アペル |
| ![ファレナ](../../assets/enemies/map1_phalena.png) | ファレナ |
| ![フロルラ](../../assets/enemies/map1_florula.png) | フロルラ |
| ![コボルト](../../assets/enemies/map1_kobold.png) | コボルト |
| ![ラスカル](../../assets/enemies/map1_rascal.png) | ラスカル |
| ![マルジン](../../assets/enemies/map1_malgin.png) | マルジン |
| ![ニクテル](../../assets/enemies/map1_nycter.png) | ニクテル |
| ![ヴェスティ](../../assets/enemies/map1_vesti.png) | ヴェスティ |
| ![モルドレッド](../../assets/enemies/map1_castle_mordred.png) | モルドレッド |
| ![アルミラージ](../../assets/enemies/map1_bounty_almiraj.png) | アルミラージ |
| ![オベロン](../../assets/enemies/map1_bounty_oberon.png) | オベロン |
| ![グリムガル](../../assets/enemies/map1_bounty_grimgar.png) | グリムガル |

[実画面Chromium検証](browser-results.jsonl)：スマホ幅320/390pxで50ケース、全49種・9地点。画像の寸法、戦闘と図鑑の表示、対象選択、出題・再読込を確認。戦闘は実データから組み立てたテスト用セーブで再現。Safari実機は未確認。

[賞金首と戦闘バランスの検証](../map1-encounters/README.md)／[個別の制作指示](PROMPTS.md)
