// DOCK-001: owned Windows app; width previews and real libmpv controls.
import assert from 'node:assert/strict';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import WebSocket from '../frontend/node_modules/ws/wrapper.mjs';
import {launch} from './start.mjs';
import {connectCdp,delay} from './cdp-client.mjs';
const out=resolve('test-artifacts/pre-release/dock-001/windows');mkdirSync(out,{recursive:true});
const report={at:new Date().toISOString(),scope:'Actual Windows WebView/native libmpv; width overrides are previews, not Android. No audibility, physical latency or cross-network claim.',views:[]};
let session,client;const peers=[];
const reservation=createServer().listen(0,'127.0.0.1');await once(reservation,'listening');const port=reservation.address().port;await new Promise(r=>reservation.close(r));
Object.assign(process.env,{WEBVIEW2_USER_DATA_FOLDER:resolve(out,`profile-${port}`),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`,SYNCVOICE_NATIVE_FIXTURE_DIR:resolve('test-artifacts/phase2/fixtures'),SYNCVOICE_NATIVE_REAL_FILE:JSON.parse(readFileSync('test-artifacts/phase2/real-media/source-metadata.json')).source});
const room=`DOCK-LONG-ROOM-CODE-${randomUUID().replaceAll('-','')}`.toUpperCase();
async function click(selector){await delay(250);await client.send('Page.bringToFront');const point=await client.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing control');e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);for(const type of ['mousePressed','mouseReleased'])await client.send('Input.dispatchMouseEvent',{type,...point,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});}
async function capture(name){await delay(150);writeFileSync(resolve(out,`${name}.png`),Buffer.from((await client.send('Page.captureScreenshot',{format:'png'})).data,'base64'));}
const geometry=()=>client.evaluate(`(()=>{const r=document.querySelector('.transport-surface').getBoundingClientRect();return{width:innerWidth,height:innerHeight,dock:{x:r.x,y:r.y,width:r.width,height:r.height},overflow:document.documentElement.scrollWidth>innerWidth||document.querySelector('.transport-position').scrollWidth>innerWidth,buttons:[...document.querySelectorAll('.transport-surface button')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden').map(e=>{const r=e.getBoundingClientRect();return{title:e.title,x:r.x,y:r.y,w:r.width,h:r.height};})};})()`);
try{
 session=await launch({target:'app',mode:'private',quiet:true});let page;
 for(let n=0;n<120&&!page;n++){try{page=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p=>p.type==='page'&&/tauri.localhost/.test(p.url));}catch{}if(!page)await delay(250);}if(!page)throw Error('Owned WebView unavailable');
 client=await connectCdp(page.webSocketDebuggerUrl);await client.waitFor('!!document.querySelector("[data-welcome]")');
 await click('[data-room-entry="create"]');await client.evaluate(`(()=>{for(const [selector,value] of [['#join-room-code',${JSON.stringify(room)}],['#join-nickname','Dock owner with a long name']]){const e=document.querySelector(selector);e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}));}})()`);await click('.entry-form button[type="submit"]');await client.waitFor('!!document.querySelector("[data-transport]")');
 for(let n=0;n<7;n++){
  const socket=new WebSocket(`${session.endpoint.httpUrl.replace(/^http/,'ws')}/ws/${room}?intent=join&nickname=Guest-${n+1}`);peers.push(socket);
  await new Promise((yes,no)=>{const t=setTimeout(()=>no(Error('Guest welcome timeout')),10000);socket.on('error',no);socket.on('message',data=>{const m=JSON.parse(String(data));if(m.type==='ROOM_WELCOME'){clearTimeout(t);yes();}else if(m.type==='ADMISSION_REJECTED'){clearTimeout(t);no(Error(m.message));}});});
 }
 await client.waitFor('document.querySelector(".participant-button")?.textContent.includes("8")');
 for(const [name,width,height,coarse] of [['desktop',1280,800,false],['wide',1920,1080,false],['medium-preview',900,700,false],['narrow-preview',393,852,true],['landscape-preview',852,393,true]]){
  await client.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  await client.send('Emulation.setEmulatedMedia',{features:[{name:'pointer',value:coarse?'coarse':'fine'},{name:'prefers-reduced-motion',value:'reduce'}]});await delay(200);
  const g=await geometry();report.views.push({name,...g});await capture(name);
  assert.equal(g.overflow,false,`${name} horizontal overflow`);
  assert.ok(g.dock.y>=0&&g.dock.y+g.dock.height<=height,`${name} dock within viewport`);
  assert.ok(g.buttons.every(b=>b.x>=0&&b.x+b.w<=width+1&&b.y>=0&&b.y+b.h<=height+1&&b.w>=44&&b.h>=44),`${name} controls reachable`);
  assert.equal(await client.evaluate(`document.querySelectorAll('button[title="Open Chat"]').length`),1);
 }
 await client.send('Emulation.clearDeviceMetricsOverride');await client.send('Emulation.setEmulatedMedia',{features:[]});await delay(250);
 await click('[title="Participants and connection details"]');await client.waitFor(`!!document.querySelector('[aria-label="Room access"]')`);await capture('participants');await click('[aria-label="Close panel"]');await client.waitFor('!document.querySelector(".command-panel")');
 await click('[title="Open Chat"]');await client.waitFor('!!document.querySelector(".chat-sidebar[role=dialog]")');await click('.chat-sidebar [title="Close Chat"]');await client.waitFor('!document.querySelector(".chat-sidebar")');
 await client.evaluate(`(async()=>{window.__dockNative=null;await window.__TAURI_INTERNALS__.invoke('plugin:event|listen',{event:'native-playback',target:{kind:'Any'},handler:window.__TAURI_INTERNALS__.transformCallback(e=>window.__dockNative=e.payload)});await window.__TAURI_INTERNALS__.invoke('open_validation_fixture',{name:'fmab-real.mkv'});const volume=document.querySelector('[aria-label="Video volume"]');volume.value='0';volume.dispatchEvent(new Event('input',{bubbles:true}));})()`);
 await click('.transport-tools button[title^="Change"]');await client.waitFor('!!document.querySelector(".command-panel")');await click('[data-command="video-open"]');
 await client.waitFor('window.__dockNative?.state.ready',160);const native=await geometry();report.native=native;
 assert.ok(native.height<=160&&native.dock.y>=0&&native.dock.y+native.dock.height<=native.height+1,'Compact native strip contains dock');
 await capture('native-strip');await click('[title="Play"]');await client.waitFor('window.__dockNative?.state.paused===false',160);
 // Synthetic remote guests have no files; local playback still progresses after
 // the existing readiness timeout. Their network state is not media acceptance.
 await client.waitFor('window.__dockNative?.state.position>0.5',160);await click('[title="Pause"]');await client.waitFor('window.__dockNative?.state.paused===true');
 await client.evaluate(`(()=>{const s=document.querySelector('[aria-label="Playback position"]');s.value='600';s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await client.waitFor('Math.abs((window.__dockNative?.state.position??0)-600)<0.4',160);
 const height=native.height;await click('[title="Audio Tracks"]');await client.waitFor('innerHeight>'+height);await click('[aria-label="Close panel"]');await client.waitFor('innerHeight==='+height);
 assert.equal((await geometry()).height,height);report.nativePlayPauseSeekAndOverlayRestore=true;
 report.passed=true;
 if(process.argv.includes('--hold')){writeFileSync(resolve(out,'ready.json'),JSON.stringify({pid:session.children[0].pid,port}));console.log('Owned native room ready for the final screenshot; create continue.json to finish');for(let n=0;n<240&&!existsSync(resolve(out,'continue.json'));n++)await delay(500);}
}catch(error){report.failure=String(error);if(client){await capture('failure');report.safeFailureState=await client.evaluate(`({width:innerWidth,height:innerHeight,dialogs:[...document.querySelectorAll('[role="dialog"]')].map(e=>e.getAttribute('aria-label')),closeChat:(()=>{const e=document.querySelector('[title="Close Chat"]');if(!e)return null;const r=e.getBoundingClientRect();return{rect:{x:r.x,y:r.y,w:r.width,h:r.height},hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.outerHTML.slice(0,300)};})(),nativeReady:window.__dockNative?.state.ready})`).catch(()=>null);}process.exitCode=1;}
finally{
 for(const socket of peers)socket.terminate();
 if(client){await client.evaluate(`window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(()=>{});client.close();}await session?.stop();
 report.artifactSha256=createHash('sha256').update(readFileSync('frontend/src-tauri/target/debug/syncvoice.exe')).digest('hex');writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}
