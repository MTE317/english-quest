// Verify the actual approved sprite atlas in the current-format game's mobile UI.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8769';
(async () => {
  const {loadLiveData} = await import('../difficulty-design/live-data.mjs');
  const {createNewGame,defaultPartySpecs} = await import('../../js/game-state.js');
  const {GameSession} = await import('../../js/save.js');
  const {MemoryStorage,readJson} = await import('../../tests/helpers.js');
  const {SAVE_KEY} = await import('../../js/storage.js');
  const {recordStudy} = await import('../../js/study-journal.js');
  const {materialIconKey,MATERIAL_SPRITES} = await import('../../js/ui/item-icons.js');
  const {equipStone,imprintStone,luckStone}=await import('../../js/adventure-stones-v3.js');
  const data=await loadLiveData(),g=createNewGame(data,defaultPartySpecs(data));
  for(const k of data.materials.keys())g.storage.materials[k]=10;
  const config=readJson('study_rewards.json');
  recordStudy(g,config,{date:'2026-12-26',category:config.categories[0],minutes:60},'2026-12-26',data);
  const storage=new MemoryStorage(),session=new GameSession({storage});
  assert.equal(session.startNew(g),true);
  const pkg=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium');
  const packaged=pkg?.default??pkg;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await packaged.executablePath(),args:packaged?.args??['--no-sandbox']});
  try {
    for(const width of [320,390]){
      const context=await browser.newContext({viewport:{width,height:820},isMobile:true,hasTouch:true});
      await context.route(base+'/fixture',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}));
      const page=await context.newPage(),errors=[];
      page.setDefaultTimeout(20000);
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(base+'/fixture');
      await page.evaluate(([k,v])=>localStorage.setItem(k,v),[SAVE_KEY,storage.getItem(SAVE_KEY)]);
      const noOverflow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow at '+width);
      const loaded=async(locator,key)=>{
        await locator.waitFor();
        const sprite=await locator.evaluate(async e=>{
          const css=getComputedStyle(e),url=css.backgroundImage.slice(5,-2);
          const img=new Image();img.src=url;await img.decode();
          return {url,dimensions:[img.naturalWidth,img.naturalHeight],size:[css.width,css.height],
            render:css.imageRendering,position:css.backgroundPosition,sizeBg:css.backgroundSize};
        });
        assert.match(sprite.url,/material-icons\.png/);
        assert.deepEqual(sprite.dimensions,[320,288]);
        assert.deepEqual(sprite.size,['32px','32px']);
        assert.equal(sprite.render,'pixelated');
        assert.equal(sprite.sizeBg,'320px 288px');
        assert.equal(sprite.position,(-32*(MATERIAL_SPRITES.indexOf(key)%10))+'px '+(-32*Math.floor(MATERIAL_SPRITES.indexOf(key)/10))+'px');
      };
      await page.goto(base+'/game/index.html?facility=guild&tab=habitat');
      const area=page.getByRole('region',{name:'ダンジョン情報'});
      await area.getByRole('button',{name:'ダンジョン情報を購入する（300 G）',exact:true}).click();
      const group=area.getByRole('region',{name:'冒険素材のドロップ傾向'});
      await group.waitFor();
      for(const [label,key] of [['装備魔石','equipment-magic-stone'],['刻印石','imprint-stone']]){
        const section=group.getByRole('region',{name:label+'の内訳'});
        const rows=section.locator('.site-material-row');
        assert.ok(await rows.count()>0);
        await loaded(section.locator('h6 [data-item-icon="'+key+'"]'),key);
        for(const row of await rows.all()){
          assert.equal(await row.locator('[data-item-icon]').count(),1);
          const family=await row.getAttribute('data-material-family');
          const specific=materialIconKey(label==='装備魔石'?equipStone(family):imprintStone(family,0));
          await loaded(row.locator('[data-item-icon="'+specific+'"]'),specific);
        }
      }
      const jewel=group.locator('.site-material-extra[data-material-id]');
      const jewelKey=materialIconKey(await jewel.getAttribute('data-material-id'));
      await loaded(jewel.locator('[data-item-icon]'),jewelKey);
      await loaded(group.locator('[data-item-icon="star-luck-crystal"]'),'star-luck-crystal');
      assert.equal(await group.locator('img').count(),0);
      await noOverflow();
      await page.goto(base+'/game/party.html?tab=storage');
      const inventory=page.getByRole('group',{name:'所持品一覧'});
      await inventory.waitFor();
      const search=page.getByRole('searchbox',{name:'名前検索'});
      for(const key of [equipStone('sword'),equipStone('bow'),materialIconKey(imprintStone('warrior',0)),'adventure_jewel_off_physical','adventure_jewel_ward_fire',...Array.from({length:3},(_,i)=>luckStone(i)),'enhancement-stone']){
        const [id,def]=[...data.materials].find(([id,def])=>materialIconKey(def,id)===key);
        await search.fill(def.name);
        await loaded(inventory.locator('[data-item-icon="'+key+'"]').first(),key);
        await noOverflow();
      }
      await page.goto(base+'/game/study.html?tab=gacha');
      await page.locator('#study-gacha-luck').click();
      const draw=page.getByRole('dialog').locator('[data-item-icon^="star_luck_"]');
      await draw.waitFor();
      const drawKey=await draw.getAttribute('data-item-icon');
      assert.ok([luckStone(0),luckStone(1),luckStone(2)].includes(drawKey));
      await loaded(draw,drawKey);
      await noOverflow();
      await page.goto(base+'/game/dungeon.html');
      await page.getByRole('button',{name:/川沿いの草原/}).click();
      await page.getByRole('button',{name:'追加効果 枠1 空き枠に追加',exact:true}).click();
      await page.getByLabel('追加効果の種類').selectOption('precise');
      await page.getByLabel('対象',{exact:true}).selectOption({label:'武器・剣'});
      const dialog=page.getByRole('dialog',{name:'追加効果の選択'});
      await dialog.locator('.adventure-v4-row [data-item-icon="equipment_stone_sword"]').waitFor();
      await page.getByLabel('追加効果の種類').selectOption('element_guard');
      await page.getByLabel('対象',{exact:true}).selectOption({label:'炎'});
      await dialog.locator('.adventure-v4-row [data-item-icon="adventure_jewel_ward_fire"]').waitFor();
      await page.getByLabel('対象',{exact:true}).selectOption({label:'氷'});
      await dialog.locator('.adventure-v4-row [data-item-icon="adventure_jewel_ward_ice"]').waitFor();
      await page.getByRole('button',{name:'設定する',exact:true}).click();
      await page.locator('.adventure-v4-slots [data-item-icon="adventure_jewel_ward_ice"]').waitFor();
      await noOverflow();
      assert.deepEqual(errors,[]);
      console.log(width+'px: dungeon material icons, representative individual inventory sprites, and study reward sprite decoded; no page errors or horizontal overflow');
      await context.close();
    }
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
