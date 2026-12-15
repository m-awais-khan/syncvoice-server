// CONNECT-001: owned Windows UI with simulated readiness delays; not live Render cold-start proof.
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {launch} from './start.mjs';
import {connectCdp,delay} from './cdp-client.mjs';
const offlineCheck=process.argv.includes('--offline-check');
const countdownCheck=process.argv.includes('--countdown-check');
const out=resolve(`test-artifacts/pre-release/${countdownCheck?'connect-005':offlineCheck?'connect-002':'connect-001'}`);mkdirSync(out,{recursive:true});
const appExecutable=resolve(countdownCheck?'frontend/src-tauri/target/debug/syncvoice-five-minute.exe':'frontend/src-tauri/target/debug/syncvoice.exe');
const report={at:new Date().toISOString(),scope:'Actual Windows Tauri UI, owned private broker, injected fetch delay/failure. Not live Render cold-start or network/device/media acceptance.'};
let client,session;
const click=selector=>client.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
const state=()=>client.evaluate(`({alerts:[...document.querySelectorAll('[role="alert"]')].map(e=>e.textContent),status:[...document.querySelectorAll('[role="status"]')].map(e=>e.textContent),countdown:document.querySelector('[role="timer"]')?.textContent??null,text:document.querySelector('.entry-form')?.innerText,code:document.querySelector('#join-room-code')?.value,nickname:document.querySelector('#join-nickname')?.value,overflow:document.documentElement.scrollWidth>innerWidth})`);
async function capture(name){await delay(250);writeFileSync(resolve(out,`${name}.png`),Buffer.from((await client.send('Page.captureScreenshot',{format:'png'})).data,'base64'));}
try{
 const server=createServer().listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;await new Promise(r=>server.close(r));
 Object.assign(process.env,{WEBVIEW2_USER_DATA_FOLDER:resolve(out,`profile-${port}`),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`});
 session=await launch({target:'app',mode:'private',quiet:true,appExecutable});let page;
 for(let n=0;n<120&&!page;n++){try{page=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p=>p.type==='page'&&/tauri.localhost/.test(p.url));}catch{}if(!page)await delay(250);}if(!page)throw Error('Owned app page unavailable');
 client=await connectCdp(page.webSocketDebuggerUrl);await client.waitFor('!!document.querySelector("[data-welcome]")');await client.evaluate('document.fonts.ready');
 if(offlineCheck)await client.evaluate(`window.__offlineCheck=true;window.__deviceOnline=false;Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>window.__deviceOnline});`);
 await client.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await client.evaluate(`(()=>{window.__realFetch=window.fetch.bind(window);window.__attempts=0;window.fetch=(url,init)=>{if(!String(url).endsWith('/api/runtime'))return window.__realFetch(url,init);if(++window.__attempts===1)return window.__offlineCheck?Promise.reject(new TypeError('Simulated offline request failure')):Promise.resolve(new Response('Starting',{status:503}));return new Promise((resolve,reject)=>{window.__release=()=>window.__realFetch(url,init).then(resolve,reject);init.signal.addEventListener('abort',()=>{window.__aborted=true;reject(new DOMException('Aborted','AbortError'));},{once:true});});};})()`);
 const room='WAIT-'+randomUUID().slice(0,8).toUpperCase();
 await click('[data-room-entry="create"]');await client.evaluate(`(()=>{for(const [id,value] of [['#join-room-code',${JSON.stringify(room)}],['#join-nickname','Wait test']]){const el=document.querySelector(id);el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));}document.querySelector('form').requestSubmit();})()`);
 await client.waitFor('window.__attempts>=2');await delay(1800);report.waiting=await state();assert.equal(report.waiting.alerts.length,0);assert.ok(report.waiting.status.some(s=>offlineCheck?s.includes('appears to be offline'):s.includes('starting')&&!s.includes('offline')));assert.equal(report.waiting.code,room);assert.ok(report.waiting.text.includes('Cancel connection'));await capture('desktop-waiting');
 if(countdownCheck){
  assert.match(report.waiting.countdown,/^4:[0-5]\d$/);
  report.waitingActionsVisibleAfterScroll=await client.evaluate(`(() => {
   const row = document.querySelector('.entry-connection-actions');
   row.scrollIntoView({block:'nearest'});
   const {top,bottom}=row.getBoundingClientRect();
   const pane=row.closest('.welcome-task').getBoundingClientRect();
   return {top,bottom,paneTop:pane.top,paneBottom:pane.bottom,height:innerHeight,
    scrollTop:row.closest('.welcome-task').scrollTop,
    visible:top>=pane.top && bottom<=Math.min(pane.bottom,innerHeight)+1};
  })()`);
  await capture('desktop-countdown');
  assert.equal(report.waitingActionsVisibleAfterScroll.visible,true);
 }
 await client.evaluate(`document.querySelector('.welcome').scrollTop=document.querySelector('.welcome').scrollHeight`);await capture('desktop-waiting-actions');await client.evaluate(`document.querySelector('.welcome').scrollTop=0`);
 await client.send('Emulation.setDeviceMetricsOverride',{width:393,height:852,deviceScaleFactor:1,mobile:true});report.narrow=await state();assert.equal(report.narrow.overflow,false);await capture('narrow-waiting-preview');await client.evaluate(`document.querySelector('.welcome').scrollTop=document.querySelector('.welcome').scrollHeight`);await capture('narrow-waiting-actions-preview');await client.evaluate(`document.querySelector('.welcome').scrollTop=0`);await client.send('Emulation.clearDeviceMetricsOverride');
 await client.evaluate('window.__deviceOnline=true;window.fetch=window.__realFetch;window.__release()');await client.waitFor('!!document.querySelector("video")');report.recovered=true;
 await click('button[title="Leave Room"]');await client.waitFor('!!document.querySelector("[data-welcome]")');await click('[data-room-entry="create"]');
 await client.evaluate(`(()=>{const n=document.querySelector('#join-nickname');n.value='Cancel test';n.dispatchEvent(new Event('input',{bubbles:true}));window.__aborted=false;window.__held=false;window.fetch=(url,init)=>{if(!String(url).endsWith('/api/runtime'))return window.__realFetch(url,init);window.__held=true;return new Promise((resolve,reject)=>init.signal.addEventListener('abort',()=>{window.__aborted=true;reject(new DOMException('Aborted','AbortError'));},{once:true}));};document.querySelector('form').requestSubmit();})()`);
 await client.waitFor('window.__held');const beforeCancel=await state();
 const point=await client.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Cancel connection');b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
 for(const type of ['mousePressed','mouseReleased'])await client.send('Input.dispatchMouseEvent',{type,...point,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});
 await client.waitFor('window.__aborted');report.cancel=await state();assert.equal(report.cancel.code,beforeCancel.code);assert.equal(report.cancel.nickname,'Cancel test');assert.equal(report.cancel.alerts.length,0);report.cancelAborted=true;report.cancelTrustedClick=true;
 if(countdownCheck)assert.equal(report.cancel.countdown,null);
 await client.evaluate(`window.fetch=async()=>new Response(JSON.stringify({service:'other'}),{headers:{'Content-Type':'application/json'}});document.querySelector('form').requestSubmit()`);await client.waitFor('!!document.querySelector("[role=alert]")');report.permanentError=await state();assert.ok(report.permanentError.alerts[0].includes('not a compatible'));assert.equal(await client.evaluate(`document.querySelector('button[type="submit"]').disabled`),false);await capture('desktop-permanent-error');
 report.offlineCheck=offlineCheck;report.passed=true;console.log(`Windows ${offlineCheck?'simulated offline hint':'simulated wake-up'}: waiting, recovery, abortable Cancel, preserved fields and terminal identity error passed`);
}catch(error){report.failure=String(error);console.error(String(error));process.exitCode=1;}
finally{
 if(client){await client.evaluate(`window.fetch=window.__realFetch;window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(()=>{});client.close();}await session?.stop();
 report.artifactSha256=createHash('sha256').update(readFileSync(appExecutable)).digest('hex');writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2));
}
