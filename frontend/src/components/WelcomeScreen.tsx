import {createEffect,createSignal,onCleanup,onMount,For,Show} from 'solid-js';
import {ArrowLeft,ArrowRight,Plus,Shuffle,Mic,Users,LockKeyhole} from 'lucide-solid';
import {joinRoom,connectionStatus,initialConnectionDeadline,localNickname,setLocalNickname,currentRoomId,connectionError,setConnectionError,leaveRoom} from '../store/roomStore.ts';
import {parseRoomInvitation} from '../core/roomInvitation.ts';
import logo from '../assets/syncvoice-logo.png';
import {WelcomeArtwork} from './WelcomeArtwork.tsx';

export function WelcomeScreen(){
 const [entry,setEntry]=createSignal(false),[intent,setIntent]=createSignal<'create'|'join'>('join');
 const [roomCode,setRoomCode]=createSignal(currentRoomId()||'');
 const [nickname,setNickname]=createSignal(localStorage.getItem('syncvoice_nickname')||localNickname()||'');
 const [privateRoom,setPrivateRoom]=createSignal(false),[approval,setApproval]=createSignal(false);
 const [inviteText,setInviteText]=createSignal(''),[requestAccess,setRequestAccess]=createSignal(false);
 const [devices,setDevices]=createSignal<Array<{deviceId:string;label:string}>>([]),[device,setDevice]=createSignal('');
 const [error,setError]=createSignal<string|null>(null);
 let codeInput:HTMLInputElement|undefined;
 const busy=()=>['CONNECTING','PENDING'].includes(connectionStatus());
 const [secondsLeft,setSecondsLeft]=createSignal(0);
 const connectionDeadline=()=>connectionStatus()==='CONNECTING'?initialConnectionDeadline():null;
 createEffect(()=>{
  const deadline=connectionDeadline();
  if(deadline===null)return;
  const tick=()=>setSecondsLeft(Math.max(0,Math.ceil((deadline-Date.now())/1000)));
  tick();
  const interval=setInterval(tick,1000);
  onCleanup(()=>clearInterval(interval));
 });
 const remainingTime=()=>`${Math.floor(secondsLeft()/60)}:${String(secondsLeft()%60).padStart(2,'0')}`;
 const randomize=()=>setRoomCode(`SCENE-${crypto.getRandomValues(new Uint32Array(1))[0].toString(36).slice(0,5).toUpperCase()}`);
 const clearFeedback=()=>{setError(null);setConnectionError(null);};
 const selectIntent=(mode:'create'|'join')=>{setIntent(mode);clearFeedback();};
 const choose=(mode:'create'|'join')=>{selectIntent(mode);setEntry(true);if(mode==='create'&&!roomCode())randomize();queueMicrotask(()=>codeInput?.focus());};
 onMount(async()=>{try{const list=await navigator.mediaDevices?.enumerateDevices();setDevices((list??[]).filter(d=>d.kind==='audioinput').map((d,i)=>({deviceId:d.deviceId,label:d.label||`Microphone ${i+1}`})));}catch{ /* Device selection is optional. */ }});
 const submit=async(event:Event)=>{
  event.preventDefault();let code=roomCode().trim().toUpperCase(),invite:string|undefined;
  if(intent()==='join'&&inviteText().trim()){
   try{
    const parsed=parseRoomInvitation(inviteText());
    if(code&&code!==parsed.room.toUpperCase()){
     setError('Room code does not match this invitation. Check the code, or clear Room Code to use only the invitation.');
     codeInput?.focus();return;
    }
    code=code||parsed.room;invite=parsed.invite;
   }catch{setError('Paste the complete SyncVoice invitation link, including the part after #invite=.');return;}
  }
  if(!code){setError('Enter a room code or paste an invitation.');codeInput?.focus();return;}
  if(!nickname().trim()){setError('Enter your nickname.');document.querySelector<HTMLInputElement>('#join-nickname')?.focus();return;}
  setError(null);localStorage.setItem('syncvoice_nickname',nickname().trim());setLocalNickname(nickname().trim());
  try{await joinRoom(code,nickname().trim(),device()||undefined,{intent:intent(),private:privateRoom(),approval_required:approval(),request_access:requestAccess(),invite});}catch{setError('Could not connect. Check your connection and try again.');}
 };
 return <main class="welcome" data-welcome>
  <header class="welcome-brand"><img src={logo} width="38" height="38" alt=""/><span>SyncVoice</span></header>
  <div class="welcome-layout">
   <WelcomeArtwork/>
   <section class="welcome-task" aria-labelledby="welcome-title">
    <Show when={!entry()} fallback={<>
     <button class="welcome-back" type="button" disabled={busy()} onClick={()=>{setEntry(false);clearFeedback();queueMicrotask(()=>document.querySelector<HTMLButtonElement>(`[data-room-entry="${intent()}"]`)?.focus());}}><ArrowLeft size={18}/>Back</button>
     <h1 id="welcome-title" class="entry-title">{intent()==='create'?'Make room for everyone.':'Your seat is waiting.'}</h1>
     <p class="welcome-description">{intent()==='create'?'Choose a code, then invite your friends.':'Enter a room code or use your invitation.'}</p>
    </>}>
     <h1 id="welcome-title">Same scene.<br/>Same moment.</h1>
     <p class="welcome-description">Watch your own video together, with room chat and voice close at hand.</p>
     <div class="welcome-actions">
      <button type="button" class="welcome-primary" data-room-entry="create" onClick={()=>choose('create')}><Plus size={20}/><span>Create room</span><ArrowRight size={20}/></button>
      <button type="button" class="welcome-secondary" data-room-entry="join" onClick={()=>choose('join')}><Users size={20}/><span>Join room</span><ArrowRight size={20}/></button>
     </div>
     <p class="welcome-footnote">No account needed. Everyone chooses their own copy of the video.</p>
    </Show>
    <Show when={entry()}><form onSubmit={submit} class="entry-form">
     <fieldset class="entry-intent" disabled={busy()}><legend class="sr-only">Room action</legend>
      <label><input type="radio" name="room-intent" value="create" checked={intent()==='create'} onChange={()=>selectIntent('create')}/>Create room</label>
      <label><input type="radio" name="room-intent" value="join" checked={intent()==='join'} onChange={()=>selectIntent('join')}/>Join room</label>
     </fieldset>
     <div class="field-heading"><label for="join-room-code">Room Code</label><Show when={intent()==='create'}><button type="button" disabled={busy()} class="field-random" onClick={randomize}><Shuffle size={15}/>Randomize</button></Show></div>
     <input ref={codeInput} id="join-room-code" type="text" value={roomCode()} onInput={e=>setRoomCode(e.currentTarget.value.toUpperCase())} maxlength="64" autocomplete="off" spellcheck={false} placeholder="e.g. SCENE-742" disabled={busy()}/>
     <label for="join-nickname">Your Nickname</label><input id="join-nickname" type="text" value={nickname()} onInput={e=>setNickname(e.currentTarget.value)} maxlength="64" autocomplete="nickname" placeholder="What should we call you?" disabled={busy()}/>
     <Show when={intent()==='create'}><div class="entry-privacy">
      <label><input type="checkbox" checked={privateRoom()} disabled={busy()} onChange={e=>setPrivateRoom(e.currentTarget.checked)}/><LockKeyhole size={16}/>Private room</label>
      <Show when={privateRoom()}><label><input type="checkbox" checked={approval()} disabled={busy()} onChange={e=>setApproval(e.currentTarget.checked)}/>Require admin approval even with an invitation</label><p>{approval()?'All guests wait for approval.':'Your invitation grants entry. Other guests can request approval.'}</p></Show>
     </div></Show>
     <Show when={intent()==='join'}><details class="entry-details"><summary>Private invitation or approval</summary><label for="room-invitation">Invitation link (optional)</label><input id="room-invitation" type="text" autocomplete="off" spellcheck={false} value={inviteText()} disabled={busy()} onInput={e=>setInviteText(e.currentTarget.value)} placeholder="syncvoice://join/…"/><p>Paste the complete link here. It opens inside SyncVoice, not your browser.</p><label><input type="checkbox" checked={requestAccess()} disabled={busy()} onChange={e=>setRequestAccess(e.currentTarget.checked)}/>Request admin approval if needed</label></details></Show>
     <Show when={devices().length>0}><details class="entry-details"><summary><Mic size={15}/>Microphone settings</summary><label for="join-microphone">Microphone</label><select id="join-microphone" value={device()} disabled={busy()} onChange={e=>setDevice(e.currentTarget.value)}><option value="">System default</option><For each={devices()}>{d=><option value={d.deviceId}>{d.label}</option>}</For></select><p>Your microphone stays off until you use Talk.</p></details></Show>
     <Show when={error()||connectionError()&&!busy()}><p role="alert" class="entry-error">{error()||connectionError()}</p></Show>
     <Show when={connectionStatus()==='CONNECTING'}><p role="status" class="entry-waiting">{connectionError()||'Contacting the server. The first connection after inactivity can take about a minute.'}</p></Show>
     <Show when={connectionStatus()==='PENDING'}><p role="status" class="entry-waiting">Waiting for admin approval. You’ll enter when your request is accepted.</p></Show>
     <button type="submit" class="welcome-primary" disabled={busy()}><span>{busy()?connectionStatus()==='PENDING'?'Waiting for admin…':'Connecting…':intent()==='create'?'Create room':'Join room'}</span><Show when={!busy()}><ArrowRight size={20}/></Show></button>
     <Show when={busy()}>
      <div class="entry-connection-actions" ref={(element)=>queueMicrotask(()=>{
       if(element.isConnected)element.scrollIntoView?.({block:'nearest'});
      })}>
       <button class="welcome-back" type="button" onClick={leaveRoom}>Cancel connection</button>
       <Show when={connectionDeadline()!==null}>
        <p class="entry-hint">Time left <span role="timer" aria-label="Connection time remaining">{remainingTime()}</span></p>
       </Show>
      </div>
     </Show>
    </form></Show>
   </section>
  </div>
 </main>;
}
