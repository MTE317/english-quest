# 武器・防具適性の整合性

適性は変更しない。S/A全候補を測定し、主武器だけで評価しない。S/Aは装備威力倍率であり、本人能力のAとは別。

| ジョブ | S武器と能力配分 | A武器と能力配分 | 防具適性 | 固有戦術 | 奥義 |
| --- | --- | --- | --- | --- | --- |
| 戦士 | 剣(STRA×0.8+DEXB×0.2) | 大剣(STRA×1)／斧(STRA×1) | {"job_id":"warrior","heavy":"S","medium":"A","light":"C"} | 強打・範囲・防御崩しを使い分け、少ない準備で対応 | 強烈な武器攻撃と防御崩しで強敵を突破 |
| 騎士 | 剣(STRC×0.8+DEXC×0.2) | 槍(STRC×0.6+DEXC×0.4)／鎚(STRC×1) | {"job_id":"knight","heavy":"S","medium":"A","light":"C"} | 守る仲間を指定し、引き受けた攻撃を守勢や反撃へ変える | 全体防護と、一定期間の強力なかばう |
| 武闘家 | 拳(STRA×0.8+DEXB×0.2) | 鎚(STRA×1) | {"job_id":"monk","heavy":"D","medium":"S","light":"A"} | 異なる武器技をつなぎ、締めの技を強化 | 強烈な連撃と封印。無効な相手にも打撃で貢献 |
| 盗賊 | 短剣(STRC×0.2+DEXB×0.8) | 弓(DEXB×1) | {"job_id":"thief","heavy":"D","medium":"S","light":"A"} | 消耗品を盗み、煙や毒と素早さで戦況を整える | 敵の強化を奪い、味方の回避や立ち回りも支援 |
| 狩人 | 弓(DEXA×1) | 槍(STRB×0.6+DEXA×0.4) | {"job_id":"hunter","heavy":"C","medium":"S","light":"A"} | 敵を調べ、種族対策・矢・罠を選ぶ | 標的を見抜き、味方全員の対標的攻撃を大幅強化 |
| 黒魔道士 | 魔導書(MAGA×1) | 杖(MAGA×1) | {"job_id":"black_mage","heavy":"D","medium":"C","light":"S"} | 単体・全体・属性を選び、MP投入で直接火力を高める | 選んだ炎・氷・雷属性の強烈な全体魔法 |
| 白魔道士 | 杖(MAGA×1) | 鎚(STRD×1) | {"job_id":"white_mage","heavy":"D","medium":"B","light":"S"} | 即時回復・治療・継続回復・蘇生を使い分ける | 全体大回復と治療、倒れた仲間への救命 |
| 吟遊詩人 | 楽器(DEXB×0.3+MAGB×0.7) | 扇(DEXB×0.2+MAGB×0.8) | {"job_id":"bard","heavy":"D","medium":"B","light":"S"} | 歌を維持・切替し、味方全体の能力を底上げ | 強力な歌で全体の攻防と継戦能力を持続強化 |
| 聖騎士 | 鎚(STRB×1) | 剣(STRB×0.8+DEXC×0.2)／杖(MAGC×1) | {"job_id":"paladin","heavy":"S","medium":"A","light":"C"} | 消費型の加護を付け、消費時に回復や反撃を起こす | 全体に大きな加護。破られると回復や反撃 |
| 暗黒騎士 | 大剣(STRA×1) | 鎌(STRA×0.6+DEXC×0.4) | {"job_id":"dark_knight","heavy":"S","medium":"A","light":"C"} | HPを攻撃へ投資し、吸収のタイミングを選んで回収 | 強烈な吸収攻撃と一時的な吸収強化 |
| 狂戦士 | 斧(STRA×1) | 大剣(STRA×1) | {"job_id":"berserker","heavy":"A","medium":"S","light":"D"} | 攻撃継続で怒りを蓄え、火力と被ダメージが増す。鎮心も選べる | 怒りを解放し、短期間の猛攻を大幅強化 |
| 侍 | 刀(STRA×0.5+DEXA×0.5) | 剣(STRA×0.8+DEXA×0.2) | {"job_id":"samurai","heavy":"B","medium":"S","light":"C"} | 攻め・受け流しの構えを切り替え、次の展開に備える | 現在の構えを活かす居合・反撃・防護の大技 |
| 剣闘士 | 大剣(STRA×1) | 剣(STRA×0.8+DEXB×0.2)／槍(STRA×0.6+DEXB×0.4) | {"job_id":"gladiator","heavy":"A","medium":"S","light":"C"} | 敵1体を挑発し、その相手との攻防を有利に進める | 標的との決闘で強力な見切りと反撃 |
| 僧兵 | 槍(STRA×0.6+DEXB×0.4) | 鎚(STRA×1)／杖(MAGD×1) | {"job_id":"warrior_monk","heavy":"B","medium":"S","light":"A"} | 祈りや支援で力を蓄え、武器技で放つ | 全体防護と祈りを込めた強力な槍撃 |
| 修験者 | 拳(STRA×0.8+DEXC×0.2) | 杖(MAGD×1) | {"job_id":"ascetic","heavy":"D","medium":"S","light":"A"} | 攻撃と調息を交互に使い、異常や消耗の中でも粘る | 自身を大きく立て直し、気功と耐久を強化 |
| 処刑人 | 斧(STRA×1) | 鎌(STRA×0.6+DEXB×0.4) | {"job_id":"executioner","heavy":"A","medium":"S","light":"C"} | 出血などで削られた敵を見極め、重い一撃で仕留める | 低HPほど強烈な裁断。撃破時は余勢を別の敵へ |
| 忍者 | 刀(STRB×0.5+DEXB×0.5) | 短剣(STRB×0.2+DEXB×0.8) | {"job_id":"ninja","heavy":"D","medium":"S","light":"A"} | 分身を回避・反撃・忍術強化にどう使うか選ぶ | 複数の分身を展開し、忍術と回避を大幅強化 |
| 暗殺者 | 短剣(STRB×0.2+DEXA×0.8) | 弓(DEXA×1) | {"job_id":"assassin","heavy":"D","medium":"S","light":"A"} | 仲間の妨害や状態異常が作った好機を利用 | 強烈な急所攻撃。対象の状態異常や弱体で追加強化 |
| 賞金稼ぎ | 弓(DEXA×1) | 短剣(STRC×0.2+DEXA×0.8)／銃(DEXA×0.5) | {"job_id":"bounty_hunter","heavy":"C","medium":"S","light":"A"} | 標的を指定し、追い続けるほど攻撃や拘束を強化 | 標的への集中射撃と強力な拘束。追跡蓄積で追加強化 |
| 竜騎士 | 槍(STRA×0.6+DEXB×0.4) | 剣(STRA×0.8+DEXB×0.2) | {"job_id":"dragoon","heavy":"A","medium":"S","light":"C"} | 跳躍で大技を避け、着地で強襲。竜特攻と対竜防御も持つ | 強烈な落下槍撃。竜特攻と着地後の防護 |
| 銃士 | 銃(DEXB×0.5) | 短剣(STRD×0.2+DEXB×0.8) | {"job_id":"gunner","heavy":"C","medium":"S","light":"A"} | 通常射撃と限られた属性・妨害用の特殊弾を撃ち分ける | 特殊弾の一斉射撃と弾の補充 |
| 海賊 | 斧(STRA×1) | 剣(STRA×0.8+DEXC×0.2)／銃(DEXC×0.5) | {"job_id":"pirate","heavy":"B","medium":"S","light":"C"} | 開幕や撃破直後の勢いを利用して攻め続ける | 全体への斬り込みと味方への攻勢支援 |
| 魔法剣士 | 剣(STRA×0.8+DEXB×0.2) | 刀(STRA×0.5+DEXB×0.5) | {"job_id":"spellblade","heavy":"A","medium":"S","light":"B"} | 武器へ1属性を付与し、相性を読んで武器技を強化 | 付与属性の強力な武器攻撃と属性付与の一時強化 |
| 精霊術士 | 杖(MAGA×1) | 魔導書(MAGA×1)／扇(DEXD×0.2+MAGA×0.8) | {"job_id":"elementalist","heavy":"D","medium":"B","light":"S"} | 属性の場を1つ展開し、敵味方への影響を読んで切り替える | 場を展開し、同属性の全体攻撃と味方への防護 |
| 魔女 | 鎌(STRD×0.6+DEXC×0.4) | 杖(MAGA×1)／魔導書(MAGA×1) | {"job_id":"witch","heavy":"D","medium":"C","light":"S"} | 自分の魔法に使い魔が反応し、妨害や追撃を行う | 強化使い魔を呼び、魔法連携と妨害を大幅強化 |
| 呪術師 | 魔導書(MAGA×1) | 鞭(STRD×0.2+DEXC×0.8)／鎌(STRD×0.6+DEXC×0.4) | {"job_id":"hexer","heavy":"D","medium":"B","light":"S"} | 敵行動を条件に呪印を発動。敵側の状態異常も活用 | 敵全体に強力な呪印を刻み、行動に応じて災厄を起こす |
| 死霊術師 | 鎌(STRD×0.6+DEXD×0.4) | 魔導書(MAGA×1) | {"job_id":"necromancer","heavy":"D","medium":"B","light":"S"} | ダメージや撃破などから魂を蓄え、亡霊や吸収へ使う | 亡霊軍を呼び出す。蓄積した魂で追加強化 |
| 陰陽師 | 扇(DEXC×0.2+MAGA×0.8) | 魔導書(MAGA×1) | {"job_id":"onmyoji","heavy":"D","medium":"B","light":"S"} | 陰と陽の術を交互に使い、術や結界を強める | 光闇の式神と結界で攻撃と妨害対策を両立 |
| 巫女 | 扇(DEXB×0.2+MAGB×0.8) | 杖(MAGB×1) | {"job_id":"shrine_maiden","heavy":"D","medium":"B","light":"S"} | 厄除け・防護・再生の神楽を選び、災厄に備える | 全体へ強力な異常予防・浄化・継続回復 |
| 召喚士 | 魔導書(MAGA×1) | 杖(MAGA×1) | {"job_id":"summoner","heavy":"D","medium":"B","light":"S"} | 攻撃・防護・回復の契約先を選んで呼ぶ。常設相棒とは区別 | 選んだ大召喚による強烈な攻撃、または大規模な防護・回復 |
| ドルイド | 杖(MAGA×1) | 鎌(STRD×0.6+DEXD×0.4) | {"job_id":"druid","heavy":"D","medium":"A","light":"S"} | 育つ植物を仕込み、人型の術と獣化を使い分ける | 植物を急成長させ、全体回復と敵への拘束 |
| 占星術師 | 魔導書(MAGA×1) | 扇(DEXC×0.2+MAGA×0.8) | {"job_id":"astrologer","heavy":"D","medium":"B","light":"S"} | 未来のターンへ攻撃や加護を予約し、発動時刻を組み立てる | 大きな予兆をまとめて設置し、既存の予兆も早める |
| 魔獣使い | 鞭(STRA×0.2+DEXB×0.8) | 槍(STRA×0.6+DEXB×0.4) | {"job_id":"beastmaster","heavy":"C","medium":"S","light":"A"} | 相棒1体と戦い、命令や連携を選ぶ。属性技もSTR参照可 | 相棒の立て直しと、主人との連携猛攻 |
| 人形師 | 楽器(DEXB×0.3+MAGA×0.7) | 魔導書(MAGA×1) | {"job_id":"puppeteer","heavy":"D","medium":"B","light":"S"} | 音や弦で人形の姿勢を切り替え、攻撃・防御・修繕を選ぶ | 強化人形を展開し、既存人形も修復して攻守を強化 |
| 踊り子 | 扇(DEXA×0.2+MAGB×0.8) | 短剣(STRD×0.2+DEXA×0.8)／鞭(STRD×0.2+DEXA×0.8) | {"job_id":"dancer","heavy":"D","medium":"A","light":"S"} | 舞の順番で、次の支援や妨害に追加効果 | 連続する大舞で全体支援・治療・敵への妨害 |
| 軍師 | 扇(DEXB×0.2+MAGC×0.8) | 剣(STRC×0.8+DEXB×0.2)／槍(STRC×0.6+DEXB×0.4) | {"job_id":"strategist","heavy":"C","medium":"S","light":"A"} | 特定の仲間の次の行動を強化し、攻防のタイミングを整える | 全体の行動順を整え、各人の次の行動を大幅強化 |
| 道化師 | 楽器(DEXB×0.3+MAGB×0.7) | 短剣(STRD×0.2+DEXB×0.8)／鞭(STRD×0.2+DEXB×0.8) | {"job_id":"jester","heavy":"D","medium":"A","light":"S"} | 仕掛けを選んで狙いや行動を誘導。賭博師より結果を選びやすい | 複数の囮と手品で敵を翻弄し、安全と攻め時を作る |
| 賭博師 | 銃(DEXB×0.5) | 短剣(STRD×0.2+DEXB×0.8) | {"job_id":"gambler","heavy":"D","medium":"S","light":"A"} | 安定した効果と大きな賭けを選び、外れた際の補助も持つ | 大きな見返りの勝負。結果ごとの最低効果と上限を設ける |
| 薬師 | 短剣(STRD×0.2+DEXB×0.8) | 杖(MAGC×1) | {"job_id":"apothecary","heavy":"B","medium":"S","light":"A"} | 薬を選んで回復・治療・予防・毒を使い分ける | 全体への強力な処方による大回復・治療・予防 |
| 錬金術師 | 銃(DEXB×0.5) | 魔導書(MAGA×1) | {"job_id":"alchemist","heavy":"D","medium":"A","light":"S"} | 素材や触媒を組み合わせて属性攻撃・石化薬・支援薬を作る | 連続する錬成反応で属性攻撃または特殊支援を大きく発揮 |
| 機工士 | 鎚(STRA×1) | 銃(DEXB×0.5) | {"job_id":"machinist","heavy":"A","medium":"S","light":"C"} | 機械を設置し、改造や整備で継続稼働させる | 強化機械の展開・一斉稼働と既存機械の整備 |
| 商人 | 短剣(STRD×0.2+DEXC×0.8) | 銃(DEXC×0.5) | {"job_id":"merchant","heavy":"C","medium":"S","light":"A"} | 戦闘用在庫を選び、補給・交換・一括配送で支える | 全体への大規模補給と一定期間の物資運用強化 |
| 料理人 | 短剣(STRC×0.2+DEXB×0.8) | 鎚(STRC×1) | {"job_id":"cook","heavy":"B","medium":"S","light":"A"} | 仕込みの完成を見越し、料理と軽食を使い分ける | 大宴会を即座に完成させ、全体回復と持続強化 |
| 考古学者 | 鞭(STRD×0.2+DEXB×0.8) | 魔導書(MAGA×1) | {"job_id":"archaeologist","heavy":"C","medium":"S","light":"A"} | 敵情報を一部調べ、状況に合う遺物を起動する | 強力な遺物を完全起動し、敵に合った攻撃や防護 |
| 勇者 | 剣(STRA×0.8+DEXB×0.2) | 槍(STRA×0.6+DEXB×0.4) | {"job_id":"hero","heavy":"A","medium":"S","light":"B"} | 弱点攻撃・護衛・危機の克服から勇気を得て攻勢へつなぐ | 強烈な一撃と全体の立て直し。勇気の蓄積で追加強化 |
| 魔王 | 大剣(STRB×1) | 魔導書(MAGA×1)／鎌(STRB×0.6+DEXC×0.4) | {"job_id":"demon_lord","heavy":"A","medium":"S","light":"B"} | 大きなMP消費に見合う権能で圧倒し、魔王化へつなげる | 魔王化し、一定期間の攻撃性能と殲滅力を大幅強化 |
| 剣聖 | 刀(STRA×0.5+DEXA×0.5) | 剣(STRA×0.8+DEXA×0.2) | {"job_id":"sword_saint","heavy":"B","medium":"S","light":"A"} | 同じ武器技の継続使用で、威力・精度・燃費を高める | 極意を放つ究極の武器技。蓄積で追加強化 |
| 賢者 | 魔導書(MAGA×1) | 杖(MAGA×1) | {"job_id":"sage","heavy":"D","medium":"A","light":"S"} | 魔法1つを記憶し、別の魔法と組み合わせて発動する | 強力な複合詠唱と術式の再準備。記憶で追加効果 |
| 聖者 | 杖(MAGA×1) | 扇(DEXC×0.2+MAGA×0.8) | {"job_id":"saint","heavy":"D","medium":"A","light":"S"} | 大きな救済効果と致命傷への備え。日常回復は専門職と分担 | 全体蘇生・大回復・致命傷への防護を組み合わせる |
| 覇王 | 斧(STRA×1) | 大剣(STRA×1)／槍(STRA×0.6+DEXC×0.4) | {"job_id":"overlord","heavy":"S","medium":"A","light":"C"} | 仲間の攻撃行動から覇気を蓄え、自身の大技へ集約 | 圧倒的な攻撃と全体への攻勢支援。覇気で追加強化 |

数値は results/weapons.csv。現物ID・★・適性・装備条件を記録。回復/魔法/鎌術は results/support.csv を併読する。盾適性・手数の再設計はこの表の管轄外。
