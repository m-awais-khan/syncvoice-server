import {createEffect,createRoot,createSignal} from 'solid-js';
import * as room from '../store/roomStore.ts';
import {closeNativeWindow,exitNativeFullscreen} from './nativeRuntime.ts';
export const [exitIntent,setExitIntent]=createSignal<'leave'|'close'|null>(null);
export const [exitBusy,setExitBusy]=createSignal(false);
export const [exitError,setExitError]=createSignal('');
export function cancelRoomExit():void {if(!exitBusy()){setExitIntent(null);setExitError('');}}
async function finishExit(intent:'leave'|'close'):Promise<void>{
  room.notifyRoomDeparture();
  room.leaveRoom();setExitIntent(null);
  if(intent==='close')await closeNativeWindow();
  else await exitNativeFullscreen();
}
/** Returns true only when the caller must show the successor chooser. */
export function requestRoomExit(intent:'leave'|'close') : boolean {
  if(exitBusy())return true;
  setExitError('');
  if(room.isRoomAdmin()&&room.peers.length){room.stopTalking();setExitIntent(intent);return true;}
  void finishExit(intent).catch(()=>setExitError('Could not close the window. Try closing it again.'));
  return false;
}
export async function transferAndExit(peerId:string,sessionId:string):Promise<void>{
  const intent=exitIntent();if(!intent||exitBusy())return;
  if(!room.isRoomAdmin()||room.connectionStatus()!=='CONNECTED'||!room.peers.some(p=>p.peer_id===peerId&&p.session_id===sessionId)){
    setExitError('That participant is no longer available. Choose a connected participant.');return;
  }
  setExitBusy(true);setExitError('');
  const code=room.currentRoomId(),local=room.localPeerId(),revision=room.roomPolicy()!.revision;
  try{
    await new Promise<void>((resolve,reject)=>createRoot(dispose=>{
      let settled=false;
      const done=(error?:string)=>{if(settled)return;settled=true;clearTimeout(timer);dispose();error?reject(Error(error)):resolve();};
      const timer=setTimeout(()=>done('The server did not confirm the transfer. You are still in the room; check who is admin before trying again.'),10000);
      createEffect(()=>{
        const policy=room.roomPolicy();
        if(room.currentRoomId()!==code||room.localPeerId()!==local||room.connectionStatus()!=='CONNECTED')return done('Connection changed before transfer confirmation. Reconnect and check who is admin.');
        if(policy&&policy.revision>revision&&policy.admin_peer_id===peerId)return done();
        if(!room.peers.some(p=>p.peer_id===peerId&&p.session_id===sessionId))return done('That participant disconnected. Choose another participant.');
        if(policy?.admin_peer_id!==local)return done('Admin ownership changed. Check the participant panel before leaving.');
      });
      room.administerRoom({action:'transfer',peer_id:peerId,session_id:sessionId});
    }));
    await finishExit(intent);
  }catch(error){setExitError(error instanceof Error?error.message:'Transfer failed. You are still in the room.');}
  finally{setExitBusy(false);}
}
