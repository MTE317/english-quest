// 現行技能への盾条件・盾強化と新技能。旧ビルダーの末尾でも適用する。
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseCsv } from '../game/js/csv.js';
export function buildShieldSkills() {
  const file = new URL('../data/legacy/skills.csv', import.meta.url);
  const {header,rows} = parseCsv(readFileSync(file,'utf8'));
  const all=['small_shield','shield','great_shield'];
  const bonus=(path,types=all)=>({[path]:Object.fromEntries(types.map(t=>[t,.05]))});
  for (const row of rows) {
    if (!['knight_A01','knight_A03','paladin_A07','spellblade_A06','hero_A02','overlord_A04'].includes(row.id)) continue;
    const e=JSON.parse(row.effect_json);
    for (const [lv,effect] of [e,...(e.levels??[]).map(l=>l.effect)].entries()) {
      effect.description=effect.description.split('【盾対応】')[0];
      let note='';
      if(row.id==='knight_A01') {
        effect.shield_bonus={'rules.cover.cut':{shield:.05,great_shield:.10}};
        note='護衛の追加軽減：盾なし・小盾20%、盾25%、大盾30%。';
      }
      if(row.id==='knight_A03') {
        effect.offhand_types=all;effect.weapons=[];effect.base='def';effect.tags=['active','physical'];
        effect.hits=[1];
        effect.reference='盾の基礎DEF・適性込みの使用者DEFのみ。武器威力・STR・DEX・MAGを加算しない。';
        effect.description=`盾必須。敵1体にDEF参照${effect.m}倍の打撃を1回。命中後、基礎${Math.round(effect.st[1]*100)}%でスタン。状態耐性・免疫・ボス補正に従う。`;
      }
      if(row.id==='paladin_A07') {effect.shield_bonus=bonus('buff.cut');note='盾なし15%、盾系装備時20%軽減。';}
      if(row.id==='spellblade_A06') {effect.shield_bonus=bonus('rules.enchant_guard.rate');note='盾系装備時、各Lvの軽減率に5ポイント追加（15/20/25%）。';}
      if(['hero_A02','overlord_A04'].includes(row.id)) {effect.shield_bonus=bonus('rules.shield_cover_bonus',['shield','great_shield']);note='盾・大盾装備時、護衛の軽減率に5ポイント追加（15/20/25%）。';}
      if(note)effect.description+='【盾対応】'+note;
      effect.source_description=effect.description;
      effect.short_description=({knight_A03:'盾のDEFで敵1体を打撃し、スタンを狙う。',spellblade_A06:'しばらく、武器に付与中の属性から受けるダメージを減らす。'})[row.id] ?? effect.short_description ?? effect.description;
    }
    row.effect_json=JSON.stringify(e);
  }
  const entries=[
    {id:'thief_P07',name:'軽盾の心得',kind:'passive',ap:15,cost:2,mp:0,types:['small_shield'],values:[.05,.07,.10],effect:v=>({mod:{eva:v},rules:{}}),desc:v=>`小盾装備中、回避率＋${Math.round(v*100)}ポイント。共通回避上限60%。`},
    {id:'warrior_A10',name:'攻守一体',kind:'attack',ap:15,cost:2,mp:5,types:['shield'],values:[1.10,1.25,1.40,1.55,1.70],effect:v=>({base:'weapon',m:v,tags:['active','weapon'],rules:{next_direct_cut:.15}}),desc:v=>`盾装備中、敵1体に${v.toFixed(2)}倍の武器攻撃。命中にかかわらず次に受ける直接攻撃1行動を15%軽減。次の自身の行動開始まで。`},
    {id:'gladiator_A10',name:'盾返し',kind:'self_buff',ap:18,cost:2,mp:6,types:['small_shield','shield'],values:[.65,.80,.95],effect:v=>({rules:{counter:{m:v,cut:.4,turns:1,limit:1,once:true,expire:'start'}}}),desc:v=>`小盾・盾装備中、次の自身の行動開始まで最初の直接物理攻撃1行動を40%軽減。生存・行動可能なら攻撃元へ${v.toFixed(2)}倍の武器反撃。共通反撃枠1巡1回、準備は1枠。魔法・継続被害・HP消費は対象外。`},
    {id:'knight_P06',name:'大盾の心得',kind:'passive',ap:18,cost:2,mp:0,types:['great_shield'],values:[.08,.10,.12],effect:v=>({rules:{condition_cut:[{scope:'physical',rate:v}]}}),desc:v=>`大盾装備中、自身への直接物理被害を${Math.round(v*100)}%軽減。魔法・継続被害・HP消費は対象外。共通軽減上限70%。`},
    {id:'knight_A10',name:'城塞の構え',kind:'party_buff',ap:25,cost:3,mp:8,types:['great_shield'],values:[.15,.20,.25],effect:v=>({turns:1,buff:{pcut:v},rules:{}}),desc:v=>`大盾装備中、生存味方全員への直接物理被害を${Math.round(v*100)}%軽減。各対象の次の1行動終了まで。同名は重複しない。魔法・継続被害・HP消費は対象外。共通軽減上限70%。`},
    {id:'paladin_P06',name:'聖盾の心得',kind:'passive',ap:18,cost:2,mp:0,types:all,values:[.08,.10,.12],effect:v=>({rules:{condition_cut:[{scope:'magic',rate:v}]}}),desc:v=>`盾系装備中、自身への直接魔法被害を${Math.round(v*100)}%軽減。物理・継続被害・HP消費は対象外。盾の属性耐性とは別枠、共通軽減上限70%。`},
  ];
  for(const x of entries) {
    const effects=x.values.map(v=>({master:true,shield_skill:true,optional_mastery:true,description:x.desc(v),source_description:x.desc(v),short_description:x.desc(v),prerequisites:[],weapons:[],offhand_types:x.types,tags:[x.kind==='passive'?'passive':'active',...(x.kind==='passive'?[]:['physical'])],target:x.kind==='attack'?'敵単体':x.kind==='party_buff'?'生存味方全員':'自分',growth_mode:`lv${x.values.length}`,...x.effect(v)}));
    const row={id:x.id,job:x.id.replace(/_[AP]\d+$/,''),path:x.kind==='passive'?'パッシブ':'アクティブ',stage:Number(x.id.match(/\d+$/)[0]),name:x.name,kind:x.kind,ap_to_learn:x.ap,cost:x.cost,mp:x.mp,is_final:0,element:'',effect_json:JSON.stringify({...effects[0],levels:effects.slice(1).map((effect,i)=>({ap:[12,20,30,45][i],mp:x.mp,effect}))})};
    const index=rows.findIndex(r=>r.id===x.id);if(index<0)rows.push(row);else rows[index]=row;
  }
  const cell=v=>/[",\r\n]/.test(String(v??''))?'"'+String(v).replaceAll('"','""')+'"':String(v??'');
  writeFileSync(file,'\uFEFF'+[header.join(','),...rows.map(r=>header.map(k=>cell(r[k])).join(','))].join('\n')+'\n');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)buildShieldSkills();
