// Actual room buttons -> native adapter -> in-process libmpv -> owned HWND.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { connectCdp, delay } from './cdp-client.mjs';
const root=resolve('.'),out=resolve('test-artifacts/phase2');
const source=JSON.parse(readFileSync(resolve(out,'real-media/source-metadata.json'),'utf8')).source;
const reservation=createServer().listen(0,'127.0.0.1');await once(reservation,'listening');const port=reservation.address().port;await new Promise(r=>reservation.close(r));
const app=spawn(resolve('frontend/src-tauri/target/debug/syncvoice.exe'),[],{cwd:root,windowsHide:true,env:{...process.env,SYNCVOICE_NATIVE_FIXTURE_DIR:resolve(out,'fixtures'),SYNCVOICE_NATIVE_REAL_FILE:source,WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`}});
let cdp;const report={startedAt:new Date().toISOString(),physicalAudio:'not measured'};
try {
  let page;for(let n=0;n<120;n++){try{page=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t=>t.type==='page');}catch{}if(page)break;await delay(250);}if(!page)throw Error('Native app not available');
  cdp=await connectCdp(page.webSocketDebuggerUrl);await cdp.waitFor('!!document.querySelector("form")');
  report.runtime=await cdp.evaluate('window.__TAURI_INTERNALS__.invoke("runtime_info")');if(!report.runtime.nativePlayback)throw Error('Native playback not enabled');
  report.unselectedTokenRejected=await cdp.evaluate(`window.__TAURI_INTERNALS__.invoke('native_playback',{session:crypto.randomUUID(),action:{kind:'load',token:'unselected'}}).then(()=>false,error=>String(error).includes('Selection expired'))`);
  if(!report.unselectedTokenRejected)throw Error('Native descriptor scope check failed');
  await cdp.evaluate(`(async()=>{window.__nativeRoomUpdates=[];await window.__TAURI_INTERNALS__.invoke('plugin:event|listen',{event:'native-playback',target:{kind:'Any'},handler:window.__TAURI_INTERNALS__.transformCallback(e=>{window.__nativeRoomUpdates.push(e.payload);if(window.__nativeRoomUpdates.length>50)window.__nativeRoomUpdates.shift();})});})()`);
  await cdp.evaluate(`(()=>{const t=document.querySelectorAll('input[type=text]');t[0].value='NATIVE-ROOM-PLAYER';t[0].dispatchEvent(new Event('input',{bubbles:true}));t[1].value='Windows native';t[1].dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('form').requestSubmit();})()`);await cdp.waitFor('!!document.querySelector("video")');
  await cdp.evaluate(`window.__TAURI_INTERNALS__.invoke('open_validation_fixture',{name:'fmab-real.mkv'})`);
  await cdp.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Select Local Video'));b.click();})()`);
  await cdp.waitFor('window.__nativeRoomUpdates.at(-1)?.state.ready',120);
  report.loaded=await cdp.evaluate('window.__nativeRoomUpdates.at(-1)');
  await cdp.evaluate('document.querySelector("button[title=Play]").click()');await cdp.waitFor('window.__nativeRoomUpdates.at(-1)?.state.position>0.5 && !window.__nativeRoomUpdates.at(-1)?.state.paused',120);
  report.playing=await cdp.evaluate('window.__nativeRoomUpdates.at(-1)');
  await cdp.evaluate('document.querySelector("button[title=Pause]")?.click()');await cdp.waitFor('window.__nativeRoomUpdates.at(-1)?.state.paused');
  await cdp.evaluate(`(()=>{const s=document.querySelector('input[type=range]');s.value='600';s.dispatchEvent(new InputEvent('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await cdp.waitFor('(()=>{const s=window.__nativeRoomUpdates.at(-1)?.state;return s?.ready && Math.abs(s.position-600)<0.25;})()',120);
  report.seek=await cdp.evaluate('window.__nativeRoomUpdates.at(-1)');
  await cdp.evaluate(`document.querySelector('button[title="Audio Tracks"]').click()`);
  await cdp.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('[Nebula] English'));if(!b)throw Error('English audio option missing');b.click();})()`);
  await cdp.waitFor('window.__nativeRoomUpdates.at(-1)?.state.tracks.some(t=>t.kind==="audio"&&t.id===2&&t.selected)');
  await cdp.evaluate(`document.querySelector('button[title="Subtitle Tracks"]').click()`);
  await cdp.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('[Eclipse / JySzE] English'));if(!b)throw Error('English subtitle option missing');b.click();})()`);
  await cdp.waitFor('window.__nativeRoomUpdates.at(-1)?.state.tracks.some(t=>t.kind==="sub"&&t.id===3&&t.selected)');
  await delay(500); report.selectedTracks=await cdp.evaluate('window.__nativeRoomUpdates.at(-1)');
  report.body=await cdp.evaluate('document.body.innerText');
  const capture=spawn('powershell',['-NoProfile','-File',resolve('scripts/capture-native-window.ps1'),'-ProcessId',String(app.pid),'-OutputPath',resolve(out,'native-room-player.png')],{windowsHide:true});await once(capture,'exit');report.captureExit=capture.exitCode;
  if(process.argv.includes('--hold')){console.log('Native episode ready; leaving owned test open for 60 seconds');await delay(60000);}
  report.nativeControlsHeight=await cdp.evaluate('innerHeight');
  await cdp.evaluate(`(()=>{const b=document.querySelector('button[title="Leave Room"]');if(!b)throw Error('Leave Room button missing');b.click();})()`);
  await cdp.waitFor(`!!document.querySelector('form') && innerHeight>${report.nativeControlsHeight}`,120);
  report.leftRoomAndRestoredWebview=true;
  report.passed=true;
}catch(error){report.failure=String(error);if(cdp)report.body=await cdp.evaluate('document.body.innerText').catch(()=>null);process.exitCode=1;}
finally {if(cdp){report.updates=await cdp.evaluate('window.__nativeRoomUpdates').catch(()=>[]);await cdp.evaluate('window.__TAURI_INTERNALS__.invoke("finish_validation")').catch(()=>{});cdp.close();}await Promise.race([once(app,'exit'),delay(3000)]);report.exitCode=app.exitCode;if(app.exitCode===null)app.kill();writeFileSync(resolve(out,'native-room-player.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({...report,updates:report.updates?.length,loaded:report.loaded?.state,playing:report.playing?.state,seek:report.seek?.state},null,2));}
