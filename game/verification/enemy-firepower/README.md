# 敵火力比較：レビュー用検証
基準コミット: `f04ce897fd2a660a4685da8e611ea49bc8d990e4`。
この時点のPR差分は検証コードのみ。採用ゲートを通る個体のSTR/MAGだけを後続コミットに入れる。敵の他の能力・行動・付与・報酬、味方、公開設定は変えない。個別の戦術データは開発者用の測定出力に限る。

- `measure.mjs` は現行の公開フラグ・編成生成・敵行動ルール・戦闘処理を利用。編成・行動・解答用シードを固定。正答率80/95%。基本6職・地点★の基準APを共通とし、コモン・強化+0・ランダム付与なし、重量制限内。銘柄固有効果は実値。固定レベルの合成パーティーと自然進行状態は別集計。通常攻撃のみは選択コマンドの制約で、発動済みパッシブや強制行動を無効化しない。
- `--mode probe` は武器・マント・装飾を固定し、防具・盾のみ差し替える。満タンから敵の1行動を同じ抽選で発生させる診断（勝率試験ではない）。同じ技・対象だけを対にし、物理STR／魔法MAGチャネルを分ける。防御試験は同じ1行動の前に現行の防御を正解で実行。
- `stages.mjs` は現在の自然進行で実際に保存された状態を読み、S0〜S3の勝率・連戦を測る。支払えない装備・試作品は注入しない。道具の渡し方、未到達、タイムアウトが勝敗の分母に与える影響を区別。
- スクリーニングでは変更幅を広く探索するが、それ自体を採用理由にはしない。段階別の目標（通常 S0 90%/70%、ボス S1 30%/10%、S2 70%/30%、★4以降 S3 70%）に対し、改善に見えても既存の攻略を悪化させない。採用には一撃診断、異なるシード、実際の連戦と対象箇所の合否を要する。勝率はWilson 95%区間を併記。未観測は0勝ではない。

```sh
node game/verification/enemy-firepower/measure.mjs --star 5 --mode repro --gaps 3 --lvs 17,41,50 --scale 1 --rates 80,95 --n 3 > repro.jsonl
node game/verification/enemy-firepower/measure.mjs --star 5 --n 3 --scale 1,1.5,2,3,5,8 > screen.jsonl
node game/verification/enemy-firepower/measure.mjs --star 5 --mode probe --gaps 2,1 --n 4 --scale 1,1.5,2,3,5,8 > armor.jsonl
python game/verification/enemy-firepower/report.py battle screen.jsonl --out screen.csv
python game/verification/enemy-firepower/report.py armor armor.jsonl --out armor.csv
EQ5_PREP=1 node game/verification/difficulty-step5/snapshot-run.mjs standard 13 1 160 balanced main > campaign.json
node game/verification/enemy-firepower/stages.mjs campaign.json --n 4 --route 4 --rate 80 > stages.jsonl
node --test game/tests/enemy-firepower-verification.test.js
```

`--salt` で保留したシード群、`--site` / `--roles` で地点・敵分類、`--focus` と `--only-focus true` で変更される敵を分離できる。 `--stat str` / `--stat mag` は単一能力を比較し、`--patch` は★→敵ID→STR/MAGの具体値を読み、新規遠征にプレビューを固定する。

## 最初の再現
Lv17・★2装備・通常攻撃のみで、★5の通常戦は正答80%で35/36、95%で33/36勝（12地点の抽選例）。同条件で本ボスはいずれも0/12勝。これは報告された遊び方の再現であり、プレイ中の個別セーブやボス撃破を再現したものではない。敵が行動するまでに倒せるケースは、STR/MAGだけでは勝率への影響がない。以下の測定で、物理/魔法それぞれの撃破と防具更新の境界を切り分ける。

## 再現：闘技場の実採用
実測の概要・基準・保留箇所は [結果](RESULTS.md) に分離した。候補比較を再実行するときは、闘技場マスターを基準コミットのファイルに揃えてから、次の条件で実行する（採用後マスターに倍率を重ねない）。
```sh
TIERS=1 QUALITY=ready N=24 TACTICS=tactics ACCURACY=.8,.95 MULTIPLIERS=1,.75 AXIS=str SEED=4920000 \
  node game/verification/enemy-firepower/arena.mjs > arena-holdout.json
node game/verification/enemy-firepower/natural-run.mjs current standard 701 3 74 80 > arena-natural.json
node game/verification/enemy-firepower/arena-natural-brief.mjs arena-before.json arena-after.json
```
自然進行の before/after は別々のマスターで同じ seed701–703。初回挑戦では基本8職の範囲、装備・技能・G・所持品は実際の進行から得たものだけ。開発者向けのワークフロー構成と生データは [測定時の固定ブランチ履歴](https://github.com/MTE317/english-quest/tree/532fad2b249cdbde3eb6cb08fea263689ccc9348/.github/workflows) と各 Actions アーティファクトに残した。レビュー後の普段のPRで実験を再実行しないよう、夜間専用トリガーは最終差分に含めない。

闘技場だけの対照を同じチェックアウトで試す場合は、以下の検証専用オーバーレイも使用できる。
```sh
printf '[{"id":"job_trial_v2_1","str":240}]' > /tmp/eq-arena-before.json
printf '[{"id":"job_trial_v2_1","str":180}]' > /tmp/eq-arena-after.json
EQ_CAMPAIGN_MASTER_OVERLAY=/tmp/eq-arena-before.json node game/verification/enemy-firepower/natural-run.mjs current standard 701 3 74 80 > arena-before.json
EQ_CAMPAIGN_MASTER_OVERLAY=/tmp/eq-arena-after.json node game/verification/enemy-firepower/natural-run.mjs current standard 701 3 74 80 > arena-after.json
```
