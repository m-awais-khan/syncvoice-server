// HANDOVER-001: public WSS policy checks in one disposable private room.
// No media, microphone, TURN traffic or capability values enter the report.
import WebSocket from '../frontend/node_modules/ws/wrapper.mjs';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
const endpoint='https://syncvoice-server.onrender.com';
const code=`handover-${randomUUID()}`;
const report={at:new Date().toISOString(),endpoint,scope:'Synthetic public WSS clients on this computer; no native/phone, audio, cross-network or physical latency acceptance.',checks:[]};
const clients=[];
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(predicate,label,timeout=45000){
 const deadline=performance.now()+timeout;
 while(performance.now()<deadline){if(predicate())return;await delay(50);}
 throw Error(`Timeout: ${label}`);
}
class Peer{
 constructor(id,entry,room=code){
  this.id=id;this.messages=[];this.socket=new WebSocket(`${endpoint.replace(/^http/,'ws')}/ws/${room}?intent=enter&peer_id=${id}&nickname=${id}`);
  clients.push(this);
  this.socket.on('error',error=>{this.failure=error.message;});
  this.socket.on('open',()=>this.send({type:'ROOM_ENTER',...entry}));
  this.socket.on('message',data=>{
   const m=JSON.parse(String(data));this.messages.push(m);
   if(m.type==='ROOM_WELCOME'){this.welcome=m;this.policy=m.policy;this.host=m.host_peer_id;}
   if(m.type==='ROOM_POLICY')this.policy=m.policy;
   if(m.type==='ROOM_ADMIN_STATE'){this.adminState=m;this.policy=m.policy;}
   if(m.type==='PEER_LEFT')this.host=m.host_peer_id;
  });
 }
 send(message){this.socket.send(JSON.stringify(message));}
 admin(command){this.send({type:'ROOM_ADMIN',command});}
 async admitted(){await until(()=>this.welcome||this.failure||this.messages.some(m=>m.type==='ADMISSION_REJECTED'),'admission');assert.ok(this.welcome,'Expected welcome without printing private response');return this;}
 terminate(){this.socket.terminate();}
}
const resume=peer=>({intent:'join',resume_token:peer.welcome.resume_token,room_session_id:peer.welcome.room_session_id});
const add=async(id,entry)=>new Peer(id,entry).admitted();
const permission=(observer,id)=>observer.policy?.members.find(m=>m.peer_id===id);
try{
 const identity=await fetch(`${endpoint}/api/runtime`,{signal:AbortSignal.timeout(60000)});
 assert.equal(identity.status,200);report.runtime=await identity.json();assert.equal(report.runtime.service,'syncvoice-broker');
 let owner=await add('owner',{intent:'create',private:true});
 const epoch=owner.welcome.room_session_id,invited={intent:'join',invite:owner.welcome.invite};
 const offline=await add('offline-earliest',invited);
 const first=await add('z-first',invited),second=await add('a-second',invited);
 offline.terminate();await until(()=>first.policy&&!permission(first,offline.id),'offline membership removal');
 owner.admin({action:'permissions',peer_id:second.id,session_id:second.welcome.session_id,talk:false,chat:false});
 await until(()=>permission(first,second.id)?.talk===false&&permission(first,second.id)?.chat===false,'permission update');
 // Recovery before the deadline must invalidate the old timer.
 const originalRecovery=resume(owner);owner.terminate();
 await until(()=>first.policy?.admin_peer_id===null,'first admin loss detection');
 const firstLoss=performance.now();await delay(5000);
 owner=await add('owner-recovered',originalRecovery);
 assert.equal(owner.policy.admin_peer_id,owner.id);
 await until(()=>first.policy?.admin_peer_id===owner.id,'recovered admin announcement');
 await delay(Math.max(0,32000-(performance.now()-firstLoss)));
 assert.equal(first.policy.admin_peer_id,owner.id,'Obsolete recovery timer must not remove recovered admin');
 report.checks.push('Admin recovery before deadline retains ownership and cancels obsolete succession');
 console.log('Public early admin recovery and timer cancellation passed');

 // Start this request after the first recovery check so the independent
 // 120-second approval timeout does not expire during unrelated test waits.
 const pending=new Peer('waiting-guest',{intent:'join',request_access:true});
 await until(()=>pending.messages.some(m=>m.type==='ADMISSION_PENDING'),'pending private guest');
 const requestId=pending.messages.find(m=>m.type==='ADMISSION_PENDING').request_id;
 await until(()=>owner.adminState?.requests.some(r=>r.request_id===requestId),'initial admin pending state');

 const lateRecovery=resume(owner);owner.terminate();
 await until(()=>first.policy?.admin_peer_id===null,'second admin loss detection');
 const observedLoss=performance.now();
 await delay(28000);assert.equal(first.policy.admin_peer_id,null,'No early admin promotion');
 await until(()=>first.policy?.admin_peer_id===first.id,'automatic successor',15000);
 report.observedSuccessionMs=Math.round(performance.now()-observedLoss);
 assert.ok(report.observedSuccessionMs>=29000,'Grace period must not be skipped');
 await until(()=>first.adminState?.requests.some(r=>r.request_id===requestId),'successor pending state');
 assert.equal(first.policy.private,true);assert.equal(pending.welcome,undefined);
 assert.equal(permission(first,second.id)?.talk,false);assert.equal(permission(first,second.id)?.chat,false);
 report.checks.push('After30seconds earliest-admitted connected member wins, rather than lower peer ID; offline/pending members excluded');
 report.checks.push('Private status, pending request and independent Talk/chat restrictions survive succession');
 console.log('Public automatic succession and preserved private moderation state passed');

 const returned=await add('late-owner',lateRecovery);
 assert.equal(returned.policy.admin_peer_id,first.id);
 returned.admin({action:'revoke_invite'});
 await until(()=>returned.messages.some(m=>m.type==='ROOM_ERROR'),'late owner authorization rejection');
 assert.equal(first.policy.admin_peer_id,first.id);
 report.checks.push('Late returning owner cannot reclaim ownership or perform an admin action');
 const host=first.host;
 first.admin({action:'transfer',peer_id:second.id,session_id:second.welcome.session_id});
 await until(()=>second.policy?.admin_peer_id===second.id&&first.policy?.admin_peer_id===second.id,'explicit admin transfer');
 assert.equal(first.host,host,'Admin transfer must not move playback clock authority');
 await until(()=>second.adminState?.requests.some(r=>r.request_id===requestId),'transferred pending request');
 second.admin({action:'decide',request_id:requestId,approve:true});await pending.admitted();
 report.checks.push('Explicit transfer stays independent of clock host; successor can approve preserved request');

 for(const peer of clients)peer.terminate();
 // Proxy disconnect observation is eventual. Recreate only this test's code.
 let replacement;
 for(let attempt=0;attempt<10&&!replacement;attempt++){
  const next=new Peer(`new-owner-${attempt}`,{intent:'create'});
  await until(()=>next.welcome||next.messages.some(m=>m.type==='ADMISSION_REJECTED')||next.failure,'empty room reuse');
  if(next.welcome)replacement=next;else{next.terminate();await delay(3000);}
 }
 assert.ok(replacement,'Room must be reusable after last admitted departure');
 assert.notEqual(replacement.welcome.room_session_id,epoch);assert.equal(replacement.policy.admin_peer_id,replacement.id);
 report.checks.push('Last admitted departure releases room; same code creates a fresh epoch/admin');
 report.passed=true;
}catch(error){report.failure=String(error);process.exitCode=1;}
finally{
 for(const peer of clients)peer.terminate();
 mkdirSync('test-artifacts/pre-release/handover-001',{recursive:true});
 writeFileSync('test-artifacts/pre-release/handover-001/public.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify(report,null,2));
}
