# 追加職の試遊 1：聖騎士・狂戦士・侍

基準 main `83a92ea28d721fb5e067df0ae5d8c4371e69b298`（#546反映）。既存の解放・転職支払い条件を変更せず、同じ初期追加職の中から武器系3職を先行する。現在のゴールドによる解放では追加職は同じ費用段階なので、一覧順が厳密な進行順を表すわけではない。

| ジョブ | アクティブ | パッシブ | 奥義 |
|---|---:|---:|---:|
| 聖騎士 | 9 | 6 | 1 |
| 狂戦士 | 8 | 6 | 1 |
| 侍 | 8 | 7 | 1 |

既存の技能IDは維持し、#515の設計ID・効果値・ランク・AP・容量で47件を登録。加護・反撃枠、怒気、構えのタイミング、次攻撃の消費を通常エンジン経路に接続。防護式Bの未確定部分は公開版の聖騎士が使うRES防護式を暫定維持し、武器種が明記されていない技能は既存の対応技能から暫定継承した。設計最終値の確定ではない。

`python3 scripts/play-skill-refresh.py` を起動し、新しい（別ブラウザプロファイルの）セーブを作り、町の神殿で解放・転職する。新しいローカル試遊のみ世代3。#546の世代2セーブは基本8職の刷新と、今回3職の旧技能を維持する。世代1および通常版セーブも既存挙動を維持する。公開の有効化フラグ・解放条件・既存AP・敵・難度は変更しない。

テストでは3職とも実際の解放・初回転職の支払いを通し、47件の全ランクの習得・強化APと装着、聖騎士の加護更新（無効対象なら消費なし）、狂戦士の問題再開後のSTR強化とDEF低下、侍の排他的な3行動の構え、全3奥義のEX100と対象別効果を確認した。テスト用の予算を用いたため、入手ペースや通し難度の測定ではない。その他の各効果の個別戦闘・広範な継承ビルド・実機は未検証。

```sh
python3 game/verification/combat-stage7/master.py --output /tmp/early-additional-master.json
node scripts/build-early-additional-refresh.mjs /tmp/early-additional-master.json >/tmp/early-additional-skills.json
cmp /tmp/early-additional-skills.json data/early_additional_skill_refresh.json
node --test game/tests/{early-additional-skill-refresh,warrior-skill-refresh}.test.js
```
