// Actual emulator/IME geometry, using WebView playback. Native phone playback is a separate gate.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { launch } from './start.mjs';
import { connectCdp, delay } from './cdp-client.mjs';

const out = resolve(process.argv[2] || 'test-artifacts/pre-release/portrait-chat');
mkdirSync(out, { recursive: true });
const pkg = 'app.syncvoice.player.debug';
const adb = (...args) => execFileSync(resolve('.tools/android-sdk/platform-tools/adb.exe'),
  ['-s', 'emulator-5554', ...args], { encoding: 'utf8', windowsHide: true, timeout: 30_000 });
const report = { checkedAt: new Date().toISOString(), scope: 'Medium Phone emulator, x86_64 APK, real Android keyboard, local WebView fixture' };
const settings = [];
let client, session, port, reverse, nickname;
const click = selector => client.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
async function setting(space, key, value) {
  settings.push({ space, key, value: adb('shell', 'settings', 'get', space, key).trim() });
  adb('shell', 'settings', 'put', space, key, value);
}
async function tap(selector) {
  const point = await client.evaluate(`(() => {
    const e = document.querySelector(${JSON.stringify(selector)}), r = e.getBoundingClientRect();
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    if (!e.contains(document.elementFromPoint(x,y))) throw Error('Covered tap target');
    return [Math.round(x * devicePixelRatio), Math.round(y * devicePixelRatio)];
  })()`);
  adb('shell', 'input', 'tap', ...point.map(String));
}
async function capture(name) {
  await delay(250);
  const bytes = execFileSync(resolve('.tools/android-sdk/platform-tools/adb.exe'),
    ['-s', 'emulator-5554', 'exec-out', 'screencap', '-p'],
    { windowsHide: true, timeout: 30_000, maxBuffer: 12 * 1024 * 1024 });
  writeFileSync(resolve(out, name + '.png'), bytes);
}
const landscapeDock = () => client.evaluate(`(() => {
  const dock=document.querySelector('[data-transport]');
  const row=dock.querySelector('.transport-main');
  const timeline=dock.querySelector('.transport-timeline');
  const buttons=[...row.querySelectorAll('button')].filter(button=>button.getClientRects().length);
  const bounds=buttons.map(button=>button.getBoundingClientRect());
  const r=row.getBoundingClientRect();
  return {
    height:dock.getBoundingClientRect().height, timelineHeight:timeline.getBoundingClientRect().height,
    rowHeight:r.height, visibleWidth:row.clientWidth, scrollWidth:row.scrollWidth,
    smallestButton:Math.min(...bounds.flatMap(button=>[button.width,button.height])),
    allInOneRow:bounds.every(button=>button.top>=r.top-1&&button.bottom<=r.bottom+1),
    swipe:[r.left+r.width*.8,r.top+r.height/2,r.left+r.width*.15].map(value=>Math.round(value*devicePixelRatio))
  };
})()`);
function checkLandscapeDock(dock) {
  assert.ok(dock.rowHeight<=56 && dock.allInOneRow, 'Landscape buttons fit one row');
  assert.ok(dock.timelineHeight>=47.5 && dock.timelineHeight<=50, 'Seek stays in a separate touchable row');
  assert.ok(dock.smallestButton>=47.5, 'Keep 48px landscape button targets');
}
const geometry = () => client.evaluate(`(() => {
  const rect = selector => {
    const e = document.querySelector(selector);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return {x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom,right:r.right};
  };
  return {
    video:rect('.video-viewport'), dock:rect('[data-transport]'), chat:rect('.chat-sidebar'),
    composer:rect('.chat-composer'), input:rect('[data-chat-input]'),
    viewport:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--viewport-height')),
    width:innerWidth,height:innerHeight,overflow:document.documentElement.scrollWidth>innerWidth
  };
})()`);
function stable(before, after) {
  for (const key of ['x', 'y', 'width', 'height']) assert.ok(Math.abs(before[key] - after[key]) < 1, 'Video moved or resized: ' + key);
}
async function enterRoom() {
  await client.waitFor('!!document.querySelector("[data-room-entry=create],.welcome-back")');
  await client.evaluate('document.querySelector(".welcome-back")?.click()');
  await click('[data-room-entry=create]');
  await client.evaluate(`(() => {
    for (const [id,value] of [['join-room-code',${JSON.stringify('PORTRAIT-' + randomUUID().slice(0,8))}],['join-nickname','Portrait check']]) {
      const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}));
    }
    document.querySelector('.entry-form').requestSubmit();
  })()`);
  await client.waitFor('!!document.querySelector("[data-transport]")');
}
try {
  await setting('system', 'accelerometer_rotation', '0');
  await setting('system', 'user_rotation', '0');
  await setting('secure', 'show_ime_with_hard_keyboard', '1');
  adb('shell', 'am', 'force-stop', pkg);
  adb('shell', 'am', 'start', '-W', '-n', pkg + '/app.syncvoice.player.MainActivity');
  for (let attempt=0; attempt<80&&!client; attempt++) {
    try {
      if(!port){
        const pid=adb('shell','pidof',pkg).trim();
        port=adb('forward','tcp:0','localabstract:webview_devtools_remote_'+pid).trim();
      }
      const pages = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
      const page = pages.find(page => page.type==='page' && /tauri.localhost/.test(page.url));
      if (page) client=await connectCdp(page.webSocketDebuggerUrl);
    } catch {}
    if (!client) await delay(250);
  }
  if (!client) throw Error('Emulator WebView unavailable');
  await client.waitFor('innerWidth<innerHeight');
  nickname=await client.evaluate('localStorage.getItem("syncvoice_nickname")');
  session=await launch({target:'web',mode:'private',quiet:true,frontendPort:0});
  const address=new URL(session.endpoint.httpUrl);
  reverse='tcp:'+address.port;adb('reverse',reverse,reverse);
  await client.evaluate(`(() => {
    const fetchOriginal=window.fetch.bind(window);
    window.fetch=(input,options)=>{
      const u=new URL(input,location.href);
      return fetchOriginal(u.pathname==='/api/runtime'?${JSON.stringify(address.origin)}+u.pathname:input,options);
    };
    const OriginalSocket=window.WebSocket;
    window.WebSocket=class extends OriginalSocket {
      constructor(url,...options) {
        const u=new URL(url);
        super(u.pathname.startsWith('/ws/')?${JSON.stringify(address.origin.replace('http','ws'))}+u.pathname+u.search:url,...options);
      }
    };
  })()`);
  await enterRoom();
  const media=readFileSync('test-artifacts/pre-release/latest-apk/SyncVoice-Controls-Test.mp4').toString('base64');
  await client.evaluate(`(() => {
    const file=new File([Uint8Array.from(atob(${JSON.stringify(media)}),c=>c.charCodeAt(0))],'Portrait.mp4',{type:'video/mp4'});
    const data=new DataTransfer();data.items.add(file);
    document.querySelector('.video-viewport').dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:data}));
  })()`);
  await client.waitFor('document.querySelector("video").videoWidth>0');
  report.closed=await geometry();
  assert.ok(report.closed.video.y < 60);
  assert.ok(Math.abs(report.closed.video.height-report.closed.video.width*9/16)<1);
  await capture('portrait-closed');
  // The fixed portrait video leaves stage space below it. Real taps there
  // must toggle the dock, including when touch-down follows a hidden state.
  const blankPoint=await client.evaluate(`(() => {
    const video=document.querySelector('.video-viewport').getBoundingClientRect();
    const dock=document.querySelector('[data-transport]').getBoundingClientRect();
    const x=innerWidth/2,y=(video.bottom+dock.top)/2;
    if(!document.elementFromPoint(x,y)?.matches('.theater-stage')) throw Error('Expected empty stage tap target');
    return [Math.round(x*devicePixelRatio),Math.round(y*devicePixelRatio)];
  })()`);
  adb('shell','input','tap',...blankPoint.map(String));
  await client.waitFor('document.querySelector("[data-transport]").inert');
  report.hiddenAfterBlankTap=await geometry();
  stable(report.closed.video,report.hiddenAfterBlankTap.video);
  await capture('portrait-blank-tap-hidden');
  adb('shell','input','tap',...blankPoint.map(String));
  await client.waitFor('!document.querySelector("[data-transport]").inert');
  report.shownAfterBlankTap=await geometry();
  stable(report.closed.video,report.shownAfterBlankTap.video);
  await tap('.video-viewport');
  await client.waitFor('document.querySelector("[data-transport]").inert');
  adb('shell','input','tap',...blankPoint.map(String));
  await client.waitFor('!document.querySelector("[data-transport]").inert');
  report.stageTapChecks=['Blank area hides controls','Blank area reveals controls','Video tap still hides controls','Blank area reveals after video tap','Video geometry stays fixed'];
  await click('[title="Open Chat"]');
  await client.waitFor('!!document.querySelector(".chat-sidebar")');
  await client.evaluate('document.querySelector("[data-chat-input]").blur()');
  await delay(400);
  // Hide any IME opened by the command's focus before measuring chat alone.
  if ((await geometry()).viewport < report.closed.viewport-100) {
    adb('shell','input','keyevent','4');
    await client.waitFor(`parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--viewport-height'))>${report.closed.viewport-50}`);
  }
  report.open=await geometry();stable(report.closed.video,report.open.video);
  report.portraitTools=await client.evaluate(`(() => {
    const group=document.querySelector('.transport-tools'),style=getComputedStyle(group);
    const buttons=[...group.querySelectorAll('button')].map(button=>{
      const r=button.getBoundingClientRect();return {title:button.title,x:r.x,width:r.width,right:r.right};
    });
    return {width:group.getBoundingClientRect().width,justifyContent:style.justifyContent,
      gaps:buttons.slice(1).map((button,index)=>button.x-buttons[index].right),buttons};
  })()`);
  assert.equal(report.portraitTools.justifyContent,'flex-start');
  assert.ok(report.portraitTools.buttons.every(button=>button.width>=48),'Keep 48px tool targets');
  assert.ok(report.portraitTools.gaps.every(gap=>gap>=0&&gap<=8),'Keep portrait tool gaps compact');
  await client.evaluate(`(() => {
    const dock=document.querySelector('[data-transport]'),tools=document.querySelector('.transport-tools');
    dock.scrollLeft+=tools.getBoundingClientRect().x-dock.getBoundingClientRect().x-8;
  })()`);
  await capture('portrait-tool-spacing');
  await client.evaluate('document.querySelector("[data-transport]").scrollLeft=0');
  assert.ok(report.open.dock.height <= 57);
  assert.ok(Math.abs(report.open.chat.y-report.open.dock.bottom)<1);
  assert.ok(Math.abs(report.open.chat.bottom-report.open.viewport)<1);
  await capture('portrait-chat');
  await tap('[data-chat-input]');
  await client.waitFor(`parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--viewport-height'))<${report.open.viewport-100}`);
  report.keyboard=await geometry();stable(report.closed.video,report.keyboard.video);
  assert.ok(report.keyboard.composer.bottom<=report.keyboard.viewport+1);
  assert.ok(Math.abs(report.keyboard.chat.bottom-report.keyboard.viewport)<1);
  assert.ok(report.keyboard.chat.height>120);
  assert.equal(report.keyboard.overflow,false);
  await capture('portrait-keyboard');
  adb('shell','input','text','Portrait-chat-test');
  assert.match(await client.evaluate('document.querySelector("[data-chat-input]").value'),/Portrait-chat-test/);
  adb('shell','input','keyevent','4');
  await client.waitFor(`parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--viewport-height'))>${report.open.viewport-50}`);
  await click('[aria-label="Close chat (Esc)"]');
  report.closedAgain=await geometry();stable(report.closed.video,report.closedAgain.video);
  adb('shell','settings','put','system','user_rotation','1');
  await client.waitFor('innerWidth>innerHeight');
  await delay(400);
  report.landscapeClosed=await geometry();
  report.landscapeDock=await landscapeDock();
  checkLandscapeDock(report.landscapeDock);
  assert.ok(report.landscapeDock.height < report.landscapeClosed.viewport * .36, 'Landscape dock should cover less than 36% of this phone viewport');
  await capture('landscape-controls');
  await tap('.video-viewport');
  await client.waitFor('document.querySelector("[data-transport]").inert');
  stable(report.landscapeClosed.video,(await geometry()).video);
  await capture('landscape-controls-hidden');
  await tap('.video-viewport');
  await client.waitFor('!document.querySelector("[data-transport]").inert');
  stable(report.landscapeClosed.video,(await geometry()).video);
  await click('[title="Open Chat"]');
  await client.evaluate('document.querySelector("[data-chat-input]").blur()');
  await delay(400);
  report.landscape=await geometry();
  assert.ok(report.landscape.chat.x>report.landscape.video.x);
  report.landscapeChatDock=await landscapeDock();
  checkLandscapeDock(report.landscapeChatDock);
  assert.ok(Math.abs(report.landscape.dock.y-report.landscape.video.bottom)<1);
  assert.ok(report.landscapeChatDock.scrollWidth>report.landscapeChatDock.visibleWidth);
  const [x1,y,x2]=report.landscapeChatDock.swipe;
  adb('shell','input','swipe',String(x1),String(y),String(x2),String(y),'350');
  await client.waitFor('document.querySelector(".transport-main").scrollLeft>20');
  report.landscapeChatDock.scrollLeftAfterSwipe=await client.evaluate('document.querySelector(".transport-main").scrollLeft');
  await capture('landscape-chat');
  await click('[aria-label="Close chat (Esc)"]');
  adb('shell','settings','put','system','user_rotation','0');
  await client.waitFor('innerWidth<innerHeight');
  await click('[title="Leave Room"]');
  await enterRoom();
  await click('[title="Open Chat"]');
  report.empty=await geometry();
  assert.ok(report.empty.chat.y<=1);
  assert.ok(Math.abs(report.empty.chat.bottom-report.empty.viewport)<1);
  await click('[aria-label="Close chat (Esc)"]');
  await click('[title="Leave Room"]');
  report.apkSha256=createHash('sha256').update(readFileSync('test-artifacts/pre-release/latest-apk/SyncVoice-emulator-x86_64-debug.apk')).digest('hex');
  report.passed=true;
} catch(error) {
  report.failure=String(error);process.exitCode=1;
  if(client) {report.failureGeometry=await geometry().catch(()=>null);await capture('failure').catch(()=>{});}
} finally {
  if(client&&nickname!==undefined)await client.evaluate(nickname===null?'localStorage.removeItem("syncvoice_nickname")':`localStorage.setItem("syncvoice_nickname",${JSON.stringify(nickname)})`).catch(()=>{});
  client?.close();
  if(port)adb('forward','--remove','tcp:'+port);
  if(reverse)adb('reverse','--remove',reverse);
  adb('shell','am','force-stop',pkg);
  for(const item of settings.reverse())adb('shell','settings',item.value==='null'?'delete':'put',item.space,item.key,...(item.value==='null'?[]:[item.value]));
  await session?.stop();
  writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
}
