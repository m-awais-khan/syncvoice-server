// Bounded ART-001 review of the actual Windows app or Android emulator UI.
import {execFile} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {launch} from './start.mjs';
import {connectCdp,delay} from './cdp-client.mjs';
const target=process.argv[2];if(!['windows','android'].includes(target))throw Error('Choose windows or android');
const out=resolve('test-artifacts/pre-release/art-001',target);mkdirSync(out,{recursive:true});
const report={at:new Date().toISOString(),target,scope:'Welcome artwork/UI only; no new media, physical latency or network acceptance.'};
const pkg='app.syncvoice.player.debug',serial='emulator-5554';let client,session,port;
const adb=(args,binary=false)=>new Promise((yes,no)=>execFile(resolve('.tools/android-sdk/platform-tools/adb.exe'),['-s',serial,...args],{windowsHide:true,timeout:90000,maxBuffer:16*1024*1024,encoding:binary?'buffer':'utf8'},(error,stdout,stderr)=>error?no(Error(String(stderr||error))):yes(binary?stdout:String(stdout).trim())));
const click=label=>client.evaluate(`[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')===${JSON.stringify(label)}).click()`);
const selected=()=>client.evaluate(`document.querySelector('.welcome-scene-choice[aria-pressed="true"]').getAttribute('aria-label')`);
async function capture(name){
 await client.waitFor(`(()=>{const image=document.querySelector('.welcome-art img[data-active="true"]');return image?.complete&&image.naturalWidth>0&&parseFloat(getComputedStyle(image).opacity)>.99;})()`);
 await delay(100);
 const data=target==='android'?await adb(['exec-out','screencap','-p'],true):Buffer.from((await client.send('Page.captureScreenshot',{format:'png'})).data,'base64');
 writeFileSync(resolve(out,`${name}.png`),data);
}
try{
 const listener=createServer().listen(0,'127.0.0.1');await once(listener,'listening');port=listener.address().port;await new Promise(r=>listener.close(r));
 if(target==='windows'){
  Object.assign(process.env,{WEBVIEW2_USER_DATA_FOLDER:resolve(out,`profile-${port}`),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`});
  session=await launch({target:'app',mode:'private',quiet:true});
  report.artifactSha256=createHash('sha256').update(readFileSync('frontend/src-tauri/target/debug/syncvoice.exe')).digest('hex');
 }else{
  report.abi=await adb(['shell','getprop','ro.product.cpu.abi']);if(report.abi!=='x86_64')throw Error('Expected UI emulator only');report.api=await adb(['shell','getprop','ro.build.version.sdk']);
  await adb(['shell','am','force-stop',pkg]);await adb(['shell','am','start','-n',`${pkg}/app.syncvoice.player.MainActivity`]);
  const apk=(await adb(['shell','pm','path',pkg])).split('\n').find(s=>s.endsWith('/base.apk'))?.replace(/^package:/,'');
  report.artifactSha256=(await adb(['shell','sha256sum',apk])).split(/\s+/)[0];
  let socket;for(let n=0;n<100&&!socket;n++){const pid=await adb(['shell','pidof',pkg]).catch(()=>'');socket=(await adb(['shell','cat','/proc/net/unix'])).split('\n').map(s=>s.trim().split(/\s+/).at(-1)).find(s=>pid&&s?.endsWith(`webview_devtools_remote_${pid}`));if(!socket)await delay(250);}
  if(!socket)throw Error('Emulator WebView not available');await adb(['forward',`tcp:${port}`,`localabstract:${socket.replace(/^@/,'')}`]);
 }
 let page;for(let n=0;n<120&&!page;n++){try{page=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p=>p.type==='page'&&/tauri.localhost/.test(p.url));}catch{}if(!page)await delay(250);}if(!page)throw Error('App page unavailable');
 client=await connectCdp(page.webSocketDebuggerUrl);await client.waitFor('!!document.querySelector(".welcome-scene-choice")');await client.evaluate('document.fonts.ready');
 await client.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
 await click('Show Movie night');await client.waitFor(`document.querySelector('.welcome-scene-choice[aria-pressed="true"]').getAttribute('aria-label')==='Show Space adventure'`,48);report.automaticAdvance=true;
 for(const [label,name] of [['Movie night','movie-night'],['Space adventure','space-adventure'],['Rooftop cinema','rooftop-cinema']]){await click(`Show ${label}`);await capture(name);}
 const before=await selected();await delay(8500);if(await selected()===before)throw Error('Manual choice incorrectly stopped rotation');report.manualChoiceKeepsRotation=true;
 await click('Pause scene rotation');const paused=await selected();await delay(8500);if(await selected()!==paused)throw Error('Explicit Pause failed');report.manualPause=true;
 await client.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await client.waitFor(`!!document.querySelector('button[aria-label="Resume scene rotation"]')`,20);
 if(!await client.evaluate(`parseFloat(getComputedStyle(document.querySelector('.welcome-art img')).transitionDuration)<.01`))throw Error('Reduced-motion transition was not reduced');report.reducedMotion=true;
 if(target==='windows'){
  await client.send('Emulation.setDeviceMetricsOverride',{width:393,height:852,deviceScaleFactor:1,mobile:true});
  for(const [label,name] of [['Movie night','movie-night'],['Space adventure','space-adventure'],['Rooftop cinema','rooftop-cinema']]){await click(`Show ${label}`);await capture(`narrow-${name}`);}
 }
 report.layout=await client.evaluate(`({width:innerWidth,height:innerHeight,overflow:document.documentElement.scrollWidth>innerWidth,targets:[...document.querySelectorAll('.welcome-scene-controls button')].map(b=>{const r=b.getBoundingClientRect();return {width:r.width,height:r.height};}),images:[...document.querySelectorAll('.welcome-art img')].map(i=>({loaded:i.complete&&i.naturalWidth===1200,src:i.getAttribute('src')}))})`);
 if(report.layout.overflow||report.layout.images.some(i=>!i.loaded))throw Error('Artwork failed loading or horizontal overflow');
 if(report.layout.targets.some(r=>r.width<48||r.height<48))throw Error('Scene control target below48px');
 await client.evaluate(`document.querySelector('[data-room-entry="join"]').click()`);report.formVisible=await client.evaluate(`!!document.querySelector('#join-room-code')`);
 if(!report.formVisible)throw Error('Entry form not reachable');
 if(target==='android')await delay(300);const frame=target==='android'?await adb(['exec-out','screencap','-p'],true):Buffer.from((await client.send('Page.captureScreenshot',{format:'png'})).data,'base64');writeFileSync(resolve(out,'entry.png'),frame);
 report.passed=true;console.log(JSON.stringify(report));
}catch(error){report.failure=String(error);console.error(String(error));process.exitCode=1;}
finally{
 if(target==='windows'&&client)await client.evaluate(`window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(()=>{});
 client?.close();await session?.stop();if(target==='android'){if(port)await adb(['forward','--remove',`tcp:${port}`]).catch(()=>{});await adb(['shell','am','force-stop',pkg]).catch(()=>{});}
 writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2));
}
