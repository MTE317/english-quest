import { restoreCarryStock, carryStockAfterWipe } from './item-carry.js?v=item-carry-2';
// ゲームの進み具合のセーブ（自動保存は1つだけ、いつも上書き）。
//
// 決まりごと（docs/checklist.md 4章）
// - 自動保存は1つ。戦闘が1つ終わるたびに保存し、ダンジョンの途中で閉じても再開できる
// - 公開地図では最後に保存した行動・出題・回答の続きから再開する。旧遠征は戦闘開始時点から再開する
// - 全滅時は戦利品を失い、死亡・石化と育成・図鑑・学習の記録を維持して町に帰る
//
// 中身
//   { version, savedAt, game, run }
//   game … 進み具合（お金・日数・パーティ・持ち物など）
//   run  … ダンジョンの中にいるときだけある。{ dungeonId, stoneId, floor, battlesDone, snapshot, battle, ... }
//          snapshot は出発前の進み具合の復元元
//          battle は保存時点で進行中、または終了が確定した戦闘の状態
//
// 全滅をなかったことにさせないための約束（戦闘を作るときに守る）
// - 戦闘開始時に敵の編成と進行をまとめて保存する。公開地図では戦闘中のチェックポイントも保存する
// - 終了が確定したら保存する。学習記録は別系統で回答ごとに保存する
// - 全員倒れたら、画面に出す前に wipe() を呼ぶ（その場で保存される）
import { safeStorage, writeStorage, reportStorageError } from './storage.js?v=learning-variety-1';
import { SAVE_KEY, SAVE_VERSION } from './save-format.js?v=save-v5-1';
import { assertMagicStoneSave, assertOrdinaryMagicStoneMutation, expeditionMagicStoneSnapshot,
  hasMagicStoneInstances, MAGIC_STONE_TOWN_TX, assertMagicStoneDeparture } from './magic-stone-state.js';

export { SAVE_VERSION };
// 旧セーブ確認画面で作られた仮戦闘は実遠征ではない。取り消し以外の操作は提供しない。
export const isRetiredTrialRun = run => run?.dungeonId === 'trial_dungeon' && !run.worldVersion && !run.challenge;

const clone = (x) => (x == null ? x : structuredClone(x));
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

// 現行v5でゲームを作り直すときだけ日誌と詠唱履歴を保護する。
// 単語学習と設定は別の保存先にあり、このモジュールでは触れない。
function learningCarry(game) {
  const carry = {};
  for (const key of ['chants', 'studyJournal']) {
    if (game?.[key] == null) continue;
    if (!isRecord(game[key])) throw new Error('学習記録の形式を確認できません。元の保存を保持しています。');
    carry[key] = clone(game[key]);
  }
  return carry;
}

// 記録にない項目は旧版でも補えるが、存在する配列や写しの型が違う場合は
// 空に作り替えない。町・遠征ともに破損を知らせ、読込前の原本を保持する。
function hasGameShape(game) {
  return isRecord(game)
    && (game.party == null || (Array.isArray(game.party) && game.party.every(isRecord)))
    && (game.storage == null || (isRecord(game.storage)
      && (game.storage.gear == null || Array.isArray(game.storage.gear))));
}

const SNAPSHOT_GEAR_ENCODING='uid-v1';

// Store the full original item only when the same exact instance is no
// longer present in live storage. Order and UID are retained. The runtime
// snapshot is never mutated and is fully reconstructed on read.
function storageGearByUid(items){
  if(!Array.isArray(items))return null;
  const index=new Map();
  for(const item of items){
    const uid=item?.uid;
    if(!Number.isSafeInteger(uid)||uid<1||index.has(uid))return null;
    index.set(uid,item);
  }
  return index;
}

function serializeSave(data){
  const run=data.run, storage=run?.snapshot?.storage, original=storage?.gear;
  if(!Array.isArray(original)||!original.length)return JSON.stringify(data);
  const current=storageGearByUid(data.game?.storage?.gear);
  if(!current)return JSON.stringify(data);
  let referenced=0;
  const compact=original.map((item)=>{
    const itemNow=current.get(item?.uid);
    if(itemNow&&(item===itemNow||JSON.stringify(item)===JSON.stringify(itemNow))){
      referenced++;
      return item.uid;
    }
    return item;
  });
  if(!referenced)return JSON.stringify(data);
  return JSON.stringify({...data,run:{...run,snapshotGearEncoding:SNAPSHOT_GEAR_ENCODING,
    snapshot:{...run.snapshot,storage:{...storage,gear:compact}}}});
}

