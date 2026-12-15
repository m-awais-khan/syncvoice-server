import {reactionCrowd} from "./chat-reaction-fixtures.mjs";
// CHAT-004: actual x86_64 emulator UI and a synthetic public-broker chat peer.
import assert from 'node:assert/strict';import {execFile} from 'node:child_process';
import {createServer} from 'node:net';import {once} from 'node:events';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';import {resolve} from 'node:path';import {createHash,randomUUID} from 'node:crypto';
import WebSocket from '../frontend/node_modules/ws/wrapper.mjs';import {connectCdp,delay} from './cdp-client.mjs';
const largeOnly=process.argv.includes('--large-text-only');
const serial='emulator-5554',pkg='app.syncvoice.player.debug',out=resolve('test-artifacts/pre-release/chat-004/'+(largeOnly?'android-large-text':'android'));mkdirSync(out,{recursive:true});
const apk=resolve('frontend/src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk');
const report={at:new Date().toISOString(),scope:'Actual Android x86_64 emulator WebView UI and synthetic admitted chat peer on existing public broker. WebView compositor captures exclude OS bars. No native libmpv, physical phone, microphone/audio or timing acceptance.',checks:[],views:[]};
const adb=args=>new Promise((yes,no)=>execFile(resolve('.tools/android-sdk/platform-tools/adb.exe'),['-s',serial,...args],{windowsHide:true,timeout:90000,maxBuffer:8*1024*1024},(error,out,err)=>error?no(Error(String(err||error))):yes(String(out).trim())));
let c,forward,peer,closeCrowd;const saved=[];
async function setting(space,key,value){saved.push({space,key,old:await adb(['shell','settings','get',space,key])});await adb(['shell','settings','put',space,key,value]);}
async function connect(){await adb(['shell','am','start','-n',`${pkg}/app.syncvoice.player.MainActivity`]);let socket;for(let n=0;n<100&&!socket;n++){const pid=await adb(['shell','pidof',pkg]).catch(()=>'');socket=(await adb(['shell','cat','/proc/net/unix'])).split('\n').map(s=>s.trim().split(/\s+/).at(-1)).find(s=>pid&&s?.endsWith(`webview_devtools_remote_${pid}`));if(!socket)await delay(250);}if(!socket)throw Error('Emulator WebView missing');if(!forward){const s=createServer().listen(0,'127.0.0.1');await once(s,'listening');forward=s.address().port;await new Promise(r=>s.close(r));}await adb(['forward',`tcp:${forward}`,`localabstract:${socket.replace(/^@/,'')}`]);let page;for(let n=0;n<100&&!page;n++){page=(await(await fetch(`http://127.0.0.1:${forward}/json/list`)).json()).find(p=>p.type==='page'&&/tauri.localhost/.test(p.url));if(!page)await delay(250);}c=await connectCdp(page.webSocketDebuggerUrl);await c.waitFor('!!document.querySelector("[data-welcome]")',160);}
async function tap(selector){
 // Focus can open the IME and move the composer after a previous action.
 // Wait for stable target geometry rather than clicking its pre-inset position.
 await delay(600);await c.evaluate(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({block:'nearest'})`);
 let p,last,stable=0;for(let n=0;n<15;n++){
  p=await c.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing element');const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  stable=last&&Math.abs(p.x-last.x)<1&&Math.abs(p.y-last.y)<1?stable+1:0;if(stable>=3)break;last=p;await delay(100);
 }
 for(const type of ['mousePressed','mouseReleased'])await c.send('Input.dispatchMouseEvent',{type,...p,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});await delay(250);
}
async function text(value){await c.evaluate(`(()=>{const e=document.querySelector('[data-chat-input]');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input',{bubbles:true}));e.focus();e.setSelectionRange(e.value.length,e.value.length);})()`);}
async function capture(name){await delay(500);const g=await c.evaluate(`(()=>{const p=document.querySelector('.chat-sidebar').getBoundingClientRect(),input=document.querySelector('[data-chat-input]').getBoundingClientRect();return{width:innerWidth,height:innerHeight,visibleHeight:visualViewport.height,availableHeight:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--viewport-height')),panel:{x:p.x,y:p.y,width:p.width,height:p.height},input:{y:input.y,bottom:input.bottom},overflow:document.documentElement.scrollWidth>innerWidth};})()`);assert.equal(g.overflow,false);assert.ok(g.panel.y<64,'Chat stays at the safe top without platform keyboard pan');assert.ok(g.input.bottom<=g.availableHeight+3);writeFileSync(resolve(out,name+'.png'),Buffer.from((await c.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,clip:{x:0,y:0,width:g.width,height:Math.min(g.visibleHeight,g.availableHeight),scale:1}})).data,'base64'));report.views.push({name,...g});}
async function room(name){const code='CHAT-EMU-'+randomUUID().slice(0,8).toUpperCase(),messages=[];peer=new WebSocket(`wss://syncvoice-server.onrender.com/ws/${code}?intent=enter&nickname=Movie%20friend`);peer.on('message',data=>messages.push(JSON.parse(data)));await once(peer,'open');peer.send(JSON.stringify({type:'ROOM_ENTER',intent:'create'}));for(let n=0;n<160&&!messages.some(m=>m.type==='ROOM_WELCOME');n++)await delay(250);const welcome=messages.find(m=>m.type==='ROOM_WELCOME');if(!welcome)throw Error('Public test room failed');await tap('[data-room-entry="join"]');await c.evaluate(`(()=>{for(const [s,v] of [['#join-room-code',${JSON.stringify(code)}],['#join-nickname','Emulator']]){const e=document.querySelector(s);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}document.querySelector('.entry-form').requestSubmit();})()`);await c.waitFor('!!document.querySelector("[data-transport]")',600);await tap('[title="Open Chat"]');await c.waitFor('!!document.querySelector("[data-chat-input]")');await delay(500);const joined=messages.find(m=>m.type==='PEER_JOINED');if(!joined)throw Error('Emulator membership missing');
 const policy=()=>[...messages].reverse().find(m=>m.policy)?.policy??welcome.policy;
 const incoming=(text,id='from-friend',extra={})=>peer.send(JSON.stringify({type:'FALLBACK_SYNC_PACKET',target_peer_ids:[joined.peer.peer_id],payload:{version:1,id:randomUUID(),roomSessionId:welcome.room_session_id,senderSessionId:welcome.session_id,policyRevision:policy().revision,packet:{type:'CHAT_MSG',id,senderId:welcome.peer_id,senderName:'Movie friend',text,timestamp:0,...extra}}}));
 incoming('Ready for movie night? 🍿');await c.waitFor('!!document.querySelector(".chat-message.is-other")');await text('Yes, I am ready!');await tap('[title="Send message"]');await c.waitFor('!!document.querySelector(".chat-message.is-own")');
 // History navigation is reviewed without the IME; portrait keyboard bounds
 // have their own explicit native-tap check below. Settle native insets first.
 await c.evaluate('document.activeElement?.blur()');
 await c.waitFor(`parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--viewport-height'))>=innerHeight-60`);
 for(let n=0;n<18;n++){incoming('History '+n+': synthetic chat sample for latest navigation.','history-'+n);await delay(25);}
 await c.waitFor('document.querySelectorAll(".chat-message").length>=20');
 // Establish a read baseline using the real latest action if needed.
 if(await c.evaluate('!!document.querySelector(".chat-jump-latest")'))await tap('.chat-jump-latest');
 await c.waitFor(`(()=>{const s=document.querySelector('.chat-stream');return s.scrollHeight-s.scrollTop-s.clientHeight<=8;})()`);
 await c.evaluate(`document.querySelector('.chat-stream').scrollTop=0`);await c.waitFor('!!document.querySelector(".chat-jump-latest")');await capture(name+'-jump');
 incoming('New while reading history.','new-unread');await c.waitFor('document.querySelector(".chat-jump-latest")?.textContent.includes("1 new message")');await capture(name+'-new');
 await tap('.chat-jump-latest');await c.waitFor('!document.querySelector(".chat-jump-latest")');
 await tap('.chat-heading [title="Close Chat"]');await c.waitFor('!document.querySelector(".chat-sidebar")');incoming('New while chat is closed.','closed-unread');await c.waitFor('!!document.querySelector("[data-chat-unread]")');
 if(name==='phone'){await delay(150);writeFileSync(resolve(out,'closed-unread.png'),Buffer.from((await c.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})).data,'base64'));}
 await tap('[title="Open Chat"]');await c.waitFor('!!document.querySelector(".chat-sidebar")&&!document.querySelector("[data-chat-unread]")');
 report.checks.push(name+': older-position/new-message jump, closed unread dot and read clearing pass');
 await c.evaluate('document.activeElement?.blur()');await delay(500);await capture(name);
 const targets=await c.evaluate(`[...document.querySelectorAll('.chat-sidebar button')].filter(e=>getComputedStyle(e).visibility!=='hidden').map(e=>{const r=e.getBoundingClientRect();return{width:r.width,height:r.height};})`);
 assert.ok(targets.every(t=>t.width>=47.9&&t.height>=47.9),'Android chat controls have48px targets');report.targets??=[];report.targets.push({name,minWidth:Math.min(...targets.map(t=>t.width)),minHeight:Math.min(...targets.map(t=>t.height))});
 report.checks.push(name+': actual Android WebView pointer send and latest controls; aligned bubbles and48px targets');
 const target=await c.evaluate(`(()=>{const m=document.querySelector('.chat-message');return{id:m.dataset.chatId,senderId:m.dataset.chatSender};})()`);
 closeCrowd=await reactionCrowd('https://syncvoice-server.onrender.com',code,target,['Emulator']);
 // Admission and policy propagation are asynchronous. Re-send the same ordered
 // fixture sequence after settling; duplicate reactions must remain one each.
 await delay(1200);await closeCrowd.replay();
 await c.waitFor(`parseInt(document.querySelector('.chat-reactions-more')?.getAttribute('aria-label')?.split(' ')[2]??'0')>=19`,200);
 const observed=await c.evaluate(`parseInt(document.querySelector('.chat-reactions-more').getAttribute('aria-label').split(' ')[2])`);closeCrowd();closeCrowd=null;
 await c.evaluate(`document.querySelector('.chat-message').scrollIntoView({block:'center'})`);await capture(name+'-crowded');
 assert.equal(await c.evaluate(`document.querySelector('.chat-message .chat-reactions').children.length`),2);
 await tap('.chat-reactions-more');await c.waitFor(`document.querySelectorAll('.chat-reaction-details li').length>=${observed}`);const displayed=await c.evaluate(`document.querySelectorAll('.chat-reaction-details li').length`);await capture(name+'-reactions');
 const details=await c.evaluate(`(()=>{const list=document.querySelector('.chat-reaction-details ul'),r=list.getBoundingClientRect();list.scrollTop=list.scrollHeight;return{scrollable:list.scrollHeight>list.clientHeight,scrolled:list.scrollTop>0,height:r.height,text:list.innerText,targets:[...document.querySelectorAll('.chat-reactions button,.chat-reaction-details button')].map(e=>{const r=e.getBoundingClientRect();return{w:r.width,h:r.height};})};})()`);
 assert.ok(details.scrollable&&details.scrolled);assert.ok(details.text.includes('Guest 1'));assert.ok(details.targets.every(t=>t.w>=47.9&&t.h>=47.9));report.reactionTargets??=[];report.reactionTargets.push({name,admitted:20,observed:displayed,minWidth:Math.min(...details.targets.map(t=>t.w)),minHeight:Math.min(...details.targets.map(t=>t.h))});
 await tap('[aria-label="Close reactions"]');await c.waitFor('!document.querySelector(".chat-reaction-details")');report.checks.push(`${name}:${displayed} received reactions from20 admitted synthetic peers bounded to two controls; all received names retained after departure, scrollable list and explicit close`);
 return {messages,incoming};
}
try{
 for(let n=0;n<240&&(await adb(['shell','getprop','sys.boot_completed']).catch(()=>''))!=='1';n++)await delay(500);
 if(await adb(['shell','getprop','sys.boot_completed'])!=='1')throw Error('Owned emulator did not finish booting');
 await adb(['install','-r',apk]);report.apkSha256=createHash('sha256').update(readFileSync(apk)).digest('hex');await setting('system','accelerometer_rotation','0');await setting('system','user_rotation','0');await setting('system','font_scale','1');await setting('secure','show_ime_with_hard_keyboard','1');
 if(largeOnly){await adb(['shell','settings','put','system','font_scale','1.3']);await adb(['shell','am','force-stop',pkg]);await connect();await room('large-text');report.passed=true;}
 else{
 await adb(['shell','am','force-stop',pkg]);await connect();const info=await c.evaluate(`window.__TAURI_INTERNALS__.invoke('runtime_info')`);assert.equal(info.nativePlayback,false);await room('phone');
 await tap('[aria-label="Emoji"]');await capture('emoji');await tap('[aria-label="Insert Popcorn"]');assert.ok((await c.evaluate(`document.querySelector('[data-chat-input]').value`)).includes('🍿'));await c.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});await c.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape'});
 report.keyboardGate={accepted:false,reason:'A prior native-tap attempt did not summon the IME. This reaction-scope run does not claim keyboard-visible acceptance; CHAT-003 retains its separate earlier evidence.'};
 c.close();c=null;peer.close();peer=null;await adb(['shell','settings','put','system','user_rotation','1']);await adb(['shell','am','force-stop',pkg]);await connect();await c.waitFor('innerWidth>innerHeight');await room('landscape');
 c.close();c=null;peer.close();peer=null;await adb(['shell','settings','put','system','user_rotation','0']);await adb(['shell','settings','put','system','font_scale','1.3']);await adb(['shell','am','force-stop',pkg]);await connect();await room('large-text');report.passed=true;}
}catch(e){report.failure=String(e);if(c){report.ui=await c.evaluate(`({copy:document.body.innerText.slice(0,1400),fields:[...document.querySelectorAll('input,textarea')].map(e=>e.id||e.getAttribute('aria-label')),width:innerWidth,height:innerHeight})`).catch(()=>null);try{writeFileSync(resolve(out,'failure.png'),Buffer.from((await c.send('Page.captureScreenshot',{format:'png'})).data,'base64'));}catch{}}process.exitCode=1;}
finally{closeCrowd?.();c?.close();peer?.close();for(const s of saved.reverse())await adb(s.old==='null'?['shell','settings','delete',s.space,s.key]:['shell','settings','put',s.space,s.key,s.old]).catch(()=>{});if(forward)await adb(['forward','--remove',`tcp:${forward}`]).catch(()=>{});await adb(['shell','am','force-stop',pkg]).catch(()=>{});report.settingsRestored=true;writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
