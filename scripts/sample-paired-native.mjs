import { readFileSync, writeFileSync } from 'node:fs';
import { connectCdp, delay } from './cdp-client.mjs';
const live=JSON.parse(readFileSync('test-artifacts/phase2/android-live.json','utf8'));
const [phone,windows]=await Promise.all([connectCdp(live.phone),connectCdp(live.desktop)]);
try {
  await windows.evaluate(`(()=>{window.__phase2NativeAge=performance.now();window.__phase2NativeObserved=window.__phase2Native;window.__phase2NativeObserver=setInterval(()=>{if(window.__phase2NativeObserved!==window.__phase2Native){window.__phase2NativeObserved=window.__phase2Native;window.__phase2NativeAge=performance.now();}},5);})()`);
  const samples=[];
  for(let i=0;i<4;i++){
    await delay(5000);
    const [p,w]=await Promise.all([
      phone.evaluate('({position:document.querySelector("video").currentTime,paused:document.querySelector("video").paused})'),
      windows.evaluate('({position:window.__phase2Native.state.position,rate:window.__phase2Native.state.rate,paused:window.__phase2Native.state.paused,snapshotAgeMs:performance.now()-window.__phase2NativeAge})'),
    ]);
    samples.push({phone:p,windows:w});console.log(samples.at(-1));
  }
  writeFileSync('test-artifacts/phase2/paired-steady-samples.json',JSON.stringify({method:'parallel CDP reads; native raw snapshot and observed snapshot age; no physical synchronization claim',samples},null,2));
  await windows.evaluate('clearInterval(window.__phase2NativeObserver)');
}finally{phone.close();windows.close();}
