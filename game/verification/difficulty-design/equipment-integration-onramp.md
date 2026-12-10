# 装備・付与の統合検証①：無料回復後の自然進行

装備再設計の工程⑦の途中記録。土台は #482 の main `a807531bcf1b444576bd8bf974b69846e90229f2`。本編変更・マージは行わない。

- #482で消えた宿泊・蘇生費を旧検証ランナーが参照し、現行mainで動かなかった。公開ゲームと同じ町での全回復を使い、全滅から戻った直後は全員の復活・HP/MP・状態解除を実処理に対して確認する。全滅時に遠征戦利品を確定しないゲーム仕様は変えない。
- 統合は [銘柄 #487](https://github.com/MTE317/english-quest/pull/487)、[敵固有枠 #483](https://github.com/MTE317/english-quest/pull/483)、[MND #485](https://github.com/MTE317/english-quest/pull/485) の実装候補を合わせた検証用。行動阻害・付与の重複 [#486](https://github.com/MTE317/english-quest/pull/486) は無効、[割合幅 #484](https://github.com/MTE317/english-quest/pull/484) は現行。比較元の回復・通常レア率も #482 のもの。敵能力と難易度は双方とも現行値。
- 新規6人、80%正答、学習日誌なし、補給あり。両条件同じ2シード、各70戦上限、計280戦。装備は入手して安全帰還したものだけ使用。全滅後は既クリアの通常地点で補給する。同じ初期条件だが、新しい抽選は乱数を消費するため70戦後の遭遇を固定した比較ではない。
- [結果](equipment-integration-onramp.csv)：両条件とも2/2が70戦まで続けられたが、到達は★2基準ボス撃破まで。初回全滅後に★2の装備可能品を初めて安全に持ち帰るまでは全系列で4戦。現行25・59問、統合候補42・27問。試行数が少なく、負担の差は断定しない。旧有料回復による打ち切りと、現行の森王の門の攻略負担は別問題。
- 集計上の「装備可能」は誰かの装備枠に入れられる品で、すべてを装備変更した意味ではない。★3〜7の自然進行、賞金首・季節差・学習日誌込み、複数特化構成、難易度再設計を含む統合比較は未完了。旧価格の結果を新経済の根拠にしない。

同じ版の装備候補を載せた検証用ブランチで実行する。mainで実行する場合、`current` は現行の再現用、`combined` は未統合の機能を有効にはしない。

```sh
node game/verification/difficulty-design/campaign-play.mjs --samples=2 --battles=70 --case=supplyOnly --rules=current
node game/verification/difficulty-design/campaign-play.mjs --samples=2 --battles=70 --case=supplyOnly --rules=combined
```
