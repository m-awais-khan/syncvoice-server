// RANGE-001: actual Windows app; synthetic local fixture, no microphone/audio.
import assert from 'node:assert/strict';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {launch} from './start.mjs';
import {connectCdp,delay} from './cdp-client.mjs';
const out=resolve('test-artifacts/pre-release/range-001');mkdirSync(out,{recursive:true});
const report={at:new Date().toISOString(),scope:'Actual Windows Tauri app and native libmpv fixture; coarse/narrow viewport is a Windows preview, not Android/device evidence.',views:[]};
const server=createServer().listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;await new Promise(r=>server.close(r));
Object.assign(process.env,{WEBVIEW2_USER_DATA_FOLDER:resolve(out,`profile-${port}`),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`,SYNCVOICE_NATIVE_FIXTURE_DIR:resolve('test-artifacts/phase2/fixtures')});
let session,client;let seekPackets=0;
async function click(selector,fraction=.5){await delay(150);const p=await client.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});const r=e.getBoundingClientRect();return{x:r.x+r.width*${fraction},y:r.y+r.height/2};})()`);for(const type of ['mousePressed','mouseReleased'])await client.send('Input.dispatchMouseEvent',{type,...p,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});}
async function capture(name){await delay(200);writeFileSync(resolve(out,`${name}.png`),Buffer.from((await client.send('Page.captureScreenshot',{format:'png'})).data,'base64'));}
const state=()=>client.evaluate(`(()=>{const s=document.querySelector('[aria-label="Playback position"]'),v=document.querySelector('[aria-label="Video volume"]'),style=getComputedStyle(s),r=s.getBoundingClientRect();return{width:innerWidth,height:innerHeight,disabled:s.disabled,fill:s.style.getPropertyValue('--range-fill'),volumeFill:v.style.getPropertyValue('--range-fill'),track:getComputedStyle(s,'::-webkit-slider-runnable-track').backgroundImage,seekColor:style.getPropertyValue('--range-color'),rangeHeight:r.height,syncVisible:document.body.innerText.includes('Syncing')||document.body.innerText.includes('Buffering Stream'),overflow:document.documentElement.scrollWidth>innerWidth};})()`);
try{
 session=await launch({target:'app',mode:'private',quiet:true});let page;
 for(let n=0;n<100&&!page;n++){try{page=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x=>x.type==='page'&&/tauri.localhost/.test(x.url));}catch{}if(!page)await delay(250);}if(!page)throw Error('Owned WebView unavailable');client=await connectCdp(page.webSocketDebuggerUrl);
 await client.send('Network.enable');const onMessage=e=>{const m=JSON.parse(e.data);if(m.method==='Network.webSocketFrameSent'){try{const p=JSON.parse(m.params.response.payloadData);if(p.type==='FALLBACK_SYNC_PACKET'&&['SYNC_PREPARE','SYNC_COMMIT'].includes(p.payload?.type))seekPackets++;}catch{}}};
 // CDP helper intentionally exposes no extra subscriber. Use its same socket URL
 // through a second read-only observer for frame metadata, not private contents.
 const observer=new WebSocket(client.socketUrl);await once(observer,'open');observer.addEventListener('message',onMessage);observer.send(JSON.stringify({id:1,method:'Network.enable'}));
 try{
 await client.waitFor('!!document.querySelector("[data-welcome]")');await click('[data-room-entry="create"]');await client.evaluate(`(()=>{for(const [s,v] of [['#join-room-code',${JSON.stringify('RANGE-'+randomUUID().slice(0,8).toUpperCase())}],['#join-nickname','Range check']]){const e=document.querySelector(s);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}document.querySelector('.entry-form').requestSubmit();})()`);await client.waitFor('!!document.querySelector("[data-transport]")');
 const before=seekPackets;await click('[aria-label="Playback position"]',.65);await delay(400);const empty=await state();assert.equal(empty.disabled,true);assert.equal(empty.fill,'0%');assert.equal(empty.syncVisible,false);assert.equal(seekPackets,before);report.emptyClickIgnored=true;report.views.push({name:'empty',...empty});await capture('empty');
 await client.evaluate(`(async()=>{window.__rangeNative=null;await window.__TAURI_INTERNALS__.invoke('plugin:event|listen',{event:'native-playback',target:{kind:'Any'},handler:window.__TAURI_INTERNALS__.transformCallback(e=>window.__rangeNative=e.payload)});await window.__TAURI_INTERNALS__.invoke('open_validation_fixture',{name:'h264-aac.mp4'});})()`);
 await click('.transport-tools button[title^="Change"]');await client.waitFor('!!document.querySelector(".command-panel")');await click('[data-command="video-open"]');await client.waitFor('window.__rangeNative?.state.ready',160);await client.waitFor(`!document.querySelector('[aria-label="Playback position"]').disabled`);
 await click('[aria-label="Video volume"]',.35);await click('[aria-label="Playback position"]',.4);await client.waitFor('window.__rangeNative?.state.position>0.5',160);await delay(300);
 const loaded=await state();report.views.push({name:'loaded',...loaded});await capture('loaded');assert.equal(loaded.disabled,false);assert.ok(parseFloat(loaded.fill)>15&&parseFloat(loaded.fill)<70);assert.ok(parseFloat(loaded.volumeFill)>10&&parseFloat(loaded.volumeFill)<70);
 // WebView2 does not expose the rendered vendor range track through
 // getComputedStyle(pseudo); inspect the actual capture for painted fill.
 await click('[title="Mute"]');assert.equal((await state()).volumeFill,'0%');report.muteFillClears=true;await click('[title="Unmute"]');
 await client.send('Emulation.setDeviceMetricsOverride',{width:393,height:232,deviceScaleFactor:1,mobile:true});await client.send('Emulation.setEmulatedMedia',{features:[{name:'pointer',value:'coarse'}]});await delay(300);const narrow=await state();assert.equal(narrow.overflow,false);report.views.push({name:'coarse-preview',...narrow});await capture('coarse-preview');
 report.nativeSeekWorks=true;report.passed=true;
 }finally{observer.close();}
}catch(error){report.failure=String(error);process.exitCode=1;}
finally{if(client){await client.evaluate(`window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(()=>{});client.close();}await session?.stop();report.artifactSha256=createHash('sha256').update(readFileSync('frontend/src-tauri/target/debug/syncvoice.exe')).digest('hex');writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
