// 4択候補選び専用の品詞・同時出題除外マスター。教材ID・原文・学習履歴は変更しない。
// 00の800件と、品詞が「熟語」の地域教材8件を実際の登録語義に合わせて分類。
// IDで管理するためCSVの並べ替えに依存しない。名詞句等の明記済みの品詞は実行時に使用。
export const QUIZ_POS_BY_ID = new Map([
  ["EQ00-S-W001", "verb"], // be — 〜である
  ["EQ00-S-W002", "verb"], // have — 持っている
  ["EQ00-S-W003", "verb"], // do — する
  ["EQ00-S-W004", "verb"], // go — 行く
  ["EQ00-S-W005", "verb"], // come — 来る
  ["EQ00-S-W006", "verb"], // get — 受け取る
  ["EQ00-S-W007", "verb"], // make — 作る
  ["EQ00-S-W008", "verb"], // take — 取る
  ["EQ00-S-W009", "verb"], // give — 与える
  ["EQ00-S-W010", "verb"], // put — 置く
  ["EQ00-S-W011", "verb"], // use — 使う
  ["EQ00-S-W012", "verb"], // see — 見える
  ["EQ00-S-W013", "verb"], // look — 見る
  ["EQ00-S-W014", "verb"], // say — 言う
  ["EQ00-S-W015", "verb"], // tell — 伝える
  ["EQ00-S-W016", "verb"], // ask — 尋ねる
  ["EQ00-S-W017", "verb"], // know — 知っている
  ["EQ00-S-W018", "verb"], // think — 思う
  ["EQ00-S-W019", "verb"], // want — 欲しい
  ["EQ00-S-W020", "verb"], // need — 必要とする
  ["EQ00-S-W021", "verb"], // like — 好む
  ["EQ00-S-W022", "verb"], // help — 助ける
  ["EQ00-S-W023", "verb"], // work — 働く
  ["EQ00-S-W024", "verb"], // call — 電話する
  ["EQ00-S-W025", "verb"], // try — 試す
  ["EQ00-S-W026", "verb"], // bring — 持ってくる
  ["EQ00-S-W027", "verb"], // keep — 保つ
  ["EQ00-S-W028", "verb"], // leave — 離れる
  ["EQ00-S-W029", "verb"], // find — 見つける
  ["EQ00-S-W030", "verb"], // start — 始める
  ["EQ00-S-W031", "verb"], // finish — 終える
  ["EQ00-S-W032", "verb"], // move — 動く
  ["EQ00-S-W033", "verb"], // turn — 向きを変える
  ["EQ00-S-W034", "verb"], // open — 開ける
  ["EQ00-S-W035", "verb"], // close — 閉める
  ["EQ00-S-W036", "verb"], // wait — 待つ
  ["EQ00-S-W037", "verb"], // send — 送る
  ["EQ00-S-W038", "verb"], // receive — 受け取る
  ["EQ00-S-W039", "verb"], // show — 見せる
  ["EQ00-S-W040", "verb"], // change — 変える
  ["EQ00-S-W041", "verb"], // choose — 選ぶ
  ["EQ00-S-W042", "verb"], // decide — 決める
  ["EQ00-S-W043", "verb"], // explain — 説明する
  ["EQ00-S-W044", "verb"], // share — 共有する
  ["EQ00-S-W045", "verb"], // check — 確認する
  ["EQ00-S-W046", "verb"], // meet — 会う
  ["EQ00-S-W047", "verb"], // join — 参加する
  ["EQ00-S-W048", "verb"], // pay — 支払う
  ["EQ00-S-W049", "verb"], // buy — 買う
  ["EQ00-S-W050", "verb"], // spend — 費やす
  ["EQ00-S-W051", "verb"], // save — 節約する
  ["EQ00-S-W052", "verb"], // plan — 計画する
  ["EQ00-S-W053", "verb"], // prepare — 準備する
  ["EQ00-S-W054", "verb"], // learn — 学ぶ
  ["EQ00-S-W055", "verb"], // remember — 覚えている
  ["EQ00-S-W056", "verb"], // handle — 対処する
  ["EQ00-S-W057", "verb"], // manage — 管理する
  ["EQ00-S-W058", "verb"], // arrange — 手配する
  ["EQ00-S-W059", "verb"], // solve — 解決する
  ["EQ00-S-W060", "verb"], // avoid — 避ける
  ["EQ00-S-W061", "verb"], // improve — 改善する
  ["EQ00-S-W062", "verb"], // provide — 提供する
  ["EQ00-S-W063", "verb"], // support — 支援する
  ["EQ00-S-W064", "verb"], // require — 必要とする
  ["EQ00-S-W065", "verb"], // consider — 検討する
  ["EQ00-S-W066", "adjective"], // good — よい
  ["EQ00-S-W067", "adjective"], // bad — 悪い
  ["EQ00-S-W068", "adjective"], // new — 新しい
  ["EQ00-S-W069", "adjective"], // old — 古い
  ["EQ00-S-W070", "adjective"], // big — 大きい
  ["EQ00-S-W071", "adjective"], // small — 小さい
  ["EQ00-S-W072", "adjective"], // easy — 簡単な
  ["EQ00-S-W073", "adjective"], // hard — 難しい
  ["EQ00-S-W074", "adjective"], // ready — 準備ができた
  ["EQ00-S-W075", "adjective"], // busy — 忙しい
  ["EQ00-S-W076", "adjective"], // available — 都合がつく
  ["EQ00-S-W077", "adjective"], // possible — 可能な
  ["EQ00-S-W078", "adjective"], // necessary — 必要な
  ["EQ00-S-W079", "adjective"], // important — 重要な
  ["EQ00-S-W080", "adjective"], // different — 異なる
  ["EQ00-S-W081", "adjective"], // similar — 似ている
  ["EQ00-S-W082", "adjective"], // clear — 明確な
  ["EQ00-S-W083", "adjective"], // correct — 正しい
  ["EQ00-S-W084", "adjective"], // wrong — 間違っている
  ["EQ00-S-W085", "adjective"], // useful — 役立つ
  ["EQ00-S-W086", "adjective"], // enough — 十分な
  ["EQ00-S-W087", "adjective"], // safe — 安全な
  ["EQ00-S-W088", "adjective"], // careful — 注意深い
  ["EQ00-S-W089", "adjective"], // common — 一般的な
  ["EQ00-S-W090", "adjective"], // usual — いつもの
  ["EQ00-S-W091", "adjective"], // simple — 単純な
  ["EQ00-S-W092", "adjective"], // serious — 深刻な
  ["EQ00-S-W093", "adjective"], // urgent — 緊急の
  ["EQ00-S-W094", "adjective"], // better — よりよい
  ["EQ00-S-W095", "adjective"], // worse — より悪い
  ["EQ00-S-W096", "adjective"], // comfortable — 快適な
  ["EQ00-S-W097", "adjective"], // difficult — 難しい
  ["EQ00-S-W098", "adjective"], // stable — 安定した
  ["EQ00-S-W099", "adjective"], // likely — ありそうな
  ["EQ00-S-W100", "adjective"], // flexible — 柔軟な
  ["EQ00-S-W101", "adjective"], // efficient — 効率的な
  ["EQ00-S-W102", "verb"], // increase — 増加する
  ["EQ00-S-W103", "verb"], // decrease — 減少する
  ["EQ00-S-W104", "verb"], // remain — 〜のままである
  ["EQ00-S-W105", "verb"], // depend — 左右される
  ["EQ00-S-W106", "verb"], // recover — 回復する
  ["EQ00-S-W107", "verb"], // worsen — 悪化する
  ["EQ00-S-W108", "noun"], // time — 時間
  ["EQ00-S-W109", "noun"], // day — 日
  ["EQ00-S-W110", "noun"], // week — 週
  ["EQ00-S-W111", "noun"], // person — 人
  ["EQ00-S-W112", "noun"], // people — 人々
  ["EQ00-S-W113", "noun"], // thing — もの・こと
  ["EQ00-S-W114", "noun"], // place — 場所
  ["EQ00-S-W115", "noun"], // way — 方法
  ["EQ00-S-W116", "noun"], // job — 仕事
  ["EQ00-S-W117", "noun"], // team — チーム
  ["EQ00-S-W118", "noun"], // question — 質問
  ["EQ00-S-W119", "noun"], // answer — 答え
  ["EQ00-S-W120", "noun"], // problem — 問題
  ["EQ00-S-W121", "noun"], // idea — 考え
  ["EQ00-S-W122", "noun"], // reason — 理由
  ["EQ00-S-W123", "noun"], // issue — 問題・課題
  ["EQ00-S-W124", "noun"], // point — 要点
  ["EQ00-S-W125", "noun"], // result — 結果
  ["EQ00-S-W126", "noun"], // plan — 計画
  ["EQ00-S-W127", "noun"], // task — 作業
  ["EQ00-S-W128", "noun"], // goal — 目標
  ["EQ00-S-W129", "noun"], // option — 選択肢
  ["EQ00-S-W130", "noun"], // schedule — 予定
  ["EQ00-S-W131", "noun"], // meeting — 会議
  ["EQ00-S-W132", "noun"], // message — メッセージ
  ["EQ00-S-W133", "noun"], // information — 情報
  ["EQ00-S-W134", "noun"], // detail — 詳細
  ["EQ00-S-W135", "noun"], // mistake — 間違い
  ["EQ00-S-W136", "noun"], // change — 変更
  ["EQ00-S-W137", "noun"], // difference — 違い
  ["EQ00-S-W138", "noun"], // process — 過程・手順
  ["EQ00-S-W139", "noun"], // customer — 顧客
  ["EQ00-S-W140", "noun"], // company — 会社
  ["EQ00-S-W141", "noun"], // request — 依頼
  ["EQ00-S-W142", "noun"], // solution — 解決策
  ["EQ00-S-W143", "noun"], // priority — 優先事項
  ["EQ00-S-W144", "noun"], // progress — 進捗
  ["EQ00-S-W145", "noun"], // feedback — 意見・評価
  ["EQ00-S-W146", "noun"], // concern — 懸念
  ["EQ00-S-W147", "noun"], // approach — 取り組み方
  ["EQ00-S-W148", "noun"], // outcome — 結果
  ["EQ00-S-W149", "noun"], // opportunity — 機会
  ["EQ00-S-W150", "noun"], // responsibility — 責任
  ["EQ00-S-W151", "noun"], // requirement — 要件
  ["EQ00-S-W152", "noun"], // impact — 影響
  ["EQ00-S-W153", "conjunction"], // and — そして
  ["EQ00-S-W154", "conjunction"], // but — しかし
  ["EQ00-S-W155", "conjunction"], // or — または
  ["EQ00-S-W156", "conjunction"], // so — だから
  ["EQ00-S-W157", "conjunction"], // if — もし〜なら
  ["EQ00-S-W158", "conjunction"], // because — 〜なので
  ["EQ00-S-W159", "conjunction"], // when — 〜するとき
  ["EQ00-S-W160", "preposition"], // in — 〜の中に
  ["EQ00-S-W161", "preposition"], // on — 〜の上に
  ["EQ00-S-W162", "preposition"], // at — 〜で・場所や時刻
  ["EQ00-S-W163", "preposition"], // to — 〜へ
  ["EQ00-S-W164", "preposition"], // from — 〜から
  ["EQ00-S-W165", "preposition"], // with — 〜と一緒に
  ["EQ00-S-W166", "preposition"], // for — 〜のために
  ["EQ00-S-W167", "preposition"], // about — 〜について
  ["EQ00-S-W168", "modal"], // can — 〜できる
  ["EQ00-S-W169", "modal"], // will — 〜するつもりだ
  ["EQ00-S-W170", "adverb"], // not — 〜でない
  ["EQ00-S-W171", "adverb"], // now — 今
  ["EQ00-S-W172", "adverb"], // today — 今日
  ["EQ00-S-W173", "adverb"], // tomorrow — 明日
  ["EQ00-S-W174", "adverb"], // yesterday — 昨日
  ["EQ00-S-W175", "adverb"], // always — いつも
  ["EQ00-S-W176", "adverb"], // often — よく
  ["EQ00-S-W177", "adverb"], // sometimes — 時々
  ["EQ00-S-W178", "adverb"], // never — 決して〜ない
  ["EQ00-S-W179", "determiner"], // all — すべて
  ["EQ00-S-W180", "determiner"], // some — いくつかの
  ["EQ00-S-W181", "adverb"], // very — とても
  ["EQ00-S-W182", "adverb"], // only — 〜だけ
  ["EQ00-S-W183", "adverb"], // also — 〜もまた
  ["EQ00-S-W184", "adverb"], // more — より多く
  ["EQ00-S-W185", "preposition"], // before — 〜の前に
  ["EQ00-S-W186", "preposition"], // after — 〜の後に
  ["EQ00-S-W187", "adverb"], // already — すでに
  ["EQ00-S-W188", "adverb"], // still — まだ
  ["EQ00-S-W189", "adverb"], // yet — まだ・否定文
  ["EQ00-S-W190", "adverb"], // soon — まもなく
  ["EQ00-S-W191", "adverb"], // later — 後で
  ["EQ00-S-W192", "adverb"], // usually — 普段は
  ["EQ00-S-W193", "adverb"], // probably — おそらく
  ["EQ00-S-W194", "determiner"], // several — いくつかの
  ["EQ00-S-W195", "determiner"], // any — 何かの
  ["EQ00-S-W196", "determiner"], // every — すべての
  ["EQ00-S-W197", "preposition"], // by — 〜までに・期限
  ["EQ00-S-W198", "preposition"], // until — 〜までずっと
  ["EQ00-S-W199", "modal"], // should — 〜すべき
  ["EQ00-S-W200", "modal"], // could — 〜できる・丁寧な依頼
  ["EQ00-S-W201", "modal"], // would — 〜だろう・丁寧な依頼
  ["EQ00-S-W202", "adverb"], // then — それから
  ["EQ00-S-W203", "modal"], // must — 〜しなければならない
  ["EQ00-S-W204", "conjunction"], // although — 〜だけれど
  ["EQ00-S-W205", "conjunction"], // unless — 〜でない限り
  ["EQ00-S-W206", "adverb"], // instead — 代わりに
  ["EQ00-S-W207", "adverb"], // however — しかしながら
  ["EQ00-S-W208", "verb"], // wake up — 目を覚ます
  ["EQ00-S-W209", "verb"], // get up — 起き上がる
  ["EQ00-S-W210", "verb"], // sit down — 座る
  ["EQ00-S-W211", "verb"], // come back — 戻ってくる
  ["EQ00-S-W212", "verb"], // go out — 外出する
  ["EQ00-S-W213", "verb"], // look for — 探す
  ["EQ00-S-W214", "verb"], // find out — 突き止める
  ["EQ00-S-W215", "verb"], // look at — 〜を見る
  ["EQ00-S-W216", "verb"], // look after — 世話をする
  ["EQ00-S-W217", "verb"], // pick up — 迎えに行く
  ["EQ00-S-W218", "verb"], // turn on — 電源を入れる
  ["EQ00-S-W219", "verb"], // turn off — 電源を切る
  ["EQ00-S-W220", "verb"], // put on — 身につける
  ["EQ00-S-W221", "verb"], // take off — 脱ぐ
  ["EQ00-S-W222", "verb"], // get in — 乗り込む
  ["EQ00-S-W223", "verb"], // get out — 外に出る
  ["EQ00-S-W224", "verb"], // come in — 入る
  ["EQ00-S-W225", "verb"], // go back — 戻る
  ["EQ00-S-W226", "verb"], // give up — あきらめる
  ["EQ00-S-W227", "verb"], // keep up with — 〜についていく
  ["EQ00-S-W228", "verb"], // check out — 確認する
  ["EQ00-S-W229", "verb"], // set up — 設定する
  ["EQ00-S-W230", "verb"], // fill out — 記入する
  ["EQ00-S-W231", "verb"], // write down — 書き留める
  ["EQ00-S-W232", "verb"], // call back — 折り返し電話する
  ["EQ00-S-W233", "verb"], // get back to — 折り返し連絡する
  ["EQ00-S-W234", "verb"], // deal with — 対処する
  ["EQ00-S-W235", "verb"], // take care of — 世話をする
  ["EQ00-S-W236", "verb"], // work on — 取り組む
  ["EQ00-S-W237", "verb"], // go ahead — 先に進む
  ["EQ00-S-W238", "verb"], // look into — 調査する
  ["EQ00-S-W239", "verb"], // figure out — 理解する
  ["EQ00-S-W240", "verb"], // follow up on — 状況を追って確認する
  ["EQ00-S-W241", "verb"], // come up with — 考え出す
  ["EQ00-S-W242", "verb"], // carry out — 実行する
  ["EQ00-S-W243", "verb"], // put off — 延期する
  ["EQ00-S-W244", "verb"], // go through — 詳しく確認する
  ["EQ00-S-W245", "verb"], // bring up — 話題に出す
  ["EQ00-S-W246", "verb"], // run into — 問題に遭遇する
  ["EQ00-S-W247", "verb"], // sort out — 解決する
  ["EQ00-S-W248", "pronoun"], // who — 誰
  ["EQ00-S-W249", "pronoun"], // what — 何
  ["EQ00-S-W250", "adverb"], // where — どこ
  ["EQ00-S-W251", "adverb"], // why — なぜ
  ["EQ00-S-W252", "adverb"], // how — どのように
  ["EQ00-S-W253", "pronoun"], // which — どちら
  ["EQ00-S-W254", "verb"], // repeat — 繰り返す
  ["EQ00-S-W255", "verb"], // clarify — 明確にする
  ["EQ00-S-W256", "interjection"], // yes — はい
  ["EQ00-S-W257", "interjection"], // no — いいえ
  ["EQ00-S-W258", "adverb"], // sure — もちろん
  ["EQ00-S-W259", "verb"], // understand — 理解する
  ["EQ00-S-W260", "adverb"], // exactly — そのとおり
  ["EQ00-S-W261", "interjection"], // please — お願いします
  ["EQ00-S-W262", "verb"], // suggest — 提案する
  ["EQ00-S-W263", "verb"], // offer — 申し出る
  ["EQ00-S-W264", "verb"], // accept — 受け入れる
  ["EQ00-S-W265", "verb"], // refuse — 断る
  ["EQ00-S-W266", "verb"], // agree — 賛成する
  ["EQ00-S-W267", "verb"], // prefer — 〜のほうを好む
  ["EQ00-S-W268", "verb"], // recommend — 勧める
  ["EQ00-S-W269", "verb"], // apologize — 謝罪する
  ["EQ00-S-W270", "adjective"], // true — 本当の
  ["EQ00-S-W271", "adjective"], // false — 誤った
  ["EQ00-S-W272", "noun"], // opinion — 意見
  ["EQ00-S-W273", "verb"], // believe — 信じる
  ["EQ00-S-W274", "verb"], // guess — 推測する
  ["EQ00-S-W275", "verb"], // mean — 意味する
  ["EQ00-S-W276", "verb"], // matter — 重要である
  ["EQ00-S-W277", "verb"], // compare — 比べる
  ["EQ00-S-W278", "noun"], // fact — 事実
  ["EQ00-S-W279", "noun"], // case — 場合
  ["EQ00-S-W280", "verb"], // assume — 仮定する
  ["EQ00-S-W281", "noun"], // perspective — 視点
  ["EQ00-S-W282", "noun"], // evidence — 根拠
  ["EQ00-S-W283", "noun"], // conclusion — 結論
  ["EQ00-S-W284", "noun"], // email — メール
  ["EQ00-S-W285", "verb"], // report — 報告する
  ["EQ00-S-W286", "verb"], // follow — 従う
  ["EQ00-S-W287", "verb"], // update — 最新情報を伝える
  ["EQ00-S-W288", "verb"], // contact — 連絡する
  ["EQ00-S-W289", "verb"], // confirm — 確認する
  ["EQ00-S-W290", "verb"], // inform — 知らせる
  ["EQ00-S-W291", "verb"], // reply — 返信する
  ["EQ00-S-W292", "verb"], // remind — 思い出させる
  ["EQ00-S-W293", "verb"], // attach — 添付する
  ["EQ00-S-W294", "verb"], // submit — 提出する
  ["EQ00-S-W295", "verb"], // attend — 出席する
  ["EQ00-S-W296", "verb"], // postpone — 延期する
  ["EQ00-S-W297", "verb"], // coordinate — 調整する
  ["EQ00-S-W298", "verb"], // notify — 通知する
  ["EQ00-S-W299", "verb"], // monitor — 監視する
  ["EQ00-S-W300", "verb"], // escalate — 上位に報告・対応を引き上げる
  ["EQ00-A-W001", "verb"], // create — 作り出す
  ["EQ00-A-W002", "verb"], // develop — 開発する・発展させる
  ["EQ00-A-W003", "verb"], // build — 建てる・構築する
  ["EQ00-A-W004", "verb"], // organize — 整理する・企画する
  ["EQ00-A-W005", "verb"], // collect — 集める
  ["EQ00-A-W006", "verb"], // deliver — 届ける
  ["EQ00-A-W007", "verb"], // visit — 訪れる
  ["EQ00-A-W008", "verb"], // travel — 旅行する
  ["EQ00-A-W009", "verb"], // drive — 運転する
  ["EQ00-A-W010", "verb"], // ride — 乗り物に乗る
  ["EQ00-A-W011", "verb"], // walk — 歩く
  ["EQ00-A-W012", "verb"], // run — 走る
  ["EQ00-A-W013", "verb"], // carry — 運ぶ
  ["EQ00-A-W014", "verb"], // borrow — 借りる
  ["EQ00-A-W015", "verb"], // lend — 貸す
  ["EQ00-A-W016", "verb"], // return — 返す・戻る
  ["EQ00-A-W017", "verb"], // enter — 入る
  ["EQ00-A-W018", "verb"], // exit — 出る
  ["EQ00-A-W019", "verb"], // remove — 取り除く
  ["EQ00-A-W020", "verb"], // replace — 交換する
  ["EQ00-A-W021", "verb"], // add — 追加する
  ["EQ00-A-W022", "verb"], // delete — 削除する
  ["EQ00-A-W023", "verb"], // copy — コピーする
  ["EQ00-A-W024", "verb"], // paste — 貼り付ける
  ["EQ00-A-W025", "verb"], // print — 印刷する
  ["EQ00-A-W026", "verb"], // upload — アップロードする
  ["EQ00-A-W027", "verb"], // download — ダウンロードする
  ["EQ00-A-W028", "verb"], // type — 入力する
  ["EQ00-A-W029", "verb"], // sign — 署名する
  ["EQ00-A-W030", "verb"], // cover — 覆う・担当する
  ["EQ00-A-W031", "verb"], // break — 壊す
  ["EQ00-A-W032", "verb"], // throw — 投げる
  ["EQ00-A-W033", "verb"], // catch — 捕まえる
  ["EQ00-A-W034", "verb"], // reach — 到着する・届く
  ["EQ00-A-W035", "verb"], // pass — 渡す・通過する
  ["EQ00-A-W036", "verb"], // fail — 失敗する
  ["EQ00-A-W037", "verb"], // select — 選択する
  ["EQ00-A-W038", "verb"], // connect — 接続する
  ["EQ00-A-W039", "verb"], // lead — 率いる
  ["EQ00-A-W040", "verb"], // raise — 上げる
  ["EQ00-A-W041", "verb"], // lower — 下げる
  ["EQ00-A-W042", "verb"], // switch — 切り替える
  ["EQ00-A-W043", "verb"], // push — 押す
  ["EQ00-A-W044", "verb"], // pull — 引く
  ["EQ00-A-W045", "verb"], // count — 数える
  ["EQ00-B-W001", "verb"], // implement — 実施する・導入する
  ["EQ00-B-W002", "verb"], // maintain — 維持する
  ["EQ00-B-W003", "verb"], // establish — 設立する・確立する
  ["EQ00-B-W004", "verb"], // operate — 操作する・運営する
  ["EQ00-B-W005", "verb"], // execute — 実行する
  ["EQ00-B-W006", "verb"], // streamline — 合理化する
  ["EQ00-B-W007", "verb"], // enhance — 高める・改善する
  ["EQ00-B-W008", "verb"], // facilitate — 円滑に進める
  ["EQ00-B-W009", "verb"], // conduct — 実施する
  ["EQ00-B-W010", "verb"], // allocate — 割り当てる
  ["EQ00-B-W011", "verb"], // delegate — 委任する
  ["EQ00-B-W012", "verb"], // adapt — 適応する
  ["EQ00-B-W013", "verb"], // revise — 修正する
  ["EQ00-B-W014", "verb"], // expand — 拡大する
  ["EQ00-B-W015", "verb"], // combine — 組み合わせる
  ["EQ00-B-W016", "verb"], // separate — 分離する
  ["EQ00-B-W017", "verb"], // transfer — 移す・移動する
  ["EQ00-B-W018", "verb"], // retrieve — 取り出す
  ["EQ00-B-W019", "verb"], // install — インストールする・設置する
  ["EQ00-B-W020", "verb"], // deploy — 展開する・配備する
  ["EQ00-B-W021", "verb"], // integrate — 統合する
  ["EQ00-B-W022", "verb"], // configure — 設定する
  ["EQ00-B-W023", "verb"], // migrate — 移行する
  ["EQ00-B-W024", "verb"], // automate — 自動化する
  ["EQ00-B-W025", "verb"], // navigate — 道順をたどる・操作する
  ["EQ00-A-W046", "pronoun"], // whom — 誰を・誰に
  ["EQ00-A-W047", "pronoun"], // whose — 誰の
  ["EQ00-A-W048", "conjunction"], // whether — 〜かどうか
  ["EQ00-A-W049", "pronoun"], // whatever — 何であれ
  ["EQ00-A-W050", "pronoun"], // whoever — 誰であれ
  ["EQ00-A-W051", "adverb"], // wherever — どこであれ
  ["EQ00-A-W052", "adverb"], // whenever — いつでも
  ["EQ00-A-W053", "pronoun"], // someone — 誰か
  ["EQ00-A-W054", "pronoun"], // anyone — 誰でも・誰か
  ["EQ00-A-W055", "pronoun"], // everyone — みんな
  ["EQ00-A-W056", "pronoun"], // nobody — 誰も〜ない
  ["EQ00-A-W057", "pronoun"], // something — 何か
  ["EQ00-A-W058", "pronoun"], // anything — 何でも・何か
  ["EQ00-A-W059", "pronoun"], // nothing — 何も〜ない
  ["EQ00-A-W060", "pronoun"], // everything — すべてのこと
  ["EQ00-A-W061", "adverb"], // somewhere — どこか
  ["EQ00-A-W062", "adverb"], // anywhere — どこでも
  ["EQ00-A-W063", "adverb"], // else — ほかに
  ["EQ00-A-W064", "determiner"], // either — どちらか一方
  ["EQ00-A-W065", "determiner"], // neither — どちらも〜ない
  ["EQ00-A-W066", "determiner"], // both — 両方
  ["EQ00-A-W067", "determiner"], // another — もう一つの
  ["EQ00-A-W068", "adjective"], // specific — 具体的な
  ["EQ00-A-W069", "adjective"], // exact — 正確な
  ["EQ00-A-W070", "noun"], // location — 場所・所在地
  ["EQ00-A-W071", "noun"], // purpose — 目的
  ["EQ00-A-W072", "noun"], // example — 例
  ["EQ00-A-W073", "noun"], // source — 情報源
  ["EQ00-B-W026", "pronoun"], // whichever — どちらであっても
  ["EQ00-B-W027", "adverb"], // nowhere — どこにも〜ない
  ["EQ00-B-W028", "adjective"], // particular — 特定の
  ["EQ00-B-W029", "adverb"], // precisely — 正確に
  ["EQ00-B-W030", "adverb"], // roughly — おおよそ
  ["EQ00-B-W031", "adverb"], // approximately — 約・おおよそ
  ["EQ00-B-W032", "noun"], // quantity — 量
  ["EQ00-B-W033", "noun"], // frequency — 頻度
  ["EQ00-B-W034", "noun"], // background — 背景
  ["EQ00-B-W035", "noun"], // origin — 起源・出身
  ["EQ00-B-W036", "noun"], // reference — 参照資料
  ["EQ00-B-W037", "noun"], // relevance — 関連性
  ["EQ00-B-W038", "noun"], // scope — 範囲
  ["EQ00-B-W039", "noun"], // inquiry — 問い合わせ
  ["EQ00-B-W040", "adverb"], // specifically — 具体的には
  ["EQ00-B-W041", "verb"], // identify with — 〜に共感する
  ["EQ00-A-W074", "verb"], // verify — 正しいか確かめる
  ["EQ00-A-W075", "verb"], // ensure — 確実にする
  ["EQ00-A-W076", "verb"], // specify — 明示する
  ["EQ00-A-W077", "verb"], // identify — 特定する
  ["EQ00-A-W078", "verb"], // define — 定義する
  ["EQ00-A-W079", "verb"], // distinguish — 区別する
  ["EQ00-A-W080", "verb"], // interpret — 解釈する
  ["EQ00-A-W081", "verb"], // rephrase — 言い換える
  ["EQ00-A-W082", "verb"], // paraphrase — 別の言葉で言い換える
  ["EQ00-A-W083", "verb"], // illustrate — 例を示す
  ["EQ00-A-W084", "verb"], // demonstrate — 実演して示す
  ["EQ00-A-W085", "verb"], // reference — 参照する
  ["EQ00-A-W086", "noun"], // context — 文脈
  ["EQ00-A-W087", "noun"], // meaning — 意味
  ["EQ00-A-W088", "noun"], // definition — 定義
  ["EQ00-A-W089", "noun"], // spelling — つづり
  ["EQ00-A-W090", "noun"], // pronunciation — 発音
  ["EQ00-A-W091", "noun"], // accent — アクセント・なまり
  ["EQ00-A-W092", "noun"], // nuance — 微妙な意味の違い
  ["EQ00-A-W093", "adjective"], // straightforward — わかりやすい
  ["EQ00-B-W042", "noun"], // ambiguity — 曖昧さ
  ["EQ00-B-W043", "adjective"], // ambiguous — 曖昧な
  ["EQ00-B-W044", "noun"], // clarification — 明確化・補足説明
  ["EQ00-B-W045", "noun"], // interpretation — 解釈
  ["EQ00-B-W046", "verb"], // misinterpret — 誤解する
  ["EQ00-B-W047", "noun"], // misconception — 誤った認識
  ["EQ00-B-W048", "noun"], // discrepancy — 食い違い
  ["EQ00-B-W049", "verb"], // elaborate — 詳しく説明する
  ["EQ00-B-W050", "verb"], // validate — 妥当性を確認する
  ["EQ00-B-W051", "verb"], // cross-check — 照合して確認する
  ["EQ00-B-W052", "verb"], // substantiate — 根拠を示す
  ["EQ00-A-W094", "adverb"], // absolutely — まったくそのとおり
  ["EQ00-A-W095", "adverb"], // definitely — 間違いなく
  ["EQ00-A-W096", "adverb"], // certainly — 確かに・もちろん
  ["EQ00-A-W097", "adverb"], // indeed — 確かに
  ["EQ00-A-W098", "adjective"], // fine — 問題ない・よい
  ["EQ00-A-W099", "adjective"], // okay — 大丈夫な
  ["EQ00-A-W100", "adjective"], // alright — 大丈夫な
  ["EQ00-A-W101", "adjective"], // welcome — 歓迎される
  ["EQ00-A-W102", "noun"], // pleasure — 喜び
  ["EQ00-A-W103", "noun"], // thanks — 感謝の言葉
  ["EQ00-A-W104", "adjective"], // thankful — 感謝している
  ["EQ00-A-W105", "adjective"], // glad — うれしい
  ["EQ00-A-W106", "adjective"], // surprised — 驚いた
  ["EQ00-A-W107", "adjective"], // sorry — 申し訳ない・残念な
  ["EQ00-A-W108", "adjective"], // worried — 心配している
  ["EQ00-A-W109", "adjective"], // excited — わくわくしている
  ["EQ00-A-W110", "adjective"], // happy — 幸せな
  ["EQ00-A-W111", "adjective"], // sad — 悲しい
  ["EQ00-A-W112", "adjective"], // awesome — すばらしい
  ["EQ00-A-W113", "adjective"], // interesting — 興味深い
  ["EQ00-A-W114", "adjective"], // confused — 混乱している
  ["EQ00-A-W115", "verb"], // appreciate — 感謝する・価値を認める
  ["EQ00-B-W053", "noun"], // empathy — 共感
  ["EQ00-B-W054", "noun"], // sympathy — 同情
  ["EQ00-B-W055", "noun"], // frustration — いら立ち
  ["EQ00-B-W056", "adjective"], // disappointed — がっかりした
  ["EQ00-B-W057", "adjective"], // embarrassing — 気まずい・恥ずかしい
  ["EQ00-B-W058", "adjective"], // awkward — 気まずい
  ["EQ00-B-W059", "adjective"], // reassuring — 安心させる
  ["EQ00-B-W060", "adjective"], // thoughtful — 思いやりのある
  ["EQ00-B-W061", "adjective"], // relieved — ほっとした
  ["EQ00-B-W062", "adjective"], // grateful — 感謝している
  ["EQ00-B-W063", "adjective"], // delightful — とても楽しい
  ["EQ00-B-W064", "adjective"], // overwhelming — 圧倒的な
  ["EQ00-B-W065", "adjective"], // astonishing — 驚くべき
  ["EQ00-A-W116", "noun"], // belief — 信念・考え
  ["EQ00-A-W117", "noun"], // viewpoint — 見方・視点
  ["EQ00-A-W118", "noun"], // preference — 好み・希望
  ["EQ00-A-W119", "noun"], // judgment — 判断
  ["EQ00-A-W120", "noun"], // argument — 主張・議論
  ["EQ00-A-W121", "noun"], // debate — 議論
  ["EQ00-A-W122", "verb"], // claim — 主張する
  ["EQ00-A-W123", "noun"], // statement — 発言・声明
  ["EQ00-A-W124", "noun"], // basis — 根拠・基礎
  ["EQ00-A-W125", "noun"], // benefit — 利点
  ["EQ00-A-W126", "noun"], // advantage — 長所
  ["EQ00-A-W127", "noun"], // disadvantage — 短所
  ["EQ00-A-W128", "noun"], // drawback — 欠点
  ["EQ00-A-W129", "noun"], // choice — 選択
  ["EQ00-A-W130", "noun"], // alternative — 代替案
  ["EQ00-A-W131", "noun"], // possibility — 可能性
  ["EQ00-A-W132", "noun"], // probability — 確率
  ["EQ00-A-W133", "noun"], // risk — 危険・リスク
  ["EQ00-A-W134", "noun"], // value — 価値
  ["EQ00-A-W135", "noun"], // intention — 意図
  ["EQ00-A-W136", "noun"], // objective — 目標
  ["EQ00-A-W137", "noun"], // subject — 話題・主題
  ["EQ00-A-W138", "noun"], // factor — 要因
  ["EQ00-A-W139", "verb"], // influence — 影響する
  ["EQ00-A-W140", "noun"], // effect — 効果・影響
  ["EQ00-A-W141", "noun"], // cause — 原因
  ["EQ00-A-W142", "noun"], // consequence — 結果・影響
  ["EQ00-A-W143", "noun"], // summary — 要約
  ["EQ00-A-W144", "noun"], // description — 説明
  ["EQ00-A-W145", "noun"], // explanation — 説明・理由
  ["EQ00-A-W146", "noun"], // comparison — 比較
  ["EQ00-A-W147", "noun"], // logic — 論理
  ["EQ00-A-W148", "adjective"], // logical — 論理的な
  ["EQ00-A-W149", "adjective"], // valid — 妥当な
  ["EQ00-A-W150", "adjective"], // relevant — 関連する
  ["EQ00-A-W151", "adjective"], // reliable — 信頼できる
  ["EQ00-A-W152", "adjective"], // reasonable — 妥当な
  ["EQ00-A-W153", "adjective"], // argumentative — 議論好きな
  ["EQ00-A-W154", "verb"], // convince — 納得させる
  ["EQ00-B-W066", "noun"], // stance — 立場・姿勢
  ["EQ00-B-W067", "noun"], // implication — 含意・影響
  ["EQ00-B-W068", "noun"], // trade-off — 両立できない利害の調整
  ["EQ00-B-W069", "noun"], // caveat — 注意点・留保
  ["EQ00-B-W070", "noun"], // hypothesis — 仮説
  ["EQ00-B-W071", "noun"], // rationale — 根拠となる理由
  ["EQ00-B-W072", "noun"], // justification — 正当化の理由
  ["EQ00-B-W073", "noun"], // merit — 長所・利点
  ["EQ00-B-W074", "noun"], // downside — マイナス面
  ["EQ00-B-W075", "noun"], // feasibility — 実現可能性
  ["EQ00-B-W076", "noun"], // viability — 実行可能性
  ["EQ00-B-W077", "adjective"], // compelling — 説得力のある
  ["EQ00-B-W078", "adjective"], // persuasive — 説得力のある
  ["EQ00-B-W079", "adjective"], // skeptical — 懐疑的な
  ["EQ00-B-W080", "adjective"], // subjective — 主観的な
  ["EQ00-B-W081", "noun"], // bias — 偏り
  ["EQ00-B-W082", "adjective"], // biased — 偏った
  ["EQ00-B-W083", "noun"], // uncertainty — 不確実性
  ["EQ00-B-W084", "verb"], // assess — 評価する
  ["EQ00-B-W085", "verb"], // evaluate — 評価する
  ["EQ00-B-W086", "verb"], // infer — 推測する
  ["EQ00-B-W087", "verb"], // deduce — 論理的に導き出す
  ["EQ00-B-W088", "verb"], // conclude — 結論づける
  ["EQ00-B-W089", "verb"], // contradict — 矛盾する
  ["EQ00-B-W090", "verb"], // imply — 暗に意味する
  ["EQ00-B-W091", "verb"], // assert — 断言する
  ["EQ00-A-W155", "verb"], // assist — 手伝う・補助する
  ["EQ00-A-W156", "noun"], // assistance — 手助け
  ["EQ00-A-W157", "noun"], // favor — 頼み事
  ["EQ00-A-W158", "noun"], // permission — 許可
  ["EQ00-A-W159", "verb"], // approve — 承認する
  ["EQ00-A-W160", "noun"], // approval — 承認
  ["EQ00-A-W161", "verb"], // reject — 拒否する
  ["EQ00-A-W162", "noun"], // rejection — 拒絶
  ["EQ00-A-W163", "verb"], // decline — 丁寧に断る
  ["EQ00-A-W164", "verb"], // invite — 招待する
  ["EQ00-A-W165", "noun"], // invitation — 招待
  ["EQ00-A-W166", "verb"], // ask for — 〜を求める
  ["EQ00-A-W167", "verb"], // seek — 求める
  ["EQ00-A-W168", "verb"], // volunteer — 自発的に申し出る
  ["EQ00-A-W169", "verb"], // cooperate — 協力する
  ["EQ00-A-W170", "noun"], // cooperation — 協力
  ["EQ00-A-W171", "verb"], // collaborate — 協働する
  ["EQ00-A-W172", "noun"], // collaboration — 共同作業
  ["EQ00-A-W173", "verb"], // propose — 提案する
  ["EQ00-A-W174", "noun"], // proposal — 提案・提案書
  ["EQ00-A-W175", "verb"], // negotiate — 交渉する
  ["EQ00-A-W176", "noun"], // negotiation — 交渉
  ["EQ00-A-W177", "verb"], // compromise — 妥協する
  ["EQ00-A-W178", "noun"], // agreement — 合意
  ["EQ00-A-W179", "verb"], // consent — 同意する
  ["EQ00-A-W180", "adjective"], // willing — 進んで〜する
  ["EQ00-A-W181", "adjective"], // optional — 任意の
  ["EQ00-A-W182", "adjective"], // mandatory — 必須の
  ["EQ00-B-W092", "noun"], // authorization — 正式な権限付与
  ["EQ00-B-W093", "adjective"], // authorized — 許可された
  ["EQ00-B-W094", "noun"], // compliance — 規則の遵守
  ["EQ00-B-W095", "adjective"], // compliant — 規則に従った
  ["EQ00-B-W096", "noun"], // prohibition — 禁止
  ["EQ00-B-W097", "verb"], // accommodate — 要望に合わせて調整する
  ["EQ00-B-W098", "noun"], // accommodation — 配慮・調整
  ["EQ00-B-W099", "verb"], // endorse — 支持を表明する
  ["EQ00-B-W100", "noun"], // endorsement — 承認・支持
  ["EQ00-B-W101", "noun"], // consensus — 総意・合意
  ["EQ00-B-W102", "adjective"], // mutual — 相互の
  ["EQ00-B-W103", "verb"], // oblige — 義務づける
  ["EQ00-B-W104", "noun"], // obligation — 義務
  ["EQ00-B-W105", "verb"], // insist — 強く求める
  ["EQ00-B-W106", "adjective"], // reluctant — 気が進まない
  ["EQ00-B-W107", "adjective"], // courteous — 礼儀正しい
  ["EQ00-B-W108", "noun"], // concession — 譲歩
  ["EQ00-A-W183", "noun"], // minute — 分
  ["EQ00-A-W184", "noun"], // hour — 時間（単位）
  ["EQ00-A-W185", "noun"], // month — 月
  ["EQ00-A-W186", "noun"], // year — 年
  ["EQ00-A-W187", "noun"], // morning — 朝
  ["EQ00-A-W188", "noun"], // afternoon — 午後
  ["EQ00-A-W189", "noun"], // evening — 夕方・晩
  ["EQ00-A-W190", "noun"], // night — 夜
  ["EQ00-A-W191", "noun"], // weekend — 週末
  ["EQ00-A-W192", "noun"], // weekday — 平日
  ["EQ00-A-W193", "noun"], // moment — ちょっとの間
  ["EQ00-A-W194", "noun"], // date — 日付
  ["EQ00-A-W195", "noun"], // calendar — カレンダー
  ["EQ00-A-W196", "noun"], // appointment — 予約・約束
  ["EQ00-A-W197", "noun"], // deadline — 期限
  ["EQ00-A-W198", "adjective"], // due — 期限が来ている
  ["EQ00-A-W199", "adverb"], // early — 早く
  ["EQ00-A-W200", "adverb"], // late — 遅れて・遅い
  ["EQ00-A-W201", "adjective"], // punctual — 時間を守る
  ["EQ00-A-W202", "noun"], // delay — 遅れ
  ["EQ00-A-W203", "adverb"], // ahead — 前もって
  ["EQ00-A-W204", "adverb"], // behind — 遅れて
  ["EQ00-A-W205", "adverb"], // upcoming — 近日中の
  ["EQ00-A-W206", "adverb"], // recently — 最近
  ["EQ00-B-W109", "noun"], // interval — 間隔
  ["EQ00-B-W110", "noun"], // duration — 継続時間
  ["EQ00-B-W111", "noun"], // extension — 期限の延長
  ["EQ00-B-W112", "verb"], // reschedule — 日程を変更する
  ["EQ00-B-W113", "adjective"], // tentative — 仮の
  ["EQ00-B-W114", "adjective"], // provisional — 暫定的な
  ["EQ00-B-W115", "noun"], // backlog — 未処理の仕事の蓄積
  ["EQ00-B-W116", "noun"], // milestone — 節目となる目標
  ["EQ00-B-W117", "noun"], // timeline — 予定の流れ
  ["EQ00-B-W118", "noun"], // turnaround — 対応に要する時間
  ["EQ00-B-W119", "noun"], // timeframe — 時間枠
  ["EQ00-B-W120", "noun"], // estimate — 見積もり
  ["EQ00-B-W121", "adjective"], // overdue — 期限を過ぎた
  ["EQ00-B-W122", "adjective"], // pending — 保留中の
  ["EQ00-B-W123", "adjective"], // prior — 前の・事前の
  ["EQ00-B-W124", "adjective"], // subsequent — その後の
  ["EQ00-A-W207", "noun"], // status — 状況・状態
  ["EQ00-A-W208", "noun"], // activity — 活動
  ["EQ00-A-W209", "noun"], // action — 行動・対応
  ["EQ00-A-W210", "noun"], // project — プロジェクト
  ["EQ00-A-W211", "noun"], // assignment — 割り当てられた仕事
  ["EQ00-A-W212", "noun"], // duty — 任務・職務
  ["EQ00-A-W213", "noun"], // role — 役割
  ["EQ00-A-W214", "noun"], // position — 立場・役職
  ["EQ00-A-W215", "noun"], // staff — 職員・スタッフ
  ["EQ00-A-W216", "noun"], // colleague — 同僚
  ["EQ00-A-W217", "noun"], // partner — 協力相手
  ["EQ00-A-W218", "noun"], // client — 依頼主・顧客
  ["EQ00-A-W219", "noun"], // vendor — 販売業者・供給業者
  ["EQ00-A-W220", "noun"], // supplier — 供給業者
  ["EQ00-A-W221", "noun"], // resource — 資源・人員
  ["EQ00-A-W222", "noun"], // tool — 道具
  ["EQ00-A-W223", "noun"], // equipment — 機器・設備
  ["EQ00-A-W224", "noun"], // item — 項目・品目
  ["EQ00-A-W225", "noun"], // document — 文書
  ["EQ00-A-W226", "noun"], // file — ファイル
  ["EQ00-A-W227", "noun"], // record — 記録
  ["EQ00-A-W228", "noun"], // data — データ
  ["EQ00-A-W229", "noun"], // report — 報告書
  ["EQ00-A-W230", "noun"], // review — 見直し・レビュー
  ["EQ00-A-W231", "noun"], // tracking — 追跡管理
  ["EQ00-A-W232", "noun"], // step — 手順・段階
  ["EQ00-A-W233", "noun"], // stage — 段階
  ["EQ00-A-W234", "noun"], // phase — 局面・段階
  ["EQ00-A-W235", "noun"], // level — 水準
  ["EQ00-A-W236", "noun"], // rate — 割合
  ["EQ00-A-W237", "noun"], // amount — 量・金額
  ["EQ00-A-W238", "noun"], // cost — 費用
  ["EQ00-A-W239", "noun"], // expense — 経費
  ["EQ00-A-W240", "noun"], // revenue — 売上高
  ["EQ00-A-W241", "noun"], // profit — 利益
  ["EQ00-A-W242", "noun"], // quality — 品質
  ["EQ00-A-W243", "noun"], // performance — 成果・性能
  ["EQ00-A-W244", "noun"], // efficiency — 効率
  ["EQ00-A-W245", "noun"], // capacity — 能力・容量
  ["EQ00-A-W246", "noun"], // volume — 量
  ["EQ00-A-W247", "noun"], // demand — 需要
  ["EQ00-A-W248", "noun"], // workload — 仕事量
  ["EQ00-A-W249", "noun"], // output — 生産量・成果物
  ["EQ00-A-W250", "noun"], // target — 目標値
  ["EQ00-A-W251", "verb"], // measure — 測定する
  ["EQ00-A-W252", "noun"], // metric — 測定指標
  ["EQ00-A-W253", "noun"], // delivery — 納品・配達
  ["EQ00-A-W254", "noun"], // shipment — 出荷・発送
  ["EQ00-A-W255", "noun"], // inventory — 在庫
  ["EQ00-A-W256", "noun"], // availability — 利用可能な状態
  ["EQ00-B-W125", "noun"], // workflow — 業務の流れ
  ["EQ00-B-W126", "noun"], // procedure — 手順
  ["EQ00-B-W127", "noun"], // protocol — 手順・規約
  ["EQ00-B-W128", "noun"], // standard — 標準・基準
  ["EQ00-B-W129", "noun"], // guideline — 指針
  ["EQ00-B-W130", "noun"], // policy — 方針・規則
  ["EQ00-B-W131", "noun"], // accountability — 説明責任
  ["EQ00-B-W132", "noun"], // ownership — 担当責任
  ["EQ00-B-W133", "noun"], // stakeholder — 利害関係者
  ["EQ00-B-W134", "noun"], // deliverable — 納品物・成果物
  ["EQ00-B-W135", "noun"], // benchmark — 比較の基準
  ["EQ00-B-W136", "noun"], // indicator — 指標
  ["EQ00-B-W137", "noun"], // dashboard — 状況を一覧する画面
  ["EQ00-B-W138", "noun"], // forecast — 予測
  ["EQ00-B-W139", "noun"], // trend — 傾向
  ["EQ00-B-W140", "noun"], // variance — 差異・ばらつき
  ["EQ00-B-W141", "noun"], // deviation — 基準からのずれ
  ["EQ00-B-W142", "noun"], // throughput — 処理量
  ["EQ00-B-W143", "noun"], // utilization — 稼働率・利用率
  ["EQ00-B-W144", "noun"], // productivity — 生産性
  ["EQ00-B-W145", "noun"], // scalability — 拡張性
  ["EQ00-B-W146", "noun"], // sustainability — 持続可能性
  ["EQ00-B-W147", "noun"], // optimization — 最適化
  ["EQ00-B-W148", "noun"], // alignment — 認識や方向性の一致
  ["EQ00-B-W149", "noun"], // handover — 引き継ぎ
  ["EQ00-B-W150", "noun"], // turnover — 離職率・入れ替わり
  ["EQ00-B-W151", "noun"], // retention — 維持・定着
  ["EQ00-B-W152", "noun"], // churn — 顧客離れ
  ["EQ00-B-W153", "noun"], // escalation — 上位への報告・対応依頼
  ["EQ00-B-W154", "noun"], // outsourcing — 外部委託
  ["EQ00-B-W155", "noun"], // onboarding — 新規導入時の受け入れ
  ["EQ00-B-W156", "noun"], // offboarding — 利用終了・離任時の手続き
  ["EQ00-B-W157", "noun"], // documentation — 文書化・資料
  ["EQ00-B-W158", "noun"], // specification — 仕様
  ["EQ00-B-W159", "noun"], // threshold — しきい値
  ["EQ00-B-W160", "noun"], // constraint — 制約
  ["EQ00-B-W161", "noun"], // bottleneck — 進行を妨げる要因
  ["EQ00-B-W162", "noun"], // integration — システムの統合
  ["EQ00-B-W163", "noun"], // configuration — 設定内容
  ["EQ00-B-W164", "noun"], // automation — 自動化
  ["EQ00-A-W257", "noun"], // error — 誤り・エラー
  ["EQ00-A-W258", "noun"], // failure — 失敗・故障
  ["EQ00-A-W259", "noun"], // trouble — 問題・困難
  ["EQ00-A-W260", "noun"], // symptom — 症状・兆候
  ["EQ00-A-W261", "noun"], // fault — 故障・欠陥
  ["EQ00-A-W262", "noun"], // damage — 損傷
  ["EQ00-A-W263", "adjective"], // broken — 壊れた
  ["EQ00-A-W264", "adjective"], // missing — 見つからない・欠けている
  ["EQ00-A-W265", "adjective"], // lost — 失くした
  ["EQ00-A-W266", "adjective"], // stuck — 動かない・行き詰まった
  ["EQ00-A-W267", "verb"], // crash — 異常終了する
  ["EQ00-A-W268", "verb"], // freeze — 動かなくなる
  ["EQ00-A-W269", "adjective"], // slow — 遅い
  ["EQ00-A-W270", "noun"], // outage — 停止・サービス中断
  ["EQ00-A-W271", "noun"], // interruption — 中断
  ["EQ00-A-W272", "noun"], // inspection — 点検
  ["EQ00-A-W273", "noun"], // repair — 修理
  ["EQ00-A-W274", "noun"], // replacement — 交換品・交換
  ["EQ00-A-W275", "noun"], // workaround — 一時的な回避策
  ["EQ00-A-W276", "verb"], // restore — 元に戻す
  ["EQ00-A-W277", "verb"], // restart — 再起動する
  ["EQ00-A-W278", "verb"], // reset — 初期状態に戻す
  ["EQ00-A-W279", "verb"], // investigate — 調査する
  ["EQ00-A-W280", "verb"], // diagnose — 診断する
  ["EQ00-A-W281", "verb"], // prevent — 防ぐ
  ["EQ00-A-W282", "verb"], // protect — 保護する
  ["EQ00-A-W283", "verb"], // reduce — 減らす
  ["EQ00-A-W284", "verb"], // respond — 応答する・対応する
  ["EQ00-A-W285", "adjective"], // accidental — 偶発的な
  ["EQ00-A-W286", "adjective"], // critical — 重大な
  ["EQ00-A-W287", "verb"], // fix — 修理する・修正する
  ["EQ00-A-W288", "verb"], // detect — 検出する
  ["EQ00-A-W289", "verb"], // isolate — 切り分ける
  ["EQ00-B-W165", "noun"], // root cause — 根本原因
  ["EQ00-B-W166", "noun"], // mitigation — 悪影響の軽減
  ["EQ00-B-W167", "noun"], // contingency — 不測の事態への備え
  ["EQ00-B-W168", "noun"], // recurrence — 再発
  ["EQ00-B-W169", "noun"], // severity — 深刻度
  ["EQ00-B-W170", "noun"], // incident — 障害・事故
  ["EQ00-B-W171", "noun"], // defect — 欠陥
  ["EQ00-B-W172", "noun"], // diagnosis — 診断
  ["EQ00-B-W173", "noun"], // troubleshooting — 原因を切り分けて解決する作業
  ["EQ00-B-W174", "noun"], // countermeasure — 対策
  ["EQ00-B-W175", "adjective"], // preventive — 予防の
  ["EQ00-B-W176", "adjective"], // corrective — 是正の
  ["EQ00-B-W177", "noun"], // remediation — 問題の是正
  ["EQ00-B-W178", "noun"], // rollback — 以前の状態への切り戻し
  ["EQ00-B-W179", "noun"], // patch — 修正プログラム
  ["EQ00-B-W180", "noun"], // vulnerability — 脆弱性
  ["EQ00-B-W181", "noun"], // malfunction — 誤作動
  ["EQ00-B-W182", "noun"], // degradation — 性能低下
  ["EQ00-B-W183", "adjective"], // intermittent — 断続的な
  ["EQ00-B-W184", "noun"], // nonconformity — 要求事項への不適合
  ["EQ00-B-W185", "noun"], // resilience — 回復力
  ["EQ00-B-W186", "noun"], // downtime — 稼働停止時間
  ["EQ00-A-W290", "adverb"], // meanwhile — その間に
  ["EQ00-A-W291", "adverb"], // otherwise — さもなければ
  ["EQ00-A-W292", "adverb"], // therefore — したがって
  ["EQ00-A-W293", "adverb"], // besides — そのうえ・ほかにも
  ["EQ00-A-W294", "adverb"], // anyway — とにかく
  ["EQ00-A-W295", "adverb"], // actually — 実際には
  ["EQ00-A-W296", "adverb"], // basically — 基本的には
  ["EQ00-A-W297", "adverb"], // honestly — 正直に言うと
  ["EQ00-A-W298", "adverb"], // personally — 個人的には
  ["EQ00-A-W299", "adverb"], // eventually — 最終的には
  ["EQ00-A-W300", "adverb"], // immediately — すぐに
  ["EQ00-B-W187", "adverb"], // moreover — さらに
  ["EQ00-B-W188", "adverb"], // furthermore — さらに加えて
  ["EQ00-B-W189", "adverb"], // additionally — 追加で・さらに
  ["EQ00-B-W190", "adverb"], // consequently — その結果
  ["EQ00-B-W191", "adverb"], // nevertheless — それにもかかわらず
  ["EQ00-B-W192", "adverb"], // nonetheless — それでもなお
  ["EQ00-B-W193", "adverb"], // conversely — 逆に
  ["EQ00-B-W194", "adverb"], // alternatively — 別の方法として
  ["EQ00-B-W195", "adverb"], // similarly — 同様に
  ["EQ00-B-W196", "adverb"], // likewise — 同じように
  ["EQ00-B-W197", "adverb"], // ultimately — 最終的には
  ["EQ00-B-W198", "conjunction"], // whereas — 一方で・〜なのに対して
  ["EQ00-B-W199", "adverb"], // hence — それゆえ
  ["EQ00-B-W200", "preposition"], // notwithstanding — 〜にもかかわらず
  ["EQ01-W0022", "verb"], // move forward — 前に進める・進行する
  ["EQ01-W0040", "adverb"], // on track — 予定どおりに進んで
  ["EQ01-W0041", "noun"], // subject line — メールの件名欄
  ["EQ01-W0069", "noun"], // pilot program — 試験導入計画
  ["EQ01-W0103", "noun"], // person in charge — 担当者・責任者
  ["EQ01-W0122", "noun"], // quality assurance — 品質保証
  ["EQ02-W0021", "adverb"], // a lot — たくさん
  ["EQ02-W0090", "verb"], // give me a hand — 手伝ってくれる
]);

