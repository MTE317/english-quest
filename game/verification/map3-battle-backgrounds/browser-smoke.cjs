const assert = require('node:assert/strict');
const {mkdirSync} = require('node:fs');
const {chromium} = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8769';
const region = Number(process.env.EQ_REGION ?? 3);
assert.ok([3,4,5].includes(region), 'EQ_REGION must be 3, 4, or 5');

async function cases() {
  const {createNewGame,defaultPartySpecs}=await import('../../js/game-state.js');
  const {maxHp,maxMp}=await import('../../js/character.js');
  const {GameSession}=await import('../../js/save.js');
  const {SAVE_KEY,SAVE_V4_KEY}=await import('../../js/storage.js');
  const {startRun}=await import('../../js/dungeon.js');
  const {createBattle,makeEnemy}=await import('../../js/battle.js');
  const {MemoryStorage}=await import('../../tests/helpers.js');
  const {loadData}=await import('../../../sim/balance.mjs');
  const {enemySpriteUrl}=await import('../../js/ui/enemy-sprite.js');
  const data=loadData({worldLayout:'map5',rules:'configured'}), values=[];
  for (const node of data.worldRoutes.nodes.filter(n=>n.region===region)) for (const count of [1,5]) {
    const storage=new MemoryStorage(),session=new GameSession({storage});
    const game=createNewGame(data,defaultPartySpecs(data));
    game.worldJourney.stones.push('map_stone_'+region);
    const worldStoneId=data.worldRoutes.stones.find(s=>s.region===(node.region??1)).id;
    if(!game.worldJourney.stones.includes(worldStoneId))game.worldJourney.stones.push(worldStoneId);
    game.worldJourney.visited.push(node.key);
    game.party.forEach(m=>{m.lv=30;m.hp=maxHp(data,m);m.mp=maxMp(data,m);});
    session.startNew(game);
    startRun(data,session,{dungeonId:node.id,worldStoneId, stoneId:'00',seed:8758,quizState:null});
    // 地点固有の通常敵とボスを使い、1体と最大5体の見え方を比べる表示専用編成。
    const normal=[...new Set(node.sections.flatMap(s=>s.pool))];
    const boss=Object.values(node.fixedBattles??{}).flatMap(b=>b.enemies).at(-1);
    const ids=count===1?[boss??normal[0]]:Array.from({length:5},(_,i)=>normal[i%normal.length]);
    const enemies=ids.map(id=>makeEnemy(data,id,{dungeonId:node.id}));
    session.setBattle(createBattle(data,session.game,{enemies,seed:4301}));
    values.push({id:node.id,count,expectedSprites:ids.filter(id=>enemySpriteUrl(node.id,id)).length,fixture:[SAVE_KEY,SAVE_V4_KEY].map(key=>[key,storage.getItem(key)]),image:node.id.replaceAll('_','-')+'.webp'});
  }
  assert.equal(values.length,18);
  return values;
}

(async()=>{
  const bundled=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
  const executablePath=process.env.CHROMIUM_PATH??await bundled.executablePath();
  const screenshots=process.env.SCREENSHOT_DIR;
  if (screenshots) mkdirSync(screenshots,{recursive:true});
  const include=new Set((process.env.EQ_SCENE_IDS ?? process.env.EQ_SCENE_ID ?? '').split(',').filter(Boolean));
  const fixtures=(await cases()).filter(c=>!include.size||include.has(c.id));
  assert.ok(fixtures.length,'No selected district');
  for (const width of process.env.EQ_VIEWPORT ? [Number(process.env.EQ_VIEWPORT)] : [320,390]) {
    const browser=await chromium.launch({executablePath,args:bundled?.args??['--no-sandbox']});
    try {
      const context=await browser.newContext({viewport:{width,height:844},hasTouch:true,isMobile:true});
      const page=await context.newPage(), errors=[];
      page.setDefaultTimeout(12000);
      page.on('pageerror',e=>errors.push(e.message));
      for (const [i,{id,count,fixture,image,expectedSprites}] of fixtures.entries()) {
        await page.addInitScript(({fixture,i})=>{
          if (Number(sessionStorage.getItem('world-bg-fixture')??-1)<i) {
            for (const [key,value] of fixture) {
              if (value==null) localStorage.removeItem(key);
              else localStorage.setItem(key,value);
            }
            sessionStorage.setItem('world-bg-fixture',i);
          }
        },{fixture,i});
        await page.goto(base+'/game/dungeon.html');
        const screen=page.locator('.battle-screen'), stage=screen.locator('.battle-stage');
        const enemies=stage.locator('.battle-enemy');
        await enemies.first().waitFor();
        assert.equal(await enemies.count(),count,id);
        const bg=await stage.evaluate(async (el,filename)=>{
          const style=getComputedStyle(el);
          const url=[...style.backgroundImage.matchAll(/url\("([^"]+)"\)/g)].map(m=>m[1]).find(url=>url.endsWith('/'+filename));
          if(!url) return null;
          const image = new Image();
          image.src=url;
          await image.decode();
          return {width:image.naturalWidth,height:image.naturalHeight,position:style.backgroundPosition};
        },image);
        assert.deepEqual([bg?.width,bg?.height],[320,180],id);
        const checkSprites=async()=>{
          const sprite=enemies.locator('img.battle-enemy-sprite');
          assert.equal(await sprite.count(),expectedSprites,id);
          assert.equal(await enemies.locator('.battle-enemy-icon').count(),count,id);
          await sprite.evaluateAll(images=>Promise.all(images.map(async img=>{
            await img.decode();
            if (img.naturalWidth<30||img.getBoundingClientRect().width<=0) throw Error('未表示の敵画像');
          })));
          const rects=await enemies.evaluateAll(tiles=>tiles.map(t=>t.getBoundingClientRect().toJSON()).sort((a,b)=>a.x-b.x));
          assert.ok(rects.every((tile,i)=>i===0||tile.x>=rects[i-1].right-1),id);
          assert.ok(Math.min(...rects.map(t=>t.bottom))>Math.max(...rects.map(t=>t.y)),id);
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),id);
        };
        await checkSprites();
        if (screenshots) await stage.screenshot({path:`${screenshots}/${width}-${id}-${count}-commands.png`});
        await page.getByRole('button',{name:'通常攻撃',exact:true}).tap();
        const target=page.getByRole('button',{name:/対象に選ぶ$/}).first();
        const answer=page.locator('.battle-answers button').first();
        await target.or(answer).first().waitFor();
        if(await target.isVisible())await target.tap();
        await answer.waitFor();
        assert.ok(await stage.evaluate((el,filename)=>getComputedStyle(el).backgroundImage.includes('/'+filename),image),id);
        await checkSprites();
        if (screenshots) await stage.screenshot({path:`${screenshots}/${width}-${id}-${count}-quiz.png`});
        assert.deepEqual(errors,[],id);
        console.log(JSON.stringify({width,id,count,image,expectedSprites,background: true,oneRow:true,noOverflow:true,commands:true,quiz:true}));
      }
    } finally {await browser.close();}
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
