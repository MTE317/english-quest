# STEP7 画像の暫定対応

新規描き下ろしは本PRでは実施しない。戦闘側が実際の形態・派生個体・合体を生成した場合に、既存画像を再利用し、特殊状態名を表示する。図鑑・報酬・敵の配列インデックスとは独立した表示専用の画像選択とし、ロード失敗時は既存の絵文字を維持する。

未制作の専用画像は下記の通り。画像準備と機能実装を区別する。個体固有の動作が未実装の場合、この表をもって戦闘で確認済みと扱わない。

| 配置 | 元画像（暫定） | 新規予定画像（未制作） | 対応 |
|---|---|---|---|
| E050 | map5_foundry_bastion.png | map5_foundry_bastion_phase2.png | 本体差分（既存画像） |
| E070 | map7_tirne.png | map7_tirne_add1.png | 小型（既存画像） |
| E086 | map10_vilmi.png | map10_vilmi_phase2.png | 本体差分（既存画像） |
| E045 | map4_canopy_caeloth.png | map4_canopy_caeloth_phase2.png | 本体差分（既存画像） |
| E047 | map4_den_ryuzan.png | map4_den_ryuzan_phase2.png | 本体差分（既存画像） |
| E048 | map4_bounty_kaized.png | map4_bounty_kaized_phase2.png | 本体差分（既存画像） |
| E059 | map5_core_lumegis.png | map5_core_lumegis_add1.png | 小型（既存画像） |
| E087 | map10_glichet.png | 不要 | 親を共用＋識別印（既存画像） |
| E061 | map5_null_azravel.png | map5_null_azravel_phase2.png | 本体差分（既存画像） |
| E072 | map7_velgaza.png | map7_velgaza_phase2.png | 本体差分（既存画像） |
| E073 | map7_molzea.png | 不要 | 親を共用＋識別印（既存画像） |
| E084 | map9_aqueris.png | map9_aqueris_phase2.png | 本体差分（既存画像） |
| E095 | map11_gloria.png | map11_gloria_add1.png | 小型＋共通の牙印（既存画像） |
| E106 | map13_procros.png／map13_retrocros.png | map13_procros_fusion.png | 新規全身（既存画像） |
| E067 | map6_rivel.png | map6_rivel_phase2.png | 本体差分（既存画像） |
| E090 | map10_elphine.png | map10_elphine_add1.png | 小型（既存画像） |
| E112 | map14_lumiard.png | map14_lumiard_phase2.png | 本体差分（既存画像） |
| E119 | map15_axion.png | map15_axion_add1.png | 小型（既存画像） |
| E075 | map7_micolard.png | map7_micolard_add1.png | 小型（既存画像） |
| E096 | map11_meltina.png | map11_meltina_phase2.png | 本体差分（既存画像） |
| E097 | map11_centra.png | map11_centra_phase2.png | 本体差分（既存画像） |
| E103 | map12_aerion.png | map12_aerion_phase2.png | 本体差分（既存画像） |
| E114 | map14_garone.png | map14_garone_add1.png | 小型（既存画像） |
| E120 | map15_verdona.png | map15_verdona_phase2.png | 本体差分（既存画像） |
| E121 | map15_ignelard.png | map15_ignelard_phase2.png | 本体差分（既存画像） |
| E133 | map18_rigva.png／map18_zorg.png | 不要 | ゾルグを流用（既存画像） |
| E142 | map20_xenova.png | map20_xenova_add1.png | 小型＋共通の牙印（既存画像） |
| E130 | map17_fernard.png | map17_fernard_phase2.png | 本体差分（既存画像） |
| E131 | map17_ilmera.png | map17_ilmera_add1.png | 小型（既存画像） |
| E132 | map17_arcelion.png | map17_arcelion_phase2.png | 新規全身（既存画像） |
| E137 | map18_zolmadia.png | map18_zolmadia_phase2.png | 新規全身（既存画像） |
| E144 | map20_ornesia.png | map20_ornesia_add1.png／map20_ornesia_add2.png | 独立部位2点（既存画像） |
| E145 | map20_elnagis.png | map20_elnagis_phase2.png | 新規全身（既存画像） |

対象 33 配置。新規予定 31 点は未制作。既存画像の参照不足は 0 件。
