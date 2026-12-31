# 実取得データに基づく闘技場・ジョブ解放回帰（2026-12-31夜間）

## 実行基準

- main `a8309361e37299a4c74291ee0f1c88b30c677f30` の本番データ・エンジン。
- CI自然進行の取得元 `b49da52bfc92dfa111baca1ddfda48ab3a206c56` は実際のGitオブジェクトを取得し、基準mainと `data` tree `0e0935cfc55c96a60f39511a483a5b642262b0f8`、`game/js` tree `0637e584d501d4c8d056c08d4675dd621f7a1f70` が完全に一致することを確認。checkpointのSHAは書き換えない。
- 後続の #1088 統合は別エンジンtreeなので、旧checkpointのSHAを偽装して「最新本番」として再開しない。本PRのCIは、最新mainとの統合状態で回帰テストも確認する。
- 既存の `earned-arena.mjs` を利用し、過去のAIから現在の `step2-simulation/replay-combat.mjs` へ切替。実行可能な対象選択・制約・分岐・反撃等を現在の検証資産に合わせる。HP/MP消費・道具・与被ダメージのテレメトリ、checkpointのtree照合、スクリプトハッシュを追加。製品コード・マスターの変更なし。
- 従来のテスト4件（未解放・未学習拒否、逃走と巻戻し、実戦と学習済みID、初回と再勝利報酬）に、checkpointの記録tree相違・合成タグ拒否の検証1件を追加。ローカル5件成功。

## ソース（すべて検証プログラムにより実取得した模擬プレイのセーブ）

`night-20261231-arena/` のgzipは元のJSON bytesを保存したもの。実ユーザーのセーブや学習記録は使用していない。レベル、装備、素材、資金、学習済みの単語を人工付与しない。独立ターゲットの前階級は同じソースの実戦勝利でのみ解放する。各ソースでは闘技場へまだ挑戦していない。

| ソース | 遠征数 | 取得時Lv | 学習問題数 | 地域ゲート取得（継承） |
| --- | ---:| ---:| ---:| --- |
| 30-trip-smoke | 30 | 10 | 969 | 1級 |
| latest-standard（コピー時点） | 62 | 22 | 2,672 | 1〜2級 |
| 180-trip-loot-search | 180 | 50 | 6,811 | 1〜4級 |
| 180-trip-standard | 180 | 55 | 8,219 | 1〜3級と5級（4級未取得のため5級へは挑戦できない） |

実際の初到達直後をすべて採集したものではない。Lv50/55は180遠征後の同系列で、先行階級には高レベル。低い階級をそこで勝っても初回攻略難易度の証明ではない。

## 再現

基準mainを含むこのPRのcheckoutを利用する。上記CI統合SHAが手元に存在しない場合は、元repoから該当commitを取得する。

```sh
git fetch --depth=1 origin b49da52bfc92dfa111baca1ddfda48ab3a206c56
OUT=/tmp/eq-arena-20261231
mkdir -p "$OUT"
for name in 30-trip-smoke latest-standard 180-trip-loot-search 180-trip-standard; do
  gzip -dc "game/verification/night-audit-current/night-20261231-arena/$name.json.gz" > "$OUT/$name.json"
done
BASE_SHA=a8309361e37299a4c74291ee0f1c88b30c677f30 ARENA_ACCURACIES=.8,.95 ARENA_TRIALS=2 ARENA_RETRIES=1 \
  node game/verification/night-audit-current/earned-arena.mjs "$OUT/30-trip-smoke.json" "$OUT/latest-standard.json" > "$OUT/early.jsonl"
BASE_SHA=b49da52bfc92dfa111baca1ddfda48ab3a206c56 ARENA_ACCURACIES=.8,.95 ARENA_TRIALS=2 ARENA_RETRIES=1 \
  node game/verification/night-audit-current/earned-arena.mjs "$OUT/180-trip-loot-search.json" > "$OUT/deeper.jsonl"
BASE_SHA=b49da52bfc92dfa111baca1ddfda48ab3a206c56 ARENA_ACCURACIES=.8,.95 ARENA_TRIALS=1 ARENA_RETRIES=1 \
  node game/verification/night-audit-current/earned-arena.mjs "$OUT/180-trip-standard.json" > "$OUT/holdout.jsonl"
BASE_SHA=b49da52bfc92dfa111baca1ddfda48ab3a206c56 ARENA_ACCURACY=.8 GATE_TRIALS=1 ARENA_RETRIES=2 ARENA_REPEAT_FINAL=1 \
  node game/verification/night-audit-current/earned-arena-gate-route.mjs "$OUT/180-trip-standard.json" > "$OUT/gate-route.jsonl"
```

最後の実取得ゲート枝は、4級の未達地点を正規に攻略できるか試す。候補はすでに発見済みで現在出発可能な地点のみを抽出。資金の半分を上限に正規ショップで持込品を購入し、既存装備・技能のままで実遠征を行う。勝利により現行の `returnToTown` で4級ゲートが実際に開いた場合だけ、その帰還後資産を使って順次闘技場を攻略する。別の系列からゲート/勝利をコピーしない。最終階級の初回勝利後だけ、残った実取得資金で再度正規補給し、同じ系列で再勝利を1回試す。これは特定の合法枝の診断であり、無誘導の自然進行や独立した5級勝率を主張しない。道中は既習単語IDを使い正答率を乱数抽選（学習記録は追加せず、経験値学習係数は中立）。闘技場の全回答も元から存在した学習済み単語のIDのみ。

