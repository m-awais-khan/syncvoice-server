import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { render, cleanup, fireEvent, screen } from '@solidjs/testing-library';
vi.mock('../src/components/VideoStage.tsx',()=>({VideoStage:()=> <div tabIndex={0} data-stage>Player</div>}));
import { App } from '../src/App.tsx';
import * as nativeRuntime from '../src/core/nativeRuntime.ts';
import { setCommandPanel, setVideoMuted, setVolumeCommand } from '../src/core/appCommands.ts';
import { setConnectionStatus,leaveRoom,setRoomNotice,roomNotice,setRoomPolicy,localPeerId,chatMessages,setChatUnreadCount,setCurrentFile } from '../src/store/roomStore.ts';
beforeEach(()=>{setConnectionStatus('DISCONNECTED');});
afterEach(()=>{setCommandPanel(null);cleanup();leaveRoom();vi.unstubAllGlobals();vi.restoreAllMocks();});
describe('application surface boundaries',()=>{
  it('toggles Android controls from empty stage space through complete pointer taps',()=>{
    vi.spyOn(nativeRuntime,'nativePlatform').mockReturnValue('android');
    setConnectionStatus('CONNECTED');
    setCurrentFile({name:'test.mkv',size:100});
    render(()=><App/>);
    const stage=document.querySelector<HTMLElement>('.theater-stage')!;
    const dock=document.querySelector<HTMLElement>('[data-transport]')!;
    const tap=()=>{
      fireEvent.pointerDown(stage,{pointerId:1,pointerType:'touch'});
      fireEvent.pointerMove(stage,{pointerId:1,pointerType:'touch'});
      fireEvent.pointerUp(stage,{pointerId:1,pointerType:'touch'});
      fireEvent.click(stage);
    };
    tap();
    expect(dock.inert).toBe(true);
    fireEvent.pointerMove(stage,{pointerType:'touch'});
    expect(dock.inert).toBe(true);
    tap();
    expect(dock.inert).toBe(false);
    fireEvent.click(screen.getByTitle('Open Chat'));
    tap();
    expect(screen.getByRole('dialog',{name:'Room chat'})).toBeTruthy();
    expect(dock.inert).toBe(false);
  });
  it('keeps desktop and empty-room controls visible after clicking stage space',()=>{
    const platform=vi.spyOn(nativeRuntime,'nativePlatform').mockReturnValue('android');
    setConnectionStatus('CONNECTED');
    const view=render(()=><App/>);
    fireEvent.click(document.querySelector('.theater-stage')!);
    expect(document.querySelector<HTMLElement>('[data-transport]')!.inert).toBe(false);
    view.unmount();
    platform.mockReturnValue('windows');
    setCurrentFile({name:'test.mkv',size:100});
    render(()=><App/>);
    fireEvent.click(document.querySelector('.theater-stage')!);
    expect(document.querySelector<HTMLElement>('[data-transport]')!.inert).toBe(false);
  });
  it('opens empty Android chat as a single full-screen view and returns to the room with X',()=>{
    vi.spyOn(nativeRuntime,'nativePlatform').mockReturnValue('android');
    setConnectionStatus('CONNECTED');render(()=><App/>);
    fireEvent.click(screen.getByTitle('Open Chat'));
    const chat=screen.getByRole('dialog',{name:'Room chat'});
    expect(chat.querySelector('.chat-heading')?.classList.contains('is-compact')).toBe(true);
    expect(chat.querySelector('.chat-key-hint')).toBeNull();
    expect(chat.classList.contains('is-fullscreen')).toBe(true);
    expect(chat.getAttribute('aria-modal')).toBe('true');
    expect(document.querySelector<HTMLElement>('.app-shell')?.inert).toBe(true);
    fireEvent.click(screen.getByRole('button',{name:'Close chat (Esc)'}));
    expect(screen.queryByRole('dialog',{name:'Room chat'})).toBeNull();
    expect(document.querySelector<HTMLElement>('.app-shell')?.inert).toBe(false);
    setCurrentFile({name:'test.mkv',size:100});
    fireEvent.click(screen.getByTitle('Open Chat'));
    const playbackChat=screen.getByRole('dialog',{name:'Room chat'});
    expect(playbackChat.classList.contains('is-fullscreen')).toBe(false);
    expect(playbackChat.querySelector('.chat-key-hint')).toBeNull();
    expect(document.querySelector<HTMLElement>('.app-shell')?.inert).toBe(false);
  });
  it('keeps chat open while the player and dock are used, and retains the draft after explicit close',async()=>{
    setConnectionStatus('CONNECTED');setCurrentFile({name:'test.mkv',size:100});setVolumeCommand(1);setVideoMuted(false);
    render(()=><App/>);fireEvent.click(screen.getByTitle('Open Chat'));await Promise.resolve();
    const input=screen.getByLabelText('Chat message');fireEvent.input(input,{target:{value:'Keep this draft'}});
    fireEvent.click(document.querySelector('[data-stage]')!);
    fireEvent.click(screen.getByTitle('Mute'));
    expect(screen.getByTitle('Unmute')).toBeTruthy();
    expect(document.querySelector<HTMLElement>('.app-shell')?.inert).toBe(false);
    const pane=screen.getByRole('dialog',{name:'Room chat'});
    expect(pane.querySelector('.chat-key-hint')?.textContent).toContain('Enter to send');
    expect(pane.hasAttribute('aria-modal')).toBe(false);
    fireEvent.click(screen.getByTitle('Focus Chat'));await Promise.resolve();
    expect(document.activeElement).toBe(input);
    const close=screen.getByRole('button',{name:'Close chat (Esc)'});close.focus();
    expect(fireEvent.keyDown(close,{key:'Tab',shiftKey:true})).toBe(true);
    fireEvent.click(close);expect(screen.queryByRole('dialog',{name:'Room chat'})).toBeNull();
    fireEvent.click(screen.getByTitle('Open Chat'));expect((screen.getByLabelText('Chat message') as HTMLTextAreaElement).value).toBe('Keep this draft');
    setVideoMuted(false);
  });
  it('suppresses mouse and keyboard player menus across the dock even with chat open',()=>{
    setConnectionStatus('CONNECTED');setCurrentFile({name:'test.mkv',size:100});render(()=><App/>);
    for(const target of [screen.getByRole('region',{name:'Room and playback controls'}),screen.getByTitle('Play'),screen.getByLabelText('Video volume')]){
      fireEvent.contextMenu(target,{clientX:40,clientY:700});fireEvent.keyDown(target,{key:'ContextMenu'});fireEvent.keyDown(target,{key:'F10',shiftKey:true});
      expect(document.querySelector('[role="menu"]')).toBeNull();
    }
    fireEvent.click(screen.getByTitle('Open Chat'));fireEvent.contextMenu(screen.getByTitle('Play'));expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(screen.getByRole('dialog',{name:'Room chat'})).toBeTruthy();
  });
  it('keeps chat mounted but inert under a modal opened from the dock',async()=>{
    setConnectionStatus('CONNECTED');render(()=><App/>);fireEvent.click(screen.getByTitle('Open Chat'));
    fireEvent.click(screen.getByTitle('Participants and connection details'));
    await screen.findByLabelText('Close panel');
    expect(document.querySelector<HTMLElement>('.chat-sidebar')?.inert).toBe(true);
    expect(document.querySelector<HTMLElement>('.app-shell')?.inert).toBe(true);
    fireEvent.click(screen.getByLabelText('Close panel'));
    expect(screen.getByRole('dialog',{name:'Room chat'}).inert).toBe(false);
  });
  it('suppresses mouse and keyboard context menus throughout chat while retaining the main player menu',async()=>{
    setConnectionStatus('CONNECTED');render(()=><App/>);fireEvent.click(screen.getByTitle('Open Chat'));
    for(const target of [screen.getByRole('dialog',{name:'Room chat'}),screen.getByLabelText('Chat message')]){
      fireEvent.contextMenu(target,{clientX:30,clientY:40});expect(document.querySelector('[role="menu"]')).toBeNull();
      fireEvent.keyDown(target,{key:'F10',shiftKey:true});expect(document.querySelector('[role="menu"]')).toBeNull();
    }
    fireEvent.keyDown(screen.getByLabelText('Chat message'),{key:'Escape'});fireEvent.contextMenu(document.querySelector('[data-stage]')!,{clientX:30,clientY:40});
    expect(await screen.findByRole('menu',{name:'Player menu'})).toBeTruthy();
  });
  it('shows the closed Chat red dot and accessible unread count, then clears after opening latest',async()=>{
    setConnectionStatus('CONNECTED');render(()=><App/>);setChatUnreadCount(2);
    expect(document.querySelector('[data-chat-unread]')).not.toBeNull();expect(screen.getByLabelText('Open chat, 2 unread messages')).toBeTruthy();
    fireEvent.click(screen.getByTitle('Open Chat'));await Promise.resolve();expect(document.querySelector('[data-chat-unread]')).toBeNull();
    fireEvent.keyDown(screen.getByLabelText('Chat message'),{key:'Escape'});expect(document.querySelector('[data-chat-unread]')).toBeNull();
  });
  it('keeps chat send/toggle keyboard commands active in the real dialog while preserving editing keys',()=>{
    setConnectionStatus('CONNECTED');setRoomPolicy({revision:1,private:false,approval_required:false,admin_peer_id:localPeerId(),members:[{peer_id:localPeerId(),session_id:'',chat:true,talk:true}]});
    render(()=><App/>);fireEvent.keyDown(window,{key:'Enter'});const input=screen.getByLabelText('Chat message');
    fireEvent.input(input,{target:{value:'A real dialog send'}});fireEvent.keyDown(input,{key:'Enter'});
    expect(chatMessages).toHaveLength(1);expect(chatMessages[0].text).toBe('A real dialog send');
    fireEvent.input(input,{target:{value:'Draft'}});fireEvent.keyDown(input,{key:'Enter',shiftKey:true});expect(chatMessages).toHaveLength(1);
    fireEvent.keyDown(input,{key:'M',ctrlKey:true,shiftKey:true});expect(screen.queryByRole('dialog',{name:'Room chat'})).toBeNull();
    fireEvent.keyDown(window,{key:'M',ctrlKey:true,shiftKey:true});expect(screen.getByRole('dialog',{name:'Room chat'})).toBeTruthy();
    fireEvent.keyDown(screen.getByLabelText('Chat message'),{key:'Escape'});expect(screen.queryByRole('dialog',{name:'Room chat'})).toBeNull();
  });
  it('removes the artwork and welcome DOM during a room session',()=>{
    render(()=><App/>);expect(document.querySelector('[data-welcome-art]')).not.toBeNull();
    setConnectionStatus('CONNECTED');expect(document.querySelector('[data-welcome]')).toBeNull();expect(document.querySelector('[data-welcome-art]')).toBeNull();
    const dock=screen.getByRole('region',{name:'Room and playback controls'});
    expect(dock.contains(screen.getByTitle('Click to copy Room Code'))).toBe(true);
    expect(dock.contains(screen.getByTitle('Participants and connection details'))).toBe(true);
    expect(dock.querySelector('.voice-dock')).toBeNull();
    const talk=screen.getByRole('button',{name:'Talk'});
    expect(talk.textContent).toBe('');
    expect(dock.querySelectorAll('button')).toHaveLength(5);
    expect(screen.getAllByTitle('Open Chat')).toHaveLength(1);
    expect(screen.queryByLabelText('Playback position')).toBeNull();
    setCurrentFile({name:'test.mkv',size:100});
    expect(screen.getByLabelText('Playback position')).toBeTruthy();
    expect(screen.getByRole('button',{name:'Talk'})).toBe(talk);
    expect(talk.textContent).toBe('Talk');
    setCurrentFile(null);
    expect(dock.querySelectorAll('button')).toHaveLength(5);
    expect(document.querySelector('.theater-header')).toBeNull();
  });
  it('keeps the top-right room notice dismissible outside the inert room shell',()=>{
    setConnectionStatus('CONNECTED');render(()=><App/>);setRoomNotice('The room admin enabled your chat permission.');
    const notice=document.querySelector('.room-notice');expect(notice).not.toBeNull();expect(document.querySelector('.app-shell')?.contains(notice)).toBe(false);
    setCommandPanel({kind:'roster'});expect(document.querySelector('.room-notice')).toBeNull();
    expect(roomNotice()).toBe('The room admin enabled your chat permission.');
    setRoomNotice('Ali is now the room admin.');
    setCommandPanel({kind:'leave'});expect(document.querySelector('.room-notice')).toBeNull();
    setCommandPanel(null);expect(document.querySelector('.room-notice')?.textContent).toContain('Ali is now the room admin.');
    fireEvent.click(screen.getByLabelText('Dismiss room notice'));expect(roomNotice()).toBeNull();
  });
  it('provides real editable-field paste/select and dismisses without the browser menu',async()=>{
    const writeText=vi.fn(async()=>{}),readText=vi.fn(async()=> 'ROOM-TEST');
    vi.stubGlobal('navigator',{...navigator,clipboard:{writeText,readText}});
    render(()=><App/>);
    fireEvent.click(screen.getByRole('button',{name:'Join room'}));
    const input=screen.getByLabelText('Room Code') as HTMLInputElement;
    input.focus();input.select();
    expect(fireEvent.contextMenu(input,{clientX:10,clientY:10})).toBe(false);
    expect(await screen.findByRole('menu',{name:'Edit text'})).toBeTruthy();
    fireEvent.click(screen.getByRole('menuitem',{name:'Paste'}));
    await Promise.resolve();await Promise.resolve();expect(input.value).toBe('ROOM-TEST');expect(document.activeElement).toBe(input);
    fireEvent.keyDown(input,{key:'F10',shiftKey:true});expect(await screen.findByRole('menu',{name:'Edit text'})).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('menu'),{key:'Escape'});expect(document.activeElement).toBe(input);
  });
  it('suppresses reload/inspection and supports a keyboard player menu with focus restoration',async()=>{
    setConnectionStatus('CONNECTED');render(()=><App/>);
    expect(fireEvent.keyDown(window,{key:'F5'})).toBe(false);
    expect(fireEvent.keyDown(window,{key:'i',ctrlKey:true,shiftKey:true})).toBe(false);
    const stage=document.querySelector<HTMLElement>('[data-stage]')!;stage.focus();
    fireEvent.keyDown(stage,{key:'ContextMenu'});const menu=await screen.findByRole('menu',{name:'Player menu'});
    fireEvent.keyDown(menu,{key:'ArrowDown'});expect(menu.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(menu,{key:'Escape'});expect(document.activeElement).toBe(stage);
  });
});
