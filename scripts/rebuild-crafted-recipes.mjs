// 添付された90件の案を正本として取り込み、直接素材・属性・派生の規則を全段階に適用する。
import fs from 'node:fs';
import { parseCsv } from '../game/js/csv.js';
const root=new URL('../',import.meta.url);
const read=p=>parseCsv(fs.readFileSync(new URL(p,root),'utf8')).rows;
const old=read('data/recipes.csv'),draft=read('docs/recipes-star1-3-draft.csv');
const materials=new Map(read('data/materials.csv').map(r=>[r.id,r]));
const monsters=new Map(read('data/monsters.csv').map(r=>[r.id,r]));
const config=JSON.parse(fs.readFileSync(new URL('data/essences.json',root),'utf8'));
const headers=['id','name','weapon_type','workshop_rank','derive_from','materials','gold','added_element','slot','armor_weight','base_equipment_id','fixed_effects','description'];
const rows=[...draft,...old.filter(r=>Number(r.workshop_rank)>3)];
for(const row of rows){
 row.derive_from='';
 const keys=[],essences=[];
 for(const token of row.materials.split('|')){
  const [id,count]=token.split(':'),m=materials.get(id);
  if(id.startsWith('essence_'))essences.push([id,Number(count)]);
  else if(m?.kind==='common'){
   const target=config.conversions[id];if(!target)throw new Error(`変換先なし: ${id}`);
   essences.push([target,Math.ceil(Number(count)/config.conversionCount)]);
  } else if(['rare','season_rare','boss'].includes(m?.kind))keys.push([id,Number(count)]);
  else throw new Error(`使用不可: ${row.id} ${id}`);
 }
 // 通常素材しか鍵がなかった水鏡の剣にも、同じ敵のレア素材を残す。
 if(row.id==='mirror_sword'&&!keys.length)keys.push([monsters.get('sea_serpent').material_rare,1]);
 // 季節限定レアは1個で作れる。案にある強い効果値はそのまま採用する。
 for(const key of keys)if(materials.get(key[0]).kind==='season_rare')key[1]=1;
 // 属性付与と扇の標準風属性には同属性が必須。耐性効果だけの装備は無属性のまま。
 const element=row.added_element || (row.weapon_type==='fan'?'wind':'');
 if(element){
  const required=`essence_${element}_${Math.ceil(Number(row.workshop_rank)/3)}`;
  essences.splice(0,essences.length,[required,1]);
 }
 const merged=new Map();for(const [id,n] of [...keys,...essences])merged.set(id,Math.max(merged.get(id)??0,n));
 row.materials=[...merged].map(([id,n])=>`${id}:${n}`).join('|');
 // 廃止済みの包括特効は、この鎚が付与するスタンへの特効に具体化する。
 if(row.id==='cr3_hammer')row.fixed_effects=row.fixed_effects.replace('VS_DEBUFFED:9','VS_STATUS:stun:25');
 if(row.id==='cr3_sword_summer')row.description='夏のサラマンダーの火袋を埋めた、燃える剣';
}
function cell(x){x=String(x??'');return /[,"\n]/.test(x)?'"'+x.replaceAll('"','""')+'"':x;}
fs.writeFileSync(new URL('data/recipes.csv',root),'\uFEFF'+[headers,...rows.map(r=>headers.map(h=>r[h]??''))].map(r=>r.map(cell).join(',')).join('\n')+'\n');
console.log(`専用製作 ${rows.length}件（★1〜3: ${draft.length}件）`);
