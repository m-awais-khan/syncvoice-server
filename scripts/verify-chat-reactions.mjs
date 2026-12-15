import {reactionCrowd} from "./chat-reaction-fixtures.mjs";
// CHAT-004: actual paired Windows clients, ephemeral private broker, no media/mic.
import assert from 'node:assert/strict';
import {createServer} from 'node:net';import {once} from 'node:events';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';import {resolve} from 'node:path';
import {launch} from './start.mjs';import {connectCdp,delay} from './cdp-client.mjs';
const out=resolve('test-artifacts/pre-release/chat-004/windows');mkdirSync(out,{recursive:true});
const sessions=[],clients=[];const report={at:new Date().toISOString(),syntheticConversationData:true,scope:'Two actual Windows apps/private broker with synthetic conversation data, real DataChannel and targeted WebSocket fallback. No media/microphone, Android, physical timing or public-network claim.',checks:[]};
const code='CHAT-'+randomUUID().slice(0,8).toUpperCase();
let closeCrowd;
async function app(mode,broker){const s=createServer().listen(0,'127.0.0.1');await once(s,'listening');const port=s.address().port;await new Promise(r=>s.close(r));Object.assign(process.env,{WEBVIEW2_USER_DATA_FOLDER:resolve(out,`profile-${port}`),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`});const session=await launch({target:'app',mode,broker,quiet:true});sessions.push(session);let page;for(let n=0;n<120&&!page;n++){try{page=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p=>p.type==='page'&&/tauri.localhost/.test(p.url));}catch{}if(!page)await delay(250);}if(!page)throw Error('Owned WebView unavailable');const c=await connectCdp(page.webSocketDebuggerUrl);clients.push(c);await c.waitFor('!!document.querySelector("[data-welcome]")');await c.evaluate(`(()=>{const Native=window.RTCPeerConnection;window.__chatDcs=[];window.RTCPeerConnection=class extends Native{constructor(...args){super(...args);this.addEventListener('datachannel',e=>window.__chatDcs.push(e.channel));}createDataChannel(...args){const dc=super.createDataChannel(...args);window.__chatDcs.push(dc);return dc;}};})()`);return{c,endpoint:session.endpoint};}
async function click(c,selector,double=false){await c.send('Page.bringToFront');await delay(120);const p=await c.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing '+${JSON.stringify(selector)});e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);await c.send('Input.dispatchMouseEvent',{type:'mouseMoved',...p});for(let count=1;count<=(double?2:1);count++)for(const type of ['mousePressed','mouseReleased'])await c.send('Input.dispatchMouseEvent',{type,...p,button:'left',buttons:type==='mousePressed'?1:0,clickCount:count});}
async function key(c,key,code=key,modifiers=0){for(const type of ['keyDown','keyUp'])await c.send('Input.dispatchKeyEvent',{type,key,code,modifiers});}
async function rightClick(c,selector){await c.send('Page.bringToFront');const p=await c.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);for(const type of ['mousePressed','mouseReleased'])await c.send('Input.dispatchMouseEvent',{type,...p,button:'right',buttons:type==='mousePressed'?2:0,clickCount:1});await delay(150);}
async function join(c,intent,name){await click(c,`[data-room-entry="${intent}"]`);await c.evaluate(`(()=>{for(const [s,v] of [['#join-room-code',${JSON.stringify(code)}],['#join-nickname',${JSON.stringify(name)}]]){const e=document.querySelector(s);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}document.querySelector('.entry-form').requestSubmit();})()`);await c.waitFor('!!document.querySelector("[data-transport]")');await click(c,'[title="Open Chat"]');await c.waitFor('!!document.querySelector("[data-chat-input]")');}
async function text(c,value){await c.evaluate(`(()=>{const e=document.querySelector('[data-chat-input]');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input',{bubbles:true}));e.focus();e.setSelectionRange(e.value.length,e.value.length);})()`);}
async function send(c,value){await text(c,value);await key(c,'Enter');}
async function capture(c,name){await delay(200);writeFileSync(resolve(out,name+'.png'),Buffer.from((await c.send('Page.captureScreenshot',{format:'png'})).data,'base64'));}
try{
 const first=await app('private'),a=first.c,b=(await app('remote',first.endpoint.httpUrl)).c;
 await join(a,'create','Alice');await join(b,'join','Bob');await a.waitFor('window.__chatDcs.some(d=>d.readyState==="open")',160);
 await send(a,'Ready for movie night? 🍿');await b.waitFor('document.querySelectorAll(".chat-message").length===1');
 await send(b,'Yes! Start at [01:05].');await a.waitFor('document.querySelectorAll(".chat-message").length===2');
 assert.equal(await a.evaluate('!!document.querySelector(".is-own")&&!!document.querySelector(".is-other")'),true);
 await click(b,'.chat-message.is-other .chat-text',true);await b.waitFor('!!document.querySelector(".chat-reply-draft")');await send(b,'I am ready too.');await a.waitFor('!!document.querySelector(".chat-quote")');
 report.checks.push('Content-width own/right and other/left messages, double-click reply and shared quoted reference');
 const target=await a.evaluate('document.querySelector(".chat-message.is-other").dataset.chatId');const article=`[data-chat-id="${target}"]`;
 assert.equal(await a.evaluate('document.querySelector(".chat-message-actions")'),null);
 await a.evaluate(`document.querySelector(${JSON.stringify(article)}).focus()`);assert.equal(await a.evaluate('!!document.querySelector(".chat-message-actions")'),false);
 await click(a,article+' .chat-message-options button');await a.waitFor('!!document.querySelector(".chat-message-actions")');
 const scrollStart=await a.evaluate(`(()=>{const e=document.querySelector('.chat-reaction-scroll');const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2,left:e.scrollLeft};})()`);
 await a.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:scrollStart.x,y:scrollStart.y,deltaY:260,deltaX:0});
 await a.waitFor('document.querySelector(".chat-reaction-scroll").scrollLeft>100');await capture(a,'picker');
 await a.evaluate(`document.querySelector('.chat-reaction-scroll').scrollLeft=0`);await click(a,'.chat-message-actions [aria-label="React Heart"]');await b.waitFor('!!document.querySelector(".chat-reactions button")');await capture(a,'desktop');
 const badge=await a.evaluate(`(()=>{const badge=document.querySelector('.chat-reaction-badge').getBoundingClientRect(),bubble=document.querySelector('.chat-reactions').previousElementSibling.previousElementSibling.getBoundingClientRect();return{height:badge.height,top:badge.top,bottom:badge.bottom,bubbleBottom:bubble.bottom};})()`);assert.ok(badge.height<=26&&badge.top<badge.bubbleBottom&&badge.bottom>badge.bubbleBottom);report.badge=badge;
 await click(a,article+' .chat-message-options button');await click(a,article+' .chat-text',true);assert.equal(await a.evaluate('!!document.querySelector(".chat-message-actions")'),false);await click(a,'[aria-label="Cancel reply"]');
 await click(a,article+' .chat-message-options button');await click(a,'[data-chat-input]');assert.equal(await a.evaluate('!!document.querySelector(".chat-message-actions")'),false);
 await click(a,article+' .chat-message-options button');await a.evaluate(`document.querySelector('.chat-stream').dispatchEvent(new Event('scroll'))`);assert.equal(await a.evaluate('!!document.querySelector(".chat-message-actions")'),false);
 await click(a,'[aria-label="Show replied message"]');assert.equal(await a.evaluate('!!document.querySelector(".is-highlighted")&&!document.querySelector(".chat-message-actions")'),true);await capture(a,'quote-highlight');
 report.checks.push('Click-only single picker, horizontal mouse-wheel scroll, outside/stream/reply dismissal, compact overlapping badge and quote highlight');
 await click(a,article+' .chat-reactions button');await b.waitFor('!document.querySelector(".chat-reactions button")');report.checks.push('Real DataChannel reaction add and remove is shared, without extra message rows');
 await text(a,'Movie ');await click(a,'[aria-label="Emoji"]');await click(a,'[aria-label="Insert Popcorn"]');assert.equal(await a.evaluate('document.querySelector("[data-chat-input]").value'),'Movie 🍿');await capture(a,'emoji');await key(a,'Escape');
 await a.evaluate('document.querySelector("[data-chat-input]").focus()');await key(a,'M','KeyM',10);await a.waitFor('!document.querySelector(".chat-sidebar")');await key(a,'M','KeyM',10);await a.waitFor('!!document.querySelector(".chat-sidebar")');assert.equal(await a.evaluate('document.querySelector("[data-chat-input]").value'),'Movie 🍿');await key(a,'Escape');await a.waitFor('!document.querySelector(".chat-sidebar")');await key(a,'M','KeyM',10);await a.waitFor('!!document.querySelector(".chat-sidebar")');
 report.checks.push('Emoji insertion, draft preservation, Ctrl+Shift+M toggle from composer and Escape close');
 await a.evaluate('window.__chatDcs.forEach(d=>d.close())');await b.waitFor('window.__chatDcs.every(d=>d.readyState!=="open")');
 await send(a,'Fallback still works.');await b.waitFor('document.body.innerText.includes("Fallback still works.")');
 await click(b,article+' .chat-message-options button');await click(b,'.chat-message-actions [aria-label="React Laugh"]');await a.waitFor('!!document.querySelector(".chat-reactions button")');report.checks.push('Chat and reactions work through targeted WebSocket fallback');
 for(let n=0;n<18;n++)await send(b,'History sample '+n+': a synthetic message to test quoted navigation.');
 await a.waitFor('document.querySelectorAll(".chat-message").length>=22');
 await click(b,'.chat-message.is-other .chat-text',true);await send(b,'Reply after scrolling history.');await a.waitFor('document.querySelectorAll(".chat-quote").length===2');
 await a.evaluate(`document.querySelector('.chat-stream').scrollTop=document.querySelector('.chat-stream').scrollHeight`);await delay(200);
 const oldScroll=await a.evaluate(`document.querySelector('.chat-stream').scrollTop`);assert.ok(oldScroll>300);
 await click(a,'.chat-message:last-child .chat-quote');await a.waitFor('!!document.querySelector(".chat-message:first-child.is-highlighted")');
 await a.waitFor(`document.querySelector('.chat-stream').scrollTop<${oldScroll-150}`);
 await a.waitFor(`(()=>{const r=document.querySelector('.chat-message:first-child').getBoundingClientRect(),s=document.querySelector('.chat-stream').getBoundingClientRect();return r.top>=s.top&&r.bottom<s.bottom;})()`);
 assert.equal(await a.evaluate('!!document.querySelector(".chat-message-actions")'),false);await capture(a,'history-highlight');report.checks.push('Quoted reply smoothly scrolls back through offscreen history and highlights the original without reactions');
 await a.waitFor('!!document.querySelector(".chat-jump-latest")');await capture(a,'jump-latest');
 const positionBefore=await a.evaluate('document.querySelector(".chat-stream").scrollTop');await send(b,'Unread while you read history.');
 await a.waitFor('document.querySelector(".chat-jump-latest")?.textContent.includes("1 new message")');
 assert.ok(Math.abs((await a.evaluate('document.querySelector(".chat-stream").scrollTop'))-positionBefore)<5,'Incoming message preserves old reading position');
 await send(b,'Another new message.');await a.waitFor('document.querySelector(".chat-jump-latest")?.textContent.includes("2 new messages")');await capture(a,'new-messages');
 await click(a,'.chat-jump-latest');await a.waitFor('!document.querySelector(".chat-jump-latest")');await a.waitFor('document.activeElement?.matches("[data-chat-input]")');
 await rightClick(a,'.chat-stream');assert.equal(await a.evaluate('!!document.querySelector(".command-panel")'),false);
 await rightClick(a,'[data-chat-input]');assert.equal(await a.evaluate('!!document.querySelector(".command-panel")'),false);
 await key(a,'F10','F10',8);assert.equal(await a.evaluate('!!document.querySelector(".command-panel")'),false);report.checks.push('Chat right-click and Shift+F10 suppress menus, while history preserves reading position and new-message jump reaches latest');
 await key(a,'Escape');await a.waitFor('!document.querySelector(".chat-sidebar")');assert.equal(await a.evaluate('!!document.querySelector("[data-chat-unread]")'),false);
 await send(b,'New while chat is closed.');await a.waitFor('!!document.querySelector("[data-chat-unread]")');assert.ok((await a.evaluate('document.querySelector("[title=\\\"Open Chat\\\"]").getAttribute("aria-label")')).includes('1 unread'));await capture(a,'closed-unread');
 await rightClick(a,'.theater-stage');await a.waitFor('!!document.querySelector("[role=menu]")');await key(a,'Escape');
 await click(a,'[title="Open Chat"]');await a.waitFor('!document.querySelector("[data-chat-unread]")');await key(a,'Escape');assert.equal(await a.evaluate('!!document.querySelector("[data-chat-unread]")'),false);
 await click(a,'[title="Open Chat"]');report.checks.push('Closed Chat red dot/accessible unread count, main player right-click retained, opening latest clears read state');
 const crowded=await a.evaluate(`(()=>{const m=document.querySelector('.chat-message');return{id:m.dataset.chatId,senderId:m.dataset.chatSender};})()`);
 closeCrowd=await reactionCrowd(first.endpoint.httpUrl,code,crowded,['Alice','Bob']);
 await a.waitFor(`!!document.querySelector('[aria-label="View all 20 reactions"]')`,160);
 closeCrowd();closeCrowd=null;
 const crowdedArticle=`[data-chat-id="${crowded.id}"]`;
 await a.evaluate(`document.querySelector(${JSON.stringify(crowdedArticle)}).scrollIntoView({block:'center'})`);
 assert.equal(await a.evaluate(`document.querySelector(${JSON.stringify(crowdedArticle)}).querySelectorAll('.chat-reactions button').length`),2);
 assert.ok((await a.evaluate(`document.querySelector(${JSON.stringify(crowdedArticle+' .chat-reactions button')}).title`)).includes('Guest 1'));
 await capture(a,'crowded');await click(a,crowdedArticle+' .chat-reactions-more');await a.waitFor('document.querySelectorAll(".chat-reaction-details li").length===20');await capture(a,'reaction-list');
 const list=await a.evaluate(`(()=>{const e=document.querySelector('.chat-reaction-details ul');e.scrollTop=e.scrollHeight;return{scrollable:e.scrollHeight>e.clientHeight,scrolled:e.scrollTop>0,text:e.innerText};})()`);assert.ok(list.scrollable&&list.scrolled);assert.ok(list.text.includes('A very long synthetic guest name'));report.reactionList=list;
 await key(a,'Escape');await a.waitFor('!document.querySelector(".chat-reaction-details")');
 await a.send('Emulation.setDeviceMetricsOverride',{width:393,height:852,deviceScaleFactor:1,mobile:false});
 await delay(300);await a.evaluate(`document.querySelector('.chat-stream').scrollTop=0`);await a.waitFor('!!document.querySelector(".chat-jump-latest")');await send(b,'Narrow new message.');await a.waitFor('document.querySelector(".chat-jump-latest")?.textContent.includes("1 new message")');await capture(a,'narrow-windows');
 await click(a,crowdedArticle+' .chat-reactions-more');await capture(a,'narrow-reaction-list');
 const geometry=await a.evaluate(`(()=>{const p=document.querySelector('.chat-sidebar').getBoundingClientRect(),messages=[...document.querySelectorAll('.chat-bubble')].map(e=>{const r=e.getBoundingClientRect();return{w:r.width,x:r.x};});return{width:innerWidth,height:innerHeight,panel:{x:p.x,width:p.width,height:p.height},bubbles:messages,overflow:document.documentElement.scrollWidth>innerWidth};})()`);assert.equal(geometry.overflow,false);assert.ok(geometry.bubbles.every(r=>r.w<geometry.panel.width*.9));report.geometry=geometry;report.checks.push('20 admitted synthetic reactors collapse to two controls; hover names survive departure; full list scrolls, closes with Escape and fits narrow Windows');report.passed=true;
}catch(e){report.failure=String(e);process.exitCode=1;}
finally{closeCrowd?.();for(const c of clients){await c.evaluate(`window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(()=>{});c.close();}for(const s of sessions.reverse())await s.stop();report.artifactSha256=createHash('sha256').update(readFileSync('frontend/src-tauri/target/debug/syncvoice.exe')).digest('hex');writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
