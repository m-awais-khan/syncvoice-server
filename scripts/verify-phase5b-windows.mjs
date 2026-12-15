// Two owned, bundled native Windows apps. UI drives all room/admin actions.
import assert from 'node:assert/strict';
import {createServer} from 'node:net';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {once} from 'node:events';
import {createHash,randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {launch} from './start.mjs';
import {connectCdp,delay} from './cdp-client.mjs';
import {installRtcProbe,readRtcEvidence,requireSelectedConnection,audioPacketTotal} from './turn-evidence.mjs';
const android=process.argv.includes('--android');
const out=resolve('test-artifacts/phase5b',android?'android':'');mkdirSync(out,{recursive:true});
const report={at:new Date().toISOString(),scope:'Two bundled native Windows WebViews, actual room/admin UI and libmpv. No Android, physical audio or latency acceptance.',checks:[]};
const sessions=[],clients=[];let owner,guest;
let forward;
const serial='RF8M60NQXJT',pkg='app.syncvoice.player.debug';
const device=(args,binary=false)=>new Promise((yes,no)=>execFile(resolve('.tools/android-sdk/platform-tools/adb.exe'),['-s',serial,...args],{windowsHide:true,timeout:60000,encoding:binary?'buffer':'utf8',maxBuffer:12*1024*1024},(error,stdout,stderr)=>error?no(Error(String(stderr||error))):yes(binary?stdout:String(stdout).trim())));
const observe=`(async()=>{window.__native=null;window.__nativeAt=0;await window.__TAURI_INTERNALS__.invoke('plugin:event|listen',{event:'native-playback',target:{kind:'Any'},handler:window.__TAURI_INTERNALS__.transformCallback(e=>{window.__native=e.payload;window.__nativeAt=performance.now();})});})()`;
const captureProbe=`(()=>{window.__captured=[];window.__socketEvents=[];const Socket=window.WebSocket;window.WebSocket=class extends Socket{constructor(...args){super(...args);const start=performance.now();for(const type of ['open','close','error'])this.addEventListener(type,event=>window.__socketEvents.push({type,ms:Math.round(performance.now()-start),code:event.code,reason:event.reason}));}};const original=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async(...args)=>{const stream=await original(...args);window.__captured.push(stream);return stream;};})()`;
const liveMic=`window.__captured?.some(stream=>stream.getAudioTracks().some(track=>track.readyState==='live'&&track.enabled))`;
const room=`ACCESS-${randomUUID().slice(0,8).toUpperCase()}`;
async function port(){const server=createServer().listen(0,'127.0.0.1');await once(server,'listening');const value=server.address().port;await new Promise(r=>server.close(r));return value;}
async function app(mode,broker){const p=await port();Object.assign(process.env,{WEBVIEW2_USER_DATA_FOLDER:resolve(out,`profile-${p}`),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${p} --remote-debugging-address=127.0.0.1`,SYNCVOICE_NATIVE_FIXTURE_DIR:resolve('test-artifacts/phase2/fixtures'),SYNCVOICE_NATIVE_REAL_FILE:JSON.parse(readFileSync('test-artifacts/phase2/real-media/source-metadata.json','utf8')).source});
 const session=await launch({target:'app',mode,broker,quiet:true});sessions.push(session);
 let target;for(let n=0;n<80&&!target;n++){try{target=(await(await fetch(`http://127.0.0.1:${p}/json/list`)).json()).find(t=>t.type==='page');}catch{}if(!target)await delay(250);}
 const client=await connectCdp(target.webSocketDebuggerUrl);clients.push(client);
 await client.waitFor('!!document.querySelector("form,[data-welcome]")');
 await client.evaluate(observe);
 await client.evaluate(installRtcProbe);await client.evaluate(captureProbe);
 return {client,endpoint:session.endpoint,port:p};
}
async function phoneApp(){
 report.scope='Actual bundled Windows and installed Android apps through the public broker; room/admin UI and local native media. No physical latency or new audible acceptance.';
 await device(['shell','svc','power','stayon','usb']);
 await device(['shell','am','start','-n',`${pkg}/app.syncvoice.player.MainActivity`]);
 let socket;for(let n=0;n<60&&!socket;n++){const pid=await device(['shell','pidof',pkg]).catch(()=>'');socket=(await device(['shell','cat','/proc/net/unix'])).split('\n').map(s=>s.trim().split(/\s+/).at(-1)).find(s=>pid&&s?.endsWith(`webview_devtools_remote_${pid}`));if(!socket)await delay(250);}
 if(!socket)throw Error('Phone WebView unavailable; unlock and keep SyncVoice visible');
 forward=await port();await device(['forward',`tcp:${forward}`,`localabstract:${socket.replace(/^@/,'')}`]);
 const page=(await(await fetch(`http://127.0.0.1:${forward}/json/list`)).json()).find(t=>t.type==='page'&&/tauri.localhost/.test(t.url));
 if(!page)throw Error('Phone is locked or its app is not visible');
 const client=await connectCdp(page.webSocketDebuggerUrl);clients.push(client);await client.waitFor('!!document.querySelector("form,[data-welcome]")');await client.evaluate(observe);
 await client.evaluate(installRtcProbe);await client.evaluate(captureProbe);
 const path=(await device(['shell','pm','path',pkg])).split('\n').find(line=>line.endsWith('/base.apk'))?.replace(/^package:/,'');
 if(!path||!/^\/data\/app\/[\w~+./=-]+\/base\.apk$/.test(path))throw Error('Unexpected APK path');
 report.apkSha256=(await device(['shell','sha256sum',path])).split(/\s+/)[0];assert.equal(report.apkSha256,createHash('sha256').update(readFileSync('frontend/src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk')).digest('hex'));
 return {client,port:forward};
}
async function choosePhoneFixture(){
 async function tap(labels){await device(['shell','uiautomator','dump','--compressed','/data/local/tmp/syncvoice-phase5b-picker.xml']);const xml=await device(['shell','cat','/data/local/tmp/syncvoice-phase5b-picker.xml']);
  for(const match of xml.matchAll(/<node\b[^>]*>/g)){const node=match[0],text=node.match(/text="([^"]*)"/)?.[1]??'',desc=node.match(/content-desc="([^"]*)"/)?.[1]??'';if(!labels.some(label=>text===label||text===label.replace(/\.mkv$/,'')||desc===label||desc.startsWith(label+',')))continue;const b=node.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);if(b){await device(['shell','input','tap',String(Math.round((+b[1]+ +b[3])/2)),String(Math.round((+b[2]+ +b[4])/2))]);return true;}}return false;}
 await delay(500);if(await tap(['fmab-real.mkv']))return;
 await tap(['Show roots','Open navigation drawer']);if(!await tap(['Downloads','Download']))throw Error('Downloads missing in picker');
 if(!await tap(['SyncVoicePhase2']))throw Error('Approved fixture folder missing');if(!await tap(['fmab-real.mkv']))throw Error('Approved episode missing');
}
const click=(client,selector)=>client.evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)throw Error('Missing UI control '+${JSON.stringify(selector)});el.click();})()`);
const label=(client,text)=>client.evaluate(`(()=>{const el=[...document.querySelectorAll('label')].find(el=>el.textContent.trim()===${JSON.stringify(text)})?.querySelector('input');if(!el)throw Error('Missing label');el.click();})()`);
async function join(client,name,intent,{privateRoom=false,approval=false,invite,request=false,code=room}={}){
 await client.evaluate(`document.querySelector('button[data-room-entry="${intent}"]')?.click()`);
 await client.evaluate(`(()=>{const input=(id,value)=>{const el=document.querySelector(id);el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));};input('#join-room-code',${JSON.stringify(code)});input('#join-nickname',${JSON.stringify(name)});document.querySelector('input[name="room-intent"][value="${intent}"]').click();})()`);
 if(privateRoom)await label(client,'Private room');if(approval)await label(client,'Require admin approval even with an invitation');
 if(invite||request){await client.evaluate(`(()=>{const el=document.querySelector('#room-invitation');el.closest('details').open=true;el.value=${JSON.stringify(invite??'')};el.dispatchEvent(new Event('input',{bubbles:true}));})()`);if(request)await label(client,'Request admin approval if needed');}
 await client.evaluate(`document.querySelector('form').requestSubmit()`);
}
async function roster(client){if(!await client.evaluate(`!!document.querySelector('[aria-label="Room access"]')`))await click(client,'button[title="Participants and connection details"]');await client.waitFor(`!!document.querySelector('[aria-label="Room access"]')`);}
async function closePanel(client){if(await client.evaluate(`!!document.querySelector('button[aria-label="Close panel"]')`))await click(client,'button[aria-label="Close panel"]');}
const check=name=>{report.checks.push(name);console.log(name);writeFileSync(resolve(out,'windows-progress.json'),JSON.stringify({...report,room},null,2));};
try{
 const endpoint=JSON.parse(readFileSync('config/connection.json','utf8')).publicBrokerUrl;
 const first=await app(android?'remote':'private',android?endpoint:undefined);owner=first.client;const second=android?await phoneApp():await app('remote',first.endpoint.httpUrl);guest=second.client;report.ports=[first.port,second.port];
 await join(owner,'Owner','create',{privateRoom:true,approval:true});await owner.waitFor(`!!document.querySelector('button[title="Leave Room"]')`);await roster(owner);
 const invite=await owner.evaluate(`document.querySelector('input[aria-label="Room invitation link"]').value`);
 await join(guest,'Collision','create');await guest.waitFor(`document.body.innerText.includes('already running')`,240);check('Duplicate create rejected');
 await join(guest,'Guest','join',{invite,request:true});await guest.waitFor(`document.body.innerText.includes('Waiting for admin')`);
 assert.equal(await guest.evaluate(`!!document.querySelector('button[title="Leave Room"]')`),false);check('Private pending guest has no theater');
 await owner.waitFor(`!!document.querySelector('button[aria-label="Approve Guest"]')`);await click(owner,'button[aria-label="Approve Guest"]');await guest.waitFor(`!!document.querySelector('button[title="Leave Room"]')`);check('Admin approval admits guest');
 if(android){
  await owner.send('Browser.grantPermissions',{origin:'http://tauri.localhost',permissions:['audioCapture']});report.debugWindowsMicPermission=true;
  await closePanel(owner);
  for(const [sender,receiver] of [[guest,owner],[owner,guest]]){
   const before=audioPacketTotal(await receiver.evaluate(readRtcEvidence),'inbound-rtp');
   await click(sender,'button[title^="Hold to Talk"]');await sender.waitFor(liveMic,160);
   await receiver.waitFor(`window.__svRtcProbe.connections.some(pc=>pc.connectionState==='connected')`,160);
   let evidence,voiceReady=false;for(let n=0;n<100&&!voiceReady;n++){
    await delay(250);evidence=await receiver.evaluate(readRtcEvidence);
    try{requireSelectedConnection(evidence,'all');voiceReady=audioPacketTotal(evidence,'inbound-rtp')>before;}catch{}
   }
   report.voiceTransport=evidence;assert(voiceReady,'Selected transport and actual inbound voice packets settle');
   await click(sender,'button[title="Release / click to Mute"]');await sender.waitFor(`!(${liveMic})`);
  }
  report.voice=await Promise.all([owner,guest].map(client=>client.evaluate(readRtcEvidence)));check('Two-way no-media Talk sends real voice RTP; mute releases capture');
  await click(guest,'button[title^="Hold to Talk"]');await guest.waitFor(liveMic);await roster(owner);
 }
 await owner.waitFor(`!!document.querySelector('input[aria-label="Allow Talk for Guest"]')`);await click(owner,'input[aria-label="Allow Talk for Guest"]');await click(owner,'input[aria-label="Allow chat for Guest"]');
 await guest.waitFor(`document.querySelector('button[title^="Hold to Talk"]')?.disabled===true`);await click(guest,'button[title="Open Chat"]');
 if(android){await guest.waitFor(`!(${liveMic})`);check('Revoking active Talk ends the phone microphone capture');}
 await guest.waitFor(`document.querySelector('input[aria-label="Chat message"]')?.disabled===true`);check('Live Talk/chat revocation disables guest controls');
 await click(owner,'input[aria-label="Allow Talk for Guest"]');await click(owner,'input[aria-label="Allow chat for Guest"]');
 await guest.waitFor(`document.querySelector('input[aria-label="Chat message"]')?.disabled===false`);await closePanel(owner);
 for(const client of [owner,guest]){if(!android||client===owner)await client.evaluate(`window.__TAURI_INTERNALS__.invoke('open_validation_fixture',{name:'fmab-real.mkv'})`);await click(client,'button[title="Change Media Source (Local / GDrive)"]');await client.waitFor(`!!document.querySelector('button[data-command="video-open"]')`);await click(client,'button[data-command="video-open"]');if(android&&client===guest)await choosePhoneFixture();await closePanel(client);await client.waitFor('window.__native?.state.ready',120);}
 await owner.evaluate(`(()=>{const s=document.querySelector('input[aria-label="Playback position"]');s.value='600';s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 for(const client of [owner,guest])await client.waitFor('window.__native?.state.ready && Math.abs(window.__native.state.position-600)<1',120);
 await click(owner,'button[title="Play"]');for(const client of [owner,guest])await client.waitFor('window.__native?.state.ready && !window.__native.state.paused',120);
 await delay(1000);await click(guest,'button[title="Pause"]');for(const client of [owner,guest])await client.waitFor('window.__native?.state.paused && window.__native?.state.ready',120);check('Admitted peers retain real-MKV seek and two-way Play/Pause');
 report.media=await Promise.all([owner,guest].map(c=>c.evaluate(`({position:window.__native.state.position,ready:window.__native.state.ready,paused:window.__native.state.paused,width:window.__native.state.width,height:window.__native.state.height,age:performance.now()-window.__nativeAt})`)));
 await roster(owner);await owner.evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent==='Transfer admin').click()`);await owner.evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent==='Confirm transfer to Guest').click()`);
 await roster(guest);await guest.waitFor(`document.querySelector('[aria-label="Room access"]').textContent.includes('You are the admin')`);check('Admin transfer exposes private admin state to successor');
 if(android)writeFileSync(resolve(out,'android-admin.png'),await device(['exec-out','screencap','-p'],true));
 await guest.evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent==='Replace invitation').click()`);await guest.waitFor(`document.querySelector('input[aria-label="Room invitation link"]').value!==${JSON.stringify(invite)}`);check('Invitation rotates');
 await click(guest,'button[aria-label="Remove Owner"]');await owner.waitFor(`!!document.querySelector('form') && document.body.innerText.includes('membership ended')`);check('Kick tears down old room session');
 await join(owner,'Old invite','join',{invite,request:true});await owner.waitFor(`document.body.innerText.includes('revoked')`);check('Revoked invitation cannot re-enter');
 await closePanel(guest);await click(guest,'button[title="Leave Room"]');
 // Public proxy acknowledges browser close before the origin sees departure.
 // Use the same measured dead-peer window as the public cleanup smoke gate.
 if(android){await delay(26000);report.cleanupObservationWaitMs=26000;}
 await join(owner,'Missing','join');await owner.waitFor(`document.body.innerText.includes('not found')`);check('Last departure deletes room; Join never recreates');
 await join(owner,'New owner','create');await owner.waitFor(`!!document.querySelector('button[title="Leave Room"]')`);check('Deleted code can be created again');
 await roster(owner);const image=await owner.send('Page.captureScreenshot',{format:'png'});writeFileSync(resolve(out,'windows-admin.png'),Buffer.from(image.data,'base64'));
 await closePanel(owner);await click(owner,'button[title="Leave Room"]');
 await owner.send('Emulation.setDeviceMetricsOverride',{width:393,height:852,deviceScaleFactor:1,mobile:true});
 const mobile=await owner.send('Page.captureScreenshot',{format:'png'});writeFileSync(resolve(out,'mobile-layout-preview.png'),Buffer.from(mobile.data,'base64'));
 report.passed=true;
}catch(error){report.failure=String(error);report.diagnostics=await Promise.all([owner,guest].filter(Boolean).map(async client=>({ui:await client.evaluate(`document.body.innerText`).catch(()=>null),sockets:await client.evaluate(`window.__socketEvents`).catch(()=>null),events:client.events.slice(-6)})));process.exitCode=1;console.error(String(error));}
finally{
 for(const client of clients){await client.evaluate(`window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(()=>{});client.close();}
 for(const session of sessions.reverse())await session.stop();
 if(android){if(forward)await device(['forward','--remove',`tcp:${forward}`]).catch(()=>{});await device(['shell','am','force-stop',pkg]).catch(()=>{});await device(['shell','settings','put','global','stay_on_while_plugged_in','0']).catch(()=>{});}
 report.artifactSha256=createHash('sha256').update(readFileSync('frontend/src-tauri/target/debug/syncvoice.exe')).digest('hex');
 writeFileSync(resolve(out,'windows-native.json'),JSON.stringify(report,null,2));
}
