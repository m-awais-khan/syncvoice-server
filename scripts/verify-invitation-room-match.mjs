// JOIN-001: two isolated Windows apps; never log or capture invitation capabilities.
import assert from 'node:assert/strict';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {launch} from './start.mjs';
import {connectCdp,delay} from './cdp-client.mjs';
const out=resolve('test-artifacts/pre-release/join-001');mkdirSync(out,{recursive:true});
const report={at:new Date().toISOString(),scope:'Two actual Windows apps/private broker: invitation/code mismatch blocks admission before WebSocket creation. Narrow layout is a Windows preview, not Android. No media/microphone or cross-network acceptance.'};
const sessions=[],clients=[];let owner,guest;
const code='MATCH-'+randomUUID().slice(0,8).toUpperCase(),wrong='WRONG-'+randomUUID().slice(0,8).toUpperCase();
async function app(mode,broker){
 const socket=createServer().listen(0,'127.0.0.1');await once(socket,'listening');const port=socket.address().port;await new Promise(r=>socket.close(r));
 Object.assign(process.env,{WEBVIEW2_USER_DATA_FOLDER:resolve(out,`profile-${port}`),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`});const session=await launch({target:'app',mode,broker,quiet:true});sessions.push(session);let page;
 for(let n=0;n<120&&!page;n++){try{page=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p=>p.type==='page'&&/tauri.localhost/.test(p.url));}catch{}if(!page)await delay(250);}if(!page)throw Error('Owned WebView unavailable');
 const client=await connectCdp(page.webSocketDebuggerUrl);clients.push(client);await client.waitFor('!!document.querySelector("[data-welcome]")');return{client,endpoint:session.endpoint};
}
async function click(client,selector){await client.send('Page.bringToFront');const p=await client.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);for(const type of ['mousePressed','mouseReleased'])await client.send('Input.dispatchMouseEvent',{type,...p,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});}
async function fill(client,selector,value){await client.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input',{bubbles:true}));})()`);}
async function roster(){if(!await owner.evaluate('!!document.querySelector(".command-panel")'))await click(owner,'[title="Participants and connection details"]');await owner.waitFor(`!!document.querySelector('[aria-label="Room invitation link"]')`);await owner.evaluate(`document.querySelector('[aria-label="Room invitation link"]').style.webkitTextSecurity='disc'`);}
async function noApproval(){assert.equal(await owner.evaluate('!!document.querySelector("[data-pending-approval]")'),false);await roster();assert.equal(await owner.evaluate(`document.querySelector('[aria-label="Room access"]').textContent.includes('Join requests (0)')`),true);await click(owner,'[aria-label="Close panel"]');}
async function capture(name){await guest.evaluate(`document.querySelector('[role="alert"]').scrollIntoView({block:'nearest'})`);await delay(100);writeFileSync(resolve(out,`${name}.png`),Buffer.from((await guest.send('Page.captureScreenshot',{format:'png'})).data,'base64'));}
try{
 const first=await app('private');owner=first.client;guest=(await app('remote',first.endpoint.httpUrl)).client;
 await click(owner,'[data-room-entry="create"]');await fill(owner,'#join-room-code',code);await fill(owner,'#join-nickname','Owner');await click(owner,'.entry-privacy input[type="checkbox"]');await click(owner,'.entry-privacy label:nth-child(2) input');await click(owner,'.entry-form button[type="submit"]');await owner.waitFor('!!document.querySelector(".room-code-copy")');await roster();
 const invite=await owner.evaluate(`document.querySelector('[aria-label="Room invitation link"]').value`);await click(owner,'[aria-label="Close panel"]');
 await guest.evaluate(`(()=>{window.__joinSockets=0;const Socket=window.WebSocket;window.WebSocket=class extends Socket{constructor(...args){super(...args);window.__joinSockets++;}};})()`);
 await click(guest,'[data-room-entry="join"]');await fill(guest,'#join-room-code',wrong);await fill(guest,'#join-nickname','Guest');await guest.evaluate(`document.querySelector('.entry-details').open=true`);await fill(guest,'#room-invitation',invite);await guest.evaluate(`document.querySelector('#room-invitation').style.webkitTextSecurity='disc'`);
 for(const request of [false,true]){
   if(request)await click(guest,'.entry-details input[type="checkbox"]');await click(guest,'.entry-form button[type="submit"]');await guest.waitFor(`document.querySelector('[role="alert"]')?.textContent.includes('does not match')`);
   assert.equal(await guest.evaluate('window.__joinSockets'),0);assert.equal(await guest.evaluate(`document.querySelector('#join-room-code').value`),wrong);assert.equal(await guest.evaluate(`document.activeElement?.id`),'join-room-code');await noApproval();
 }
 report.noSocketOrApprovalForMismatch=true;await capture('desktop-mismatch');
 await guest.send('Emulation.setDeviceMetricsOverride',{width:393,height:852,deviceScaleFactor:1,mobile:false});await capture('narrow-mismatch');assert.equal(await guest.evaluate('document.documentElement.scrollWidth>innerWidth'),false);await guest.send('Emulation.clearDeviceMetricsOverride');await delay(200);
 // Missing code-only room still receives the server's normal not-found response.
 await fill(guest,'#room-invitation','');await click(guest,'.entry-form button[type="submit"]');await guest.waitFor(`document.querySelector('[role="alert"]')?.textContent.includes('Room not found')`);assert.equal(await guest.evaluate('window.__joinSockets'),1);await noApproval();await capture('missing-code-room');report.missingRoomStillRejected=true;
 // Correcting the code restores the intended approval path with the same link.
 await fill(guest,'#join-room-code',code);await fill(guest,'#room-invitation',invite);await click(guest,'.entry-form button[type="submit"]');await guest.waitFor(`document.body.innerText.includes('Waiting for admin approval')`);await owner.waitFor('!!document.querySelector("[data-pending-approval]")');await roster();await click(owner,'[aria-label="Approve Guest"]');await guest.waitFor('!!document.querySelector(".room-code-copy")');await owner.waitFor('!document.querySelector("[data-pending-approval]")');report.correctedMatchCanBeApproved=true;await click(owner,'[aria-label="Close panel"]');
 await click(guest,'[title="Leave Room"]');await guest.waitFor('!!document.querySelector("[data-welcome]")');await delay(300);await click(guest,'[data-room-entry="join"]');await fill(guest,'#join-room-code','');await fill(guest,'#join-nickname','Link guest');await guest.evaluate(`document.querySelector('.entry-details').open=true`);await fill(guest,'#room-invitation',invite);await guest.evaluate(`document.querySelector('#room-invitation').style.webkitTextSecurity='disc'`);await click(guest,'.entry-details input[type="checkbox"]');await click(guest,'.entry-form button[type="submit"]');await guest.waitFor(`document.body.innerText.includes('Waiting for admin approval')`);await roster();await click(owner,'[aria-label="Approve Link guest"]');await guest.waitFor('!!document.querySelector(".room-code-copy")');report.invitationOnlyPreserved=true;
 report.passed=true;console.log('Mismatch creates no socket/approval; missing room rejects; corrected and invitation-only joins pass');
}catch(error){report.failure=String(error);if(guest)report.safeFailureState=await guest.evaluate(`({error:document.querySelector('[role="alert"]')?.textContent,codeLength:document.querySelector('#join-room-code')?.value.length,hasInvitation:!!document.querySelector('#room-invitation')?.value,inRoom:!!document.querySelector('.room-code-copy')})`).catch(()=>null);process.exitCode=1;console.error(String(error));}
finally{for(const client of clients){await client.evaluate(`window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(()=>{});client.close();}for(const session of sessions.reverse())await session.stop();report.artifactSha256=createHash('sha256').update(readFileSync('frontend/src-tauri/target/debug/syncvoice.exe')).digest('hex');writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2));}
