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
// - 戦闘開始時に setBattle() で保存する。公開地図では戦闘中のチェックポイントも保存する
// - 終了が確定したら保存する。学習記録は別系統で回答ごとに保存する
// - 全員倒れたら、画面に出す前に wipe() を呼ぶ（その場で保存される）
import { SAVE_KEY, SAVE_V4_KEY, safeStorage, writeStorage, reportStorageError } from './storage.js?v=adventure-learning-1';

export const SAVE_VERSION = 4;
export const LEGACY_SAVE_VERSION = 3;
// v4 is the compatibility barrier for the integrated individual gear + affix schema.
// Partial previews (hands or combat alone) still use the legacy envelope.
const requiresV4 = (game) => (game?.affixRulesGeneration ?? 0) >= 2 || game?.armorRulesGeneration === 1 || game?.equipmentWeightGeneration === 1;
const CHANT_BACKUP_KEY = 'englishQuest.chantBackup.v2';
export const WEIGHT_MIGRATION_BACKUP_KEY = `${SAVE_KEY}.beforeEquipmentWeight`;
const COMBAT_MIGRATION_BACKUP_KEY = `${SAVE_KEY}.beforeCombatGeneration`;
const EQUIPMENT_MIGRATION_BACKUP_KEY = `${SAVE_KEY}.beforeEquipmentGeneration`;
const V4_MIGRATION_BACKUP_KEY = `${SAVE_KEY}.beforeV4`;
// Older already-loaded scripts only know SAVE_KEY. That slot can no
// longer be authoritative once v4 has been written successfully.
const LEGACY_READ_ONLY_MARKER=JSON.stringify({version:SAVE_VERSION,savedAt:0,game:{},run:null,retiredSaveSlot:true});

const clone = (x) => (x == null ? x : structuredClone(x));
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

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

