// Runtime-only device gate: LAN HTTP/WebSocket traffic is never adb-reversed.
// Owns one desktop host, one debug-app activity, and one CDP-only adb forward.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { launch, identity } from './start.mjs';
import { connectCdp, delay } from './cdp-client.mjs';
const serial=process.argv[2];if(!serial||!/^[\w.-]+$/.test(serial))throw Error('Provide the authorized test-device serial');
const root=resolve('.'),adb=resolve('.tools/android-sdk/platform-tools/adb.exe'),pkg='app.syncvoice.player.debug';
const apk=resolve('frontend/src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk');
if(!existsSync(apk))throw Error('Build the ARM64 native debug APK first');
const report={startedAt:new Date().toISOString(),serial,transport:'Phone Wi-Fi to advertised Windows LAN broker; adb forward is CDP only; no adb reverse added',scope:'Phase3 runtime/readiness/room membership; no playback/audio/latency claim'};
let session,phone,forward,hostSocket,launched=false;
async function device(args){return new Promise((yes,no)=>{
  const child=spawn(adb,['-s',serial,...args],{windowsHide:true});let output='',error='';
  const timer=setTimeout(()=>{child.kill();no(Error(`adb command timed out: ${args[0]}`));},120000);
  child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>error+=d);child.on('error',no);
  child.on('exit',code=>{clearTimeout(timer);code===0?yes(output.trim()):no(Error(error||output||`adb exited ${code}`));});
});}
const submit=broker=>`(()=>{const u=document.querySelector('input[type=url]');u.value=${JSON.stringify(broker)};u.dispatchEvent(new Event('input',{bubbles:true}));const t=document.querySelectorAll('input[type=text]');t[0].value='PHASE3-LAN';t[0].dispatchEvent(new Event('input',{bubbles:true}));t[1].value='Android runtime';t[1].dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('form').requestSubmit();})()`;
try{
  report.install=process.argv.includes('--installed')?'Reused latest APK installed successfully earlier in this gate session':await device(['install','-r',apk]);console.log('Latest debug APK ready');
  const host=process.argv.slice(3).find(a=>!a.startsWith('--'));
  session=await launch({target:'app',mode:'lan',host,quiet:true});report.endpoint=session.endpoint;
  await identity(session.endpoint.httpUrl,session.endpoint.instanceId);
  const brokerPort=new URL(session.endpoint.advertisedHttpUrl).port;
  const reversed=await device(['reverse','--list']);
  assert(!reversed.split('\n').some(line=>line.split(/\s+/).includes(`tcp:${brokerPort}`)),'Selected LAN broker port has a pre-existing adb reverse; refusing ambiguous evidence');
  report.noBrokerReverse=true;
  await device(['shell','am','force-stop',pkg]);
  report.launch=await device(['shell','am','start','-W','-n',`${pkg}/app.syncvoice.player.MainActivity`]);launched=true;
  let pid,socket;
  for(let n=0;n<40;n++){
    pid=await device(['shell','pidof',pkg]).catch(()=>'');
    const sockets=await device(['shell','cat','/proc/net/unix']);
    socket=sockets.split('\n').map(s=>s.trim().split(/\s+/).at(-1)).find(s=>s?.endsWith(`webview_devtools_remote_${pid}`));
    if(socket)break;await delay(250);
  }
  if(!socket)throw Error('Foreground unlocked Android WebView unavailable');
  forward=await device(['forward','tcp:0',`localabstract:${socket.replace(/^@/,'')}`]);
  let page;for(let n=0;n<40;n++){page=(await(await fetch(`http://127.0.0.1:${forward}/json`)).json()).find(t=>t.type==='page'&&/tauri.localhost/.test(t.url));if(page)break;await delay(250);}
  if(!page)throw Error('Bundled phone page not found');
  phone=await connectCdp(page.webSocketDebuggerUrl);await phone.waitFor('!!document.querySelector("form")');
  report.page=page.url;report.runtime=await phone.evaluate(`window.__TAURI_INTERNALS__.invoke('runtime_info')`);
  assert.equal(report.runtime.platform,'android');assert.equal(report.runtime.brokerHttpUrl,null);
  report.phoneIdentity=await phone.evaluate(`(async()=>{const r=await fetch(${JSON.stringify(session.endpoint.advertisedHttpUrl+'/api/runtime')},{cache:'no-store'});return {status:r.status,identity:await r.json()};})()`);
  assert.equal(report.phoneIdentity.status,200);assert.equal(report.phoneIdentity.identity.instanceId,session.endpoint.instanceId);
  hostSocket=new WebSocket(session.endpoint.httpUrl.replace(/^http/,'ws')+'/ws/PHASE3-LAN?nickname=Windows%20verifier');
  const welcome=await new Promise((yes,no)=>{const timer=setTimeout(()=>no(Error('Host welcome timeout')),5000);hostSocket.addEventListener('message',e=>{clearTimeout(timer);yes(JSON.parse(e.data));},{once:true});hostSocket.addEventListener('error',()=>{clearTimeout(timer);no(Error('Host socket failed'));},{once:true});});
  assert.equal(welcome.peers.length,0);
  const joined=new Promise((yes,no)=>{const timer=setTimeout(()=>no(Error('Phone did not join the LAN room')),15000);hostSocket.addEventListener('message',e=>{const message=JSON.parse(e.data);if(message.type==='PEER_JOINED'){clearTimeout(timer);yes(message.peer.peer_id);}});});
  // Attach the observer before submitting so a fast join cannot be missed.
  await phone.evaluate(submit(session.endpoint.advertisedHttpUrl));report.phonePeerId=await joined;
  await phone.waitFor('!!document.querySelector("video")');report.joinedSameRoom=true;
  report.status=await phone.evaluate('document.body.innerText');
  mkdirSync('test-artifacts/phase3',{recursive:true});
  writeFileSync('test-artifacts/phase3/android-lan-room.png',Buffer.from((await phone.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  const left=new Promise((yes,no)=>{const timer=setTimeout(()=>no(Error('Phone leave did not reach host')),5000);hostSocket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.type==='PEER_LEFT'&&m.peer_id===report.phonePeerId){clearTimeout(timer);yes();}});});
  await phone.evaluate(`document.querySelector('button[title="Leave Room"]').click()`);await left;await phone.waitFor('!!document.querySelector("form")');
  report.leaveAcknowledged=true;await identity(session.endpoint.httpUrl,session.endpoint.instanceId);report.hostPreserved=true;report.passed=true;
}catch(error){report.failure=String(error.stack||error);if(phone){report.body=await phone.evaluate('document.body.innerText').catch(()=>null);report.console=phone.events;}process.exitCode=1;}
finally{
  phone?.close();hostSocket?.close();
  if(launched)await device(['shell','am','force-stop',pkg]).catch(error=>report.phoneCleanup=String(error));
  if(forward)await device(['forward','--remove',`tcp:${forward}`]).catch(error=>report.forwardCleanup=String(error));
  await session?.stop();report.ownedCleanupComplete=true;
  mkdirSync('test-artifacts/phase3',{recursive:true});writeFileSync('test-artifacts/phase3/android-runtime-gate.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}
