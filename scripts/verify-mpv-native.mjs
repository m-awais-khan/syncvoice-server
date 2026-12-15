// Isolated, opt-in feasibility pass. Owns and stops only its child app/player.
import { spawn } from 'node:child_process';
import { createConnection, createServer } from 'node:net';
import { once } from 'node:events';
import { join, basename } from 'node:path';
import { mkdirSync, writeFileSync, createReadStream } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { MpvProbeAdapter } from '../experiments/windows-mpv/MpvProbeAdapter.mjs';
const root = fileURLToPath(new URL('../',import.meta.url));
const realMedia=process.argv[2], fixtureRoot=join(root,'test-artifacts/phase2/fixtures');
const out=join(root,'test-artifacts/phase2',...(realMedia?['real-media']:[]));
mkdirSync(out,{recursive:true});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const reservation=createServer().listen(0,'127.0.0.1'); await once(reservation,'listening');
const port=reservation.address().port; await new Promise(resolve=>reservation.close(resolve));
const report={startedAt:new Date().toISOString(),mode:'development-only mpv process + HWND viewport prototype',fixtures:[],physicalAudio:'not measured',roomLockstepIntegration:'not implemented'};
const app=spawn(join(root,'frontend/src-tauri/target/debug/syncvoice.exe'),[],{cwd:root,windowsHide:true,env:{...process.env,SYNCVOICE_NATIVE_FIXTURE_DIR:join(out,'fixtures'),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`}});
let player,cdp,pipe,logs='',surface,invoke,evaluate,send;
try {
  let target; for(let n=0;n<120;n++){try{target=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t=>t.type==='page'&&/tauri.localhost/.test(t.url));}catch{}if(target)break;if(app.exitCode!==null)throw new Error('App exited');await delay(250);}
  if(!target)throw new Error('No native WebView target'); cdp=new WebSocket(target.webSocketDebuggerUrl);await once(cdp,'open');
  let id=0;const pending=new Map();cdp.addEventListener('message',event=>{const m=JSON.parse(event.data),p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(new Error(JSON.stringify(m.error))):p.resolve(m.result);}});
  send=(method,params={})=>new Promise((resolve,reject)=>{const requestId=++id;const timer=setTimeout(()=>{pending.delete(requestId);reject(new Error(`CDP timeout ${method}`));},15000);pending.set(requestId,{resolve:v=>{clearTimeout(timer);resolve(v);},reject:e=>{clearTimeout(timer);reject(e);}});cdp.send(JSON.stringify({id:requestId,method,params}));});
  evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true});if(r.exceptionDetails)throw new Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
  invoke=(command,args={})=>evaluate(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(command)},${JSON.stringify(args)})`);
  for(let n=0;n<40;n++){if(await evaluate('!!window.__TAURI_INTERNALS__'))break;await delay(250);}
  report.scale=await evaluate('devicePixelRatio');
  surface=await invoke('probe_surface',{x:20,y:120,width:800,height:450});
  await evaluate(`(()=>{const p=document.createElement('p');p.id='native-control-check';p.textContent='WEBVIEW CONTROL STRIP - RESERVED BELOW NATIVE VIDEO';p.style.cssText='position:fixed;inset:0;background:#111215;color:#f5f2eb;padding:20px';document.body.replaceChildren(p);})()`);
  const endpoint=`\\\\.\\pipe\\syncvoice-probe-${randomUUID()}`;
  const executable=join(root,'.tools/mpv-0.41.0/mpv.exe'); const hash=createHash('sha256');for await(const chunk of createReadStream(executable))hash.update(chunk);report.executableSha256=hash.digest('hex');
  player=spawn(executable,['--no-config','--no-terminal','--idle=yes','--pause','--keep-open=yes','--osc=no','--input-default-bindings=no','--input-vo-keyboard=no','--input-cursor=no','--load-scripts=no','--ytdl=no','--hwdec=auto-safe',`--wid=${surface}`,`--input-ipc-server=${endpoint}`,`--log-file=${join(out,'mpv-native-process.log')}`],{cwd:root,windowsHide:true});
  player.stderr?.on('data',d=>{logs+=d;}); player.stdout?.on('data',d=>{logs+=d;});
  for(let n=0;n<100;n++){try{pipe=createConnection(endpoint);await once(pipe,'connect');break;}catch{pipe?.destroy();pipe=null;await delay(100);}}
  if(!pipe)throw new Error(`No mpv pipe; exit ${player.exitCode}; ${logs}`);
  let serial=0,buffer='';const requests=new Map();
  pipe.on('data',data=>{buffer+=data;while(buffer.includes('\n')){const at=buffer.indexOf('\n'),line=buffer.slice(0,at);buffer=buffer.slice(at+1);let m;try{m=JSON.parse(line);}catch{continue;}const p=requests.get(m.request_id);if(p){requests.delete(m.request_id);m.error==='success'?p.resolve(m.data):p.reject(new Error(m.error));}}});
  const command=command=>new Promise((resolve,reject)=>{const request_id=++serial;const timer=setTimeout(()=>{requests.delete(request_id);reject(new Error('mpv command timeout'));},5000);requests.set(request_id,{resolve:v=>{clearTimeout(timer);resolve(v);},reject:e=>{clearTimeout(timer);reject(e);}});pipe.write(JSON.stringify({command,request_id})+'\n');});
  report.version=await command(['get_property','mpv-version']); const adapter=new MpvProbeAdapter(command);
  for(const name of realMedia?[basename(realMedia)]:['h264-aac.mp4','h264-multiaudio-ass.mkv','hevc10-aac.mkv']){
    const entry={name};report.fixtures.push(entry);await adapter.pause();const start=performance.now();await adapter.load(realMedia||join(fixtureRoot,name));
    for(let n=0;n<100;n++){await delay(50);await adapter.refresh();if(adapter.ready&&adapter.duration>0)break;}
    if(!adapter.ready)throw new Error(`${name}: no decoded native video`);
    entry.loadToReadyMs=performance.now()-start;entry.initial=await adapter.refresh();
    const playStart=performance.now();await adapter.play();entry.playCommandAckMs=performance.now()-playStart;await delay(1500);entry.playing=await adapter.refresh();await adapter.pause();
    const seekTarget=realMedia?600:5;
    const seekStart=performance.now();await adapter.seek(seekTarget);for(let n=0;n<100;n++){await delay(10);await adapter.refresh();if(!adapter.snapshot.seeking&&Math.abs(adapter.position-seekTarget)<0.15)break;}
    entry.seekToTimelineMs=performance.now()-seekStart;entry.afterSeek=await adapter.refresh();
    await adapter.setRate(1.03);entry.fastRate=await command(['get_property','speed']);await adapter.setRate(0.97);entry.slowRate=await command(['get_property','speed']);await adapter.setRate(1);
    await adapter.setVolume(0.25);entry.volume=await command(['get_property','volume']);await adapter.setVolume(1);
    if(realMedia||name.includes('multiaudio')){const tracks=adapter.audioTracks();await adapter.selectAudioTrack(tracks.find(t=>t.lang==='eng')?.id??tracks[1].id);await adapter.setSubtitle(realMedia?3:1);await adapter.seek(realMedia?600:3);await delay(300);entry.selected=await adapter.refresh();await command(['screenshot-to-file',join(out,'mpv-embedded-ass.png'),'subtitles']);
      if(realMedia){entry.audioSwitches=[];for(const t of tracks){await adapter.selectAudioTrack(t.id);await adapter.play();await delay(500);await adapter.pause();entry.audioSwitches.push({requested:t.id,actual:await command(['get_property','aid']),params:await command(['get_property','audio-params'])});}await adapter.selectAudioTrack((tracks.find(t=>/^(en|eng)$/.test(t.lang))??tracks[1]).id);}
    }
    await command(['screenshot-to-file',join(out,`mpv-${name}.png`),'subtitles']);
    entry.passed=entry.playing['time-pos']>0.5&&Math.abs(entry.afterSeek['time-pos']-seekTarget)<0.15&&entry.fastRate===1.03&&entry.slowRate===0.97;
  }
  await adapter.load(realMedia||join(fixtureRoot,'h264-multiaudio-ass.mkv'));await delay(500);await adapter.setSubtitle(realMedia?3:1);await adapter.seek(realMedia?600:3);await delay(300);
  const capture=spawn('powershell',['-NoProfile','-File',join(root,'scripts/capture-native-window.ps1'),'-ProcessId',String(app.pid),'-OutputPath',join(out,'mpv-webview-composition.png')],{windowsHide:true});await once(capture,'exit');report.captureExitCode=capture.exitCode;
  // Web Audio output can exist while native playback owns a separate audio sink.
  report.webAudio=await evaluate(`(async()=>{const c=new AudioContext();await c.resume();const o=c.createOscillator(),g=c.createGain();g.gain.value=0;o.connect(g);g.connect(c.destination);o.start();await new Promise(r=>setTimeout(r,100));const state=c.state;o.stop();await c.close();return {state,physicalAudibility:'not measured',microphone:'not requested'};})()`);
  await adapter.destroy();await Promise.race([once(player,'exit'),delay(3000)]);report.playerExitCode=player.exitCode;
  await invoke('close_probe_surface',{handle:surface});surface=null;await invoke('finish_validation').catch(()=>{});await Promise.race([once(app,'exit'),delay(3000)]);report.appExitCode=app.exitCode;
  report.passed=report.fixtures.every(f=>f.passed)&&report.playerExitCode===0&&report.appExitCode===0;if(!report.passed)process.exitCode=1;
} catch(error){report.failure=String(error);process.exitCode=1;}
finally{if(surface&&invoke)await invoke('close_probe_surface',{handle:surface}).catch(()=>{});pipe?.destroy();cdp?.close();if(player&&player.exitCode===null)player.kill();if(app.exitCode===null)app.kill();writeFileSync(join(out,'mpv-native-probe.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({...report,fixtures:report.fixtures.map(f=>({name:f.name,passed:f.passed,loadToReadyMs:f.loadToReadyMs,playCommandAckMs:f.playCommandAckMs,seekToTimelineMs:f.seekToTimelineMs,hwdec:f.playing?.['hwdec-current'],selectedAudio:f.selected?.aid,subtitles:f.selected?.['sub-text']}))},null,2));}
