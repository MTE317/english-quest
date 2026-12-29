const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8770';
(async()=>{
  const packaged=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await packaged.executablePath(),args:packaged?.args??['--no-sandbox']});
  try{
    for(const width of [320,390,520]){
      const context=await browser.newContext({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500});
      const page=await context.newPage(),errors=[],failed=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('response',r=>{if(r.url().startsWith(base+'/')&&r.status()>=400&&!r.url().endsWith('/favicon.ico'))failed.push(r.url());});
      const btn=name=>page.getByRole('button',{name,exact:true});
      const overflow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+'px horizontal overflow');
      page.setDefaultTimeout(20000);
      await page.goto(base+'/docs/design/equipment-ui-20261229/ui5/preview.html');
      const effects=page.getByRole('region',{name:'ドロップ追加効果'}),cost=page.getByRole('region',{name:'消費内容'});
      await effects.waitFor();
      await page.getByLabel('効果 1',{exact:true}).selectOption('precise');
      await page.getByLabel('効果 2',{exact:true}).selectOption('quantity');
      await page.getByLabel('効果 3',{exact:true}).selectOption('quality');
      assert.match(await cost.innerText(),/踏破後に解禁/);
      assert.ok(await btn('報酬の表示例へ').isDisabled());
      await page.getByLabel('この地点を踏破済み').check();
      assert.match(await cost.innerText(),/必要 4 ／ 所持 4/);
      assert.match(await cost.innerText(),/合計\s*260 G/);
      assert.equal(await btn('報酬の表示例へ').isDisabled(),false);
      await page.getByLabel('探索の結晶・下級').fill('1');
      await page.getByLabel('探索の結晶・下級').press('Tab');
      assert.ok(await btn('報酬の表示例へ').isDisabled());
      await page.getByLabel('探索の結晶・下級').fill('4');
      await page.getByLabel('探索の結晶・下級').press('Tab');
      await overflow();
      await btn('報酬の表示例へ').click();
      assert.match(await page.getByRole('region',{name:'報酬合計'}).innerText(),/装備 4個.*素材 5個/s);
      const gear=page.getByRole('region',{name:'獲得装備'});
      assert.equal(await gear.getByRole('button').count(),3);
      await gear.getByRole('button').filter({hasText:'×2'}).click();
      assert.match(await gear.getByLabel('装備の性能').innerText(),/\+2/);
      assert.match(await page.getByRole('region',{name:'踏破報酬'}).innerText(),/×1/);
      await overflow();
      await btn('帰還精算の表示例へ').click();
      assert.match(await page.getByRole('region',{name:'報酬合計'}).innerText(),/素材 5個/);
      assert.equal(await page.getByRole('region',{name:'踏破報酬'}).count(),0);
      assert.deepEqual(await page.evaluate(()=>Object.entries(localStorage)),[]);
      await overflow();
      // Real current renderer with current master and individual gear. No app save created.
      await page.goto(base+'/game/index.html');
      await page.getByRole('link',{name:/パーティーを作る/}).waitFor();
      await page.evaluate(async()=>{
        const {loadGameData}=await import('/game/js/gamedata.js?v=perf-step8-1');
        const {createNewGame,defaultPartySpecs}=await import('/game/js/game-state.js?v=perf-step8-1');
        const {makeGear}=await import('/game/js/character.js?v=perf-step8-1');
        const {createLootIcons}=await import('/game/js/ui/victory-view.js?v=equipment-ui5-1');
        const data=await loadGameData(),game=createNewGame(data,defaultPartySpecs(data));
        const gear=[makeGear(game,'sword_t1',{rarity:'common',affixes:{STR:2}}),makeGear(game,'sword_t1',{rarity:'common',affixes:{STR:2}}),
          makeGear(game,'sword_t1',{rarity:'epic',affixes:{STR:9}})];
        const sample=[...data.materials.keys()][0];
        const loot={gear,materials:[{id:sample,count:3},{id:sample,count:2}],clearMaterials:[{id:sample,count:1}]};
        const before=JSON.stringify(loot);
        const css=document.createElement('link');css.rel='stylesheet';css.href='/game/css/victory.css?v=equipment-ui5-1';document.head.append(css);
        const view=createLootIcons(data,loot,item=>data.equipment.get(item.id)?.name,game);
        document.querySelector('main').replaceChildren(view);
        window.ui5Fixture={loot,before};
      });
      const current=page.getByRole('list',{name:'獲得装備一覧'});
      assert.equal(await current.getByRole('button').count(),2);
      await current.getByRole('button').filter({hasText:'×2'}).click();
      assert.match(await page.getByRole('region',{name:'獲得装備の性能'}).innerText(),/同性能 2個/);
      assert.equal(await page.evaluate(()=>JSON.stringify(window.ui5Fixture.loot)===window.ui5Fixture.before),true);
      assert.equal(await page.evaluate(()=>localStorage.getItem('englishQuest.save.v5')),null);
      await overflow();assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
      await context.close();console.log('UI5 preview and current reward renderer OK at '+width+'px');
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
