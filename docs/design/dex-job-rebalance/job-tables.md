# 全50ジョブ能力値案・比較・設計意図

未承認の設計案。順番は HP / MP / STR / DEX / MAG / DEF / RES / SPD / LUK。現行DEXは未定義。

## 新能力値

| ジョブ | 区分 | HP | MP | STR | DEX | MAG | DEF | RES | SPD | LUK |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 戦士 | base | B | C | A | B | D | B | D | B | C |
| 騎士 | base | A | C | C | C | D | A | B | D | C |
| 武闘家 | base | A | C | A | B | D | C | D | B | C |
| 盗賊 | base | C | C | C | B | D | C | D | A | A |
| 狩人 | base | B | C | B | A | D | B | C | C | C |
| 黒魔道士 | base | C | A | D | D | A | D | A | B | C |
| 白魔道士 | base | C | A | D | D | A | C | A | C | B |
| 吟遊詩人 | base | C | A | D | B | B | D | B | A | C |
| 聖騎士 | additional | A | B | B | C | C | A | A | D | D |
| 暗黒騎士 | additional | A | C | A | C | D | B | C | D | C |
| 狂戦士 | additional | A | D | A | D | D | C | D | B | C |
| 侍 | additional | B | C | A | A | D | B | C | C | C |
| 剣闘士 | additional | B | C | A | B | D | A | C | C | C |
| 僧兵 | additional | B | B | A | B | D | B | A | C | D |
| 修験者 | additional | A | C | A | B | D | C | A | B | D |
| 処刑人 | additional | B | C | A | B | D | B | D | D | A |
| 忍者 | additional | C | B | B | B | B | D | C | A | C |
| 暗殺者 | additional | C | C | B | A | D | D | C | A | B |
| 賞金稼ぎ | additional | B | C | C | A | D | B | C | B | C |
| 竜騎士 | additional | A | C | A | B | D | B | C | B | D |
| 銃士 | additional | B | C | D | B | D | B | C | A | A |
| 海賊 | additional | A | C | A | C | D | B | D | B | B |
| 魔法剣士 | additional | B | B | A | B | B | C | C | B | C |
| 精霊術士 | additional | C | A | D | D | A | C | A | B | C |
| 魔女 | additional | C | A | D | C | A | D | B | B | B |
| 呪術師 | additional | C | A | D | C | A | D | A | C | B |
| 死霊術師 | additional | C | A | D | D | A | D | A | C | B |
| 陰陽師 | additional | C | A | D | C | A | C | A | C | B |
| 巫女 | additional | C | A | D | B | B | C | A | B | C |
| 召喚士 | additional | C | A | D | D | A | D | A | C | B |
| ドルイド | additional | B | A | D | D | A | C | A | C | C |
| 占星術師 | additional | C | A | D | C | A | D | A | B | B |
| 魔獣使い | additional | A | C | A | A | D | B | C | B | D |
| 人形師 | additional | C | A | D | B | A | A | C | D | C |
| 踊り子 | additional | C | B | D | B | B | D | B | A | C |
| 軍師 | additional | B | B | C | B | C | B | B | A | D |
| 道化師 | additional | C | B | D | B | B | D | C | A | A |
| 賭博師 | additional | C | C | D | B | C | C | C | A | A |
| 薬師 | additional | B | B | D | C | C | B | B | A | C |
| 錬金術師 | additional | C | A | D | C | A | C | B | B | C |
| 機工士 | additional | B | C | A | B | D | B | C | C | C |
| 商人 | additional | B | B | D | C | C | B | B | B | A |
| 料理人 | additional | A | A | C | C | C | B | B | D | C |
| 考古学者 | additional | B | B | D | C | A | C | B | C | B |
| 勇者 | legendary | A | B | A | B | B | B | B | C | D |
| 魔王 | legendary | A | A | B | C | A | C | B | D | D |
| 剣聖 | legendary | B | D | A | A | D | C | C | A | B |
| 賢者 | legendary | C | A | D | D | A | C | A | C | C |
| 聖者 | legendary | B | A | D | C | A | C | A | C | C |
| 覇王 | legendary | A | C | A | C | D | A | B | C | C |

## 現行 → 提案