// 一般的な語義問題では区別を求めない組み合わせ。
// 同一グループ内の語だけを相互に除外する（複数グループ間を推移的に結合しない）。
// 英語表記は教材の検索キー。語義をまたぐ同形語は保守的に同時出題から除外する。
// 新規教材追加時も日本語の語義一致チェックは自動で働くが、非一致の類義語はここを更新する。
export const QUIZ_EXCLUSION_GROUPS = [
  // 基本動作・表現
  'get|receive|gain',
  'make|create|build',
  'see|look|look at|watch',
  'see|show',
  'say|tell|talk',
  'tell|inform|notify|update|announcement|notification',
  'ask|inquiry|question',
  'want|hope|intention',
  'need|necessary|require|requirement|essential|mandatory|obligation',
  'like|love|prefer|preference|favorite',
  'help|assist|assistance|give me a hand|support|technical support',
  'keep|maintain|retention',
  'find|find out|identify|detect',
  'finish|complete|final',
  'move|transfer',
  'come back|go back|return',
  'go out|get out|exit',
  'come in|get in|enter',
  'wake up|get up',
  'bring|carry|deliver',
  'show|illustrate|demonstrate|demo',
  'change|revise|fix|switch|reschedule',
  'choose|select|choice|option|alternative',
  'decide|decision',
  'explain|describe|description|explanation|elaborate|clarification',
  'check|check out|confirm|confirmation|verify|validate|validation|cross-check|go through|inspection',
  'join|attend',
  'pay|payment',
  'save|savings',
  'plan|program|schedule|timeline|itinerary|pilot program',
  'plan|organize',
  'prepare|ready',
  'remember|remind|memorization',
  'handle|deal with|respond|response|action|take care of',
  'manage|manager|operations|operate',
  'arrange|organize|coordinate',
  'solve|sort out|solution|resolved|troubleshooting',
  'improve|improvement|enhance',
  'consider|review',
  'increase|raise|expand|economic growth',
  'decrease|reduce|lower',
  'recover|restore|resilience|rollback',
  'remove|delete',
  'replace|replacement|replacement part',
  'set up|configure|configuration|account settings|permission setting',
  'set up|establish|install|configure',
  'install|implement|implementation|deploy|deployment|rollout',
  'execute|carry out|conduct|implement',
  'establish|build',
  'automate|automation',
  'integrate|integration|combine',
  'migrate|migration|transfer',
  'allocate|assignment|delegate',
  'streamline|optimization|efficiency|efficient',
  'facilitate|help|assist',
  'write|write down',
  'call|call back|get back to|contact',
  'reply|response|respond',
  'put off|postpone|delay|reschedule',
  'look after|take care of',
  'look into|investigate|investigation|research',
  'figure out|understand|comprehension',
  'go ahead|move forward|proceed',
  'picture|photograph',
  'print|printing service',
  'copy|photocopy',
  // 性質・頻度・接続表現
  'easy|simple|straightforward',
  'hard|difficult|tough|challenge',
  'available|free|availability',
  'possible|possibility|probability|feasibility|viability|likely|probably',
  'viability|feasibility|sustainability',
  'important|key|essential|critical|priority|prioritize',
  'necessary|important|key',
  'similar|similarly|likewise',
  'clear|clarify|clarification|clearly|straightforward',
  'clear|exact',
  'unclear|ambiguous|ambiguity',
  'correct|correctly|exact|precisely|accuracy',
  'valid|validate|validation|reasonable|fair',
  'wrong|mistake|error|false',
  'useful|helpful',
  'common|usual|usually|general|regular',
  'usual|always|whenever',
  'serious|critical|severity',
  'efficient|efficiency|productivity',
  'specific|specifically|particular|specify',
  'but|however|although|nevertheless|nonetheless|notwithstanding|whereas',
  'so|therefore|consequently|hence',
  'very|pretty|a lot',
  'still|yet',
  'can|could',
  'should|must|mandatory|obligation',
  'instead|alternatively|alternative',
  'approximately|roughly',
  'absolutely|definitely|certainly|indeed|exactly|sure',
  'recently|lately|latest',
  'opposite|conversely',
  'else|besides|moreover|furthermore|additionally',
  'someone|anyone',
  'something|anything',
  // 抽象語・ビジネス表現
  'person|people',
  'thing|stuff',
  'place|location',
  'way|approach',
  'answer|reply|response',
  'problem|issue|trouble|challenge|obstacle|bottleneck',
  'idea|thought|belief|opinion|view|viewpoint|perspective',
  'reason|cause|basis|rationale|justification|evidence|root cause',
  'result|outcome|consequence|experiment result|achievement|output|performance',
  'goal|objective|target|learning goal|milestone',
  'option|choice|alternative|vegetarian option',
  'schedule|appointment|timetable|timeline|timeframe|itinerary',
  'difference|discrepancy|variance|deviation',
  'process|procedure|protocol|step|stage|phase|workflow|standard operating procedure',
  'customer|client',
  'request|ask for|seek',
  'solution|workaround|countermeasure|remediation|corrective action',
  'feedback|opinion',
  'concern|worry|worried',
  'responsibility|responsible|accountability|ownership|person in charge|duty|role',
  'impact|influence|affect|effect|implication|consequence',
  'quantity|amount|volume|workload|output|throughput',
  'relevance|relevant|relationship',
  'define|definition',
  'interpret|interpretation|misinterpret',
  'rephrase|paraphrase',
  'distinguish|difference',
  'meaning|mean|definition',
  'glad|happy|pleasure|delightful',
  'surprised|surprising|astonishing',
  'sorry|apologize|inconvenience',
  'thank|thanks|thankful|grateful|appreciate',
  'excited|delightful',
  'embarrassing|awkward',
  'empathy|sympathy|identify with|relate',
  'reassuring|relieved',
  'belief|believe',
  'judgment|decision',
  'argument|debate|discussion|discuss|claim|statement|assert',
  'advantage|benefit|merit|strength',
  'disadvantage|drawback|downside',
  'value|valuable|worth',
  'objective|purpose|goal',
  'summary|summarize',
  'logic|logical',
  'convince|compelling|persuasive',
  'stance|position|viewpoint',
  'conclusion|conclude',
  'imply|implication',
  'bias|biased|subjective',
  'assess|evaluate',
  'permission|approve|approval|authorization|authorized|endorse|endorsement',
  'refuse|reject|rejection|decline',
  'invite|invitation',
  'agree|agreement|consent|consensus|alignment',
  'cooperate|cooperation|collaborate|collaboration|partner',
  'suggest|recommend|recommendation|propose|proposal',
  'negotiate|negotiation',
  'compromise|concession|trade-off',
  'compliance|compliant|regulation',
  'accommodate|accommodation',
  'oblige|obligation|mandatory|require',
  'late|delay|behind|overdue',
  'tentative|provisional|draft',
  'estimate|forecast|prediction|expect',
  'status|situation|condition',
  'record|log|system log',
  'tracking|monitor|monitoring|monitoring alert',
  'cost|expense|fee',
  'revenue|sales',
  'metric|indicator|measure|measurement',
  'handover|transfer',
  'escalate|escalation',
  'specification|system requirements|requirement',
  // 障害・技術領域
  'failure|fault|malfunction|hardware failure|defect|bug|error',
  'symptom|failure symptom',
  'crash|freeze|stuck',
  'outage|interruption|service interruption|power outage|downtime',
  'repair|fix|corrective|corrective action|remediation',
  'restart|reset',
  'diagnose|diagnosis|diagnostic test|troubleshooting',
  'prevent|preventive|preventive action|protect',
  'detect|identify|diagnostic test',
  'isolate|troubleshooting|root cause analysis',
  'mitigation|reduce',
  'incident|fault|connection issue|failure',
  'nonconformity|defect',
  'connection|connect|connection issue',
  'deployment|deploy|release|rollout',
  'processor|CPU',
  'memory|RAM',
  'bandwidth|throughput',
  'latency|delay',
  'authentication|two-factor authentication',
  'access control|permission setting|authorization',
  'maintenance window|scheduled maintenance',
  'quality assurance|quality control',
  'root cause|root cause analysis',
  // 日常・旅行・社会分野
  'figure|number',
  'thought|think',
  'talk|discussion|discuss',
  'topic|subject|agenda',
  'monthly|month',
  'extend|extension',
  'refund|refund request',
  'tired|fatigue',
  'together|with',
  'expertise|skill',
  'remotely|remote',
  'salary|wage',
  'relax|rest',
  'nervous|worried',
  'fun|delightful',
  'root for|support',
  'recognize|appreciate',
  'pregnancy|pregnant',
  'lease|contract',
  'tenant|resident',
  'withdraw|withdraw cash',
  'arrival|arrive|reach',
  'fare|fee',
  'route|direction|navigate',
  'room key|key card',
  'waiter|waitstaff',
  'tour guide|guided tour',
  'information desk|tourist information center',
  'cost of living|living expenses|cost of housing',
  'parliament|congress',
  'legislation|law|regulation',
  'theory|hypothesis',
  'energy efficiency|efficiency',
  'carbon emissions|carbon footprint',
  'history|historical|historic site',
  'tradition|custom|ritual',
  'ritual|ceremony',
  'education|schooling',
  'teacher|teach',
  'curriculum|syllabus',
  'accessibility|availability',
  'guess|infer|deduce|inference',
  'good|fine|okay|alright|nice',
  'some|several|few',
  'all|every|whole|everything',
  'before|prior|previous',
  'after|later|subsequent',
  'soon|upcoming',
  'job|task|assignment|duty',
  'message|text',
  'thoughtful|courteous',
  'staff|member',
  'time|duration|timeframe',
  'qualification|certificate',
].map(line => line.split('|'));
