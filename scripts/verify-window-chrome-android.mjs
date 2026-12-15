// CHROME-001: actual x86_64 emulator UI and a synthetic public-broker chat peer.
import assert from 'node:assert/strict';import {execFile} from 'node:child_process';
import {createServer} from 'node:net';import {once} from 'node:events';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';import {resolve} from 'node:path';import {createHash,randomUUID} from 'node:crypto';
import {connectCdp,delay} from './cdp-client.mjs';
const serial='emulator-5554',pkg='app.syncvoice.player.debug',out=resolve('test-artifacts/pre-release/chrome-001/android');mkdirSync(out,{recursive:true});
const apk=resolve('frontend/src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk');
const report={at:new Date().toISOString(),scope:'Actual Android x86_64 emulator WebView UI and synthetic admitted chat peer on existing public broker. WebView compositor captures exclude OS bars. No native libmpv, physical phone, microphone/audio or timing acceptance.',checks:[],views:[]};
const adb=args=>new Promise((yes,no)=>execFile(resolve('.tools/android-sdk/platform-tools/adb.exe'),['-s',serial,...args],{windowsHide:true,timeout:90000,maxBuffer:8*1024*1024},(error,out,err)=>error?no(Error(String(err||error))):yes(String(out).trim())));
let c,forward,peer;const saved=[];
async function setting(space,key,value){saved.push({space,key,old:await adb(['shell','settings','get',space,key])});await adb(['shell','settings','put',space,key,value]);}
async function connect(){await adb(['shell','am','start','-n',`${pkg}/app.syncvoice.player.MainActivity`]);let socket;for(let n=0;n<100&&!socket;n++){const pid=await adb(['shell','pidof',pkg]).catch(()=>'');socket=(await adb(['shell','cat','/proc/net/unix'])).split('\n').map(s=>s.trim().split(/\s+/).at(-1)).find(s=>pid&&s?.endsWith(`webview_devtools_remote_${pid}`));if(!socket)await delay(250);}if(!socket)throw Error('Emulator WebView missing');if(!forward){const s=createServer().listen(0,'127.0.0.1');await once(s,'listening');forward=s.address().port;await new Promise(r=>s.close(r));}await adb(['forward',`tcp:${forward}`,`localabstract:${socket.replace(/^@/,'')}`]);let page;for(let n=0;n<100&&!page;n++){page=(await(await fetch(`http://127.0.0.1:${forward}/json/list`)).json()).find(p=>p.type==='page'&&/tauri.localhost/.test(p.url));if(!page)await delay(250);}c=await connectCdp(page.webSocketDebuggerUrl);await c.waitFor('!!document.querySelector("[data-welcome]")',160);}
async function tap(selector){
 // Focus can open the IME and move the composer after a previous action.
 // Wait for stable target geometry rather than clicking its pre-inset position.
 await delay(600);await c.evaluate(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({block:'nearest'})`);
 let p,last,stable=0;for(let n=0;n<15;n++){
  p=await c.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing element');const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  stable=last&&Math.abs(p.x-last.x)<1&&Math.abs(p.y-last.y)<1?stable+1:0;if(stable>=3)break;last=p;await delay(100);
 }
 for(const type of ['mousePressed','mouseReleased'])await c.send('Input.dispatchMouseEvent',{type,...p,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});await delay(250);
}
async function text(value){await c.evaluate(`(()=>{const e=document.querySelector('[data-chat-input]');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input',{bubbles:true}));e.focus();e.setSelectionRange(e.value.length,e.value.length);})()`);}
async function capture(name){await delay(500);const g=await c.evaluate(`(()=>{const p=document.querySelector('.chat-sidebar').getBoundingClientRect(),input=document.querySelector('[data-chat-input]').getBoundingClientRect();return{width:innerWidth,height:innerHeight,visibleHeight:visualViewport.height,availableHeight:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--viewport-height')),panel:{x:p.x,y:p.y,width:p.width,height:p.height},input:{y:input.y,bottom:input.bottom},overflow:document.documentElement.scrollWidth>innerWidth};})()`);assert.equal(g.overflow,false);assert.ok(g.panel.y<64,'Chat stays at the safe top without platform keyboard pan');assert.ok(g.input.bottom<=g.availableHeight+3);writeFileSync(resolve(out,name+'.png'),Buffer.from((await c.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,clip:{x:0,y:0,width:g.width,height:Math.min(g.visibleHeight,g.availableHeight),scale:1}})).data,'base64'));report.views.push({name,...g});}

// CHROME-001 checks below.
report.scope='One actual Android x86_64 emulator app creating ephemeral public-broker test rooms. WebView compositor captures exclude OS bars. Synthesized pointer events, no physical phone/media/audio/timing or fresh keyboard-visible acceptance.';
async function createRoom(){
 await tap('[data-room-entry="create"]');const code='CHROME-EMU-'+randomUUID().slice(0,8).toUpperCase();
 await c.evaluate(`(()=>{for(const [s,v] of [['#join-room-code',${JSON.stringify(code)}],['#join-nickname','UI emulator']]){const e=document.querySelector(s);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}document.querySelector('.entry-form').requestSubmit();})()`);
 await c.waitFor('!!document.querySelector("[data-transport]")',600);
}
async function pointer(x,y,button='left'){await c.send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});for(const type of ['mousePressed','mouseReleased'])await c.send('Input.dispatchMouseEvent',{type,x,y,button,buttons:type==='mousePressed'?(button==='left'?1:2):0,clickCount:1});await delay(180);}
async function key(key,code=key,modifiers=0){for(const type of ['keyDown','keyUp'])await c.send('Input.dispatchKeyEvent',{type,key,code,modifiers});await delay(100);}
async function menuCapture(name){await delay(300);const g=await c.evaluate(`(()=>{const p=document.querySelector('.command-context').getBoundingClientRect();return{x:p.x,y:p.y,right:p.right,bottom:p.bottom,width:innerWidth,height:innerHeight};})()`);assert.ok(g.x>=11.9&&g.y>=11.9&&g.right<=g.width-11.9&&g.bottom<=g.height-11.9,JSON.stringify(g));report.views.push({name,...g});writeFileSync(resolve(out,name+'.png'),Buffer.from((await c.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})).data,'base64'));}
try{
 for(let n=0;n<240&&(await adb(['shell','getprop','sys.boot_completed']).catch(()=>''))!=='1';n++)await delay(500);
 if(await adb(['shell','getprop','sys.boot_completed'])!=='1')throw Error('Emulator boot incomplete');
 await adb(['install','-r',apk]);report.apkSha256=createHash('sha256').update(readFileSync(apk)).digest('hex');await setting('system','accelerometer_rotation','0');await setting('system','user_rotation','0');await setting('system','font_scale','1');
 await adb(['shell','am','force-stop',pkg]);await connect();await createRoom();await tap('[title="Open Chat"]');await c.waitFor('!!document.querySelector("[data-chat-input]")');await c.evaluate('document.activeElement?.blur()');await capture('portrait-chat');await tap('.chat-heading [title="Close Chat"]');
 await pointer(100,45,'right');await c.waitFor('!!document.querySelector(".command-context")');await menuCapture('portrait-menu');await key('Escape');
 c.close();c=null;await adb(['shell','settings','put','system','user_rotation','1']);await adb(['shell','am','force-stop',pkg]);await connect();await c.waitFor('innerWidth>innerHeight');await createRoom();
 await c.evaluate(`(()=>{window.__stageClicks=0;document.querySelector('.theater-stage>div:first-child').addEventListener('click',()=>window.__stageClicks++);})()`);
 await tap('[title="Open Chat"]');await c.waitFor('!!document.querySelector("[data-chat-input]")');await text('Keep my Android draft');await c.evaluate('document.activeElement?.blur()');await delay(500);await capture('landscape-chat');
 await pointer(100,80);await c.waitFor('!document.querySelector(".chat-sidebar")');assert.equal(await c.evaluate('window.__stageClicks'),0);await tap('[title="Open Chat"]');await c.waitFor('!!document.querySelector("[data-chat-input]")');assert.equal(await c.evaluate('document.querySelector("[data-chat-input]").value'),'Keep my Android draft');await tap('.chat-heading [title="Close Chat"]');
 await c.waitFor('!document.querySelector(".chat-sidebar")');await delay(800);
 const dock=await c.evaluate(`(()=>{const r=document.querySelector('[data-transport]').getBoundingClientRect(),x=r.x+8,y=r.y+8,hit=document.elementFromPoint(x,y);return{x,y,inDock:!!hit?.closest('[data-transport]'),hit:hit?.tagName};})()`);report.dockPointer=dock;assert.ok(dock.inDock,'The test pointer must land inside the visible dock');await pointer(dock.x,dock.y,'right');assert.equal(await c.evaluate('!!document.querySelector(".command-context")'),false);
 const y=await c.evaluate('document.querySelector("[data-transport]").getBoundingClientRect().top-2');await pointer(100,y,'right');await c.waitFor('!!document.querySelector(".command-context")');await menuCapture('landscape-menu');
 report.checks.push('Portrait chat X retained; landscape outside pointer closes without stage activation and preserves draft; dock context suppressed; measured menus fit portrait and landscape');report.passed=true;
}catch(error){report.failure=String(error);process.exitCode=1;}
finally{c?.close();for(const s of saved.reverse())await adb(s.old==='null'?['shell','settings','delete',s.space,s.key]:['shell','settings','put',s.space,s.key,s.old]).catch(()=>{});if(forward)await adb(['forward','--remove',`tcp:${forward}`]).catch(()=>{});await adb(['shell','am','force-stop',pkg]).catch(()=>{});report.settingsRestored=true;writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