| ジョブ | HP | MP | STR | DEX | MAG | DEF | RES | SPD | LUK |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 戦士 | B→B | C→C | A→A | —→B | D→D | B→B | D→D | B→B | C→C |
| 騎士 | A→A | C→C | C→C | —→C | D→D | A→A | B→B | D→D | C→C |
| 武闘家 | A→A | C→C | A→A | —→B | D→D | C→C | D→D | B→B | C→C |
| 盗賊 | C→C | C→C | B→C | —→B | D→D | C→C | D→D | A→A | A→A |
| 狩人 | B→B | C→C | A→B | —→A | D→D | B→B | C→C | C→C | C→C |
| 黒魔道士 | C→C | A→A | D→D | —→D | A→A | D→D | A→A | B→B | C→C |
| 白魔道士 | C→C | A→A | D→D | —→D | A→A | C→C | A→A | C→C | B→B |
| 吟遊詩人 | C→C | A→A | D→D | —→B | B→B | D→D | B→B | A→A | B→C |
| 聖騎士 | A→A | B→B | B→B | —→C | C→C | A→A | A→A | D→D | C→D |
| 暗黒騎士 | A→A | C→C | A→A | —→C | C→D | B→B | C→C | D→D | C→C |
| 狂戦士 | A→A | D→D | A→A | —→D | D→D | C→C | D→D | B→B | C→C |
| 侍 | B→B | C→C | A→A | —→A | D→D | B→B | C→C | B→C | B→C |
| 剣闘士 | B→B | C→C | A→A | —→B | D→D | A→A | C→C | C→C | B→C |
| 僧兵 | B→B | B→B | A→A | —→B | C→D | B→B | A→A | C→C | D→D |
| 修験者 | A→A | C→C | A→A | —→B | D→D | C→C | A→A | B→B | D→D |
| 処刑人 | B→B | C→C | A→A | —→B | D→D | B→B | D→D | C→D | A→A |
| 忍者 | C→C | B→B | B→B | —→B | B→B | D→D | C→C | A→A | B→C |
| 暗殺者 | C→C | C→C | A→B | —→A | D→D | D→D | C→C | A→A | A→B |
| 賞金稼ぎ | B→B | C→C | A→C | —→A | D→D | B→B | C→C | B→B | B→C |
| 竜騎士 | A→A | C→C | A→A | —→B | D→D | B→B | C→C | B→B | D→D |
| 銃士 | B→B | C→C | B→D | —→B | D→D | B→B | C→C | A→A | A→A |
| 海賊 | A→A | C→C | A→A | —→C | D→D | B→B | D→D | B→B | B→B |
| 魔法剣士 | B→B | B→B | A→A | —→B | B→B | C→C | C→C | B→B | C→C |
| 精霊術士 | C→C | A→A | D→D | —→D | A→A | C→C | A→A | B→B | C→C |
| 魔女 | C→C | A→A | D→D | —→C | A→A | D→D | B→B | B→B | A→B |
| 呪術師 | C→C | A→A | D→D | —→C | A→A | D→D | A→A | B→C | B→B |
| 死霊術師 | C→C | A→A | D→D | —→D | A→A | D→D | A→A | C→C | B→B |
| 陰陽師 | C→C | A→A | D→D | —→C | A→A | C→C | A→A | C→C | B→B |
| 巫女 | C→C | A→A | D→D | —→B | B→B | C→C | A→A | B→B | B→C |
| 召喚士 | C→C | A→A | D→D | —→D | A→A | D→D | A→A | C→C | B→B |
| ドルイド | B→B | A→A | D→D | —→D | A→A | C→C | A→A | C→C | C→C |
| 占星術師 | C→C | A→A | D→D | —→C | A→A | D→D | A→A | B→B | B→B |
| 魔獣使い | A→A | C→C | A→A | —→A | D→D | B→B | C→C | B→B | C→D |
| 人形師 | C→C | A→A | D→D | —→B | A→A | A→A | B→C | C→D | C→C |
| 踊り子 | C→C | B→B | C→D | —→B | B→B | D→D | B→B | A→A | B→C |
| 軍師 | B→B | B→B | C→C | —→B | C→C | B→B | B→B | A→A | C→D |
| 道化師 | C→C | B→B | C→D | —→B | B→B | D→D | C→C | A→A | A→A |
| 賭博師 | C→C | C→C | B→D | —→B | C→C | C→C | C→C | A→A | A→A |
| 薬師 | B→B | B→B | C→D | —→C | C→C | B→B | B→B | A→A | C→C |
| 錬金術師 | C→C | A→A | D→D | —→C | A→A | C→C | B→B | B→B | B→C |
| 機工士 | B→B | C→C | A→A | —→B | C→D | B→B | C→C | C→C | B→C |
| 商人 | B→B | B→B | C→D | —→C | C→C | B→B | B→B | B→B | A→A |
| 料理人 | A→A | A→A | C→C | —→C | C→C | B→B | B→B | D→D | C→C |
| 考古学者 | B→B | B→B | C→D | —→C | A→A | C→C | B→B | C→C | B→B |
| 勇者 | A→A | B→B | A→A | —→B | B→B | B→B | B→B | B→C | C→D |
| 魔王 | A→A | A→A | B→B | —→C | A→A | C→C | B→B | D→D | C→D |
| 剣聖 | B→B | C→D | A→A | —→A | D→D | B→C | B→C | A→A | A→B |
| 賢者 | C→C | A→A | D→D | —→D | A→A | C→C | A→A | B→C | C→C |
| 聖者 | B→B | A→A | D→D | —→C | A→A | C→C | A→A | C→C | B→C |
| 覇王 | A→A | C→C | A→A | —→C | C→D | B→A | B→B | B→C | C→C |

