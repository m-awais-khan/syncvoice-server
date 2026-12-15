import { createSignal, createEffect, on, onMount, onCleanup, Show, lazy, Suspense } from "solid-js";
import { connectionStatus, currentFile, mediaSource, playbackState, suspendNativePlayback, resumeNativePlayback, muteMic, roomNotice, setRoomNotice, leaveRoom } from "./store/roomStore.ts";
import { commands, commandPanel, dismissCommandPanel, setCommandPanel, registerCommandUi, setCommandNotice } from './core/appCommands.ts';
import { ControlVisibility } from './core/controlVisibility.ts';
import { bindViewport } from './core/viewport.ts';
const CommandOverlay=lazy(()=>import('./components/CommandOverlay.tsx').then(m=>({default:m.CommandOverlay})));
import { bindPlaybackLifecycle, bindNativeCloseRequest, bindNativeStageClick, isNative, nativePlatform, usesNativePlayback, setNativeControlsLayout, type ControlsLayout, type NativePanelBounds } from "./core/nativeRuntime.ts";
import {requestRoomExit} from './core/roomExit.ts';
import { JoinRoomModal } from "./components/JoinRoomModal.tsx";
import { VideoStage } from "./components/VideoStage.tsx";
import { ControlBar } from "./components/ControlBar.tsx";
import { ChatSidebar } from "./components/ChatSidebar.tsx";

