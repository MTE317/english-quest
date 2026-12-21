# English Quest

4択の英語問題に答えて戦う、ブラウザ向けの学習RPGです。[ゲームを開く](https://mte317.github.io/english-quest/game/) · [現行仕様索引](docs/specs/README.md)

- **冒険**：新規は6人で川沿いの草原から。MAP1〜5の45地点を実装。MAP2〜5はMAP1から分岐し、番号順の全踏破は不要です。[MAPと遠征](docs/specs/dungeon-flow-ui.md)
- **育成**：基本8職は開始時に解放済み。追加36職と伝説6職は、闘技場★1〜5級の初回勝利で段階解放します。レベル上限は120です。[闘技場とジョブ解放](docs/specs/job-arena.md) · [戦闘と育成](docs/specs/combat-and-jobs.md)
- **装備**：戦闘で武器・盾・防具・マント・装飾品を獲得。工房で強化・再付与・移植・分解し、魔素を強化の節目や探索香の調合に使えます。道具屋で魔素5個を1つ上の★の魔素1個に交換できます。[装備と工房](docs/specs/equipment-crafting.md)
- **学習**：冒険では単語・熟語の4択と復習、町では外部学習を学習日誌に記録して素材ガチャを引けます。[単語学習](docs/specs/adventure-learning.md) · [学習日誌](docs/specs/study-journal.md)

ゲーム保存はv5。旧ゲーム進行は新規開始となり、単語・復習履歴、学習日誌・詠唱記録・設定を維持します。[保存契約](docs/design/legacy-cleanup-save-v5-20261219.md)

上記はリポジトリの実装範囲です。設計と履歴、照合したmainのSHA、未確認事項は[仕様索引](docs/specs/README.md)を参照してください。

## 開発と検証

| フォルダ | 内容 |
| --- | --- |
| `game/` | ビルド不要のゲーム本体、Node.jsテスト、検証記録 |
| `data/` | CSV・JSONの設定・マスター・教材 |
| `sim/` | 実ゲームのJavaScriptによる計測と旧Pythonモデル |
| `docs/` | 現行仕様・設計案・履歴 |

```sh
npm --prefix game test
node --experimental-vm-modules scripts/check-game-modules.cjs
```

コード・設定の変更では、関連テストに加えて実際の画面の導線も確認します。環境・保存・データの扱いは[開発者向け案内](CLAUDE.md)、検証の残件は[未解決事項](docs/specs/OPEN-ISSUES.md)を参照してください。

公開ゲームで新規パーティーを作ると、全50職の刷新スキルを使えます。[適用条件と容量](docs/specs/combat-and-jobs.md#刷新スキル)を参照してください。
