// COPY-001: actual Windows clipboard writes; no clipboard reads or media capture.
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {launch} from './start.mjs';
import {connectCdp,delay} from './cdp-client.mjs';
const out=resolve('test-artifacts/pre-release/copy-001');mkdirSync(out,{recursive:true});
const report={at:new Date().toISOString(),scope:'Actual Windows room-code copy UI and clipboard write promise, including the native playback dock. Injected failure only.'};let client,session;
const state=()=>client.evaluate(`document.querySelector('.room-code-copy')?.getAttribute('data-copy-state')`);
const notice=`document.querySelector('.room-copy-notice')`;
async function checkNotice(){
 await client.waitFor(`${notice}?.textContent === 'Room code copied.'`);
 assert.equal(await client.evaluate(`(()=>{const e=${notice},r=e.getBoundingClientRect();return !document.querySelector('.command-shade')&&r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth&&getComputedStyle(e).pointerEvents==='none'&&(innerHeight<360||r.bottom<document.querySelector('[data-transport]').getBoundingClientRect().top);})()`),true);
}
async function capture(name){await delay(100);writeFileSync(resolve(out,`${name}.png`),Buffer.from((await client.send('Page.captureScreenshot',{format:'png'})).data,'base64'));}
async function click(selector){const point=await client.evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(selector)});b.scrollIntoView({block:'nearest'});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);for(const type of ['mousePressed','mouseReleased'])await client.send('Input.dispatchMouseEvent',{type,...point,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});}
async function create(){await client.waitFor('!!document.querySelector("[data-room-entry=create]")');await click('[data-room-entry="create"]');const code='COPY-'+randomUUID().slice(0,8).toUpperCase();await client.evaluate(`(()=>{for(const [selector,value] of [['#join-room-code',${JSON.stringify(code)}],['#join-nickname','Copy test']]){const e=document.querySelector(selector);e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}));}document.querySelector('form').requestSubmit();})()`);await client.waitFor('!!document.querySelector(".room-code-copy")');return code;}
try{
 const server=createServer().listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;await new Promise(r=>server.close(r));Object.assign(process.env,{WEBVIEW2_USER_DATA_FOLDER:resolve(out,`profile-${port}`),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`});
 process.env.SYNCVOICE_NATIVE_FIXTURE_DIR=resolve('test-artifacts/phase2/fixtures');
 session=await launch({target:'app',mode:'private',quiet:true});let page;for(let n=0;n<120&&!page;n++){try{page=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p=>p.type==='page'&&/tauri.localhost/.test(p.url));}catch{}if(!page)await delay(250);}if(!page)throw Error('Owned app unavailable');client=await connectCdp(page.webSocketDebuggerUrl);await client.send('Page.bringToFront');
 await client.evaluate(`(()=>{window.__nativeCopy=navigator.clipboard.writeText.bind(navigator.clipboard);window.__copiedCodes=[];Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:async text=>{await window.__nativeCopy(text);window.__copiedCodes.push(text);}});})()`);
 const firstCode=await create();assert.equal(await state(),'ready');report.initialReady=true;await capture('created-not-copied');
 await click('.room-code-copy');await checkNotice();assert.equal(await state(),'copied');assert.deepEqual(await client.evaluate('window.__copiedCodes'),[firstCode]);report.actualWriteResolved=true;report.visibleWithoutPanel=true;await capture('copy-confirmed');
 await delay(2200);assert.equal(await state(),'ready');assert.equal(await client.evaluate(`!!${notice}`),false);report.resetAfterTwoSeconds=true;await capture('copy-reset');
 await click('button[title="Participants and connection details"]');await client.waitFor('!!document.querySelector("[data-panel=roster]")');assert.equal(await client.evaluate(`!!${notice}`),false);await click('[aria-label="Close panel"]');report.noLateNoticeInParticipants=true;
 // Keyboard and pill must share the same command and reset/rearm behavior.
 for(const type of ['keyDown','keyUp'])await client.send('Input.dispatchKeyEvent',{type,key:'C',code:'KeyC',windowsVirtualKeyCode:67,nativeVirtualKeyCode:67,modifiers:10});await client.waitFor(`document.querySelector('.room-code-copy').dataset.copyState==='copied'`);
 await delay(1200);await click('.room-code-copy');await client.waitFor(`document.querySelector('.room-code-copy').dataset.copyState==='copied'`);await delay(1200);assert.equal(await state(),'copied');await delay(1000);assert.equal(await state(),'ready');report.keyboardAndRepeatedCopies=true;
 await click('.room-code-copy');await client.waitFor(`document.querySelector('.room-code-copy').dataset.copyState==='copied'`);await click('button[title="Leave Room"]');const secondCode=await create();assert.equal(await state(),'ready');report.secondRoomReadyWithoutCopy=true;await capture('new-room-not-copied');
 const writesBefore=await client.evaluate('window.__copiedCodes.length');await client.evaluate(`Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:async()=>{throw new Error('Simulated clipboard denial');}})`);await click('.room-code-copy');await delay(100);assert.equal(await state(),'ready');assert.equal(await client.evaluate(`!!${notice}`),false);assert.equal(await client.evaluate('window.__copiedCodes.length'),writesBefore);report.failedWriteNeverConfirmed=true;
 await client.evaluate(`Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:window.__nativeCopy});window.__TAURI_INTERNALS__.invoke('open_validation_fixture',{name:'h264-aac.mp4'})`);
 await client.evaluate(`[...document.querySelectorAll('.video-viewport button')].find(button=>button.textContent.includes('Select Local Video')).click()`);
 await client.waitFor(`document.querySelector('.app-shell')?.dataset.nativePlayback==='true' && !document.querySelector('[aria-label="Playback position"]')?.disabled && innerHeight<400`,120);
 await click('.room-code-copy');await checkNotice();await capture('copy-native-dock');report.visibleInNativeDock=true;
 report.passed=true;console.log('Clipboard confirmation, expiry, room and panel isolation, and native dock visibility passed');
}catch(error){report.failure=String(error);process.exitCode=1;console.error(String(error));}
finally{if(client){await client.evaluate(`if(window.__nativeCopy)Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:window.__nativeCopy});window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(()=>{});client.close();}await session?.stop();report.artifactSha256=createHash('sha256').update(readFileSync('frontend/src-tauri/target/debug/syncvoice.exe')).digest('hex');writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2));}
