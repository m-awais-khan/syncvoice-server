// Phone validation only: owns its desktop app, port forwards and test activity.
// Selects only known test fixtures, including the user-authorized real episode.
// Never deletes user files/settings.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync, existsSync, readFileSync, openSync, readSync, closeSync } from 'node:fs';
import { connectCdp, delay } from './cdp-client.mjs';
import { verifyNativePair } from './verify-native-pair.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),out=join(root,'test-artifacts/phase2');mkdirSync(out,{recursive:true});
const serial=process.argv[2],apk=process.argv[3];if(!serial||!/^[\w.-]+$/.test(serial)||!apk||!existsSync(apk))throw new Error('Usage: node scripts/verify-android-native.mjs <test-device> <debug-apk>');
const adb=join(root,'.tools/android-sdk/platform-tools/adb.exe'),pkg='app.syncvoice.player.debug';
const options=process.argv.slice(4),onlyFixture=options.find(a=>a.startsWith('--fixture='))?.slice(10);
const realSource=JSON.parse(readFileSync(join(out,'real-media/source-metadata.json'),'utf8')).source;
async function device(args,binary=false){return new Promise((resolve,reject)=>{const p=spawn(adb,['-s',serial,...args],{windowsHide:true});const chunks=[];let err='';p.stdout.on('data',d=>chunks.push(d));p.stderr.on('data',d=>err+=d);p.on('exit',code=>code===0?resolve(binary?Buffer.concat(chunks):Buffer.concat(chunks).toString().trim()):reject(new Error(err)));});}
async function xml(){await device(['shell','uiautomator','dump','--compressed','/data/local/tmp/syncvoice-phase2-ui.xml']);return device(['shell','cat','/data/local/tmp/syncvoice-phase2-ui.xml']);}
async function tapLabel(labels){const source=await xml();for(const node of source.matchAll(/<node\b[^>]*>/g)){const text=(node[0].match(/text="([^"]*)"/)?.[1]||'').replaceAll('&amp;','&');const desc=node[0].match(/content-desc="([^"]*)"/)?.[1]||'';if(labels.some(label=>text===label||text===label.replace(/\.(mp4|mkv)$/,'')||desc===label||desc.startsWith(label+','))){const b=node[0].match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);if(b){await device(['shell','input','tap',String(Math.round((+b[1]+ +b[3])/2)),String(Math.round((+b[2]+ +b[4])/2))]);return true;}}}return false;}
async function tapPermission(allow){const source=await xml();for(const node of source.matchAll(/<node\b[^>]*>/g)){const id=node[0].match(/resource-id="([^"]*)"/)?.[1]||'';if((allow?/permission_allow_foreground_only_button$|permission_allow_button$/:/permission_deny_button$|permission_deny_and_dont_ask_again_button$/).test(id)){const b=node[0].match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);if(b){await device(['shell','input','tap',String(Math.round((+b[1]+ +b[3])/2)),String(Math.round((+b[2]+ +b[4])/2))]);return true;}}}return false;}
async function chooseFixture(name){
  await delay(700);
  if(await tapLabel([name]))return;
  await tapLabel(['Show roots','Open navigation drawer']);await delay(300);
  if(!await tapLabel(['Downloads','Download']))throw new Error('Downloads root not found in Android picker');await delay(300);
  if(!await tapLabel(['SyncVoicePhase2']))throw new Error('Dedicated test fixture folder not found');await delay(1000);
  if(!await tapLabel([name])){writeFileSync(join(out,'android-test-folder-picker.png'),await device(['exec-out','screencap','-p'],true));throw new Error(`Fixture not found in OS picker: ${name}`);}
}
const reservation=createServer().listen(0,'127.0.0.1');await once(reservation,'listening');const desktopPort=reservation.address().port;await new Promise(r=>reservation.close(r));
let app,desktop,phone,forward,brokerPort;
const report={startedAt:new Date().toISOString(),serial,fixtures:[],transport:'USB adb reverse to private owned desktop broker; not a LAN/NAT test',physicalAudio:'not measured'};
try{
  report.install=options.includes('--installed')?'Existing identical test APK reused':await device(['install','-r',apk]);console.log('APK ready');
  if(options.includes('--permissions')){
    const line=async()=>(await device(['shell','dumpsys','package',pkg])).split('\n').find(s=>s.includes('android.permission.RECORD_AUDIO: granted='))?.trim();
    report.permissionReset={before:await line(),method:'adb pm revoke on the debug test package only; no app data or other permissions cleared'};
    await device(['shell','pm','revoke',pkg,'android.permission.RECORD_AUDIO']);
    report.permissionReset.after=await line();
  }
  app=spawn(join(root,'frontend/src-tauri/target/debug/syncvoice.exe'),[],{cwd:root,windowsHide:true,env:{...process.env,WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${desktopPort} --remote-debugging-address=127.0.0.1`,SYNCVOICE_NATIVE_FIXTURE_DIR:join(out,'fixtures'),SYNCVOICE_NATIVE_REAL_FILE:realSource}});
  let target;for(let n=0;n<120;n++){try{target=(await(await fetch(`http://127.0.0.1:${desktopPort}/json`)).json()).find(t=>t.type==='page'&&/tauri.localhost/.test(t.url));}catch{}if(target)break;await delay(250);}if(!target)throw new Error('Desktop test app not available');
  desktop=await connectCdp(target.webSocketDebuggerUrl);await desktop.waitFor('!!window.__TAURI_INTERNALS__');
  const runtime=await desktop.evaluate('window.__TAURI_INTERNALS__.invoke("runtime_info")');brokerPort=new URL(runtime.brokerHttpUrl).port;
  report.windowsRuntime=runtime;
  if(runtime.nativePlayback)await desktop.evaluate(`(async()=>{window.__phase2Native=null;await window.__TAURI_INTERNALS__.invoke('plugin:event|listen',{event:'native-playback',target:{kind:'Any'},handler:window.__TAURI_INTERNALS__.transformCallback(e=>window.__phase2Native=e.payload)});})()`);
  await device(['reverse',`tcp:${brokerPort}`,`tcp:${brokerPort}`]);
  await device(['shell','am','force-stop',pkg]);
  report.launch=await device(['shell','am','start','-W','-n',`${pkg}/app.syncvoice.player.MainActivity`]);
  let pid;for(let n=0;n<40;n++){pid=await device(['shell','pidof',pkg]).catch(()=>'');if(pid)break;await delay(250);}
  if(!pid)throw Error('Test APK process exited during launch');report.pid=pid;
  let socket;for(let n=0;n<40;n++){const sockets=await device(['shell','cat','/proc/net/unix']);socket=sockets.split('\n').map(s=>s.trim().split(/\s+/).at(-1)).find(s=>s?.endsWith(`webview_devtools_remote_${pid}`));if(socket)break;await delay(500);}if(!socket)throw new Error('Android WebView debugging socket not found; check unlocked foreground activity');
  forward=await device(['forward','tcp:0',`localabstract:${socket.replace(/^@/,'')}`]);
  let page;for(let n=0;n<40;n++){const targets=await(await fetch(`http://127.0.0.1:${forward}/json`)).json();page=targets.find(t=>t.type==='page'&&/tauri.localhost/.test(t.url));if(page)break;await delay(250);}if(!page)throw new Error('Bundled Android WebView target not found');
  phone=await connectCdp(page.webSocketDebuggerUrl);await phone.waitFor('!!document.querySelector("form") && window.__TAURI_INTERNALS__');
  report.userAgent=await phone.evaluate('navigator.userAgent');report.runtime=await phone.evaluate('window.__TAURI_INTERNALS__.invoke("runtime_info")');
  if(options.includes('--native-room')){
    if(!runtime.nativePlayback||!report.runtime.nativePlayback)throw Error('Both peers must enable native room playback');
    await phone.evaluate(`(async()=>{window.__phase2Native=null;await window.__TAURI_INTERNALS__.invoke('plugin:event|listen',{event:'native-playback',target:{kind:'Any'},handler:window.__TAURI_INTERNALS__.transformCallback(e=>{window.__phase2Native=e.payload;window.__phase2NativeAt=performance.now();})});})()`);
  }
  for(const client of [desktop,phone])await client.evaluate(`(()=>{const Original=window.RTCPeerConnection;window.__phase2Connections=[];window.RTCPeerConnection=class extends Original{constructor(...args){super(...args);window.__phase2Connections.push(this);}};})()`);
  await phone.evaluate(`(()=>{const original=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);window.__phase2Streams=[];window.__phase2CaptureErrors=[];navigator.mediaDevices.getUserMedia=async c=>{try{const s=await original(c);window.__phase2Streams.push(s);return s;}catch(e){window.__phase2CaptureErrors.push({name:e.name,message:e.message});throw e;}};})()`);
  for(const [client,name,broker]of [[phone,'Android Phase2',`http://127.0.0.1:${brokerPort}`],[desktop,'Windows Phase2','']]){
    await client.evaluate(`(()=>{const u=document.querySelector('input[type=url]');if(u){u.value=${JSON.stringify(broker)};u.dispatchEvent(new Event('input',{bubbles:true}));}const t=document.querySelectorAll('input[type=text]');t[0].value='ANDROID-PHASE2';t[0].dispatchEvent(new Event('input',{bubbles:true}));t[1].value=${JSON.stringify(name)};t[1].dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('form').requestSubmit();})()`);await client.waitFor('!!document.querySelector("video")');
  }
  report.joinedSharedRoom=true;
  console.log('Windows and Android joined shared room');
  if(options.includes('--native-room')){
    await verifyNativePair({phone,desktop,device,chooseFixture,tapPermission,report,out,options});
    report.completed=true;
  }else{
  // Each peer needs its own selected local file. Never present an empty desktop
  // as a paired-playback test while only the phone has media.
  for(const name of (onlyFixture?[onlyFixture]:['h264-aac.mp4','h264-multiaudio-ass.mkv','hevc10-aac.mkv','fmab-real.mkv'])){
    console.log(`Testing ${name}`);
    const entry={name};report.fixtures.push(entry);
    try{
      const previous=await phone.evaluate('document.querySelector("video").src');
      await phone.evaluate(`(()=>{const select=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Select Local Video'));if(select)select.click();else document.querySelector('button[title="Change Media Source (Local / GDrive)"]')?.click();})()`);await delay(100);
      await phone.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Local File (.mkv / .mp4)'));b?.click();})()`);
      await chooseFixture(name);entry.osPicker=true;
      const windowsFile=await desktop.evaluate(`window.__TAURI_INTERNALS__.invoke('open_validation_fixture',{name:${JSON.stringify(name)}})`);
      await desktop.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Select Local Video'));if(b)b.click();else document.querySelector('button[title="Change Media Source (Local / GDrive)"]')?.click();})()`);await delay(100);
      await desktop.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Local File (.mkv / .mp4)'));b?.click();})()`);
      if(runtime.nativePlayback){
        await desktop.waitFor(`window.__phase2Native?.token===${JSON.stringify(windowsFile.token)} && window.__phase2Native?.state.ready`,120);
        entry.windowsMedia=await desktop.evaluate('window.__phase2Native');
      }else{
        await desktop.waitFor(`document.querySelector('video').src.includes(${JSON.stringify(windowsFile.token)})`);
        await desktop.waitFor('document.querySelector("video").readyState>=3 || !!document.querySelector("video").error');
        entry.windowsMedia=await desktop.evaluate('(()=>{const v=document.querySelector("video");return {source:v.src,width:v.videoWidth,height:v.videoHeight,duration:v.duration,status:document.querySelector("[role=status]")?.textContent};})()');
      }
      await phone.waitFor(`document.querySelector('video').src!==${JSON.stringify(previous)} && !!document.querySelector('video').getAttribute('src')`);
      const ranges=['bytes=0-15','bytes=2097152-2097160',...(name==='fmab-real.mkv'?['bytes=33554432-33554447']:[])];
      entry.ranges=await phone.evaluate(`(async()=>{const r=[];for(const range of ${JSON.stringify(ranges)}){try{const response=await fetch(document.querySelector('video').src,{headers:{Range:range}}),data=new Uint8Array(await response.arrayBuffer());r.push({range,status:response.status,contentRange:response.headers.get('content-range'),length:response.headers.get('content-length'),bytes:data.byteLength,hex:[...data].map(b=>b.toString(16).padStart(2,'0')).join('')});}catch(e){r.push({range,failure:String(e)});}}return r;})()`);
      const local=name==='fmab-real.mkv'?JSON.parse(readFileSync(join(out,'real-media/source-metadata.json'),'utf8')).source:join(out,'fixtures',name),fd=openSync(local,'r');
      try{for(const range of entry.ranges){if(range.status===206){const [start,end]=range.range.slice(6).split('-').map(Number),expected=Buffer.alloc(end-start+1),count=readSync(fd,expected,0,expected.length,start);range.matchesSource=count===range.bytes&&expected.subarray(0,count).toString('hex')===range.hex;delete range.hex;}}}finally{closeSync(fd);}
      await phone.waitFor('(()=>{const v=document.querySelector("video");return v.readyState>=3||!!v.error;})()');
      entry.metadata=await phone.evaluate(`(()=>{const v=document.querySelector('video');return {source:v.src,duration:v.duration,width:v.videoWidth,height:v.videoHeight,readyState:v.readyState,audioTracks:v.audioTracks?[...v.audioTracks].map(t=>({id:t.id,language:t.language,enabled:t.enabled})):null,error:v.error?{code:v.error.code,message:v.error.message}:null};})()`);
      await phone.evaluate('document.querySelector("button[title=Play]")?.click()');await delay(4000);
      entry.playback=await phone.evaluate(`(()=>{const v=document.querySelector('video'),q=v.getVideoPlaybackQuality?.();return {position:v.currentTime,paused:v.paused,frames:q?.totalVideoFrames,dropped:q?.droppedVideoFrames,status:document.querySelector('[role=status]')?.textContent};})()`);
      entry.audioDecodedBytes=await phone.evaluate('document.querySelector("video").webkitAudioDecodedByteCount ?? null');
      if(runtime.nativePlayback)entry.windowsPlayback=await desktop.evaluate('window.__phase2Native');
      await phone.evaluate('document.querySelector("button[title=Pause]")?.click()');
      const seekTarget=name==='fmab-real.mkv'?600:5;
      await phone.evaluate(`(()=>{const s=document.querySelector('input[type=range]');s.value='${seekTarget}';s.dispatchEvent(new InputEvent('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));})()`);await phone.waitFor('!document.querySelector("video").seeking');entry.seek=await phone.evaluate('document.querySelector("video").currentTime');
      if(runtime.nativePlayback){
        await desktop.waitFor(`window.__phase2Native?.state.ready && Math.abs(window.__phase2Native.state.position-${seekTarget})<0.25`,120);
        entry.windowsSeek=await desktop.evaluate('window.__phase2Native');
      }
      writeFileSync(join(out,`android-${name}.png`),await device(['exec-out','screencap','-p'],true));
      entry.videoDecoded=entry.metadata.width>0&&entry.metadata.height>0&&entry.playback.frames>0;
      if(options.includes('--libmpv')){
        await phone.evaluate('document.querySelector("video").pause()');
        const token=await phone.evaluate('new URL(document.querySelector("video").src).pathname.slice(1)');
        // Poll separately so a native bounded seek cannot exceed the CDP call timer.
        await phone.evaluate(`window.__libmpvProbe={pending:true};void window.__TAURI_INTERNALS__.invoke('probe_selected_libmpv',{token:${JSON.stringify(token)},render:${options.includes('--libmpv-render')}}).then(result=>window.__libmpvProbe={result},error=>window.__libmpvProbe={error:String(error)})`);
        if(options.includes('--libmpv-render')){
          await delay(7000);
          writeFileSync(join(out,'android-libmpv-surface.png'),await device(['exec-out','screencap','-p'],true));
          console.log('Android in-app libmpv surface captured; native episode audio sample is active');
        }
        await phone.waitFor('!window.__libmpvProbe.pending',240);
        entry.libmpv=await phone.evaluate('window.__libmpvProbe');
        if(entry.libmpv.error)throw Error(entry.libmpv.error);
        if(options.includes('--replay')){
          entry.nativeReplays=[];
          for(let replay=0;replay<2;replay++){
            console.log(`Replaying native phone sample ${replay+2}/3`);
            await phone.evaluate(`window.__libmpvProbe={pending:true};void window.__TAURI_INTERNALS__.invoke('probe_selected_libmpv',{token:${JSON.stringify(token)},render:true}).then(result=>window.__libmpvProbe={result},error=>window.__libmpvProbe={error:String(error)})`);
            await phone.waitFor('!window.__libmpvProbe.pending',240);
            const result=await phone.evaluate('window.__libmpvProbe');entry.nativeReplays.push(result);
            if(result.error)throw Error(result.error);
          }
        }
      }
      if(name==='h264-aac.mp4'&&entry.videoDecoded){
        await phone.send('DOM.enable');const {root:dom}=await phone.send('DOM.getDocument');const {nodeId}=await phone.send('DOM.querySelector',{nodeId:dom.nodeId,selector:'input[accept=".ass,.ssa,.srt,.vtt"]'});
        entry.externalSubtitleSelection='Known synthetic subtitle bytes injected as a File into the existing input to isolate renderer behavior; subtitle OS picker not tested';
        for(const subtitle of ['styled.ass','dialogue.srt']){
          const content=readFileSync(join(out,'fixtures',subtitle),'utf8');
          await phone.evaluate(`(()=>{const dt=new DataTransfer();dt.items.add(new File([${JSON.stringify(content)}],${JSON.stringify(subtitle)},{type:'text/plain'}));const input=document.querySelector('input[accept=".ass,.ssa,.srt,.vtt"]');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`);await phone.evaluate('document.querySelector("button[title=Play]")?.click()');await delay(4000);await phone.evaluate('document.querySelector("button[title=Pause]")?.click()');
          writeFileSync(join(out,`android-${subtitle}.png`),await device(['exec-out','screencap','-p'],true));
          await phone.evaluate(`(()=>{const s=document.querySelector('input[type=range]');s.value='3';s.dispatchEvent(new InputEvent('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
        }
        report.microphone={};
        const talk=()=>phone.evaluate(`document.querySelector('button[title^="Hold to Talk"]')?.click()`);
        await talk();await delay(700);report.microphone.denialTapped=await tapPermission(false);await delay(700);
        report.microphone.afterDenial=await phone.evaluate('({tracks:window.__phase2Streams.flatMap(s=>s.getTracks().map(t=>t.readyState)),status:document.querySelector("[role=status]")?.textContent})');
        await talk();await delay(700);report.microphone.grantTapped=await tapPermission(true);await delay(700);
        // Permission dialogs can blur the WebView and invalidate the first grant;
        // retry Talk after return to focus, without bypassing native permissions.
        await talk();await delay(700);
        report.microphone.afterGrant=await phone.evaluate('window.__phase2Streams.flatMap(s=>s.getAudioTracks().map(t=>({state:t.readyState,enabled:t.enabled,echoCancellation:t.getSettings().echoCancellation,noiseSuppression:t.getSettings().noiseSuppression,channelCount:t.getSettings().channelCount,sampleRate:t.getSettings().sampleRate})))');
        await delay(1500);
        const stats='(async()=>{const result=[];for(const p of window.__phase2Connections){const audio=[];for(const s of(await p.getStats()).values())if((s.type==="inbound-rtp"||s.type==="outbound-rtp")&&s.kind==="audio")audio.push({type:s.type,packetsReceived:s.packetsReceived,bytesReceived:s.bytesReceived,packetsSent:s.packetsSent,bytesSent:s.bytesSent});result.push({connection:p.connectionState,ice:p.iceConnectionState,audio});}return result;})()';
        report.voiceTransport={desktop:await desktop.evaluate(stats),android:await phone.evaluate(stats)};
        await phone.evaluate('document.querySelector("button[title=Play]")?.click()');await delay(300);
        report.microphone.afterPlay=await phone.evaluate('window.__phase2Streams.flatMap(s=>s.getTracks().map(t=>t.readyState))');await phone.evaluate('document.querySelector("button[title=Pause]")?.click()');
      }
    }catch(error){entry.failure=String(error);entry.status=await phone.evaluate('document.body.innerText').catch(()=>null);entry.mediaState=await phone.evaluate('(()=>{const v=document.querySelector("video");return {ready:v.readyState,network:v.networkState,error:v.error?.message,source:v.src,width:v.videoWidth};})()').catch(()=>null);}
  }
  if(options.includes('--hold')){
    const control=join(out,'android-listen-control.txt');writeFileSync(control,'waiting');
    writeFileSync(join(out,'android-live.json'),JSON.stringify({phone:phone.socketUrl,desktop:desktop.socketUrl,serial,pkg,pid:report.pid}));
    writeFileSync(join(out,'android-listening-probe.json'),JSON.stringify(report,null,2));console.log('Ready for listening; owned session held for up to five minutes');
    for(let n=0;n<1200&&readFileSync(control,'utf8').trim()!=='finish';n++)await delay(250);
  }
  report.fullscreen=await phone.evaluate('window.__TAURI_INTERNALS__.invoke("toggle_mobile_fullscreen")');await delay(500);writeFileSync(join(out,'android-fullscreen.png'),await device(['exec-out','screencap','-p'],true));await phone.evaluate('window.__TAURI_INTERNALS__.invoke("toggle_mobile_fullscreen")');
  report.beforeBackground=await phone.evaluate('({paused:document.querySelector("video").paused,capture:window.__phase2Streams.map(s=>s.getTracks().map(t=>t.readyState))})');
  await device(['shell','input','keyevent','KEYCODE_HOME']);await delay(500);await device(['shell','am','start','-W','-n',`${pkg}/app.syncvoice.player.MainActivity`]);await delay(500);
  report.afterResume=await phone.evaluate('({paused:document.querySelector("video").paused,capture:window.__phase2Streams.map(s=>s.getTracks().map(t=>t.readyState))})');
  report.console=phone.events;report.completed=true;
  }
}catch(error){report.failure=String(error);process.exitCode=1;}
finally{
  if(phone)report.console=phone.events;
  if(report.pid)await device(['logcat','-d',`--pid=${report.pid}`,'-v','brief']).then(log=>writeFileSync(join(out,'android-native-process.log'),log)).catch(()=>{});
  phone?.close();desktop?.close();
  if(forward)await device(['forward','--remove',`tcp:${forward}`]).catch(()=>{});
  if(brokerPort)await device(['reverse','--remove',`tcp:${brokerPort}`]).catch(()=>{});
  await device(['shell','am','force-stop',pkg]).catch(()=>{});
  if(app&&app.exitCode===null)app.kill();
  if(report.fixtures.some(f=>f.failure))process.exitCode=1;
  writeFileSync(join(out,options.includes('--native-room')?(onlyFixture&&onlyFixture!=='fmab-real.mkv'?`native-pair-${onlyFixture.replace(/[^a-z0-9.-]/gi,'')}.json`:'native-pair-probe.json'):options.includes('--libmpv-render')?'android-libmpv-surface-probe.json':options.includes('--libmpv')?'android-libmpv-client-probe.json':options.includes('--paired')?'paired-native-probe.json':options.includes('--hold')?'android-listening-probe.json':'android-native-probe.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(options.includes('--native-room')?{startedAt:report.startedAt,completed:report.completed,failure:report.failure,fixtures:report.fixtures.map(f=>({name:f.name,failure:f.failure,lifecyclePassed:f.lifecyclePassed,permissions:f.permissions,rotation:f.rotation})),console:report.console?.length}:{...report,console:report.console?.length},null,2));
}
