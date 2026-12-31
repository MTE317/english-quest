# 魔石 B-7 実測（開発者向け証跡）

基準は旧 main b264c0f45ad07fbcf770f4a0c3f8dc019eba07f0（#995）。統合候補b12d4e7aの時点で旧一般乱数系列への変化を検出したため、報酬担当が互換用乱数消費を分離した b56e1889 で再計測。以降のB8表示・allowlist変更は性能変更ではなく、本ファイルの測定コミットには含まない。

## 実行経路・固定条件

- settle.mjs：全123地点に対し、初回/周回各3独立seed（旧b264、新b56の738対応）。実際のGameSession/startRun/startNextBattle/afterBattle/flushPendingLoot/returnToTown・売却関数を使用。戦闘は強制勝利なので、**全勝を条件とする報酬検証**であり自然攻略の勝率ではない。装備売却70%／30%を別々の複製で行う。初期Gは出発条件用の合成値で、差分だけを集計。魔石素材は無料配布しない。
- RNG独立試験：魔石報酬RNGのみ変えた新b12の246対応、他のRNGは同じ。魔石払い出しを変えた後も敵編成、G、装備個体の銘柄と品質、非魔石素材が一致するか検証。さらにb264→b56同一seed・同一敵の再現を確認。
- economy.mjs：実際に精算した遠征サンプルを使い、再サンプリング。10周均等に選ぶ同★遠征、初回メイン全踏破だけを繋ぐ条件付き進行、欲しい素材を狙う経験的ルート選択の3種類。初期在庫0、売却Gは実測、無料配布なし。作れるレシピを順に実際の見積・取引で消費、同じ在庫を二重計上しない。グローバルな最大制作数の証明ではなく、合法な貪欲方策の実行可能下限。メイン条件付き進行は発見率・戦闘敗北を省略しており自然進行と異なる。
- 各★・70/30%売却50系列、主ルート条件付きも50系列。代表18品（炎5武器系統×3等級、共通治癒×3等級）を1/6/12個ずつ12系列、80周で打切。下位帯への戻りを許し、制作等級の上限★までの地点のみ。平均/中央値/P90は未達を81周とおいた下限（81が真の達成時間とは言わない）。固有素材は3試行×初回/周回の実測再サンプリングで希少源を取りこぼし得る。取得不能と解釈しない。
- 追加効果は現行処理のまま。参考10周は周回済み地点で大分類6/詳細4、数量2、品質1、攻勢1（別々の周を含む）、3枠比較は詳細＋数量＋品質。条件付きで必要追加効果素材を既保有として、実際の見積・支払経路を通す。追加効果素材の初期保有は自然進行データから除外。補給・蘇生・情報・道具代は条件付き勝利試算では含めない。自然進行では実際の支出を記録。
- battle.mjs：旧エンジンの基準6人・同一Lv・AP・技能・固定装備+1を凍結し、通常/ボス/賞金首の実編成を各★各1、回答100/90/80%、実エンジンstandard AI、同じseedで比較。装備は合法な人工fixture（自然取得とは区別）。stock条件の魔石は精算で獲得した素材・Gだけを用い、実際のquote/craft/equipを行う。各★の独立fixtureで、過去のメイン初回＋同★再踏破在庫を使用。none条件は装着なし。同一シードで敵編成を照合し、欠損ペアは除外。上級＋中級／下級5個の容量5境界は別の人工素材fixtureによる実際の制作と装着。戦闘性能の試験で取得可能性の証明ではない。
- campaign.mjs：従来の自然進行ハーネスを再利用。セーブを新規作成、英語学習実データ・実戦・実ドロップ・現行AP/売却/補給/制作を利用。固定装備の分解を無効化した現行base、追加効果なし、通常方策、6人。変更後は制作進行★制約を外す。checkpointを残し長期継続可能。他の検証に使った人工資源はここに不使用。

## 実行例

```sh
dir=game/verification/magic-b7
# 旧/候補それぞれのcheckoutで実行する
SAMPLES=3 node $dir/settle.mjs > settlement.jsonl
SAMPLES=1 MAGIC_RNG_SALT=123456 node $dir/settle.mjs > salt.jsonl
SAMPLES=10 FIRSTS=repeat EFFECT_PROFILE=reference node $dir/settle.mjs > paid-effects.jsonl
NEW=1 STUDIES=50 TARGET_STUDIES=12 TARGET_LIMIT=80 node $dir/economy.mjs settlement.jsonl > economy.jsonl
# 旧側で作成したfixtureを新側で再使用する
STOCK=old-settlement.jsonl OUT=old-battle.jsonl FIXTURE_OUT=fixtures.jsonl node $dir/battle.mjs $(seq 1 12)
NEW=1 STOCK=new-settlement.jsonl OUT=new-battle.jsonl FIXTURE_INPUT=fixtures.jsonl node $dir/battle.mjs $(seq 1 12)
NEW=1 STOCK=new-settlement.jsonl OUT=upper.jsonl FIXTURE_INPUT=fixtures.jsonl MODES=upper-pair,upper-five node $dir/battle.mjs 12
FIXED_RELEASE=1 NEW_MAGIC=1 EFFECTS=none STOP_TARGET=map20-main PROFILE=standard MAX_TRIPS=30 MAX_BATTLES=180 CHECKPOINT=progress.json node $dir/campaign.mjs 1 magicB7A > natural.jsonl
python $dir/summarize.py raw-output-directory summary-directory
python $dir/bundle.py raw-output-directory results-directory
```

