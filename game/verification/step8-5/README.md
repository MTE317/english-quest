# STEP8-5 正式反映版・自然育成の再検証

## 対象・範囲

- STEP8-4 本体PR #905 の head `ab5f338bd72849450eb631b88637fdbe6136c237` / tree `7e08cfa56224ebd01b321bcbf9e8a48828d18dd0` と、検証開始時の main `79e4013ba127879f32d156b18e4c0d9715d16172` の5件の施設UI変更を統合した検証対象 tree `0d5c86e91a52a9c2b85c3ced873d8609f0165ad5`。当該UI変更はNodeの戦闘・町取引・学習処理と独立。検証期間中の並行main更新は固定した対象へ混ぜない。
- STEP8-2/3の監査依存は #901 の head `b51a72d5e8db9ba6fd9364ba599c5f50f9120e43` / tree `f84a608016c2beddfe1e5cef7d675caf61a4dbfd`（2監査ディレクトリ76ファイル正本一致）。以前の監査を変更しない。
- STEP8-4実測の★1〜2の4条件の終了セーブ（seed317、正答率100/90/80%と香なし100%）から継続。初期1万Gの自然育成、実取得した装備・資材・転移石・職解放・学習データをそのまま使用。レベルや資源・踏破の注入をしない。各★の終了条件は全員Lv(★×10)以上＋同★地域ボス等の踏破であり、全地点・全50職・全イベントの完全攻略ではない。
- 本体の変更ではなく自動プレイヤーによる検証。装備・購入・調合・スキル・強化・戦闘・報酬・探索・学習を実際の関数で実行。180回答/日の仮想時計。戦闘中は計算メモ化の既存検証フックを使用。1条件1シードを使った自然経路の比較であり、母集団勝率推定・厳密な対照試験・人間の実時間を意味しない。
- 全カテゴリ共通3枠で攻勢・浄化・報酬香を選択し、対象★推薦を使うSTEP8-4の自動プレイヤー方策で継続。任意の魔素予備12個分を確保するため、報酬香のみ警告時に購入を見送る。プレイヤーへ制限を課していない。
- 本体、セーブ形式、敵配置・報酬、道具価格、AP等は変更しない。新しいCI検査は記録の整合性に限定。

## 再現手順

全コマンドはリポジトリルート。プログラム生成以外は任意の検証用ディレクトリを使用する。ゲーム本体のデータを上書きしないこと。

```sh
bash game/verification/step8-5/prepare.sh
work="$(mktemp -d)"
for c in 1-standard .9-standard .8-standard 1-none; do
  file="$c"; [[ "$c" != .* ]] || file="0$c"
  mkdir -p "$work/step85-boundaries/$c"
  gzip -dc "game/verification/step8-5/results/$file-star2.state.gz" > "$work/step84-final-$c.state"
  cp "$work/step84-final-$c.state" "$work/step85-$c.state"
  cp "$work/step84-final-$c.state" "$work/step85-boundaries/$c/star2.state"
  gzip -dc "game/verification/step8-5/results/$file.jsonl.gz" | head -n 2 > "$work/step84-final-$c.jsonl"
  SEED=317 ACCURACY=${c%-*} INCENSE=${c#*-} RECOVERY=efficient LAST_STAR=12 \
    BATCH_LEARNING=1 ROUTE_POLICY=adaptive MAX_RUNS=110 \
    STATE_FILE="$work/step85-$c.state" BOUNDARY_DIR="$work/step85-boundaries/$c" \
    node --import ./game/verification/champion-arena/memoize.mjs game/verification/step8-5/campaign.mjs \
    > "$work/step85-$c.jsonl" 2> "$work/step85-$c.err"
done
node game/verification/step8-5/collect.mjs "$work" "$work/collected" --complete
```

既存のセーブを変更しない。初期の★1〜2はSTEP8-4の原ログ、★3以降は同じセーブからの継続。星境界は保存直後の実状態を利用し、後続セーブから遡って推測しない。途中のログを完成扱いしない。

