const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8770';
(async()=>{
  const packaged=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await packaged.executablePath(),args:packaged?.args??['--no-sandbox']});
  try {
    for(const width of [320,390,520]){
      const context=await browser.newContext({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500});
      const page=await context.newPage(),errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      const go=path=>page.goto(base+'/game/'+path);
      const overflow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+'px horizontal overflow');
      const stored=()=>page.evaluate(()=>localStorage.getItem('englishQuest.save.v5'));
      const settings=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('englishQuest.settings.v1')||'{}'));
      page.setDefaultTimeout(25000);
      await go('save.html');
      await page.getByRole('link',{name:'パーティーを作ってはじめる'}).waitFor();
      const expected=await page.evaluate(async()=>{
        const {loadGameData}=await import('/game/js/gamedata.js?v=perf-step8-1');
        const {createNewGame,defaultPartySpecs}=await import('/game/js/game-state.js?v=perf-step8-1');
        const {GameSession}=await import('/game/js/save.js?v=step9-debug-cleanup-1');
        const {debugMaterialIds}=await import('/game/js/town-debug-actions.js?v=perf-step8-1');
        const data=await loadGameData(),game=createNewGame(data,defaultPartySpecs(data));
        const normal=debugMaterialIds(data,'normal'),rare=debugMaterialIds(data,'rare');
        game.storage.materials[normal[0]]=7;
        if(!new GameSession().startNew(game))throw Error('fixture save failed');
        localStorage.setItem('englishQuest.settings.v1',JSON.stringify({stonePriority:'same',music:'off',effects:'off'}));
        return {normal:normal.map(id=>data.materials.get(id).name),rare:rare.map(id=>data.materials.get(id).name)};
      });
      await go('records.html?tab=settings');
      await page.getByRole('heading',{name:'音の設定'}).waitFor();
      assert.equal(await page.getByText('強化石（強化）',{exact:true}).count(),0);
      await page.getByRole('heading',{name:'ダンジョンの出題設定'}).waitFor();
      assert.equal((await settings()).stonePriority,'same');await overflow();
      await go('index.html?facility=workshop');
      await page.getByText('強化石の消費設定',{exact:true}).click();
      const priority=page.getByLabel('強化石の消費優先順位',{exact:true});
      assert.equal(await priority.inputValue(),'same');
      await priority.selectOption('exact');
      assert.equal(await priority.inputValue(),'exact');
      assert.equal((await settings()).stonePriority,'exact');
      assert.equal((await settings()).music,'off');
      assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'強化石の消費優先順位');
      await overflow();
      await page.getByRole('button',{name:'分解',exact:true}).click();
      assert.equal(await priority.count(),0);
      await page.getByRole('button',{name:'装備強化',exact:true}).click();
      assert.equal(await priority.inputValue(),'exact');
      await overflow();
      await go('debug.html');
      const before=await stored();
      for(const [label,names] of [['通常素材',expected.normal],['希少素材',expected.rare]]){
        const target=page.getByText(label+'：'+names.length+'種類',{exact:true});
        await target.click();
        const list=target.locator('..').locator('li');
        await list.first().waitFor();
        assert.deepEqual(await list.allTextContents(),names);
        await overflow();
        await target.click();
      }
      assert.equal(await stored(),before);
      await go('save.html');
      await page.getByRole('heading',{name:'進み具合',exact:true}).waitFor();
      await page.getByText('所持素材の内訳',{exact:true}).click();
      assert.ok((await page.locator('details').filter({hasText:'所持素材の内訳'}).innerText()).includes(expected.normal[0]));
      assert.equal(await stored(),before);
      await page.getByText('ゲーム進行の初期化',{exact:true}).click();
      page.once('dialog',d=>d.dismiss());
      await page.getByRole('button',{name:'セーブを消す',exact:true}).click();
      assert.equal(await stored(),before);
      await overflow();assert.deepEqual(errors,[]);
      await context.close();
      console.log('UI6 workshop settings, debug and read-only save OK at '+width+'px');
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
