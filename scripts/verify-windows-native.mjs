// Runs only SyncVoice's development executable, with an opt-in fixture directory.
// Uses WebView2 DevTools for repeatable integration evidence. The OS picker is replaced
// by the debug fixture command; real picker, microphone and physical audio checks remain manual.
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { once } from "node:events";
const root = fileURLToPath(new URL("../", import.meta.url));
const out = join(root,"test-artifacts/phase2"); mkdirSync(out,{recursive:true});
const delay = (ms) => new Promise(resolve=>setTimeout(resolve,ms));
const reservation = createServer(); reservation.listen(0,"127.0.0.1"); await once(reservation,"listening");
const port = reservation.address().port; await new Promise(resolve=>reservation.close(resolve));
const app = spawn(join(root,"frontend/src-tauri/target/debug/syncvoice.exe"), [], {
  cwd:root, windowsHide:true, env:{...process.env, SYNCVOICE_WEBVIEW_BASELINE:'1', SYNCVOICE_NATIVE_FIXTURE_DIR:join(out,"fixtures"), WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`},
});
let log=""; app.stdout?.on("data",data=>{log+=data;}); app.stderr?.on("data",data=>{log+=data;});
let socket, broker;
const report={startedAt:new Date().toISOString(), platform:"Windows WebView2", picker:"OS dialog replaced with opt-in local fixture provider", physicalAudio:"Not measured", fixtures:[]};
try {
  let target;
  for(let attempt=0;attempt<120;attempt++){
    if(app.exitCode!==null) throw new Error(`App exited: ${app.exitCode}; ${log}`);
    try { const targets=await (await fetch(`http://127.0.0.1:${port}/json`)).json(); target=targets.find(target=>target.type==="page" && /tauri\.localhost/.test(target.url)); if(target) break; } catch{}
    await delay(500);
  }
  if(!target) throw new Error(`Native WebView2 debug target not found. ${log}`);
  socket=new WebSocket(target.webSocketDebuggerUrl); await once(socket,"open");
  let next=0; const pending=new Map(); report.console=[];
  socket.addEventListener("message",event=>{
    const message=JSON.parse(event.data);
    if(message.id){const request=pending.get(message.id); if(request){pending.delete(message.id);message.error?request.reject(new Error(JSON.stringify(message.error))):request.resolve(message.result);}}
    else if(message.method==="Runtime.exceptionThrown" || message.method==="Log.entryAdded") report.console.push(message);
  });
  async function send(method,params={}){
    const id=++next; return Promise.race([new Promise((resolve,reject)=>{pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));}),delay(20000).then(()=>{throw new Error(`Timeout: ${method}`);})]);
  }
  async function evaluate(expression){const result=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true,userGesture:true});if(result.exceptionDetails)throw new Error(JSON.stringify(result.exceptionDetails));return result.result.value;}
  async function waitFor(expression,attempts=40){for(let n=0;n<attempts;n++){if(await evaluate(expression))return;await delay(250);}throw new Error(`Timeout waiting for ${expression}`);}
  await send("Runtime.enable"); await send("Log.enable");
  await waitFor('document.querySelector("form") && window.__TAURI_INTERNALS__');
  report.runtime=await evaluate('window.__TAURI_INTERNALS__.invoke("runtime_info")'); broker=report.runtime.brokerHttpUrl;
  const disabledProbe=await evaluate('window.__TAURI_INTERNALS__.invoke("probe_surface",{x:0,y:0,width:64,height:64}).then(()=>false,error=>String(error).includes("disabled"))');
  report.experimentalNativeSurfaceDisabled=disabledProbe;
  if(!disabledProbe) throw new Error("The normal native build unexpectedly enables the isolated native-engine probe");
  report.experimentalLibmpvDisabled=await evaluate('window.__TAURI_INTERNALS__.invoke("probe_selected_libmpv",{token:"unselected"}).then(()=>false,error=>String(error).includes("disabled"))');
  if(!report.experimentalLibmpvDisabled) throw new Error("Normal build must register but reject the isolated libmpv probe");
  report.userAgent=await evaluate('navigator.userAgent');
  report.pageUrl=await evaluate('location.href');
  await evaluate(`(()=>{const inputs=document.querySelectorAll('input[type="text"]');inputs[0].value='NATIVE-PHASE2';inputs[0].dispatchEvent(new Event('input',{bubbles:true}));inputs[1].value='Native Probe';inputs[1].dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('form').requestSubmit();})()`);
  await waitFor('!!document.querySelector("video")');
  report.joinedEmbeddedBroker=true;
  for(const name of ["h264-aac.mp4","h264-multiaudio-ass.mkv","hevc10-aac.mkv"]){
    const entry={name}; report.fixtures.push(entry);
    try{
      entry.nativeFile=await evaluate(`window.__TAURI_INTERNALS__.invoke('open_validation_fixture',{name:${JSON.stringify(name)}})`);
      await evaluate(`(()=>{const button=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Select Local Video'));if(button)button.click();else{document.querySelector('button[title="Change Media Source (Local / GDrive)"]').click();}})()`);
      await delay(100);
      await evaluate(`(()=>{const button=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Local File (.mkv / .mp4)'));button?.click();})()`);
      await waitFor(`document.querySelector("video")?.src.includes(${JSON.stringify(entry.nativeFile.token)})`);
      await waitFor('(()=>{const v=document.querySelector("video");return v && (v.readyState>=3 || v.error);})()');
      entry.metadata=await evaluate('(()=>{const v=document.querySelector("video");return {duration:v.duration,readyState:v.readyState,width:v.videoWidth,height:v.videoHeight,audioTracks:v.audioTracks?[...v.audioTracks].map(t=>({id:t.id,language:t.language,enabled:t.enabled})):null,error:v.error?{code:v.error.code,message:v.error.message}:null};})()');
      if(entry.metadata.error) continue;
      await evaluate('document.querySelector("button[title=Play]")?.click()');await delay(1400);
      entry.playback=await evaluate('(()=>{const v=document.querySelector("video"),q=v.getVideoPlaybackQuality?.();return {time:v.currentTime,paused:v.paused,rate:v.playbackRate,quality:q?{totalVideoFrames:q.totalVideoFrames,droppedVideoFrames:q.droppedVideoFrames,corruptedVideoFrames:q.corruptedVideoFrames}:null};})()');
      entry.videoDecoded=entry.metadata.width>0 && entry.metadata.height>0 && entry.playback.quality?.totalVideoFrames>0;
      entry.playerStatus=await evaluate('document.querySelector("[role=status]")?.textContent || null');
      await evaluate('document.querySelector("button[title=Pause]")?.click()');
      entry.pause=await evaluate('document.querySelector("video").paused');
      await evaluate(`(()=>{const slider=document.querySelector('input[type="range"]');slider.value='5';slider.dispatchEvent(new InputEvent('input',{bubbles:true}));slider.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await waitFor('!document.querySelector("video").seeking');
      entry.seekTime=await evaluate('document.querySelector("video").currentTime');
      if(name==="h264-aac.mp4"){
        await send("DOM.enable");const {root:documentNode}=await send("DOM.getDocument");
        const {nodeId}=await send("DOM.querySelector",{nodeId:documentNode.nodeId,selector:'input[accept=".ass,.ssa,.srt,.vtt"]'});
        await send("DOM.setFileInputFiles",{nodeId,files:[join(out,"fixtures/styled.ass")]});
        await evaluate('document.querySelector("button[title=Play]")?.click()');
        await delay(2000); await evaluate('document.querySelector("button[title=Pause]")?.click()'); entry.subtitleCanvas=await evaluate('document.querySelectorAll("canvas").length');
        // Hide only the test screenshot's controls, which otherwise cover the
        // dialogue baseline; leave the video/canvas and product source intact.
        await evaluate('document.querySelector(".absolute.bottom-0.inset-x-0")?.style.setProperty("visibility","hidden")');
        await delay(150);
        const screenshot=await send("Page.captureScreenshot",{format:"png"});writeFileSync(join(out,"windows-styled-subtitle.png"),Buffer.from(screenshot.data,"base64"));
        await evaluate('document.querySelector(".absolute.bottom-0.inset-x-0")?.style.removeProperty("visibility")');
        await send("DOM.setFileInputFiles",{nodeId,files:[join(out,"fixtures/dialogue.srt")]});
        await evaluate('document.querySelector("button[title=Play]")?.click()');
        await delay(1000); await evaluate('document.querySelector("button[title=Pause]")?.click()'); entry.srtCanvas=await evaluate('document.querySelectorAll("canvas").length');
        await evaluate('document.querySelector(".absolute.bottom-0.inset-x-0")?.style.setProperty("visibility","hidden")');
        await delay(150);
        const srtScreenshot=await send("Page.captureScreenshot",{format:"png"});writeFileSync(join(out,"windows-srt-subtitle.png"),Buffer.from(srtScreenshot.data,"base64"));
        await evaluate('document.querySelector(".absolute.bottom-0.inset-x-0")?.style.removeProperty("visibility")');
        await evaluate('document.querySelector("button[title=Fullscreen]")?.click()');await delay(300);
        entry.fullscreenSize=await evaluate('({width:innerWidth,height:innerHeight})');
        await evaluate('document.querySelector("button[title=Fullscreen]")?.click()');
      }
      entry.completed=true;
    }catch(error){entry.failure=String(error);entry.diagnostic=await evaluate('({text:document.body.innerText,source:document.querySelector("video")?.src,state:document.querySelector("video")?.readyState,error:document.querySelector("video")?.error?.message})').catch(()=>null);}
  }
  await evaluate('window.__TAURI_INTERNALS__.invoke("finish_validation")').catch(()=>{});
  await Promise.race([once(app,"exit"),delay(5000)]);
  report.exitCode=app.exitCode;
  report.probeCompleted=report.fixtures.length===3 && report.fixtures.every(fixture=>fixture.metadata);
  if(!report.probeCompleted)process.exitCode=1;
  try{await fetch(`${broker}/ws/probe`);report.brokerStopped=false;}catch{report.brokerStopped=true;}
}catch(error){report.failure=String(error);process.exitCode=1;}
finally{
  socket?.close(); if(app.exitCode===null)app.kill();
  writeFileSync(join(out,"windows-native-probe.json"),JSON.stringify(report,null,2));writeFileSync(join(out,"windows-native-process.log"),log);
  console.log(JSON.stringify(report,null,2));
}
