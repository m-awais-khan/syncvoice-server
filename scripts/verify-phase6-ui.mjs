// Owned Windows WebView captures. Narrow views are labeled previews, never Android proof.
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {launch} from './start.mjs';
import {connectCdp,delay} from './cdp-client.mjs';
const out=resolve('.impeccable/review');mkdirSync(out,{recursive:true});
const server=createServer().listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;await new Promise(r=>server.close(r));
Object.assign(process.env,{WEBVIEW2_USER_DATA_FOLDER:resolve('test-artifacts/phase6',`ui-profile-${port}`),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`});
let session,client;const report={scope:'Actual Windows app; narrow viewport captures are layout previews only, not Android.'};
async function capture(name){await delay(250);const shot=await client.send('Page.captureScreenshot',{format:'png'});writeFileSync(resolve(out,`${name}.png`),Buffer.from(shot.data,'base64'));}
async function entry(mode){await client.evaluate(`document.querySelector('button[data-room-entry="${mode}"]').click()`);}
try{
 session=await launch({target:'app',mode:'private',quiet:true});let page;
 for(let n=0;n<100&&!page;n++){try{page=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t=>t.type==='page');}catch{}if(!page)await delay(250);}
 client=await connectCdp(page.webSocketDebuggerUrl);await client.waitFor('!!document.querySelector("[data-welcome]")');
 await client.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await client.evaluate('document.fonts.ready');
 await capture('desktop');await entry('create');await client.evaluate(`(()=>{const input=document.querySelector('#join-nickname');input.value='Awais';input.dispatchEvent(new Event('input',{bubbles:true}));[...document.querySelectorAll('label')].find(l=>l.textContent.trim()==='Private room').querySelector('input').click();})()`);await capture('desktop-entry');
 await client.send('Emulation.setDeviceMetricsOverride',{width:393,height:852,deviceScaleFactor:1,mobile:true});await client.evaluate(`document.querySelector('.welcome').scrollTop=0`);await capture('phone-entry-preview');
 await client.evaluate(`document.querySelector('.welcome-back').click()`);await capture('phone-preview');
 report.viewport=await client.evaluate(`({width:innerWidth,height:innerHeight,overflow:document.documentElement.scrollWidth>innerWidth,font:getComputedStyle(document.body).fontFamily})`);
 await entry('join');await client.evaluate(`(()=>{const input=document.querySelector('#join-room-code');input.value='UI-PREVIEW';input.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('input[name="room-intent"][value="create"]').click();document.querySelector('form').requestSubmit();})()`);
 await client.waitFor('!!document.querySelector("video")');await capture('phone-room-preview');
 await client.evaluate(`document.querySelector('button[title="Open Chat"]').click()`);await client.waitFor(`(()=>{const el=document.querySelector('[role="dialog"][aria-label="Room chat"]');if(!el)return false;const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+1&&r.height>300&&r.width>300;})()`);await capture('phone-chat-preview');
 await client.evaluate(`document.querySelector('button[title="Close Chat"]').click()`);
 await client.evaluate(`document.querySelector('button[title="Participants and connection details"]').click()`);await client.waitFor(`!!document.querySelector('[aria-label="Room access"]')`);await capture('phone-admin-preview');
 await client.evaluate(`document.querySelector('[aria-label="Close panel"]').click()`);await client.send('Emulation.clearDeviceMetricsOverride');await capture('desktop-room');
 report.welcomeUnmounted=await client.evaluate(`!document.querySelector('[data-welcome-art]')`);report.passed=true;
}catch(error){report.failure=String(error);process.exitCode=1;}
finally{if(client){await client.evaluate(`window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(()=>{});client.close();}await session?.stop();writeFileSync(resolve('test-artifacts/phase6/windows-ui.json'),JSON.stringify(report,null,2));console.log(report);}