function restorePackedSnapshot(data){
  const run=data.run;
  if(!run?.snapshotGearEncoding)return;
  const gear=run.snapshot?.storage?.gear, current=storageGearByUid(data.game?.storage?.gear);
  if(data.version!==SAVE_VERSION||run.snapshotGearEncoding!==SNAPSHOT_GEAR_ENCODING||!Array.isArray(gear)||!current)
    throw new Error('遠征の装備復元形式が不正です。');
  run.snapshot.storage.gear=clone(gear.map((item)=>{
    if(typeof item!=='number'){
      if(!item||typeof item!=='object'||Array.isArray(item))throw new Error('遠征の装備復元形式が不正です。');
      return item;
    }
    if(!current.has(item))throw new Error('遠征の装備復元に必要なUIDが見つかりません。');
    return current.get(item);
  }));
  delete run.snapshotGearEncoding;
}

/** セーブの読み書きだけをする（1つの場所に上書き） */
export class SaveStore {
  constructor(storage) {
    this.storage = safeStorage(storage);
    this.lastRaw = null;
    this.lastVersion = 0;
    this.carry = {};
  }

  read() {
    let raw;
    try { raw=this.storage?.getItem(SAVE_KEY)??null; }
    catch(e) { reportStorageError('save-read',e); return {status:'broken',error:e.message}; }
    this.lastRaw=raw;
    this.lastVersion=0;
    this.carry={};
    // v5以外のキーは存在確認も含めて一切アクセスしない。
    if(raw===null) return {status:'none'};
    try {
      const data=JSON.parse(raw);
      if(!isRecord(data)||!Number.isSafeInteger(data.version)) throw new Error('セーブの形がおかしい');
      if(data.version>SAVE_VERSION) {
        this.lastVersion=data.version;
        return {status:'newer',data};
      }
      if(data.version!==SAVE_VERSION) throw new Error('現行の保存形式ではありません。');
      // ゲーム進行のみを消した場合は同一保存先に学習情報だけ残す。
      // 新規開始まで現行の日誌・詠唱履歴を保護する。
      if(data.game===null&&data.run===null&&isRecord(data.learningCarry)) {
        this.carry=learningCarry(data.learningCarry);
        this.lastVersion=SAVE_VERSION;
        return {status:'none'};
      }
      if(!hasGameShape(data.game)||(data.run!=null&&(!isRecord(data.run)||
        (data.run.snapshot!=null&&!hasGameShape(data.run.snapshot)))))
        throw new Error('セーブの進み具合または遠征の形式が不正です。');
      restorePackedSnapshot(data);
      assertMagicStoneSave(data);
      this.lastVersion=SAVE_VERSION;
      return {status:'ok',data};
    } catch(e) {
      writeStorage(this.storage, SAVE_KEY+'.broken',raw,'save-broken');
      return {status:'broken',error:e.message};
    }
  }

  // 現行形式の書込みに旧世代の判定や移行控えは不要。
  write(data) {
    if(data.version!==SAVE_VERSION||!this.isCurrent()||this.lastVersion>SAVE_VERSION) return false;
    try { this.validateProgress?.(data.game, data.run); }
    catch (error) { reportStorageError('progress-save', error); return false; }
    try { assertMagicStoneSave(data); }
    catch(error) { reportStorageError('magic-stone-save',error); return false; }
    const raw=serializeSave(data);
    if(!writeStorage(this.storage,SAVE_KEY,raw,'save')) return false;
    this.lastRaw=raw;
    this.lastVersion=SAVE_VERSION;
    this.carry={};
    return true;
  }

  isCurrent() {
    try { return !!this.storage&&(this.storage.getItem(SAVE_KEY)??null)===this.lastRaw; }
    catch { return false; }
  }

