// Actual emulator UI checks only. No Android libmpv or physical phone claim.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {connectCdp,delay} from './cdp-client.mjs';
const serial='emulator-5554',pkg='app.syncvoice.player.debug';
const out=resolve('test-artifacts/pre-release/dock-001/android');mkdirSync(out,{recursive:true});
const report={at:new Date().toISOString(),scope:'Actual Android x86_64 emulator UI, no native libmpv, physical phone/audio, network timing or endurance acceptance.',views:[]};
const adb=(args,binary=false)=>new Promise((yes,no)=>execFile(resolve('.tools/android-sdk/platform-tools/adb.exe'),['-s',serial,...args],{windowsHide:true,timeout:90000,maxBuffer:16*1024*1024,encoding:binary?'buffer':'utf8'},(error,stdout,stderr)=>error?no(Error(String(stderr||error))):yes(binary?stdout:String(stdout).trim())));
let client,forward;const settings=[];
async function setting(namespace,key,value){const old=await adb(['shell','settings','get',namespace,key]);settings.push({namespace,key,old});await adb(['shell','settings','put',namespace,key,value]);}
async function connect(){
 await adb(['shell','am','start','-n',`${pkg}/app.syncvoice.player.MainActivity`]);let socket;
 for(let n=0;n<120&&!socket;n++){const pid=await adb(['shell','pidof',pkg]).catch(()=>'');socket=(await adb(['shell','cat','/proc/net/unix'])).split('\n').map(s=>s.trim().split(/\s+/).at(-1)).find(s=>pid&&s?.endsWith(`webview_devtools_remote_${pid}`));if(!socket)await delay(250);}if(!socket)throw Error('Emulator WebView unavailable');
 if(!forward){const server=createServer().listen(0,'127.0.0.1');await once(server,'listening');forward=server.address().port;await new Promise(r=>server.close(r));}
 await adb(['forward',`tcp:${forward}`,`localabstract:${socket.replace(/^@/,'')}`]);
 let page;for(let n=0;n<100&&!page;n++){page=(await(await fetch(`http://127.0.0.1:${forward}/json/list`)).json()).find(p=>p.type==='page'&&/tauri.localhost/.test(p.url));if(!page)await delay(250);}client=await connectCdp(page.webSocketDebuggerUrl);await client.waitFor('!!document.querySelector("[data-welcome]")',160);
}
async function click(selector){await delay(250);const p=await client.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);for(const type of ['mousePressed','mouseReleased'])await client.send('Input.dispatchMouseEvent',{type,...p,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});}
async function enter(){await click('[data-room-entry="create"]');await client.evaluate(`(()=>{for(const [s,v] of [['#join-room-code',${JSON.stringify('DOCK-'+randomUUID().slice(0,8).toUpperCase())}],['#join-nickname','Emulator dock check']]){const e=document.querySelector(s);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}document.querySelector('.entry-form button[type="submit"]').scrollIntoView({block:'center'});})()`);if(await client.evaluate('innerWidth>innerHeight'))await client.evaluate(`document.querySelector('.entry-form').requestSubmit()`);else await click('.entry-form button[type="submit"]');await client.waitFor('!!document.querySelector("[data-transport]")',600);}
async function capture(name){
 await delay(1500);
 const point=await client.evaluate('({x:Math.round(innerWidth*devicePixelRatio/2),y:Math.round(innerHeight*devicePixelRatio/4)})');
 // A real, non-actionable stage tap requests a fresh Android compositor frame.
 await adb(['shell','input','tap',String(point.x),String(point.y)]);await delay(500);
 if(name==='landscape'){
  // Keep a second capture from the actual Android WebView compositor. The
  // headless whole-display framebuffer can lag this current content layer.
  writeFileSync(resolve(out,'landscape-webview.png'),Buffer.from((await client.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 }
 const g=await client.evaluate(`(()=>{const r=document.querySelector('.transport-surface').getBoundingClientRect(),seek=document.querySelector('[aria-label="Playback position"]').getBoundingClientRect();return{width:innerWidth,height:innerHeight,visibleHeight:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--viewport-height'))||innerHeight,dock:{x:r.x,y:r.y,w:r.width,h:r.height},seek:{x:seek.x,y:seek.y,w:seek.width,h:seek.height},overflow:document.documentElement.scrollWidth>innerWidth||document.querySelector('.transport-position').scrollWidth>innerWidth,buttons:[...document.querySelectorAll('.transport-surface button')].filter(e=>e.getClientRects().length).map(e=>{const r=e.getBoundingClientRect();return{title:e.title,x:r.x,y:r.y,w:r.width,h:r.height};})};})()`);report.views.push({name,...g});writeFileSync(resolve(out,`${name}.png`),await adb(['exec-out','screencap','-p'],true));assert.equal(g.overflow,false);assert.ok(g.dock.y>=0&&g.dock.y+g.dock.h<=g.visibleHeight+1);assert.ok(g.seek.h>=48&&g.seek.y>=0&&g.seek.y+g.seek.h<=g.visibleHeight+1,'48px seek hit area fits visible dock');assert.ok(g.buttons.every(b=>b.w>=48&&b.h>=48&&b.x>=0&&b.x+b.w<=g.width+1&&b.y>=0&&b.y+b.h<=g.visibleHeight+1));
}
try{
 assert.equal(await adb(['shell','getprop','ro.product.cpu.abi']),'x86_64');await setting('system','accelerometer_rotation','0');await setting('system','user_rotation','0');await setting('secure','show_ime_with_hard_keyboard','1');
 await adb(['shell','am','force-stop',pkg]);await connect();report.runtime=await client.evaluate(`window.__TAURI_INTERNALS__.invoke('runtime_info')`);assert.equal(report.runtime.nativePlayback,false);await enter();await capture('phone');
 await click('[title="Open Chat"]');await client.waitFor(`!!document.querySelector('[aria-label="Room chat"]')`);await click('[aria-label="Chat message"]');await client.waitFor(`parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--viewport-height'))<innerHeight-100`,100);
 await client.waitFor(`document.querySelector('[aria-label="Chat message"]').getBoundingClientRect().bottom<=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--viewport-height'))+1`,40);
 const keyboard=await client.evaluate(`(()=>{const e=document.querySelector('[aria-label="Chat message"]').getBoundingClientRect();return{bottom:e.bottom,height:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--viewport-height'))};})()`);report.chatAboveKeyboard=keyboard;assert.ok(keyboard.bottom<=keyboard.height+1);writeFileSync(resolve(out,'chat-keyboard.png'),await adb(['exec-out','screencap','-p'],true));
 await adb(['shell','input','keyevent','4']);await click('.chat-sidebar [title="Close Chat"]');await client.waitFor('!document.querySelector(".chat-sidebar")');await click('[title="Participants and connection details"]');await client.waitFor(`!!document.querySelector('[aria-label="Room access"]')`);await click('[aria-label="Close panel"]');report.participantPanelReachable=true;
 await adb(['shell','settings','put','system','user_rotation','1']);await client.waitFor('innerWidth>innerHeight',100);
 // This emulator's live-rotation framebuffer can retain the previous portrait
 // raster despite current WebView layout. Verify landscape on a fresh activity;
 // do not label that as acceptance of the live-rotation compositor transition.
 client.close();client=null;await adb(['shell','am','force-stop',pkg]);await connect();await enter();await capture('landscape');report.landscapeMethod='Fresh activity started in landscape; live-rotation compositor transition not accepted';
 await adb(['shell','settings','put','system','user_rotation','0']);await client.waitFor('innerWidth<innerHeight',100);await click('[title="Leave Room"]');await client.waitFor('!!document.querySelector("[data-welcome]")');
 await setting('system','font_scale','1.3');client.close();client=null;await adb(['shell','am','force-stop',pkg]);await connect();await enter();await capture('large-text');
 report.passed=true;
}catch(error){report.failure=String(error);if(client){report.failureGeometry=await client.evaluate(`({width:innerWidth,height:innerHeight,vh:getComputedStyle(document.documentElement).getPropertyValue('--viewport-height'),safeTop:getComputedStyle(document.documentElement).getPropertyValue('--safe-top'),chat:(()=>{const e=document.querySelector('.chat-sidebar');if(!e)return null;const r=e.getBoundingClientRect(),s=getComputedStyle(e);return{x:r.x,y:r.y,w:r.width,h:r.height,top:s.top,bottom:s.bottom,height:s.height};})(),inputBottom:document.querySelector('[aria-label="Chat message"]')?.getBoundingClientRect().bottom})`).catch(()=>null);writeFileSync(resolve(out,'failure.png'),await adb(['exec-out','screencap','-p'],true));}process.exitCode=1;}
finally{
 client?.close();if(forward)await adb(['forward','--remove',`tcp:${forward}`]).catch(()=>{});
 for(const s of settings.reverse())await adb(s.old==='null'?['shell','settings','delete',s.namespace,s.key]:['shell','settings','put',s.namespace,s.key,s.old]).catch(()=>{});
 await adb(['shell','am','force-stop',pkg]).catch(()=>{});report.settingsRestored=true;writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}
