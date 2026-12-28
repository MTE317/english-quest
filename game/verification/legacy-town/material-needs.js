// 歴史比較専用：旧バッグ・装備制作・調合の素材条件を解析。
// ---------------- バックパックを広げる（道具屋） ----------------
/** backpack.csv の素材の条件「★1以上の通常素材（獣・人型）:5」を読む */
export function parseMaterialNeed(data, text) {
  const kinds = { 通常: 'common', まれな: 'rare', ボス: 'boss' };
  return String(text ?? '').split('|').filter(Boolean).map((part) => {
    const exact = /^([a-z0-9_]+):(\d+)$/.exec(part);
    if (exact) {
      const count = Number(exact[2]);
      if (count < 1 || !Number.isSafeInteger(count)) throw new Error('素材数が不正です。');
      const band = /^(mana|essence)_band_(\d+)_(\d+)$/.exec(exact[1]);
      if (band) {
        const [,kind,min,max]=band, lo=Number(min),hi=Number(max);
        if(lo<1||hi<lo||hi>(kind==='mana'?12:5))throw Error('素材の等級が不正です。');
        const label=kind==='mana'?'魔素 ★'+lo+'〜'+hi:'エッセンス 等級'+lo+'〜'+hi;
        return { text:label+'（種類不問）',bandKind:kind,bandMin:lo,bandMax:hi,count };
      }
      const anyBasic = /^basic_any_([1-7])$/.exec(exact[1]);
      if (anyBasic) return { text: '★' + anyBasic[1] + 'の基本素材（種類不問）', kind: 'common',
        exactBasicStar: Number(anyBasic[1]), count };
      const anyV2 = /^essence_v2_any_([1-5])$/.exec(exact[1]);
      if (anyV2) return { text: 'エッセンス等級'+anyV2[1]+'（種類不問）', exactGradeV2: Number(anyV2[1]), count };
      const any = /^essence_any_([1-4])$/.exec(exact[1]);
      if (any) return { text: '第' + any[1] + '段階のエッセンス（種類不問）', kind: 'essence', exactStage: Number(any[1]), count };
      const material = data.materials.get(exact[1]);
      if (!material) throw new Error('素材が見つかりません：' + exact[1]);
      return { id: exact[1], count, text: material.name };
    }
    const m = /^★(\d+)以上の(通常|まれな|ボス)素材(?:（(.+?)）)?:(\d+)$/.exec(part);
    const element = /^★(\d+)以上の(.+?)属性の素材:(\d+)$/.exec(part);
    const status = /^★(\d+)以上の、「(.+?)」系の状態異常を使うモンスターの素材:(\d+)$/.exec(part);
    if (!m && !element && !status) throw new Error(`素材の条件が読めない：${part}`);
    if (element) {
      const id = [...data.elements.values()].find((entry) => entry.name === element[2])?.id;
      if (!id) throw new Error(`属性が見つからない：${part}`);
      return { text: part.split(':')[0], minRank: Number(element[1]), element: id, count: Number(element[3]) };
    }
    if (status) {
      if (![...data.statusEffects.values()].some((entry) => entry.group === status[2])) throw new Error(`状態異常の系統が見つからない：${part}`);
      return { text: part.split(':')[0], minRank: Number(status[1]), statusGroup: status[2], count: Number(status[3]) };
    }
    const typeNames = m[3] ? m[3].split('・') : null;
    const types = typeNames ? [...data.monsterTypes.values()].filter((t) => typeNames.includes(t.name)).map((t) => t.id) : null;
    return { text: part.split(':')[0], minRank: Number(m[1]), kind: kinds[m[2]], types, count: Number(m[4]) };
  });
}
export function matchesNeed(data, matId, need) {
  const mat = data.materials.get(matId);
  if (need.id) return Boolean(mat && matId === need.id);
  if (need.bandKind) {
    const grade=need.bandKind==='mana'?mat?.rank:mat?.essenceStage;
    return mat?.kind===need.bandKind&&(need.bandKind==='mana'||mat.essenceGradeVersion===2)
      &&grade>=need.bandMin&&grade<=need.bandMax;
  }
  if (need.exactBasicStar) return Boolean(mat?.monsterMaterialV2 && mat.kind === 'common' && mat.rank === need.exactBasicStar);
  if (need.exactGradeV2) return Boolean(mat?.kind === 'essence' && mat.essenceGradeVersion === 2 && mat.essenceStage === need.exactGradeV2);
  if (need.exactStage) return Boolean(mat?.kind === 'essence' && mat.essenceStage === need.exactStage);
  if (!mat || mat.kind === 'essence' || mat.kind === 'rarity_crystal' || mat.rank < need.minRank || (need.kind && mat.kind !== need.kind && !(need.kind === 'rare' && mat.kind === 'season_rare'))) return false;
  if (need.element) return mat.element?.split('|').includes(need.element) ?? false;
  if (need.statusGroup) {
    const monster = data.monsters.get(mat.sourceMonster);
    return Boolean(monster?.status?.split('|').some((id) => data.statusEffects.get(id)?.group === need.statusGroup));
  }
  if (!need.types) return true;
  return need.types.some((t) => data.monsters.get(mat.sourceMonster)?.types.includes(t));
}