### お香なし序盤の分離診断

別の新規開始から正答率100%、香なし、seed317、★1〜2で実行。STEP8-4方策を対照とし、以下の環境変数だけを切り替えて、別々の状態ファイルに保存する。

| 変数 | 変更した検証用判断 |
|---|---|
| `RECOMMEND=default` | 対象★指定なし |
| `BATTLE_RECOVERY=original` | 戦闘中と戦闘後の回復の判断を従来方策へ |
| `COMBAT_RECOVERY=original` | 戦闘中のみ従来方策へ |
| `FIELD_RECOVERY=original` | 戦闘後のみ従来方策へ |

`LAST_STAR=2 BATCH_LEARNING=1 ROUTE_POLICY=adaptive ACCURACY=1 INCENSE=none SEED=317 RECOVERY=efficient`。蘇生薬の新仕様、正規購入、ゲーム本体の回復処理は不変。シミュレーターの戦術を比較するもので、プレイヤーの自動戦闘仕様に変更を加えるものではない。

### 命の雫の供給方針

100%香ありの同一★2完了セーブのコピーから★3だけ再プレイ。対照は薬を2個まで補給する主系列、候補は `LIFE_BUDGET=reserve100k` で町の所持金が10万G未満なら新規購入を控える。価格や効果、既存在庫、正規購入制約は不変。10万Gは検証用の目安であってゲーム制限ではない。

### 後半の追加検証

実際の★12の終了セーブのコピーを使用する。転職・エンチャント/数値再抽選は `transactions.mjs` で正規取引。★12覇者は `arena.mjs` で元の正答率・6シード・自然/供給/育成+供給の3条件。自然も今回の主系列と同じ回復判断を用い、供給と育成+供給はexpert戦術。報酬確定・元セーブへの書き戻しはしない。闘技場の供給と戦術は同時に変えるため、購入単独の効果とは断定しない。

```sh
for c in 1-standard .9-standard .8-standard 1-none; do
  CASES="$c" BOUNDARY_DIR="$work/step85-boundaries" node game/verification/step8-5/transactions.mjs
  CASES="$c" BOUNDARY_DIR="$work/step85-boundaries" node --import ./game/verification/champion-arena/memoize.mjs game/verification/step8-5/arena.mjs
done
node --test game/verification/step8-5/results.test.mjs
```

### 集計上の注記

- 店支出は実際の購入総額。蘇生薬消費数×現行単価は買い直す場合の名目額であり、購入した額とは限らない。
- 魔素・強化石の総在庫は全等級合計。対象★換算は実際の `manaPlan` と下級3:1の強化石換算を使う。強化不足は延べ再評価回数で、不足個数ではない。
- 過去の通常/強敵分類には旧参照があったため、比較する場合は道中戦の合計を優先する。★ごとにルートや前回の失敗、ドロップなどが変わるので差分の単純因果解釈を避ける。

### 対象★推薦の実在庫再確認
各条件の★2〜12の保存直後の町セーブをコピーした44境界。次★（★12は★12）で指定なしと対象★指定ありを比較。UID総数・重量・Gが不変のことを検証。攻撃・防具不足の補正係数を確認するが、そのまま実戦の勝率や支援・回復能力を断定しない。

```sh
node game/verification/step8-5/gear-check.mjs "$work" "$work/collected" --complete
```

### ★11〜12の供給方策比較（90%・80%）
前回の自然育成では両条件に上位回復の補充や攻略先選択の改善が必要になった。今回も通常の主系列とは別に、実測★10終了セーブのコピーから上位回復品を優先して補充し、Lv目標に達した場合は未踏破の合法なボス経路を優先する試行。予算は従来の★×4,500Gから★×9,000Gまで（所持金28%上限は維持）、通常の購入手続きと所持制約を使用する。回復道具の価格・効果、資材、装備、敵能力は変更しない。元セーブの資源を変更しない。

