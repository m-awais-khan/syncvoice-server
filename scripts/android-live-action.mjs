// Bounded controls for the owned --hold validation session, never a product API.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { connectCdp, delay } from './cdp-client.mjs';
const path='test-artifacts/phase2/',live=JSON.parse(readFileSync(path+'android-live.json','utf8'));
const action=process.argv[2],phone=await connectCdp(live.phone);
let desktop;
try{
  if(action==='play')await phone.evaluate('document.querySelector("button[title=Play]")?.click()');
  else if(action==='talk')await phone.evaluate(`document.querySelector('button[title^="Hold to Talk"]')?.click()`);
  else if(action==='mute')await phone.evaluate(`document.querySelector('button[title="Click to Mute"]')?.click()`);
  else if(action==='tone'){
    desktop=await connectCdp(live.desktop);
    await desktop.evaluate(`(async()=>{const c=new AudioContext();await c.resume();const o=c.createOscillator(),g=c.createGain(),d=c.createMediaStreamDestination();o.frequency.value=660;g.gain.value=.025;o.connect(g);g.connect(d);const p=window.__phase2Connections.find(p=>p.connectionState==='connected');if(!p)throw Error('No connected test peer');const sender=p.addTrack(d.stream.getAudioTracks()[0],d.stream);o.start();window.__phase2Tone={c,o,d,sender,p};})()`);
  }else if(action==='stop-tone'){
    desktop=await connectCdp(live.desktop);await desktop.evaluate('(async()=>{const t=window.__phase2Tone;if(t){t.o.stop();t.p.removeTrack(t.sender);t.d.stream.getTracks().forEach(t=>t.stop());await t.c.close();delete window.__phase2Tone;}})()');
  }else if(action==='finish')writeFileSync(path+'android-listen-control.txt','finish');
  else if(action!=='status')throw Error('Actions: play, talk, mute, tone, stop-tone, status, finish');
  await delay(1000);
  const state=await phone.evaluate('({position:document.querySelector("video").currentTime,paused:document.querySelector("video").paused,audioDecodedBytes:document.querySelector("video").webkitAudioDecodedByteCount,capture:window.__phase2Streams.flatMap(s=>s.getTracks().map(t=>({state:t.readyState,enabled:t.enabled}))),buttons:[...document.querySelectorAll("button")].map(b=>b.title).filter(t=>/Talk|Mute/.test(t))})');
  const file=path+'android-listening-actions.json',log=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):[];log.push({at:new Date().toISOString(),action,state});writeFileSync(file,JSON.stringify(log,null,2));console.log(state);
}finally{phone.close();desktop?.close();}
