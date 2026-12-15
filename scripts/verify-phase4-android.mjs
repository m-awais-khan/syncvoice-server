// Phone UI, SAF, native controls and mock Drive over Wi-Fi. No media upload.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createReadStream, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { launch } from './start.mjs';
import { connectCdp, delay } from './cdp-client.mjs';
const serial=process.argv[2],host=process.argv[3];if(!serial||!/^[\w.-]+$/.test(serial)||!host)throw Error('Usage: serial shared-desktop-IPv4');
const out=resolve('test-artifacts/phase4');mkdirSync(out,{recursive:true});
const adb=resolve('.tools/android-sdk/platform-tools/adb.exe'),pkg='app.syncvoice.player.debug',apk=resolve('frontend/src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk');
const mp4=resolve('test-artifacts/phase2/fixtures/h264-aac.mp4'),size=statSync(mp4).size;
const report={startedAt:new Date().toISOString(),scope:'actual Android native media; Wi-Fi mock Drive; physical audio/latency not measured',requests:[]};
const upstream=createServer((req,res)=>{
  report.requests.push({url:req.url,range:req.headers.range});
  const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||''),start=range?+range[1]:0,end=range?.[2]?Math.min(+range[2],size-1):size-1;
  if(start>=size){res.writeHead(416,{'content-range':`bytes */${size}`});res.end();return;}
  res.writeHead(range?206:200,{'content-type':'video/mp4','content-length':end-start+1,'accept-ranges':'bytes',...(range?{'content-range':`bytes ${start}-${end}/${size}`}:{})});
  const stream=createReadStream(mp4,{start,end});stream.pipe(res);res.on('close',()=>stream.destroy());
});
await new Promise(r=>upstream.listen(0,'127.0.0.1',r));process.env.GDRIVE_UPSTREAM_BASE_URL=`http://127.0.0.1:${upstream.address().port}`;
let session,client,forward,started=false;
async function device(args,binary=false){return new Promise((yes,no)=>{
  const p=spawn(adb,['-s',serial,...args],{windowsHide:true});const chunks=[];let err='';const timer=setTimeout(()=>{p.kill();no(Error(`adb timed out: ${args[0]}`));},180000);
  p.stdout.on('data',d=>chunks.push(d));p.stderr.on('data',d=>err+=d);p.on('error',no);p.on('exit',code=>{clearTimeout(timer);code===0?yes(binary?Buffer.concat(chunks):Buffer.concat(chunks).toString().trim()):no(Error(err||Buffer.concat(chunks).toString()));});
});}
async function tap(labels){await device(['shell','uiautomator','dump','--compressed','/data/local/tmp/syncvoice-phase4-ui.xml']);const xml=await device(['shell','cat','/data/local/tmp/syncvoice-phase4-ui.xml']);
  for(const node of xml.matchAll(/<node\b[^>]*>/g)){const text=node[0].match(/text="([^"]*)"/)?.[1]||'',desc=node[0].match(/content-desc="([^"]*)"/)?.[1]||'';
    if(labels.some(l=>text===l||text===l.replace(/\.(mkv|mp4|vtt)$/,'')||desc===l||desc.startsWith(l+','))){const b=node[0].match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);if(b){await device(['shell','input','tap',String(Math.round((+b[1]+ +b[3])/2)),String(Math.round((+b[2]+ +b[4])/2))]);return true;}}
  }return false;
}
async function choose(name,folder){
  await delay(600);if(await tap([name]))return;await tap(['Show roots','Open navigation drawer']);await delay(200);
  if(!await tap(['Downloads','Download']))throw Error('Downloads root not found');await delay(400);
  if(!await tap([folder]))throw Error('Dedicated test folder not found');await delay(600);if(await tap([name]))return;
  // USB-copied text files may be absent from Downloads' indexed collection.
  // The scoped storage provider can list the same owned fixture directly.
  await tap(['Show roots','Open navigation drawer']);await delay(300);
  if(await tap(['SCV41','Internal storage','Internal shared storage'])){
    await delay(400);if(await tap(['Download','Downloads'])){await delay(300);if(await tap([folder])){await delay(500);if(await tap([name]))return;}}
  }
  throw Error(`Known fixture ${name} not found in the scoped provider`);
}
const click=async title=>client.evaluate(`document.querySelector(${JSON.stringify(`button[title="${title}"]`)}).click()`);
async function local(name){
  if(await client.evaluate(`!!document.querySelector('button[title="Change Media Source (Local / GDrive)"]')`)){await click('Change Media Source (Local / GDrive)');await client.evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Local File (.mkv / .mp4)')).click()`);}
  else await client.evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Select Local Video')).click()`);
  await choose(name,'SyncVoicePhase2');await client.waitFor('window.__p4?.state.ready',200);
}
try{
  report.install=process.argv.includes('--installed')?'Reused same APK already installed in this gate session':await device(['install','-r',apk]);console.log('Phase4 native APK ready');
  session=await launch({target:'app',mode:'lan',host,quiet:true});report.endpoint=session.endpoint;
  const reversed=await device(['reverse','--list']),port=new URL(session.endpoint.advertisedHttpUrl).port;assert(!reversed.split(/\s+/).includes(`tcp:${port}`));report.noBrokerReverse=true;
  const subtitle=resolve(out,'android-external.vtt');writeFileSync(subtitle,'WEBVTT\n\ncue\n09:59.000 --> 10:10.000\n<i>Phase4 phone WebVTT</i>\n');
  await device(['shell','mkdir','-p','/sdcard/Download/SyncVoicePhase4']);await device(['push',subtitle,'/sdcard/Download/SyncVoicePhase4/external.vtt']);
  await device(['shell','am','broadcast','-a','android.intent.action.MEDIA_SCANNER_SCAN_FILE','-d','file:///sdcard/Download/SyncVoicePhase4/external.vtt']);
  await device(['shell','am','force-stop',pkg]);await device(['shell','am','start','-W','-n',`${pkg}/app.syncvoice.player.MainActivity`]);started=true;
  let socket;for(let n=0;n<60;n++){const pid=await device(['shell','pidof',pkg]).catch(()=>'');socket=(await device(['shell','cat','/proc/net/unix'])).split('\n').map(s=>s.trim().split(/\s+/).at(-1)).find(s=>s?.endsWith(`webview_devtools_remote_${pid}`));if(socket)break;await delay(250);}if(!socket)throw Error('Unlock the foreground phone app for the device check');
  forward=await device(['forward','tcp:0',`localabstract:${socket.replace(/^@/,'')}`]);let page;for(let n=0;n<40;n++){page=(await(await fetch(`http://127.0.0.1:${forward}/json`)).json()).find(t=>t.type==='page'&&/tauri.localhost/.test(t.url));if(page)break;await delay(250);}if(!page)throw Error('Bundled phone page unavailable');
  client=await connectCdp(page.webSocketDebuggerUrl);await client.waitFor('!!document.querySelector("form")');
  await client.evaluate(`(()=>{window.__p4Calls=[];const invoke=window.__TAURI_INTERNALS__.invoke;window.__TAURI_INTERNALS__.invoke=(command,args,...rest)=>{const row=command==='native_playback'?{action:args.action,at:performance.now()}:null;if(row){window.__p4Calls.push(row);if(window.__p4Calls.length>100)window.__p4Calls.shift();}return invoke(command,args,...rest).then(value=>{if(row)row.done=true;return value;},error=>{if(row)row.error=String(error);throw error;});};})()`);
  report.runtime=await client.evaluate(`window.__TAURI_INTERNALS__.invoke('runtime_info')`);assert(report.runtime.nativePlayback);
  await client.evaluate(`(async()=>{window.__p4=null;window.__p4Timeline=[];await window.__TAURI_INTERNALS__.invoke('plugin:event|listen',{event:'native-playback',target:{kind:'Any'},handler:window.__TAURI_INTERNALS__.transformCallback(e=>{window.__p4=e.payload;const s=e.payload.state;window.__p4Timeline.push({at:performance.now(),position:s.position,paused:s.paused,ready:s.ready,seeking:s.seeking,error:e.payload.error});if(window.__p4Timeline.length>250)window.__p4Timeline.shift();})});})()`);
  await client.evaluate(`(()=>{const u=document.querySelector('input[type=url]');u.value=${JSON.stringify(session.endpoint.advertisedHttpUrl)};u.dispatchEvent(new Event('input',{bubbles:true}));const t=document.querySelectorAll('input[type=text]');t[0].value='PHASE4-PHONE';t[0].dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('form').requestSubmit();})()`);await client.waitFor('!!document.querySelector("video")',160);
  await local('fmab-real.mkv');report.real=await client.evaluate('window.__p4');
  await click('Audio Tracks');await client.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('[Nebula] English'));b.scrollIntoView();b.click();})()`);await client.waitFor('window.__p4.state.tracks.some(t=>t.kind==="audio"&&t.id===2&&t.selected)');
  await click('Subtitle Tracks');await client.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('[Eclipse / JySzE] English'));b.scrollIntoView();b.click();})()`);await client.waitFor('window.__p4.state.tracks.some(t=>t.kind==="sub"&&t.id===3&&t.selected)');
  await client.evaluate(`(()=>{const s=document.querySelector('input[type=range]');s.value='600';s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));})()`);await client.waitFor('window.__p4.state.ready&&Math.abs(window.__p4.state.position-600)<0.3',160);report.seekAndTracks=await client.evaluate('window.__p4');
  report.beforePlay=await client.evaluate('({native:window.__p4,buttons:[...document.querySelectorAll("button")].map(b=>b.title),hidden:document.hidden})');
  await click('Play');report.afterPlayClick=await client.evaluate('({buttons:[...document.querySelectorAll("button")].map(b=>b.title),status:document.querySelector("[role=status]")?.textContent,hidden:document.hidden})');await client.waitFor('!window.__p4.state.paused&&window.__p4.state.position>600.3',160);report.playSample=await client.evaluate('window.__p4');await click('Pause');await client.waitFor('window.__p4.state.paused');
  await click('Subtitle Tracks');await client.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Open ASS / SRT / VTT'));b.scrollIntoView();b.click();})()`);await choose('external.vtt','SyncVoicePhase4');await client.waitFor('window.__p4.state.ready&&window.__p4.state.tracks.some(t=>t.kind==="sub"&&t.external&&t.selected)',200);
  await click('Subtitle Tracks');await client.evaluate(`(()=>{const i=document.querySelector('input[aria-label="Subtitle delay in seconds"]');i.scrollIntoView();i.value='0.6';i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  report.delayInput=await client.evaluate(`document.querySelector('input[aria-label="Subtitle delay in seconds"]').value`);assert.equal(report.delayInput,'0.6');await click('Subtitle Tracks');
  await client.evaluate(`(()=>{const s=document.querySelector('input[type=range]');s.value='602';s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));})()`);await client.waitFor('window.__p4.state.ready&&Math.abs(window.__p4.state.position-602)<0.3',200);await delay(500);report.external=await client.evaluate('window.__p4');
  writeFileSync(resolve(out,'android-external-subtitle.png'),await device(['exec-out','screencap','-p'],true));
  await click('Change Media Source (Local / GDrive)');await client.evaluate(`(()=>{const i=document.querySelector('input[placeholder^="e.g."]');i.value='phase4-mp4';i.dispatchEvent(new Event('input',{bubbles:true}));i.closest('form').requestSubmit();})()`);await client.waitFor('window.__p4?.token.includes("/api/gdrive/stream/phase4-mp4")&&window.__p4.state.ready',200);report.drive=await client.evaluate('window.__p4');assert(report.drive.state.duration<11);
  await click('Play');await client.waitFor('!window.__p4.state.paused&&window.__p4.state.position>0.3',160);await click('Pause');
  await client.evaluate(`(()=>{const s=document.querySelector('input[type=range]');s.value='5';s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));})()`);await client.waitFor('window.__p4.state.ready&&Math.abs(window.__p4.state.position-5)<0.3',160);report.driveSeek=true;
  await local('h264-aac.mp4');await client.waitFor('!window.__p4.token.includes("http")&&window.__p4.state.ready');report.returnedLocal=await client.evaluate('window.__p4');assert(!report.returnedLocal.state.tracks.some(t=>t.external));
  await click('Leave Room');await client.waitFor('!!document.querySelector("form")');report.passed=true;
}catch(error){report.failure=String(error.stack||error);if(client){report.timeline=await client.evaluate('window.__p4Timeline').catch(()=>null);report.subtitleAccept=await client.evaluate(`[...document.querySelectorAll('input[type=file]')].map(i=>i.accept)`).catch(()=>null);report.calls=await client.evaluate('window.__p4Calls').catch(()=>null);report.body=await client.evaluate('document.body.innerText').catch(()=>null);report.last=await client.evaluate('window.__p4').catch(()=>null);report.console=client.events;}process.exitCode=1;}
finally{
  client?.close();if(started)await device(['shell','am','force-stop',pkg]).catch(()=>{});if(forward)await device(['forward','--remove',`tcp:${forward}`]).catch(()=>{});await session?.stop();upstream.closeAllConnections();await new Promise(r=>upstream.close(r));
  writeFileSync(resolve(out,'android-media-gate.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,failure:report.failure,real:!!report.real,external:!!report.external,drive:!!report.drive,driveSeek:report.driveSeek,returnedLocal:!!report.returnedLocal},null,2));
}
