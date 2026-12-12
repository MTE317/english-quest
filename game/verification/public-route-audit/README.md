# 公開版相当の新規6人進行を再検証する

起点: [main eb22d74c、敵行動 #572](https://github.com/MTE317/english-quest/commit/eb22d74cf39d2125d08c5b7686c628142722b91f)。本番装備・敵・戦闘フラグを変更しない。通常の新規6人、学習日誌なし、付与装備なし。実際の習得・ドロップ・町装備・買い物・強化・帰還・再挑戦を呼ぶ。戦闘コマンドは共通の自動選択なので人間の最適操作とは異なる。

```sh
node game/verification/difficulty-design/campaign-play.mjs \
  --public-audit --trace-entry --trace-progression --battles=220 --samples=3 \
  --case=public80,public65,public95 --progress > /tmp/eq-public-route.json
node game/verification/difficulty-design/campaign-play.mjs \
  --public-audit --public-branches --trace-entry --battles=170 --samples=3 \
  --case=public80 --progress > /tmp/eq-public-branches.json
```

- 解放済みワールドストーン・踏破条件・実際の出口を使う。ボスを追う経路と、獣群の谷・群生の野原・井戸側の分岐をたどる経路を分ける。
- 学習日誌は使用しないが、教材00の実出題と学習履歴・経験値補正は反映。モデルの2遠征を1学習日とする。英語の正誤乱数と戦闘の乱数を分ける。
- 初回装備更新、訪問と最初の出題累計、ボス前6人のHP/MPと個別AP、ボスの勝敗・出題を記録。実際の出題中セーブと、観測された敵の予告を種類ごとに保存して、出題・対象・手番・敵状態が同じまま再開する。
- ブラウザ試験は戦闘器具や事前装備の注入なし。隔離プロファイルで草原3戦を操作し、最初の出題再読込と戦利品を持ち帰った後の再読込を検証。

```sh
python3 -m http.server 8855 --bind 127.0.0.1
# 別シェル。Nodeから playwright-core を参照できる環境で実行。
BASE_URL=http://127.0.0.1:8855 CHROMIUM_PATH=/path/to/chromium \
  node game/verification/public-route-audit/browser.cjs
```

計測・PR更新中。井戸までの実戦エンジン試走（1シード、正答率80%設定、18戦）：草原3勝の帰還で9点を装備、グラム2戦は35問・30問で勝利。MAP2の入口に到達し、「水脈の奔流」の予告と出題の保存・再開は一致。これは★1刷新の試遊でも、MAP3以降の踏破証明でもない。