```sh
for c in .9-standard .8-standard; do
  mkdir -p "$work/step85-boundaries-upper/$c"
  cp "$work/step85-boundaries/$c/star10.state" "$work/step85-upper-$c.state"
  cp "$work/step85-upper-$c.state" "$work/step85-boundaries-upper/$c/star10.state"
  SEED=317 ACCURACY=${c%-*} INCENSE=standard RECOVERY=efficient LAST_STAR=12 \
    BATCH_LEARNING=1 ROUTE_POLICY=adaptive MAX_RUNS=110 SUPPLY_UPPER=1 FINISH_ROUTE=1 \
    STATE_FILE="$work/step85-upper-$c.state" BOUNDARY_DIR="$work/step85-boundaries-upper/$c" \
    node --import ./game/verification/champion-arena/memoize.mjs game/verification/step8-5/late-campaign.mjs \
    > "$work/step85-upper-$c.jsonl" 2> "$work/step85-upper-$c.err"
done
```

### ★12覇者・予告攻撃に対する防御の追加比較
90%・香なし100%の実セーブのみ、供給条件と同じ6シードで、既存の予告攻撃を表示している敵がいて対象のHPが70%未満の場合に防御を優先する方策を追加比較。ダメージ軽減の注入、敵行動の変更、報酬獲得はなし。
```sh
CASES=.9-standard,1-none BOUNDARY_DIR="$work/step85-boundaries" node --import ./game/verification/champion-arena/memoize.mjs game/verification/step8-5/arena-guard.mjs
```

## 結論と次工程

- 4条件の通常方策全て、初期から★12・Lv120・町帰還まで到達。合計81,862問・1,537遠征・86全滅・42撤退。前回の4系列は83,649問・1,633遠征・235全滅・158撤退。経路・装備・供給が異なるため差を個別の本体変更に帰属させない。
- 蘇生3種の価格・効果を維持。序盤の命の雫の買い過ぎを控える診断では消費26→9個、道具支出182,700→98,200G、2全滅のまま。ただし遠征24→34回、同一セーブからの異なる自然経路。購入制限は設けない。
- 対象★推薦は44境界で2★以上武器不足53→29人分。防具悪化1件のトレードオフがあり、比較・警告を残す。新たな一律装備補正変更は不要。
- ★12まで枯渇で中断した系列なし。魔素は次★に換算すると序盤・中盤の不足が残る。12個の任意予備警告と精霊招きの香の単価調整は維持、一律増量を見送る。★10の育成繰り返しは低めの敵Lvの安全経路をヒューリスティックが選択した影響を含む。
- 終了G約2,496万〜3,416万。武器6本のエンチャント候補・数値再抽選で293〜417万G、追加転職18件で未使用APが約9〜10万→26〜36前後に減少。ゴールド・APの一律減額/増額は見送る（全職・全装備厳選の上限を意味しない）。
- ★10 MAP6の調整対象は100%自然系列で踏破。他条件の自然経路は未選択、★12 MAP19の調整対象は4主系列の自然経路で未踏破。両対象の固定条件192戦はSTEP8-4参照。今回の地域ボス突破は同★の別地点も含む。
- ★12覇者は最難関を維持。自然/供給/追加育成の84戦（基本72＋予告防御12）で、香なしの実セーブは0/6→0/6→1/6、90%は0/6→2/6→2/6、80%は2/6→6/6→5/6、100%は3/6→6/6→6/6。元育成・各正答率が異なるので横比較から正答率の因果効果を推定しない。香なしの供給は1回の実育成セーブに依存するため、弱体化する前に固定戦術・耐久装備・ジョブ/技能の別構成で追加診断を推奨。今回の予告防御優先方策は改善を確認できず不採用（香なしでは置換自体0件）。
- 今回は監査データと整合性CIのみの変更。難易度・価格・経験値・回復・アイテム仕様の追加変更なし。
