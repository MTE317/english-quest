# 追加職の試遊3：暗黒騎士・僧兵・忍者・竜騎士

第2弾の #548 (4218215a) 上で追加する。#515の戦闘技能台帳の設計IDを使い、技能を旧IDに置き換えず、成長ランク・AP・MP・容量を試遊ルートへ接続する。合計18職・319技能（基本8職と追加10職）。解放料、敵、ゲーム難度、公開設定、既存データそのものは変更しない。試遊は新規セーブを使用する。データ削除・初期化は行わない。

| 職 | 技能数 | 主な実装 |
|---|---:|---|
| 暗黒騎士 | 17 | 最大HPの支払い・吸収、HP閾値、恐怖特効と固定闇部分 |
| 僧兵 | 16 | 回復と攻撃の切り替え、槍とMND、奥義のRES障壁 |
| 忍者 | 15 | 期限つき分身の生成・消費、未行動への追加攻撃、回避反撃 |
| 竜騎士 | 16 | 跳躍の予約・次の行動で着地、着地時回復・奥義の着地軽減 |

暫定の扱い：奉納の槍は追加の回復先を選ぶ手順が原案にないため、試遊では回復可能な生存者のうち現在HP割合が最低の1人（同率は編成順）を回復する。技能説明にも明記した。武器種が未指定の技は同名の現行技能の武器制限を引き継ぐだけで、効果やIDは引き継がない。防護基礎Bは現行のRES式を使う。各組み合わせのバランスと本番仕様化は別途確認する。

## 実行

- 試遊: `python3 scripts/play-skill-refresh.py` → 表示されたURL → 新規の6人編成 → 神殿で追加職を解放・転職。
- 生成: `python game/verification/combat-stage7/master.py --output /tmp/discipline-master.json`、`node scripts/build-discipline-refresh.mjs /tmp/discipline-master.json > /tmp/discipline-skill-refresh.json`、`diff -u data/discipline_skill_refresh.json /tmp/discipline-skill-refresh.json`。入力として使用する既存JSONに直接リダイレクトしない。
- 検証: `node --test game/tests/discipline-skill-refresh.test.js`。全64技能の習得・強化・装備を確認。G/APは入出金の検証用に用意した。
- 個別の実行確認: 暗黒騎士のHP割合回復、僧兵のMND回復・回復後軽減・奉納の槍・奥義障壁、忍者の分身生成・影替わりの準備と出題再開、竜騎士の通常跳躍と奥義着地の連続処理。全技能・すべての派生効果・通常のG/AP入手ペース・ボス戦バランスを検証したという意味ではない。
