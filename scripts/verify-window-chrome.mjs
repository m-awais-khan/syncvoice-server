// CHROME-001: owned Windows app/private broker; no media or microphone.
import assert from 'node:assert/strict';
import {createServer} from 'node:net';import {once} from 'node:events';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';import {resolve} from 'node:path';import {randomUUID,createHash} from 'node:crypto';
import {launch} from './start.mjs';import {connectCdp,delay} from './cdp-client.mjs';
const out=resolve('test-artifacts/pre-release/chrome-001/windows');mkdirSync(out,{recursive:true});
const report={at:new Date().toISOString(),scope:'Actual Windows Tauri WebView and owned private broker. Short/narrow cases use CDP viewport emulation, not native-window resize or Android. No media, microphone or timing acceptance.',checks:[],menus:[]};
let session,c;
async function pointer(x,y,button='left'){await c.send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});for(const type of ['mousePressed','mouseReleased'])await c.send('Input.dispatchMouseEvent',{type,x,y,button,buttons:type==='mousePressed'?(button==='left'?1:2):0,clickCount:1});await delay(100);}
async function click(selector,button='left'){const p=await c.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing test target');const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);await pointer(p.x,p.y,button);}
async function key(key,code=key,modifiers=0){for(const type of ['keyDown','keyUp'])await c.send('Input.dispatchKeyEvent',{type,key,code,modifiers});await delay(80);}
async function capture(name){await delay(150);writeFileSync(resolve(out,name+'.png'),Buffer.from((await c.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})).data,'base64'));}
async function menuGeometry(name){const g=await c.evaluate(`(()=>{const r=document.querySelector('.command-context').getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom,viewportWidth:innerWidth,viewportHeight:innerHeight,scrollable:document.querySelector('.command-context').scrollHeight>document.querySelector('.command-context').clientHeight};})()`);assert.ok(g.x>=11.9&&g.y>=11.9&&g.right<=g.viewportWidth-11.9&&g.bottom<=g.viewportHeight-11.9,JSON.stringify(g));report.menus.push({name,...g});await capture(name);}
try{
 const server=createServer().listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;await new Promise(r=>server.close(r));
 Object.assign(process.env,{WEBVIEW2_USER_DATA_FOLDER:resolve(out,`profile-${port}`),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`});
 session=await launch({target:'app',mode:'private',quiet:true});let page;for(let n=0;n<120&&!page;n++){try{page=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p=>p.type==='page'&&/tauri.localhost/.test(p.url));}catch{}if(!page)await delay(250);}if(!page)throw Error('Owned WebView unavailable');
 c=await connectCdp(page.webSocketDebuggerUrl);await c.waitFor('!!document.querySelector("[data-welcome]")');await click('[data-room-entry="create"]');
 const code='CHROME-'+randomUUID().slice(0,8).toUpperCase();await c.evaluate(`(()=>{for(const [s,v] of [['#join-room-code',${JSON.stringify(code)}],['#join-nickname','UI check']]){const e=document.querySelector(s);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}document.querySelector('.entry-form').requestSubmit();})()`);await c.waitFor('!!document.querySelector("[data-transport]")');
 await c.evaluate(`(()=>{window.__stageClicks=0;document.querySelector('.theater-stage>div:first-child').addEventListener('click',()=>window.__stageClicks++);})()`);
 await click('[title="Open Chat"]');await c.waitFor('!!document.querySelector("[data-chat-input]")');await c.evaluate(`(()=>{const e=document.querySelector('[data-chat-input]');e.value='Keep my draft';e.dispatchEvent(new Event('input',{bubbles:true}));})()`);await capture('chat-open');
 await click('[data-chat-input]');assert.equal(await c.evaluate('!!document.querySelector(".chat-sidebar")'),true);
 await pointer(100,150);await c.waitFor('!document.querySelector(".chat-sidebar")');assert.equal(await c.evaluate('window.__stageClicks'),0);assert.equal(await c.evaluate('document.querySelector(".app-shell").hasAttribute("inert")'),false);await capture('chat-dismissed');
 await click('[title="Open Chat"]');await c.waitFor('!!document.querySelector("[data-chat-input]")');assert.equal(await c.evaluate('document.querySelector("[data-chat-input]").value'),'Keep my draft');await key('Escape');
 report.checks.push('Chat content stays open; outside left click closes without stage activation, clears inert, and preserves draft');
 for(const selector of ['[data-transport]','[aria-label="Video volume"]','[title="Mute"]']){await click(selector,'right');assert.equal(await c.evaluate('!!document.querySelector("[role=menu]")'),false);}
 await c.evaluate(`document.querySelector('[aria-label="Video volume"]').focus()`);await key('F10','F10',8);assert.equal(await c.evaluate('!!document.querySelector("[role=menu]")'),false);report.checks.push('Dock background, range and button right-click and ShiftF10 open no menu');
 for(const [name,width,height] of [['wide',1280,800],['short',734,477]]){
  await c.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await delay(250);
  const bottom=await c.evaluate('document.querySelector("[data-transport]").getBoundingClientRect().top-3');await pointer(width-18,bottom,'right');await c.waitFor('!!document.querySelector(".command-context")');await menuGeometry(name+'-bottom-menu');
  await key('End');assert.equal(await c.evaluate(`document.activeElement===[...document.querySelectorAll('.command-context [data-command]:not(:disabled)')].at(-1)`),true);await menuGeometry(name+'-menu-end');await key('Escape');
  await pointer(1,1,'right');await c.waitFor('!!document.querySelector(".command-context")');await menuGeometry(name+'-top-menu');await key('Escape');
 }
 await c.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await pointer(400,650,'right');await c.waitFor('!!document.querySelector(".command-context")');await c.send('Emulation.setDeviceMetricsOverride',{width:734,height:477,deviceScaleFactor:1,mobile:false});await delay(250);await menuGeometry('resized-open-menu');
 report.checks.push('Measured context menus fit top/bottom/right edges at1280x800 and734x477, End reaches final action, open menu reclamps on resize');report.passed=true;
}catch(error){report.failure=String(error);if(c)await capture('failure').catch(()=>{});process.exitCode=1;}
finally{if(c){await c.evaluate(`window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(()=>{});c.close();}await session?.stop();report.artifactSha256=createHash('sha256').update(readFileSync('frontend/src-tauri/target/debug/syncvoice.exe')).digest('hex');writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
