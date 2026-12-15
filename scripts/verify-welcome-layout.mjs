// LAYOUT-001: actual Windows geometry; narrow views are previews, not Android evidence.
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {launch} from './start.mjs';
import {connectCdp,delay} from './cdp-client.mjs';
const baseline=process.argv.includes('--baseline'),out=resolve('test-artifacts/pre-release/layout-001',baseline?'before':'after');mkdirSync(out,{recursive:true});
const report={at:new Date().toISOString(),scope:'Actual Windows welcome disclosure/scroll geometry. Narrow views are Windows width previews only.',baseline,cases:[]};let client,session;
async function capture(name){await delay(250);writeFileSync(resolve(out,`${name}.png`),Buffer.from((await client.send('Page.captureScreenshot',{format:'png'})).data,'base64'));}
const geometry=()=>client.evaluate(`(()=>{const rect=s=>{const e=document.querySelector(s),r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scrollHeight:e.scrollHeight,clientHeight:e.clientHeight,scrollTop:e.scrollTop};};const task=rect('.welcome-task'),field=rect('#join-room-code');return {art:rect('.welcome-art'),frame:rect('.welcome-scene-frame'),brand:rect('.welcome-brand'),task,welcome:rect('.welcome'),fieldLeftInset:field.x-task.x,fieldRightInset:task.x+task.width-field.x-field.width,overflow:document.documentElement.scrollWidth>innerWidth};})()`);
async function disclosures(open){await client.evaluate(`document.querySelectorAll('.entry-details').forEach(d=>d.open=${open})`);await delay(100);}
try{
 const server=createServer().listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;await new Promise(r=>server.close(r));
 Object.assign(process.env,{WEBVIEW2_USER_DATA_FOLDER:resolve(out,`profile-${port}`),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`});
 session=await launch({target:'app',mode:'private',quiet:true});let page;
 for(let n=0;n<120&&!page;n++){try{page=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p=>p.type==='page'&&/tauri.localhost/.test(p.url));}catch{}if(!page)await delay(250);}if(!page)throw Error('Owned WebView unavailable');
 client=await connectCdp(page.webSocketDebuggerUrl);await client.waitFor('!!document.querySelector("[data-welcome]")');
 await client.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await client.evaluate('document.fonts.ready');
 // Deterministic optional microphone picker; no capture/device permission is requested.
 await client.send('Page.addScriptToEvaluateOnNewDocument',{source:`Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{enumerateDevices:async()=>[{kind:'audioinput',deviceId:'layout-test',label:'Layout test microphone'}]}})`});
 await client.send('Page.reload');await client.waitFor('!!document.querySelector("[data-welcome]")');await client.evaluate('document.fonts.ready');
 await client.evaluate(`document.querySelector('[data-room-entry="join"]').click()`);
 await client.waitFor(`!!document.querySelector('#join-microphone')`);report.microphoneDeviceList='Deterministic enumerateDevices fixture; actual production disclosure, no microphone capture.';
 for(const [name,width,height] of [['desktop',1280,800],['short-desktop',1024,600]]){
  await client.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await disclosures(false);await client.evaluate(`document.querySelector('.welcome').scrollTop=0;document.querySelector('.welcome-task').scrollTop=0`);
  const collapsed=await geometry();await capture(`${name}-collapsed`);await disclosures(true);const expanded=await geometry();await capture(`${name}-expanded`);
  await client.evaluate(`for(const selector of ['.welcome','.welcome-task']){const e=document.querySelector(selector);e.scrollTop=e.scrollHeight;}`);const scrolled=await geometry();await capture(`${name}-scrolled`);
  report.cases.push({name,collapsed,expanded,scrolled});
  if(!baseline){for(const g of [expanded,scrolled]){assert.ok(Math.abs(g.frame.y-collapsed.frame.y)<1,'Artwork moved vertically');assert.ok(Math.abs(g.frame.x-collapsed.frame.x)<1,'Artwork moved horizontally');assert.ok(Math.abs(g.frame.width-collapsed.frame.width)<1,'Artwork width shifted with scrollbar');assert.ok(Math.abs(g.frame.height-collapsed.frame.height)<1,'Artwork height changed');assert.equal(g.overflow,false);assert.ok(g.frame.y+g.frame.height<=height,'Artwork extends below window');assert.ok(g.fieldLeftInset>=5&&g.fieldRightInset>=5,'Focus outline clips at scrollport edge');}assert.ok(scrolled.task.scrollTop>0,'Form did not scroll independently');}
  await client.evaluate(`document.querySelector('.welcome').scrollTop=0;document.querySelector('.welcome-task').scrollTop=0`);
 }
 await client.send('Emulation.setDeviceMetricsOverride',{width:393,height:852,deviceScaleFactor:1,mobile:true});await disclosures(true);await client.evaluate(`document.querySelector('.welcome').scrollTop=0`);
 report.narrow=await client.evaluate(`({artHidden:getComputedStyle(document.querySelector('.welcome-art')).display==='none',overflow:document.documentElement.scrollWidth>innerWidth,scrollable:document.querySelector('.welcome').scrollHeight>document.querySelector('.welcome').clientHeight})`);assert.equal(report.narrow.artHidden,true);assert.equal(report.narrow.overflow,false);await capture('narrow-expanded-preview');
 await client.evaluate(`document.querySelector('.welcome').scrollTop=document.querySelector('.welcome').scrollHeight`);await capture('narrow-scrolled-preview');report.passed=true;console.log(JSON.stringify({baseline,passed:true,artY:report.cases.map(c=>({name:c.name,collapsed:c.collapsed.frame.y,expanded:c.expanded.frame.y,scrolled:c.scrolled.frame.y})),narrow:report.narrow}));
}catch(error){report.failure=String(error);process.exitCode=1;console.error(String(error));}
finally{if(client){await client.evaluate(`window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(()=>{});client.close();}await session?.stop();report.artifactSha256=createHash('sha256').update(readFileSync('frontend/src-tauri/target/debug/syncvoice.exe')).digest('hex');writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2));}
