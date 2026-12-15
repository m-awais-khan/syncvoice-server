// Synthetic admitted participants, not fabricated UI state. No media/microphone.
import WebSocket from '../frontend/node_modules/ws/wrapper.mjs';
import {randomUUID} from 'node:crypto';
import {delay} from './cdp-client.mjs';
const emoji=['👍','❤️','😂','😮','😢','🙏','😀','😊','😍','🥳','😎','🤔','👋','👏','🔥','🎉','💯','✅','👀','🍿'];
export async function reactionCrowd(broker,room,target,names){
 const members=[];
 try{
  for(let n=0;n<20;n++){
   const url=new URL(`/ws/${room}`,broker);url.protocol=url.protocol==='https:'?'wss:':'ws:';url.searchParams.set('intent','enter');url.searchParams.set('nickname',n===19?'A very long synthetic guest name for wrapping':`Guest ${n+1}`);
   const socket=new WebSocket(url),messages=[];members.push({socket,messages});socket.on('message',data=>messages.push(JSON.parse(data)));
   await new Promise((yes,no)=>{socket.once('open',yes);socket.once('error',no);});socket.send(JSON.stringify({type:'ROOM_ENTER',intent:'join'}));
   for(let i=0;i<160&&!messages.some(m=>m.type==='ROOM_WELCOME');i++)await delay(100);
   const welcome=messages.find(m=>m.type==='ROOM_WELCOME');if(!welcome)throw Error('Synthetic crowd admission failed');members.at(-1).welcome=welcome;
  }
  await delay(400);
  const replay=async()=>{for(let n=0;n<members.length;n++){
   const {socket,messages,welcome}=members[n],policy=[...messages].reverse().find(m=>m.policy)?.policy??welcome.policy;
   socket.send(JSON.stringify({type:'FALLBACK_SYNC_PACKET',target_peer_ids:welcome.peers.filter(p=>names.includes(p.nickname)).map(p=>p.peer_id),payload:{version:1,id:randomUUID(),roomSessionId:welcome.room_session_id,senderSessionId:welcome.session_id,policyRevision:policy.revision,packet:{type:'CHAT_MSG',id:randomUUID(),senderId:welcome.peer_id,senderName:'ignored fixture name',text:'',timestamp:0,reaction:{target,emoji:emoji[n],sequence:1}}}}));
   await delay(40);
  }};
  await replay();
  const close=()=>members.forEach(m=>m.socket.close());close.replay=replay;return close;
 }catch(error){members.forEach(m=>m.socket.close());throw error;}
}
