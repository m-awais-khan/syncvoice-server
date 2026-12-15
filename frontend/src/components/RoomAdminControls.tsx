import {For,Show,createSignal,createEffect,onCleanup} from 'solid-js';
import {Copy,Check,UserMinus,ShieldCheck} from 'lucide-solid';
import * as room from '../store/roomStore.ts';

/** Room access and moderation inside the participant dialog. */
export function RoomAdminControls(){
 const [transfer,setTransfer]=createSignal<{peerId:string;sessionId:string}|null>(null);
 createEffect(()=>{
   const target=transfer();
   if(target&&(!room.isRoomAdmin()||!room.peers.some(peer=>peer.peer_id===target.peerId&&peer.session_id===target.sessionId)))setTransfer(null);
 });
 const [copyState,setCopyState]=createSignal<'idle'|'copying'|'copied'|'error'>('idle');
 let copyTimer:ReturnType<typeof setTimeout>|undefined;
 let copyAttempt=0,disposed=false;
 const resetCopy=()=>{copyAttempt++;clearTimeout(copyTimer);copyTimer=undefined;setCopyState('idle');};
 createEffect(()=>{room.invitationLink();room.isRoomAdmin();resetCopy();});
 onCleanup(()=>{disposed=true;resetCopy();});
 const copyInvitation=async()=>{
   const link=room.invitationLink();if(!link||!room.isRoomAdmin())return;
   resetCopy();const attempt=copyAttempt;setCopyState('copying');
   const current=()=>!disposed&&attempt===copyAttempt&&room.invitationLink()===link&&room.isRoomAdmin();
   try{
     await navigator.clipboard.writeText(link);if(!current())return;
     setCopyState('copied');copyTimer=setTimeout(resetCopy,2000);
   }catch{if(current())setCopyState('error');}
 };
 return <section aria-label="Room access" class="space-y-3 text-sm">
   <p>{room.roomPolicy()?.private?'Private room':'Public room'} · {room.isRoomAdmin()?'You are the admin':room.roomPolicy()?.admin_peer_id?'Admin is connected':'Admin is away; requests wait for an admin'}</p>
   <Show when={room.isRoomAdmin()}>
     <Show when={room.invitationLink()}><label class="block">Invitation link<input aria-label="Room invitation link" readOnly value={room.invitationLink()!} class="w-full mt-1 p-2 bg-[#18191E] border border-[#2B2D35] rounded-lg" onFocus={e=>e.currentTarget.select()}/></label>
       <div class="invitation-actions"><button class="command-action invitation-copy" type="button" data-copy-state={copyState()} aria-busy={copyState()==='copying'} disabled={copyState()==='copying'} onClick={()=>void copyInvitation()}>
         <Show when={copyState()==='copied'} fallback={<Copy size={16} aria-hidden="true"/>}><Check size={16} aria-hidden="true"/></Show>
         <span>{copyState()==='copied'?'Copied':copyState()==='copying'?'Copying…':'Copy invitation'}</span>
       </button>
       <button class="command-action" type="button" onClick={()=>{resetCopy();room.administerRoom({action:'revoke_invite'});}}>Replace invitation</button></div>
       <p role="status" class={copyState()==='error'?'command-message':'sr-only'}>{copyState()==='copied'?'Invitation copied.':copyState()==='error'?'Could not copy. Select the link and copy it with your keyboard.':''}</p>
       <p class="command-help">Paste this link into SyncVoice’s invitation field. {room.roomPolicy()?.approval_required?'Guests still need your approval.':'Anyone holding the current link can enter.'} Replacing it invalidates the old link.</p>
     </Show>
     <h3 class="font-semibold">Join requests ({room.pendingRequests().length})</h3>
     <Show when={room.pendingRequests().length===0}><p class="command-help">No pending requests.</p></Show>
     <For each={room.pendingRequests()}>{request=><div class="admin-request"><span class="break-all">{request.nickname}</span><div class="admin-actions">
       <button type="button" class="command-action admin-button admin-primary" aria-label={`Approve ${request.nickname}`} onClick={()=>room.administerRoom({action:'decide',request_id:request.request_id,approve:true})}>Approve</button>
       <button type="button" class="command-action admin-button" aria-label={`Decline ${request.nickname}`} onClick={()=>room.administerRoom({action:'decide',request_id:request.request_id,approve:false})}>Decline</button></div></div>}</For>
     <h3 class="font-semibold">Participant permissions</h3>
     <For each={room.peers}>{peer=>{
       let transferButton:HTMLButtonElement|undefined;
       const confirming=()=>transfer()?.peerId===peer.peer_id&&transfer()?.sessionId===peer.session_id;
       const cancelTransfer=()=>{setTransfer(null);queueMicrotask(()=>{if(transferButton?.isConnected)transferButton.focus();});};
       return <fieldset class="admin-member"><legend>{peer.nickname}{room.roomPolicy()?.admin_peer_id===peer.peer_id?' (admin)':''}</legend>
       <div class="permission-controls">
         <label class="permission-control"><input type="checkbox" aria-label={`Allow Talk for ${peer.nickname}`} checked={room.memberPermission(peer.peer_id,'talk')} onChange={e=>room.administerRoom({action:'permissions',peer_id:peer.peer_id,session_id:peer.session_id!,talk:e.currentTarget.checked})}/><span>Talk</span><span class="permission-state" aria-hidden="true">{room.memberPermission(peer.peer_id,'talk')?'Allowed':'Blocked'}</span></label>
         <label class="permission-control"><input type="checkbox" aria-label={`Allow chat for ${peer.nickname}`} checked={room.memberPermission(peer.peer_id,'chat')} onChange={e=>room.administerRoom({action:'permissions',peer_id:peer.peer_id,session_id:peer.session_id!,chat:e.currentTarget.checked})}/><span>Chat</span><span class="permission-state" aria-hidden="true">{room.memberPermission(peer.peer_id,'chat')?'Allowed':'Blocked'}</span></label>
       </div>
       <Show when={confirming()} fallback={<div class="admin-actions">
         <button type="button" class="command-action admin-button admin-danger" aria-label={`Remove ${peer.nickname}`} onClick={()=>room.administerRoom({action:'kick',peer_id:peer.peer_id,session_id:peer.session_id!})}><UserMinus size={16} aria-hidden="true"/><span>Remove from room</span></button>
         <button ref={transferButton} type="button" class="command-action admin-button" onClick={()=>setTransfer({peerId:peer.peer_id,sessionId:peer.session_id!})}><ShieldCheck size={16} aria-hidden="true"/><span>Transfer admin</span></button>
       </div>}>
         <div class="admin-transfer-confirm" role="group" aria-label={`Confirm admin transfer to ${peer.nickname}`}>
           <h4>Transfer admin to {peer.nickname}?</h4>
           <p>They will manage permissions, invitations and join requests. You will give up your admin controls.</p>
           <div class="admin-actions">
             <button type="button" class="command-action admin-button admin-primary" onClick={()=>{if(confirming()&&room.isRoomAdmin())room.administerRoom({action:'transfer',peer_id:peer.peer_id,session_id:peer.session_id!});setTransfer(null);}}>Confirm transfer to {peer.nickname}</button>
             <button type="button" class="command-action admin-button" aria-label="Cancel transfer" ref={element=>queueMicrotask(()=>{if(element.isConnected)element.focus();})} onClick={cancelTransfer}>Cancel</button>
           </div>
         </div>
       </Show>
     </fieldset>;}}</For>
     <p class="command-help">Admin can revoke Talk and chat, but cannot activate another microphone. Leaving an empty room deletes it immediately. Admin does not transfer automatically when the playback clock host changes.</p>
   </Show>
   <Show when={!room.isRoomAdmin()}><p class="command-help">Talk: {room.canTalk()?'allowed':'disabled'} · Chat: {room.canChat()?'allowed':'disabled'}</p></Show>
 </section>;
}
