import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library';
const actions=vi.hoisted(()=>({play:vi.fn(),talk:vi.fn(),stop:vi.fn(),chat:vi.fn()}));
vi.mock('../src/store/roomStore.ts',async original=>({...await original<object>(),togglePlayPause:actions.play,startTalking:actions.talk,stopTalking:actions.stop,sendChatMessage:actions.chat}));
import { commands, commandPanel, setCommandPanel, setBindingVersion } from '../src/core/appCommands.ts';
import { CommandOverlay } from '../src/components/CommandOverlay.tsx';
import { ControlBar } from '../src/components/ControlBar.tsx';
import { ChatSidebar } from '../src/components/ChatSidebar.tsx';
import * as room from '../src/store/roomStore.ts';
let detach:()=>void=()=>{};
beforeEach(()=>{vi.clearAllMocks();room.setConnectionStatus('CONNECTED');room.setCurrentFile({name:'test.mkv',size:100});room.setDuration(100);room.setDriveEnabled(false);});
afterEach(()=>{detach();setCommandPanel(null);cleanup();commands.reset();setBindingVersion(v=>v+1);room.leaveRoom();});
describe('command surfaces',()=>{
  it('anchors the Commands and settings menu above the dock and refits after the dock moves',async()=>{
    let dockTop=520,triggerRight=755;
    const bounds=(left:number,top:number,width:number,height:number)=>({left,top,width,height,right:left+width,bottom:top+height,x:left,y:top,toJSON(){}});
    const rect=vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){
      if(this.matches('.command-shade'))return bounds(0,0,800,600);
      if(this.matches('[data-transport]'))return bounds(0,dockTop,800,600-dockTop);
      if(this.matches('[data-player-menu]'))return bounds(triggerRight-44,dockTop+12,44,44);
      return bounds(0,0,280,Math.min(420,parseFloat(this.style.maxHeight)||Infinity));
    });
    try{
      render(()=><><ControlBar visible/><CommandOverlay/></>);
      const trigger=screen.getByTitle('Commands and settings');
      trigger.focus();fireEvent.click(trigger);
      const menu=screen.getByRole('menu',{name:'Player menu'});
      expect(menu.style.left).toBe('475px');
      expect(menu.style.top).toBe('92px');
      dockTop=310;triggerRight=720;
      window.dispatchEvent(new Event('resize'));await Promise.resolve();
      expect(menu.style.left).toBe('440px');
      expect(menu.style.top).toBe('12px');
      expect(menu.style.maxHeight).toBe('290px');
      fireEvent.keyDown(menu,{key:'Escape'});
      expect(document.activeElement).toBe(trigger);
    }finally{rect.mockRestore();}
  });
  it('fits context menus using measured panel dimensions and reclamps after viewport or content resize',async()=>{
    let height=600,panelHeight=420,refresh:()=>void=()=>{};
    const rect=vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){
      const width=this.classList.contains('command-shade')?800:280,h=this.classList.contains('command-shade')?height:panelHeight;
      return {left:0,top:0,right:width,bottom:h,width,height:h,x:0,y:0,toJSON(){}};
    });
    const disconnect=vi.fn();vi.stubGlobal('ResizeObserver',class{constructor(cb:()=>void){refresh=cb;}observe(){}disconnect=disconnect;});
    try{
      render(()=><CommandOverlay/>);setCommandPanel({kind:'context',x:795,y:595});
      const menu=screen.getByRole('menu',{name:'Player menu'});expect(menu.style.left).toBe('508px');expect(menu.style.top).toBe('168px');
      height=360;panelHeight=300;window.dispatchEvent(new Event('resize'));await Promise.resolve();expect(menu.style.top).toBe('48px');
      panelHeight=320;refresh();await Promise.resolve();expect(menu.style.top).toBe('28px');
      fireEvent.keyDown(menu,{key:'Escape'});expect(disconnect).toHaveBeenCalledOnce();
      setCommandPanel({kind:'context',x:-100,y:-100});expect(screen.getByRole('menu',{name:'Player menu'}).style.top).toBe('12px');
    }finally{rect.mockRestore();vi.unstubAllGlobals();}
  });
  it('buttons, keyboard and searchable palette call the same playback action',()=>{
    render(()=><><ControlBar visible/><CommandOverlay/></>);
    detach=commands.attach(window,()=>true,()=>!!commandPanel(),()=>{});
    fireEvent.click(screen.getByTitle('Play'));fireEvent.keyDown(window,{key:'k'});
    fireEvent.keyDown(window,{key:'k',ctrlKey:true});
    const dialog=screen.getByRole('dialog',{name:'Commands'});
    const search=screen.getByPlaceholderText('Search by action or shortcut');expect(document.activeElement).toBe(search);
    fireEvent.input(search,{target:{value:'Play / pause'}});fireEvent.click(dialog.querySelector('[data-command="play-pause"]')!);
    expect(actions.play).toHaveBeenCalledTimes(3);expect(commandPanel()).toBeNull();
  });
  it('detects shortcut conflicts, saves a replacement and restores defaults',()=>{
    render(()=><CommandOverlay/>);commands.execute('settings');
    let input=screen.getByLabelText('Shortcut for Play / pause');
    fireEvent.keyDown(input,{key:'t'});expect(screen.getByRole('status').textContent).toContain('Already assigned');
    fireEvent.keyDown(input,{key:'p'});input=screen.getByLabelText('Shortcut for Play / pause');expect((input as HTMLInputElement).value).toBe('p');
    fireEvent.click(screen.getByText('Reset all shortcuts'));expect((screen.getByLabelText('Shortcut for Play / pause') as HTMLInputElement).value).toBe('Space / k');
  });
  it('traps dialog focus and Escape restores the invoking control',()=>{
    const opener=document.createElement('button');document.body.append(opener);opener.focus();
    render(()=><CommandOverlay/>);commands.execute('subtitles');
    const dialog=screen.getByRole('dialog',{name:'Subtitle Tracks'});
    const close=screen.getByLabelText('Close panel');close.focus();fireEvent.keyDown(close,{key:'Tab',shiftKey:true});expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(dialog,{key:'Escape'});expect(document.activeElement).toBe(opener);expect(commandPanel()).toBeNull();opener.remove();
  });
  it('keeps roster content clicks open and dismisses with its cross, backdrop or Escape',()=>{
    render(()=><CommandOverlay/>);
    for(const method of ['cross','backdrop','escape']){
      commands.execute('roster');const dialog=screen.getByRole('dialog',{name:'Ready to watch'});
      fireEvent.click(dialog);expect(commandPanel()?.kind).toBe('roster');
      if(method==='cross')fireEvent.click(screen.getByLabelText('Close panel'));
      else if(method==='backdrop'){
        const backdrop=dialog.parentElement!;
        fireEvent.pointerDown(backdrop,{pointerType:'touch'});
        expect(commandPanel()?.kind).toBe('roster');
        expect(fireEvent.click(backdrop)).toBe(false);
      }
      else fireEvent.keyDown(dialog,{key:'Escape'});
      expect(commandPanel()).toBeNull();
    }
  });
  it('restores focus after the room shell stops being inert, without stealing a replacement dialog focus',async()=>{
    const shell=document.createElement('div'),opener=document.createElement('button');shell.append(opener);document.body.append(shell);opener.focus();
    const focus=opener.focus.bind(opener);vi.spyOn(opener,'focus').mockImplementation(()=>{if(!shell.hasAttribute('inert'))focus();});
    render(()=><CommandOverlay/>);commands.execute('roster');shell.setAttribute('inert','');
    fireEvent.click(screen.getByLabelText('Close panel'));shell.removeAttribute('inert');await Promise.resolve();expect(document.activeElement).toBe(opener);
    opener.focus();commands.execute('roster');shell.setAttribute('inert','');fireEvent.click(screen.getByLabelText('Close panel'));shell.removeAttribute('inert');
    commands.execute('commands');await Promise.resolve();expect(document.activeElement).toBe(screen.getByPlaceholderText('Search by action or shortcut'));
    setCommandPanel(null);shell.remove();
  });
  it('inserts timestamps and sends once inside chat without capturing Talk',()=>{
    render(()=><ChatSidebar isOpen onClose={()=>{}}/>);
    detach=commands.attach(window,()=>true,()=>false,()=>{});
    const input=screen.getByLabelText('Chat message') as HTMLInputElement;room.setCurrentTime(65);
    fireEvent.keyDown(input,{key:'Enter',ctrlKey:true});expect(input.value).toContain('[01:05]');
    fireEvent.keyDown(input,{key:'t'});expect(actions.talk).not.toHaveBeenCalled();
    fireEvent.keyDown(input,{key:'Enter'});expect(actions.chat).toHaveBeenCalledExactlyOnceWith('[01:05]');expect(input.value).toBe('');
  });
  it('marks an unmatched or stale peer unready instead of assuming readiness from a file name',()=>{
    room.setLocalFileMeta({hash:'same',name:'episode.mkv',size:100,duration:10});
    room.setPeers([{peer_id:'peer',nickname:'Friend',file_hash:'same',file_size:100}]);
    render(()=><CommandOverlay/>);commands.execute('roster');expect(screen.getByText('File matched · readiness unknown')).toBeTruthy();
    room.setPeerReadiness('peer',{ready:true,fileHash:'same',sequence:1,receivedAt:performance.now()});expect(screen.getByText('File matched · player ready')).toBeTruthy();
    room.setPeerReadiness('peer',{ready:true,fileHash:'same',sequence:2,receivedAt:performance.now()-7000});expect(screen.getByText('File matched · readiness unknown')).toBeTruthy();
  });
});
