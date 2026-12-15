import {createEffect,createSignal,For,Show} from 'solid-js';
import * as room from '../store/roomStore.ts';
import {cancelRoomExit,exitBusy,exitError,exitIntent,requestRoomExit,transferAndExit} from '../core/roomExit.ts';
export function LeaveRoomControls(props:{onClose:()=>void}){
 const [selected,setSelected]=createSignal<string>('');
 const target=()=>room.peers.find(p=>`${p.peer_id}:${p.session_id}`===selected());
 createEffect(()=>{if(selected()&&!target())setSelected('');});
 return <section class="leave-room-controls">
   <p>Choose who will manage invitations, join requests and permissions after you leave.</p>
   <Show when={room.isRoomAdmin()&&room.peers.length} fallback={<>
     <p>The room no longer needs a handover from you.</p><button class="command-action admin-button" onClick={()=>{const mode=exitIntent()??'leave';cancelRoomExit();requestRoomExit(mode);props.onClose();}}>Continue leaving</button>
   </>}>
     <fieldset disabled={exitBusy()}><legend>Next room admin</legend><div class="successor-list"><For each={room.peers}>{peer=><label class="successor-option"><input type="radio" name="next-admin" value={`${peer.peer_id}:${peer.session_id}`} checked={selected()===`${peer.peer_id}:${peer.session_id}`} onChange={e=>setSelected(e.currentTarget.value)}/><span>{peer.nickname}</span></label>}</For></div></fieldset>
     <p class="command-help">The server must confirm the transfer before you leave. Pending guests cannot become admin.</p>
     <Show when={exitError()}><p role="alert" class="command-message">{exitError()}</p></Show>
     <div class="admin-actions"><button class="command-action admin-button admin-primary" disabled={!target()||exitBusy()||room.connectionStatus()!=='CONNECTED'} onClick={()=>{const peer=target();if(peer)void transferAndExit(peer.peer_id,peer.session_id!).then(()=>{if(!exitIntent())props.onClose();});}}>{exitBusy()?'Transferring…':exitIntent()==='close'?'Transfer & close':'Transfer & leave'}</button>
       <button class="command-action admin-button" disabled={exitBusy()} onClick={()=>{cancelRoomExit();props.onClose();}}>Cancel</button></div>
   </Show>
 </section>;
}