export function App() {
  const [controlsVisible, setControlsVisible] = createSignal(true);
  const [isChatOpen, setIsChatOpen] = createSignal(false);
  const modalOpen = () => !!commandPanel() && commandPanel()?.kind !== 'context';
  const [panelBounds, setPanelBounds] = createSignal<NativePanelBounds>();
  let shell!:HTMLDivElement;
  const androidPlayback = nativePlatform() === 'android';
  const fullScreenChat = () => androidPlayback && isChatOpen() && !currentFile() && !mediaSource.gdrive_file_id;
  const focusGuard = androidPlayback
    ? 'button:focus-visible,input[type="range"]:focus-visible,input:not([type="range"]),textarea,select,details[open],[role="dialog"],[role="menu"]'
    : 'button,input,textarea,select,details[open],[role="dialog"],[role="menu"]';
  const visibility = new ControlVisibility(
    () => playbackState() === 'PLAYING',
    () => !!commandPanel() || isChatOpen() || !!document.activeElement?.closest(focusGuard),
    setControlsVisible,
    usesNativePlayback() && !androidPlayback,
  );
  let detachLifecycle: (() => void) | undefined;
  let overlayQueue=Promise.resolve();
  let requestedLayout: { mode: ControlsLayout; bounds?: NativePanelBounds } | undefined;
  createEffect(()=>{
    const mode: ControlsLayout = commandPanel() ? 'overlay' : isChatOpen() ? 'chat' : 'dock';
    const bounds = mode === 'overlay' ? panelBounds() : undefined;
    if (requestedLayout?.mode === mode && requestedLayout.bounds === bounds) return;
    const request = {mode, bounds};
    requestedLayout = request;
    overlayQueue = overlayQueue.then(() => {
      if (requestedLayout === request) return setNativeControlsLayout(mode, bounds);
    }).catch(() => { setCommandNotice('The controls could not change layout. Close and reopen the panel.'); });
  });

  const resetControlsTimer = visibility.reveal;

  const handleStageClick = (toggle = false) => {
    if (commandPanel()) return;
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused.closest('[data-transport]')) focused.blur();
    if (toggle && !isChatOpen() && controlsVisible()) visibility.hide();
    else resetControlsTimer();
  };
  const isMobileStageBackground = (target: EventTarget | null) =>
    androidPlayback && !!currentFile() && target instanceof Element && target.matches('.theater-stage');
  const isMobileStageTarget = (target: EventTarget | null) =>
    androidPlayback && target instanceof Element &&
    (!!target.closest('.video-viewport[data-media-loaded]') || isMobileStageBackground(target));
  const pointerMove = (event: PointerEvent) => {
    if (!isMobileStageTarget(event.target)) resetControlsTimer();
  };

  onMount(() => {
    let disposed=false,detachClose:(()=>void)|undefined,detachStageClick:(()=>void)|undefined;
    void bindNativeCloseRequest(()=>{if(requestRoomExit('close'))setCommandPanel({kind:'leave'});}).then(off=>{if(disposed)off();else detachClose=off;}).catch(()=>setCommandNotice('The window close guard could not start. Use Leave room before closing.'));
    void bindNativeStageClick(() => {
      if (commandPanel()) dismissCommandPanel();
      else {
        const focused = document.activeElement;
        if (focused instanceof HTMLElement && focused.closest('.chat-sidebar')) focused.blur();
        handleStageClick();
      }
    }).then(off=>{if(disposed)off();else detachStageClick=off;}).catch(error=>console.warn('Could not listen for native stage clicks',error));
    onCleanup(()=>{disposed=true;detachClose?.();detachStageClick?.();});
    const detachViewport=bindViewport(shell);
    const hold=(e:PointerEvent)=>visibility.hold(e.pointerId,!isMobileStageTarget(e.target));
    const release=(e:PointerEvent)=>visibility.release(e.pointerId);
    const focus=()=>queueMicrotask(()=>{
      if (!androidPlayback || document.activeElement?.closest(focusGuard)) resetControlsTimer();
      else visibility.refresh();
    });
    window.addEventListener('pointerdown',hold);window.addEventListener('pointerup',release);window.addEventListener('pointercancel',release);
    window.addEventListener('focusin',focus);window.addEventListener('focusout',focus);
    window.addEventListener('blur',visibility.cancel);
    onCleanup(()=>{detachViewport();window.removeEventListener('pointerdown',hold);window.removeEventListener('pointerup',release);window.removeEventListener('pointercancel',release);window.removeEventListener('focusin',focus);window.removeEventListener('focusout',focus);window.removeEventListener('blur',visibility.cancel);});
    const detachCommands = commands.attach(window, () => connectionStatus()==='CONNECTED', () => !!commandPanel() || !!document.querySelector('[role="dialog"]:not(.chat-sidebar),[role="menu"]'), muteMic);
    const detachUi = registerCommandUi({
      'chat-focus': () => {
        setIsChatOpen(true);
        queueMicrotask(()=>{
          const pane=document.querySelector<HTMLElement>('.chat-sidebar');
          (pane?.querySelector<HTMLElement>('[data-chat-input]:not(:disabled)')??pane)?.focus();
        });
      },
      'chat-toggle': () => { setIsChatOpen(value=>!value); },
      'chat-close': () => { setIsChatOpen(false); },
    });
    const escape = (event:KeyboardEvent) => {
      if(event.key!=='Escape'||event.defaultPrevented||event.isComposing)return;
      if(commandPanel()){event.preventDefault();if(commandPanel()?.kind!=='leave')setCommandPanel(null);}
      else if(isChatOpen()){event.preventDefault();setIsChatOpen(false);}
      else commands.execute('exit-fullscreen');
    };
    const androidBack = (event: Event) => {
      if (commandPanel()) {
        event.preventDefault();
        dismissCommandPanel();
      } else if (isChatOpen()) {
        event.preventDefault();
        setIsChatOpen(false);
      } else if (connectionStatus() === 'CONNECTED' || connectionStatus() === 'RECONNECTING') {
        event.preventDefault();
        commands.execute('room-leave');
      } else if (connectionStatus() === 'CONNECTING' || connectionStatus() === 'PENDING') {
        event.preventDefault();
        leaveRoom();
      }
    };
    if (androidPlayback) {
      window.addEventListener('syncvoice-android-back', androidBack);
      onCleanup(() => window.removeEventListener('syncvoice-android-back', androidBack));
    }
    const openContext = (target:EventTarget|null,x:number,y:number) => {
      if(target instanceof Element&&target.closest('.chat-sidebar,[data-transport]'))return;
      const input=target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement && ['text','search','url','email','tel'].includes(target.type) ? target : undefined;
      if(commandPanel()?.kind==='leave')return;
      if(input || connectionStatus()==='CONNECTED') {muteMic();setCommandPanel({kind:'context',x,y,editTarget:input});}
    };
    const context = (event:MouseEvent) => {event.preventDefault();openContext(event.target,event.clientX,event.clientY);};
    const contextKey = (event:KeyboardEvent) => {
      if(event.key!=='ContextMenu' && !(event.shiftKey&&event.key==='F10'))return;
      event.preventDefault();
      const target=event.target instanceof HTMLElement?event.target:document.body;
      const rect=target.getBoundingClientRect();openContext(target,rect.left+8,rect.bottom);
    };
    const protectChrome = (event:KeyboardEvent) => {
      if (event.key==='F5'||event.key==='F12'||event.ctrlKey&&(event.key.toLowerCase()==='r'||event.shiftKey&&['i','j'].includes(event.key.toLowerCase()))||event.altKey&&['ArrowLeft','ArrowRight'].includes(event.key)) event.preventDefault();
    };
    window.addEventListener('keydown',protectChrome,true);
    window.addEventListener('keydown',escape);window.addEventListener('keydown',contextKey);
    window.addEventListener('contextmenu',context);
    onCleanup(()=>{detachCommands();detachUi();setCommandPanel(null);window.removeEventListener('keydown',protectChrome,true);window.removeEventListener('keydown',escape);window.removeEventListener('keydown',contextKey);window.removeEventListener('contextmenu',context);});
    if (isNative()) detachLifecycle = bindPlaybackLifecycle(suspendNativePlayback, resumeNativePlayback, muteMic);
    window.addEventListener("pointermove", pointerMove);
    window.addEventListener("keydown", resetControlsTimer);
    resetControlsTimer();
  });
  createEffect(on([commandPanel, isChatOpen], resetControlsTimer));
  // A mobile double tap changes playback state without revealing the dock.
  createEffect(on(playbackState, androidPlayback ? visibility.refresh : resetControlsTimer));
  if (androidPlayback) createEffect(on(currentFile, resetControlsTimer));
  createEffect(() => {
    if (!isChatOpen() && !commandPanel()) return;
    const dock = shell.querySelector<HTMLElement>('[data-transport]');
    if (!dock) return;
    // Chat and command panels sit outside the shell and share the dock height.
    // The dock can wrap or grow at narrow widths.
    const style = document.documentElement.style;
    const update = () => style.setProperty('--transport-height', `${dock.getBoundingClientRect().height}px`);
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update);
    update();
    observer?.observe(dock, { box: 'border-box' });
    onCleanup(() => {
      observer?.disconnect();
      style.removeProperty('--transport-height');
    });
  });
  createEffect(()=>{if(connectionStatus()==='DISCONNECTED'||connectionStatus()==='ERROR'){setCommandPanel(null);setIsChatOpen(false);}});

  onCleanup(() => {
    detachLifecycle?.();
    window.removeEventListener("pointermove", pointerMove);
    window.removeEventListener("keydown", resetControlsTimer);
    visibility.destroy();
  });

  return (
    <><Show when={roomNotice()&&!fullScreenChat()&&(!commandPanel()||commandPanel()?.kind==='context')}><div role="status" aria-live="polite" aria-atomic="true" class="room-notice"><span class="room-notice-message">{roomNotice()}</span><button type="button" aria-label="Dismiss room notice" onClick={()=>setRoomNotice(null)}>Dismiss</button></div></Show>
    <div ref={shell} data-native-playback={usesNativePlayback()} data-native-platform={nativePlatform() ?? undefined} data-native-overlay={usesNativePlayback() && commandPanel() ? '' : undefined} data-chat-layout={isChatOpen() && !commandPanel() ? '' : undefined} inert={modalOpen()||fullScreenChat()} class="app-shell">
      {/* Lobby / Join Room Modal */}
      <Show when={connectionStatus() !== "CONNECTED" && connectionStatus() !== "RECONNECTING"}>
        <JoinRoomModal />
      </Show>

      {/* Main Theater View */}
      <Show when={connectionStatus() === "CONNECTED" || connectionStatus() === "RECONNECTING"}>
        {/* Theater Stage View */}
        <div class="theater-stage" onClick={event => {
          if (isMobileStageBackground(event.target)) handleStageClick(true);
        }}>
          {/* Main Video Viewport */}
          <VideoStage onStageClick={handleStageClick} onStageTap={androidPlayback ? () => handleStageClick(true) : undefined} />

          {/* Auto-Hiding Bottom Control Bar */}
          <ControlBar
            visible={controlsVisible()}
            isChatOpen={isChatOpen()}
          />

          {/* Collapsible P2P Chat Sidebar */}
          <ChatSidebar
            isOpen={isChatOpen()}
            fullScreen={fullScreenChat()}
            inert={modalOpen()}
            onClose={() => commands.execute('chat-close')}
          />
        </div>
      </Show>
    </div><Show when={!!commandPanel()}><Suspense><CommandOverlay reportBounds={nativePlatform()==='windows'&&usesNativePlayback() ? setPanelBounds : undefined}/></Suspense></Show></>
  );
}

export default App;
