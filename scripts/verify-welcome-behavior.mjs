// WELCOME-002: actual missing-room rejection and welcome worker during a held server request.
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {launch} from './start.mjs';
import {connectCdp,delay} from './cdp-client.mjs';
const out=resolve('test-artifacts/pre-release/welcome-002');mkdirSync(out,{recursive:true});
const report={at:new Date().toISOString(),scope:'Actual Windows welcome UI, owned private broker and held readiness fetch. No physical network/media/Android acceptance.'};let client,session;
const scene=()=>client.evaluate(`document.querySelector('.welcome-scene-choice[aria-pressed="true"]').getAttribute('aria-label')`);
async function capture(name){await delay(450);writeFileSync(resolve(out,`${name}.png`),Buffer.from((await client.send('Page.captureScreenshot',{format:'png'})).data,'base64'));}
async function control(selector){const point=await client.evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(selector)});b.scrollIntoView({block:'nearest'});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);for(const type of ['mouseMoved','mousePressed','mouseReleased'])await client.send('Input.dispatchMouseEvent',{type,...point,...(type==='mouseMoved'?{}:{button:'left',buttons:type==='mousePressed'?1:0,clickCount:1})});}
const workers=async()=>((await client.send('Target.getTargets')).targetInfos??[]).filter(t=>t.type==='worker'&&t.url.includes('welcomeClock.worker')).map(t=>({type:t.type,url:t.url}));
try{
 const server=createServer().listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;await new Promise(r=>server.close(r));
 Object.assign(process.env,{WEBVIEW2_USER_DATA_FOLDER:resolve(out,`profile-${port}`),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`});session=await launch({target:'app',mode:'private',quiet:true});let page;
 for(let n=0;n<120&&!page;n++){try{page=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p=>p.type==='page'&&/tauri.localhost/.test(p.url));}catch{}if(!page)await delay(250);}if(!page)throw Error('Owned app unavailable');
 client=await connectCdp(page.webSocketDebuggerUrl);await client.waitFor('!!document.querySelector(".welcome-scene-toggle")');await client.evaluate('document.fonts.ready');await client.send('Page.bringToFront');
 report.workers=await workers();assert.equal(report.workers.length,1,'Expected the dedicated welcome worker');
 await control('[data-room-entry="join"]');const code='WELCOME-'+randomUUID().slice(0,8).toUpperCase();
 await client.evaluate(`(()=>{for(const [selector,value] of [['#join-room-code',${JSON.stringify(code)}],['#join-nickname','Welcome test']]){const e=document.querySelector(selector);e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}));}document.querySelector('form').requestSubmit();})()`);
 await client.waitFor('!!document.querySelector("[role=alert]")');report.originalError=await client.evaluate(`document.querySelector('[role=alert]').textContent`);assert.ok(/not found/i.test(report.originalError));await capture('join-error');
 await control('input[name="room-intent"][value="create"]');assert.equal(await client.evaluate(`!!document.querySelector('[role=alert]')`),false);report.afterSwitch=await client.evaluate(`({code:document.querySelector('#join-room-code').value,nickname:document.querySelector('#join-nickname').value})`);assert.equal(report.afterSwitch.code,code);assert.equal(report.afterSwitch.nickname,'Welcome test');await capture('create-error-cleared');
 // Hover/focus and opening options must not interrupt the running clock.
 const first=await scene();await control('.welcome-art');await client.evaluate(`document.querySelector('#join-nickname').focus();document.querySelectorAll('.entry-details').forEach(d=>d.open=true)`);await delay(8500);report.interactionScenes={before:first,after:await scene()};assert.notEqual(report.interactionScenes.before,report.interactionScenes.after);
 await client.evaluate(`(()=>{window.__realFetch=window.fetch.bind(window);window.fetch=(url,init)=>{if(!String(url).endsWith('/api/runtime'))return window.__realFetch(url,init);window.__waiting=true;return new Promise((resolve,reject)=>{window.__release=()=>window.__realFetch(url,init).then(resolve,reject);init.signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')));});};document.querySelector('form').requestSubmit();})()`);await client.waitFor('window.__waiting');
 const waiting=await scene();await delay(8500);report.connectionScenes={before:waiting,after:await scene()};assert.notEqual(report.connectionScenes.before,report.connectionScenes.after);await capture('connecting-rotation');
 await control('.welcome-scene-toggle');const paused=await scene();await delay(8500);assert.equal(await scene(),paused);report.explicitPause=true;
 await control('.welcome-scene-toggle');await delay(8500);assert.notEqual(await scene(),paused);report.explicitResume=true;
 await client.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});const reduced=await scene();await delay(8500);assert.notEqual(await scene(),reduced);report.reducedMotionKeepsRotation=true;
 await client.evaluate('window.fetch=window.__realFetch;window.__release()');await client.waitFor('!!document.querySelector("video")');await delay(250);assert.equal(await client.evaluate(`!!document.querySelector('[data-welcome-art]')`),false);
 for(let n=0;n<20&&(await workers()).length;n++)await delay(100);report.workersAfterJoin=await workers();assert.equal(report.workersAfterJoin.length,0,'Worker survived welcome teardown');
 report.passed=true;console.log('Missing-room error clears on intent switch; dedicated worker advances during interaction/connection; Pause/Resume and teardown pass');
}catch(error){report.failure=String(error);process.exitCode=1;console.error(String(error));}
finally{if(client){await client.evaluate(`window.fetch=window.__realFetch||window.fetch;window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(()=>{});client.close();}await session?.stop();report.artifactSha256=createHash('sha256').update(readFileSync('frontend/src-tauri/target/debug/syncvoice.exe')).digest('hex');writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2));}