現行実行済みのファイル名、件数、基準コミットは results/manifest.json。継続中のファイルは完全なJSONL行だけを保存する。戦闘比較、条件付き成功遠征、再サンプリングによる推計、自然進行を混同しない。ユーザーへの報告に敵名・ダンジョン名・攻略情報は含めない。

## 未測定
自然進行★12全ルート完了、全職・全装備・全魔石の個別戦闘、全レシピを狙った長期自然収集は未測定。レシピ/データ/個別保存・容量回帰テストは別工程の成果を参照。ゲームの実際の勝敗、確率偏り、経済収束は条件付き試算だけから断定しない。

希少素材の外れ値追試は SITE で開発者用の対象地点IDを指定し、SAMPLES=100 FIRSTS=repeat SALT=98271 で独立周回を精算した。既存の全地点精算ファイルへ追加して、NEW=1 ONLY_TARGET=1 TARGET_ITEM=（対象品ID） TARGET_STUDIES=50 TARGET_LIMIT=80 で該当1レシピだけ再推計。全18品の比較に混ぜない。

自然進行の長期継続：MAX_TRIPS=300 MAX_BATTLES=1800 に変更し、同一CHECKPOINT、同じシード・条件で続行。途中の完全行を保存し、summaryがない場合は作業中又は中断のため完了とみなさない。native-progress.csv ではなく natural-progress.csv に★別訪問・未訪問を記録する。
並行の装備推薦刷新（#999）について：b56e1889の character.equipRecommended は新 recommendAutoLoadout に固定装備推薦を委譲しており、B5で個人Lv容量に対応していることをコード上で確認。自然進行ハーネスはこの測定コミットの実推薦処理に従う。固定装備・固定スキル・固定シードの単戦比較では推薦結果を旧fixtureとして凍結し、戦闘式の比較と自然進行における推薦の影響を分けている。

### 自然進行の検証方法バグと明示的な方策分岐

元の固定装備公開時スモークには rankCap = Math.min(fixedRelease ? 3 : 12, …) が残っており、STOP_TARGETを全MAPにしても★4以降への出発を選ばない。これはゲーム仕様ではない。元の測定ソースを campaign-capped.mjs に保存（当時runner SHA256 6cca039eed3fe960d649486e3e946c3f04f8c921875025f7cacb983c885）。再現するには独立した元commitのcheckoutでそのファイルを campaign.mjs にコピーする。

修正版は全MAPを測る条件では探索★制限の上限を12とし、既存のLv・既得装備・到達★・発見・資金・再挑戦方策はそのまま。旧実験119遠征で停止・checkpointを保存し、新ファイルへ複製して明示的にROUTE_CAP_REPAIR=1で同じシード/設定を継続。runnerの違いと修正理由をログに出し、他の設定が一致しなければ再開を拒否する。ゲーム本体や所持素材を変更しない。

    cp capped-final.checkpoint.json repaired-natural.checkpoint.json
    FIXED_RELEASE=1 NEW_MAGIC=1 EFFECTS=none STOP_TARGET=map20-main PROFILE=standard MAX_TRIPS=300 MAX_BATTLES=1800 ROUTE_CAP_REPAIR=1 CHECKPOINT=repaired-natural.checkpoint.json node game/verification/magic-b7/campaign.mjs 1 magicB7A > repaired-natural.jsonl

修正版runnerで新規開始した短期独立系列も保存する。旧の「★3まで」に限定されたデータと、修正後の自然進行分岐を区別。checkpointを改変せず追加検証に利用した。別の戦闘診断は earned-boss.mjs にて実取得checkpointの複製を用い、同じ著作済みボスの独立4乱数で満タン/60%MP/実素材による追加制作を比較した。ゲームや敵の性能は変更しない。

### 現行公開版の自然進行再測定

以前の保存済み結果は再計算しない。新規系列を作る。

```sh
PUBLIC_CAMPAIGN=1 FIXED_RELEASE=1 NEW_MAGIC=1 EFFECTS=none FOCUS=none \
  STOP_TARGET=map20-main MAX_TRIPS=220 CHECKPOINT=/tmp/campaign-new.json \
  ARENA_CHECKPOINT_DIR=/tmp/campaign-new-gates \
  node game/verification/magic-b7/campaign.mjs .9 seedA > /tmp/campaign-new.jsonl
```

現行公開版では出発前の無料絞り込みが廃止されたため、`FOCUS=none` のみ（既定値）。
旧 `FOCUS=auto` は当時のコミット／非公開の比較条件に限り、現行公開版の自然進行には使用できない。
有償効果は `EFFECTS=none` と `standard` で独立比較する。standard は現行の探索/戦闘効果だけを
実在庫・予算・1～3枠で選ぶ（発見、攻勢、魔物、賞金首の順。不要・不足時は選ばない）。
新仕様で廃止された有償装備絞り込み、品質指定、途中購入は実行しない。
戦闘のAP獲得は実報酬から計上し、AP支出・持ち帰ったAP・巻戻しによる差を分離する。
素材の抽選量と町に戻った実数も区別する。発動拒否は技能使用件数に含めない。

自然系列は初期6人固定。闘技場・転職を行ったと扱わない。
オプションのゲート保存は、実際に指定地点を踏破・条件成立した最初の観測時点で
`job_arena_N-first-observed-gate.json` / `champion_arena_N-first-observed-gate.json` を作成する。
初期の前階級未制覇の記録も含むため、別の闘技場検証では現行入場条件を再確認し、
前階級は同じ保存状態から実際に勝利する必要がある。ゲーム資産・学習データはすべて
シミュレーター専用。プレイヤーのセーブは使用しない。