## 測定結果：直接の実取得checkpoint再生

正答率80%・95%、early/deeperは各2seed、holdoutは各1seed。先行階級の再勝利、初回勝利後の再挑戦や逃走を最初の標的戦の勝率に加算しない。

| ソース | 継承★1 | ★2 | ★3 | ★4 | ★5 |
| --- | ---:| ---:| ---:| ---:| ---:|
| early（30/62遠征、Lv10/22） | 4/4 | 4/4 | 未ゲート | 未ゲート | 未ゲート |
| deeper（180遠征、Lv50） | 4/4 | 4/4 | 4/4 | 3/4 | 未ゲート |
| holdout（180遠征、Lv55） | 2/2 | 2/2 | 2/2 | 未ゲート | 前階級不足 |

| ソース | 覇者★1 | ★2 | ★3 | ★4 | ★5 | ★6 | ★7〜12 |
| --- | ---:| ---:| ---:| ---:| ---:| ---:| --- |
| early | 0/4 | 1/4 | 未ゲート | 未ゲート | 未ゲート | 未ゲート | 未ゲート |
| deeper | 4/4 | 4/4 | 4/4 | 3/4 | 未ゲート | 未ゲート | 未ゲート |
| holdout | 2/2 | 2/2 | 2/2 | 未ゲート | 0/2 | 0/2 | 未ゲート |

全161戦（139勝・16敗・6逃亡、4,315問）。初回勝利時のジョブ・素材・G、再勝利の二重付与なし（実戦48再勝利）、敗退・逃亡の持ち物/解放状態巻戻し、保存と再開を全観測で実際の処理によって確認。タイムアウト・操作ブロック0。合成fixtureでの人工勝利はこの件数に含めない。

上記で分かるのは条件付きの攻略可能性と正規精算の成立。覇者（上位課題）は初期実取得状態での難度が高い。覇者★5〜6も高レベル系列で勝てない少数例が残った。既存設計を否定する結果ではなく、試遊や追加の合法装備構成比較を優先する。

## 特定の合法な進行枝で全50職を解放した実戦結果

180-trip-standardは5級の地域ゲートを取得済みでも、4級のゲート未達で5級へ直接挑戦できない。この条件が本来の仕様通り機能することを確認。その同一ソースの発見済み4級指定地点へ、既存装備・魔石・技能と実取得資金（52,000G）からMP薬7個・上気付け薬3個（15,600G）を購入して再出発。正答率80%・実戦54問で踏破し、4級地域ゲートの新規成立を実際の保存データで確認した。

その帰還状態（Lv55、53,050G）から、既存のパーティー構成を変えず以下の順次挑戦を実行する。

| 階級 | 実戦結果 | 問題数 | 今回の解放数 | 解放後職総数（初期8職含む） |
| --- | --- | ---: | ---: | ---: |
| 1級 | 勝利 | 5 | 9 | 17 |
| 2級 | 勝利 | 16 | 9 | 26 |
| 3級 | 勝利 | 22 | 9 | 35 |
| 4級 | 勝利 | 69 | 9 | 44 |
| 5級 | 勝利 | 112 | 6 | 50 |
| 5級再挑戦 | 勝利 | 86 | 0 | 50 |

5級初回勝利後、残っていた実取得GからHP薬5・MP薬7・蘇生薬2を25,600Gで正規購入して再戦。勝利時のジョブ追加0、報酬なし、戦闘前後G27,450で一致、解放職総数50不変。最初の合法遠征と各階級初回勝利は、同条件の先行試行と6観測の全フィールドが一致した。重複の先行試行は件数に加算せず、最終枝の結果のみを保存する。準備行 `gate-route-repeat-preparation.jobCount` はセーブ内 `unlockedJobs` の生の追加42ID数であり、初期8職を含む総数は各 `arena.jobCount` の50を参照。

直接再生161戦と合法枝の6闘技場戦を合わせ、167実戦（145勝・16敗・6逃亡、4,625問）・49再勝利の二重付与なし。加えて実際の地域遠征1件54問。全観測の操作ブロック・診断タイムアウト0。**全50職の解放はこの実取得Lv55からの特定の1系列において確認した事実であり、全プレイヤーの攻略可能性や勝率を保証しない。** 5級初回112問、再戦86問と負担が大きい例として、実機試遊でのテンポ・戦術評価を今後の候補にする。

### 証跡の読み方

- 元のチェックポイントは各 `*.json.gz`。生の戦闘出力は `early-00.jsonl.gz` 等を番号順に連結、合法枝は `gate-route.jsonl.gz`。manifestと各行に元のコミット・設定・seed・src sha256があり、再現条件を復元できる。
- `SHA256SUMS` は圧縮ファイルのハッシュ。元checkpointの非圧縮SHA256は各ソースmanifestに記録。
- `unavailable` は未解放や不足ゲートであり敗戦ではない。飛躍的育成や過去のセーブ流用で未計測階級を埋めていない。覇者★7〜12は未取得・未測定。物理スマートフォンや画面UIの試験は今回のAPIレベル回帰の範囲外。
