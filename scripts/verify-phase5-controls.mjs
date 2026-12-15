// Owned native-app UI checks. No direct store/engine calls and no credential logs.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { delay } from './cdp-client.mjs';

async function key(client,key,code,vk,modifiers=0,type='keyDown') {
  await client.send('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk,modifiers});
  if(type==='keyDown')await client.send('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk,modifiers});
}
const close=client=>key(client,'Escape','Escape',27);
const click=(client,selector)=>client.evaluate(`(()=>{const target=document.querySelector(${JSON.stringify(selector)});if(!target)throw Error('Control missing');target.click();})()`);
const panel=label=>`!!document.querySelector('[role="dialog"][aria-label=${JSON.stringify(label)}]')`;
async function touch(client,selector) {
  const point=await client.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,id:0,radiusX:2,radiusY:2}]});
  await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
}
export async function verifyPhase5Controls({desktop,phone,device,out,report}) {
  report.phase5Controls={scope:'Actual Windows/Android UI, trusted keyboard/touch input, local preference persistence and native media actions. No physical latency acceptance.',platforms:{}};
  const path=resolve(out,'phase5-controls');
  const {mkdirSync}=await import('node:fs');mkdirSync(path,{recursive:true});
  const capture=async(client,name,kind)=>{
    // Android WebView's CDP screenshot path can FATAL on a transient zero-sized
    // compositor during IME/layout transitions. Capture the actual device
    // display instead; do not change its keyboard or disable crash checks.
    const bytes=name==='android'?await device(['exec-out','screencap','-p'],true):Buffer.from((await client.send('Page.captureScreenshot',{format:'png'})).data,'base64');
    writeFileSync(resolve(path,`${name}-${kind}.png`),bytes);
  };
  for(const [name,client] of [['windows',desktop],['android',phone]]) {
    const result=report.phase5Controls.platforms[name]={};
    const saved=await client.evaluate(`localStorage.getItem('syncvoice.bindings.v1')`);
    try {
      await client.evaluate(`document.activeElement?.blur()`);
      if(name==='android')await touch(client,'button[title="Commands and settings"]');
      else await click(client,'button[title="Commands and settings"]');
      await client.waitFor(`!!document.querySelector('[role="menu"][aria-label="Player menu"]')`);
      await close(client);result.touchOrMenuEntry=true;
      await client.evaluate(`document.activeElement?.blur()`);
      await key(client,'k','KeyK',75,2);await client.waitFor(panel('Commands'));
      await client.evaluate(`(()=>{const i=document.querySelector('input[type=search]');i.value='Subtitle';i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
      await client.waitFor(`document.querySelector('[data-command="subtitles-toggle"]')`);
      result.palette=await client.evaluate(`({focus:document.activeElement?.type==='search',labels:[...document.querySelectorAll('[data-command]')].map(b=>b.textContent),overflow:document.documentElement.scrollWidth>innerWidth})`);
      assert(result.palette.focus&&!result.palette.overflow);
      await capture(client,name,'palette');
      await close(client);
      await client.evaluate(`document.activeElement?.blur()`);
      await key(client,',','Comma',188,2);await client.waitFor(panel('Settings and shortcuts'));
      await client.evaluate(`document.querySelector('[aria-label="Shortcut for Shortcut reference"]').focus()`);
      await key(client,'h','KeyH',72);
      result.bindingSaved=await client.evaluate(`JSON.parse(localStorage.getItem('syncvoice.bindings.v1')).shortcuts?.[0]==='h'`);assert(result.bindingSaved);
      await close(client);await client.evaluate(`document.activeElement?.blur()`);
      await key(client,'h','KeyH',72);await client.waitFor(panel('Shortcut reference'));await close(client);
      await client.evaluate(`document.activeElement?.blur()`);await key(client,',','Comma',188,2);
      await client.waitFor(panel('Settings and shortcuts'));
      await client.evaluate(`([...document.querySelectorAll('button')].find(b=>b.textContent==='Reset all shortcuts')).click()`);
      result.defaultsRestored=await client.evaluate(`document.querySelector('[aria-label="Shortcut for Shortcut reference"]').value==='?'`);assert(result.defaultsRestored);
      await close(client);
      await click(client,'button[title="Participants and connection details"]');await client.waitFor(panel('Ready to watch'));
      // Media has been loaded by the preceding real-file gate. Poll for an
      // actual peer readiness report, not a filename-derived assumption.
      await client.waitFor(`document.body.innerText.includes('File matched · player ready')`,80);
      result.roster=await client.evaluate(`document.querySelector('[role=dialog]').innerText`);
      assert(result.roster.includes('does not')||result.roster.includes('do not measure voice'));
      await capture(client,name,'roster');
      await close(client);
      // The trusted shortcuts must still drive both native engines.
      await client.evaluate(`document.activeElement?.blur()`);
      await key(client,'k','KeyK',75);
      for(const peer of [desktop,phone])await peer.waitFor(`window.__phase2Native?.state.ready && !window.__phase2Native.state.paused`,160);
      const session=await client.evaluate('window.__phase2Native.session');
      const position=await client.evaluate('window.__phase2Native.state.position');
      await key(client,'k','KeyK',75,2);await client.waitFor(panel('Commands'));
      await client.waitFor(`window.__phase2Native?.session===${JSON.stringify(session)} && !window.__phase2Native.state.paused && window.__phase2Native.state.position>${position+1}`,100);
      result.panelsPreservePlayingSession=true;await close(client);await client.evaluate(`document.activeElement?.blur()`);
      await capture(client,name,'player-after-panels');
      await key(client,'k','KeyK',75);
      for(const peer of [desktop,phone])await peer.waitFor(`window.__phase2Native?.state.paused`);
      result.keyboardPlayPauseBothPeers=true;
      const before=await client.evaluate('window.__phase2Native.state.position');
      await key(client,'ArrowRight','ArrowRight',39);
      for(const peer of [desktop,phone])await peer.waitFor(`window.__phase2Native?.state.ready && Math.abs(window.__phase2Native.state.position-${before+5})<0.5`,160);
      result.keyboardSeekBothPeers=true;
      await click(client,'button[title="Open Chat"]');
      await client.evaluate(`document.querySelector('[data-chat-input]').focus()`);
      await key(client,'Enter','Enter',13,2);
      result.chatTimestamp=await client.evaluate(`document.querySelector('[data-chat-input]').value`);assert(/\[\d+:\d+\]/.test(result.chatTimestamp));
      await key(client,'Enter','Enter',13);
      await close(client);
      await client.evaluate(`document.activeElement?.blur()`);
      // Real microphone: key-up must release even when focus moves to an input.
      await key(client,'t','KeyT',84,0,'rawKeyDown');
      await client.waitFor(`!!document.querySelector('button[title="Release / click to Mute"]')`);
      await click(client,'button[title="Open Chat"]');
      await client.evaluate(`document.querySelector('[data-chat-input]').focus()`);
      await key(client,'T','KeyT',84,8,'keyUp');
      await client.waitFor(`!!document.querySelector('button[title^="Hold to Talk"]')`);
      result.focusChangedTalkRelease=true;
      await close(client);result.result='passed';
    } finally {
      await close(client).catch(()=>{});
      await client.evaluate(`(()=>{const saved=${JSON.stringify(saved)};if(saved===null)localStorage.removeItem('syncvoice.bindings.v1');else localStorage.setItem('syncvoice.bindings.v1',saved);})()`).catch(()=>{});
    }
    await delay(250);
  }
  report.phase5Controls.result='passed';
  writeFileSync(resolve(path,'report.json'),JSON.stringify(report.phase5Controls,null,2)+'\n');
}
