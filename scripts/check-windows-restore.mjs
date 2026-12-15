import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { connectCdp, delay } from './cdp-client.mjs';

const mode = process.argv[2] || 'status';
const target = process.argv[4] === undefined ? null : Number(process.argv[4]);
if (target !== null && !Number.isFinite(target)) throw Error('Invalid expected position');
const settled = `window.__restoreNative?.state.ready && !window.__restoreNative.error && performance.now()-window.__restoreAt<1000 && !document.body.innerText.includes('Buffering Stream')${target===null?'':` && Math.abs(window.__restoreNative.state.position-${target})<0.5`}`;
const page = (await (await fetch('http://127.0.0.1:9457/json/list')).json()).find(t => t.type === 'page');
const cdp = await connectCdp(page.webSocketDebuggerUrl);
try {
  if (mode === 'prepare') {
    await cdp.evaluate(`(async()=>{
      window.__restoreEvents=[];window.__restoreNative=null;
      for(const event of ['visibilitychange','resize','pageshow','pagehide','focus','blur'])
        (event==='visibilitychange'?document:window).addEventListener(event,()=>window.__restoreEvents.push({event,hidden:document.hidden,width:innerWidth,height:innerHeight,at:performance.now(),session:window.__restoreNative?.session,position:window.__restoreNative?.state.position,paused:window.__restoreNative?.state.paused}));
      await window.__TAURI_INTERNALS__.invoke('plugin:event|listen',{event:'native-playback',target:{kind:'Any'},handler:window.__TAURI_INTERNALS__.transformCallback(e=>{window.__restoreNative=e.payload;window.__restoreAt=performance.now();})});
      const room=document.querySelector('#join-room-code'),name=document.querySelector('#join-nickname');
      room.value='RESTORE-REGRESSION';room.dispatchEvent(new Event('input',{bubbles:true}));
      name.value='Windows restore test';name.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('form').requestSubmit();
    })()`);
    await cdp.waitFor('!!document.querySelector("video")');
    await cdp.evaluate(`window.__TAURI_INTERNALS__.invoke('open_validation_fixture',{name:'fmab-real.mkv'})`);
    await cdp.evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Select Local Video')).click()`);
    await cdp.waitFor('window.__restoreNative?.state.ready', 120);
  }
  if (mode === 'play') {
    await cdp.evaluate(`document.querySelector('button[title="Play"]').click()`);
    await cdp.waitFor('window.__restoreNative?.state.ready && !window.__restoreNative.state.paused');
    await delay(600);
  }
  if (mode === 'pause') {
    await cdp.evaluate(`document.querySelector('button[title="Pause"]')?.click()`);
    await cdp.waitFor('window.__restoreNative?.state.paused');
  }
  if (mode === 'seek') {
    await cdp.evaluate(`(()=>{const slider=document.querySelector('input[aria-label="Playback position"]');slider.value='600';slider.dispatchEvent(new Event('input',{bubbles:true}));slider.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await cdp.waitFor('Math.abs(window.__restoreNative?.state.position-600)<1');
  }
  if (mode === 'panel') {
    await cdp.evaluate(`document.querySelector('button[title="Commands and settings"]').click()`);
    await cdp.waitFor('!!document.querySelector("[role=dialog],[role=menu]") && innerHeight>224');
  }
  if (mode === 'verify-panel') {
    await cdp.waitFor(`!document.hidden && innerHeight>224 && !!document.querySelector('[role=dialog],[role=menu]') && ${settled}`, 120);
  }
  if (mode === 'verify') {
    await cdp.waitFor(`!document.hidden && innerWidth>0 && innerHeight===224 && ${settled}`, 120);
  }
  if (mode === 'leave') {
    await cdp.evaluate(`document.querySelector('button[title="Leave Room"]').click()`);
    await cdp.waitFor('!!document.querySelector("form") && innerHeight>224');
  }
  if (mode === 'verify-lobby') {
    await cdp.waitFor('!document.hidden && !!document.querySelector("form") && innerHeight>224');
  }
  if (mode === 'close') await cdp.evaluate(`window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(()=>{});
  else {
    const state = await cdp.evaluate(`({hidden:document.hidden,width:innerWidth,height:innerHeight,body:document.body.innerText,native:window.__restoreNative,age:performance.now()-window.__restoreAt,events:window.__restoreEvents})`);
    const file = resolve('test-artifacts/windows-restore', `${process.argv[3]||mode}.json`);
    writeFileSync(file, JSON.stringify({at:new Date().toISOString(),...state},null,2));
    console.log(JSON.stringify({hidden:state.hidden,width:state.width,height:state.height,
      native:state.native && {session:state.native.session,position:state.native.state.position,
        paused:state.native.state.paused,ready:state.native.state.ready,error:state.native.error},
      age:state.age,events:state.events?.slice(-8)}));
  }
} finally { cdp.close(); }
