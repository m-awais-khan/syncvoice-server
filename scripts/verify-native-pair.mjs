// Verification of actual room controls on both native engines. No direct play,
// seek or track commands: the UI must drive the existing lockstep protocol.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { delay } from './cdp-client.mjs';
const state='window.__phase2Native';
const ready=`${state}?.state.ready && !${state}?.state.seeking && !${state}?.error`;
const click=title=>`(()=>{const b=document.querySelector('button[title=${JSON.stringify(title)}]');if(!b)throw Error('Missing control: '+${JSON.stringify(title)});b.click();})()`;
const inspect=`({native:window.__phase2Native,status:document.querySelector('[role=status]')?.textContent,body:document.body.innerText,height:innerHeight,hidden:document.hidden,capture:window.__phase2Streams?.flatMap(s=>s.getTracks().map(t=>t.readyState))})`;
async function select(client){
  await client.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Select Local Video'));if(b)b.click();else document.querySelector('button[title="Change Media Source (Local / GDrive)"]')?.click();})()`);
  await delay(100);
  await client.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Local File (.mkv / .mp4)'));b?.click();})()`);
}
export async function verifyNativePair({phone,desktop,device,chooseFixture,tapPermission,report,out,options}){
  const name=options.find(a=>a.startsWith('--fixture='))?.slice(10)??'fmab-real.mkv';
  if(!['fmab-real.mkv','h264-aac.mp4','h264-multiaudio-ass.mkv','hevc10-aac.mkv'].includes(name))throw Error('Unknown native validation fixture');
  const real=name==='fmab-real.mkv',target=real?600:5;
  const entry={name,mode:'both native room adapters'};report.fixtures.push(entry);
  try{
    await select(phone);await chooseFixture(entry.name);entry.osPicker=true;
    const file=await desktop.evaluate(`window.__TAURI_INTERNALS__.invoke('open_validation_fixture',{name:${JSON.stringify(name)}})`);
    await select(desktop);
    await phone.waitFor(ready,160);await desktop.waitFor(`${ready} && ${state}.token===${JSON.stringify(file.token)}`,160);
    entry.loaded={phone:await phone.evaluate(inspect),desktop:await desktop.evaluate(inspect)};
    console.log('Both native engines loaded the real episode');
    await phone.evaluate(click('Play'));
    for(const c of [phone,desktop])await c.waitFor(`${ready} && !${state}.state.paused && ${state}.state.position>0.5`,160);
    entry.play={phone:await phone.evaluate(state),desktop:await desktop.evaluate(state)};
    entry.steadySamples=[];
    for(let i=0;i<3;i++){
      await delay(2000);
      entry.steadySamples.push({phone:await phone.evaluate(`({update:${state},ageMs:performance.now()-(window.__phase2NativeAt??performance.now())})`),desktop:await desktop.evaluate(state)});
    }
    await desktop.evaluate(click('Pause'));
    for(const c of [phone,desktop])await c.waitFor(`${state}?.state.paused`);
    entry.pause={phone:await phone.evaluate(state),desktop:await desktop.evaluate(state)};
    await phone.evaluate(`(()=>{const s=document.querySelector('input[type=range]');if(!s)throw Error('Missing seek slider');s.value='${target}';s.dispatchEvent(new InputEvent('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    for(const c of [phone,desktop])await c.waitFor(`${ready} && ${state}.state.paused && Math.abs(${state}.state.position-${target})<0.25`,160);
    entry.seek={phone:await phone.evaluate(state),desktop:await desktop.evaluate(state)};
    if(real)for(const c of [phone,desktop]){
      await c.evaluate(click('Audio Tracks'));
      await c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('[Nebula] English'));if(!b)throw Error('Missing English audio');b.click();})()`);
      await c.waitFor(`${state}.state.tracks.some(t=>t.kind==='audio'&&t.id===2&&t.selected)`);
      await c.evaluate(click('Subtitle Tracks'));
      await c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('[Eclipse / JySzE] English'));if(!b)throw Error('Missing English ASS');b.click();})()`);
      await c.waitFor(`${state}.state.tracks.some(t=>t.kind==='sub'&&t.id===3&&t.selected)`);
    }
    entry.tracks={phone:await phone.evaluate(state),desktop:await desktop.evaluate(state)};
    await phone.evaluate(click('Play'));
    for(const c of [phone,desktop])await c.waitFor(`${ready} && !${state}.state.paused && ${state}.state.position>${target+1}`,160);
    writeFileSync(join(out,real?'native-pair-phone.png':`native-pair-${name}.png`),await device(['exec-out','screencap','-p'],true));
    console.log('Native room Play/Pause/Seek and track menus passed');
    if(options.includes('--hold')){console.log('Both native players active for listening (60 seconds)');await delay(60000);}
    entry.beforeBackground=await phone.evaluate(inspect);
    const session=entry.beforeBackground.native.session;
    await device(['shell','input','keyevent','KEYCODE_HOME']);await delay(1200);
    await desktop.waitFor(`${state}?.state.paused`);
    entry.desktopWhilePhoneBackground=await desktop.evaluate(state);
    await device(['shell','am','start','-W','-n','app.syncvoice.player.debug/app.syncvoice.player.MainActivity']);
    const pausedAt=entry.desktopWhilePhoneBackground.state.position;
    await phone.waitFor(`${ready} && ${state}.session!==${JSON.stringify(session)} && ${state}.state.paused && Math.abs(${state}.state.position-${pausedAt})<0.3${real?` && ${state}.state.tracks.some(t=>t.kind==='sub'&&t.id===3&&t.selected)`:''}`,160);
    entry.afterResume=await phone.evaluate(inspect);
    if(Math.abs(entry.afterResume.native.state.position-entry.desktopWhilePhoneBackground.state.position)>0.3)throw Error('Background pause/restore position mismatch');
    if(entry.afterResume.capture?.some(s=>s==='live'))throw Error('Capture reopened after resume');
    entry.lifecyclePassed=true;
    if(options.includes('--permissions')||options.includes('--permission-policy')){
      const talk=`(()=>{const b=document.querySelector('button[title^="Hold to Talk"]');if(!b)throw Error('Talk missing');b.click();})()`;
      const tracks='window.__phase2Streams.flatMap(s=>s.getAudioTracks().map(t=>t.readyState))';
      entry.permissions={};
      const policy=options.includes('--permission-policy');
      let operation;
      if(policy){
        operation=await device(['shell','appops','get','app.syncvoice.player.debug','RECORD_AUDIO']);
        entry.permissions.originalAppOps=operation;
        await device(['shell','pm','grant','app.syncvoice.player.debug','android.permission.RECORD_AUDIO']);
        await device(['shell','appops','set','app.syncvoice.player.debug','RECORD_AUDIO','deny']);
        await device(['shell','appops','set','--uid','app.syncvoice.player.debug','RECORD_AUDIO','deny']);
        entry.permissions.denialMethod='OS AppOps RECORD_AUDIO deny on debug package and its dedicated UID; not a dialog-tap check';
      }
      try{
      await phone.evaluate(talk);await delay(900);
      if(!policy){
        entry.permissions.denialTapped=await tapPermission(false);await delay(1000);
        if(!entry.permissions.denialTapped)throw Error('OS microphone denial dialog was not exercised');
      }else{
        await phone.waitFor(`!(${tracks}).includes('live') && document.body.innerText.includes('Microphone unavailable or permission denied')`,120);
        entry.permissions.nativeAccess=await phone.evaluate(`window.__TAURI_INTERNALS__.invoke('microphone_access')`);
        if(entry.permissions.nativeAccess)throw Error('Native OS permission guard did not reject capture');
        entry.permissions.captureErrors=await phone.evaluate('window.__phase2CaptureErrors');
        entry.permissions.denialObserved=await device(['shell','appops','get','app.syncvoice.player.debug','RECORD_AUDIO']);
      }
      entry.permissions.afterDenial=await phone.evaluate(inspect);
      if(entry.permissions.afterDenial.capture.some(s=>s==='live'))throw Error('Capture active after denial');
      await phone.waitFor(ready,160);
      await phone.evaluate(click('Play'));
      for(const c of [phone,desktop])await c.waitFor(`${ready} && !${state}.state.paused`,160);
      entry.permissions.playAfterDenial=true;
      // Android can show the permanent-denial variant after repeated denials.
      // Regrant only this debug permission through PackageManager, equivalent
      // to changing its OS permission setting; do not claim a grant-dialog tap.
      await device(['shell','pm','grant','app.syncvoice.player.debug','android.permission.RECORD_AUDIO']);
      if(policy)await device(['shell','appops','set','app.syncvoice.player.debug','RECORD_AUDIO','allow']);
      if(policy)await device(['shell','appops','set','--uid','app.syncvoice.player.debug','RECORD_AUDIO','allow']);
      entry.permissions.regrantMethod='adb pm grant of debug-package RECORD_AUDIO after actual OS denial; fresh Talk gesture required';
      await phone.evaluate(talk);await delay(1200);
      // Permission dialogs blur the WebView and deliberately cancel late grants.
      // A fresh explicit Talk gesture can acquire capture after focus returns.
      if(!await phone.evaluate(`(${tracks}).includes('live')`)){await phone.evaluate(talk);}
      await phone.waitFor(`(${tracks}).includes('live')`,120);
      entry.permissions.afterGrant=await phone.evaluate(inspect);
      for(const c of [phone,desktop])await c.waitFor(`${state}.state.paused`);
      await delay(1500);
      const rtc=`(async()=>{const result=[];for(const p of window.__phase2Connections){const audio=[];for(const s of(await p.getStats()).values())if((s.type==='inbound-rtp'||s.type==='outbound-rtp')&&s.kind==='audio')audio.push({type:s.type,packetsReceived:s.packetsReceived,packetsSent:s.packetsSent});result.push({connection:p.connectionState,ice:p.iceConnectionState,audio});}return result;})()`;
      entry.permissions.voiceTransport={phone:await phone.evaluate(rtc),desktop:await desktop.evaluate(rtc)};
      await phone.evaluate(click('Play'));
      await phone.waitFor(`!(${tracks}).includes('live')`);
      for(const c of [phone,desktop])await c.waitFor(`${ready} && !${state}.state.paused`,160);
      entry.permissions.afterPlay=await phone.evaluate(inspect);
      await phone.evaluate(talk);await phone.waitFor(`(${tracks}).includes('live')`);
      await phone.evaluate(click('Release / click to Mute'));
      await phone.waitFor(`!(${tracks}).includes('live')`);
      entry.permissions.muteEndedTracks=true;
      await phone.evaluate(talk);await phone.waitFor(`(${tracks}).includes('live')`);
      entry.permissions.captureBackground={before:await phone.evaluate(inspect)};
      const captureSession=entry.permissions.captureBackground.before.native.session;
      await device(['shell','input','keyevent','KEYCODE_HOME']);await delay(1000);
      await device(['shell','am','start','-W','-n','app.syncvoice.player.debug/app.syncvoice.player.MainActivity']);
      await phone.waitFor(`${ready} && ${state}.session!==${JSON.stringify(captureSession)} && ${state}.state.paused && !(${tracks}).includes('live')`,160);
      entry.permissions.captureBackground.after=await phone.evaluate(inspect);
      console.log('Microphone OS denial, grant, Play release and Mute release passed');
      }finally{
        if(policy){
          const mode=operation.match(/(?:^|\n)RECORD_AUDIO: (allow|deny|ignore|foreground|default)/)?.[1]??'default';
          await device(['shell','appops','set','app.syncvoice.player.debug','RECORD_AUDIO',mode]);
          const uidMode=operation.match(/Uid mode: RECORD_AUDIO: (allow|deny|ignore|foreground|default)/)?.[1]??'default';
          await device(['shell','appops','set','--uid','app.syncvoice.player.debug','RECORD_AUDIO',uidMode]);
          entry.permissions.restoredAppOps=await device(['shell','appops','get','app.syncvoice.player.debug','RECORD_AUDIO']);
        }
      }
    }
    if(options.includes('--rotation')){
      const automatic=await device(['shell','settings','get','system','accelerometer_rotation']);
      const original=await device(['shell','settings','get','system','user_rotation']);
      entry.rotation={original,automatic,before:await phone.evaluate('({width:innerWidth,height:innerHeight,angle:screen.orientation.angle})')};
      try{
        await device(['shell','settings','put','system','accelerometer_rotation','0']);
        await device(['shell','settings','put','system','user_rotation','1']);await delay(1500);
        await phone.waitFor(ready,160);
        entry.rotation.landscape=await phone.evaluate(`({width:innerWidth,height:innerHeight,angle:screen.orientation.angle,native:${state}})`);
        if(![90,270].includes(entry.rotation.landscape.angle))throw Error('Device did not rotate to landscape');
        await phone.evaluate(click('Play'));
        await phone.waitFor(`${ready} && !${state}.state.paused`,160);
        await delay(1200);await phone.evaluate(click('Pause'));
        await delay(500);
        writeFileSync(join(out,'native-pair-landscape.png'),await device(['exec-out','screencap','-p'],true));
        entry.rotation.playPause=true;
      }finally{
        if(/^[0-3]$/.test(original))await device(['shell','settings','put','system','user_rotation',original]);
        if(/^[01]$/.test(automatic))await device(['shell','settings','put','system','accelerometer_rotation',automatic]);
      }
      await delay(1000);await phone.waitFor(ready,160);
      entry.rotation.restored=await phone.evaluate(`({width:innerWidth,height:innerHeight,native:${state}})`);
    }
    entry.leave={};
    for(const [name,c] of (options.includes('--keep-room')?[]:[['phone',phone],['desktop',desktop]])){
      const height=await c.evaluate('innerHeight');
      await c.evaluate(click('Leave Room'));
      await c.waitFor(`!!document.querySelector('form') && innerHeight>${height}`,120);
      entry.leave[name]={restored:true,height:await c.evaluate('innerHeight')};
    }
    report.completed=true;
  }catch(error){entry.failure=String(error);entry.phone=await phone.evaluate(inspect).catch(()=>null);entry.desktop=await desktop.evaluate(inspect).catch(()=>null);throw error;}
}
