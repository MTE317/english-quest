// 実際の途中勝利・逃走・最終勝利画面でBGM継続・停止・勝利SEを確認する。
// CHROMIUM_PATH=... node game/verification/battle-audio/victory-overlay.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const root = path.resolve(__dirname, '../../..');
const base = 'http://127.0.0.1';
const mime = {'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css','.csv':'text/plain','.png':'image/png','.webp':'image/webp','.mp3':'audio/mpeg','.wav':'audio/wav'};
const saveKey = 'englishQuest.save.v5';

(async () => {
  const packaged = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH ?? await packaged.executablePath(),
    args: [...(packaged?.args ?? ['--no-sandbox']), '--autoplay-policy=no-user-gesture-required'],
  });
  try {
    for (const [music,effects,result='win',final=false] of [['on','on'],['on','on','fled'],['on','on','win',true],['on','off','win',true],['off','on','win',true]]) {
      const context = await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
      const page = await context.newPage();
      page.setDefaultTimeout(12000);
      const errors = [];
      page.on('pageerror',error=>errors.push(error.message));
      await page.addInitScript(() => {
        // モックではなく実際の再生要素とWeb Audioの開始・終了を観測する。
        const OriginalAudio = window.Audio;
        window.audioPlayers = [];
        window.Audio = function(...args) {
          const player = new OriginalAudio(...args);
          player.pauseCount = 0;
          const pause = player.pause.bind(player);
          player.pause = () => { player.pauseCount++; return pause(); };
          audioPlayers.push(player);
          return player;
        };
        window.Audio.prototype = OriginalAudio.prototype;
        window.victoryStarts = [];
        window.victoryEnds = 0;
        const native = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function(...args) {
          if (this.buffer?.duration > 3 && this.buffer.duration < 4) {
            victoryStarts.push({duration:this.buffer.duration,bgmPlaying:audioPlayers.some(p=>p.src.includes('/regions/battle-map01.mp3')&&!p.paused)});
            this.addEventListener('ended',()=>{victoryEnds++;},{once:true});
          }
          return native.apply(this,args);
        };
      });
      // テスト用の独立したブラウザとローカルファイルだけを利用する。
      await page.route('**/*', async route => {
        const pathname = new URL(route.request().url()).pathname;
        if (pathname === '/game/victory-fixture.html') return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Fixture</title>'});
        const file = path.resolve(root,'.'+decodeURIComponent(pathname));
        if (!file.startsWith(root+path.sep)||!fs.existsSync(file)) return route.fulfill({status:404});
        const ext = path.extname(file);
        const contentType = mime[ext] || 'application/octet-stream';
        const range = route.request().headers().range?.match(/^bytes=(\d+)-(\d*)$/);
        if (range && ['.mp3','.wav'].includes(ext)) {
          const buffer = fs.readFileSync(file), start = Number(range[1]), end = Math.min(range[2] ? Number(range[2]) : buffer.length-1,buffer.length-1);
          if (start>end) return route.fulfill({status:416});
          return route.fulfill({status:206,contentType,headers:{'accept-ranges':'bytes','content-range':`bytes ${start}-${end}/${buffer.length}`},body:buffer.subarray(start,end+1)});
        }
        return route.fulfill({path:file,contentType});
      });
      await page.goto(base+'/game/victory-fixture.html');
      await page.evaluate(async ({music,effects,final})=>{
        const {loadGameData}=await import('/game/js/gamedata.js');
        const {createNewGame,defaultPartySpecs}=await import('/game/js/game-state.js');
        const {GameSession}=await import('/game/js/save.js');
        const {startRun,startNextBattle,runFloorCount,runFloorRow}=await import('/game/js/dungeon.js');
        const data=await loadGameData({fixedEquipmentPublicRelease:true}), session=new GameSession();
        if (!session.startNew(createNewGame(data,defaultPartySpecs(data)))) throw Error('fixture setup failed');
        const node=data.worldRoutes.nodes.find(n=>n.id==='map1_grassland');
        const worldStoneId=data.worldRoutes.stones.find(s=>s.region===(node.region??1)).id;
        startRun(data,session,{dungeonId:node.id,worldStoneId,stoneId:'00',seed:317});
        session.run.direction='en2ja';
        if(final){
          session.run.floor=runFloorCount(data,session.run);
          session.run.battleIndex=runFloorRow(data,session.run).battles-1;
        }
        startNextBattle(data,session);
        const battle=session.run.battle;
        battle.turn={side:'ally',i:0};
        battle.enemies.forEach((enemy,index)=>enemy.hp=index===0?1:0);
        if(!session.save())throw Error('fixture save failed');
        localStorage.setItem('englishQuest.settings.v1',JSON.stringify({music,effects,direction:'en2ja',format:'meaning'}));
      },{music,effects,final});
      await page.goto(base+'/game/dungeon.html');
      const attack=page.getByRole('button',{name:'攻撃',exact:true}), target=page.locator('.battle-targets button').first(), choices=page.locator('.battle-answers button');
      await attack.waitFor();
      if(music==='on') {
        await page.waitForFunction(()=>audioPlayers.some(p=>p.src.includes('/regions/battle-map01.mp3')&&!p.paused&&p.readyState>=2));
        await page.evaluate(()=>{window.battlePlayer=audioPlayers.find(p=>p.src.includes('/regions/battle-map01.mp3'));battlePlayer.currentTime=10;window.pauseBefore=battlePlayer.pauseCount;});
        await page.waitForFunction(()=>!battlePlayer.seeking&&battlePlayer.currentTime>=10);
      }
      const resultScreen=result==='win'?page.locator('.victory-screen'):page.getByText('逃げ切った。同じ戦闘から再挑戦します。',{exact:true});
      const command=result==='win'?attack:page.getByRole('button',{name:'逃亡',exact:true});
      for(let i=0;i<6 && !(await resultScreen.count());i++){
        await command.tap();
        await target.or(choices.first()).waitFor();
        if(await target.isVisible())await target.tap();
        await choices.first().waitFor();
        const answer=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).run.battle.pending.question.answerIndex,saveKey);
        await choices.nth(answer).tap();
        await page.locator('.battle-result').waitFor();
        await page.getByRole('button',{name:'次へ',exact:true}).tap();
        await resultScreen.or(attack).first().waitFor();
      }
      await resultScreen.waitFor();
      assert.equal(await page.evaluate(key=>Boolean(JSON.parse(localStorage.getItem(key)).run.cleared),saveKey),final);
      const expectVictorySound=final&&effects==='on';
      if(expectVictorySound){
        await page.waitForFunction(()=>victoryStarts.length===1);
        assert.equal(await page.evaluate(()=>victoryStarts[0].bgmPlaying),false,'勝利SEの前に戦闘BGMを止める');
      }else assert.deepEqual(await page.evaluate(()=>victoryStarts),[]);
      if(music==='on'){
        assert.ok(await page.evaluate(final=>audioPlayers.length===1&&battlePlayer.paused===final&&battlePlayer.loop&&(final?battlePlayer.pauseCount>pauseBefore:battlePlayer.pauseCount===pauseBefore)&&battlePlayer.currentTime>=10,final));
      }else assert.equal(await page.evaluate(()=>audioPlayers.length),0);
      // A completed expedition returns to town for free recovery; only intermediate
      // victories and escaped fights expose field recovery.
      if(final)assert.equal(await page.getByRole('button',{name:'おまかせ回復',exact:true}).count(),0);
      else{
        await page.getByRole('button',{name:'おまかせ回復',exact:true}).tap();
        await page.getByText('おまかせ回復の結果',{exact:true}).waitFor();
      }
      if(expectVictorySound)await page.waitForFunction(()=>victoryEnds===1);
      assert.equal(await page.evaluate(()=>victoryStarts.length),expectVictorySound?1:0);
      if(music==='on'){
        assert.ok(await page.evaluate(final=>battlePlayer.paused===final&&(final?battlePlayer.pauseCount>pauseBefore:battlePlayer.pauseCount===pauseBefore)&&battlePlayer.currentTime>=10,final));
      }
      if(!final)await page.getByRole('dialog').getByRole('button',{name:'閉じる',exact:true}).tap();
      if(final){
        assert.equal(await page.evaluate(()=>audioPlayers.every(p=>p.paused)),true);
        assert.equal(await page.evaluate(()=>victoryStarts.length),expectVictorySound?1:0);
        await page.reload();
        await page.getByRole('button',{name:'町に帰る',exact:true}).waitFor();
        assert.equal(await page.evaluate(()=>audioPlayers.every(p=>p.paused)&&victoryStarts.length===0),true,'踏破済みセーブで再生し直さない');
      }else{
        // 回復結果を閉じ、同一地域の次の戦闘に進んでも曲をリセットしない。
        await page.getByRole('button',{name:result==='win'?'先へ進む':'再挑戦する',exact:true}).tap();
        await attack.waitFor();
        assert.equal(await page.evaluate(()=>victoryStarts.length),0);
        if(music==='on')assert.ok(await page.evaluate(()=>!battlePlayer.paused&&battlePlayer.pauseCount===pauseBefore&&battlePlayer.currentTime>=10));
      }
      assert.deepEqual(errors,[]);
      console.log(`BGM ${music} / SE ${effects}: ${final?'最終勝利・BGM停止・勝利SEのみ・再読込':result==='win'?'途中勝利・回復・次戦・勝利SEなし':'逃走・回復・再挑戦・勝利SEなし'} OK`);
      await context.close();
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
