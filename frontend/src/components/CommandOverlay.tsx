import { createSignal, createMemo, For, Show, onMount, onCleanup } from 'solid-js';
import { Portal } from 'solid-js/web';
import { Check, X } from 'lucide-solid';
import { commands, commandPanel, dismissCommandPanel, setCommandPanel, commandReturnFocus, commandNotice, setCommandNotice, bindingVersion, setBindingVersion, videoVolume, videoSize, setVideoSize, type Panel, type VideoSize } from '../core/appCommands.ts';
import {RoomAdminControls} from './RoomAdminControls.tsx';
import {LeaveRoomControls} from './LeaveRoomControls.tsx';
import {exitBusy} from '../core/roomExit.ts';
import type {NativePanelBounds} from '../core/nativeRuntime.ts';
import { keyboardChord, type Command } from '../core/commandRegistry.ts';
import * as room from '../store/roomStore.ts';

interface OverlayProps { reportBounds?: (bounds?:NativePanelBounds)=>void }
const videoSizes: {id: VideoSize; label: string; description: string}[] = [
  {id:'fit',label:'Fit',description:'Show the whole picture at its original proportions.'},
  {id:'fill',label:'Fill',description:'Cover the viewing area and crop the edges.'},
  {id:'stretch',label:'Stretch',description:'Cover the viewing area by changing the proportions.'},
];
function PanelContents(props: OverlayProps & {panel:Panel}) {
  let root!: HTMLDivElement;
  let search!: HTMLInputElement;
  const previousFocus = commandReturnFocus();
  const [query, setQuery] = createSignal('');
  const [message, setMessage] = createSignal('');
  const [details, setDetails] = createSignal<Array<{peerId:string;path:string;channel:string}>>([]);
  const [now, setNow] = createSignal(performance.now());
  const [contextPosition,setContextPosition]=createSignal({left:'12px',top:'12px'});
  let trigger: HTMLElement | null = null;
  let dock: Element | null = null;
  const positionContext=()=>{
    if(kind()!=='context'||!root?.isConnected)return;
    const shade=root.parentElement!,bounds=shade.getBoundingClientRect(),style=getComputedStyle(shade);
    const inset=(side:string)=>{const value=parseFloat(style.getPropertyValue(`padding-${side}`));return Number.isFinite(value)?value:12;};
    const left=bounds.left+inset('left'),top=bounds.top+inset('top');
    const right=bounds.right-inset('right'),bottom=bounds.bottom-inset('bottom');
    // Read the dock in the current WebView, including after native expansion.
    const dockBottom = dock?.isConnected ? Math.min(bottom, dock.getBoundingClientRect().top - 8) : undefined;
    const menuBottom = dockBottom !== undefined && dockBottom > top ? dockBottom : bottom;
    if (dock) root.style.maxHeight = `${Math.max(0, menuBottom - top)}px`;
    const panel = root.getBoundingClientRect();
    const x = trigger?.isConnected ? trigger.getBoundingClientRect().right - panel.width : props.panel.x ?? 16;
    const y = dock ? menuBottom - panel.height : props.panel.y ?? 60;
    setContextPosition({
      left: `${Math.max(left,Math.min(x,right-panel.width))}px`,
      top: `${Math.max(top,Math.min(y,menuBottom-panel.height))}px`,
    });
  };
  let stopped = false;
  const close = dismissCommandPanel;
  const kind = () => props.panel.kind;
  const titles = {leave:'Choose the next admin',commands:'Commands',settings:'Settings and shortcuts',shortcuts:'Shortcut reference',roster:'Ready to watch',context:props.panel.editTarget?'Edit text':'Player menu',source:'Select Media Source',subtitles:'Subtitle Tracks',audio:'Audio Tracks','video-size':'Video size'};
  const allCommands = () => { bindingVersion(); return commands.commands(); };
  const filtered = createMemo(() => allCommands().filter(command => {
    if (kind()==='subtitles') return command.id.startsWith('subtitle:') || ['subtitle-off','subtitle-open','subtitles-toggle','subtitles-cycle'].includes(command.id);
    if (kind()==='audio') return command.id.startsWith('audio:') || command.id==='audio-cycle';
    if (kind()==='source') return ['video-open','drive-open'].includes(command.id);
    if (kind()==='context') return ['play-pause','video-size','seek--10','seek-10','video-open','subtitles','audio','video-mute','fullscreen','chat-focus','roster','settings','commands'].includes(command.id);
    return `${command.label} ${commands.keys(command).join(' ')}`.toLowerCase().includes(query().toLowerCase());
  }));
  const run = (command:Command) => {
    close();
    if (command.id==='talk-hold') commands.execute('mic-toggle');
    else if (command.id==='seek-to' || command.id==='volume-set' || command.id==='subtitle-delay-set' || command.id==='duck-ratio') {
      setCommandPanel({kind:'settings'});
    } else commands.execute(command.id);
  };
  const keydown = (event:KeyboardEvent) => {
    if (event.key==='Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
    if (kind()==='context' && ['ArrowDown','ArrowUp','Home','End'].includes(event.key)) {
      event.preventDefault();
      const buttons=[...root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
      const index=buttons.indexOf(document.activeElement as HTMLButtonElement);
      const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;
      buttons[next]?.focus(); return;
    }
    if (event.key==='ArrowDown' && document.activeElement===search) { event.preventDefault(); root.querySelector<HTMLButtonElement>('[data-command]')?.focus(); }
    if (event.key==='Tab') {
      if (kind()==='context') { event.preventDefault(); close(); return; }
      const items=[...root.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select,a[href]')].filter(e=>!e.hidden);
      const first=items[0],last=items.at(-1);
      if (event.shiftKey && document.activeElement===first) {event.preventDefault();last?.focus();}
      else if (!event.shiftKey && document.activeElement===last) {event.preventDefault();first?.focus();}
    }
  };
  const edit = async (action:'copy'|'cut'|'paste'|'select') => {
    const input=props.panel.editTarget; if(!input || !input.isConnected)return close();
    try {
      input.focus(); const start=input.selectionStart??0,end=input.selectionEnd??0;
      if(action==='select')input.select();
      else if(action==='copy'||action==='cut') {
        await navigator.clipboard.writeText(input.value.slice(start,end));
        if(action==='cut'){input.setRangeText('',start,end,'end');input.dispatchEvent(new Event('input',{bubbles:true}));}
      } else {const text=await navigator.clipboard.readText();input.setRangeText(text,start,end,'end');input.dispatchEvent(new Event('input',{bubbles:true}));}
      close();
    } catch {setMessage('Clipboard access was denied. Use Ctrl+C, Ctrl+X or Ctrl+V in the field.');}
  };
  onMount(() => {
    if(kind()==='context'||props.reportBounds){
      if (props.panel.anchor === 'dock') {
        trigger = document.querySelector('[data-player-menu]');
        dock = trigger?.closest('[data-transport]') ?? null;
      }
      let lastBounds = '';
      const reportBounds = () => {
        if (!props.reportBounds || !root.isConnected) return;
        const r = root.getBoundingClientRect();
        const scale = window.devicePixelRatio;
        const bounds = {
          left: Math.floor(r.left * scale), top: Math.floor(r.top * scale),
          right: Math.ceil(r.right * scale), bottom: Math.ceil(r.bottom * scale),
          diameter: Math.round(2 * parseFloat(getComputedStyle(root).borderTopLeftRadius) * scale),
        };
        const key = JSON.stringify(bounds);
        if (key !== lastBounds) {
          lastBounds = key;
          props.reportBounds(bounds);
        }
      };
      const refresh=()=>queueMicrotask(()=>{positionContext();queueMicrotask(reportBounds);});
      positionContext();
      queueMicrotask(reportBounds);
      const observer=typeof ResizeObserver==='undefined'?undefined:new ResizeObserver(refresh);
      observer?.observe(root);observer?.observe(root.parentElement!);
      if (dock) observer?.observe(dock);
      window.addEventListener('resize',refresh);window.addEventListener('native-viewport',refresh);window.visualViewport?.addEventListener('resize',refresh);
      onCleanup(()=>{observer?.disconnect();window.removeEventListener('resize',refresh);window.removeEventListener('native-viewport',refresh);window.visualViewport?.removeEventListener('resize',refresh);props.reportBounds?.();});
    }
    (search??root.querySelector<HTMLElement>('[data-command],button,input')??root).focus();
    const inspect = async () => {setNow(performance.now());if(kind()==='roster'){const result=await room.transportDetails();if(!stopped)setDetails(result);}};
    void inspect(); const timer=setInterval(()=>void inspect(),2000);
    onCleanup(()=>{
      stopped=true;clearInterval(timer);
      if(previousFocus?.isConnected){
        previousFocus.focus();
        // The room shell may still be inert during disposal. Restore once its
        // reactive inert attribute has cleared; a replacement panel owns focus.
        if(document.activeElement!==previousFocus)queueMicrotask(()=>{
          if(!commandPanel()&&previousFocus.isConnected&&!previousFocus.closest('[inert]'))previousFocus.focus();
        });
      }
    });
  });
  const remoteStatus = (peer: typeof room.peers[number]) => {
    now();
    if(!peer.file_hash)return 'No local file selected';
    if(room.localFileMeta()?.hash!==peer.file_hash || room.localFileMeta()?.size!==peer.file_size)return 'File differs or not compared';
    const state=room.peerReadiness[peer.peer_id];
    if(!state || performance.now()-state.receivedAt>6500 || state.fileHash!==peer.file_hash)return 'File matched · readiness unknown';
    return state.ready?'File matched · player ready':'File matched · player loading';
  };
  return <div class="command-shade" data-panel={kind()}
    onPointerDown={event=>{if(event.target===event.currentTarget)event.preventDefault();}}
    onClick={event=>{
      if(event.target!==event.currentTarget)return;
      event.preventDefault();
      event.stopPropagation();
      close();
    }}>
    <div ref={root} role={kind()==='context'?'menu':'dialog'} aria-modal={kind()==='context'?undefined:true} aria-label={titles[kind()]} tabIndex={-1}
      class={`command-panel ${kind()==='context'?'command-context':''}`} onKeyDown={keydown}
      style={kind()==='context'?contextPosition():undefined}>
      <div class="command-heading"><h2>{titles[kind()]}</h2><button type="button" aria-label="Close panel" disabled={kind()==='leave'&&exitBusy()} onClick={close}><X size={18}/></button></div>
      <Show when={kind()==='leave'}><LeaveRoomControls onClose={()=>setCommandPanel(null)}/></Show>
      <Show when={message()}><p role="status" class="command-message">{message()}</p></Show>
      <Show when={kind()==='commands'||kind()==='settings'||kind()==='shortcuts'}>
        <label class="command-search">Search commands<input ref={search} type="search" value={query()} onInput={event=>setQuery(event.currentTarget.value)} placeholder="Search by action or shortcut"/></label>
      </Show>
      <Show when={kind()==='roster'}>
        <RoomAdminControls/>
        <p class="command-help">{room.connectionStatus()} · {room.isLocalClockHost()?'Clock host (sync RTT not measured locally)':room.measuredRttMs()===null?'Sync RTT unavailable':`${room.measuredRttMs()}ms sync RTT`} · {room.measuredDriftMs()===null?'Playback drift unavailable':`${room.measuredDriftMs()}ms estimated playback drift`}. These do not measure voice delay.</p>
        <ul class="command-roster"><li><strong>{room.localNickname()} (you)</strong><span>{room.currentFile()?room.localPlayerReady()?'Player ready':'Player loading':'No local file selected'}</span></li>
          <For each={room.peers}>{peer=><li><strong>{peer.nickname}</strong><span>{remoteStatus(peer)}</span><span>{details().find(d=>d.peerId===peer.peer_id)?.path??'Checking transport'} · Data channel {details().find(d=>d.peerId===peer.peer_id)?.channel??'unknown'}</span></li>}</For>
        </ul><p class="command-help">Readiness is self-reported and expires after 6.5 seconds. Matching uses a sampled fingerprint. If the data channel is unavailable, playback and chat can use the broker; voice still requires WebRTC.</p>
      </Show>
      <Show when={kind()==='video-size'}>
        <ul class="command-list"><For each={videoSizes}>{option=><li>
          <button type="button" data-video-size={option.id} aria-pressed={videoSize()===option.id}
            onClick={()=>{setVideoSize(option.id);close();}}>
            <span><strong>{option.label}</strong><small class="block text-[var(--text-sand)]">{option.description}</small></span>
            <Show when={videoSize()===option.id}><Check size={18} class="shrink-0 text-amber-400" aria-hidden="true"/></Show>
          </button>
        </li>}</For></ul>
      </Show>
      <Show when={kind()==='context'&&props.panel.editTarget} fallback={<Show when={kind()!=='roster'&&kind()!=='leave'&&kind()!=='video-size'}>
        <Show when={kind()==='settings'}>
          <label class="command-setting">Video volume <input aria-label="Video volume percent" type="number" min="0" max="100" value={Math.round(videoVolume()*100)} onChange={event=>commands.execute('volume-set',event.currentTarget.valueAsNumber/100)}/></label>
          <label class="command-setting">Seek to seconds <input aria-label="Seek to seconds" type="number" min="0" max={room.duration()||undefined} value={room.currentTime()} onChange={event=>commands.execute('seek-to',{time:event.currentTarget.valueAsNumber})}/></label>
          <label class="command-setting">Subtitle delay (seconds)<input aria-label="Subtitle delay in seconds" type="number" min="-600" max="600" step="0.1" value={room.subtitleDelay()} onChange={event=>commands.execute('subtitle-delay-set',event.currentTarget.valueAsNumber)}/></label>
          <label class="command-setting"><input type="checkbox" checked={room.autoDuckEnabled()} onChange={()=>commands.execute('duck-toggle')}/> Lower video volume during voice</label>
          <label class="command-setting">Ducked volume <input aria-label="Ducked volume" type="range" min="0.1" max="1" step="0.05" value={room.duckedRatio()} onInput={event=>commands.execute('duck-ratio',event.currentTarget.valueAsNumber)}/></label>
          <p class="command-help">Focus a shortcut field and press the new combination. Backspace clears it. Settings stay on this device.</p>
          <button type="button" class="command-action" onClick={()=>{setMessage(commands.reset()??'Default shortcuts restored.');setBindingVersion(v=>v+1);}}>Reset all shortcuts</button>
        </Show>
        <Show when={kind()==='subtitles'}><label class="command-setting">Subtitle delay (seconds)<input aria-label="Subtitle delay in seconds" type="number" min="-600" max="600" step="0.1" value={room.subtitleDelay()} onInput={event=>commands.execute('subtitle-delay-set',event.currentTarget.valueAsNumber)}/></label><p class="command-help">{room.subtitleStatus()}</p></Show>
        <Show when={kind()==='audio'&&room.availableAudioTracks.length===0}><p class="command-help">No audio tracks exposed yet. Wait for metadata or select a local video.</p></Show>
        <ul class="command-list"><For each={filtered()}>{command=><li>
          <button type="button" role={kind()==='context'?'menuitem':undefined} data-command={command.id} disabled={command.enabled?.()===false} onClick={()=>run(command)}>
            <span>{command.id==='video-open'&&kind()==='source'?'Local File (.mkv / .mp4)':command.label}</span><kbd>{commands.keys(command).join(' / ')||'—'}</kbd>
          </button>
          <Show when={kind()==='settings'}><input aria-label={`Shortcut for ${command.label}`} value={(bindingVersion(),commands.keys(command).join(' / '))} readOnly onKeyDown={event=>{
            if(event.key==='Tab')return;
            if(event.key==='Escape'){event.preventDefault();event.stopPropagation();event.currentTarget.blur();return;}
            event.preventDefault();event.stopPropagation();
            if(event.isComposing||['Control','Shift','Alt','Meta'].includes(event.key))return;
            const result=commands.bind(command.id,['Backspace','Delete'].includes(event.key)?[]:[keyboardChord(event)]);
            setMessage(result??`Shortcut saved for ${command.label}.`);if(!result||result.startsWith('Applied for this session'))setBindingVersion(v=>v+1);
          }}/></Show>
        </li>}</For></ul>
        <Show when={filtered().length===0}><p class="command-help">No matching commands.</p></Show>
      </Show>}>
        <For each={['copy','cut','paste','select'] as const}>{action=><button type="button" role="menuitem" class="command-action" disabled={(action==='cut'||action==='paste')&&(props.panel.editTarget?.readOnly||props.panel.editTarget?.disabled)} onClick={()=>void edit(action)}>{action==='select'?'Select all':action.charAt(0).toUpperCase()+action.slice(1)}</button>}</For>
      </Show>
    </div>
  </div>;
}

export function CommandOverlay(props:OverlayProps) {
  return <Portal><Show when={commandPanel()} keyed>{panel=><PanelContents panel={panel} reportBounds={props.reportBounds}/>}</Show>
    <Show when={commandNotice()}><div role="status" class="command-notice"><span>{commandNotice()}</span><button aria-label="Dismiss notification" onClick={()=>setCommandNotice('')}><X size={16}/></button></div></Show>
  </Portal>;
}
