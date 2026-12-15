/** Invitations grant room entry, never admin. OS deep-link registration is not
 * required: the same share link can be pasted into the app's invitation field. */
export function parseRoomInvitation(value:string):{room:string;invite:string} {
  const url=new URL(value.trim());
  if(url.protocol!=='syncvoice:'||url.hostname!=='join'||url.username||url.password||url.search)throw Error('Paste a SyncVoice invitation link.');
  const room=decodeURIComponent(url.pathname.slice(1));
  const invite=new URLSearchParams(url.hash.slice(1)).get('invite');
  if(!room.trim()||[...room].length>64||/[\u0000-\u001f\u007f/]/.test(room)||!invite||!/^[a-f0-9]{64}$/.test(invite))throw Error('This invitation is incomplete or invalid.');
  return {room,invite};
}