  clear(carry) {
    if(!this.isCurrent()||this.lastVersion>SAVE_VERSION) return false;
    const raw=JSON.stringify({version:SAVE_VERSION,game:null,run:null,learningCarry:carry});
    if(!writeStorage(this.storage,SAVE_KEY,raw,'save-clear')) return false;
    this.lastRaw=raw;
    this.lastVersion=SAVE_VERSION;
    this.carry=clone(carry);
    return true;
  }

  byteSize() {
    try { return this.storage?.getItem(SAVE_KEY)?.length??0; } catch { return 0; }
  }
}

/**
 * 遊んでいる間の進み具合を持ち、変わるたびに保存する。
 * 画面からはこのクラスを通して進み具合を変える。
 */
export class BattleSettlementSaveError extends Error {
  constructor() {
    super('戦闘結果を保存できませんでした。報酬と遠征の進行はまだ確定していません。');
  }
}

export class GameSession {
  /**
   * @param storage localStorage（テストでは代わりのもの）
   * @param now いまの時刻を返す関数
   */
  constructor({ storage, now = Date.now } = {}) {
    this.store = new SaveStore(storage);
    this.now = now;
    this.state = null;
    this.loadStatus = 'none';
    this.loadError = null;
    this.readOnly = false; // 新しい版のセーブを読んだときは上書きしない
    this.load();
  }

  load() {
    this.store.validateProgress = null;
    this.magicStoneWeaponKind = null;
    const r = this.store.read();
    this.loadStatus = r.status;
    this.loadError = r.error ?? null;
    this.readOnly = r.status === 'newer';
    this.state = r.status === 'ok' || r.status === 'newer' ? r.data : null;
    return r.status;
  }

  get hasSave() { return !!this.state; }
  get game() { return this.state?.game ?? null; }
  get run() { return this.state?.run ?? null; }
  get inDungeon() { return !!this.state?.run; }
  get inBattle() { return !!this.state?.run?.battle; }

  /** いまの状態を保存する（いつも上書き） */
  save() {
    // 旧遠征では pagehide や初期化時も開始時の保存を維持する。
    if (this.inBattle && !this.run.battle.result && this.run.worldVersion !== 2 && this.run.jobArenaVersion !== 1) return false;
    return this.#persist();
  }

