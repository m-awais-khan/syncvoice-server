// Matched two-Windows native playback/UI sample. No audible/physical timing claim.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {launch} from './start.mjs';
import {connectCdp,delay} from './cdp-client.mjs';
const label=process.argv.find(a=>a.startsWith('--label='))?.slice(8);
if(!['before','after'].includes(label))throw Error('Use --label=before or --label=after');
const out=resolve('test-artifacts/phase6');mkdirSync(out,{recursive:true});
const sessions=[],clients=[];
const report={at:new Date().toISOString(),label,scope:'Same Windows machine, private broker, two native libmpv players, same real MKV and 20-second playback window. Software observations, not physical latency, Android or endurance acceptance.'};
const room='UI-'+randomUUID().slice(0,8).toUpperCase();
async function port(){const s=createServer().listen(0,'127.0.0.1');await once(s,'listening');const p=s.address().port;await new Promise(r=>s.close(r));return p;}
async function app(broker){const p=await port();Object.assign(process.env,{WEBVIEW2_USER_DATA_FOLDER:resolve(out,`profile-${label}-${p}`),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${p} --remote-debugging-address=127.0.0.1`,SYNCVOICE_NATIVE_FIXTURE_DIR:resolve('test-artifacts/phase2/fixtures'),SYNCVOICE_NATIVE_REAL_FILE:JSON.parse(readFileSync('test-artifacts/phase2/real-media/source-metadata.json','utf8')).source});
 const session=await launch({target:'app',mode:broker?'remote':'private',broker,quiet:true});sessions.push(session);
 let page;for(let n=0;n<100&&!page;n++){try{page=(await(await fetch(`http://127.0.0.1:${p}/json/list`)).json()).find(t=>t.type==='page');}catch{}if(!page)await delay(250);}
 if(!page)throw Error('Native WebView did not start');const client=await connectCdp(page.webSocketDebuggerUrl);clients.push(client);await client.waitFor('!!document.querySelector("[data-welcome],form")');await client.send('Performance.enable');
 await client.evaluate(`(async()=>{window.__native=null;window.__nativeAt=0;window.__nativeGaps=[];await window.__TAURI_INTERNALS__.invoke('plugin:event|listen',{event:'native-playback',target:{kind:'Any'},handler:window.__TAURI_INTERNALS__.transformCallback(e=>{if(window.__nativeAt)window.__nativeGaps.push(performance.now()-window.__nativeAt);window.__native=e.payload;window.__nativeAt=performance.now();})});})()`);
 return {client,endpoint:session.endpoint};
}
async function join(c,name,intent){await c.evaluate(`(()=>{document.querySelector('button[data-room-entry="${intent}"]')?.click();const input=(id,value)=>{const el=document.querySelector(id);el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));};input('#join-room-code',${JSON.stringify(room)});input('#join-nickname',${JSON.stringify(name)});document.querySelector('input[name="room-intent"][value="${intent}"]')?.click();document.querySelector('form').requestSubmit();})()`);await c.waitFor('!!document.querySelector("video")',160);}
const click=(c,selector)=>c.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
const metrics=async c=>Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
const quantile=(values,p)=>[...values].sort((a,b)=>a-b)[Math.floor((values.length-1)*p)];
try{
 const a=await app(),b=await app(a.endpoint.httpUrl),owner=a.client,guest=b.client;
 if(label==='before'){const shot=await owner.send('Page.captureScreenshot',{format:'png'});writeFileSync(resolve(out,'before-welcome.png'),Buffer.from(shot.data,'base64'));}
 await join(owner,'UI owner','create');await join(guest,'UI guest','join');
 report.fileOpenMs=[];
 for(const c of [owner,guest]){await c.evaluate(`window.__TAURI_INTERNALS__.invoke('open_validation_fixture',{name:'fmab-real.mkv'})`);const start=Date.now();await c.evaluate(`[...document.querySelectorAll('button')].find(b=>/^(Select Local Video|Choose local video)$/.test(b.textContent.trim())).click()`);await c.waitFor('window.__native?.state.ready',160);report.fileOpenMs.push(Date.now()-start);}
 await delay(1500);
 await owner.evaluate(`(()=>{const s=document.querySelector('input[aria-label="Playback position"]');s.value='600';s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 for(const c of clients)await c.waitFor('window.__native?.state.ready&&Math.abs(window.__native.state.position-600)<1',160);
 const start=Date.now();await click(owner,'button[title="Play"]');for(const c of clients)await c.waitFor('window.__native?.state.ready&&!window.__native.state.paused',160);report.playCommandToObservedMs=Date.now()-start;
 await owner.evaluate('document.activeElement?.blur()');await guest.evaluate('document.activeElement?.blur()');
 const initial=await Promise.all(clients.map(metrics)),samples=[],sampleStart=Date.now();
 for(let n=0;n<80;n++){samples.push(await Promise.all(clients.map(c=>c.evaluate(`({wall:Date.now(),age:performance.now()-window.__nativeAt,state:window.__native.state,error:window.__native.error,art:!!document.querySelector('[data-welcome-art]')})`))));await delay(250);}
 report.elapsedMs=Date.now()-sampleStart;const final=await Promise.all(clients.map(metrics));
 report.ui=final.map((m,i)=>({taskMs:(m.TaskDuration-initial[i].TaskDuration)*1000,scriptMs:(m.ScriptDuration-initial[i].ScriptDuration)*1000,layoutMs:(m.LayoutDuration-initial[i].LayoutDuration)*1000,heapBytes:m.JSHeapUsedSize,nodes:m.Nodes}));
 report.playback={samples:samples.length,readyFraction:samples.flat().filter(s=>s.state.ready).length/(samples.length*2),errors:samples.flat().filter(s=>s.error).map(s=>s.error),welcomeArtMounted:samples.some(pair=>pair.some(s=>s.art)),stateAgeP95Ms:quantile(samples.flat().map(s=>s.age),.95),softwarePositionDifferenceP95Ms:quantile(samples.map(([a,b])=>Math.abs((a.state.position+a.age/1000)-(b.state.position+b.age/1000))*1000),.95)};
 assert.equal(report.playback.errors.length,0);assert.equal(report.playback.readyFraction,1);assert.equal(report.playback.welcomeArtMounted,false);
 await click(guest,'button[title="Pause"]');for(const c of clients)await c.waitFor('window.__native?.state.ready&&window.__native.state.paused',160);
 report.paused=await Promise.all(clients.map(c=>c.evaluate('window.__native.state')));report.passed=true;
}catch(error){report.failure=String(error);process.exitCode=1;}
finally{for(const c of clients){await c.evaluate(`window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(()=>{});c.close();}for(const s of sessions.reverse())await s.stop();report.artifactSha256=createHash('sha256').update(readFileSync('frontend/src-tauri/target/debug/syncvoice.exe')).digest('hex');writeFileSync(resolve(out,`${label}-performance.json`),JSON.stringify(report,null,2));console.log(JSON.stringify({...report,paused:report.paused?.map(s=>({position:s.position,ready:s.ready,hardware:s.hardware_decoder}))},null,2));}
