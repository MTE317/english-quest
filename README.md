# English Quest

英単語とフレーズを学ぶファンタジーRPG。4択の英語問題に答えるとパーティーが行動する。Sランク冒険者を目指す。

## 現在の実装範囲（main）

- **冒険**：新規は6人編成でMAP1の川沿いの草原から。MAP1〜5の全45地点を実装。MAP2〜5への入口はMAP1から個別に開き、番号順の全踏破は不要。MAP6〜16は到達先のストーンのみ。詳しくは[現行マップの実装記録](docs/specs/equipment-and-world-progression-20261206.md)を参照。
- **職業・育成**：全50職の技能を実装。基本8職は初期解放、追加36職は神殿Lv2〜7で解放。伝説6職の通常解放条件は未定。冒険者ランクはE〜Sの11段階で、累積名声のみで昇格する。昇格試験・素材納品は不要。
- **装備・町**：[#306](https://github.com/MTE317/english-quest/pull/306) でDEX・個別武器と盾・装備効果・新レシピを `main` で有効化。装備はドロップ・制作などで入手し、店頭購入は不可。売却は道具屋。詳しくは[統合仕様・セーブ互換](docs/specs/integrated-rules-release.md)を参照。
- **学習**：訓練場は[学習日誌](docs/specs/study-journal.md)に置き換え。実際の学習時間を記録し、累計60分ごとに素材報酬を1回受け取れる。ゲーム内は[単語・熟語1,600件の冒険4択](docs/specs/adventure-learning.md)。新規上限は1日50・100・150語（初期値100）、同日の反復だけでは習得にならない。英作文・チャンクは外部学習とし、教材と旧履歴を参照用に保持する。学習の★難度は冒険者ランクや入場条件と独立。

**設計のみ**：防具・マント・装飾品506件の全面再設計（[#301](https://github.com/MTE317/english-quest/pull/301)）はゲームに未適用。既存の防具などは引き続き使用できる。

**確認状況**：[#306のGitHub Pages配信](https://github.com/MTE317/english-quest/actions/runs/47632684416) と[公開版](https://mte317.github.io/english-quest/game/)の有効設定を確認済み。iPhone Safari実機は未確認。

[現行仕様索引](docs/specs/README.md) · [実装台帳](docs/implementation-ledger.md) · [未解決事項](docs/specs/OPEN-ISSUES.md)

## 構成と検証

| フォルダ | 内容 |
| --- | --- |
| `game/` | ブラウザで動くゲーム本体・Node.jsテスト |
| `data/` | CSV・JSONの数値、職業、教材の正本 |
| `sim/` | 実ゲームのJavaScriptによる計測と旧Pythonモデル |
| `docs/` | 現行仕様、設計案、検証記録 |

```sh
npm --prefix game test
node game/verification/jobs-master/measure.mjs --samples=8
```

データの読み込み・ゲーム処理を変えたときはテストと実ブラウザでの確認を行う。残る設計・検証項目は[未解決事項](docs/specs/OPEN-ISSUES.md)を参照。