  #persist() {
    if (!this.state || this.readOnly || this.loadStatus === 'unsupported') return false;
    this.state.savedAt = this.now();
    return this.store.write(this.state);
  }

  // 旧仕様で再開できないと判定された進行は自動保存しない。明示削除は許可する。
  blockProgressSave(error) {
    this.loadError = error.message;
    this.loadStatus = 'unsupported';
  }

  /** はじめから（いまのセーブは上書きされる。学習記録は消えない） */
  startNew(game) {
    if (this.readOnly || !this.store.isCurrent()) return false;
    const previous=this.state;
    let carry;
    try {
      // 破損した正本から学習を確実に保護できない場合は上書きしない。
      if(this.loadStatus==='broken') throw new Error('学習記録を確認できないため、元のセーブを上書きしません。');
      carry=previous?.game ? learningCarry(previous.game) : this.store.carry;
    } catch(error) {
      this.loadError=error.message;
      reportStorageError('learning-carry',error);
      return false;
    }
    this.state={version:SAVE_VERSION,savedAt:this.now(),game:{...clone(game),...clone(carry)},run:null,lastWipe:null};
    if(!this.save()) {
      this.state=previous;
      this.loadError='新しいセーブを保存できませんでした。元のデータと学習記録は保持しています。';
      return false;
    }
    this.loadStatus='ok';
    this.loadError=null;
    return true;
  }

  /** 町にいるときに進み具合を変える：update((game) => { game.gold += 10 }) */
  update(fn) {
    this.#need();
    if (this.inDungeon) return this.updateRun((_, game) => fn(game));
    if (hasMagicStoneInstances(this.game)) return this.transactTown(fn);
    fn(this.state.game);
    this.save();
  }

  /** 町の取引だけを仮コピーで処理し、保存できた場合にだけ画面の状態を確定。 */
  transactTown(fn, capability, validationContext) {
    this.#need();
    if (this.inDungeon) throw new Error('遠征中は町で取引できません。');
    if (this.readOnly) throw new Error('このセーブは読み取り専用です。');
    const check = () => {
      if (!this.store.isCurrent()) throw new Error('セーブを確認できません。別の画面で更新していたら、再読み込みしてから操作してください。');
    };
    check();
    const pending = { ...this.state, game: clone(this.game) };
    const result = fn(pending.game);
    if (capability !== MAGIC_STONE_TOWN_TX) assertOrdinaryMagicStoneMutation(this.game,pending.game,validationContext);
    pending.savedAt = this.now();
    check();
    if (!this.store.write(pending)) {
      throw new Error('保存できなかったため操作を取り消しました。保存を確認してから、もう一度お試しください。');
    }
    this.state = pending;
    return result;
  }

  // 工房・装着・転職の取引処理は町から必要になったときに読み込む。
  async quoteMagicStoneCraft(data, command) {
    const { quoteTownMagicStoneCraft } = await import('./magic-stone-town.js?v=magic-stone-economy-2');
    return quoteTownMagicStoneCraft(this, data, command);
  }

  async previewMagicStoneChange(data, command) {
    const { previewTownMagicStoneChange } = await import('./magic-stone-town.js?v=magic-stone-economy-2');
    return previewTownMagicStoneChange(this, data, command);
  }

  async executeMagicStoneCommand(data, command) {
    const { executeTownMagicStoneCommand } = await import('./magic-stone-town.js?v=magic-stone-economy-2');
    return executeTownMagicStoneCommand(this, data, command);
  }

  /** ダンジョンに入る。入る直前の game を写しておく */
  enterDungeon({ dungeonId, stoneId, ...rest } = {}, initialize) {
    this.#need();
    if (this.state.run) throw new Error('すでにダンジョンの中にいる');
    if (!this.store.isCurrent()) throw new Error('別の画面で更新されました。再読み込みしてから出発してください。');
    // Capacity migrations preserve equipped items; require explicit town repair before a new run.
    if(Object.hasOwn(this.game,'magicStoneV1'))assertMagicStoneDeparture(this.game,this.magicStoneWeaponKind);
    const savedAt = this.state.savedAt;
    this.state.run = {
      dungeonId,
      ...(this.game.introEquipmentTrial==null?{}:{introEquipmentTrial:this.game.introEquipmentTrial,
        ...(this.game.cloakAccessoryTrial==null?{}:{cloakAccessoryTrial:this.game.cloakAccessoryTrial}),
        ...(this.game.introEquipmentTrialMaxStar==null?{}:{introEquipmentTrialMaxStar:this.game.introEquipmentTrialMaxStar})}),
      goldVersion: this.game.goldVersion,
      ...(this.game.equipmentWeightGeneration == null ? {} : { equipmentWeightGeneration: this.game.equipmentWeightGeneration }),
      ...(this.game.equipmentRulesGeneration == null ? {} : { equipmentRulesGeneration: this.game.equipmentRulesGeneration }),
      ...(this.game.affixRulesGeneration == null ? {} : { affixRulesGeneration: this.game.affixRulesGeneration }),
      ...(this.game.armorRulesGeneration == null ? {} : { armorRulesGeneration: this.game.armorRulesGeneration }),
      ...(this.game.individualWeaponRules === true ? { individualWeaponRules: true } : {}),
      ...(this.game.combatRulesGeneration == null ? {} : { combatRulesGeneration: this.game.combatRulesGeneration }),
      ...(this.game.healingRulesGeneration ? { healingRulesGeneration: this.game.healingRulesGeneration } : {}),
      stoneId,
      ...rest,
      floor: 1,
      battlesDone: 0,
      enteredAt: this.now(),
      snapshot: clone(this.state.game),
      ...(Object.hasOwn(this.game,'magicStoneV1') ? {expeditionStoneSnapshot:expeditionMagicStoneSnapshot(this.game)} : {}),
      acquiredItems: {},
      battle: null,
    };
    try { initialize?.(this.state.run, this.state.game); }
    catch(error) {
      this.state.game=this.state.run.snapshot;
      this.state.run=null;
      this.state.savedAt=savedAt;
      throw error;
    }
    if (!this.save()) {
      // The initial expedition checkpoint includes a full town snapshot. If
      // it will not fit, do not charge supplies or leave an unsaved expedition.
      this.state.game = this.state.run.snapshot;
      this.state.run = null;
      this.state.savedAt = savedAt;
      throw new Error('遠征の開始地点を保存できないため、出発を取り消しました。');
    }
  }

  /** ダンジョンの中の状態を変える（階を進めるなど）：updateRun((run, game) => { run.floor += 1 }) */
  updateRun(fn) {
    this.#needRun();
    const current = this.state;
    // Historical comparison runs intentionally retain their battle-start checkpoint.
    // All live (world v2 / arena) updates, and all between-battle operations, commit together.
    if (!hasMagicStoneInstances(current.game) && current.run.battle && !current.run.battle.result && current.run.worldVersion !== 2 && current.run.jobArenaVersion !== 1) {
      const result = fn(current.run, current.game);
      this.save();
      return result;
    }
    const check = () => {
      if (!this.store.isCurrent()) throw new Error('別の画面で更新されました。再読み込みしてから操作してください。');
    };
    check();
    const pending = { ...current, game: clone(current.game), run: clone(current.run) };
    const result = fn(pending.run, pending.game);
    pending.savedAt = this.now();
    check();
    if (!this.store.write(pending)) {
      throw new Error('保存できなかったため遠征中の操作を取り消しました。保存を確認してから、もう一度お試しください。');
    }
    this.state = pending;
    return result;
  }

  /** 戦闘開始・終了を保存。新地図の戦闘は途中の状態も保存できる。 */
  setBattle(battle) {
    this.#needRun();
    const starting = !this.inBattle;
    this.state.run.battle = clone(battle);
    if (starting) this.#persist();
    else this.save();
  }

  /**
   * 戦闘が1つ終わった（勝った・逃げた）。報酬などは fn の中で game に入れる
   * endBattle((game, run) => { game.gold += 10 })
   */
  endBattle(fn) {
    this.#needRun();
    const current = this.state;
    const transactional = (current.run.worldVersion === 2 && !current.run.challenge) || current.run.jobArenaVersion === 1;
    const next = transactional ? {
      ...current, game: clone(current.game), run: clone(current.run), savedAt: this.now(),
    } : current;
    fn?.(next.game, next.run);
    if (next.run.battle?.horizonMpBudget)
      next.run.horizonMpBudget = clone(next.run.battle.horizonMpBudget);
    next.run.battle = null;
    next.run.battlesDone += 1;
    if (!transactional) {
      this.save();
      return;
    }
    if (!this.store.write(next)) throw new BattleSettlementSaveError();
    this.state = next;
  }

  /** 町に帰る（帰還ポイント・帰還の道具・クリア） */
  leaveDungeon(fn) {
    this.#needRun();
    if (this.state.run.battle) throw new Error('戦闘の途中では帰れない');
    if (!this.store.isCurrent()) throw new Error('別の画面で更新されました。再読み込みしてから帰還してください。');
    const settled = { ...this.state, game: clone(this.game), run: null, savedAt: this.now() };
    fn?.(settled.game, { ...this.run, backpack: clone(this.run.backpack) });
    restoreCarryStock(settled.game,this.run);
    assertOrdinaryMagicStoneMutation(this.game,settled.game);
    if (!this.store.write(settled)) throw new Error('保存できなかったため帰還を取り消しました。遠征の戦利品はまだ精算していません。');
    this.state = settled;
  }

  /** 全滅時の状態と成果を反映してから、町での状態を保存する。 */
  wipe(fn, game = this.game) {
    this.#needRun();
    const { run } = this.state;
    const town = clone(run.snapshot);
    for (const key of ['chants', 'studyJournal', 'jp', 'catalog', 'worldJourney']) {
      if (game[key] != null) town[key] = clone(game[key]);
    }
    // 同じ道具は持ち込んだ分から消費したものとして精算する。
    // 旧セーブでは取得数の記録がないため、確認できる残数を上限にする。
    for (const [id, before] of Object.entries(town.items ?? {})) {
      const remaining = carryStockAfterWipe(run,game,id,before);
      if (remaining > 0) town.items[id] = Math.min(before, remaining);
      else delete town.items[id];
    }
    town.party?.forEach((member, index) => {
      const current = game.party[index];
      for (const key of ['lv', 'xp', 'ap']) {
        if (Object.hasOwn(current, key)) member[key] = clone(current[key]);
      }
      if (Number.isFinite(current.hp)) member.hp = Math.max(0, current.hp);
      if (current.persist?.includes('petrify')) {
        member.persist = [...new Set([...(member.persist ?? []), 'petrify'])];
        member.persistState ??= {};
        member.persistState.petrify = clone(current.persistState?.petrify ?? {});
      } else {
        if (member.persist) member.persist = member.persist.filter((id) => id !== 'petrify');
        if (member.persistState) delete member.persistState.petrify;
      }
    });
    fn?.(town);
    this.#settleDefeat(town, { at: this.now(), dungeonId: run.dungeonId, floor: run.floor, battlesDone: run.battlesDone });
  }

  /** 挑戦の中止・試験終了・時間切れでは開始前の状態へ戻す。 */
  rollbackRun(fn, game = this.game) {
    this.#needRun();
    const { run } = this.state;
    const town = clone(run.snapshot);
    Object.assign(town,learningCarry(game));
    if (game.catalog) {
      // 遭遇・討伐の記録は残す。装備の入手履歴は出発前のままにする。
      town.catalog = {
        ...town.catalog,
        monsters: clone(game.catalog.monsters ?? []), affinities: clone(game.catalog.affinities ?? {}),
        defeats: clone(game.catalog.defeats ?? {}), sightings: clone(game.catalog.sightings ?? {}),
      };
      for (const key of ['encounterSites', 'rareEncounters', 'rareEscapes', 'observedActions', 'observedPassives', 'recipeProgress']) {
        if (game.catalog[key] != null) town.catalog[key] = clone(game.catalog[key]);
      }
    }
    fn?.(town);
    this.#settleDefeat(town, this.state.lastWipe);
  }

  #settleDefeat(game, lastWipe) {
    assertOrdinaryMagicStoneMutation(this.game,game);
    if(this.run.worldVersion !== 2 && this.run.jobArenaVersion !== 1 && !isRetiredTrialRun(this.run)) {
      Object.assign(this.state, {game, run:null, lastWipe});
      this.save();
      return;
    }
    const pending={...this.state,game,run:null,lastWipe,savedAt:this.now()};
    if(!this.store.write(pending))throw new Error('敗北後の状態を保存できなかったため、遠征を終了していません。');
    this.state=pending;
  }

  /** セーブを消す（学習記録は消さない） */
  deleteSave() {
    if(this.readOnly||!this.state||!this.store.isCurrent()) return false;
    let carry;
    try { carry=learningCarry(this.game); } catch(error) { reportStorageError('learning-carry',error); return false; }
    if(!this.store.clear(carry)) return false;
    this.state=null;
    this.loadStatus='none';
    this.loadError=null;
    return true;
  }

  /** 閉じるとき・裏に回ったときにも保存する */
  installAutoSave(target = globalThis) {
    const handler = () => {
      // 公開版はマスター取得中の離脱で未検査の正本を書き戻さない。
      if (this.game?.fixedEquipmentSchema && !this.store.validateProgress) return;
      this.save();
    };
    const onVisibility = () => { if (target.document?.visibilityState === 'hidden') handler(); };
    target.addEventListener?.('pagehide', handler);
    target.document?.addEventListener?.('visibilitychange', onVisibility);
    return () => {
      target.removeEventListener?.('pagehide', handler);
      target.document?.removeEventListener?.('visibilitychange', onVisibility);
    };
  }

  #need() {
    if (!this.state) throw new Error('セーブがない（はじめから始める）');
    if (this.readOnly || this.loadStatus === 'unsupported') throw new Error('このセーブは再開できないため変更できません。');
  }

  #needRun() {
    this.#need();
    if (!this.state.run) throw new Error('ダンジョンの中ではない');
  }
}



