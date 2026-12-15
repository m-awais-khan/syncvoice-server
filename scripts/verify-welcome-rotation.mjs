// ROT-001: trusted mouse/Space activation, keeping focus on the rotation button.
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {launch} from './start.mjs';
import {connectCdp,delay} from './cdp-client.mjs';
const out=resolve('test-artifacts/pre-release/rot-001');mkdirSync(out,{recursive:true});
const report={at:new Date().toISOString(),scope:'Actual Windows welcome image rotation only. No video/media change or acceptance.',checks:[]};
let client,session;
const state=()=>client.evaluate(`(()=>{const button=document.querySelector('.welcome-scene-toggle');return {scene:document.querySelector('.welcome-scene-choice[aria-pressed="true"]').getAttribute('aria-label'),control:button.getAttribute('aria-label'),focused:document.activeElement===button,hovered:document.querySelector('[data-welcome-art]').matches(':hover')};})()`);
async function screenshot(name){await delay(450);writeFileSync(resolve(out,`${name}.png`),Buffer.from((await client.send('Page.captureScreenshot',{format:'png'})).data,'base64'));}
async function mouse(){const point=await client.evaluate(`(()=>{const r=document.querySelector('.welcome-scene-toggle').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);for(const type of ['mouseMoved','mousePressed','mouseReleased'])await client.send('Input.dispatchMouseEvent',{type,...point,...(type==='mouseMoved'?{buttons:0}:{button:'left',buttons:type==='mousePressed'?1:0,clickCount:1})});}
async function space(){for(const type of ['keyDown','keyUp'])await client.send('Input.dispatchKeyEvent',{type,key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32});}
try{
 const server=createServer().listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;await new Promise(r=>server.close(r));
 Object.assign(process.env,{WEBVIEW2_USER_DATA_FOLDER:resolve(out,`profile-${port}`),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`});
 session=await launch({target:'app',mode:'private',quiet:true});let page;
 for(let n=0;n<100&&!page;n++){try{page=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p=>p.type==='page'&&/tauri.localhost/.test(p.url));}catch{}if(!page)await delay(250);}if(!page)throw Error('Owned app WebView unavailable');
 client=await connectCdp(page.webSocketDebuggerUrl);await client.waitFor('!!document.querySelector(".welcome-scene-toggle")');await client.evaluate('document.fonts.ready');
 await client.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});await client.send('Page.bringToFront');
 for(const [name,activate] of [['mouse',mouse],['keyboard-space',space]]){
  if(name==='keyboard-space')await client.evaluate(`(()=>{const b=document.querySelector('.welcome-scene-toggle');b.blur();b.focus();})()`);
  await activate();const paused=await state();assert.equal(paused.control,'Resume scene rotation');assert.equal(paused.focused,true);
  await delay(8500);assert.equal((await state()).scene,paused.scene,'Pause must survive a full rotation interval');await screenshot(`${name}-paused`);
  await activate();assert.equal((await state()).control,'Pause scene rotation');await delay(8500);
  const resumed=await state();assert.notEqual(resumed.scene,paused.scene,'Explicit Resume must advance while focus remains on the button');assert.equal(resumed.focused,true);
  await screenshot(`${name}-resumed`);report.checks.push({input:name,paused,resumed});console.log(`${name}: Pause holds, Resume advances with focus retained`);
 }
 report.passed=true;
}catch(error){report.failure=String(error);process.exitCode=1;console.error(String(error));}
finally{
 if(client){await client.evaluate(`window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(()=>{});client.close();}await session?.stop();
 report.artifactSha256=createHash('sha256').update(readFileSync('frontend/src-tauri/target/debug/syncvoice.exe')).digest('hex');
 writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2));
}
