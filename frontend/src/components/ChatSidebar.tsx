import {createSignal,createEffect,For,Show,onMount,onCleanup} from 'solid-js';
import {Portal} from 'solid-js/web';
import {commands,seekCommand,registerCommandUi} from '../core/appCommands.ts';
import {chatEmoji} from '../core/chatProtocol.ts';
import {nativePlatform} from '../core/nativeRuntime.ts';
import {chatMessages,sendChatMessage,reactToChat,findChatMessage,localPeerId,peers,currentTime,currentRoomId,canChat,roomPolicy,chatUnreadCount,markChatRead,type ChatMessage} from '../store/roomStore.ts';
import type {ChatReference} from '../types/protocol.ts';
import {MessageSquare,Send,Clock,X,Smile,Reply,CornerUpLeft,ArrowDown,Plus} from 'lucide-solid';
import {formatTime} from './ControlBar.tsx';

interface ChatSidebarProps {isOpen:boolean;fullScreen?:boolean;inert?:boolean;onClose:()=>void}
export function ChatSidebar(props:ChatSidebarProps){
  let inputRef:HTMLTextAreaElement|undefined,root:HTMLDivElement|undefined,stream:HTMLDivElement|undefined;
  let emojiPicker:HTMLDivElement|undefined,emojiTrigger:HTMLButtonElement|undefined;
  let returnFocus:HTMLElement|null=null,nearBottom=true;
  const [inputText,setInputText]=createSignal('');
  const [replyTo,setReplyTo]=createSignal<ChatReference|null>(null);
  const [emojiOpen,setEmojiOpen]=createSignal(false);
  const [actionsFor,setActionsFor]=createSignal<ChatMessage|null>(null);
  const [reactionsFor,setReactionsFor]=createSignal<ChatMessage|null>(null);
  let reactionsClose:HTMLButtonElement|undefined,reactionsTrigger:HTMLButtonElement|undefined;
  const [pickerPosition,setPickerPosition]=createSignal({left:'0px',top:'0px',width:'300px'});
  const [highlighted,setHighlighted]=createSignal<ChatReference|null>(null);
  const [atLatest,setAtLatest]=createSignal(true);
  let reactionPicker:HTMLDivElement|undefined,reactionScroll:HTMLDivElement|undefined,actionTrigger:HTMLButtonElement|undefined;
  let highlightTimer:ReturnType<typeof setTimeout>|undefined;
  let pickerFrame:number|undefined;
  const dismissActions=()=>setActionsFor(null);
  const closeChoices=()=>{dismissActions();setEmojiOpen(false);setReactionsFor(null);};
  const closeReactions=(restore=false)=>{setReactionsFor(null);if(restore)queueMicrotask(()=>{const target=reactionsTrigger?.isConnected?reactionsTrigger:root;if(target?.isConnected)target.focus({preventScroll:true});});};
  const showReactions=(msg:ChatMessage,trigger:HTMLButtonElement)=>{
    closeChoices();reactionsTrigger=trigger;setReactionsFor(msg);queueMicrotask(()=>reactionsClose?.focus({preventScroll:true}));
  };
  const positionActions=(trigger:HTMLButtonElement)=>{
    const panel=root!.getBoundingClientRect(),anchor=trigger.closest('.chat-message')!.getBoundingClientRect();
    const width=Math.min(340,panel.width-24),height=66;
    const contentTop=root!.querySelector('.chat-heading')!.getBoundingClientRect().bottom+4;
    const contentBottom=root!.querySelector('.chat-composer')!.getBoundingClientRect().top-4;
    const top=anchor.top-height-6>=contentTop?anchor.top-height-6:anchor.bottom+6;
    setPickerPosition({left:`${Math.max(panel.left+12,Math.min(anchor.left,panel.right-width-12))}px`,top:`${Math.max(contentTop,Math.min(top,contentBottom-height))}px`,width:`${width}px`});
  };
  const repositionActions=()=>{
    if(pickerFrame!==undefined)cancelAnimationFrame(pickerFrame);
    pickerFrame=requestAnimationFrame(()=>{pickerFrame=undefined;if(actionsFor()&&actionTrigger?.isConnected)positionActions(actionTrigger);});
  };
  const openActions=(msg:ChatMessage,trigger:HTMLButtonElement)=>{
    if(blocked())return;
    if(actionsFor()===msg){dismissActions();return;}
    positionActions(trigger);actionTrigger=trigger;setEmojiOpen(false);setReactionsFor(null);setActionsFor(msg);
    queueMicrotask(()=>{if(reactionScroll)reactionScroll.scrollLeft=0;});
  };
  const blocked=()=>roomPolicy()!==null&&!canChat();
  const updateReadingPosition=()=>{
    if(!props.isOpen||!stream)return;
    const distance=stream.scrollHeight-stream.scrollTop-stream.clientHeight;
    nearBottom=distance<70;
    const latest=distance<=8;
    const restoreComposer=latest&&!!document.activeElement?.closest('.chat-jump-latest');
    setAtLatest(latest);if(latest)markChatRead();
    if(restoreComposer)queueMicrotask(()=>{const target=nativePlatform()==='android'?root:inputRef;if(props.isOpen&&target?.isConnected)target.focus({preventScroll:true});});
  };
  const scrollBottom=()=>queueMicrotask(()=>{if(props.isOpen&&stream?.isConnected&&nearBottom){stream.scrollTop=stream.scrollHeight;updateReadingPosition();}});
  const jumpLatest=()=>{
    closeChoices();setHighlighted(null);if(!stream)return;
    stream.scrollTo({top:stream.scrollHeight,behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  };
  createEffect(()=>{currentRoomId();setReplyTo(null);closeChoices();setInputText('');});
  createEffect(()=>{
    if(props.isOpen){
      returnFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;
      queueMicrotask(()=>inputRef?.focus());
      nearBottom=true;scrollBottom();
    }else{
      closeChoices();
      const target=returnFocus;
      returnFocus=null;
      if(target)queueMicrotask(()=>{
        if(target.isConnected&&document.activeElement===document.body)target.focus();
      });
    }
  });
  createEffect(()=>{chatMessages.length;if(nearBottom)scrollBottom();});
  createEffect(()=>{if(blocked()||actionsFor()&&!chatMessages.some(m=>m===actionsFor()))dismissActions();});
  createEffect(()=>{const msg=reactionsFor();if(msg&&(!chatMessages.includes(msg)||!msg.reactions?.some(r=>r.emoji)))closeReactions(true);});
  const keydown=(event:KeyboardEvent)=>{
    if(event.isComposing)return;
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(reactionsFor())closeReactions(true);else if(actionsFor()){dismissActions();actionTrigger?.focus();}else if(emojiOpen()){setEmojiOpen(false);inputRef?.focus();}else props.onClose();return;}
  };
  const send=()=>{
    if(blocked())return;const text=inputText().trim();if(!text)return;
    const ref=replyTo();const sent=ref?sendChatMessage(text,ref):sendChatMessage(text);
    if(sent===false)return;setInputText('');setReplyTo(null);setEmojiOpen(false);nearBottom=true;scrollBottom();inputRef?.focus();
  };
  const insert=(value:string)=>{
    const start=inputRef?.selectionStart??inputText().length,end=inputRef?.selectionEnd??start;
    const next=inputText().slice(0,start)+value+inputText().slice(end);if(next.length>4000)return;
    setInputText(next);queueMicrotask(()=>{inputRef?.focus();inputRef?.setSelectionRange(start+value.length,start+value.length);});
  };
  const insertTimestamp=()=>insert(`[${formatTime(currentTime())}] `);
  onMount(()=>{
    const detach=registerCommandUi({'chat-send':send,'chat-timestamp':insertTimestamp});
    const outside=(e:Event)=>{const target=e.target;if(target instanceof Node&&!reactionPicker?.contains(target)&&!(target instanceof Element&&target.closest('[data-reaction-trigger]')))dismissActions();};
    const hidden=()=>{if(document.hidden)closeChoices();};
    document.addEventListener('pointerdown',outside,true);document.addEventListener('focusin',outside);document.addEventListener('visibilitychange',hidden);window.addEventListener('blur',closeChoices);window.addEventListener('resize',repositionActions);window.addEventListener('native-viewport',repositionActions);window.visualViewport?.addEventListener('resize',repositionActions);
    onCleanup(()=>{detach();document.removeEventListener('pointerdown',outside,true);document.removeEventListener('focusin',outside);document.removeEventListener('visibilitychange',hidden);window.removeEventListener('blur',closeChoices);window.removeEventListener('resize',repositionActions);window.removeEventListener('native-viewport',repositionActions);window.visualViewport?.removeEventListener('resize',repositionActions);if(highlightTimer)clearTimeout(highlightTimer);if(pickerFrame!==undefined)cancelAnimationFrame(pickerFrame);});
  });
  const startReply=(msg:ChatMessage)=>{if(blocked())return;setReplyTo({id:msg.id,senderId:msg.senderId});closeChoices();inputRef?.focus();};
  const react=(msg:ChatMessage,emoji:string)=>{reactToChat({id:msg.id,senderId:msg.senderId},emoji);setActionsFor(null);};
  const quote=(ref:ChatReference)=>findChatMessage(ref);
  const jumpTo=(ref:ChatReference)=>{
    closeChoices();const element=[...root!.querySelectorAll<HTMLElement>('[data-chat-id]')].find(e=>e.dataset.chatId===ref.id&&e.dataset.chatSender===ref.senderId);if(!element)return;
    if(highlightTimer)clearTimeout(highlightTimer);setHighlighted(ref);nearBottom=false;
    setAtLatest(false);element.focus({preventScroll:true});element.scrollIntoView?.({block:'center',behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
    highlightTimer=setTimeout(()=>setHighlighted(null),1600);
  };
  const scrollReactions=(e:WheelEvent)=>{
    const rail=e.currentTarget as HTMLDivElement;if(e.ctrlKey||rail.scrollWidth<=rail.clientWidth)return;
    e.preventDefault();rail.scrollLeft+=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;
  };
  const groups=(msg:ChatMessage)=>[...new Set((msg.reactions??[]).flatMap(r=>r.emoji?[r.emoji]:[]))].map(emoji=>({emoji,count:msg.reactions!.filter(r=>r.emoji===emoji).length,mine:msg.reactions!.some(r=>r.emoji===emoji&&r.senderId===localPeerId())}));
  const reactors=(msg:ChatMessage)=>msg.reactions?.filter(r=>r.emoji)??[];
  const reactorName=(r:NonNullable<ChatMessage['reactions']>[number])=>r.senderId===localPeerId()?'You':peers.find(p=>p.peer_id===r.senderId&&p.session_id===r.sessionId)?.nickname??r.senderName??'Former participant';
  const reactionNames=(msg:ChatMessage,emoji?:string)=>reactors(msg).filter(r=>!emoji||r.emoji===emoji).map(r=>`${reactorName(r)} ${r.emoji}`).join('\n');
  const content=(text:string)=>{
    const parts=text.split(/(\[\d{1,2}:\d{2}\])/g);
    return <For each={parts}>{part=>{const match=/^\[(\d{1,2}):(\d{2})\]$/.exec(part);return match?<button type="button" class="chat-timestamp" onClick={()=>seekCommand(+match[1]*60 + +match[2])} title={`Jump to ${part}`}><Clock size={12}/>{part}</button>:<span>{part}</span>;}}</For>;
  };
  return <Show when={props.isOpen}><Portal><div ref={root} tabindex="-1" inert={props.inert} onKeyDown={keydown} onClick={e=>{
    const target=e.target;
    if(emojiOpen()&&target instanceof Node&&!emojiPicker?.contains(target)&&!emojiTrigger?.contains(target))setEmojiOpen(false);
  }} role="dialog" aria-modal={props.fullScreen || undefined} aria-label="Room chat" class="chat-sidebar messenger-chat" classList={{'is-fullscreen':props.fullScreen}}>
    <header class="chat-heading" classList={{'is-compact':nativePlatform()==='android'}}>
      <div><MessageSquare size={18} aria-hidden="true"/><div>
        <h2>Room chat</h2>
        <Show when={nativePlatform()!=='android'}>
          <p class="chat-key-hint"><span>Enter to send · Shift+Enter for a new line</span><span>Esc to close · Ctrl+Shift+M to toggle</span></p>
        </Show>
      </div></div>
      <button type="button" onClick={props.onClose} title="Close Chat" aria-label="Close chat (Esc)" class="chat-icon"><X size={18}/></button>
    </header>
    <div ref={stream} class="chat-stream" onScroll={()=>{dismissActions();updateReadingPosition();}}>
      <Show when={chatMessages.length} fallback={<div class="chat-empty"><MessageSquare size={28}/><p>No messages yet</p><span>Say hello, or share a playback timestamp.</span></div>}>
        <For each={chatMessages}>{msg=><article data-chat-id={msg.id} data-chat-sender={msg.senderId} tabindex="-1" class={`chat-message ${msg.senderId===localPeerId()?'is-own':'is-other'}`} classList={{'is-highlighted':highlighted()?.id===msg.id&&highlighted()?.senderId===msg.senderId}}>
          <div class="chat-bubble" onDblClick={e=>{if(!(e.target as Element).closest('button'))startReply(msg);}}>
            <Show when={msg.senderId!==localPeerId()}><div class="chat-sender">{msg.senderName}</div></Show>
            <Show when={msg.replyTo}>{ref=><button type="button" class="chat-quote" onClick={()=>jumpTo(ref())} aria-label="Show replied message"><CornerUpLeft size={13}/><span><strong>{quote(ref())?.senderName??'Earlier message'}</strong><span>{quote(ref())?.text??'Message no longer available'}</span></span></button>}</Show>
            <p class="chat-text">{content(msg.text)}</p>
            <time class="chat-time" dateTime={new Date(msg.createdAtWallClock).toISOString()}>{new Date(msg.createdAtWallClock).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</time>
          </div>
          <div class="chat-message-options"><button type="button" data-reaction-trigger class="chat-icon" disabled={blocked()} aria-label={`Reply or react to ${msg.senderName}'s message`} aria-expanded={actionsFor()===msg} onClick={e=>openActions(msg,e.currentTarget)}><Smile size={16}/></button></div>
          <Show when={groups(msg)[0]}>{group=><div class="chat-reactions">
            <button type="button" disabled={blocked()} title={reactionNames(msg,group().emoji)} classList={{'is-mine':group().mine}} aria-pressed={group().mine} aria-label={`${group().emoji} reaction, ${group().count}${group().mine?', including you':''}`} onClick={()=>react(msg,group().emoji)}><span class="chat-reaction-badge"><span>{group().emoji}</span><span>{group().count}</span></span></button>
            <Show when={groups(msg).length>1}><button type="button" class="chat-reactions-more" title={reactionNames(msg)} aria-label={`View all ${reactors(msg).length} reactions`} aria-expanded={reactionsFor()===msg} onClick={e=>showReactions(msg,e.currentTarget)}><span class="chat-reaction-badge"><Plus size={12}/><span>{reactors(msg).length-group().count}</span></span></button></Show>
          </div>}</Show>
        </article>}</For>
      </Show>
    </div>
    <Show when={!atLatest()}><div class="chat-jump-row"><button type="button" class="chat-jump-latest" aria-label={chatUnreadCount()?`Go to latest, ${chatUnreadCount()} new messages`:'Go to latest messages'} onClick={jumpLatest}><ArrowDown size={18}/><Show when={chatUnreadCount()>0}><span aria-live="polite">{chatUnreadCount()===1?'1 new message':`${chatUnreadCount()} new messages`}</span></Show><span class="sr-only">Go to latest messages</span></button></div></Show>
    <Show when={actionsFor()}>{msg=><div ref={reactionPicker} class="chat-message-actions" style={pickerPosition()} role="group" aria-label={`Reactions and reply to ${msg().senderName}`}>
      <div ref={reactionScroll} class="chat-reaction-scroll" aria-label="Reaction emojis" onWheel={scrollReactions}><For each={chatEmoji}>{([emoji,label])=><button type="button" disabled={blocked()} aria-label={`React ${label}`} onClick={()=>react(msg(),emoji)}>{emoji}</button>}</For></div>
      <button type="button" class="chat-reaction-reply" disabled={blocked()} aria-label="Reply to message" onClick={()=>startReply(msg())}><Reply size={18}/></button>
    </div>}</Show>
    <Show when={reactionsFor()}>{msg=><section class="chat-reaction-details" aria-label="Message reactions">
      <header><h3>Reactions <span>{reactors(msg()).length}</span></h3><button ref={reactionsClose} type="button" class="chat-icon" aria-label="Close reactions" onClick={()=>closeReactions(true)}><X size={18}/></button></header>
      <ul><For each={reactors(msg())}>{r=><li><span class="chat-reactor-emoji" role="img" aria-label={`${chatEmoji.find(([emoji])=>emoji===r.emoji)?.[1]??r.emoji} reaction`}>{r.emoji}</span><span class="chat-reactor-name" dir="auto">{reactorName(r)}</span><Show when={r.senderId===localPeerId()}><button type="button" disabled={blocked()} onClick={()=>react(msg(),r.emoji!)}>Remove</button></Show></li>}</For></ul>
    </section>}</Show>
    <form class="chat-composer" onSubmit={e=>{e.preventDefault();commands.execute('chat-send');}}>
      <Show when={blocked()}><p class="chat-disabled" role="status">Chat is disabled by the room admin.</p></Show>
      <Show when={replyTo()}>{ref=><div class="chat-reply-draft"><CornerUpLeft size={16}/><div><strong>Replying to {quote(ref())?.senderName??'earlier message'}</strong><span>{quote(ref())?.text??'Message no longer available'}</span></div><button type="button" class="chat-icon" aria-label="Cancel reply" onClick={()=>{setReplyTo(null);inputRef?.focus();}}><X size={16}/></button></div>}</Show>
      <Show when={emojiOpen()}><div ref={emojiPicker} class="chat-emoji-picker" role="group" aria-label="Choose emoji"><For each={chatEmoji}>{([emoji,label])=><button type="button" disabled={blocked()} aria-label={`Insert ${label}`} onClick={()=>insert(emoji)}>{emoji}</button>}</For></div></Show>
      <div class="chat-compose-row"><button ref={emojiTrigger} type="button" class="chat-icon" disabled={blocked()} aria-label="Emoji" aria-expanded={emojiOpen()} onClick={()=>{setEmojiOpen(v=>!v);setActionsFor(null);setReactionsFor(null);}}><Smile size={19}/></button>
        <textarea ref={inputRef} data-chat-input aria-label="Chat message" rows="1" maxLength={4000} disabled={blocked()} value={inputText()} onInput={e=>setInputText(e.currentTarget.value)} placeholder="Message…"/>
        <button type="button" class="chat-icon chat-clock" disabled={blocked()} onClick={()=>commands.execute('chat-timestamp')} title={`Insert current timestamp [${formatTime(currentTime())}]`}><Clock size={17}/></button>
        <button type="submit" class="chat-send" disabled={!inputText().trim()||blocked()} title="Send message"><Send size={18}/></button>
      </div>
    </form>
  </div></Portal></Show>;
}
