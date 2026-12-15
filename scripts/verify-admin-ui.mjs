// ADMIN-001: two owned Windows apps and a private broker; no media or microphone capture.
import assert from 'node:assert/strict';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {launch} from './start.mjs';
import {connectCdp,delay} from './cdp-client.mjs';
const out=resolve('test-artifacts/pre-release/admin-001');mkdirSync(out,{recursive:true});
const report={at:new Date().toISOString(),scope:'Actual two Windows apps, local private broker, real membership/permissions/transfer/removal. Viewport overrides are Windows layout previews; no Android, media, microphone or cross-network acceptance.',cases:[]};
const sessions=[],clients=[];let owner,guest;
const code='ADMIN-'+randomUUID().slice(0,8).toUpperCase();
async function app(mode,broker){
 const socket=createServer().listen(0,'127.0.0.1');await once(socket,'listening');const port=socket.address().port;await new Promise(r=>socket.close(r));
 Object.assign(process.env,{WEBVIEW2_USER_DATA_FOLDER:resolve(out,`profile-${port}`),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`});
 const session=await launch({target:'app',mode,broker,quiet:true});sessions.push(session);let page;
 for(let n=0;n<120&&!page;n++){try{page=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p=>p.type==='page'&&/tauri.localhost/.test(p.url));}catch{}if(!page)await delay(250);}if(!page)throw Error('Owned WebView unavailable');
 const client=await connectCdp(page.webSocketDebuggerUrl);clients.push(client);await client.waitFor('!!document.querySelector("[data-welcome]")');await client.evaluate('document.fonts.ready');return {client,endpoint:session.endpoint};
}
async function click(client,selector){await client.send('Page.bringToFront');const p=await client.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing control');e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);for(const type of ['mousePressed','mouseReleased'])await client.send('Input.dispatchMouseEvent',{type,...p,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});}
async function join(client,intent,nickname){await click(client,`[data-room-entry="${intent}"]`);await client.evaluate(`(()=>{for(const [selector,value] of [['#join-room-code',${JSON.stringify(code)}],['#join-nickname',${JSON.stringify(nickname)}]]){const e=document.querySelector(selector);e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}));}})()`);await click(client,'.entry-form button[type="submit"]');await client.waitFor('!!document.querySelector(".room-code-copy")');}
async function roster(client){if(!await client.evaluate('!!document.querySelector(".command-panel")'))await click(client,'[title="Participants and connection details"]');await client.waitFor(`!!document.querySelector('[aria-label="Room access"]')`);await client.evaluate(`document.querySelector('[aria-label="Room invitation link"]')?.style.setProperty('-webkit-text-security','disc')`);}
async function close(client){if(await client.evaluate('!!document.querySelector(".command-panel")'))await click(client,'[aria-label="Close panel"]');}
async function capture(name){await delay(100);writeFileSync(resolve(out,`${name}.png`),Buffer.from((await owner.send('Page.captureScreenshot',{format:'png'})).data,'base64'));}
async function permissionsVisible(){await owner.evaluate(`document.querySelector('.admin-member').scrollIntoView({block:'center'})`);await delay(100);}
const transferButton='.admin-member .admin-actions > button:not(.admin-danger)';
try{
 const first=await app('private');owner=first.client;guest=(await app('remote',first.endpoint.httpUrl)).client;
 await join(owner,'create','Awais');await join(guest,'join','Ali');await roster(owner);await owner.waitFor('!!document.querySelector(".admin-member")');
 for(const [name,width,height] of [['desktop',1280,800],['intermediate-preview',829,724],['short-desktop',1024,600],['narrow-preview',393,852]]){
   await owner.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await permissionsVisible();
   const g=await owner.evaluate(`(()=>{const e=document.querySelector('.admin-member'),r=e.getBoundingClientRect(),targets=[...e.querySelectorAll('.permission-control,button')].map(x=>{const r=x.getBoundingClientRect();return{width:r.width,height:r.height};});return{width:innerWidth,height:innerHeight,overflow:document.documentElement.scrollWidth>innerWidth,memberOverflow:e.scrollWidth>e.clientWidth,targets};})()`);
   report.cases.push({name,...g});assert.equal(g.overflow,false);assert.equal(g.memberOverflow,false);assert.ok(g.targets.every(t=>t.height>=48&&t.width>=48));await capture(`${name}-permissions`);
   await click(owner,transferButton);await owner.waitFor('!!document.querySelector(".admin-transfer-confirm")');await delay(50);
   assert.equal(await owner.evaluate(`document.activeElement?.getAttribute('aria-label')`),'Cancel transfer');
   assert.equal(await owner.evaluate(`!!document.querySelector('.admin-member .admin-danger')`),false);
   await owner.evaluate(`document.querySelector('.admin-transfer-confirm').scrollIntoView({block:'center'})`);await delay(100);await capture(`${name}-confirmation`);
   await click(owner,'[aria-label="Cancel transfer"]');await owner.waitFor('!document.querySelector(".admin-transfer-confirm")');
   assert.equal(await owner.evaluate(`document.activeElement?.textContent.trim()`),'Transfer admin');report.cases.at(-1).confirmationCancelFocus=true;
 }
 await owner.send('Emulation.clearDeviceMetricsOverride');await permissionsVisible();
 await click(owner,'[aria-label="Allow Talk for Ali"]');await guest.waitFor(`document.querySelector('button[title^="Hold to Talk"]')?.disabled===true`);
 await owner.waitFor(`document.querySelectorAll('.permission-state')[0].textContent==='Blocked'`);await click(owner,'[aria-label="Allow chat for Ali"]');
 await click(guest,'button[title="Open Chat"]');await guest.waitFor(`document.querySelector('[aria-label="Chat message"]')?.disabled===true`);await owner.waitFor(`document.querySelectorAll('.permission-state')[1].textContent==='Blocked'`);await capture('permissions-blocked');
 await click(owner,'[aria-label="Allow Talk for Ali"]');await click(owner,'[aria-label="Allow chat for Ali"]');await guest.waitFor(`document.querySelector('button[title^="Hold to Talk"]')?.disabled===false&&document.querySelector('[aria-label="Chat message"]')?.disabled===false`);report.permissionRoundTrip=true;
 // Keyboard activation of a native checkbox still reaches the real permission path.
 await owner.send('Page.bringToFront');await owner.evaluate(`document.querySelector('[aria-label="Allow Talk for Ali"]').focus()`);for(const type of ['keyDown','keyUp'])await owner.send('Input.dispatchKeyEvent',{type,key:' ',code:'Space',windowsVirtualKeyCode:32});
 await guest.waitFor(`document.querySelector('button[title^="Hold to Talk"]')?.disabled===true`);await click(owner,'[aria-label="Allow Talk for Ali"]');report.keyboardPermission=true;
 await click(owner,transferButton);await click(owner,'.admin-transfer-confirm .admin-primary');await owner.waitFor('!document.querySelector(".admin-member")');
 await guest.evaluate(`document.querySelector('[title="Close Chat"]')?.click()`);await roster(guest);await guest.waitFor(`document.querySelector('[aria-label="Room access"]').textContent.includes('You are the admin')`);report.realTransfer=true;
 await click(guest,'[aria-label="Remove Awais"]');await owner.waitFor('!!document.querySelector("[data-welcome]")');report.realRemoval=true;
 report.passed=true;console.log('Permission click/keyboard round trips, confirm/cancel/focus, real transfer/removal and viewport checks passed');
}catch(error){report.failure=String(error);process.exitCode=1;console.error(String(error));}
finally{
 for(const client of clients){await client.evaluate(`window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(()=>{});client.close();}
 for(const session of sessions.reverse())await session.stop();report.artifactSha256=createHash('sha256').update(readFileSync('frontend/src-tauri/target/debug/syncvoice.exe')).digest('hex');writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2));
}
