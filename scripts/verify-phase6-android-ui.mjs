// Actual Android emulator UI evidence; no native libmpv/Bluetooth/physical timing claim.
import {execFile} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {connectCdp,delay} from './cdp-client.mjs';
const serial=process.argv[2]||'emulator-5554';if(!/^emulator-\d+$/.test(serial))throw Error('This UI-only build runner accepts emulator serials only');
const pkg='app.syncvoice.player.debug',out=resolve('.impeccable/review');mkdirSync(out,{recursive:true});
const report={at:new Date().toISOString(),scope:'Actual x86_64 Android emulator and Tauri WebView UI. No embedded libmpv, Bluetooth, hardware media, new audibility or physical latency acceptance.',checks:[]};
let client,forward,originalScale,originalIme;
const device=(args,binary=false)=>new Promise((yes,no)=>execFile(resolve('.tools/android-sdk/platform-tools/adb.exe'),['-s',serial,...args],{windowsHide:true,timeout:90000,maxBuffer:16*1024*1024,encoding:binary?'buffer':'utf8'},(error,stdout,stderr)=>error?no(Error(String(stderr||error))):yes(binary?stdout:String(stdout).trim())));
async function connect(){
 await device(['shell','am','start','-n',`${pkg}/app.syncvoice.player.MainActivity`]);let socket;
 for(let n=0;n<80&&!socket;n++){const pid=await device(['shell','pidof',pkg]).catch(()=>'');socket=(await device(['shell','cat','/proc/net/unix'])).split('\n').map(s=>s.trim().split(/\s+/).at(-1)).find(s=>pid&&s?.endsWith(`webview_devtools_remote_${pid}`));if(!socket)await delay(250);}
 if(!socket)throw Error('Emulator WebView unavailable');
 if(!forward){const server=createServer().listen(0,'127.0.0.1');await once(server,'listening');forward=server.address().port;await new Promise(r=>server.close(r));}
 await device(['forward',`tcp:${forward}`,`localabstract:${socket.replace(/^@/,'')}`]);
 let page;for(let n=0;n<120&&!page;n++){page=(await(await fetch(`http://127.0.0.1:${forward}/json/list`)).json()).find(t=>t.type==='page'&&/tauri.localhost/.test(t.url));if(!page)await delay(250);}if(!page)throw Error('App page unavailable');
 client=await connectCdp(page.webSocketDebuggerUrl);await client.waitFor('!!document.querySelector("[data-welcome]")',160);await client.evaluate('document.fonts.ready');
}
const click=selector=>client.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
const input=(selector,value)=>client.evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
async function capture(name){await delay(250);writeFileSync(resolve(out,`${name}.png`),await device(['exec-out','screencap','-p'],true));}
const check=name=>{report.checks.push(name);console.log(name);};
try{
 report.abi=await device(['shell','getprop','ro.product.cpu.abi']);if(report.abi!=='x86_64')throw Error('Expected x86_64 emulator');report.api=await device(['shell','getprop','ro.build.version.sdk']);
 originalScale=await device(['shell','settings','get','system','font_scale']);originalIme=await device(['shell','settings','get','secure','show_ime_with_hard_keyboard']);
 await device(['shell','settings','put','secure','show_ime_with_hard_keyboard','1']);
 await connect();report.runtime=await client.evaluate(`window.__TAURI_INTERNALS__.invoke('runtime_info')`);if(report.runtime.nativePlayback)throw Error('UI runner must not claim native media coverage');
 await client.send('Network.enable');report.reachability=await client.evaluate(`(async()=>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);try{const response=await fetch(${JSON.stringify('https://syncvoice-server.onrender.com/api/runtime')},{signal:controller.signal,cache:'no-store'});return {ok:response.ok,status:response.status};}catch(error){return {ok:false,error:String(error)};}finally{clearTimeout(timer);}})()`);
 if(!report.reachability.ok){report.networkErrors=client.events.slice(-8);throw Error('Emulator cannot fetch public broker: '+JSON.stringify(report.reachability));}
 const installed=(await device(['shell','pm','path',pkg])).split('\n').find(s=>s.endsWith('/base.apk'))?.replace(/^package:/,'');if(!installed)throw Error('APK not installed');report.apkSha256=(await device(['shell','sha256sum',installed])).split(/\s+/)[0];
 const expected=createHash('sha256').update(readFileSync('test-artifacts/phase6/android-ui-x86_64.apk')).digest('hex');if(report.apkSha256!==expected)throw Error('Installed emulator APK does not match the UI build');
 await capture('android-phone');check('Bundled welcome and original artwork render on actual Android emulator');
 await click('button[data-room-entry="create"]');await input('#join-nickname','Emulator');const room='UI-'+randomUUID().slice(0,8).toUpperCase();await input('#join-room-code',room);
 await client.evaluate(`[...document.querySelectorAll('label')].find(l=>l.textContent.trim()==='Private room').querySelector('input').click()`);await capture('android-entry');
 await client.evaluate(`document.querySelector('form').requestSubmit()`);await client.waitFor('!!document.querySelector("video")',400);if(!await client.evaluate(`!document.querySelector('[data-welcome-art]')`))throw Error('Welcome artwork remained mounted');check('Private Create enters room and removes welcome DOM');
 await click('button[title="Open Chat"]');await client.waitFor(`!!document.querySelector('[role="dialog"][aria-label="Room chat"]')`);
 const fullHeight=await client.evaluate('visualViewport.height');
 const point=await client.evaluate(`(()=>{const r=document.querySelector('[aria-label="Chat message"]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
 await client.send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...point});await client.send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,...point});
 await client.waitFor(`Math.min(visualViewport.height,parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--viewport-height')))<${fullHeight-100}`,80);
 await input('[aria-label="Chat message"]','Ready for tonight.');await client.evaluate(`document.querySelector('[aria-label="Chat message"]').closest('form').requestSubmit()`);
 await input('[aria-label="Chat message"]','One more episode?');
 report.keyboard=await client.evaluate(`(()=>{const r=document.querySelector('[aria-label="Chat message"]').getBoundingClientRect();return {height:visualViewport.height,nativeVisibleHeight:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--viewport-height')),inputTop:r.top,inputBottom:r.bottom,overflow:document.documentElement.scrollWidth>innerWidth};})()`);
 if(report.keyboard.inputBottom>Math.min(report.keyboard.height,report.keyboard.nativeVisibleHeight)+1||report.keyboard.inputTop<0||report.keyboard.overflow)throw Error('Chat input obscured by keyboard or horizontal overflow');await capture('android-chat-keyboard');check('Chat remains visible and usable above the real emulator keyboard');
 await device(['shell','input','keyevent','4']);await click('button[title="Close Chat"]');await click('button[title="Participants and connection details"]');await client.waitFor(`!!document.querySelector('[aria-label="Room access"]')`);await capture('android-admin');check('Room administration remains reachable');
 await click('[aria-label="Close panel"]');await click('button[title="Leave Room"]');await client.waitFor('!!document.querySelector("[data-welcome]")');
 client.close();client=null;await device(['shell','settings','put','system','font_scale','1.3']);await device(['shell','am','force-stop',pkg]);await connect();
 await capture('android-fontscale');report.largeText=await client.evaluate(`({overflow:document.documentElement.scrollWidth>innerWidth,font:getComputedStyle(document.body).fontFamily})`);if(report.largeText.overflow)throw Error('Large-text welcome overflows horizontally');check('Android font-scale 1.3 welcome has no horizontal overflow');report.passed=true;
}catch(error){report.failure=String(error);process.exitCode=1;console.error(String(error));if(client)report.ui=await client.evaluate('document.body.innerText').catch(()=>null);}
finally{
 client?.close();if(forward)await device(['forward','--remove',`tcp:${forward}`]).catch(()=>{});
 if(originalScale!==undefined)await device(originalScale==='null'?['shell','settings','delete','system','font_scale']:['shell','settings','put','system','font_scale',originalScale]).catch(()=>{});
 if(originalIme!==undefined)await device(originalIme==='null'?['shell','settings','delete','secure','show_ime_with_hard_keyboard']:['shell','settings','put','secure','show_ime_with_hard_keyboard',originalIme]).catch(()=>{});
 await device(['shell','am','force-stop',pkg]).catch(()=>{});report.originalScale=originalScale;report.originalIme=originalIme;
 writeFileSync('test-artifacts/phase6/android-ui.json',JSON.stringify(report,null,2));
}
