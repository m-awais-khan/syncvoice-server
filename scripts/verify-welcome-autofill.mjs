// AUTOFILL-001: force Chromium's real autofill CSS state in an isolated Windows WebView.
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {launch} from './start.mjs';
import {connectCdp,delay} from './cdp-client.mjs';
const baseline=process.argv.includes('--baseline'),out=resolve('test-artifacts/pre-release/autofill-001',baseline?'before':'after');mkdirSync(out,{recursive:true});
const report={at:new Date().toISOString(),baseline,scope:'Windows WebView Chromium autofill pseudo-state via CDP, synthetic field values. No real saved-profile selection, personal browser data or Android acceptance.',cases:[]};let client,session;
async function capture(name){await delay(100);writeFileSync(resolve(out,`${name}.png`),Buffer.from((await client.send('Page.captureScreenshot',{format:'png'})).data,'base64'));}
const state=()=>client.evaluate(`(()=>{const e=document.querySelector('#join-nickname'),s=getComputedStyle(e),r=e.getBoundingClientRect();return{autofill:e.matches(':autofill'),background:s.backgroundColor,fill:s.webkitTextFillColor,shadow:s.boxShadow,caret:s.caretColor,outline:s.outlineColor,outlineWidth:s.outlineWidth,value:e.value,autocomplete:e.autocomplete,overflow:document.documentElement.scrollWidth>innerWidth,width:r.width,height:r.height};})()`);
try{
 const socket=createServer().listen(0,'127.0.0.1');await once(socket,'listening');const port=socket.address().port;await new Promise(r=>socket.close(r));
 Object.assign(process.env,{WEBVIEW2_USER_DATA_FOLDER:resolve(out,`profile-${port}`),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`});session=await launch({target:'app',mode:'remote',quiet:true});let page;
 for(let n=0;n<120&&!page;n++){try{page=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p=>p.type==='page'&&/tauri.localhost/.test(p.url));}catch{}if(!page)await delay(250);}if(!page)throw Error('Owned WebView unavailable');
 client=await connectCdp(page.webSocketDebuggerUrl);await client.send('Page.bringToFront');await client.waitFor('!!document.querySelector("[data-room-entry=create]")');
 await client.evaluate(`(()=>{document.querySelector('[data-room-entry="create"]').click();const e=document.querySelector('#join-nickname');e.value='Autofill test';e.dispatchEvent(new Event('input',{bubbles:true}));})()`);await client.evaluate('document.fonts.ready');
 await client.send('DOM.enable');await client.send('CSS.enable');const {root}=await client.send('DOM.getDocument');const {nodeId}=await client.send('DOM.querySelector',{nodeId:root.nodeId,selector:'#join-nickname'});
 report.normal=await state();await client.send('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:['autofill']});report.forced=await state();
 assert.equal(report.forced.autofill,true,'Chromium did not enter the autofill pseudo-state');
 for(const [name,width,height] of [['desktop',1280,800],['narrow-preview',393,852]]){
   await client.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await client.evaluate(`document.querySelector('#join-nickname').scrollIntoView({block:'center'})`);await delay(100);
   const s=await state();report.cases.push({name,...s});await capture(name);
   if(!baseline){assert.equal(s.fill,'rgb(245, 242, 235)');assert.equal(s.caret,'rgb(245, 158, 11)');assert.ok(s.shadow.includes('rgb(24, 25, 30)')&&s.shadow.includes('inset'));assert.equal(s.value,'Autofill test');assert.equal(s.autocomplete,'nickname');assert.equal(s.overflow,false);assert.equal(s.height,48);}
 }
 if(!baseline){
   await client.evaluate(`document.querySelector('#join-nickname').focus()`);await client.send('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:['autofill','focus','focus-visible']});const focused=await state();assert.equal(focused.outline,'rgb(245, 158, 11)');assert.equal(focused.outlineWidth,'2px');report.focused=focused;await capture('focused');
   await client.send('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:[]});await client.evaluate(`(()=>{const e=document.querySelector('#join-nickname');e.focus();e.value='Edited nickname';e.dispatchEvent(new Event('input',{bubbles:true}));e.blur();})()`);report.edited=await state();assert.equal(report.edited.background,'rgb(24, 25, 30)');assert.equal(report.edited.value,'Edited nickname');report.passed=true;
 }else report.reproduced=report.forced.background!==report.normal.background;
 console.log(baseline?'Captured Chromium autofill baseline':'Autofill dark paint, text, caret, focus, retained value and normal editing passed');
}catch(error){report.failure=String(error);process.exitCode=1;console.error(String(error));}
finally{if(client){await client.evaluate(`window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(()=>{});client.close();}await session?.stop();report.artifactSha256=createHash('sha256').update(readFileSync('frontend/src-tauri/target/debug/syncvoice.exe')).digest('hex');writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2));}
