// NOTIFY-001: owned Windows clients/private broker, approval and permission UI.
import assert from 'node:assert/strict';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {launch} from './start.mjs';
import {connectCdp,delay} from './cdp-client.mjs';
const out=resolve('test-artifacts/pre-release/notify-001');mkdirSync(out,{recursive:true});
const report={at:new Date().toISOString(),scope:'Two actual Windows apps/private broker and one pending protocol client. Native paused synthetic fixture checks controls geometry only. No microphone, audible, timing, cross-network or Android acceptance.'};
const sessions=[],clients=[];let owner,guest,pending;
const code='NOTIFY-'+randomUUID().slice(0,8).toUpperCase();
async function app(mode,broker){
 const server=createServer().listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;await new Promise(r=>server.close(r));
 Object.assign(process.env,{SYNCVOICE_NATIVE_FIXTURE_DIR:resolve('test-artifacts/phase2/fixtures'),WEBVIEW2_USER_DATA_FOLDER:resolve(out,`profile-${port}`),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`});
 const session=await launch({target:'app',mode,broker,quiet:true});sessions.push(session);let page;
 for(let n=0;n<120&&!page;n++){try{page=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p=>p.type==='page'&&/tauri.localhost/.test(p.url));}catch{}if(!page)await delay(250);}if(!page)throw Error('Owned WebView unavailable');
 const client=await connectCdp(page.webSocketDebuggerUrl);clients.push(client);await client.waitFor('!!document.querySelector("[data-welcome]")');return {client,endpoint:session.endpoint};
}
async function click(client,selector){await client.send('Page.bringToFront');const p=await client.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing control');e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);for(const type of ['mousePressed','mouseReleased'])await client.send('Input.dispatchMouseEvent',{type,...p,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});}
async function entry(client,intent,nickname){await click(client,`[data-room-entry="${intent}"]`);await client.evaluate(`(()=>{for(const [s,v] of [['#join-room-code',${JSON.stringify(code)}],['#join-nickname',${JSON.stringify(nickname)}]]){const e=document.querySelector(s);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}})()`);}
async function roster(client){if(!await client.evaluate('!!document.querySelector(".command-panel")'))await click(client,'[title="Participants and connection details"]');await client.waitFor(`!!document.querySelector('[aria-label="Room access"]')`);await client.evaluate(`document.querySelector('[aria-label="Room invitation link"]')?.style.setProperty('-webkit-text-security','disc')`);}
async function close(client){if(await client.evaluate('!!document.querySelector(".command-panel")'))await click(client,'[aria-label="Close panel"]');}
async function capture(client,name){await delay(100);writeFileSync(resolve(out,`${name}.png`),Buffer.from((await client.send('Page.captureScreenshot',{format:'png'})).data,'base64'));}
const badge=client=>client.evaluate('!!document.querySelector("[data-pending-approval]")');
const notice=client=>client.evaluate('document.querySelector(".room-notice-message")?.textContent??null');
async function waitNotice(text){await guest.waitFor(`document.querySelector('.room-notice-message')?.textContent.includes(${JSON.stringify(text)})`);}
async function geometry(){return guest.evaluate(`(()=>{const n=document.querySelector('.room-notice'),b=n.querySelector('button'),t=n.querySelector('.room-notice-message'),r=n.getBoundingClientRect(),d=b.getBoundingClientRect(),h=document.querySelector('.theater-header').getBoundingClientRect();return{width:innerWidth,height:innerHeight,notice:{x:r.x,y:r.y,width:r.width,height:r.height},dismiss:{x:d.x,y:d.y,width:d.width,height:d.height},headerBottom:h.bottom,textScrollable:t.scrollHeight>t.clientHeight,overflow:document.documentElement.scrollWidth>innerWidth};})()`);}
function fits(g){assert.equal(g.overflow,false);assert.ok(g.notice.x>=0&&g.notice.x+g.notice.width<=g.width);assert.ok(g.notice.y>=g.headerBottom);assert.ok(g.notice.y+g.notice.height<=g.height);assert.ok(g.dismiss.height>=48&&g.dismiss.y+g.dismiss.height<=g.height);}
try{
 const first=await app('private');owner=first.client;guest=(await app('remote',first.endpoint.httpUrl)).client;
 await entry(owner,'create','Awais');await click(owner,'.entry-form input[type="checkbox"]');await click(owner,'.entry-form button[type="submit"]');await owner.waitFor('!!document.querySelector(".room-code-copy")');
 await entry(guest,'join','Ali');await guest.evaluate(`const d=document.querySelector('.entry-details');d.open=true;d.querySelector('input[type="checkbox"]').click()`);await click(guest,'.entry-form button[type="submit"]');
 await owner.waitFor('!!document.querySelector("[data-pending-approval]")');await capture(owner,'admin-pending');assert.equal(await guest.evaluate('!!document.querySelector(".theater-header")'),false);
 await roster(owner);await click(owner,'[aria-label="Approve Ali"]');await guest.waitFor('!!document.querySelector(".room-code-copy")');await owner.waitFor('!document.querySelector("[data-pending-approval]")');await close(owner);report.approvalArrivalAndDecision=true;
 // A second real approval request remains pending through the role-transfer check.
 pending=new WebSocket(`${first.endpoint.httpUrl.replace(/^http/,'ws')}/ws/${code}?intent=enter&nickname=Waiting%20guest&peer_id=${randomUUID()}`);
 const admitted=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Pending request unavailable')),10000);pending.addEventListener('message',e=>{if(JSON.parse(String(e.data)).type==='ADMISSION_PENDING'){clearTimeout(timer);resolve();}});});
 await once(pending,'open');pending.send(JSON.stringify({type:'ROOM_ENTER',intent:'join',request_access:true}));await admitted;
 await owner.waitFor('!!document.querySelector("[data-pending-approval]")');assert.equal(await badge(guest),false);await capture(guest,'guest-no-badge');report.badgeAdminOnly=true;
 await roster(owner);await click(owner,'[aria-label="Allow chat for Ali"]');await waitNotice('disabled your chat');await capture(guest,'chat-disabled');
 await click(owner,'[aria-label="Allow chat for Ali"]');await waitNotice('enabled your chat');assert.ok(!(await notice(guest)).includes('disabled your chat'));await capture(guest,'chat-enabled');report.undismissedNoticeReplaced=true;
 await click(guest,'[title="Open Chat"]');await click(owner,'[aria-label="Allow Talk for Ali"]');await waitNotice('disabled your Talk');
 await click(guest,'[aria-label="Dismiss room notice"]');assert.equal(await notice(guest),null);await guest.evaluate(`document.querySelector('[title="Close Chat"]').click()`);await guest.waitFor(`!document.querySelector('.app-shell').inert`);report.dismissWithChatOpen=true;
 await guest.send('Emulation.setDeviceMetricsOverride',{width:393,height:852,deviceScaleFactor:1,mobile:false});await click(owner,'[aria-label="Allow Talk for Ali"]');await waitNotice('enabled your Talk');report.narrow=await geometry();fits(report.narrow);await capture(guest,'narrow-notice');await click(guest,'[aria-label="Dismiss room notice"]');await guest.send('Emulation.clearDeviceMetricsOverride');await delay(200);
 // Only paused native source/geometry is exercised; no Play or audio capture occurs.
 await guest.evaluate(`(async()=>{window.__noticeNative=null;await window.__TAURI_INTERNALS__.invoke('plugin:event|listen',{event:'native-playback',target:{kind:'Any'},handler:window.__TAURI_INTERNALS__.transformCallback(e=>{window.__noticeNative=e.payload;})});await window.__TAURI_INTERNALS__.invoke('open_validation_fixture',{name:'h264-aac.mp4'});})()`);
 await guest.send('Page.bringToFront');for(const type of ['keyDown','keyUp'])await guest.send('Input.dispatchKeyEvent',{type,key:'o',code:'KeyO',windowsVirtualKeyCode:79,modifiers:2});await guest.waitFor('window.__noticeNative?.state.ready&&innerHeight<=224');
 const heightBefore=await guest.evaluate('innerHeight');await guest.evaluate('window.__beforeNoticeSession=window.__noticeNative.session');
 await click(owner,'[aria-label="Allow chat for Ali"]');await waitNotice('disabled your chat');report.nativeControls=await geometry();fits(report.nativeControls);assert.equal(report.nativeControls.height,heightBefore);assert.equal(await guest.evaluate('window.__noticeNative.session===window.__beforeNoticeSession&&window.__noticeNative.state.paused'),true);await capture(guest,'native-controls-notice');
 await guest.evaluate(`document.querySelector('.room-notice-message').textContent+=' Synthetic long notification layout fixture.'.repeat(20)`);await delay(100);report.longText=await geometry();fits(report.longText);assert.equal(report.longText.textScrollable,true);await capture(guest,'native-controls-long-notice');await click(guest,'[aria-label="Dismiss room notice"]');assert.equal(await guest.evaluate('innerHeight'),heightBefore);report.nativeGeometryStable=true;
 await click(owner,'[aria-label="Allow chat for Ali"]');await waitNotice('enabled your chat');await click(guest,'[aria-label="Dismiss room notice"]');
 await click(owner,'.admin-member .admin-actions > button:not(.admin-danger)');await click(owner,'.admin-transfer-confirm .admin-primary');await owner.waitFor('!document.querySelector("[data-pending-approval]")');await guest.waitFor('!!document.querySelector("[data-pending-approval]")');await capture(guest,'new-admin-pending');
 await roster(guest);await click(guest,'[aria-label="Decline Waiting guest"]');await guest.waitFor('!document.querySelector("[data-pending-approval]")');await close(guest);report.roleTransferAndPendingClear=true;
 report.passed=true;console.log('Admin-only pending badge, current enable/disable notices, dismissal and native controls geometry passed');
}catch(error){report.failure=String(error);process.exitCode=1;console.error(String(error));}
finally{pending?.close();for(const client of clients){await client.evaluate(`window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(()=>{});client.close();}for(const session of sessions.reverse())await session.stop();report.artifactSha256=createHash('sha256').update(readFileSync('frontend/src-tauri/target/debug/syncvoice.exe')).digest('hex');writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2));}
