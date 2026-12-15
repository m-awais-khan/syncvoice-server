import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { launch } from './start.mjs';
import { connectCdp, delay } from './cdp-client.mjs';
const out=resolve('test-artifacts/phase4');mkdirSync(out,{recursive:true});
const reserve=createServer().listen(0,'127.0.0.1');await once(reserve,'listening');const port=reserve.address().port;await new Promise(r=>reserve.close(r));
Object.assign(process.env,{SYNCVOICE_WEBVIEW_BASELINE:'1',SYNCVOICE_NATIVE_FIXTURE_DIR:resolve('test-artifacts/phase2/fixtures'),WEBVIEW2_USER_DATA_FOLDER:resolve(out,`webview-profile-${port}`),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`});
let session,client;const report={startedAt:new Date().toISOString(),scope:'actual bundled Windows WebView worker and JASSUB fallback'};
try{
  session=await launch({target:'app',quiet:true});
  let page;for(let n=0;n<120;n++){try{page=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t=>t.type==='page');}catch{}if(page)break;await delay(250);}if(!page)throw Error('WebView unavailable');
  client=await connectCdp(page.webSocketDebuggerUrl);await client.waitFor('!!document.querySelector("form")');
  report.runtime=await client.evaluate(`window.__TAURI_INTERNALS__.invoke('runtime_info')`);assert.equal(report.runtime.nativePlayback,false);
  await client.evaluate(`(()=>{const WorkerClass=window.Worker;window.__p4Workers=[];window.Worker=class extends WorkerClass{constructor(...args){super(...args);const row={url:String(args[0]),messages:0,terminated:false};window.__p4Workers.push(row);this.addEventListener('message',()=>row.messages++);const terminate=this.terminate.bind(this);this.terminate=()=>{row.terminated=true;terminate();};}};})()`);
  await client.evaluate(`document.querySelector('form').requestSubmit()`);await client.waitFor('!!document.querySelector("video")');
  await client.evaluate(`window.__TAURI_INTERNALS__.invoke('open_validation_fixture',{name:'h264-multiaudio-ass.mkv'})`);
  await client.evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Select Local Video')).click()`);
  await client.waitFor('document.querySelector("video").readyState>=3||!!document.querySelector("video").error',160);
  report.media=await client.evaluate('(()=>{const v=document.querySelector("video");return {width:v.videoWidth,height:v.videoHeight,duration:v.duration,error:v.error?.message};})()');assert(report.media.width>0);
  await client.evaluate(`document.querySelector('button[title="Subtitle Tracks"]').click()`);
  await client.waitFor(`[...document.querySelectorAll('button')].some(b=>b.textContent.includes('[ASS]'))`,240);
  report.tracks=await client.evaluate(`[...document.querySelectorAll('button')].filter(b=>b.textContent.includes('[ASS]')||b.textContent.includes('[SRT]')).map(b=>({label:b.textContent,disabled:b.disabled}))`);assert.equal(report.tracks.length,2);
  await client.evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('[ASS]')).click()`);
  await client.waitFor('!!document.querySelector("canvas")',160);
  await client.evaluate(`(()=>{const s=document.querySelector('input[type=range]');s.value='2.5';s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await delay(4200); // Let transient controls leave the subtitle baseline.
  writeFileSync(resolve(out,'webview-ass.png'),Buffer.from((await client.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await client.evaluate(`window.dispatchEvent(new MouseEvent('mousemove'));document.querySelector('button[title="Subtitle Tracks"]').click()`);
  await client.evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('[SRT]')).click()`);await delay(4200);
  // Hide only transient controls in this capture to inspect the caption baseline.
  // The renderer/video remain untouched; auto-hide behavior is a later UI gate.
  await client.evaluate(`(()=>{const b=document.querySelector('button[title="Play"]');window.__p4Bar=b?.closest('[class*="absolute"]');if(window.__p4Bar)window.__p4Bar.style.opacity='0';})()`);
  writeFileSync(resolve(out,'webview-srt.png'),Buffer.from((await client.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await client.evaluate(`if(window.__p4Bar)window.__p4Bar.style.opacity=''`);report.srtCaptureHidesTransientControls=true;
  report.workers=await client.evaluate('window.__p4Workers');assert(report.workers.some(w=>w.url.includes('mkvExtract')&&w.messages===1&&w.terminated));
  await client.evaluate(`document.querySelector('button[title="Leave Room"]').click()`);await client.waitFor('!!document.querySelector("form")');await delay(200);
  report.afterLeave=await client.evaluate('window.__p4Workers');assert(report.afterLeave.every(w=>w.terminated));report.passed=true;
}catch(error){report.failure=String(error.stack||error);if(client){report.body=await client.evaluate('document.body.innerText').catch(()=>null);report.console=client.events;}process.exitCode=1;}
finally{if(client){await client.evaluate(`window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(()=>{});client.close();}await session?.stop();writeFileSync(resolve(out,'webview-media-gate.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
