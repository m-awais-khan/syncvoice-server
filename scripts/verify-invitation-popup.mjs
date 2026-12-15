// INVITE-001: owned Windows WebView, private broker; never log invitation capabilities.
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {launch} from './start.mjs';
import {connectCdp,delay} from './cdp-client.mjs';
const out=resolve('test-artifacts/pre-release/invite-001');mkdirSync(out,{recursive:true});
const report={at:new Date().toISOString(),scope:'Actual Windows invitation dialog. Width overrides are Windows WebView previews, not Android evidence. No clipboard reads, native video blur or physical media acceptance.',cases:[]};
let client,session;
const copyState=()=>client.evaluate(`document.querySelector('.invitation-copy')?.dataset.copyState`);
async function point(x,y){for(const type of ['mousePressed','mouseReleased'])await client.send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});}
async function click(selector){const p=await client.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);await point(p.x,p.y);}
async function key(key,modifiers=0){for(const type of ['keyDown','keyUp'])await client.send('Input.dispatchKeyEvent',{type,key,code:key,modifiers});}
async function open(){await click('[title="Participants and connection details"]');await client.waitFor(`!!document.querySelector('.command-shade[data-panel="roster"]')`);await client.evaluate(`document.querySelector('[aria-label="Room invitation link"]').style.webkitTextSecurity='disc'`);await delay(150);}
async function capture(name){writeFileSync(resolve(out,`${name}.png`),Buffer.from((await client.send('Page.captureScreenshot',{format:'png'})).data,'base64'));}
const geometry=()=>client.evaluate(`(()=>{const panel=document.querySelector('.command-panel'),shade=document.querySelector('.command-shade'),close=document.querySelector('[aria-label="Close panel"]'),r=panel.getBoundingClientRect(),c=close.getBoundingClientRect(),s=getComputedStyle(shade);return {width:innerWidth,height:innerHeight,panel:{x:r.x,y:r.y,width:r.width,height:r.height},close:{x:c.x,y:c.y,width:c.width,height:c.height},blur:s.backdropFilter,scrim:s.backgroundColor,scrollable:panel.scrollHeight>panel.clientHeight,overflow:document.documentElement.scrollWidth>innerWidth};})()`);
try{
 const socket=createServer().listen(0,'127.0.0.1');await once(socket,'listening');const port=socket.address().port;await new Promise(r=>socket.close(r));
 Object.assign(process.env,{WEBVIEW2_USER_DATA_FOLDER:resolve(out,`profile-${port}`),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`});
 session=await launch({target:'app',mode:'private',quiet:true});let page;
 for(let n=0;n<120&&!page;n++){try{page=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p=>p.type==='page'&&/tauri.localhost/.test(p.url));}catch{}if(!page)await delay(250);}if(!page)throw Error('Owned WebView unavailable');
 client=await connectCdp(page.webSocketDebuggerUrl);await client.send('Page.bringToFront');await client.waitFor('!!document.querySelector("[data-room-entry=create]")');await client.evaluate('document.fonts.ready');
 await click('[data-room-entry="create"]');const code='INVITE-'+randomUUID().slice(0,8).toUpperCase();
 await client.evaluate(`(()=>{for(const [selector,value] of [['#join-room-code',${JSON.stringify(code)}],['#join-nickname','Invitation test']]){const e=document.querySelector(selector);e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}));}})()`);
 await click('.entry-form input[type="checkbox"]');await click('.entry-form button[type="submit"]');await client.waitFor('!!document.querySelector(".room-code-copy")');
 await client.evaluate(`(()=>{window.__nativeInviteCopy=navigator.clipboard.writeText.bind(navigator.clipboard);window.__inviteWrites=0;Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:async text=>{if(text!==document.querySelector('[aria-label="Room invitation link"]').value)throw Error('Unexpected copy value');await window.__nativeInviteCopy(text);window.__inviteWrites++;}});})()`);
 for(const [name,width,height] of [['desktop',1280,800],['user-1920',1920,1120],['short-desktop',1024,600],['narrow-preview',393,852]]){
   await client.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await open();
   const g=await geometry();assert.equal(g.overflow,false);assert.ok(Math.abs(g.panel.x+g.panel.width/2-width/2)<1);assert.ok(Math.abs(g.panel.y+g.panel.height/2-height/2)<1);assert.ok(g.panel.y>=0&&g.panel.y+g.panel.height<=height);assert.ok(g.close.width>=48&&g.close.height>=48);assert.equal(g.blur,'blur(8px)');assert.equal(g.scrim,'rgba(8, 8, 10, 0.4)');
   report.cases.push({name,...g});await capture(name);await click('[aria-label="Close panel"]');await client.waitFor('!document.querySelector(".command-panel")');
 }
 await client.send('Emulation.clearDeviceMetricsOverride');await open();
 await click('.invitation-copy');await client.waitFor(`document.querySelector('.invitation-copy').dataset.copyState==='copied'`);assert.equal(await client.evaluate('window.__inviteWrites'),1);await capture('copied');await delay(2200);assert.equal(await copyState(),'idle');report.actualWriteAndReset=true;
 await click('.invitation-copy');await client.waitFor(`document.querySelector('.invitation-copy').dataset.copyState==='copied'`);await delay(1200);await click('.invitation-copy');await client.waitFor(`document.querySelector('.invitation-copy').dataset.copyState==='copied'`);await delay(1200);assert.equal(await copyState(),'copied');await delay(1000);assert.equal(await copyState(),'idle');report.repeatedCopyRearms=true;
 await click('.invitation-copy');await client.waitFor(`document.querySelector('.invitation-copy').dataset.copyState==='copied'`);await click('[aria-label="Close panel"]');await open();assert.equal(await copyState(),'idle');report.reopenStartsIdle=true;
 await client.evaluate(`Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:async()=>{throw Error('Simulated clipboard denial');}})`);await click('.invitation-copy');await client.waitFor(`document.querySelector('.invitation-copy').dataset.copyState==='error'`);assert.ok(await client.evaluate(`document.querySelector('[aria-label="Room access"] [role="status"]').textContent.includes('Select the link')`));await capture('copy-error');report.injectedFailureRecovery=true;
 // Keep focus in the dialog; dismiss from its dedicated controls, keyboard and outside.
 await client.evaluate(`document.querySelector('.invitation-actions button:last-child').focus()`);await key('Tab');assert.equal(await client.evaluate(`document.activeElement?.getAttribute('aria-label')`),'Close panel');
 await point(2,400);await client.waitFor('!document.querySelector(".command-panel")');assert.equal(await client.evaluate(`document.activeElement?.getAttribute('title')`),'Participants and connection details');
 await open();await key('Escape');await client.waitFor('!document.querySelector(".command-panel")');await open();await click('[aria-label="Room access"] > p');assert.ok(await client.evaluate('!!document.querySelector(".command-panel")'));report.dismissalAndFocus=true;
 // Synthetic rows exercise the existing scrolling container, without changing real membership.
 await client.send('Emulation.setDeviceMetricsOverride',{width:1024,height:600,deviceScaleFactor:1,mobile:false});await client.evaluate(`(()=>{const list=document.querySelector('.command-roster');for(let n=0;n<12;n++){const li=document.createElement('li');li.textContent='Synthetic participant '+n+' — '+ 'Long name '.repeat(8);list.append(li);}document.querySelector('.command-panel').scrollTop=10000;})()`);await delay(100);
 const scrolled=await geometry();assert.ok(scrolled.scrollable);assert.ok(scrolled.close.y>=0&&scrolled.close.y+scrolled.close.height<=600);await capture('short-long-content');await click('[aria-label="Close panel"]');report.longContentCloseReachable=true;
 report.passed=true;console.log('Invitation feedback, centering/blur, responsive scroll, close/outside/Escape and focus passed; no capabilities logged');
}catch(error){report.failure=String(error);process.exitCode=1;console.error(String(error));}
finally{
 if(client){await client.evaluate(`if(window.__nativeInviteCopy)Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:window.__nativeInviteCopy});window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(()=>{});client.close();}
 await session?.stop();report.artifactSha256=createHash('sha256').update(readFileSync('frontend/src-tauri/target/debug/syncvoice.exe')).digest('hex');writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2));
}
