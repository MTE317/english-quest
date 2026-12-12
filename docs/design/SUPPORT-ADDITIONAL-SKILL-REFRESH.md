# 追加職の試遊2：精霊術士・巫女・踊り子

基準 main `0e27058c`（#547反映）。設計 #515 の精霊術士21件（12/8/1）・巫女19件（12/6/1）・踊り子16件（9/6/1）を、試遊の新規世代4へ追加。全56技能の習得・強化・装備を通常の技能画面に接続し、設計ID、レベル、必要AP、容量、消費MPと成長ランクを使う。神殿の解放・転職費、敵、難度、公開フラグは変更しない。

- 精霊術士：風・土・水の場、対応部分の与ダメージと味方耐性、属性耐性低下、場の消費、属性指定障壁。耐性低下は完全無効を解除しない仮規則。単体攻撃・複合攻撃・選択奥義を現行の攻撃経路で計算する。
- 巫女：状態異常耐性、MND継続回復、RES神楽、治療、割合蘇生、魔法障壁、次の異常1回無効。一般異常は石化・死の宣告を除き、奥義だけが両方を含む。水祓は状態異常がなくても水耐性の用途がある。神籬は魔法部分、精霊術士の属性結界は該当属性部分だけを吸収する。未確定の防護基礎Bは既存の同系RES式を暫定使用する。
- 踊り子：直前の舞を行動者ごとに保存し、別の舞での強化、終幕の分岐、次の直接攻撃1回へ接続。非舞の行動・中断で連続条件は消える。系統は攻め・加速・守りの3つに整理し、終幕のSTR・SPD・回避に対応させた。追加行動は発生しない。既存の一般戦闘上限と状態異常耐性を使用する。

`python3 scripts/play-skill-refresh.py` を実行し、別ブラウザプロファイルの新規セーブで町の神殿から解放・転職する。通常版や世代2・3への自動適用はない。公開・セーブ初期化はこの変更では実行しない。

テスト：56件の全ランクまでの購入額・装着、3職の神殿手続、36件の全能動コマンド（奥義3件含む）、代表効果、既定OFF、世代4の回答待ち保存・再開を確認。個別パッシブすべての発動確認、自然到達、勝率、通しバランスは別工程。

```sh
python3 game/verification/combat-stage7/master.py --output /tmp/support-master.json
node scripts/build-support-additional-refresh.mjs /tmp/support-master.json >/tmp/support-skills.json
cmp /tmp/support-skills.json data/support_additional_skill_refresh.json
node --test game/tests/{support-additional-skill-refresh,early-additional-skill-refresh,warrior-skill-refresh}.test.js
```