function serializeSave(data,version){
  const run=data.run, storage=run?.snapshot?.storage, original=storage?.gear;
  if(version!==SAVE_VERSION||!Array.isArray(original)||!original.length)return JSON.stringify({...data,version});
  const current=storageGearByUid(data.game?.storage?.gear);
  if(!current)return JSON.stringify({...data,version});
  let referenced=0;
  const compact=original.map((item)=>{
    const itemNow=current.get(item?.uid);
    if(itemNow&&(item===itemNow||JSON.stringify(item)===JSON.stringify(itemNow))){
      referenced++;
      return item.uid;
    }
    return item;
  });
  if(!referenced)return JSON.stringify({...data,version});
  return JSON.stringify({...data,version,run:{...run,snapshotGearEncoding:SNAPSHOT_GEAR_ENCODING,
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
    this.lastKey = SAVE_KEY;
    this.lastVersion = 0;
    this.lastEquipmentGeneration = 0;
    this.lastCombatGeneration = 0;
    this.lastWeightGeneration = 0;
  }

  #active() {
    const migrated=this.storage?.getItem(SAVE_V4_KEY);
    return migrated!=null ? [SAVE_V4_KEY,migrated] : [SAVE_KEY,this.storage?.getItem(SAVE_KEY)??null];
  }

  #markLegacySlot() {
    try {
      if(this.storage.getItem(SAVE_KEY)!==LEGACY_READ_ONLY_MARKER)
        writeStorage(this.storage,SAVE_KEY,LEGACY_READ_ONLY_MARKER,'save-legacy-marker');
    } catch(e){reportStorageError('save-legacy-marker',e);}
  }

  /**
   * → { status: 'none' } / { status: 'ok', data } / { status: 'broken', error } / { status: 'newer', data }
   * 壊れていたら、中身を BROKEN_KEY に写して残す（上書きで失わないように）
   */
  read() {
    let key,raw;
    try { [key,raw]=this.#active(); } catch (e) { reportStorageError('save-read', e); return { status: 'none' }; }
    this.lastKey=key;
    this.lastRaw=raw;
    this.lastVersion = 0;
    this.lastEquipmentGeneration = 0;
    this.lastCombatGeneration = 0;
    this.lastWeightGeneration = 0;
    if (raw===null) return { status: 'none' };
    let data;
    try {
      data = JSON.parse(raw);
      if (!isRecord(data) || !Number.isSafeInteger(data.version) || data.version < 1 || !data.game) {
        throw new Error('セーブの形がおかしい');
      }
      if(key===SAVE_V4_KEY && data.version<SAVE_VERSION) throw new Error('新しい保存先のセーブ形式が不正です。');
      if (data.version <= SAVE_VERSION) {
        if (!hasGameShape(data.game) || (data.run != null && (!isRecord(data.run)
          || (data.run.snapshot != null && !hasGameShape(data.run.snapshot))))) {
          throw new Error('セーブの進み具合または遠征の形式が不正です。');
        }
        restorePackedSnapshot(data);
      }
      if(data.retiredSaveSlot){
        this.lastVersion=SAVE_VERSION+1; // Do not silently start over using a migration marker.
        return {status:'broken',error:'新しい保存先のセーブが見つかりません。移行前の控えを保持しています。'};
      }
    } catch (e) {
      writeStorage(this.storage, `${key}.broken`, raw, 'save-broken');
      return { status: 'broken', error: e.message };
    }
    this.lastVersion = data.version;
    this.lastEquipmentGeneration = data.game.equipmentRulesGeneration ?? 0;
    this.lastCombatGeneration = data.game.combatRulesGeneration ?? 0;
    this.lastWeightGeneration = data.game.equipmentWeightGeneration ?? 0;
    if (data.version > SAVE_VERSION) return { status: 'newer', data };
    // v1・v2 の外枠は v3 と同じ。内容の補完は正式なデータを読んでから行う。
    if (data.version < LEGACY_SAVE_VERSION) data.version = LEGACY_SAVE_VERSION;
    const run = data.run;
    if (run && !run.acquiredItems) {
      // 旧セーブで確定できる取得は、直近の探索結果に記録された分のみ。
      run.acquiredItems = {};
      const notices = Array.isArray(run.explorationNotices) ? run.explorationNotices : [];
      for (const notice of notices) {
        const item = notice?.item;
        if (typeof item === 'string' && item) run.acquiredItems[item] = (run.acquiredItems[item] ?? 0) + 1;
      }
    }
    return { status: 'ok', data };
  }

  /** 容量不足などで書けなくても例外で画面を止めない（失敗時は false）。 */
  write(data) {
    if (!this.isCurrent() || this.lastVersion > SAVE_VERSION || data.version > SAVE_VERSION) return false;
    const version = Math.max(LEGACY_SAVE_VERSION, this.lastVersion, data.version ?? 0,
      this.lastKey===SAVE_V4_KEY || (!data.run && requiresV4(data.game)) ? SAVE_VERSION : 0);
    const raw = serializeSave(data,version);
    const generation = data.game?.equipmentRulesGeneration ?? 0;
    const combatGeneration = data.game?.combatRulesGeneration ?? 0;
    const weightGeneration = data.game?.equipmentWeightGeneration ?? 0;
    if (!data.run && this.lastRaw && weightGeneration > this.lastWeightGeneration
      && !writeStorage(this.storage, WEIGHT_MIGRATION_BACKUP_KEY, this.lastRaw, 'equipment-weight-backup')) return false;
    if (this.lastRaw && version === SAVE_VERSION && this.lastVersion < SAVE_VERSION) {
      // One exact original covers all simultaneous generation changes. Older
      // backups are left intact; a failed live write can reuse this checkpoint.
      try {
        if (this.storage.getItem(V4_MIGRATION_BACKUP_KEY) !== this.lastRaw
          && !writeStorage(this.storage, V4_MIGRATION_BACKUP_KEY, this.lastRaw, 'save-v4-backup')) return false;
      } catch (e) { reportStorageError('save-v4-backup', e); return false; }
    } else if (this.lastRaw && version < SAVE_VERSION) {
      if (combatGeneration > this.lastCombatGeneration &&
        !writeStorage(this.storage, COMBAT_MIGRATION_BACKUP_KEY, this.lastRaw, 'combat-migration-backup')) return false;
      if (generation > this.lastEquipmentGeneration &&
        !writeStorage(this.storage, EQUIPMENT_MIGRATION_BACKUP_KEY, this.lastRaw, 'equipment-migration-backup')) return false;
    }
    const key=version===SAVE_VERSION?SAVE_V4_KEY:SAVE_KEY;
    // A stale v3 write may have consumed quota. Defer retiring it until
    // there is a committed v4, then reclaim its space before subsequent saves.
    const alreadyMigrated=this.lastKey===SAVE_V4_KEY;
    if(alreadyMigrated && this.isCurrent())this.#markLegacySlot();
    if (!this.isCurrent() || !writeStorage(this.storage, key, raw, 'save')) return false;
    // The marker is a warning for old clients, not the canonical state.
    // A marker write failure cannot undo a successful v4 commit.
    if(key===SAVE_V4_KEY && !alreadyMigrated)this.#markLegacySlot();
    data.version = version;
    this.lastKey=key;
    this.lastRaw = raw;
    this.lastVersion = version;
    this.lastEquipmentGeneration = generation;
    this.lastCombatGeneration = combatGeneration;
    this.lastWeightGeneration = weightGeneration;
    return true;
  }

  /** プレイヤーが見ている状態からセーブが変わったか。過去のセーブ形は書き換えない。 */
  isCurrent() {
    try {
      const [key,raw]=this.#active();
      return !!this.storage && key===this.lastKey && raw===this.lastRaw;
    }
    catch { return false; }
  }

  clear() {
    if (!this.isCurrent() || this.lastVersion > SAVE_VERSION) return false;
    try {
      // Retire stale legacy contents first. If removing v4 fails, it remains
      // authoritative; never expose an outdated v3 save after a partial clear.
      this.storage.removeItem(SAVE_KEY);
      if(this.lastKey===SAVE_V4_KEY)this.storage.removeItem(SAVE_V4_KEY);
    }
    catch (e) { reportStorageError('save-clear', e); return false; }
    this.lastRaw = null;
    this.lastKey=SAVE_KEY;
    this.lastVersion = this.lastEquipmentGeneration = this.lastCombatGeneration = this.lastWeightGeneration = 0;
    return true;
  }

  readChantBackup() {
    try { return JSON.parse(this.storage?.getItem(CHANT_BACKUP_KEY) ?? 'null'); }
    catch { return null; }
  }

  updateChantBackup(chants) {
    if (chants) writeStorage(this.storage, CHANT_BACKUP_KEY, JSON.stringify(chants), 'chant-backup');
    else try { this.storage?.removeItem(CHANT_BACKUP_KEY); } catch (e) { reportStorageError('chant-backup', e); }
  }

  /** 保存している文字数（容量の目安） */
  byteSize() {
    try { return this.#active()[1]?.length ?? 0; } catch { return 0; }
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
    if (!this.state || this.readOnly) return false;
    this.state.savedAt = this.now();
    return this.store.write(this.state);
  }

  /** はじめから（いまのセーブは上書きされる。学習記録は消えない） */
  startNew(game) {
    if (this.readOnly || !this.store.isCurrent()) return false;
    const previous = this.state;
    const previousChants = this.game?.chants ?? this.store.readChantBackup();
    const previousJournal = this.game?.studyJournal;
    this.state = { version: LEGACY_SAVE_VERSION, savedAt: this.now(), game: clone(game), run: null, lastWipe: null };
    if (previousChants) this.state.game.chants = clone(previousChants);
    // 現実の学習記録と使用済み報酬は「はじめから」でも維持する。
    if (previousJournal) this.state.game.studyJournal = clone(previousJournal);
    if (!this.save()) {
      // Keep a first-time legacy session playable in memory, as before.
      if (previous || requiresV4(game)) this.state = previous;
      return false;
    }
    this.store.updateChantBackup(null);
    return true;
  }

  /** 町にいるときに進み具合を変える：update((game) => { game.gold += 10 }) */
  update(fn) {
    this.#need();
    fn(this.state.game);
    this.save();
  }

  /** 町の取引だけを仮コピーで処理し、保存できた場合にだけ画面の状態を確定。 */
  transactTown(fn) {
    this.#need();
    if (this.inDungeon) throw new Error('遠征中は町で取引できません。');
    if (this.readOnly) throw new Error('このセーブは読み取り専用です。');
    const check = () => {
      if (!this.store.isCurrent()) throw new Error('セーブを確認できません。別の画面で更新していたら、再読み込みしてから操作してください。');
    };
    check();
    const pending = { ...this.state, game: clone(this.game) };
    const result = fn(pending.game);
    pending.savedAt = this.now();
    check();
    if (!this.store.write(pending)) {
      throw new Error('保存できなかったため操作を取り消しました。保存を確認してから、もう一度お試しください。');
    }
    this.state = pending;
    return result;
  }

  /** ダンジョンに入る。入る直前の game を写しておく */
  enterDungeon({ dungeonId, stoneId, ...rest } = {}, initialize) {
    this.#need();
    if (this.state.run) throw new Error('すでにダンジョンの中にいる');
    if (requiresV4(this.game) && (this.state.version < SAVE_VERSION || !this.store.isCurrent()) && !this.save()) {
      throw new Error('新しい装備データを保存できなかったため出発できません。保存容量を確認してください。');
    }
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
      acquiredItems: {},
      battle: null,
    };
    initialize?.(this.state.run, this.state.game);
    if (!this.save() && this.state.version === SAVE_VERSION) {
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
    fn(this.state.run, this.state.game);
    this.save();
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
    // Keep legacy in-memory behaviour. Current saves must not present an
    // unsaved settlement after a stale-tab conflict or a quota error.
    if (this.state.version < SAVE_VERSION) {
      fn?.(this.state.game, this.state.run);
      this.state.run = null;
      this.save();
      return;
    }
    if (!this.store.isCurrent()) throw new Error('別の画面で更新されました。再読み込みしてから帰還してください。');
    const settled = { ...this.state, game: clone(this.game), run: null, savedAt: this.now() };
    fn?.(settled.game, { ...this.run, backpack: clone(this.run.backpack) });
    if (!this.store.write(settled)) throw new Error('保存できなかったため帰還を取り消しました。遠征の戦利品はまだ精算していません。');
    this.state = settled;
  }

  /** 全滅時の状態と成果を反映してから、町での状態を保存する。 */
  wipe(fn, game = this.game) {
    this.#needRun();
    const { run } = this.state;
    const town = clone(run.snapshot);
    for (const key of ['chants', 'jp', 'catalog', 'worldJourney']) {
      if (game[key] != null) town[key] = clone(game[key]);
    }
    // 同じ道具は持ち込んだ分から消費したものとして精算する。
    // 旧セーブでは取得数の記録がないため、確認できる残数を上限にする。
    for (const [id, before] of Object.entries(town.items ?? {})) {
      const remaining = (game.items?.[id] ?? 0) - (run.acquiredItems?.[id] ?? 0);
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
    if (game.chants != null) town.chants = game.chants;
    if (game.catalog) town.catalog = {
      ...town.catalog,
      monsters: game.catalog.monsters ?? [], affinities: game.catalog.affinities ?? {},
      defeats: game.catalog.defeats ?? {}, sightings: game.catalog.sightings ?? {},
      ...(game.catalog.recipeProgress ? { recipeProgress: clone(game.catalog.recipeProgress) } : {}),
    };
    fn?.(town);
    this.#settleDefeat(town, this.state.lastWipe);
  }

  #settleDefeat(game, lastWipe) {
    if(this.run.worldVersion !== 2 && this.run.jobArenaVersion !== 1) {
      Object.assign(this.state, {game, run:null, lastWipe});
      this.save();
      return;
    }
    const pending={...this.state,game,run:null,lastWipe,savedAt:this.now()};
    if(!this.store.write(pending))throw new Error('敗北後の状態を保存できなかったため、遠征を終了していません。');
    this.state=pending;
  }

  /** セーブを消す（学習記録は消さない） */
  deleteSave({ includeLearning = false } = {}) {
    if (this.readOnly || !this.store.clear()) return false;
    if (includeLearning) this.store.updateChantBackup(null);
    else if (this.game?.chants) this.store.updateChantBackup(this.game.chants);
    this.state = null;
    this.readOnly = false;
    return true;
  }

  /** 閉じるとき・裏に回ったときにも保存する */
  installAutoSave(target = globalThis) {
    const handler = () => { this.save(); };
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
    if (this.readOnly) throw new Error('新しい版のセーブなので変えられない');
  }

  #needRun() {
    this.#need();
    if (!this.state.run) throw new Error('ダンジョンの中ではない');
  }
}



