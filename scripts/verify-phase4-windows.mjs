// Actual app UI -> preserved room engine -> native libmpv. Local mock Drive only.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { launch } from './start.mjs';
import { connectCdp, delay } from './cdp-client.mjs';
const out=resolve('test-artifacts/phase4');mkdirSync(out,{recursive:true});
const source=JSON.parse(readFileSync('test-artifacts/phase2/real-media/source-metadata.json','utf8')).source;
const mp4=resolve('test-artifacts/phase2/fixtures/h264-aac.mp4'),size=statSync(mp4).size;
const report={startedAt:new Date().toISOString(),scope:'bundled Windows native UI with authorized real MKV and a local mock Drive; physical audio not measured',requests:[]};
const upstream=createServer((request,response)=>{
  report.requests.push({url:request.url,range:request.headers.range});
  if(request.url==='/denied'){response.writeHead(403,{'content-type':'text/plain'});response.end('Denied');return;}
  const range=/^bytes=(\d+)-(\d*)$/.exec(request.headers.range||'');
  const start=range?+range[1]:0,end=range?.[2]?Math.min(+range[2],size-1):size-1;
  if(start>=size){response.writeHead(416,{'content-range':`bytes */${size}`});response.end();return;}
  response.writeHead(range?206:200,{'content-type':'video/mp4','content-length':end-start+1,'accept-ranges':'bytes',...(range?{'content-range':`bytes ${start}-${end}/${size}`}:{})});
  const stream=createReadStream(mp4,{start,end});stream.pipe(response);response.on('close',()=>stream.destroy());
});
await new Promise(r=>upstream.listen(0,'127.0.0.1',r));
const reserve=createServer();await new Promise(r=>reserve.listen(0,'127.0.0.1',r));const debugPort=reserve.address().port;await new Promise(r=>reserve.close(r));
Object.assign(process.env,{GDRIVE_UPSTREAM_BASE_URL:`http://127.0.0.1:${upstream.address().port}`,SYNCVOICE_NATIVE_FIXTURE_DIR:resolve('test-artifacts/phase2/fixtures'),SYNCVOICE_NATIVE_REAL_FILE:source,WEBVIEW2_USER_DATA_FOLDER:resolve(out,`windows-profile-${debugPort}`),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${debugPort} --remote-debugging-address=127.0.0.1`});
let session,client;
const click=async title=>client.evaluate(`document.querySelector(${JSON.stringify(`button[title="${title}"]`)}).click()`);
async function selectLocal(name){
  await client.evaluate(`window.__TAURI_INTERNALS__.invoke('open_validation_fixture',{name:${JSON.stringify(name)}})`);
  if(await client.evaluate(`!!document.querySelector('button[title="Change Media Source (Local / GDrive)"]')`)){
    await click('Change Media Source (Local / GDrive)');
    await client.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Local File (.mkv / .mp4)'));b.click();})()`);
  }else await client.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Select Local Video'));b.click();})()`);
  await client.waitFor('window.__p4?.state.ready',160);
}
async function external(ext,text){
  const path=resolve(out,`external.${ext}`);writeFileSync(path,text);
  const {root}=await client.send('DOM.getDocument');const {nodeId}=await client.send('DOM.querySelector',{nodeId:root.nodeId,selector:'input[accept=".ass,.ssa,.srt,.vtt"]'});
  await client.send('DOM.setFileInputFiles',{nodeId,files:[path]});
  await client.waitFor('window.__p4?.state.tracks.some(t=>t.kind==="sub"&&t.external&&t.selected)',100);
}
async function drive(id){
  await click('Change Media Source (Local / GDrive)');
  await client.evaluate(`(()=>{const i=document.querySelector('input[placeholder^="e.g."]');i.value=${JSON.stringify(id)};i.dispatchEvent(new Event('input',{bubbles:true}));i.closest('form').requestSubmit();})()`);
}
try{
  session=await launch({target:'app',quiet:true});report.endpoint=session.endpoint;
  let page;for(let n=0;n<120;n++){try{page=(await(await fetch(`http://127.0.0.1:${debugPort}/json`)).json()).find(t=>t.type==='page');}catch{}if(page)break;await delay(250);}if(!page)throw Error('Native window unavailable');
  client=await connectCdp(page.webSocketDebuggerUrl);await client.waitFor('!!document.querySelector("form")');
  await client.evaluate(`(()=>{window.__p4Calls=[];const invoke=window.__TAURI_INTERNALS__.invoke;window.__TAURI_INTERNALS__.invoke=(command,args,...rest)=>{const row=command==='native_playback'?{action:args.action.kind,at:performance.now()}:null;if(row){window.__p4Calls.push(row);if(window.__p4Calls.length>100)window.__p4Calls.shift();}return invoke(command,args,...rest).then(value=>{if(row)row.done=true;return value;},error=>{if(row)row.error=String(error);throw error;});};})()`);
  report.runtime=await client.evaluate(`window.__TAURI_INTERNALS__.invoke('runtime_info')`);assert(report.runtime.nativePlayback);
  await client.evaluate(`(async()=>{window.__p4=null;await window.__TAURI_INTERNALS__.invoke('plugin:event|listen',{event:'native-playback',target:{kind:'Any'},handler:window.__TAURI_INTERNALS__.transformCallback(e=>window.__p4=e.payload)});})()`);
  await client.evaluate(`(()=>{const t=document.querySelectorAll('input[type=text]');t[0].value='PHASE4-MEDIA';t[0].dispatchEvent(new Event('input',{bubbles:true}));t[1].value='Native media check';t[1].dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('form').requestSubmit();})()`);await client.waitFor('!!document.querySelector("video")');
  await selectLocal('fmab-real.mkv');report.realLoaded=await client.evaluate('window.__p4');
  await click('Audio Tracks');await client.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('[Nebula] English'));b.scrollIntoView();b.click();})()`);
  await client.waitFor('window.__p4?.state.tracks.some(t=>t.kind==="audio"&&t.id===2&&t.selected)');
  await click('Subtitle Tracks');await client.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('[Eclipse / JySzE] English'));b.scrollIntoView();b.click();})()`);
  await client.waitFor('window.__p4?.state.tracks.some(t=>t.kind==="sub"&&t.id===3&&t.selected)');
  await client.evaluate(`(()=>{const s=document.querySelector('input[type=range]');s.value='600';s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await client.waitFor('window.__p4?.state.ready&&Math.abs(window.__p4.state.position-600)<0.3',160);report.seekAndTracks=await client.evaluate('window.__p4');
  await click('Play');await client.waitFor('!window.__p4.state.paused&&window.__p4.state.position>600.4');await click('Pause');await client.waitFor('window.__p4.state.paused');
  await external('vtt','WEBVTT\n\ncue\n09:59.000 --> 10:10.000\n<i>Phase4 native WebVTT</i>\n');
  report.externalVtt=await client.evaluate('window.__p4');
  await click('Subtitle Tracks');await client.evaluate(`(()=>{const i=document.querySelector('input[aria-label="Subtitle delay in seconds"]');i.scrollIntoView();i.value='0.6';i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  report.delayInput=await client.evaluate(`document.querySelector('input[aria-label="Subtitle delay in seconds"]').value`);assert.equal(report.delayInput,'0.6');
  await click('Subtitle Tracks');
  const capture=spawn('powershell',['-NoProfile','-File',resolve('scripts/capture-native-window.ps1'),'-ProcessId',String(session.children[0].pid),'-OutputPath',resolve(out,'windows-external-subtitle.png')],{windowsHide:true});await once(capture,'exit');assert.equal(capture.exitCode,0);
  await drive('phase4-mp4');
  await client.waitFor('window.__p4?.token.includes("/api/gdrive/stream/phase4-mp4")&&window.__p4.state.ready',160);
  report.drive=await client.evaluate('window.__p4');assert(report.drive.state.duration<11&&report.drive.state.duration>9);assert(!report.drive.state.tracks.some(t=>t.external));
  await click('Play');await client.waitFor('!window.__p4.state.paused&&window.__p4.state.position>0.4');await click('Pause');
  await client.evaluate(`(()=>{const s=document.querySelector('input[type=range]');s.value='5';s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));})()`);await client.waitFor('window.__p4.state.ready&&Math.abs(window.__p4.state.position-5)<0.3');report.driveSeek=true;
  await selectLocal('h264-aac.mp4');await client.waitFor('!window.__p4.token.includes("http")&&window.__p4.state.ready');report.returnedLocal=await client.evaluate('window.__p4');
  await drive('denied');await client.waitFor('!!window.__p4?.error',180);report.deniedError=await client.evaluate('window.__p4.error');
  await selectLocal('h264-aac.mp4');await client.waitFor('window.__p4.state.ready&&!window.__p4.error');report.recoveredFromDenied=true;
  await click('Leave Room');await client.waitFor('!!document.querySelector("form")');report.passed=true;
}catch(error){report.failure=String(error.stack||error);if(client){report.calls=await client.evaluate('window.__p4Calls').catch(()=>null);report.visibility=await client.evaluate('({hidden:document.hidden,height:innerHeight})').catch(()=>null);report.body=await client.evaluate('document.body.innerText').catch(()=>null);report.lastUpdate=await client.evaluate('window.__p4').catch(()=>null);report.console=client.events;}process.exitCode=1;}
finally{
  if(client){await client.evaluate(`window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(()=>{});client.close();}
  await session?.stop();upstream.closeAllConnections();await new Promise(r=>upstream.close(r));
  writeFileSync(resolve(out,'windows-media-gate.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,failure:report.failure,real:!!report.realLoaded,externalVtt:!!report.externalVtt,drive:!!report.drive,driveSeek:report.driveSeek,returnedLocal:!!report.returnedLocal,recoveredFromDenied:report.recoveredFromDenied,deniedError:report.deniedError},null,2));
}
