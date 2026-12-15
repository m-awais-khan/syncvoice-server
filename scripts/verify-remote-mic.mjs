// MIC-001: two owned Windows apps, private broker, synthetic microphone only.
import assert from 'node:assert/strict';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {launch} from './start.mjs';
import {connectCdp,delay} from './cdp-client.mjs';
const out=resolve('test-artifacts/pre-release/mic-001');mkdirSync(out,{recursive:true});
const sessions=[],clients=[];
const report={at:new Date().toISOString(),scope:'Two actual Windows Tauri apps and a private broker, synthetic Chromium microphone. No physical audio, mobile, public-network or latency acceptance.',checks:[]};
const code='MIC-'+randomUUID().slice(0,8).toUpperCase();
async function app(mode,broker){
 const s=createServer().listen(0,'127.0.0.1');await once(s,'listening');const port=s.address().port;await new Promise(r=>s.close(r));
 Object.assign(process.env,{WEBVIEW2_USER_DATA_FOLDER:resolve(out,`profile-${port}`),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1 --use-fake-device-for-media-stream --use-fake-ui-for-media-stream`});
 const session=await launch({target:'app',mode,broker,quiet:true});sessions.push(session);let page;
 for(let n=0;n<120&&!page;n++){try{page=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p=>p.type==='page'&&/tauri.localhost/.test(p.url));}catch{}if(!page)await delay(250);}if(!page)throw Error('Owned WebView unavailable');
 const c=await connectCdp(page.webSocketDebuggerUrl);clients.push(c);await c.waitFor('!!document.querySelector("[data-welcome]")');
 await c.evaluate(`(()=>{const Native=window.RTCPeerConnection;window.__micDcs=[];window.RTCPeerConnection=class extends Native{constructor(...args){super(...args);this.addEventListener('datachannel',e=>window.__micDcs.push(e.channel));}createDataChannel(...args){const dc=super.createDataChannel(...args);window.__micDcs.push(dc);return dc;}};})()`);
 return {client:c,endpoint:session.endpoint};
}
async function click(c,selector){await c.send('Page.bringToFront');await delay(150);const p=await c.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing control');const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);for(const type of ['mousePressed','mouseReleased'])await c.send('Input.dispatchMouseEvent',{type,...p,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});}
async function join(c,intent,nickname){await click(c,`[data-room-entry="${intent}"]`);await c.evaluate(`(()=>{for(const [s,v] of [['#join-room-code',${JSON.stringify(code)}],['#join-nickname',${JSON.stringify(nickname)}]]){const e=document.querySelector(s);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}document.querySelector('.entry-form').requestSubmit();})()`);await c.waitFor('!!document.querySelector("[data-transport]")');}
const remoteState=(c,value)=>c.waitFor(`document.querySelector('.remote-avatar')?.dataset.micState===${JSON.stringify(value)}`);
const talkSelector='button[title^="Hold to Talk"],button[title="Release / click to Mute"]';
async function talk(c){await click(c,talkSelector);await c.waitFor(`!!document.querySelector('button[title="Release / click to Mute"]')`);}
async function capture(c,name){await delay(200);writeFileSync(resolve(out,name+'.png'),Buffer.from((await c.send('Page.captureScreenshot',{format:'png'})).data,'base64'));}
try{
 const first=await app('private');const a=first.client,b=(await app('remote',first.endpoint.httpUrl)).client;
 await join(a,'create','Alice');await join(b,'join','Bob');await remoteState(a,'muted');await remoteState(b,'muted');
 assert.equal(await a.evaluate(`document.querySelector('.remote-avatar').title`),'Bob');await capture(a,'muted');
 report.checks.push('Both peers show the remote muted badge without loading a video');
 await a.waitFor('window.__micDcs.some(d=>d.readyState==="open")',160);await b.waitFor('window.__micDcs.some(d=>d.readyState==="open")',160);
 await talk(a);await remoteState(b,'open');await capture(b,'open');await click(a,talkSelector);await remoteState(b,'muted');
 report.checks.push('Real DataChannel: synthetic capture start removes remote badge; stop restores it');
 await talk(b);await remoteState(a,'open');await click(b,talkSelector);await remoteState(a,'muted');report.checks.push('Both directions update');
 await a.evaluate('window.__micDcs.forEach(d=>d.close())');await b.waitFor('window.__micDcs.every(d=>d.readyState!=="open")');
 await talk(a);await remoteState(b,'open');await capture(b,'fallback-open');await click(a,talkSelector);await remoteState(b,'muted');
 report.checks.push('Closed DataChannels: existing targeted WebSocket fallback still updates capture badges');
 await b.send('Emulation.setDeviceMetricsOverride',{width:852,height:393,deviceScaleFactor:1,mobile:false});await capture(b,'narrow-windows');
 assert.equal(await b.evaluate('document.documentElement.scrollWidth>innerWidth'),false);report.checks.push('Narrow Windows preview retains visible remote badge and no horizontal overflow');
 report.passed=true;
}catch(error){report.failure=String(error);process.exitCode=1;}
finally{for(const c of clients){await c.evaluate(`window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(()=>{});c.close();}for(const s of sessions.reverse())await s.stop();report.artifactSha256=createHash('sha256').update(readFileSync('frontend/src-tauri/target/debug/syncvoice.exe')).digest('hex');writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