## 意図・強み・弱み

| ジョブ | 育成軸 | 意図 | 強み | 弱み |
| --- | --- | --- | --- | --- |
| 戦士 | STR | 剣のSTR80%を主軸に大剣・斧へ持ち替える基準職。DEX Bで剣の減衰を小さくする | 準備不要の武器技と重装 | 魔法・魔法耐久が低い |
| 騎士 | 防御 | HP・DEF Aと重装で護衛を成立させる。DEX Cで攻撃は補助に留める | 護衛・反撃・物理耐久 | 低SPDと低MAG、単独火力 |
| 武闘家 | STR | 拳80/20を支えるDEX B。気功はSTR Aを維持する | 連携とSTR気功、HP A | RES D、装備依存の拳と気功の選択 |
| 盗賊 | SPD/LUK | STR BをCへ移しDEX B。二刀流と妨害を持つのでDEX Aにはしない | 先手・盗み・妨害・逃走 | HP/RESと純攻撃力 |
| 狩人 | DEX | STR AをBへ移しDEX A。弓の主火力を維持し槍は副選択にする | 弓・弱点・種族・DEX罠 | SPD C、対策外では平凡 |
| 黒魔道士 | MAG | DEX D。即時属性火力を維持、軽装とDEF Dを明確な弱点に残す | 高MAG・MPと三属性即応 | 物理耐久とMP依存 |
| 白魔道士 | 回復 | DEX D。回復MAGとMP・RESを維持し技術火力を持たせない | 直接回復・治療・継続回復 | 低STR/DEXと中低SPD |
| 吟遊詩人 | 支援 | 楽器30/70にDEX Bを与えMAG Bを維持。LUKをCへ移す | 歌の併用と高SPD・MP | 低HP/DEF、単発火力は専門職未満 |
| 聖騎士 | 防御 | RES Aの加護と重装を中心に、DEX C。LUKをDへ集約 | 加護・防御・破壊時回復 | 低SPD、MAG Cで回復専任には及ばない |
| 暗黒騎士 | STR | 主力大剣はSTR A、鎌はDEX Cで副武器。MAGをDにしてHP運用へ集中 | HP支払い・吸収と重装 | 低SPD、HP支払い時の危険 |
| 狂戦士 | STR | 斧・大剣とSTR A、DEX D。無関係な技術能力を盛らない | 怒気を蓄えた短期火力 | MP/RES Dと被ダメージ増 |
| 侍 | STR/DEX | 刀50/50をA/Aで維持。構え・二刀流を考慮しSPDとLUKをCへ | 刀と剣、構えによる攻守 | 先手保証なし、魔法に弱い |
| 剣闘士 | STR | 大剣STR A・剣DEX B。DEF Aを維持しLUKをCへ | 決闘・受け流し・DEF防護 | 複数敵と魔法、決闘の被害増 |
| 僧兵 | STR/DEX | 槍のDEX BとSTR A、RES A。MAGをDへ整理し気功・祈念を維持 | 槍とSTR気功、RES防護 | LUK DとSPD C、祈りに手番が必要 |
| 修験者 | STR/耐久 | 気功STR Aを維持。拳のDEXをBへ揃え、SPD Bを維持して拳と気功を両立させる。 | STR気功・自己回復、HP/RES A | MP C・DEF C・LUK D、他者救援は苦手 |
| 処刑人 | STR/LUK | 斧のSTR A、鎌のDEX B。LUK Aを残しSPDをDへ | 低HP処刑・出血特効 | 鈍足・RES Dで先手の仕留めには支援が必要 |
| 忍者 | DEX/MAG | STR/DEX/MAG Bで刀・短剣・忍術を両立。LUKをCへ | 分身・高速行動・物魔選択 | DEF D、準備手番と各単発の上限 |
| 暗殺者 | DEX | STRをB・DEXをAへ。SPD A、LUKはBで無条件会心を抑える | 短剣・弓と隙への一撃 | 低耐久、状態異常の準備依存 |
| 賞金稼ぎ | DEX | STRをC・DEXをA。追跡パッシブもDEXへ移しLUKをCへ | 標的集中と拘束、弓・銃・短剣 | 複数標的の切替と準備負担 |
| 竜騎士 | STR/DEX | 槍60/40はSTR A・DEX Bとし、跳躍のタイミングを支えるSPD Bを維持する。 | 跳躍の回避窓・対竜・HP A | MP C・LUK D、跳躍の手番費用 |
| 銃士 | DEX/装備 | 旧STR Bと同じDEX Bで銃威力を維持。STRはDにする | 装備成長・特殊弾・SPD/LUK A | 能力だけでは火力を伸ばしにくく装弾が必要 |
| 海賊 | STR | 斧STR Aを中心にDEX Cで剣・銃は副武器として維持 | 開幕・撃破後の攻勢とHP | RES D、勢いを作れない長期戦 |
| 魔法剣士 | STR/MAG | STR A・DEX B・MAG B。剣/刀の基礎低下に速度低下まで重ねずSPD Bを維持する。 | 属性付与とW＋0.35MAG、物魔選択 | DEF/RES C、刀の能力寄与とMP負担 |
| 精霊術士 | MAG | DEX D。場はMAG・属性相性で成立するので既存配分を維持 | 三属性の場と術の連携 | 敵側も場の恩恵、物理耐久 |
| 魔女 | MAG | 鎌通常攻撃は物理のままDEX C。LUK AをBへ、MS鎌術はMAG Aを維持 | 使い魔・氷闇・鎌術 | 通常鎌攻撃と物理耐久、使い魔の回数 |
| 呪術師 | MAG | DEX Cは鞭・鎌の補助。SPDをCへ寄せ行動反応を主戦術にする | 呪印とRES・MAG A | 低DEF、敵が条件行動しない場面 |
| 死霊術師 | MAG | DEX Dで魂・MAG鎌術・RES防護を維持する | 魂循環と亡霊・吸収 | 通常鎌攻撃は弱い、魂の手番費用 |
| 陰陽師 | MAG | 扇のDEXをCに限定。MAG/RES Aを主とし交替運用で差別化 | 光闇交替と結界 | SPD C・物理耐久、符消費 |
| 巫女 | 回復/支援 | MAG B・DEX Bで扇を扱う。LUKをCへ下げRESと予防を残す | 異常予防・神楽・RES A | 瞬間回復は白魔道士未満、神楽の選択 |
| 召喚士 | MAG | DEX D。契約による攻守回復の切替を主役とし既存値を維持 | 契約別の大効果 | 契約回数・準備手番・低物理耐久 |
| ドルイド | MAG | DEX D。獣化もMAG参照を保持しSTR/DEX投資を要求しない | 植物・獣化とHP B | 種の準備、変身中の使用制限 |
| 占星術師 | MAG | DEX Cは副扇の補助。予約と先読みが主役、他能力は維持 | 遅延発動・予兆の先読み | 対象消滅と発動待ち、低DEF |
| 魔獣使い | STR/DEX | 相棒のSTR Aと鞭のDEX Aで現行の主人・相棒双方の基礎を維持。SPD Bへ戻し重複弱体化を解消、LUK Dは残す。 | 鞭・槍と相棒の連携、HP A | MP C・LUK D、相棒耐久と再召喚の手番 |
| 人形師 | DEX/MAG/防御 | MAG/DEF AにDEX B。RES C・SPD Dにして攻防の手動切替を重視 | 人形の魔法とDEF防護 | 本人HP C・鈍足・換装手番 |
| 踊り子 | DEX/MAG | DEX Aの副武器増加を抑え、MAG B・SPD Aの即応支援とDEX Bの技術攻撃を両立する。 | 扇・舞と技術武器の使い分け | 低HP/DEF、純DEX攻撃は専門職未満 |
| 軍師 | 支援/SPD | DEX Bで副武器を扱いLUK Dへ。号令は対象の能力を使う | 行動順と次の行動への支援 | 本人の直接火力、命令対象への依存 |
| 道化師 | SPD/LUK | DEX Bで楽器・鞭・短剣、STR D。MAG BとSPD/LUK Aを保持 | 囮と手品、先行妨害 | HP/DEF・囮の期限 |
| 賭博師 | LUK/DEX | STR BをDへ、DEX Bで旧銃攻撃寄与を維持。LUK Aが主役 | 成否選択・銃・失敗時保険 | 低耐久、結果の振れ |
| 薬師 | 回復/DEX | DEX Cで短剣は自衛に留め、MAG C/RES Bの薬効とSPD Aを維持。不要になったLUKの追加低下を撤回する。 | 高速治療・薬効・実道具 | 単発火力と回復基礎、薬効不足 |
| 錬金術師 | DEX/MAG | 銃はDEX Cの補助に抑え、MAG Aの薬品を主力にする。火力増を抑えた上でSPDを現行Bへ戻す。 | 属性反応・MAG薬品、銃での節約 | 低HP、準備・MP、薬品に銃威力は加算しない |
| 機工士 | STR/DEX | STR Aで工具、DEX Bで銃。MAG D/LUK Cへ整理する | 装置攻撃・護衛・整備 | 低MPと燃料/設置回数、行動が遅め |
| 商人 | 支援/LUK | DEX Cで自衛、STR Dへ。MAG C/RES Bの補給回復・防護を保持 | 物資とMP融通、LUK A | 単発火力、道具在庫・補給札 |
| 料理人 | 支援/耐久 | DEX Cで短剣を現行基礎へ揃える。LUK Cを維持し、HP/MP AとSPD Dの準備型を残す。 | 大皿・料理と継続支援 | SPD D、仕込みの手番とMAG C |
| 考古学者 | DEX/MAG | 鞭はDEX Cの補助、遺物はMAG A。副武器強化を抑えてLUK Bを維持し、探索と遺物を主役にする。 | 鑑定・遺物・LUK B | 低STR、鞭の単発火力、起動とエネルギー |
| 勇者 | STR/MAG | STR A・DEX B・MAG Bで救援型。SPD C/LUK Dで万能最速を避ける | 危機対応と勇気・HP A | 先行救援には速度支援、専門魔法に及ばない |
| 魔王 | STR/MAG | MAG A・STR B、DEX Cで副鎌。LUK D、低SPD/DEFを残す | 高消費権能・変身 | 物理耐久と遅さ、MP消耗 |
| 剣聖 | STR/DEX | STR/DEX AとSPD A。MP D・DEF/RES C・LUK Bで攻撃に特化 | 刀・剣と極意の継続 | 打たれ弱さ、MPと行動切替で極意中断 |
| 賢者 | MAG | DEX D。SPD Cにして六元素と複合詠唱を速度と交換する | 属性範囲と記憶の再利用 | 低HP/STR/DEX、即応性は黒魔道士に劣る |
| 聖者 | 回復 | MAG/RES Aの救援職としてSPD Cを維持。DEX Cは副扇の補助で、不要な救援遅延を課さない。 | 壊滅からの復帰とRES A | STR D・DEF C・LUK C、奇跡資源と中低SPD |
| 覇王 | STR/防御 | STR/HP/DEF Aの重装前衛。DEF B→Aの代償はSPD B→Cとし、Dまで下げる二段階の低下を避ける。 | 仲間の攻勢から覇気、重装耐久 | MAG D・SPD C、単独時の覇気獲得 |
